"""Insight summary (api-notes §6).

Flow for POST /summary:
  1. `direction` per forecast is computed in code (never by the LLM).
  2. The template summary and the rule-based recommendations are always built first.
  3. If Gemini is configured, it rewrites both from `facts` only (prompt + few-shot).
  4. The output is checked: every number must come from `facts` (or a share rendered as a
     percent, or a seasonal-calendar date), and the recommendation count must not change.
  5. Any Gemini failure (timeout, 429, other error, rejected output) falls back to the template
     with the matching fallback_reason. A Gemini failure is never a 5xx.
"""

import json
import logging
import re
import time
from collections.abc import Iterable
from dataclasses import dataclass
from typing import Any

import httpx

from app.config import Settings
from app.gemini import GeminiError, generate_json
from app.schemas import (
    Direction,
    FallbackReason,
    ForecastFact,
    SeriesDirection,
    SummaryRequest,
    SummaryResponse,
    week_start,
)
from app.seasonal import SeasonalEvent, upcoming_event

logger = logging.getLogger(__name__)

DIRECTION_THRESHOLD = 0.05
TOP_CITY_SHARE_THRESHOLD = 0.5
MAX_RECOMMENDATIONS = 3
SEASON_LOOKAHEAD_MONTHS = 3
MAX_SUMMARY_WORDS = 130
MAX_RECOMMENDATION_CHARS = 200
DUMMY_NOTE = "Catatan: data ini mengandung data dummy."

_MONTHS_ID = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember",
]


def month_label(month: str) -> str:
    year, mon = month.split("-")
    return f"{_MONTHS_ID[int(mon) - 1]} {year}"


def period_label(fact: ForecastFact) -> str:
    """'bulan Juli 2026' or 'minggu 29 Juni 2026' (week labelled by its Monday)."""
    if fact.granularity == "week":
        monday = week_start(fact.next_period)
        return f"minggu {monday.day} {_MONTHS_ID[monday.month - 1]} {monday.year}"
    return f"bulan {month_label(fact.next_period)}"


def compute_direction(fact: ForecastFact) -> Direction:
    """(value - last_actual) / max(last_actual, 1): > +5% naik, < -5% turun, else stabil."""
    change = (fact.value - fact.last_actual_quantity) / max(fact.last_actual_quantity, 1)
    if change > DIRECTION_THRESHOLD:
        return "naik"
    if change < -DIRECTION_THRESHOLD:
        return "turun"
    return "stabil"


def compute_directions(req: SummaryRequest) -> list[SeriesDirection]:
    return [SeriesDirection(series_id=f.series_id, direction=compute_direction(f)) for f in req.facts.forecasts]


def _percent(share: float) -> str:
    return f"{share * 100:.1f}".replace(".", ",") + "%"


def _range(fact: ForecastFact) -> str:
    return f"{fact.lower}–{fact.upper} potong"


# ---------- template (also the fallback) ----------


def template_summary(req: SummaryRequest, directions: list[SeriesDirection]) -> str:
    facts = req.facts
    parts: list[str] = []

    if facts.total_quantity == 0:
        return f"{req.period.label}: belum ada data pesanan pada periode ini."

    if facts.top_motifs:
        top = facts.top_motifs[0]
        parts.append(
            f"{req.period.label}: motif paling banyak dipesan adalah {top.motif} "
            f"({top.quantity} potong, {_percent(top.share)})."
        )
    else:
        parts.append(f"{req.period.label}: total pesanan {facts.total_quantity} potong.")

    if facts.top_cities:
        city = facts.top_cities[0]
        parts.append(f"Asal pelanggan terbanyak {city.customer_city} ({_percent(city.share)}).")

    direction_by_id = {d.series_id: d.direction for d in directions}
    motif_forecasts = [f for f in facts.forecasts if f.series_id not in ("total", "lainnya")]
    if motif_forecasts:
        f = motif_forecasts[0]
        parts.append(
            f"Perkiraan {f.label} {period_label(f)}: {f.lower}–{f.upper} potong "
            f"(cenderung {direction_by_id.get(f.series_id, 'stabil')})."
        )

    if facts.data_source != "real":
        parts.append(DUMMY_NOTE)

    return " ".join(parts)


def _event_when(event: SeasonalEvent) -> str:
    """'2 Oktober' for a single day, 'mulai 1 Juli' for a range."""
    start = f"{event.start.day} {_MONTHS_ID[event.start.month - 1]}"
    return start if event.start == event.end else f"mulai {start}"


def season_ahead(req: SummaryRequest) -> SeasonalEvent | None:
    return upcoming_event(req.period.period_to, SEASON_LOOKAHEAD_MONTHS)


def template_recommendations(req: SummaryRequest, directions: list[SeriesDirection]) -> list[str]:
    """Rule-based actions (api-notes §6 → Rekomendasi), in rule order. Only numbers from `facts`
    and dates from the seasonal calendar are used."""
    facts = req.facts
    if facts.total_quantity == 0:
        return []

    out: list[str] = []

    # 1. A season starts within 3 months after the period.
    event = season_ahead(req)
    if event:
        motif = facts.top_motifs[0].motif if facts.top_motifs else "motif terlaris"
        out.append(f"Menjelang {event.name} ({_event_when(event)}), siapkan stok {motif} lebih awal.")

    # 2. Top motif forecast going up or down (forecasts come ordered, top motif first).
    direction_by_id = {d.series_id: d.direction for d in directions}
    for f in facts.forecasts:
        if f.series_id in ("total", "lainnya"):
            continue
        direction = direction_by_id.get(f.series_id)
        if direction == "naik":
            out.append(
                f"Siapkan stok {f.label} lebih banyak untuk {period_label(f)}: "
                f"perkiraan {f.lower}–{f.upper} potong."
            )
            break
        if direction == "turun":
            out.append(
                f"Permintaan {f.label} diperkirakan turun ({f.lower}–{f.upper} potong). "
                "Tahan produksi baru dan habiskan stok yang ada dulu."
            )
            break

    # 3. One city brings at least half of the orders.
    if facts.top_cities and facts.top_cities[0].share >= TOP_CITY_SHARE_THRESHOLD:
        city = facts.top_cities[0]
        out.append(
            f"Sebagian besar pesanan dari {city.customer_city} ({_percent(city.share)}). "
            f"Prioritaskan promosi dan pengiriman ke {city.customer_city}."
        )

    # 4. No forecast available.
    if not facts.forecasts:
        out.append("Catat setiap pesanan di aplikasi secara rutin supaya prediksi bisa dibuat.")

    return out[:MAX_RECOMMENDATIONS]


# ---------- number check ----------

_NUMBER = re.compile(r"\d+(?:[.,]\d+)*")
_THOUSANDS = re.compile(r"\d{1,3}(?:\.\d{3})+")


def canonical_number(token: str) -> str:
    """'2.140' -> '2140', '16.8' / '16,8' -> '16,8', '71,0' -> '71', '07' -> '7'."""
    if _THOUSANDS.fullmatch(token):
        token = token.replace(".", "")
    token = token.replace(".", ",")
    whole, _, frac = token.partition(",")
    whole = str(int(whole))
    frac = frac.split(",")[0].rstrip("0")  # '1,2,3' is not a real number; keep the first part
    return f"{whole},{frac}" if frac else whole


def numbers_in(text: str) -> set[str]:
    return {canonical_number(t) for t in _NUMBER.findall(text)}


def allowed_numbers(req: SummaryRequest, template_texts: Iterable[str], event: SeasonalEvent | None) -> set[str]:
    """Numbers the generated text may contain: everything in the request, the template texts
    (period labels such as 'minggu 29 Juni 2026'), shares as percents, and the season's dates."""
    allowed = numbers_in(json.dumps(req.model_dump(mode="json", by_alias=True)))
    for text in template_texts:
        allowed |= numbers_in(text)
    shares = [m.share for m in req.facts.top_motifs] + [c.share for c in req.facts.top_cities]
    for share in shares:
        pct = share * 100
        allowed.add(canonical_number(f"{pct:.1f}"))
        allowed.add(str(round(pct)))
    if event:
        allowed |= {str(event.start.day), str(event.start.year), str(event.end.day), str(event.end.year)}
    return allowed


# ---------- Gemini prompt ----------

SYSTEM_INSTRUCTION = """\
Kamu menulis ringkasan penjualan bulanan untuk pemilik toko batik kecil. Bahasa Indonesia yang \
sederhana, ramah, dan langsung ke inti. Pembacanya bukan orang teknis.

Aturan wajib:
1. Pakai hanya isi FAKTA. Jangan menambah angka, motif, kota, daerah, persen, atau tanggal yang \
tidak tertulis di FAKTA.
2. Tulis angka persis seperti di FAKTA (misalnya 16,8% atau 240–380 potong). Jangan menghitung \
angka baru: tanpa selisih, rata-rata, total baru, atau pembulatan.
3. Prediksi selalu disebut sebagai perkiraan, lengkap dengan rentangnya.
4. Arah (naik/turun/stabil) sudah dihitung. Pakai apa adanya.
5. "summary": satu paragraf, sekitar 80 kata (paling banyak 100), tanpa judul, tanpa poin-poin.
6. Kalau "catatan_data" tidak kosong, summary wajib menyebut bahwa data mengandung data dummy.
7. "recommendations": tulis ulang setiap kalimat DRAF_REKOMENDASI supaya enak dibaca. Jumlah dan \
urutan sama persis, satu kalimat per item, paling panjang 180 karakter. Pertahankan semua nama, \
angka, dan tanggal di dalamnya. Jangan menambah aksi baru.
8. Jawab hanya dengan JSON: {"summary": "...", "recommendations": ["..."]}.
9. Percakapan CONTOH pertama hanya menunjukkan gaya bahasa. Toko, motif, dan angkanya bukan data \
toko ini. Jangan pernah memakai angka atau nama dari CONTOH.
"""

_FEW_SHOT_FACTS: dict[str, Any] = {
    "periode": "Maret 2026",
    "sumber_data": "real",
    "catatan_data": "",
    "total_potong": 850,
    "jumlah_baris_pesanan": 30,
    "motif_teratas": [
        {"motif": "Mega Mendung", "potong": 300, "persen": "35,3%"},
        {"motif": "Kawung", "potong": 150, "persen": "17,6%"},
    ],
    "kota_teratas": [{"kota": "Tasikmalaya", "potong": 520, "persen": "61,2%"}],
    "tren_bulanan": [{"bulan": "Februari 2026", "potong": 640}, {"bulan": "Maret 2026", "potong": 850}],
    "perkiraan": [
        {
            "nama": "Mega Mendung",
            "periode": "bulan April 2026",
            "potong_periode_terakhir": 300,
            "perkiraan": 360,
            "rentang": "290–430 potong",
            "arah": "naik",
        }
    ],
}
_FEW_SHOT_DRAFTS = [
    "Menjelang Tahun ajaran baru (mulai 1 Juli), siapkan stok Mega Mendung lebih awal.",
    "Siapkan stok Mega Mendung lebih banyak untuk bulan April 2026: perkiraan 290–430 potong.",
    "Sebagian besar pesanan dari Tasikmalaya (61,2%). Prioritaskan promosi dan pengiriman ke Tasikmalaya.",
]
_FEW_SHOT_ANSWER = {
    "summary": (
        "Selama Maret 2026 toko menjual 850 potong dari 30 baris pesanan. Mega Mendung paling laku "
        "dengan 300 potong (35,3%), disusul Kawung sebanyak 150 potong. Pembeli paling banyak berasal "
        "dari Tasikmalaya, yaitu 61,2% dari pesanan. Untuk bulan April 2026, permintaan Mega Mendung "
        "diperkirakan naik dengan kisaran 290–430 potong. Angka ini masih perkiraan, jadi tetap pantau "
        "pesanan yang masuk."
    ),
    "recommendations": [
        "Tahun ajaran baru dimulai 1 Juli, jadi siapkan stok Mega Mendung lebih awal.",
        "Tambah stok Mega Mendung untuk bulan April 2026 karena perkiraannya 290–430 potong.",
        "Sebagian besar pesanan datang dari Tasikmalaya (61,2%), jadi utamakan promosi dan pengiriman ke sana.",
    ],
}


def prompt_facts(req: SummaryRequest, directions: list[SeriesDirection]) -> dict[str, Any]:
    """`facts` in the shape the model reads best: Indonesian keys, numbers pre-formatted."""
    facts = req.facts
    direction_by_id = {d.series_id: d.direction for d in directions}
    return {
        "periode": req.period.label,
        "sumber_data": facts.data_source,
        "catatan_data": "" if facts.data_source == "real" else "Data mengandung data dummy.",
        "total_potong": facts.total_quantity,
        "jumlah_baris_pesanan": facts.total_order_lines,
        "motif_teratas": [{"motif": m.motif, "potong": m.quantity, "persen": _percent(m.share)} for m in facts.top_motifs],
        "kota_teratas": [
            {"kota": c.customer_city, "potong": c.quantity, "persen": _percent(c.share)} for c in facts.top_cities
        ],
        "tren_bulanan": [{"bulan": month_label(p.month), "potong": p.quantity} for p in facts.monthly_trend],
        "perkiraan": [
            {
                "nama": f.label,
                "periode": period_label(f),
                "potong_periode_terakhir": f.last_actual_quantity,
                "perkiraan": f.value,
                "rentang": _range(f),
                "arah": direction_by_id.get(f.series_id, "stabil"),
            }
            for f in facts.forecasts
        ],
    }


def _user_turn(facts: dict[str, Any], drafts: list[str], heading: str) -> dict[str, Any]:
    text = (
        heading + "\n\nFAKTA:\n" + json.dumps(facts, ensure_ascii=False, indent=1)
        + "\n\nDRAF_REKOMENDASI:\n" + json.dumps(drafts, ensure_ascii=False, indent=1)
    )
    return {"role": "user", "parts": [{"text": text}]}


def build_contents(req: SummaryRequest, directions: list[SeriesDirection], drafts: list[str]) -> list[dict[str, Any]]:
    return [
        _user_turn(_FEW_SHOT_FACTS, _FEW_SHOT_DRAFTS, "CONTOH (toko lain, hanya untuk gaya bahasa)."),
        {"role": "model", "parts": [{"text": json.dumps(_FEW_SHOT_ANSWER, ensure_ascii=False)}]},
        _user_turn(prompt_facts(req, directions), drafts, "DATA TOKO INI. Pakai hanya angka dan nama di bawah."),
    ]


# ---------- output check ----------


def check_output(
    data: dict[str, Any],
    req: SummaryRequest,
    drafts: list[str],
    allowed: set[str],
) -> tuple[str, list[str]]:
    """Return (summary, recommendations) or raise GeminiError(GEMINI_OUTPUT_REJECTED)."""

    def reject(why: str) -> GeminiError:
        return GeminiError("GEMINI_OUTPUT_REJECTED", why)

    summary = data.get("summary")
    recs = data.get("recommendations")
    if not isinstance(summary, str) or not summary.strip():
        raise reject("summary missing")
    if not isinstance(recs, list) or not all(isinstance(r, str) and r.strip() for r in recs):
        raise reject("recommendations missing")
    summary = " ".join(summary.split())
    recs = [" ".join(r.split()) for r in recs]

    if len(summary.split()) > MAX_SUMMARY_WORDS:
        raise reject(f"summary has {len(summary.split())} words")
    if len(recs) != len(drafts):
        raise reject(f"{len(recs)} recommendations, expected {len(drafts)}")
    if any(len(r) > MAX_RECOMMENDATION_CHARS for r in recs):
        raise reject("recommendation too long")

    unknown = set().union(*(numbers_in(t) for t in [summary, *recs])) - allowed
    if unknown:
        raise reject(f"numbers not in facts: {sorted(unknown)}")

    if req.facts.data_source != "real" and "dummy" not in summary.lower():
        summary = f"{summary} {DUMMY_NOTE}"
    return summary, recs


# ---------- entry point ----------


# Answers are not deterministic, so a rejected answer or a transient failure is worth another try.
# A quota error is not: asking again right away only spends more of the quota.
RETRYABLE_REASONS: frozenset[str] = frozenset({"GEMINI_OUTPUT_REJECTED", "GEMINI_TIMEOUT", "GEMINI_ERROR"})
# Do not start another attempt with less time left than this.
MIN_ATTEMPT_SECONDS = 2.0


@dataclass
class SummaryResult:
    summary: str
    source: str
    fallback_reason: FallbackReason | None
    model: str | None
    recommendations: list[str]


def summarize(
    req: SummaryRequest,
    directions: list[SeriesDirection],
    settings: Settings,
    transport: httpx.BaseTransport | None = None,
) -> SummaryResult:
    text = template_summary(req, directions)
    drafts = template_recommendations(req, directions)
    template = SummaryResult(text, "template", None, None, drafts)

    if not settings.gemini_configured or req.facts.total_quantity == 0:
        return template

    started = time.perf_counter()
    deadline = started + settings.gemini_total_budget_seconds
    contents = build_contents(req, directions, drafts)
    allowed = allowed_numbers(req, [text, *drafts], season_ahead(req))
    last_error: GeminiError | None = None

    for attempt in range(1, max(1, settings.gemini_max_attempts) + 1):
        remaining = deadline - time.perf_counter()
        if attempt > 1 and remaining < MIN_ATTEMPT_SECONDS:
            break
        try:
            data = generate_json(
                api_key=settings.gemini_api_key,
                model=settings.gemini_model,
                system_instruction=SYSTEM_INSTRUCTION,
                contents=contents,
                timeout_seconds=min(settings.gemini_timeout_seconds, remaining),
                thinking=settings.gemini_thinking,
                transport=transport,
            )
            summary, recs = check_output(data, req, drafts, allowed)
        except GeminiError as exc:
            last_error = exc
            logger.warning("Gemini attempt %d failed %s: %s", attempt, exc.reason, exc.detail)
            if exc.reason not in RETRYABLE_REASONS:
                break
            continue

        elapsed_ms = round((time.perf_counter() - started) * 1000)
        logger.info("Gemini summary ok on attempt %d in %d ms", attempt, elapsed_ms)
        return SummaryResult(summary, "gemini", None, settings.gemini_model, recs)

    assert last_error is not None
    logger.warning("Gemini fallback %s after retries", last_error.reason)
    template.fallback_reason = last_error.reason
    return template


def build_response(result: SummaryResult, directions: list[SeriesDirection], latency_ms: int) -> SummaryResponse:
    return SummaryResponse(
        summary=result.summary,
        source=result.source,  # type: ignore[arg-type]
        fallback_reason=result.fallback_reason,
        model=result.model,
        recommendations=result.recommendations,
        directions=directions,
        latency_ms=latency_ms,
    )

"""Insight summary.

SKELETON: only the template path exists. `direction` is computed in code (never by the LLM).
TODO(Fadhil): add the Gemini path:
  1. build a structured prompt (template + few-shot) from `facts` and `directions` only;
  2. call GEMINI_MODEL with a GEMINI_TIMEOUT_SECONDS timeout;
  3. reject output containing numbers not present in `facts` -> GEMINI_OUTPUT_REJECTED;
  4. on timeout / 429 / any error, fall back to `template_summary` with the matching
     fallback_reason. Gemini failures must never turn into a 5xx.
Recommendations (api-notes §6 → Rekomendasi) come from the fixed rules in
`template_recommendations`; Gemini may only rephrase them.
TODO(Fadhil, #15): add the seasonal-calendar rule once data-science/data/processed/seasonal_events.csv exists.
"""

from app.schemas import Direction, ForecastFact, SeriesDirection, SummaryRequest, week_start

DIRECTION_THRESHOLD = 0.05

_MONTHS_ID = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember",
]


TOP_CITY_SHARE_THRESHOLD = 0.5
MAX_RECOMMENDATIONS = 3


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
        parts.append("Catatan: data ini mengandung data dummy.")

    return " ".join(parts)


def template_recommendations(req: SummaryRequest, directions: list[SeriesDirection]) -> list[str]:
    """Rule-based actions (api-notes §6 → Rekomendasi). Only numbers from `facts` are used."""
    facts = req.facts
    if facts.total_quantity == 0:
        return []

    out: list[str] = []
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
        elif direction == "turun":
            out.append(
                f"Permintaan {f.label} diperkirakan turun ({f.lower}–{f.upper} potong). "
                "Tahan produksi baru dan habiskan stok yang ada dulu."
            )
        if out:
            break  # one forecast-based action is enough; the top motif comes first

    if facts.top_cities and facts.top_cities[0].share >= TOP_CITY_SHARE_THRESHOLD:
        city = facts.top_cities[0]
        out.append(
            f"Sebagian besar pesanan dari {city.customer_city} ({_percent(city.share)}). "
            f"Prioritaskan promosi dan pengiriman ke {city.customer_city}."
        )

    if not facts.forecasts:
        out.append("Catat setiap nota di aplikasi secara rutin supaya prediksi bisa dibuat.")

    return out[:MAX_RECOMMENDATIONS]

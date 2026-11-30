"""Insight summary.

SKELETON: only the template path exists. `direction` is computed in code (never by the LLM).
TODO(Fadhil): add the Gemini path:
  1. build a structured prompt (template + few-shot) from `facts` and `directions` only;
  2. call GEMINI_MODEL with a GEMINI_TIMEOUT_SECONDS timeout;
  3. reject output containing numbers not present in `facts` -> GEMINI_OUTPUT_REJECTED;
  4. on timeout / 429 / any error, fall back to `template_summary` with the matching
     fallback_reason. Gemini failures must never turn into a 5xx.
"""

from app.schemas import Direction, ForecastFact, SeriesDirection, SummaryRequest

DIRECTION_THRESHOLD = 0.05

_MONTHS_ID = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember",
]


def month_label(month: str) -> str:
    year, mon = month.split("-")
    return f"{_MONTHS_ID[int(mon) - 1]} {year}"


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
            f"Perkiraan {f.label} bulan {month_label(f.next_month)}: {f.lower}–{f.upper} potong "
            f"(cenderung {direction_by_id.get(f.series_id, 'stabil')})."
        )

    if facts.data_source != "real":
        parts.append("Catatan: data ini mengandung data dummy.")

    return " ".join(parts)

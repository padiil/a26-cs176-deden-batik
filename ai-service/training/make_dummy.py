"""Generate DUMMY monthly/weekly series for testing the forecasting pipeline (#14).

DUMMY DATA, NOT REAL SALES. Used only to test the code and compare models (api-notes §7 →
Aturan data dummy). The production forecast and the final metrics use real orders only.

What is taken from the real notes (8-12 June 2026, 40 order lines, aggregates only, no customer
data): the motif mix (share of order lines per motif) and the quantity-per-line distribution.
What is invented: the history length (Jan 2023 - May 2026), the number of order lines per week,
a mild upward trend, and seasonal lifts on the events in app/seasonal_events.csv (school year in
July, Hari Batik in early October, year-end in December). Ramadan/Idul Fitri is not modelled
because the calendar does not list it yet (#17).

Run from ai-service/:  python training/make_dummy.py
Writes training/data/dummy_monthly_series.csv and dummy_weekly_series.csv (format: api-notes §7).
"""

from __future__ import annotations

import csv
import re
import sys
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.schemas import week_of
from app.seasonal import load_events

OUT_DIR = Path(__file__).with_name("data")
SEED = 2026
START = date(2023, 1, 2)  # Monday of 2023-W01
END = date(2026, 5, 31)  # Sunday of 2026-W22, the week before the real notes start

# Order lines per motif in the June 2026 notes ("Tidak Diketahui" left out: every order has a motif).
MOTIF_LINES = {
    "Ondel": 4, "Garis": 4, "Garis Besar": 3, "Garis Titik": 3, "Truntum Kotak": 3,
    "Sasiko Kotak Titik": 2, "Siku": 2, "Pagar": 2, "Bilik": 1, "Bintik": 1, "Kotak Isi": 1,
    "Melati Kotak": 1, "Melati": 1, "Kotak": 1, "Merak": 1, "Jumputan": 1, "Kawung": 1, "Sasiko": 1,
}
# Quantity per order line in the June 2026 notes.
LINE_QUANTITIES = [
    2, 2, 6, 7, 9, 9, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 15, 18, 20, 20, 20, 20, 20, 20, 20, 20,
    20, 25, 45, 48, 50, 50, 50, 60, 60, 60, 100, 100, 100, 100,
]
BASE_LINES_PER_WEEK = 30.0  # the real week had 40 lines; start a little lower and grow
TREND_PER_YEAR = 0.12
LIFT = {"Tahun ajaran baru": 1.5, "Hari Batik Nasional": 1.6, "Akhir tahun": 1.35}
TOP_N = 5


def slug(text: str) -> str:
    """Same rule as the back-end (api-notes §5): lower case, spaces to '-', keep a-z0-9-."""
    return re.sub(r"[^a-z0-9-]", "", text.strip().lower().replace(" ", "-"))


def week_lift(monday: date) -> float:
    """Seasonal multiplier for the week starting on `monday`. Hari Batik lifts the 3 weeks before it too."""
    sunday = monday + timedelta(days=6)
    lift = 1.0
    for event in load_events():
        start = event.start - timedelta(weeks=3) if event.name == "Hari Batik Nasional" else event.start
        if start <= sunday and event.end >= monday:
            lift = max(lift, LIFT.get(event.name, 1.0))
    return lift


def generate() -> list[tuple[date, str, int]]:
    """Order lines as (day, motif, quantity)."""
    rng = np.random.default_rng(SEED)
    motifs = list(MOTIF_LINES)
    p = np.array(list(MOTIF_LINES.values()), dtype=float)
    p /= p.sum()
    lines = []
    monday = START
    while monday <= END:
        years = (monday - START).days / 365.25
        lam = BASE_LINES_PER_WEEK * (1 + TREND_PER_YEAR * years) * week_lift(monday) * rng.lognormal(0, 0.15)
        for _ in range(rng.poisson(lam)):
            day = monday + timedelta(days=int(rng.integers(0, 6)))  # Mon-Sat
            lines.append((day, str(rng.choice(motifs, p=p)), int(rng.choice(LINE_QUANTITIES))))
        monday += timedelta(weeks=1)
    return lines


def series_rows(lines: list[tuple[date, str, int]], key) -> list[dict[str, object]]:
    """Long format: top-N motifs, 'lainnya' and 'total', every period filled (0 when empty)."""
    totals: dict[str, int] = defaultdict(int)
    for _, motif, qty in lines:
        totals[motif] += qty
    top = sorted(totals, key=lambda m: (-totals[m], m))[:TOP_N]
    labels = {slug(m): m for m in top} | {"lainnya": "Lainnya", "total": "Total"}

    grid: dict[tuple[str, str], int] = defaultdict(int)
    periods = sorted({key(d) for d, _, _ in lines})
    for day, motif, qty in lines:
        period = key(day)
        grid[(period, slug(motif) if motif in top else "lainnya")] += qty
        grid[(period, "total")] += qty
    return [
        {"period": period, "series_id": sid, "series_label": label, "quantity": grid[(period, sid)], "data_source": "dummy"}
        for sid, label in labels.items()
        for period in periods
    ]


def write(path: Path, rows: list[dict[str, object]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=["period", "series_id", "series_label", "quantity", "data_source"])
        writer.writeheader()
        writer.writerows(rows)


def main() -> None:
    lines = generate()
    write(OUT_DIR / "dummy_monthly_series.csv", series_rows(lines, lambda d: f"{d.year:04d}-{d.month:02d}"))
    write(OUT_DIR / "dummy_weekly_series.csv", series_rows(lines, week_of))
    print(f"{len(lines)} dummy order lines, {START} .. {END} -> {OUT_DIR}")


if __name__ == "__main__":
    main()

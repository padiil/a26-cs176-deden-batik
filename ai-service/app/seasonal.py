"""Seasonal calendar (api-notes §5 → Kalender musiman).

`app/seasonal_events.csv` is a copy of data-science/data/processed/seasonal_events.csv
(columns start_date,end_date,name). The deploy folder cannot read data-science/, so when the
source CSV changes, update this copy in the same PR.
"""

import csv
import logging
from dataclasses import dataclass
from datetime import date
from functools import lru_cache
from pathlib import Path

logger = logging.getLogger(__name__)

CSV_PATH = Path(__file__).with_name("seasonal_events.csv")


@dataclass(frozen=True)
class SeasonalEvent:
    start: date
    end: date
    name: str


@lru_cache
def load_events(path: Path = CSV_PATH) -> tuple[SeasonalEvent, ...]:
    """Events sorted by start date. A missing or broken file means no seasonal rule, never an error."""
    try:
        with path.open(newline="", encoding="utf-8") as f:
            events = [
                SeasonalEvent(date.fromisoformat(row["start_date"]), date.fromisoformat(row["end_date"]), row["name"].strip())
                for row in csv.DictReader(f)
            ]
    except (OSError, KeyError, ValueError) as exc:
        logger.warning("Seasonal calendar not loaded from %s: %s", path, exc)
        return ()
    return tuple(sorted(events, key=lambda e: e.start))


def add_months(day: date, months: int) -> date:
    """Same day `months` later, clamped to the end of the target month."""
    index = day.year * 12 + day.month - 1 + months
    year, month = divmod(index, 12)
    month += 1
    next_first = date(year + month // 12, month % 12 + 1, 1)
    last_day = (next_first - date(year, month, 1)).days
    return date(year, month, min(day.day, last_day))


def upcoming_event(period_end: date, months: int = 3) -> SeasonalEvent | None:
    """First event that starts after the period and within `months` months of its end."""
    cutoff = add_months(period_end, months)
    for event in load_events():
        if period_end < event.start <= cutoff:
            return event
    return None

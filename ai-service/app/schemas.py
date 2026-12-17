"""Pydantic models mirroring docs/api/ai-service.openapi.yaml.

If you change a model here, change the OpenAPI file in the same PR (and vice versa).
tests/test_contract.py fails when responses drift from the contract.
"""

from datetime import date, timedelta
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationInfo, field_validator, model_validator

Granularity = Literal["month", "week"]

MIN_POINTS_REQUIRED: dict[str, int] = {"month": 6, "week": 12}
MAX_HORIZON: dict[str, int] = {"month": 3, "week": 4}
UNIT_ID: dict[str, str] = {"month": "bulan", "week": "minggu"}

MONTH_PATTERN = r"^\d{4}-(0[1-9]|1[0-2])$"
WEEK_PATTERN = r"^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$"

Month = Annotated[str, Field(pattern=MONTH_PATTERN, examples=["2026-06"])]
Period = Annotated[str, Field(pattern=f"{MONTH_PATTERN}|{WEEK_PATTERN}", examples=["2026-06", "2026-W24"])]
SeriesId = Annotated[str, Field(pattern=r"^[a-z0-9-]+$", max_length=60)]
NonNegInt = Annotated[int, Field(ge=0)]
Share = Annotated[float, Field(ge=0, le=1)]


def month_index(month: str) -> int:
    year, mon = month.split("-")
    return int(year) * 12 + int(mon) - 1


def month_from_index(index: int) -> str:
    return f"{index // 12:04d}-{index % 12 + 1:02d}"


def week_start(week: str) -> date:
    """'2026-W24' -> Monday 2026-06-08. Raises ValueError for a week the year does not have (W53)."""
    year, num = week.split("-W")
    return date.fromisocalendar(int(year), int(num), 1)


def week_of(day: date) -> str:
    iso = day.isocalendar()
    return f"{iso.year:04d}-W{iso.week:02d}"


def period_granularity(period: str) -> Granularity:
    return "week" if "-W" in period else "month"


def next_period(period: str, steps: int = 1) -> str:
    """Period `steps` after `period`, in the same granularity."""
    if period_granularity(period) == "week":
        return week_of(week_start(period) + timedelta(weeks=steps))
    return month_from_index(month_index(period) + steps)


class StrictModel(BaseModel):
    # protected_namespaces=() allows contract fields such as model_loaded / model_name.
    model_config = ConfigDict(extra="forbid", protected_namespaces=())


# ---------- /health ----------


class Health(StrictModel):
    status: Literal["ok", "degraded"]
    model_loaded: bool
    model_name: str | None
    model_version: str | None
    gemini_configured: bool


# ---------- /forecast ----------


class MonthPoint(StrictModel):
    month: Month
    quantity: NonNegInt


class HistoryPoint(StrictModel):
    period: Period
    quantity: NonNegInt

    @field_validator("period")
    @classmethod
    def week_exists(cls, period: str) -> str:
        if period_granularity(period) == "week":
            try:
                week_start(period)
            except ValueError:
                raise ValueError(f"Minggu {period} tidak ada di tahun itu.") from None
        return period


class SeriesInput(StrictModel):
    series_id: SeriesId
    history: Annotated[list[HistoryPoint], Field(min_length=1, max_length=260)]

    @field_validator("history")
    @classmethod
    def periods_consecutive(cls, history: list[HistoryPoint]) -> list[HistoryPoint]:
        kinds = {period_granularity(p.period) for p in history}
        if len(kinds) > 1:
            raise ValueError("Semua periode harus satu jenis: bulan (YYYY-MM) atau minggu (YYYY-Www).")
        for prev, cur in zip(history, history[1:]):
            expected = next_period(prev.period)
            if cur.period == expected:
                continue
            if cur.period <= prev.period:
                raise ValueError(f"Periode harus urut naik tanpa duplikat ({cur.period} setelah {prev.period}).")
            raise ValueError(f"Periode harus berurutan tanpa lompatan ({expected} hilang).")
        return history


class ForecastRequest(StrictModel):
    granularity: Granularity
    horizon: Annotated[int, Field(ge=1, le=4)]
    series: Annotated[list[SeriesInput], Field(min_length=1, max_length=10)]

    # Field order matters: `granularity` is validated first, so it is in info.data below.

    @field_validator("horizon")
    @classmethod
    def horizon_within_limit(cls, horizon: int, info: ValidationInfo) -> int:
        granularity = info.data.get("granularity")
        if granularity and horizon > MAX_HORIZON[granularity]:
            raise ValueError(f"Horizon prediksi maksimal {MAX_HORIZON[granularity]} {UNIT_ID[granularity]}.")
        return horizon

    @field_validator("series")
    @classmethod
    def series_match_granularity(cls, series: list[SeriesInput], info: ValidationInfo) -> list[SeriesInput]:
        granularity = info.data.get("granularity")
        for s in series:
            if granularity and period_granularity(s.history[0].period) != granularity:
                fmt = "YYYY-MM" if granularity == "month" else "YYYY-Www"
                raise ValueError(f"Periode {s.series_id} harus format {fmt} (granularity {granularity}).")
        return series

    @model_validator(mode="after")
    def unique_series(self) -> "ForecastRequest":
        ids = [s.series_id for s in self.series]
        dupes = sorted({i for i in ids if ids.count(i) > 1})
        if dupes:
            raise ValueError(f"series_id harus unik (duplikat: {', '.join(dupes)}).")
        return self


class ForecastPoint(StrictModel):
    period: Period
    value: NonNegInt
    lower: NonNegInt
    upper: NonNegInt


class SeriesResult(StrictModel):
    series_id: SeriesId
    status: Literal["ok", "insufficient_data"]
    points_available: NonNegInt
    min_points_required: Literal[6, 12]
    forecast: Annotated[list[ForecastPoint], Field(max_length=4)]


class ModelInfo(StrictModel):
    name: str
    version: str
    interval_method: str


class ForecastResponse(StrictModel):
    model: ModelInfo
    granularity: Granularity
    horizon: Annotated[int, Field(ge=1, le=4)]
    results: list[SeriesResult]


# ---------- /summary ----------


class ShareMotif(StrictModel):
    motif: str
    quantity: NonNegInt
    share: Share


class ShareCity(StrictModel):
    customer_city: str
    quantity: NonNegInt
    share: Share


class ForecastFact(StrictModel):
    series_id: SeriesId
    label: str
    granularity: Granularity
    last_actual_quantity: NonNegInt
    next_period: Period
    value: NonNegInt
    lower: NonNegInt
    upper: NonNegInt


class SummaryFacts(StrictModel):
    data_source: Literal["real", "dummy", "mixed"]
    total_quantity: NonNegInt
    total_order_lines: NonNegInt
    top_motifs: Annotated[list[ShareMotif], Field(max_length=5)]
    top_cities: Annotated[list[ShareCity], Field(max_length=5)]
    monthly_trend: Annotated[list[MonthPoint], Field(max_length=36)]
    forecasts: Annotated[list[ForecastFact], Field(max_length=7)]


class Period(StrictModel):
    # Named period_from/period_to in Python because `from` is a keyword.
    period_from: date = Field(alias="from")
    period_to: date = Field(alias="to")
    label: str

    model_config = ConfigDict(extra="forbid", populate_by_name=True, protected_namespaces=())


class SummaryRequest(StrictModel):
    language: Literal["id"]
    period: Period
    facts: SummaryFacts


Direction = Literal["naik", "turun", "stabil"]
FallbackReason = Literal["GEMINI_TIMEOUT", "GEMINI_QUOTA_EXCEEDED", "GEMINI_ERROR", "GEMINI_OUTPUT_REJECTED"]


class SeriesDirection(StrictModel):
    series_id: SeriesId
    direction: Direction


class SummaryResponse(StrictModel):
    summary: str
    source: Literal["gemini", "template"]
    fallback_reason: FallbackReason | None
    model: str | None
    recommendations: Annotated[list[Annotated[str, Field(max_length=200)]], Field(max_length=3)]
    directions: list[SeriesDirection]
    latency_ms: NonNegInt

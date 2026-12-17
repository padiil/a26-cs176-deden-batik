"""Pydantic models mirroring docs/api/ai-service.openapi.yaml.

If you change a model here, change the OpenAPI file in the same PR (and vice versa).
tests/test_contract.py fails when responses drift from the contract.
"""

from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

MIN_MONTHS_REQUIRED = 6

Month = Annotated[str, Field(pattern=r"^\d{4}-(0[1-9]|1[0-2])$", examples=["2026-06"])]
SeriesId = Annotated[str, Field(pattern=r"^[a-z0-9-]+$", max_length=60)]
NonNegInt = Annotated[int, Field(ge=0)]
Share = Annotated[float, Field(ge=0, le=1)]


def month_index(month: str) -> int:
    year, mon = month.split("-")
    return int(year) * 12 + int(mon) - 1


def month_from_index(index: int) -> str:
    return f"{index // 12:04d}-{index % 12 + 1:02d}"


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


class HistoryPoint(StrictModel):
    month: Month
    quantity: NonNegInt


class SeriesInput(StrictModel):
    series_id: SeriesId
    history: Annotated[list[HistoryPoint], Field(min_length=1, max_length=120)]

    @field_validator("history")
    @classmethod
    def months_consecutive(cls, history: list[HistoryPoint]) -> list[HistoryPoint]:
        for prev, cur in zip(history, history[1:]):
            gap = month_index(cur.month) - month_index(prev.month)
            if gap <= 0:
                raise ValueError(f"Bulan harus urut naik tanpa duplikat ({cur.month} setelah {prev.month}).")
            if gap > 1:
                missing = month_from_index(month_index(prev.month) + 1)
                raise ValueError(f"Bulan harus berurutan tanpa lompatan ({missing} hilang).")
        return history


class ForecastRequest(StrictModel):
    horizon: Annotated[int, Field(ge=1, le=3)]
    series: Annotated[list[SeriesInput], Field(min_length=1, max_length=10)]

    @model_validator(mode="after")
    def unique_series(self) -> "ForecastRequest":
        ids = [s.series_id for s in self.series]
        dupes = sorted({i for i in ids if ids.count(i) > 1})
        if dupes:
            raise ValueError(f"series_id harus unik (duplikat: {', '.join(dupes)}).")
        return self


class ForecastPoint(StrictModel):
    month: Month
    value: NonNegInt
    lower: NonNegInt
    upper: NonNegInt


class SeriesResult(StrictModel):
    series_id: SeriesId
    status: Literal["ok", "insufficient_data"]
    months_available: NonNegInt
    min_months_required: Literal[6] = MIN_MONTHS_REQUIRED
    forecast: Annotated[list[ForecastPoint], Field(max_length=3)]


class ModelInfo(StrictModel):
    name: str
    version: str
    interval_method: str


class ForecastResponse(StrictModel):
    model: ModelInfo
    horizon: Annotated[int, Field(ge=1, le=3)]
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
    last_actual_quantity: NonNegInt
    next_month: Month
    value: NonNegInt
    lower: NonNegInt
    upper: NonNegInt


class SummaryFacts(StrictModel):
    data_source: Literal["real", "dummy", "mixed"]
    total_quantity: NonNegInt
    total_order_lines: NonNegInt
    top_motifs: Annotated[list[ShareMotif], Field(max_length=5)]
    top_cities: Annotated[list[ShareCity], Field(max_length=5)]
    monthly_trend: Annotated[list[HistoryPoint], Field(max_length=36)]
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
    directions: list[SeriesDirection]
    latency_ms: NonNegInt

import time

from fastapi import APIRouter, Depends

from app.schemas import SummaryRequest, SummaryResponse
from app.security import require_api_key
from app.summary import compute_directions, template_recommendations, template_summary

router = APIRouter(tags=["Summary"], dependencies=[Depends(require_api_key)])


@router.post(
    "/summary",
    response_model=SummaryResponse,
    summary="Turn dashboard numbers and forecasts into one paragraph plus up to 3 recommendations",
)
def summary(req: SummaryRequest) -> SummaryResponse:
    started = time.perf_counter()
    directions = compute_directions(req)
    # TODO(Fadhil): try Gemini first; use the template only as fallback (see app/summary.py).
    text = template_summary(req, directions)
    return SummaryResponse(
        summary=text,
        source="template",
        fallback_reason=None,
        model=None,
        recommendations=template_recommendations(req, directions),
        directions=directions,
        latency_ms=round((time.perf_counter() - started) * 1000),
    )

import time

import httpx
from fastapi import APIRouter, Depends

from app.config import Settings, get_settings
from app.gemini import get_transport
from app.schemas import SummaryRequest, SummaryResponse
from app.security import require_api_key
from app.summary import build_response, compute_directions, summarize

router = APIRouter(tags=["Summary"], dependencies=[Depends(require_api_key)])


@router.post(
    "/summary",
    response_model=SummaryResponse,
    summary="Turn dashboard numbers and forecasts into one paragraph plus up to 3 recommendations",
)
def summary(
    req: SummaryRequest,
    settings: Settings = Depends(get_settings),
    transport: httpx.BaseTransport | None = Depends(get_transport),
) -> SummaryResponse:
    started = time.perf_counter()
    directions = compute_directions(req)
    result = summarize(req, directions, settings, transport)
    return build_response(result, directions, round((time.perf_counter() - started) * 1000))

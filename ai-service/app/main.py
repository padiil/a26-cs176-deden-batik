import logging

from fastapi import FastAPI

from app.errors import install_error_handlers
from app.routers import forecast, health, summary

logging.basicConfig(level=logging.INFO)

app = FastAPI(
    title="Deden Batik AI Service",
    version="0.2.0",
    summary="Internal service for demand forecasting and insight summaries (team A26-CS176).",
    description=(
        "Called only by the Express back-end. Protected endpoints require `X-API-Key`. "
        "Contract: docs/api/ai-service.openapi.yaml."
    ),
)

# No CORS middleware on purpose: browsers must never call this service directly.
install_error_handlers(app)
app.include_router(health.router)
app.include_router(forecast.router)
app.include_router(summary.router)

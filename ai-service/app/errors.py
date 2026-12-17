"""Error envelope shared with the back-end contract.

Every error leaves the service as:
    {"success": false, "error": {"code": ..., "message": ..., "details": [...]}}
"""

import logging
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger(__name__)


class AppError(Exception):
    def __init__(
        self,
        status_code: int,
        code: str,
        message: str,
        details: list[dict[str, str]] | None = None,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.details = details


def error_body(code: str, message: str, details: list[dict[str, str]] | None = None) -> dict[str, Any]:
    error: dict[str, Any] = {"code": code, "message": message}
    if details:
        error["details"] = details
    return {"success": False, "error": error}


# Field-specific messages that the contract spells out.
# Horizon above the per-granularity limit (3 months / 4 weeks) is raised by
# ForecastRequest.check_request and reported on field "horizon" (see _validation_error).
_FIELD_MESSAGES: dict[tuple[str, str], str] = {
    ("horizon", "less_than_equal"): "Horizon prediksi maksimal 4 minggu atau 3 bulan.",
    ("horizon", "greater_than_equal"): "Horizon prediksi minimal 1.",
}


def _loc_to_field(loc: tuple[Any, ...]) -> str:
    """('body', 'series', 0, 'history') -> 'series[0].history'."""
    parts = [p for p in loc if p not in ("body", "query", "path", "header")]
    field = ""
    for part in parts:
        if isinstance(part, int):
            field += f"[{part}]"
        else:
            field += f".{part}" if field else str(part)
    return field or "body"


def _message_for(err: dict[str, Any], field: str) -> str:
    err_type = err.get("type", "")
    ctx = err.get("ctx") or {}
    leaf = field.rsplit(".", 1)[-1].split("[", 1)[0]

    if (leaf, err_type) in _FIELD_MESSAGES:
        return _FIELD_MESSAGES[(leaf, err_type)]
    if err_type == "missing":
        return "Wajib diisi."
    if err_type in ("int_type", "int_parsing", "int_from_float"):
        return "Harus bilangan bulat."
    if err_type in ("float_type", "float_parsing"):
        return "Harus angka."
    if err_type == "greater_than_equal":
        return f"Minimal {ctx.get('ge')}."
    if err_type == "less_than_equal":
        return f"Maksimal {ctx.get('le')}."
    if err_type == "string_pattern_mismatch":
        return "Format tidak valid."
    if err_type == "too_short":
        return f"Minimal {ctx.get('min_length')} item."
    if err_type == "too_long":
        return f"Maksimal {ctx.get('max_length')} item."
    if err_type in ("literal_error", "enum"):
        return f"Nilai harus salah satu dari: {ctx.get('expected')}."
    if err_type == "json_invalid":
        return "Body bukan JSON yang valid."
    if err_type == "value_error" and "error" in ctx:
        return str(ctx["error"])
    return str(err.get("msg", "Nilai tidak valid."))


def install_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def _app_error(_: Request, exc: AppError) -> JSONResponse:
        return JSONResponse(status_code=exc.status_code, content=error_body(exc.code, exc.message, exc.details))

    @app.exception_handler(RequestValidationError)
    async def _validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
        details = []
        for err in exc.errors():
            field = _loc_to_field(tuple(err.get("loc", ())))
            details.append({"field": field, "message": _message_for(err, field)})
        return JSONResponse(
            status_code=422,
            content=error_body("VALIDATION_ERROR", "Input tidak valid.", details),
        )

    @app.exception_handler(StarletteHTTPException)
    async def _http_error(_: Request, exc: StarletteHTTPException) -> JSONResponse:
        if exc.status_code in (404, 405):
            return JSONResponse(
                status_code=exc.status_code,
                content=error_body("NOT_FOUND", "Endpoint tidak ditemukan."),
            )
        logger.warning("Unhandled HTTP error %s: %s", exc.status_code, exc.detail)
        return JSONResponse(
            status_code=exc.status_code,
            content=error_body("INTERNAL_ERROR", "Terjadi kesalahan pada layanan AI."),
        )

    @app.exception_handler(Exception)
    async def _unexpected(_: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unexpected error", exc_info=exc)
        return JSONResponse(
            status_code=500,
            content=error_body("INTERNAL_ERROR", "Terjadi kesalahan pada layanan AI."),
        )

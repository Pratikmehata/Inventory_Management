import logging
import time
import uuid

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError, OperationalError, SQLAlchemyError
from starlette.exceptions import HTTPException as StarletteHTTPException

from . import __version__
from .config import Settings, get_settings
from .logging_config import configure_logging
from .routers import products, system
from .security import RateLimitMiddleware, SecurityHeadersMiddleware

log = logging.getLogger("app")


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    settings.validate_for_runtime()
    configure_logging(settings.log_level, settings.log_json)
    if settings.is_production and not settings.api_key:
        log.warning("API_KEY is not set: POST/PUT/DELETE are open to anyone who can reach this API")

    app = FastAPI(
        title="Inventory API",
        version=__version__,
        description="Inventory management REST API.",
        docs_url=None if settings.is_production else "/docs",
        redoc_url=None if settings.is_production else "/redoc",
        openapi_url=None if settings.is_production else "/openapi.json",
    )

    # Middleware: last added runs first (outermost).
    app.add_middleware(RateLimitMiddleware, per_minute=settings.rate_limit_per_minute)
    app.add_middleware(SecurityHeadersMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "X-API-Key"],
        expose_headers=["X-Total-Count", "X-Request-ID"],
    )

    @app.middleware("http")
    async def request_context(request: Request, call_next):
        request_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex[:16]
        request.state.request_id = request_id
        start = time.perf_counter()
        response = await call_next(request)
        response.headers["X-Request-ID"] = request_id
        log.info(
            "request",
            extra={
                "request_id": request_id,
                "method": request.method,
                "path": request.url.path,
                "status": response.status_code,
                "duration_ms": round((time.perf_counter() - start) * 1000, 1),
                "client": request.client.host if request.client else None,
            },
        )
        return response

    def _rid(request: Request) -> str | None:
        return getattr(request.state, "request_id", None)

    @app.exception_handler(StarletteHTTPException)
    async def http_exc(request: Request, exc: StarletteHTTPException):
        return JSONResponse(
            {"detail": exc.detail, "request_id": _rid(request)},
            status_code=exc.status_code,
            headers=getattr(exc, "headers", None),
        )

    @app.exception_handler(RequestValidationError)
    async def validation_exc(request: Request, exc: RequestValidationError):
        errors = [
            {"field": ".".join(str(p) for p in e["loc"][1:]) or str(e["loc"][0]), "message": e["msg"]}
            for e in exc.errors()
        ]
        detail = "; ".join(f"{e['field']}: {e['message']}" for e in errors)
        return JSONResponse(
            {"detail": detail, "errors": errors, "request_id": _rid(request)}, status_code=422
        )

    @app.exception_handler(IntegrityError)
    async def integrity_exc(request: Request, exc: IntegrityError):
        log.warning("integrity error", extra={"request_id": _rid(request)})
        return JSONResponse(
            {"detail": "Request conflicts with database constraints", "request_id": _rid(request)},
            status_code=409,
        )

    @app.exception_handler(OperationalError)
    async def db_unavailable_exc(request: Request, exc: OperationalError):
        log.error("database unavailable: %s", exc.__class__.__name__, extra={"request_id": _rid(request)})
        return JSONResponse(
            {"detail": "Database temporarily unavailable", "request_id": _rid(request)},
            status_code=503,
            headers={"Retry-After": "5"},
        )

    @app.exception_handler(SQLAlchemyError)
    async def db_exc(request: Request, exc: SQLAlchemyError):
        log.exception("database error", extra={"request_id": _rid(request)})
        return JSONResponse(
            {"detail": "Internal database error", "request_id": _rid(request)}, status_code=500
        )

    @app.exception_handler(Exception)
    async def unhandled_exc(request: Request, exc: Exception):
        log.exception("unhandled error", extra={"request_id": _rid(request)})
        return JSONResponse(
            {"detail": "Internal server error", "request_id": _rid(request)}, status_code=500
        )

    app.include_router(system.router)
    app.include_router(products.router)
    return app


app = create_app()

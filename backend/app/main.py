"""FastAPI application entrypoint: middleware, routers, error handling."""

from __future__ import annotations

import logging
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from .config import get_settings
from .database import Base, engine
from .deps import client_ip
from .routers import account, auth, folders, vault
from .security import auth_limiter, global_limiter

settings = get_settings()

logging.basicConfig(
    level=logging.DEBUG if settings.debug else logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
logger = logging.getLogger("aegis")

API_PREFIX = settings.api_prefix

# Credential-bearing endpoints get the strict limiter. Session endpoints
# (/auth/me, /auth/refresh, /auth/logout) are hit on every page load, so they
# fall under the general limiter instead — otherwise a few tab reloads would
# exhaust the auth budget and log people out.
SENSITIVE_AUTH_PATHS = (
    f"{API_PREFIX}/auth/login",
    f"{API_PREFIX}/auth/register",
    f"{API_PREFIX}/auth/verify-email",
    f"{API_PREFIX}/auth/resend-verification",
    f"{API_PREFIX}/auth/kdf-params",
    f"{API_PREFIX}/auth/forgot-password",
    f"{API_PREFIX}/auth/reset-password",
    f"{API_PREFIX}/auth/change-master-password",
)

SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "geolocation=(), microphone=(), camera=()",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-site",
    "Cache-Control": "no-store",
}


@asynccontextmanager
async def lifespan(app: FastAPI):
    if settings.auto_create_tables:
        Base.metadata.create_all(bind=engine)
        logger.warning("auto_create_tables is on — use migrations in production")
    if settings.dev_mode:
        logger.warning("dev_mode is on: verification and reset tokens are returned by the API")
    yield


app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    description=(
        "Zero-knowledge password manager API. Vault contents arrive and leave as "
        "AES-256-GCM ciphertext; the master password never reaches this server."
    ),
    lifespan=lifespan,
    docs_url=f"{API_PREFIX}/docs" if not settings.is_production else None,
    redoc_url=None,
    openapi_url=f"{API_PREFIX}/openapi.json" if not settings.is_production else None,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Requested-With"],
    expose_headers=["X-Request-ID", "Retry-After"],
    max_age=600,
)


@app.middleware("http")
async def hardening_middleware(request: Request, call_next):
    if request.method == "OPTIONS":
        return await call_next(request)

    path = request.url.path
    ip = client_ip(request)

    # Two-tier rate limiting: strict on credential endpoints, generous elsewhere.
    if path.startswith(SENSITIVE_AUTH_PATHS):
        allowed, retry_after = auth_limiter.check(f"auth:{ip}")
        if not allowed:
            return JSONResponse(
                status_code=429,
                content={"detail": "Too many requests. Please slow down."},
                headers={"Retry-After": str(retry_after), **SECURITY_HEADERS},
            )
    else:
        allowed, retry_after = global_limiter.check(f"api:{ip}")
        if not allowed:
            return JSONResponse(
                status_code=429,
                content={"detail": "Too many requests. Please slow down."},
                headers={"Retry-After": str(retry_after), **SECURITY_HEADERS},
            )

    response = await call_next(request)

    for header, value in SECURITY_HEADERS.items():
        response.headers.setdefault(header, value)
    response.headers["X-Request-ID"] = request.headers.get("x-request-id") or uuid.uuid4().hex
    if settings.is_production:
        response.headers["Strict-Transport-Security"] = "max-age=63072000; includeSubDomains; preload"
    if not path.startswith(f"{API_PREFIX}/docs"):
        response.headers["Content-Security-Policy"] = (
            "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
        )
    return response


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    # Never leak internals (or any vault material) to the client or the log.
    logger.exception("unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error"},
        headers=SECURITY_HEADERS,
    )


@app.get(f"{API_PREFIX}/health", tags=["System"])
def health():
    db_ok = True
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception:  # pragma: no cover - depends on external state
        db_ok = False
    return {
        "status": "ok" if db_ok else "degraded",
        "database": "up" if db_ok else "down",
        "environment": settings.environment,
        "version": app.version,
    }


app.include_router(auth.router, prefix=API_PREFIX)
app.include_router(vault.router, prefix=API_PREFIX)
app.include_router(folders.router, prefix=API_PREFIX)
app.include_router(account.router, prefix=API_PREFIX)

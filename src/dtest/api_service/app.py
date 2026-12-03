import logging
from pathlib import Path

from fastapi import APIRouter, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from src.dtest.api_service import API_PREFIX, errors
from src.dtest.api_service.auth.adapters import load_adapter
from src.dtest.api_service.auth.service import SsoService
from src.dtest.api_service.auth.store import AuthStore
from src.dtest.api_service.paths import OwnPaths, is_own, skip_gaia_auth
from src.dtest.api_service.routers import (
    api_clients,
    artifacts,
    auth,
    batch,
    batch_reports,
    catalog,
    executor,
    images,
    models,
    projects,
    sessions,
    users,
    workflows,
)
from src.dtest.core.config import DTEST_ROOT, Settings
from src.dtest.core.request_context import HEADER as REQUEST_ID_HEADER
from src.dtest.core.request_context import RequestId
from src.dtest.core.services import Services

audit = logging.getLogger("api_service.audit")


class BodyLimit:
    """413 for request bodies over ``max_bytes`` (base64 images).

    A declared Content-Length is refused before reading; a chunked body
    is counted as it is read and stopped once it passes the limit, so no
    request is held in memory whole beyond it.
    """

    def __init__(self, app: ASGIApp, max_bytes: int) -> None:
        self.app, self.max_bytes = app, max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        headers = dict(scope.get("headers") or [])
        length = headers.get(b"content-length", b"")
        if length.isdigit() and int(length) > self.max_bytes:
            await _too_large(send)
            return
        seen = 0

        async def counted() -> Message:
            nonlocal seen
            message = await receive()
            if message["type"] == "http.request":
                seen += len(message.get("body", b""))
                if seen > self.max_bytes:
                    raise HTTPException(413, "Request body is too large.")
            return message

        await self.app(scope, counted, send)


async def _too_large(send: Send) -> None:
    response = errors.error_response(
        413, "too_large", "Request body is too large."
    )
    await response({"type": "http"}, _no_body, send)


async def _no_body() -> Message:
    return {"type": "http.request", "body": b"", "more_body": False}


def docs_urls(settings: Settings) -> dict[str, str | None]:
    """FastAPI's docs arguments: Swagger, ReDoc and the schema only with
    ``DOCS_ENABLED`` (internal network rules: off even on dev)."""
    if settings.docs_enabled:
        return {}  # FastAPI's own default paths
    return {"docs_url": None, "redoc_url": None, "openapi_url": None}


def hide_docs(app: FastAPI) -> None:
    """Removes the docs routes of an app built by someone else (the gaia
    template), for ``DOCS_ENABLED`` off."""
    paths = {app.docs_url, app.redoc_url, app.openapi_url}
    if app.docs_url and app.swagger_ui_oauth2_redirect_url:
        paths.add(app.swagger_ui_oauth2_redirect_url)
    paths.discard(None)
    app.router.routes[:] = [
        r for r in app.router.routes if getattr(r, "path", None) not in paths
    ]
    app.docs_url = app.redoc_url = app.openapi_url = None


def mount_api(app: FastAPI, settings: Settings) -> None:
    api = APIRouter(prefix=API_PREFIX)
    for module in (
        auth,
        users,
        api_clients,
        models,
        projects,
        sessions,
        images,
        workflows,
        catalog,
        executor,
        batch_reports,
    ):
        api.include_router(module.router)
    app.include_router(api)
    app.include_router(auth.root_router)
    app.include_router(artifacts.router)
    app.include_router(batch.router)
    # the view pages' libraries, served here: no CDN in the closed network
    app.mount(
        "/view/assets",
        StaticFiles(directory=Path(__file__).parent / "static/vendor"),
        name="view-assets",
    )
    errors.install(app)
    _caller_headers_together(app)
    # gaia's access key check (dev and up) stays on the template's APIs
    skip_gaia_auth(app)

    # Every middleware below runs on our paths only (OwnPaths): the gaia
    # template's own APIs share this app and must not get any of it.
    app.add_middleware(
        OwnPaths, middleware=BodyLimit, max_bytes=settings.request_max_bytes
    )

    tenant = settings.executor_tenant_id

    async def audit_requests(request: Request, call_next):
        """One audit line per key call and per SSO write (see audit_line)."""
        response = await call_next(request)
        audit_line(request, response.status_code, tenant)
        return response

    app.add_middleware(
        OwnPaths, middleware=BaseHTTPMiddleware, dispatch=audit_requests
    )
    if settings.cors_origins:
        app.add_middleware(
            OwnPaths,
            middleware=CORSMiddleware,
            allow_origins=settings.cors_origins,
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
            expose_headers=[REQUEST_ID_HEADER],
        )
    # outermost: every log line of the request, even a 413, carries the id
    app.add_middleware(OwnPaths, middleware=RequestId)
    if settings.console_enabled:
        app.mount(
            "/dev",
            StaticFiles(directory=DTEST_ROOT / "web/dev", html=True),
            name="dev",
        )


WRITE_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})


def audit_line(request: Request, status: int, tenant: str) -> None:
    """Who did what, in the message itself: the platform's log format may
    print only ``%(message)s``. Keys match the executor's and pr-batch's
    (client, tenant, user, method, path) so Kibana finds all three.

    Key callers: every request. SSO browser users: writes only (reads are
    the screens' polling), as ``client=sso`` in our own tenant.
    """
    state = request.state
    caller = getattr(state, "api_client", None)
    if caller is not None:
        audit.info(
            "api_client_request client=%s tenant=%s user=%s method=%s "
            "path=%s status=%s",
            caller.name,
            caller.tenant,
            getattr(state, "caller_user_id", ""),
            request.method,
            request.url.path,
            status,
        )
        return
    user = getattr(state, "sso_user_id", None)
    if user is not None and request.method in WRITE_METHODS:
        audit.info(
            "sso_write_request client=sso tenant=%s user=%s method=%s "
            "path=%s status=%s",
            tenant,
            user,
            request.method,
            request.url.path,
            status,
        )


def _caller_headers_together(app: FastAPI) -> None:
    """OpenAPI: several security schemes of one operation as one
    requirement (sent together).

    FastAPI lists them as alternatives; Swagger would then send only one.
    Ours has one today (``X-Api-Key``; ``X-User-Id`` is an optional plain
    header since keys have owners), so this only keeps a later second
    scheme from becoming an alternative. Our paths only; other APIs on
    the app are left as they are.
    """
    build = app.openapi

    def openapi() -> dict:
        if app.openapi_schema:
            return app.openapi_schema
        schema = build()
        for path, item in schema.get("paths", {}).items():
            if not is_own(path):
                continue
            for operation in item.values():
                if isinstance(operation, dict) and operation.get("security"):
                    merged: dict = {}
                    for requirement in operation["security"]:
                        merged.update(requirement)
                    operation["security"] = [merged]
        app.openapi_schema = schema
        return schema

    app.openapi = openapi  # ty: ignore[invalid-assignment]


async def stop_api() -> None:
    """Closes the API's own HTTP clients (pr-batch gateway)."""
    await batch.close_clients()


def start_api(app: FastAPI, services: Services) -> None:
    settings = services.settings
    store = AuthStore(services.redis, f"{settings.redis_namespace}:auth")
    app.state.sso = SsoService(
        settings, load_adapter(settings), store, services.db
    )

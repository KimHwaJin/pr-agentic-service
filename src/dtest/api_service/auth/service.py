import logging
import re
import secrets
from html import escape
from urllib.parse import urlencode, urlsplit

from fastapi import HTTPException, Request, Response
from fastapi.responses import HTMLResponse, RedirectResponse
from pydantic import BaseModel

from src.dtest.api_service import API_PREFIX
from src.dtest.api_service.auth.adapters import SsoAdapter
from src.dtest.api_service.auth.sdk import Employee
from src.dtest.api_service.auth.store import AuthFlow, AuthSession, AuthStore
from src.dtest.api_service.users import bind_employee
from src.dtest.core.config import Settings
from src.dtest.core.db import Database
from src.dtest.core.models import User

log = logging.getLogger(__name__)
NO_STORE = {"Cache-Control": "no-store"}
# The login flow of a browser sent to an SSO page that returns to our root
# (the SDK's token page knows only the registered host), not the callback.
LOGIN_FLOW_COOKIE = "agentic_login_flow"
# A callback still unverified may send the browser on once more (the SSO
# login gives the SMSESSION, the workplace token page then the AMTOKEN);
# past that it stops instead of looping through the SSO.
MAX_LOGIN_HOPS = 1


# The page an inactive user ends a login on: a browser navigation, so a
# page and not the JSON error. One wording for a new user not yet
# activated (user_initial_active off) and for one an administrator turned off.
INACTIVE_TITLE = "아직 사용할 수 없는 계정입니다"
INACTIVE_TEXT = (
    "관리자가 계정을 활성화해야 사용할 수 있습니다. 관리자에게 문의하시고, "
    "활성화된 뒤 아래 버튼으로 다시 로그인해 주세요."
)
REFUSED_PAGE = """<!doctype html>
<html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<style>
  body {{ margin: 0; min-height: 100vh; display: flex; align-items: center;
    justify-content: center; background: #f6f7f9; color: #1f2328;
    font-family: -apple-system, "Segoe UI", "Malgun Gothic", sans-serif; }}
  main {{ max-width: 480px; margin: 24px; padding: 36px 32px;
    background: #fff; border: 1px solid #e3e5e8; border-radius: 12px;
    text-align: center; }}
  h1 {{ font-size: 20px; font-weight: 600; margin: 0 0 12px; }}
  p {{ font-size: 14.5px; line-height: 1.6; color: #57606a; margin: 0 0 8px; }}
  .who {{ font-size: 13px; color: #8b949e; margin-bottom: 24px; }}
  a {{ display: inline-block; padding: 9px 20px; border-radius: 8px;
    background: #1f2328; color: #fff; text-decoration: none;
    font-size: 14px; }}
</style></head>
<body><main>
<h1>{title}</h1>
<p>{text}</p>
<p class="who">{name} · 사번 {employee_id}</p>
<a href="{again}">다시 로그인</a>
</main></body></html>
"""


def _refused(user: User, return_to: str, target: str) -> Response:
    """403 for an inactive user, as a page with a way back to the login."""
    again = f"{API_PREFIX}/auth/login/sso?" + urlencode(
        {"return_to": return_to, "target": target}
    )
    response = HTMLResponse(
        REFUSED_PAGE.format(
            title=INACTIVE_TITLE,
            text=INACTIVE_TEXT,
            name=escape(user.name),
            employee_id=escape(user.employee_id),
            again=escape(again),
        ),
        403,
        headers=NO_STORE,
    )
    response.delete_cookie(LOGIN_FLOW_COOKIE, path="/")
    return response


class AuthSessionRead(BaseModel):
    user_id: str
    csrf_token: str
    expires_at: int


class SsoService:
    """Service login on top of the IdP (SSO).

    Login flow, Redis session cookie, CSRF.
    """

    def __init__(
        self,
        settings: Settings,
        adapter: SsoAdapter,
        store: AuthStore,
        db: Database,
    ):
        self.settings, self.adapter, self.store, self.db = (
            settings,
            adapter,
            store,
            db,
        )

    def _destination(self, return_to: str, target: str) -> str:
        s = self.settings
        if target == "docs" and s.docs_enabled:
            return s.public_api_origin + "/docs"
        parsed = urlsplit(return_to)
        if (
            not return_to.startswith("/")
            or return_to.startswith("//")
            or parsed.scheme
            or parsed.netloc
            or any(part in {".", ".."} for part in parsed.path.split("/"))
            or not any(
                parsed.path == root
                or (root != "/" and parsed.path.startswith(root + "/"))
                for root in self._return_roots()
            )
        ):
            raise HTTPException(400, "Invalid return_to.")
        if s.console_enabled and _in_console(parsed.path):
            # the console is served by this API, not the frontend
            return s.public_api_origin + return_to
        return s.frontend_origin + return_to

    def _return_roots(self) -> list[str]:
        roots = list(self.settings.sso_allowed_return_roots)
        if self.settings.console_enabled and "/dev" not in roots:
            roots.append("/dev")
        return roots

    def _checked_entry_url(self, url: str, callback: str) -> str:
        if url == callback:
            return url
        parsed = urlsplit(url)
        if (
            f"{parsed.scheme}://{parsed.netloc}"
            in self.settings.sso_allowed_origins
        ):
            return url
        # origin only (no path or query): it is what SSO_ALLOWED_ORIGINS
        # needs, and it carries no ticket or return URL
        log.warning(
            "sso_login_url_rejected origin=%s://%s allowed=%s",
            parsed.scheme,
            parsed.netloc,
            self.settings.sso_allowed_origins,
        )
        raise HTTPException(502, "SSO returned an invalid login URL.")

    async def _verify(self, request: Request) -> Employee | None:
        try:
            return await self.adapter.verify(request)
        except Exception as exc:  # noqa: BLE001 - never leak SDK internals
            log.warning("sso_verify_failed error_type=%s", type(exc).__name__)
            raise HTTPException(503, "SSO is unavailable.") from None

    async def start(
        self, request: Request, return_to: str = "/", target: str = "app"
    ) -> Response:
        return await self._enter(
            request, return_to, target, from_callback=False
        )

    async def callback(self, request: Request, flow_id: str) -> Response:
        flow = await self.store.consume_flow(flow_id)
        if flow is None:
            log.info("sso_callback_flow_missing")
            raise HTTPException(
                400,
                "Login flow expired or already used. Start login again.",
                headers={
                    **NO_STORE,
                    # forget it, so / does not come back here again
                    "Set-Cookie": f"{LOGIN_FLOW_COOKIE}=; Max-Age=0; Path=/",
                },
            )
        return await self._enter(
            request,
            flow.return_to,
            flow.target,
            from_callback=True,
            hops=flow.hops,
        )

    async def _enter(
        self,
        request: Request,
        return_to: str,
        target: str,
        from_callback: bool,
        hops: int = 0,
    ) -> Response:
        destination = self._destination(return_to, target)
        employee = await self._verify(request)
        if employee is None:
            if from_callback and hops >= MAX_LOGIN_HOPS:
                # the SSO sent the browser back without a cookie we accept;
                # stop here instead of looping through the SSO again
                log.warning("sso_callback_unverified hops=%s", hops)
                raise HTTPException(
                    401,
                    "SSO could not verify the user.",
                    headers=NO_STORE,
                )
            flow_id = secrets.token_urlsafe(32)
            origin = self.settings.public_api_origin
            callback = (
                f"{origin}{API_PREFIX}/auth/login/sso/callback/{flow_id}"
            )
            url = self._checked_entry_url(
                await self.adapter.entry_url(request, callback), callback
            )
            next_hops = hops + 1 if from_callback else 0
            await self.store.create_flow(
                flow_id,
                AuthFlow(return_to, target, next_hops),
                self.settings.login_flow_ttl_seconds,
            )
            log.info(
                "sso_login_redirect target=%s to=%s path=%s hops=%s",
                target,
                "callback" if url == callback else urlsplit(url).netloc,
                "-" if url == callback else urlsplit(url).path,
                next_hops,
            )
            response = RedirectResponse(url, 302, headers=NO_STORE)
            if url != callback:
                self._keep_flow(response, flow_id)
            return response
        async with self.db.sessions() as db:
            user = await bind_employee(
                db,
                employee,
                self.settings.admin_employee_ids,
                self.settings.user_initial_active,
            )
        if not user.is_active:
            log.info("sso_login_disabled user_id=%s", user.id)
            return _refused(user, return_to, target)
        ttl = self.settings.session_ttl_seconds
        sid, _ = await self.store.create_session(user.id, ttl)
        await self.store.revoke_session(
            request.cookies.get(self.settings.session_cookie_name, "")
        )
        log.info(
            "sso_login_ok user_id=%s from_callback=%s", user.id, from_callback
        )
        response = RedirectResponse(destination, 302, headers=NO_STORE)
        response.delete_cookie(LOGIN_FLOW_COOKIE, path="/")
        response.set_cookie(
            self.settings.session_cookie_name,
            sid,
            # the server's idle expiry decides; the cookie lasts to the cap
            max_age=self.settings.session_max_seconds,
            path="/",
            secure=self.settings.cookie_secure,
            httponly=True,
            samesite=self.settings.cookie_samesite,
        )
        return response

    def _keep_flow(self, response: Response, flow_id: str) -> None:
        s = self.settings
        response.set_cookie(
            LOGIN_FLOW_COOKIE,
            flow_id,
            max_age=s.login_flow_ttl_seconds,
            path="/",
            secure=s.cookie_secure,
            httponly=True,
            # sent on the SSO's cross-site redirect back (strict is not)
            samesite="none" if s.cookie_samesite == "none" else "lax",
        )

    def returned(self, request: Request) -> Response:
        """``GET /``: a browser back from an SSO page that returns to our
        root continues its login flow at the callback."""
        flow_id = request.cookies.get(LOGIN_FLOW_COOKIE, "")
        if _FLOW_ID.fullmatch(flow_id):
            # the token page may hand the SDK its answer in the query
            query = request.url.query
            log.info(
                "sso_returned_to_root query_keys=%s",
                ",".join(sorted(request.query_params)) or "-",
            )
            return RedirectResponse(
                f"{API_PREFIX}/auth/login/sso/callback/{flow_id}"
                + (f"?{query}" if query else ""),
                302,
                headers=NO_STORE,
            )
        if self.settings.console_enabled:
            return RedirectResponse("/dev/", 302)
        raise HTTPException(404, "Not found.")

    async def authenticate(self, request: Request) -> AuthSession:
        sid = request.cookies.get(self.settings.session_cookie_name, "")
        session = await self.store.read_session(sid)
        if session is None:
            raise HTTPException(401, "Login required.")
        # who the browser request is, for the audit line (app.py)
        request.state.sso_user_id = session.user_id
        if request.method not in {"GET", "HEAD", "OPTIONS"}:
            token = request.headers.get("x-csrf-token", "")
            if not secrets.compare_digest(
                token.encode(), session.csrf_token.encode()
            ):
                raise HTTPException(
                    403, "A valid X-CSRF-Token header is required."
                )
        return await self.store.touch(
            sid,
            session,
            self.settings.session_ttl_seconds,
            self.settings.session_max_seconds,
        )

    async def session(
        self, request: Request, response: Response
    ) -> AuthSessionRead:
        session = await self.authenticate(request)
        response.headers.update(NO_STORE)
        return AuthSessionRead(
            user_id=session.user_id,
            csrf_token=session.csrf_token,
            expires_at=session.expires_at,
        )

    async def logout(self, request: Request) -> Response:
        await self.authenticate(request)
        await self.store.revoke_session(
            request.cookies.get(self.settings.session_cookie_name, "")
        )
        response = Response(status_code=204, headers=NO_STORE)
        response.delete_cookie(self.settings.session_cookie_name, path="/")
        return response


_FLOW_ID = re.compile(r"[A-Za-z0-9_-]{43}")


def _in_console(path: str) -> bool:
    """The web console's pages (``/dev/``, mounted when console_enabled)."""
    return path == "/dev" or path.startswith("/dev/")

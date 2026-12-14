import re
import time
from typing import Annotated

from fastapi import Depends, Header, HTTPException, Request, Security
from fastapi.security import APIKeyHeader
from sqlalchemy import func, select

from src.dtest.api_service.errors import ApiError, detail
from src.dtest.api_service.services import api_clients
from src.dtest.api_service.services.api_clients import Caller
from src.dtest.core.models import ChatSession, Project, ProjectMember, User
from src.dtest.core.services import Services

USER_ID = re.compile(r"^[a-z0-9][a-z0-9._-]{0,63}$")
PROJECT_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,254}$")


def get_services(request: Request) -> Services:
    return request.app.state.services


_USER_CACHE: dict[str, tuple[float, User]] = {}
USER_CACHE_SECONDS = 30  # role/deactivation changes apply within this window
# owners of other tenants' keys who are no user of ours, until when: the
# gateways ask about them on every call, and "not ours" is the usual answer
_NOT_OURS: dict[str, float] = {}


# Shown in OpenAPI (Swagger "Authorize"); current_user reads the headers.
API_KEY = APIKeyHeader(
    name="X-Api-Key",
    scheme_name="X-Api-Key",
    auto_error=False,
    description="Key of a service or agent (시스템 > API 키). Not with the "
    "SSO cookie: a request with the cookie is decided by it alone.",
)


async def identity_headers(
    x_api_key: Annotated[str | None, Security(API_KEY)] = None,
) -> None:
    """Documents the caller's credential; ``current_user`` checks it.

    ``X-Api-Key`` is all a key caller sends: the user is the key's owner.
    There is no ``X-User-Id`` on our API (2026-12-03): it is not read,
    so one a caller still sends changes nothing.
    """


ProjectHeader = Annotated[
    str | None,
    Header(
        alias="X-Project-Id",
        description="Key callers, optional: the project the call is for.",
    ),
]


async def executor_scope_headers(
    x_project_id: ProjectHeader = None,
    x_session_id: Annotated[
        str | None,
        Header(
            alias="X-Session-Id",
            description="Key callers, optional (needs X-Project-Id): the "
            "session the call is for.",
        ),
    ] = None,
) -> None:
    """Documents the project/session headers of the executor gateway.

    Only the gateways send them on; elsewhere a key caller may still repeat
    the path's ids (``_same_as_path``), but they are not shown there.
    """


async def batch_scope_headers(x_project_id: ProjectHeader = None) -> None:
    """Documents ``X-Project-Id`` of the batch gateway (registration)."""


IdentityHeaders = Annotated[None, Depends(identity_headers)]
ExecutorScopeHeaders = Annotated[None, Depends(executor_scope_headers)]
BatchScopeHeaders = Annotated[None, Depends(batch_scope_headers)]


async def current_user(
    request: Request, _headers: IdentityHeaders = None
) -> User:
    """The SSO user of the cookie, else the owner of the caller's key.

    A request with the session cookie is decided by SSO alone (CSRF
    included). Without it, ``X-Api-Key`` names an active api client of
    our tenant, and the user is that key's owner (``key_identity``).
    There is no keyless mode. The caller is kept on
    ``request.state.api_client`` (None for SSO).
    """
    services = get_services(request)
    request.state.api_client = None
    if request.cookies.get(services.settings.session_cookie_name):
        return await _session_user(request, services)
    _, _, user = await key_identity(request, services)
    assert user is not None
    return user


async def user_or_service(
    request: Request, _headers: IdentityHeaders = None
) -> User | None:
    """``current_user``, but a key of another tenant passes too (None).

    For reads that are no one's (the configured models, the catalog).
    """
    services = get_services(request)
    request.state.api_client = None
    if request.cookies.get(services.settings.session_cookie_name):
        return await _session_user(request, services)
    _, _, user = await key_identity(request, services, user_required=False)
    return user


async def sso_user(request: Request) -> User:
    """The user of the SSO session cookie; key callers are refused.

    For the APIs only a person in the browser uses (administration, the
    dev role switch). It takes no caller headers, so OpenAPI shows none.
    """
    services = get_services(request)
    settings = services.settings
    request.state.api_client = None
    if not request.cookies.get(settings.session_cookie_name):
        if request.headers.get("x-api-key"):
            raise HTTPException(403, "This API needs an SSO login.")
        raise HTTPException(401, "Login required.")
    return await _session_user(request, services)


async def _session_user(request: Request, services: Services) -> User:
    session = await request.app.state.sso.authenticate(request)
    user = await _user(services, session.user_id)
    if user is None or not user.is_active:
        raise HTTPException(401, "Login required.")
    return user


async def key_identity(
    request: Request,
    services: Services,
    user_required: bool = True,
    gateway: bool = False,
) -> tuple[Caller, str | None, User | None]:
    """(api client, user id to send on, our user) of a keyed request.

    The user is the key's owner (``api_clients.owner_user_id``). No header
    names one: ``X-User-Id`` is not read at all, so a caller cannot ask to
    be anyone else. A key of our tenant is one of our active users'. A
    key of another tenant works in that tenant's own space, and only
    through the executor and batch gateways (``gateway``): anywhere else
    it is 403, whoever its owner is, since the same employee id is the
    same person in every tenant and would otherwise open our user's
    projects. Its owner is refused once we deactivated that person
    (unknown ones pass). ``user_required`` False (``/models``, the
    catalog): reads that are no one's, which a key of another tenant may
    make too (no user: None).
    """
    caller = await _caller(request, services)
    request.state.api_client = caller
    _same_as_path(request)
    owner = caller.owner
    if not owner:
        raise ApiError(
            401,
            "invalid_api_key",
            "This key has no owner; have a new key issued.",
        )
    request.state.caller_user_id = owner
    if caller.tenant != services.settings.executor_tenant_id:
        if not gateway:
            if not user_required:
                return caller, None, None
            raise ApiError(
                403,
                "FORBIDDEN",
                "A key of another tenant works only through the executor "
                "and batch gateways.",
            )
        # the same employee id is the same person in every tenant: one we
        # deactivated is stopped here too (unknown ones pass)
        if not await _ours_and_inactive(services, owner):
            return caller, owner, None
        raise HTTPException(403, "Unknown or inactive user.")
    user = await _user(services, owner)
    if user is None or not user.is_active:
        raise HTTPException(403, "Unknown or inactive user.")
    request.state.caller_user_id = user.id
    return caller, user.id, user


async def _ours_and_inactive(services: Services, owner: str) -> bool:
    """Whether the owner of another tenant's key is a user we deactivated.

    Most such owners are no user of ours at all, and ``_user`` does not
    keep that answer (a first login must be seen at once), so each gateway
    call would ask the database twice. Here it is kept as long as a user
    is: someone who becomes our user and is deactivated within the window
    passes until it ends, as a deactivation already does.
    """
    now = time.monotonic()
    if _NOT_OURS.get(owner, 0) > now:
        return False
    known = await _user(services, owner)
    if known is None:
        if len(_NOT_OURS) > 10000:
            _NOT_OURS.clear()
        _NOT_OURS[owner] = now + USER_CACHE_SECONDS
        return False
    return not known.is_active


async def key_owner(services: Services, tenant: str, user_id: str) -> str:
    """The owner to store on a key issued for ``tenant`` (422 otherwise).

    Our tenant: one of our active users, kept as ``users.id``. Another
    tenant: an SSO employee id (``EMPLOYEE_ID_PATTERN``) or a system
    account, lowercased; one we deactivated gets no key.
    """
    owner = user_id.strip().lower()
    if not USER_ID.fullmatch(owner):
        raise HTTPException(422, "user_id is malformed.")
    known = await _user(services, owner)
    if tenant == services.settings.executor_tenant_id:
        if known is None or not known.is_active:
            raise HTTPException(422, "user_id is not one of our active users.")
        return known.id
    pattern = services.settings.employee_id_pattern
    if (
        pattern
        and not owner.startswith(services.settings.service_user_prefix)
        and not re.fullmatch(pattern, owner)
    ):
        raise HTTPException(422, "user_id is not an employee id.")
    if known is not None and not known.is_active:
        raise HTTPException(422, "user_id is a deactivated user.")
    return owner


# query filters a gateway never passes on as given: the headers and the
# key's kind decide whose rows a read covers
SCOPE_QUERY = {"user_id", "tenant_id"}


def gateway_scope(
    request: Request, caller: Caller, user_id: str
) -> tuple[str | None, dict[str, str]]:
    """(``X-User-Id`` to send on, query to send on) of a key caller's
    executor or pr-batch gateway call. ``user_id`` is the key's owner.

    What a read covers comes from the key's kind. A standard key (일반키)
    reads only its owner's rows: the owner goes on as ``X-User-Id``, and
    a ``user_id`` query naming anyone else is 403. A master key (마스터키)
    reads the whole tenant: no ``X-User-Id`` goes on, and ``user_id``
    goes on as the filter. Writes are made by the owner whatever the kind.
    """
    params = {
        k: v for k, v in request.query_params.items() if k not in SCOPE_QUERY
    }
    wanted = request.query_params.get("user_id", "").strip().lower() or None
    if wanted is not None and not USER_ID.fullmatch(wanted):
        raise ApiError(
            400,
            "INVALID_IDENTITY",
            "user_id is malformed.",
            [detail(["query", "user_id"], "string_pattern_mismatch")],
        )
    if request.method != "GET":
        return user_id, params
    if caller.master:
        if wanted:
            params["user_id"] = wanted
        return None, params
    if wanted and wanted != user_id:
        raise ApiError(
            403,
            "FORBIDDEN",
            "A standard key reads only its owner's own; "
            "leave user_id out or name the owner.",
            [detail(["query", "user_id"], "user_filter_not_allowed")],
        )
    return user_id, params


async def _caller(request: Request, services: Services) -> Caller:
    key = request.headers.get("x-api-key", "")
    if key:
        caller = await api_clients.verify(services, key)
        if caller is None:
            raise ApiError(401, "invalid_api_key", "Unknown API key.")
        return caller
    raise HTTPException(401, "Login required.")


def identity_header(
    request: Request, name: str, pattern: re.Pattern, lower: bool = False
) -> str | None:
    """A caller's identity header, checked (400 when malformed)."""
    value = request.headers.get(name, "").strip()
    if not value:
        return None
    if lower:
        value = value.lower()
    if not pattern.fullmatch(value) or value == "unscoped":
        raise invalid_identity(f"{name} is malformed.")
    return value


def invalid_identity(detail: str) -> ApiError:
    return ApiError(400, "INVALID_IDENTITY", detail)


def _same_as_path(request: Request) -> None:
    """X-Project-Id / X-Session-Id may only repeat the path's ids."""
    project = identity_header(request, "x-project-id", PROJECT_ID)
    session = request.headers.get("x-session-id", "").strip()
    if session and not project:
        raise invalid_identity("X-Session-Id needs X-Project-Id.")
    path = request.path_params
    if project and "project_id" in path and path["project_id"] != project:
        raise invalid_identity("X-Project-Id differs from the path.")
    if session and "session_id" in path and path["session_id"] != session:
        raise invalid_identity("X-Session-Id differs from the path.")


async def _user(services: Services, user_id: str) -> User | None:
    """Our user by ``users.id``, else by employee id (key callers)."""
    cached = _USER_CACHE.get(user_id)
    if cached and cached[0] > time.monotonic():
        return cached[1]
    async with services.db.sessions() as db:
        # users.id: a lowercased employee id (or a uuid from before)
        user = await db.get(User, user_id)
        if user is None:
            user = await db.scalar(
                select(User).where(func.lower(User.employee_id) == user_id)
            )
    if len(_USER_CACHE) > 10000:
        _USER_CACHE.clear()
    if user is not None:
        _USER_CACHE[user_id] = (time.monotonic() + USER_CACHE_SECONDS, user)
    return user


def caller_of(request: Request) -> Caller | None:
    """The api client of a key request (after ``current_user``)."""
    return getattr(request.state, "api_client", None)


def forget_user(user_id: str) -> None:
    """Drop the cached user so a role change applies to the next request."""
    _USER_CACHE.pop(user_id, None)


async def admin_user(
    request: Request, user: Annotated[User, Depends(sso_user)]
) -> User:
    """An administrator's SSO login. As a route dependency it takes no
    caller headers; called with ``current_user``'s user it refuses keys."""
    if caller_of(request) is not None:
        raise HTTPException(403, "Administrator APIs need an SSO login.")
    if user.role != "admin":
        raise HTTPException(403, "Administrator only.")
    return user


ServicesDep = Annotated[Services, Depends(get_services)]
UserDep = Annotated[User, Depends(current_user)]
AdminDep = Annotated[User, Depends(admin_user)]
SsoUserDep = Annotated[User, Depends(sso_user)]
UserOrServiceDep = Annotated[User | None, Depends(user_or_service)]

WRITE_ROLES = {"owner", "editor"}


async def project_for(
    services: Services, user: User, project_id: str, write: bool = False
) -> Project:
    """Membership decides access.

    Owner today; editor/viewer when projects are shared.
    """
    async with services.db.sessions() as db:
        row = (
            await db.execute(
                select(Project, ProjectMember.role)
                .join(ProjectMember, ProjectMember.project_id == Project.id)
                .where(
                    Project.id == project_id,
                    ProjectMember.user_id == user.id,
                    Project.deleted_at.is_(None),
                )
            )
        ).first()
    if row is None:
        raise HTTPException(404, "Project not found.")
    project, role = row
    if write and role not in WRITE_ROLES:
        raise HTTPException(403, "Read-only access to this project.")
    return project


async def session_for(
    services: Services, user: User, session_id: str, write: bool = False
) -> ChatSession:
    async with services.db.sessions() as db:
        session = await db.get(ChatSession, session_id)
    if session is None or session.deleted_at is not None:
        raise HTTPException(404, "Session not found.")
    await project_for(services, user, session.project_id, write)
    return session

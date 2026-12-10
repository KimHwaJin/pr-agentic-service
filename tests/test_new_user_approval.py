"""USER_INITIAL_ACTIVE off: a first login creates the user inactive until an
administrator activates them; the login ends on a page that says so."""

from types import SimpleNamespace
from typing import Any, cast

import pytest
from fastapi import Request
from sqlalchemy.dialects import postgresql

from src.dtest.api_service import users as users_module
from src.dtest.api_service.auth import service as service_module
from src.dtest.api_service.auth.sdk import Employee
from src.dtest.api_service.auth.service import SsoService
from src.dtest.api_service.users import bind_employee
from src.dtest.core.config import Settings
from src.dtest.core.models import User


class Db:
    """Keeps the values of the user insert; the row it would create."""

    def __init__(self):
        self.values: dict[str, Any] = {}
        self.added: list[Any] = []

    async def scalar(self, statement):
        if statement.is_insert:
            params = statement.compile(dialect=postgresql.dialect()).params
            self.values = dict(params)
            return params["id"]
        return User(
            **{
                k: self.values[k]
                for k in ("id", "employee_id", "name", "role", "is_active")
            },
        )

    def add(self, row):
        self.added.append(row)

    async def flush(self):
        pass

    async def commit(self):
        pass


def _employee(employee_id: str) -> Employee:
    return cast(
        Any,
        SimpleNamespace(
            employee_id=employee_id,
            name="홍길동",
            english_name=None,
            department=None,
            email=None,
        ),
    )


async def _bind(employee_id: str, **kw) -> User:
    return await bind_employee(
        cast(Any, Db()), _employee(employee_id), ["A1"], **kw
    )


async def test_a_first_login_is_active_by_default():
    user = await _bind("E1")
    assert user.is_active is True


async def test_a_first_login_is_inactive_when_turned_off():
    user = await _bind("E1", user_initial_active=False)
    assert (user.role, user.is_active) == ("user", False)


async def test_an_administrator_starts_active_either_way():
    user = await _bind("A1", user_initial_active=False)
    assert (user.role, user.is_active) == ("admin", True)


class Adapter:
    async def verify(self, request):
        return _employee("E1")


class Sessions:
    def __call__(self):
        return self

    async def __aenter__(self):
        return None

    async def __aexit__(self, *exc):
        return False


def _request() -> Request:
    return Request(
        {
            "type": "http",
            "method": "GET",
            "path": "/",
            "query_string": b"",
            "headers": [],
        }
    )


@pytest.fixture
def login(monkeypatch):
    seen: dict[str, Any] = {}

    async def run(**settings):
        async def bind(db, employee, admin_ids, user_initial_active=True):
            seen["user_initial_active"] = user_initial_active
            return User(
                id="e1",
                employee_id="E1",
                name="<b>홍길동</b>",
                role="user",
                is_active=False,
            )

        monkeypatch.setattr(service_module, "bind_employee", bind)
        service = SsoService(
            Settings(
                public_api_origin="https://agentic.corp",
                web_console_enabled=True,
                **settings,
            ),
            cast(Any, Adapter()),
            cast(Any, None),
            cast(Any, SimpleNamespace(sessions=Sessions())),
        )
        response = await service.start(_request(), "/dev/?a=1&b=2")
        return response, seen

    return run


async def test_an_inactive_user_ends_the_login_on_a_page(login):
    response, seen = await login(user_initial_active=False)
    assert seen["user_initial_active"] is False
    body = response.body.decode()
    assert response.status_code == 403
    assert response.headers["content-type"].startswith("text/html")
    assert response.headers["cache-control"] == "no-store"
    assert "아직 사용할 수 없는 계정입니다" in body
    # back to the same place once activated; values are escaped
    assert (
        'href="/api/v1/auth/login/sso?'
        'return_to=%2Fdev%2F%3Fa%3D1%26b%3D2&amp;target=app"' in body
    )
    assert "<b>" not in body and "&lt;b&gt;홍길동" in body


async def test_new_users_are_active_unless_configured(login):
    _, seen = await login()
    assert seen["user_initial_active"] is True


def test_bind_employee_is_what_the_login_calls():
    assert service_module.bind_employee is users_module.bind_employee

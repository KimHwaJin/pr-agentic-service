import asyncio
import json
from types import SimpleNamespace
from typing import Any, cast

import httpx
import pytest
from fastapi import HTTPException
from starlette.requests import Request

from src.dtest.api_service.errors import ApiError
from src.dtest.api_service.routers import executor as relay
from src.dtest.api_service.routers.executor import _match
from src.dtest.api_service.services.api_clients import Caller
from src.dtest.core.config import Settings
from src.dtest.core.executor.client import ExecutorClient

E = "674ff370-c4c6-42c4-a423-eba72d18352b"


def _access(method: str, path: str) -> tuple[Any, bool] | None:
    route = _match(method, path)
    return route[1:] if route else None


def test_browser_routes():
    assert _access("GET", "executions") == ("list", True)
    route = _match("GET", f"executions/{E}/steps")
    assert route and route[1] == "execution" and route[0]["execution"] == E
    assert _access("GET", f"executions/{E}/attempts") == ("admin", False)
    assert _access("GET", f"executions/{E}/kernel-usage") == (
        "execution",
        True,
    )
    assert _access("GET", f"runtime-targets/{E}/kernels") == ("ops", False)
    assert _access("POST", "runtime-targets") == ("ops", False)
    assert _access("POST", f"runtime-targets/{E}/drain") == ("ops", False)
    assert _access("POST", "maintenance/drain") == ("ops", False)
    assert _access("DELETE", f"runtime-targets/{E}") == ("ops", False)
    assert _access("DELETE", f"runtime-targets/{E}/kernels/{E}") == (
        "ops",
        False,
    )
    for kernel in ["..", ".", "a/b", "", "a" * 256]:
        assert (
            _match("DELETE", f"runtime-targets/{E}/kernels/{kernel}") is None
        )
    for method, path in [
        ("GET", f"executions/{E}/../../maintenance"),
        ("GET", "executions/not-a-uuid"),
        ("DELETE", f"executions/{E}"),
    ]:
        assert _match(method, path) is None


def test_key_callers_may_write_but_not_operate():
    for method, path in [
        ("POST", "executions"),
        ("POST", f"executions/{E}/operations"),
        ("POST", f"executions/{E}/finalize"),
        ("POST", f"executions/{E}/cancel"),
        ("POST", f"executions/{E}/retry"),
        ("POST", f"executions/{E}/artifacts"),
        ("GET", f"artifacts/{E}/content"),
        ("GET", f"executions/{E}/notebook/cells/3"),
    ]:
        route = _access(method, path)
        assert route is not None and route[1] is True, path
        # browser: reads only, but an administrator's cancel
        assert (
            route[0] is None
            or method == "GET"
            or (route[0] == "cancel" and path.endswith("/cancel"))
        )
    for path in [
        f"executions/{E}/diagnostics",
        "runtime-targets",
        "runtime-pools",
        "maintenance",
    ]:
        route = _access("GET", path)
        assert route is not None and route[1] is False


# --- forwarding ------------------------------------------------------------


def _services(
    sent: list[httpx.Request], admin_key: str = "", api_key: str = "exe_ours"
):
    def handle(request: httpx.Request) -> httpx.Response:
        sent.append(request)
        return httpx.Response(200, json={"ok": True})

    executor = ExecutorClient(
        "http://executor", 5, api_key, admin_key, "pr-agentic"
    )
    executor.http = httpx.AsyncClient(
        base_url="http://executor/api/v1",
        transport=httpx.MockTransport(handle),
    )
    return SimpleNamespace(
        settings=Settings(executor_tenant_id="pr-agentic"), executor=executor
    )


def _request(method: str, path: str, headers: dict[str, str], body=b""):
    async def receive():
        return {"type": "http.request", "body": body, "more_body": False}

    return Request(
        {
            "type": "http",
            "method": method,
            "path": f"/api/v1/executor/{path}",
            "query_string": b"limit=5",
            "headers": [
                (k.lower().encode(), v.encode()) for k, v in headers.items()
            ],
        },
        receive,
    )


def _as_caller(services, method, path, headers, body=b"", tenant="partner"):
    caller = Caller("c-1", "partner-agent", tenant)
    user = SimpleNamespace(id="u-1", role="user")
    response = asyncio.run(
        relay._for_caller(
            cast(Any, services),
            _request(method, path, headers, body),
            path,
            caller,
            user.id,
            cast(Any, user),
        )
    )
    return response


def test_key_caller_goes_as_its_tenant_with_our_key():
    sent: list[httpx.Request] = []
    body = json.dumps({"idempotency_key": "k"}).encode()
    response = _as_caller(
        _services(sent),
        "POST",
        "executions",
        {
            "X-Api-Key": "pas_live_theirs",
            "X-Tenant-Id": "someone-else",
            "X-Project-Id": "their-project",
            "X-Session-Id": "their-session",
            "Content-Type": "application/json",
        },
        body,
    )
    assert response.status_code == 200
    headers = sent[0].headers
    assert headers["x-api-key"] == "exe_ours"
    assert headers["x-tenant-id"] == "partner"
    assert headers["x-user-id"] == "u-1"
    # another tenant's project is its own: passed on after a form check
    assert headers["x-project-id"] == "their-project"
    assert headers["x-session-id"] == "their-session"
    assert sent[0].content == body
    assert sent[0].url.params["limit"] == "5"


def test_key_caller_of_our_tenant_needs_project_membership(monkeypatch):
    async def not_member(services, user, project_id, write=False):
        raise HTTPException(404, "Project not found.")

    monkeypatch.setattr(relay, "project_for", not_member)
    with pytest.raises(HTTPException) as err:
        _as_caller(
            _services([]),
            "GET",
            "executions",
            {"X-Project-Id": "someone-elses"},
            tenant="pr-agentic",
        )
    assert err.value.status_code == 404


def test_operator_routes_need_the_operator_key():
    match = _match("GET", "runtime-targets")
    assert match is not None
    admin = cast(Any, SimpleNamespace(id="a-1", role="admin"))
    with pytest.raises(ApiError) as err:
        asyncio.run(
            relay._for_user(
                cast(Any, _services([])),
                _request("GET", "runtime-targets", {}),
                "runtime-targets",
                match,
                admin,
            )
        )
    assert err.value.status == 503
    sent: list[httpx.Request] = []
    asyncio.run(
        relay._for_user(
            cast(Any, _services(sent, admin_key="exe_ops")),
            _request("GET", "runtime-targets", {}),
            "runtime-targets",
            match,
            admin,
        )
    )
    assert sent[0].headers["x-api-key"] == "exe_ops"
    assert sent[0].headers["x-user-id"] == "a-1"
    assert "x-tenant-id" not in sent[0].headers


def test_browser_list_is_scoped_by_the_user_header(monkeypatch):
    async def member(services, user, params):
        return None

    monkeypatch.setattr(relay, "scope_execution_list", member)
    match = _match("GET", "executions")
    assert match is not None
    sent: list[httpx.Request] = []
    user = cast(Any, SimpleNamespace(id="u-9", role="user"))
    request = _request("GET", "executions", {"X-User-Id": "spoof"})
    request.scope["query_string"] = b"user_id=spoof&tenant_id=x&status=RUNNING"
    asyncio.run(
        relay._for_user(
            cast(Any, _services(sent)), request, "executions", match, user
        )
    )
    assert sent[0].headers["x-user-id"] == "u-9"
    assert dict(sent[0].url.params) == {"status": "RUNNING"}


def test_admin_user_filter_becomes_the_user_header():
    match = _match("GET", "executions")
    assert match is not None
    sent: list[httpx.Request] = []
    admin = cast(Any, SimpleNamespace(id="a-1", role="admin"))
    request = _request("GET", "executions", {})
    request.scope["query_string"] = b"user_id=U-7&trigger_type=INTERACTIVE"
    asyncio.run(
        relay._for_user(
            cast(Any, _services(sent)), request, "executions", match, admin
        )
    )
    assert sent[0].headers["x-user-id"] == "u-7"
    assert dict(sent[0].url.params) == {"trigger_type": "INTERACTIVE"}


def test_relay_docs_list_the_key_routes():
    text = relay.relay_description()
    keyed = text.split("by the key's owner:")[1].split("Runtime,")[0]
    assert "| POST | `/executions` |" in keyed
    assert "| GET | `/executions/{execution_id}/steps/{id}` |" in keyed
    assert "`/executions/{execution_id}/notebook/cells/{n}`" in keyed
    for internal in (
        "attempts",
        "diagnostics",
        "runtime-",
        "maintenance",
        "event-streams",
    ):
        assert internal not in keyed


def _operator_post(path: str, body: bytes) -> httpx.Request:
    match = _match("POST", path)
    assert match is not None
    admin = cast(Any, SimpleNamespace(id="a-1", role="admin"))
    sent: list[httpx.Request] = []
    asyncio.run(
        relay._for_user(
            cast(Any, _services(sent, admin_key="exe_ops")),
            _request("POST", path, {}, body),
            path,
            match,
            admin,
        )
    )
    return sent[0]


def test_operator_writes_go_unchanged_as_the_admin():
    body = json.dumps({"idempotency_key": "k", "name": "x"}).encode()
    sent = _operator_post("runtime-targets", body)
    # the executor records the admin from X-User-Id; the body is theirs
    assert sent.content == body
    assert sent.headers["x-user-id"] == "a-1"
    assert sent.headers["x-api-key"] == "exe_ops"


def test_operator_post_without_a_body_sends_none():
    sent = _operator_post(f"runtime-targets/{E}/probe", b"")
    assert sent.content == b""
    assert "content-type" not in sent.headers


# --- standard (일반) and master (마스터) keys -----------------------------


def _keyed_read(kind: str, query: bytes, method: str = "GET"):
    sent: list[httpx.Request] = []
    services = _services(sent)
    request = _request(method, "executions", {"X-Api-Key": "pas_live_x"})
    request.scope["query_string"] = query
    caller = Caller("c-1", "partner-agent", "partner", kind)
    asyncio.run(
        relay._for_caller(
            cast(Any, services), request, "executions", caller, "e100", None
        )
    )
    return sent[0]


def test_standard_key_reads_only_its_users_own():
    sent = _keyed_read("standard", b"status=RUNNING&tenant_id=x")
    assert sent.headers["x-user-id"] == "e100"
    assert dict(sent.url.params) == {"status": "RUNNING"}
    # naming the same user is allowed (and needs no filter)
    sent = _keyed_read("standard", b"user_id=E100")
    assert sent.headers["x-user-id"] == "e100"
    assert "user_id" not in sent.url.params


def test_standard_key_may_not_filter_by_another_user():
    with pytest.raises(ApiError) as err:
        _keyed_read("standard", b"user_id=e200")
    assert (err.value.status, err.value.code) == (403, "FORBIDDEN")


def test_master_key_reads_the_tenant_and_filters_by_query():
    sent = _keyed_read("master", b"status=RUNNING")
    assert "x-user-id" not in sent.headers
    assert sent.headers["x-tenant-id"] == "partner"
    assert dict(sent.url.params) == {"status": "RUNNING"}
    sent = _keyed_read("master", b"user_id=E200")
    assert "x-user-id" not in sent.headers
    assert sent.url.params["user_id"] == "e200"


def test_writes_go_for_the_caller_whatever_the_key():
    for kind in ("standard", "master"):
        sent = _keyed_read(kind, b"user_id=e200", method="POST")
        assert sent.headers["x-user-id"] == "e100"
        assert "user_id" not in sent.url.params


def test_malformed_user_filter_is_refused():
    with pytest.raises(ApiError) as err:
        _keyed_read("master", b"user_id=Bad%20Id")
    assert (err.value.status, err.value.code) == (400, "INVALID_IDENTITY")


def _admin_read(path: str, query: bytes, role: str = "admin"):
    match = _match("GET", path)
    assert match is not None
    sent: list[httpx.Request] = []
    user = cast(Any, SimpleNamespace(id="a-1", role=role))
    request = _request("GET", path, {})
    request.scope["query_string"] = query
    asyncio.run(
        relay._for_user(cast(Any, _services(sent)), request, path, match, user)
    )
    return sent[0]


def test_admin_reads_another_tenant_by_query():
    sent = _admin_read("executions", b"tenant_id=partner-a&status=QUEUED")
    assert sent.headers["x-tenant-id"] == "partner-a"
    assert sent.headers["x-api-key"] == "exe_ours"
    assert dict(sent.url.params) == {"status": "QUEUED"}
    for path in (f"executions/{E}", f"executions/{E}/attempts"):
        assert (
            _admin_read(path, b"tenant_id=partner-a").headers["x-tenant-id"]
            == "partner-a"
        )
    # without it: our own tenant
    ours = _admin_read("executions", b"")
    assert ours.headers["x-tenant-id"] == "pr-agentic"


def test_tenant_query_is_checked_and_admin_only(monkeypatch):
    for bad in (b"tenant_id=Bad_Tenant", b"tenant_id=dlq"):
        with pytest.raises(HTTPException) as err:
            _admin_read("executions", bad)
        assert err.value.status_code == 422

    async def member(services, user, params):
        return None

    monkeypatch.setattr(relay, "scope_execution_list", member)
    sent = _admin_read("executions", b"tenant_id=partner-a", role="user")
    assert sent.headers["x-tenant-id"] == "pr-agentic"


# --- Redis event Streams (administrators, with the operator key) ------------

STREAMS = [
    "event-streams",
    "event-streams/partner-a",
    "event-streams/partner-a/entries",
    "event-streams/partner-a/groups/agent-execution-events/pending",
]


def _stream_read(path: str, query: bytes = b"", role: str = "admin"):
    match = _match("GET", path)
    assert match is not None
    sent: list[httpx.Request] = []
    user = cast(Any, SimpleNamespace(id="a-1", role=role))
    request = _request("GET", path, {})
    request.scope["query_string"] = query
    asyncio.run(
        relay._for_user(
            cast(Any, _services(sent, admin_key="exe_ops")),
            request,
            path,
            match,
            user,
        )
    )
    return sent[0]


def test_event_streams_go_to_the_executor_as_the_admin():
    for path in STREAMS:
        assert _access("GET", path) == ("ops", False), path
        sent = _stream_read(path)
        assert sent.url.path == f"/api/v1/{path}"
        assert sent.headers["x-api-key"] == "exe_ops"
        assert sent.headers["x-user-id"] == "a-1"
        assert "x-tenant-id" not in sent.headers
    # reads only, and only a well-formed tenant and group
    for method, path in [
        ("POST", "event-streams"),
        ("DELETE", "event-streams/partner-a"),
        ("GET", "event-streams/Bad_Tenant/entries"),
        ("GET", "event-streams/partner-a/groups/a/b/pending"),
        ("GET", "event-streams/partner-a/groups/a?b/pending"),
        ("GET", "event-streams/partner-a/groups"),
    ]:
        assert _match(method, path) is None, path


def test_event_stream_queries_go_unchanged():
    query = {
        "limit": "20",
        "before": "1795062650791-0",
        "execution_id": E,
        "event_type": "execution.completed",
    }
    sent = _stream_read(
        "event-streams/partner-a/entries",
        "&".join(f"{k}={v}" for k, v in query.items()).encode(),
    )
    assert dict(sent.url.params) == query
    sent = _stream_read(
        "event-streams/partner-a/groups/g-1/pending",
        b"consumer=agent-7d9f&min_idle_ms=60000",
    )
    assert dict(sent.url.params) == {
        "consumer": "agent-7d9f",
        "min_idle_ms": "60000",
    }


def test_event_streams_are_for_administrators_only():
    for path in STREAMS:
        with pytest.raises(HTTPException) as err:
            _stream_read(path, role="user")
        assert err.value.status_code == 403
        # key callers: not a route of theirs (the relay answers 404)
        route = _match("GET", path)
        assert route is not None and route[2] is False


# --- an administrator's cancel (the browser's one execution write) ----------


def _cancel(
    monkeypatch,
    query: bytes = b"",
    role: str = "admin",
    waiting: str | None = None,
    cancel_status: int = 202,
):
    """(response, executor requests, runs cancelled here)."""
    sent: list[httpx.Request] = []
    runs: list[tuple[str, str]] = []

    def handle(request: httpx.Request) -> httpx.Response:
        sent.append(request)
        if request.method == "GET":
            context = {"user_id": "e100", "project_id": "p-1"}
            return httpx.Response(200, json={"context": context})
        if cancel_status != 202:
            error = {"code": "INVALID_STATE_TRANSITION", "message": "over"}
            return httpx.Response(cancel_status, json={"error": error})
        return httpx.Response(202, json={"execution_id": E})

    services = _services([])
    services.executor.http = httpx.AsyncClient(
        base_url="http://executor/api/v1",
        transport=httpx.MockTransport(handle),
    )

    async def waiting_run(services, execution_id):
        return waiting

    async def request_cancel(services, run_id, reason):
        assert not [r for r in sent if r.method == "POST"]  # run first
        runs.append((run_id, reason))

    monkeypatch.setattr(relay, "_waiting_run", waiting_run)
    monkeypatch.setattr(relay, "request_cancel", request_cancel)
    path = f"executions/{E}/cancel"
    match = _match("POST", path)
    assert match is not None and match[1] == "cancel"
    request = _request("POST", path, {})
    request.scope["query_string"] = query
    user = cast(Any, SimpleNamespace(id="a-1", role=role))
    response = asyncio.run(
        relay._for_user(cast(Any, services), request, path, match, user)
    )
    return response, sent, runs


def test_admin_cancels_an_execution_in_its_owners_name(monkeypatch):
    response, sent, runs = _cancel(monkeypatch)
    assert response.status_code == 202
    assert json.loads(response.body) == {
        "execution_id": E,
        "cancelled_run_id": None,
    }
    read, cancel = sent
    assert (read.method, read.url.path) == (
        "GET",
        f"/api/v1/executions/{E}",
    )
    assert "x-user-id" not in read.headers
    assert cancel.url.path == f"/api/v1/executions/{E}/cancel"
    # the executor takes a cancel from the execution's user only
    assert cancel.headers["x-user-id"] == "e100"
    assert cancel.headers["x-project-id"] == "p-1"
    assert cancel.headers["x-tenant-id"] == "pr-agentic"
    assert cancel.headers["x-api-key"] == "exe_ours"
    body = json.loads(cancel.content)
    assert body["idempotency_key"] == f"admin-cancel:{E}"
    assert "a-1" in body["reason"]  # who asked
    assert runs == []


def test_admin_cancels_in_another_tenant(monkeypatch):
    _, sent, _ = _cancel(monkeypatch, b"tenant_id=partner-a", waiting="r-1")
    assert [r.headers["x-tenant-id"] for r in sent] == ["partner-a"] * 2
    with pytest.raises(HTTPException) as err:
        _cancel(monkeypatch, b"tenant_id=Bad_Tenant")
    assert err.value.status_code == 422


def test_cancel_stops_the_chat_run_waiting_for_the_execution(monkeypatch):
    for query in (b"", b"tenant_id=pr-agentic"):
        response, sent, runs = _cancel(monkeypatch, query, waiting="r-1")
        assert [r[0] for r in runs] == ["r-1"]
        assert json.loads(response.body)["cancelled_run_id"] == "r-1"
        assert len(sent) == 2
    # another tenant's executions are no runs of ours
    assert _cancel(monkeypatch, b"tenant_id=partner-a", waiting="r-1")[2] == []


def test_cancel_is_for_administrators_only(monkeypatch):
    with pytest.raises(HTTPException) as err:
        _cancel(monkeypatch, role="user")
    assert err.value.status_code == 403


def test_cancel_of_an_execution_already_over_is_the_executors_409(
    monkeypatch,
):
    response, _, _ = _cancel(monkeypatch, cancel_status=409)
    assert response.status_code == 409
    assert json.loads(response.body)["error"]["code"] == (
        "INVALID_STATE_TRANSITION"
    )


# --- a master key's cancel of another user's execution ---------------------


def _master_cancel(monkeypatch, tenant="partner", waiting=None, found=200):
    """(response, executor requests, runs cancelled here)."""
    sent: list[httpx.Request] = []
    runs: list[tuple[str, str]] = []

    def handle(request: httpx.Request) -> httpx.Response:
        sent.append(request)
        if request.method == "GET":
            if found != 200:
                error = {"code": "NOT_FOUND", "message": "none"}
                return httpx.Response(found, json={"error": error})
            context = {"user_id": "e200", "project_id": "p-1"}
            return httpx.Response(200, json={"context": context})
        return httpx.Response(202, json={"execution_id": E})

    services = _services([])
    services.executor.http = httpx.AsyncClient(
        base_url="http://executor/api/v1",
        transport=httpx.MockTransport(handle),
    )

    async def waiting_run(services, execution_id):
        return waiting

    async def request_cancel(services, run_id, reason):
        assert not [r for r in sent if r.method == "POST"]  # run first
        runs.append((run_id, reason))

    monkeypatch.setattr(relay, "_waiting_run", waiting_run)
    monkeypatch.setattr(relay, "request_cancel", request_cancel)
    body = b'{"idempotency_key": "k-1", "reason": "too long"}'
    request = _request(
        "POST",
        f"executions/{E}/cancel",
        {"X-Api-Key": "pas_live_x", "content-type": "application/json"},
        body,
    )
    caller = Caller("c-1", "ops-agent", tenant, "master", "e100")
    response = asyncio.run(
        relay._master_cancel(cast(Any, services), request, E, caller, "e100")
    )
    return response, sent, runs


def test_master_key_cancels_another_users_execution_in_its_tenant(
    monkeypatch,
):
    response, sent, runs = _master_cancel(monkeypatch)
    assert response.status_code == 202
    read, cancel = sent
    assert (read.method, read.url.path) == ("GET", f"/api/v1/executions/{E}")
    # found in the key's own tenant only, whoever's it is there
    assert read.headers["x-tenant-id"] == "partner"
    assert "x-user-id" not in read.headers
    # the executor takes a cancel from the execution's user only
    assert cancel.url.path == f"/api/v1/executions/{E}/cancel"
    assert cancel.headers["x-user-id"] == "e200"
    assert cancel.headers["x-project-id"] == "p-1"
    assert cancel.headers["x-tenant-id"] == "partner"
    assert cancel.headers["x-api-key"] == "exe_ours"
    # the caller's body, as sent
    assert json.loads(cancel.content)["idempotency_key"] == "k-1"
    assert runs == []  # another tenant: no run of ours waits for it


def test_master_cancel_in_our_tenant_ends_the_waiting_chat_turn(monkeypatch):
    _, sent, runs = _master_cancel(
        monkeypatch, tenant="pr-agentic", waiting="run-7"
    )
    assert [r[0] for r in runs] == ["run-7"]
    assert "ops-agent" in runs[0][1] and "e100" in runs[0][1]  # who asked
    assert sent[1].headers["x-tenant-id"] == "pr-agentic"


def test_master_cancel_of_another_tenants_execution_is_the_executors_404(
    monkeypatch,
):
    response, sent, runs = _master_cancel(monkeypatch, found=404)
    assert response.status_code == 404
    assert [r.method for r in sent] == ["GET"] and runs == []


def test_only_a_master_key_takes_the_cancel_path_for_others():
    # a standard key's cancel goes on as its owner: the executor answers
    # 404 for an execution that is someone else's
    sent: list[httpx.Request] = []
    services = _services(sent)
    path = f"executions/{E}/cancel"
    request = _request("POST", path, {"X-Api-Key": "pas_live_x"}, b"{}")
    request.scope["query_string"] = b""
    caller = Caller("c-1", "agent", "partner", "standard", "e100")
    asyncio.run(
        relay._for_caller(
            cast(Any, services), request, path, caller, "e100", None
        )
    )
    assert [r.method for r in sent] == ["POST"]
    assert sent[0].headers["x-user-id"] == "e100"


# --- artifacts across executions, and purging finished executions ----------


def test_artifact_list_is_for_keys_and_administrators():
    assert _access("GET", "artifacts") == ("admin_list", True)
    assert _access("POST", "maintenance/execution-purges") == ("ops", False)
    assert _match("POST", "artifacts") is None
    keyed = relay.relay_description().split("by the key's owner:")[1]
    assert "| GET | `/artifacts` |" in keyed
    assert "execution-purges" not in keyed


def test_admin_artifact_list_filters_by_user_and_tenant():
    sent = _admin_read(
        "artifacts", b"user_id=U-7&tenant_id=partner-a&session_id=s-1"
    )
    assert sent.headers["x-user-id"] == "u-7"
    assert sent.headers["x-tenant-id"] == "partner-a"
    assert dict(sent.url.params) == {"session_id": "s-1"}
    # without a filter: the whole tenant
    assert "x-user-id" not in _admin_read("artifacts", b"").headers


def test_artifact_list_is_not_for_other_browser_users():
    with pytest.raises(HTTPException) as err:
        _admin_read("artifacts", b"", role="user")
    assert err.value.status_code == 403


def test_standard_key_lists_only_its_users_artifacts():
    sent: list[httpx.Request] = []
    _as_caller(_services(sent), "GET", "artifacts", {})
    assert sent[0].headers["x-user-id"] == "u-1"
    assert sent[0].headers["x-tenant-id"] == "partner"


def test_purge_goes_unchanged_with_the_operator_key():
    body = json.dumps(
        {"scope": "RECORDS", "tenant_id": "partner-a", "dry_run": True}
    ).encode()
    sent = _operator_post("maintenance/execution-purges", body)
    assert sent.url.path == "/api/v1/maintenance/execution-purges"
    assert sent.content == body
    assert sent.headers["x-api-key"] == "exe_ops"
    assert sent.headers["x-user-id"] == "a-1"


def test_purge_without_a_tenant_names_ours():
    sent = _operator_post(
        "maintenance/execution-purges",
        json.dumps(
            {"scope": "ALL", "finished_before": "2026-01-01T00:00:00Z"}
        ).encode(),
    )
    assert json.loads(sent.content) == {
        "scope": "ALL",
        "finished_before": "2026-01-01T00:00:00Z",
        "tenant_id": "pr-agentic",
    }
    # not JSON: on as it is, for the executor to refuse
    assert _operator_post("maintenance/execution-purges", b"x").content == b"x"

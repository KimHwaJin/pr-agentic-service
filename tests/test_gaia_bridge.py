import json
from types import SimpleNamespace

import pytest

from src.dtest.api_service.services import hitl
from src.dtest.core.db import Base
from src.dtest.gaia_bridge import auto_replies, graph, runtime
from src.dtest.gaia_bridge.turn import Transcript, _Follow

PLAN = {
    "type": "plan_approval",
    "interrupt_id": "i1",
    "candidates": [
        {
            "title": "NCE 탐색",
            "input_values": {"0.0.lot_cd": "A1"},
            "input_slots": [{"key": "0.0.lot_cd", "required": True}],
            "calls": [
                {
                    "params": [
                        {"key": "0.0.lot_cd", "source": "input", "type": "str"}
                    ]
                }
            ],
        }
    ],
}


def test_approvals_are_given_and_offers_declined():
    for waiting, value in [
        (PLAN, {"action": "approve", "index": 0}),
        ({"type": "code_approval"}, {"approve": True}),
        ({"type": "memory_change"}, {"approve": False}),
        ({"type": "workflow_save"}, {"approve": False}),
    ]:
        assert auto_replies.reply(waiting) == value
        assert hitl.validate(waiting, value) == []  # what create_run checks


def test_questions_and_missing_plan_values_go_to_the_user():
    question = {"type": "question", "question": "어느 lot?", "options": ["A"]}
    assert auto_replies.reply(question) is None
    assert auto_replies.ask(question) == "어느 lot?\n- A"
    empty = json.loads(json.dumps(PLAN))
    empty["candidates"][0]["input_values"] = {}
    assert auto_replies.reply(empty) is None
    assert "0.0.lot_cd" in auto_replies.ask(empty)


def test_transcript_streams_and_appends_an_unstreamed_answer():
    sent: list[str] = []
    transcript = Transcript(sent.append)
    transcript.add("계획을 세웠습니다.")
    transcript.paragraph()
    transcript.add("분석 결과")
    assert transcript.finish("분석 결과") == "계획을 세웠습니다.\n\n분석 결과"
    assert transcript.finish("다른 답") == (
        "계획을 세웠습니다.\n\n분석 결과\n\n다른 답"
    )
    assert "".join(sent) == transcript.text


def _follow(sent: list[str]) -> _Follow:
    services = SimpleNamespace(
        settings=SimpleNamespace(public_api_origin="https://svc/")
    )
    follow = _Follow(services, None, "s1", Transcript(sent.append))  # type: ignore[arg-type]
    follow.run_id = "r1"
    return follow


async def test_follow_turns_events_into_the_answer():
    sent: list[str] = []
    follow = _follow(sent)
    events = [
        {"type": "token", "run_id": "other", "data": {"text": "x"}},
        {"type": "token", "run_id": "r1", "data": {"text": "안녕"}},
        {"id": 5, "type": "tool_call", "run_id": "r1", "data": {}},
        {"id": 5, "type": "tool_call", "run_id": "r1", "data": {}},
        {
            "id": 6,
            "type": "artifact",
            "run_id": "r1",
            "data": {"kind": "report", "artifact_id": "a1", "title": "리포트"},
        },
        {
            "id": 7,
            "type": "message_final",
            "run_id": "r1",
            "data": {"content": "끝"},
        },
    ]
    for event in events:
        assert await follow.handle(event) is None
    done = await follow.handle(
        {
            "id": 8,
            "type": "run_status",
            "run_id": "r1",
            "data": {"status": "succeeded"},
        }
    )
    assert done is not None
    assert done.answer == "안녕\n\n끝"
    assert done.urls == [
        {"name": "리포트", "url": "https://svc/view/artifacts/a1"}
    ]
    assert "".join(sent) == done.answer


async def test_follow_asks_once_per_question():
    follow = _follow([])
    question = {"type": "question", "interrupt_id": "q1", "question": "몇 개?"}
    done = await follow.on_pause(question)
    assert done is not None and done.answer == "몇 개?"
    assert await follow.on_pause(question) is None


async def test_graph_answers_without_services_and_input():
    runtime.set_services(None)
    app = graph.build_graph()
    out = await app.ainvoke({"query": "hi", "user_id": "e1", "trace_id": "t"})
    assert out["answer"].startswith("분석 서비스가 준비 중")
    assert out["trace_id"] == "t" and out["docs"] == [] and out["urls"] == []
    runtime.set_services(SimpleNamespace())  # type: ignore[arg-type]
    try:
        out = await app.ainvoke({"query": "hi"})
        assert "user_id" in out["answer"]
    finally:
        runtime.set_services(None)


async def test_graph_streams_turn_text_as_custom_chunks(monkeypatch):
    async def fake_turn(services, *, write, **kwargs):
        write("부분 ")
        write("답")
        return SimpleNamespace(
            answer="부분 답", urls=[{"name": "n", "url": "u"}]
        )

    monkeypatch.setattr(graph, "run_turn", fake_turn)
    runtime.set_services(SimpleNamespace())  # type: ignore[arg-type]
    try:
        app = graph.build_graph()
        chunks = [
            chunk
            async for chunk in app.astream(
                {"query": "q", "user_id": "e1", "session_id": "g1"},
                stream_mode=["updates", "custom"],
            )
        ]
    finally:
        runtime.set_services(None)
    assert [c for mode, c in chunks if mode == "custom"] == ["부분 ", "답"]
    update = next(c for mode, c in chunks if mode == "updates")["answer"]
    assert update["answer"] == "부분 답" and update["urls"][0]["url"] == "u"


def test_workflow_module_exports_a_graph():
    from src.workflows.dtest import analyst

    assert hasattr(analyst.graph, "astream")


def test_gaia_sessions_table_is_registered():
    assert "gaia_sessions" in Base.metadata.tables


@pytest.fixture(autouse=True)
def _no_leftover_services():
    yield
    assert runtime.current() is None


class _Db:
    """The session calls identity makes, over rows kept in dicts."""

    def __init__(self, rows=None, by_employee=None):
        self.rows = rows if rows is not None else {}
        self.by_employee = by_employee or {}
        self.new = 0

    def __call__(self):
        return self

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False

    async def scalar(self, statement):  # by the exact employee id
        value = statement.compile().params.get("employee_id_1")
        return self.by_employee.get(value)

    async def get(self, model, key):
        return self.rows.get((model.__name__, key))

    def add(self, row):
        from src.dtest.core.models import ChatSession, Project
        from src.dtest.gaia_bridge.models import GaiaSession

        if isinstance(row, ChatSession):
            self.new += 1
            row.id = f"s{self.new}"
            row.deleted_at = None
            self.rows[("ChatSession", row.id)] = row
        elif isinstance(row, Project):
            row.deleted_at = None
            self.rows[("Project", row.id)] = row
        elif isinstance(row, GaiaSession):
            key = (row.user_id, row.gaia_session_id)
            self.rows[("GaiaSession", key)] = row

    async def flush(self):
        pass

    async def commit(self):
        pass


def _user():
    from src.dtest.core.models import User

    return User(id="a10054", employee_id="A10054", name="n", role="user")


async def test_an_employee_id_in_another_case_is_the_same_user():
    from src.dtest.gaia_bridge import identity

    known = _user()
    services = SimpleNamespace(
        db=SimpleNamespace(sessions=_Db({("User", "a10054"): known}))
    )
    assert await identity.user_for(services, "a10054") is known
    assert await identity.user_for(services, " A10054 ") is known


async def test_an_unknown_employee_id_makes_no_user(monkeypatch):
    """Anyone can put any id in a gaia request: no user comes of it."""
    from src.dtest.gaia_bridge import identity, turn

    db = _Db()
    services = SimpleNamespace(db=SimpleNamespace(sessions=db))
    assert await identity.user_for(services, "x99999") is None
    result = await turn.run_turn(
        services,
        employee_id="x99999",
        gaia_session_id="g1",
        query="hi",
        write=lambda text: None,
    )
    assert "먼저 로그인" in result.answer
    assert db.rows == {}


async def test_gaia_sessions_are_in_a_project_of_their_own():
    from src.dtest.core.gaia_scope import gaia_project_id, is_gaia_project
    from src.dtest.core.models import Project
    from src.dtest.gaia_bridge import identity

    user, db = _user(), _Db()
    services = SimpleNamespace(db=SimpleNamespace(sessions=db))
    first = await identity.session_for(services, user, "g1", "안녕")
    project_id = gaia_project_id(user.id)
    assert db.rows[("ChatSession", first)].project_id == project_id
    project = db.rows[("Project", project_id)]
    assert is_gaia_project(project) and not project.is_default
    # the same gaia session goes on; another one is another session
    assert await identity.session_for(services, user, "g1", "또") == first
    assert await identity.session_for(services, user, "g2", "새") != first
    # another user's gaia project is another project
    assert gaia_project_id("b20000") != project_id
    default = Project(id="p-default", name="기본", created_by=user.id)
    assert not is_gaia_project(default)
    # a project the user deleted in our UI comes back
    project.deleted_at = "then"
    await identity.session_for(services, user, "g1", "또")
    assert project.deleted_at is None


@pytest.mark.parametrize("given", ["", "  ", "a10054", "A10054"])
async def test_the_employee_id_alone_continues_nothing(given):
    """Without a gaia session id (or with only the employee id again)
    every call is a session of its own, linked to nothing."""
    from src.dtest.gaia_bridge import identity

    user, db = _user(), _Db()
    services = SimpleNamespace(db=SimpleNamespace(sessions=db))
    first = await identity.session_for(services, user, given, "기억해")
    second = await identity.session_for(services, user, given, "뭐였지")
    assert first != second
    assert not [key for key in db.rows if key[0] == "GaiaSession"]


async def test_a_session_of_the_default_project_is_not_continued():
    """Links made before gaia had its own project start a new session."""
    from src.dtest.core.models import ChatSession
    from src.dtest.gaia_bridge import identity
    from src.dtest.gaia_bridge.models import GaiaSession

    user = _user()
    old = ChatSession(id="old", project_id="p-default", user_id=user.id)
    old.deleted_at = None
    link = GaiaSession(user_id=user.id, gaia_session_id="g1", session_id="old")
    db = _Db(
        {
            ("ChatSession", "old"): old,
            ("GaiaSession", (user.id, "g1")): link,
        }
    )
    services = SimpleNamespace(db=SimpleNamespace(sessions=db))
    new = await identity.session_for(services, user, "g1", "안녕")
    assert new != "old" and link.session_id == new
    assert await identity.session_for(services, user, "g1", "또") == new


async def test_the_trace_id_is_not_a_session(monkeypatch):
    seen = {}

    async def fake_turn(services, *, gaia_session_id, **kwargs):
        seen["session"] = gaia_session_id
        return SimpleNamespace(answer="답", urls=[])

    monkeypatch.setattr(graph, "run_turn", fake_turn)
    runtime.set_services(SimpleNamespace())  # type: ignore[arg-type]
    try:
        app = graph.build_graph()
        await app.ainvoke({"query": "hi", "user_id": "e1", "trace_id": "t"})
        assert seen["session"] == ""
        await app.ainvoke(
            {
                "query": "hi",
                "user_id": "e1",
                "session_id": "g",
                "trace_id": "t",
            }
        )
        assert seen["session"] == "g"
    finally:
        runtime.set_services(None)

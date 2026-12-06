"""A tool re-run after an interrupt (resume, pod failover) takes the same
path as its first pass: same code folder, same kernel decision, and the
code the user approved is the code that runs."""

import asyncio
from types import SimpleNamespace
from typing import Any, cast

import pytest
from langchain_core.messages import AIMessage
from langgraph.store.memory import InMemoryStore

from src.dtest.agent.codegen import custom_step_code
from src.dtest.agent.tools import analysis
from src.dtest.core.workflows import spec


def _call(name: str, call_id: str) -> AIMessage:
    return AIMessage(
        "", tool_calls=[{"name": name, "args": {}, "id": call_id}]
    )


def _runtime(state: dict[str, Any], call_id: str, store, services=None):
    context = SimpleNamespace(
        services=services,
        run_id="r-1",
        user_id="u-1",
        project_id="p-1",
        session_id="s-1",
        code_level=3,
    )
    return cast(
        Any,
        SimpleNamespace(
            state={"messages": [], **state},
            context=context,
            tool_call_id=call_id,
            store=store,
        ),
    )


def test_a_summarized_turn_does_not_reuse_an_earlier_calls_folder():
    """Summarizing mid-turn drops this turn's user message: both calls count
    as the first, but the second must not get the first one's files."""
    store = InMemoryStore()
    first = [_call("run_plan", "a")]
    # after the summary: the turn's user message and call "a" are gone
    second = [_call("run_plan", "b")]

    def claim(messages, call_id):
        runtime = _runtime({"messages": messages}, call_id, store)
        return asyncio.run(analysis._claim_folder(runtime, "run_plan"))

    a = claim(first, "a")
    b = claim(second, "b")
    assert a.endswith("/runs/r-1/01-run_plan")
    assert b.endswith("/runs/r-1/02-run_plan")
    # re-runs of either call keep their own folder
    assert claim(second, "a") == a
    assert claim(first, "b") == b


class _Executor:
    def __init__(self, statuses):
        self.statuses, self.gets = list(statuses), 0

    async def get(self, execution_id):
        self.gets += 1
        return {"state": {"status": self.statuses.pop(0)}}


def test_run_plan_rerun_keeps_the_first_kernel_check(adaptive, monkeypatch):
    """Resumed after its operation finished and the kernel left: the re-run
    must read that operation's result, not stop on 'kernel expired'."""
    keys = [c.key for c in spec.calls(adaptive)]
    plan = {
        "id": "plan-1",
        "title": "t",
        "document": adaptive,
        "input_values": {},
        "source": {},
        "calls": {k: {"status": "succeeded"} for k in keys[:1]}
        | {k: {"status": "pending"} for k in keys[1:]},
        "custom": [],
        "mode": "adaptive",
        "approved": True,
    }
    monkeypatch.setattr(analysis, "_approved", lambda plan: True)
    # stop right after the kernel decision
    monkeypatch.setattr(analysis, "_segment", lambda plan, decisions: ([], []))
    executor = _Executor(["WAITING_FOR_OPERATION", "COMPLETED"])
    services = SimpleNamespace(executor=executor)
    store = InMemoryStore()
    state = {"plan": plan, "execution": {"id": "ex-1", "alive": True}}

    def run():
        runtime = _runtime(state, "call-1", store, services)
        result = asyncio.run(analysis.run_plan.coroutine(runtime=runtime))
        return result.update["messages"][-1].content

    assert "커널이 만료" not in run()
    assert "커널이 만료" not in run()  # the re-run
    assert executor.gets == 1


@pytest.mark.parametrize(
    "name", ["x)\nimport os", "a.b", "df[0]", "print(1)", "class", "", 3]
)
def test_observe_takes_variable_names_only(name):
    with pytest.raises(ValueError):
        custom_step_code("y = 1", [name])


def test_observe_names_are_read_after_the_code():
    assert custom_step_code("y = 1", ["y", "_r_s1_t2"]) == (
        "y = 1\n\n_agentic_observe('y', y)\n"
        "_agentic_observe('_r_s1_t2', _r_s1_t2)\n"
    )


def test_run_custom_code_refuses_an_expression_before_asking():
    runtime = _runtime({}, "call-1", InMemoryStore())
    result = asyncio.run(
        analysis.run_custom_code.coroutine(
            code="y = 1",
            purpose="p",
            runtime=runtime,
            observe=["y", "__import__('os').system('id')"],
        )
    )
    assert "변수 이름만" in result.update["messages"][-1].content

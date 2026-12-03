"""The run scheduler survives database and Redis failures."""

import asyncio
from types import SimpleNamespace
from typing import Any, cast

from src.dtest.worker.runtime import Worker
from src.dtest.worker.scheduler import RunScheduler


def _scheduler(lease_seconds=60):
    settings = SimpleNamespace(
        run_concurrency=4,
        run_poll_seconds=0.01,
        run_lease_seconds=lease_seconds,
        redis_namespace="t",
    )
    services = SimpleNamespace(settings=settings)
    scheduler = RunScheduler(cast(Any, services), cast(Any, None), "pod-1")

    async def no_listener():
        await asyncio.Event().wait()

    scheduler._listen = no_listener  # type: ignore[method-assign]
    return scheduler


async def test_claim_failures_do_not_end_the_loop(monkeypatch):
    scheduler = _scheduler()
    calls = 0
    real_sleep = asyncio.sleep

    async def fast_sleep(seconds):
        await real_sleep(0)

    async def claim(limit):
        nonlocal calls
        calls += 1
        if calls < 3:
            raise ConnectionError("db down")
        scheduler.accepting = False  # the third claim works: stop
        return []

    monkeypatch.setattr("src.dtest.worker.scheduler.asyncio.sleep", fast_sleep)
    scheduler._claim = claim  # type: ignore[method-assign]
    await asyncio.wait_for(scheduler.run_forever(), 2)
    assert calls == 3


async def test_heartbeat_retries_then_stops_an_unrenewed_turn(monkeypatch):
    scheduler = _scheduler(lease_seconds=3)
    beats = 0
    clock = [0.0]

    real_sleep = asyncio.sleep

    async def tick(seconds):
        clock[0] += seconds
        await real_sleep(0)

    async def renew(run_id):
        nonlocal beats
        beats += 1
        raise ConnectionError("db down")

    monkeypatch.setattr("src.dtest.worker.scheduler.asyncio.sleep", tick)
    monkeypatch.setattr(
        "src.dtest.worker.scheduler.monotonic", lambda: clock[0]
    )
    scheduler._renew = renew  # type: ignore[method-assign]
    turn = asyncio.get_running_loop().create_future()
    await asyncio.wait_for(scheduler._heartbeat("r1", cast(Any, turn)), 2)
    # 1 s and 2 s without a renewal: the second reaches 2/3 of the lease
    assert beats == 2 and turn.cancelled()


async def test_one_failed_beat_keeps_the_turn(monkeypatch):
    scheduler = _scheduler(lease_seconds=30)
    results = [ConnectionError("blip"), None]

    async def renew(run_id):
        result = results.pop(0)
        if isinstance(result, Exception):
            raise result
        return result  # None: the lease is gone, the turn stops

    real_sleep = asyncio.sleep

    async def tick(seconds):
        await real_sleep(0)

    monkeypatch.setattr("src.dtest.worker.scheduler.asyncio.sleep", tick)
    scheduler._renew = renew  # type: ignore[method-assign]
    turn = asyncio.get_running_loop().create_future()
    await asyncio.wait_for(scheduler._heartbeat("r1", cast(Any, turn)), 2)
    assert results == [] and turn.cancelled()


async def test_dead_loops_are_reported_until_shutdown():
    worker = cast(Any, Worker.__new__(Worker))
    worker.stopping = False

    async def crash():
        raise RuntimeError("boom")

    async def forever():
        await asyncio.Event().wait()

    worker.tasks = [
        asyncio.create_task(crash(), name="run-scheduler"),
        asyncio.create_task(forever(), name="executor-events"),
    ]
    await asyncio.sleep(0)
    assert worker.stopped_loops() == ["run-scheduler"]
    worker.stopping = True
    assert worker.stopped_loops() == []
    for task in worker.tasks:
        task.cancel()
    await asyncio.gather(*worker.tasks, return_exceptions=True)


async def test_stop_drains_runs_and_memory_together():
    worker = cast(Any, Worker.__new__(Worker))
    worker.stopping, worker.tasks = False, []
    started: list[str] = []

    async def drain(name, seconds):
        started.append(name)
        await asyncio.sleep(0.2)

    worker.scheduler = SimpleNamespace(drain=lambda s: drain("runs", s))
    worker.memory = SimpleNamespace(stop=lambda s: drain("memory", s))
    loop = asyncio.get_running_loop()
    begin = loop.time()
    await worker.stop(drain_seconds=1)
    assert sorted(started) == ["memory", "runs"]
    assert loop.time() - begin < 0.35


def test_claim_query_limits_each_user():
    from sqlalchemy.dialects import postgresql

    statements: list[str] = []

    class Session:
        async def scalars(self, statement):
            statements.append(
                str(statement.compile(dialect=postgresql.dialect()))
            )
            return SimpleNamespace(all=lambda: [])

        async def commit(self):
            pass

    class Db:
        def sessions(self):

            class Ctx:
                async def __aenter__(self):
                    return Session()

                async def __aexit__(self, *exc):
                    return None

            return Ctx()

    scheduler = _scheduler()
    scheduler.settings.run_user_concurrency = 2
    scheduler.services.db = Db()
    assert asyncio.run(scheduler._claim(8)) == []
    assert "row_number() OVER (PARTITION BY runs.user_id" in statements[0]
    assert "FOR UPDATE SKIP LOCKED" in statements[0]


class _Sessions:
    def sessions(self):
        class _Session:
            async def __aenter__(self):
                return None

            async def __aexit__(self, *exc):
                return False

        return _Session()


async def test_an_event_stored_while_parking_still_wakes_the_run(
    monkeypatch,
):
    # the consumer stored the event after our inbox check and looked for a
    # waiting run before our commit: the run was still running, so nobody
    # woke it. The check after the commit does.
    scheduler = _scheduler()
    scheduler.services.db = _Sessions()  # type: ignore[attr-defined]
    waiting = {"execution_id": "x-1", "interrupt_id": "i-1"}
    stored = {"event_type": "execution.completed", "payload": {"ok": 1}}
    woken: list[tuple] = []

    async def arrived(db, wait):
        return stored if wait is waiting else None

    async def wake(db, execution_id, event_type, payload):
        woken.append((execution_id, event_type, payload))
        return "run-1"

    monkeypatch.setattr(scheduler, "_arrived_event", arrived)
    monkeypatch.setattr("src.dtest.worker.scheduler.wake_waiting_run", wake)
    assert await scheduler._woken_late("run-1", waiting)
    assert woken == [("x-1", "execution.completed", {"ok": 1})]

    async def nothing(db, wait):
        return None

    monkeypatch.setattr(scheduler, "_arrived_event", nothing)
    assert not await scheduler._woken_late("run-1", waiting)
    assert len(woken) == 1  # no event, no wake


async def test_a_gaia_project_run_gets_no_memory_and_no_instructions(
    monkeypatch,
):
    """Who asks through gaia is not proven (core.gaia_scope)."""
    from src.dtest.core.gaia_scope import gaia_project_id
    from src.dtest.core.models import ChatSession, Project
    from src.dtest.worker import scheduler as module

    class Db:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *exc):
            return False

    async def context(project_id):
        rows = {
            ChatSession: SimpleNamespace(code_level=None),
            Project: Project(
                id=project_id,
                name="p",
                created_by="a10054",
                system_prompt="내 지침",
                code_level=2,
            ),
        }

        async def get_row(db, model, key):
            return rows[model]

        monkeypatch.setattr(module, "get_row", get_row)
        scheduler = _scheduler()
        scheduler.settings = SimpleNamespace(
            default_code_level=1, model=lambda name: object()
        )
        scheduler.services.db = SimpleNamespace(sessions=Db)
        run = SimpleNamespace(
            id="r1",
            session_id="s1",
            project_id=project_id,
            user_id="a10054",
            model="m",
            input={"text": "hi"},
        )
        return await scheduler._context(cast(Any, run))

    own = await context("p-own")
    assert own.memory and own.project_prompt == "내 지침"
    gaia = await context(gaia_project_id("a10054"))
    assert not gaia.memory and gaia.project_prompt == ""

"""Load test of the executor through our gateway, as a key caller.

    locust -f loadtest/executor-gateway/locustfile.py --host https://<host>

Every call goes to ``<host>/api/v1/executor/<path>`` with ``X-Api-Key``
only (the user is the key's owner), so a key of any tenant works: nothing
of our own API (``/users/me``, sessions) is called and no LLM runs. A
virtual user repeats three things, by weight:

- read:   one GET of a finished execution (no runtime behind it)
- submit: a submit cancelled at once (the write path, no runtime wait)
- run:    a submit followed to its end by polling (a runtime slot)
- flow:   an analysis of 20 steps in one kernel, as one SINGLE execution
          or as a MULTI execution of operations of 5 steps

Settings come from the environment, then ``.env`` next to this file: see
README.md. Keys are read from there only and never written anywhere.
"""

import itertools
import os
import random
import sys
import time
import uuid
from datetime import datetime
from pathlib import Path

from gevent.lock import Semaphore
from locust import HttpUser, LoadTestShape, between, events, task
from locust.exception import StopUser

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))

from flow_steps import STEPS as BUILT_IN_STEPS  # noqa: E402


def _dotenv() -> dict[str, str]:
    """``NAME=value`` lines of ``LOADTEST_ENV_FILE``, else of ``.env`` next
    to this file when it is there (# lines and blank lines skipped)."""
    named = os.environ.get("LOADTEST_ENV_FILE")
    path = Path(named) if named else HERE / ".env"
    if not path.is_file():
        if named:
            raise SystemExit(f"[loadtest] LOADTEST_ENV_FILE: no file {path}")
        return {}
    values = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        name, _, value = line.partition("=")
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
            value = value[1:-1]
        values[name.strip().removeprefix("export ").strip()] = value
    unknown = sorted(k for k in values if not k.startswith("LOADTEST_"))
    if unknown:
        raise SystemExit(f"[loadtest] {path}: unknown settings {unknown}")
    print(f"[loadtest] settings from {path}")
    return values


FILE = _dotenv()


def _env(name: str, default: str) -> str:
    """A setting: the environment, then the .env file, then the default."""
    return os.environ.get(name, FILE.get(name, default))


def _flag(name: str, default: str) -> bool:
    return _env(name, default).strip().lower() in {"1", "true", "yes", "on"}


# what each scenario does, as (read, submit, run, flow single, flow multi)
# weights
SCENARIOS = {
    "read": (1, 0, 0, 0, 0),
    "submit": (0, 1, 0, 0, 0),
    "run": (0, 0, 1, 0, 0),
    "mixed": (10, 1, 1, 0, 0),
    "flow-single": (0, 0, 0, 1, 0),
    "flow-multi": (0, 0, 0, 0, 1),
    "flow": (0, 0, 0, 1, 1),
}
SCENARIO = _env("LOADTEST_SCENARIO", "read").strip().lower()
if SCENARIO not in SCENARIOS:
    raise SystemExit(
        f"[loadtest] LOADTEST_SCENARIO={SCENARIO}: one of {sorted(SCENARIOS)}"
    )
_read, _submit, _run, _single, _multi = SCENARIOS[SCENARIO]
# a weight set by itself wins over the scenario's
READ_WEIGHT = int(_env("LOADTEST_READ_WEIGHT", str(_read)))
SUBMIT_WEIGHT = int(_env("LOADTEST_SUBMIT_WEIGHT", str(_submit)))
RUN_WEIGHT = int(_env("LOADTEST_RUN_WEIGHT", str(_run)))
FLOW_SINGLE_WEIGHT = int(_env("LOADTEST_FLOW_SINGLE_WEIGHT", str(_single)))
FLOW_MULTI_WEIGHT = int(_env("LOADTEST_FLOW_MULTI_WEIGHT", str(_multi)))
WEIGHTS = (
    READ_WEIGHT,
    SUBMIT_WEIGHT,
    RUN_WEIGHT,
    FLOW_SINGLE_WEIGHT,
    FLOW_MULTI_WEIGHT,
)

HOST = _env("LOADTEST_HOST", "").rstrip("/")
PREFIX = _env("LOADTEST_API_PREFIX", "/api/v1").rstrip("/") + "/executor"
VERIFY_TLS = _flag("LOADTEST_VERIFY_TLS", "true")
# seconds one HTTP call may take (the gateway itself gives up at 30)
HTTP_TIMEOUT = float(_env("LOADTEST_HTTP_TIMEOUT_SECONDS", "60"))
# optional X-Project-Id: with a key of our tenant the gateway then checks
# the owner's membership (one more DB read); other tenants: format only
PROJECT_ID = _env("LOADTEST_PROJECT_ID", "").strip()

PROFILE = _env("LOADTEST_RUNTIME_PROFILE", "default")
# what a "run" executes: its length is how long one runtime slot is held
RUN_CODE = _env("LOADTEST_RUN_CODE", "print(1 + 1)").replace("\\n", "\n")
# "run"s at once, all users together (0: no cap). At the cap the turn is
# a read instead, so the runtimes never fill up
RUN_MAX_ACTIVE = int(_env("LOADTEST_RUN_MAX_ACTIVE", "0"))
# after a run that succeeded, read its events once and report how long
# each part took by the executor's own clock (rows of type PHASE)
RUN_PHASES = _flag("LOADTEST_RUN_PHASES", "true")
# the analysis flow: FLOW_STEPS cells in one kernel; MULTI sends them
# FLOW_OPERATION_STEPS at a time and waits FLOW_THINK_SECONDS before each
# next operation (an agent reading the result), the kernel kept meanwhile
FLOW_STEP_COUNT = max(1, int(_env("LOADTEST_FLOW_STEPS", "20")))
FLOW_OPERATION_STEPS = max(1, int(_env("LOADTEST_FLOW_OPERATION_STEPS", "5")))
FLOW_THINK_SECONDS = float(_env("LOADTEST_FLOW_THINK_SECONDS", "0"))
# rows of the data the built-in flow makes in the kernel
FLOW_ROWS = int(_env("LOADTEST_FLOW_ROWS", "20000"))
# cells of your own instead of the built-in ones: a .py file, cells
# divided by lines starting with "# %%"
FLOW_FILE = _env("LOADTEST_FLOW_FILE", "").strip()
# how long a MULTI execution waits for its next operation (30 or more)
FLOW_WAIT_TIMEOUT = max(
    30, int(_env("LOADTEST_FLOW_WAIT_TIMEOUT_SECONDS", "600"))
)
# seconds between two status reads of one execution. 2 is what the
# gateway guide asks callers for; shorter ones load the executor's database
# with reads no real caller makes
POLL_SECONDS = float(_env("LOADTEST_POLL_SECONDS", "2"))
RUN_TIMEOUT = float(_env("LOADTEST_RUN_TIMEOUT_SECONDS", "300"))
# the same for one whole flow: 20 steps under load take minutes
FLOW_TIMEOUT = float(_env("LOADTEST_FLOW_TIMEOUT_SECONDS", "1800"))
# finished executions each key needs for the reads (made at the start
# when its owner has fewer)
SEED = max(1, int(_env("LOADTEST_SEED_EXECUTIONS", "5")))
# pause of one user between two turns
WAIT_MIN = float(_env("LOADTEST_WAIT_MIN_SECONDS", "0"))
WAIT_MAX = float(_env("LOADTEST_WAIT_MAX_SECONDS", "0"))
# users go up by STEP_USERS every STEP_SECONDS until MAX_USERS, hold one
# more step and stop (0: off, -u / -r / -t decide)
STEP_USERS = int(_env("LOADTEST_STEP_USERS", "0"))
STEP_SECONDS = int(_env("LOADTEST_STEP_SECONDS", "30"))
MAX_USERS = int(_env("LOADTEST_MAX_USERS", "100"))
# every execution made here carries this in its idempotency key
MARK = _env("LOADTEST_IDEMPOTENCY_PREFIX", "loadtest-")

EXECUTION_DONE = {"SUCCEEDED", "FAILED", "CANCELLED"}
# the parts of one run: (row name, from, to), each an event type or
# "created" (the execution's created_at)
PHASES = [
    (
        "1 wait for runtime (created to started)",
        "created",
        "execution.started",
    ),
    (
        "2 code (started to step completed)",
        "execution.started",
        "execution.step_completed",
    ),
    (
        "3 wrap-up (step to operation completed)",
        "execution.step_completed",
        "execution.operation_completed",
    ),
    (
        "4 close (operation to execution completed)",
        "execution.operation_completed",
        "execution.completed",
    ),
]


def _flow_steps() -> list[str]:
    """The cells of the flow: ``LOADTEST_FLOW_FILE``'s, else the built-in
    20 (cut to ``LOADTEST_FLOW_STEPS``, or going round its analysis cells
    again when more are asked for)."""
    if FLOW_FILE:
        path = Path(FLOW_FILE)
        if not path.is_file():
            raise SystemExit(f"[loadtest] LOADTEST_FLOW_FILE: no file {path}")
        cells, lines = [], []
        for line in path.read_text(encoding="utf-8").splitlines():
            if line.startswith("# %%"):
                cells.append("\n".join(lines))
                lines = []
            else:
                lines.append(line)
        cells.append("\n".join(lines))
        cells = [c.strip() for c in cells if c.strip()]
        if not cells:
            raise SystemExit(f"[loadtest] {path}: no cells")
        return cells
    base = [c.replace("ROWS", str(FLOW_ROWS)) for c in BUILT_IN_STEPS]
    # cells 0-8 set things up; 9 and on only read, so they can repeat
    again = base[9:]
    return [
        base[i] if i < len(base) else again[(i - len(base)) % len(again)]
        for i in range(FLOW_STEP_COUNT)
    ]


FLOW = _flow_steps()


def _spec(cells: list[str], first: int) -> dict:
    """An operation spec of ``cells``, their sequences from ``first`` on."""
    return {
        "schema_version": "1.0",
        "steps": [
            {
                "sequence": first + i,
                "payload": {
                    "type": "PYTHON_EXECUTE",
                    "source": {"type": "INLINE", "content": code},
                },
            }
            for i, code in enumerate(cells)
        ],
    }


def _when(text: object) -> datetime | None:
    """An ISO time of the executor, None when it is not one."""
    try:
        return datetime.fromisoformat(str(text).replace("Z", "+00:00"))
    except ValueError:
        return None


def _keys() -> list[str]:
    """The keys to call with: ``LOADTEST_API_KEYS`` (commas or new lines),
    ``LOADTEST_API_KEY``, and the lines of ``LOADTEST_API_KEYS_FILE``. One
    key is one person, so several keys are several users of the tenant."""
    found = _env("LOADTEST_API_KEYS", "").replace("\n", ",").split(",")
    found.append(_env("LOADTEST_API_KEY", ""))
    named = _env("LOADTEST_API_KEYS_FILE", "")
    if named:
        path = Path(named)
        if not path.is_file():
            raise SystemExit(f"[loadtest] LOADTEST_API_KEYS_FILE: no {path}")
        for line in path.read_text(encoding="utf-8").splitlines():
            if not line.strip().startswith("#"):
                # "employee_id,key" lines of locust/users.csv work too
                found.append(line.rpartition(",")[2])
    keys = [k.strip() for k in found]
    return list(dict.fromkeys(k for k in keys if k and k != "api_key"))


KEYS = _keys()
if not KEYS:
    raise SystemExit(
        "[loadtest] no key: set LOADTEST_API_KEY (or LOADTEST_API_KEYS, "
        "LOADTEST_API_KEYS_FILE)"
    )
if sum(WEIGHTS) <= 0:
    raise SystemExit("[loadtest] every weight is 0: nothing to do")
NEXT_KEY = itertools.cycle(range(len(KEYS)))
# finished executions of each key's owner, for the reads
SEEDS: dict[int, list[str]] = {}
# one user makes a key's seed; the others of that key wait for it
SEEDING = [Semaphore() for _ in KEYS]
ACTIVE = {"runs": 0}
# what one read is, by share: status 60%, list 20%, result/steps/events 20%
READS = (
    [("", "GET /executor/executions/[id]")] * 12
    + [(None, "GET /executor/executions")] * 4
    + [("/result", "GET /executor/executions/[id]/result")] * 2
    + [("/steps", "GET /executor/executions/[id]/steps")]
    + [("/events", "GET /executor/executions/[id]/events")]
)


@events.init.add_listener
def check_settings(environment, **_):
    if not (HOST or environment.host):
        raise SystemExit(
            "[loadtest] no target: set LOADTEST_HOST or pass --host"
        )
    print(
        f"[loadtest] scenario={SCENARIO} read={READ_WEIGHT} "
        f"submit={SUBMIT_WEIGHT} run={RUN_WEIGHT} "
        f"flow-single={FLOW_SINGLE_WEIGHT} flow-multi={FLOW_MULTI_WEIGHT} "
        f"flow-steps={len(FLOW)} keys={len(KEYS)} "
        f"target={(environment.host or HOST)}{PREFIX}"
    )


if STEP_USERS > 0:

    class Steps(LoadTestShape):
        """STEP_USERS more users every STEP_SECONDS, up to MAX_USERS, then
        one more step at MAX_USERS and stop."""

        def tick(self):
            step = int(self.get_run_time() // STEP_SECONDS) + 1
            users = step * STEP_USERS
            if users - STEP_USERS >= MAX_USERS:
                return None
            return min(users, MAX_USERS), STEP_USERS


def _weighted(weight: int):
    """``@task(weight)``; a weight of 0 leaves the method out of the tasks
    (locust refuses a user class whose tasks all weigh 0)."""
    return task(weight) if weight > 0 else (lambda method: method)


class GatewayUser(HttpUser):
    wait_time = between(WAIT_MIN, WAIT_MAX)
    if HOST:
        host = HOST  # --host on the command line still wins

    def on_start(self):
        self.client.verify = VERIFY_TLS
        self.key = next(NEXT_KEY)
        self.running: str | None = None
        self.created: str | None = None  # of the execution last polled
        # the key decides who this is: no X-User-Id, no cookie
        self.client.headers.update({"X-Api-Key": KEYS[self.key]})
        if PROJECT_ID:
            self.client.headers.update({"X-Project-Id": PROJECT_ID})
        with self.client.get(
            f"{PREFIX}/executions?limit=1",
            name="GET /executor/executions (check)",
            timeout=HTTP_TIMEOUT,
            catch_response=True,
        ) as r:
            if r.status_code != 200:
                # 401: the key; 403: its owner is deactivated; 404: the
                # project of LOADTEST_PROJECT_ID; 502/504: the executor
                why = f"key #{self.key + 1} {r.status_code}: {_text(r)}"
                if r.status_code == 0:
                    why = f"no answer from {self.host}: {r.error}"
                r.failure(why)
                # the StopUser locust then logs is only this user ending
                print(f"[loadtest] check failed, user stops: {why}")
                raise StopUser()
        if READ_WEIGHT or RUN_MAX_ACTIVE:
            self.seed()

    def on_stop(self):
        # a run cut off by the end of the test: do not leave it running
        if self.running:
            self.cancel(self.running)

    def seed(self):
        """Finished executions of this key's owner to read: the ones it
        has, and new ones up to ``SEED``."""
        with SEEDING[self.key]:
            if self.key in SEEDS:
                return
            ids = []
            r = self.client.get(
                f"{PREFIX}/executions?status=SUCCEEDED&limit={SEED}",
                name="GET /executor/executions (seed)",
                timeout=HTTP_TIMEOUT,
            )
            if r.status_code == 200:
                ids += [i["execution_id"] for i in r.json().get("items", [])]
            while len(ids) < SEED:
                execution, error = self.execute(
                    "pass", time.perf_counter(), " (seed)"
                )
                if error:
                    print(f"[loadtest] key #{self.key + 1}: seed: {error}")
                    raise StopUser()
                ids.append(execution)
            SEEDS[self.key] = ids

    # -- the three turns ---------------------------------------------------
    @_weighted(READ_WEIGHT)
    def read(self):
        """One read of a finished execution: no runtime behind it."""
        suffix, name = random.choice(READS)
        if suffix is None:
            url = f"{PREFIX}/executions?limit=20"
        else:
            execution = random.choice(SEEDS[self.key])
            url = f"{PREFIX}/executions/{execution}{suffix}"
        self.client.get(url, name=name, timeout=HTTP_TIMEOUT)

    @_weighted(SUBMIT_WEIGHT)
    def submit_and_cancel(self):
        """A submit taken back at once: the write path, without waiting
        for a runtime and without leaving a queue."""
        accepted = self.submit("pass")
        if accepted:
            self.cancel(accepted["execution_id"])

    @_weighted(RUN_WEIGHT)
    def run_to_end(self):
        """One execution followed to its end; reported as its own row of
        type ``RUN`` (submit to SUCCEEDED, the wait for a runtime in it)."""
        if RUN_MAX_ACTIVE and ACTIVE["runs"] >= RUN_MAX_ACTIVE:
            return self.read()
        started = time.perf_counter()
        ACTIVE["runs"] += 1
        try:
            execution, error = self.execute(RUN_CODE, started)
        finally:
            ACTIVE["runs"] -= 1
        if execution:
            events.request.fire(
                request_type="RUN",
                name="execution (submit to end)",
                response_time=(time.perf_counter() - started) * 1000,
                response_length=0,
                exception=Exception(error) if error else None,
                context={},
            )
            if RUN_PHASES and not error:
                self.phases(execution)

    def phases(self, execution: str) -> None:
        """Where the time of a finished run went, by the executor's own
        event times: one row of type ``PHASE`` per part. A part whose
        events are missing (not written yet, purged) is left out."""
        url = f"{PREFIX}/executions/{execution}"
        r = self.client.get(
            f"{url}/events?limit=200",
            name="GET /executor/executions/[id]/events (phases)",
            timeout=HTTP_TIMEOUT,
        )
        if r.status_code != 200:
            return
        # the last event of each type: a retried step ends at its last end
        at = {
            e.get("event_type"): _when(e.get("occurred_at"))
            for e in r.json().get("items", [])
        }
        at["created"] = _when(self.created)
        for name, start, end in PHASES:
            first, last = at.get(start), at.get(end)
            if first is None or last is None:
                continue
            events.request.fire(
                request_type="PHASE",
                name=name,
                response_time=max(0.0, (last - first).total_seconds() * 1000),
                response_length=0,
                exception=None,
                context={},
            )

    # -- calls -------------------------------------------------------------
    def submit(
        self, code: str | list[str], tag: str = "", multi: bool = False
    ) -> dict | None:
        """Submits ``code`` (one cell, or the cells of the first operation)
        as an execution: the 202 body, None if refused. ``tag`` goes after
        the row name (the seed's calls and the flows': their own rows)."""
        lifecycle: dict = {"operation_mode": "MULTI" if multi else "SINGLE"}
        if multi:
            lifecycle["operation_wait_timeout_seconds"] = FLOW_WAIT_TIMEOUT
        cells = [code] if isinstance(code, str) else code
        body = {
            "idempotency_key": f"{MARK}{uuid.uuid4()}",
            "lifecycle": lifecycle,
            "trigger": {"type": "INTERACTIVE"},
            "runtime": {"type": "JUPYTER", "profile": PROFILE},
            "operation": {"spec": _spec(cells, 0)},
        }
        return self.command(
            f"{PREFIX}/executions", body, f"POST /executor/executions{tag}"
        )

    def command(self, url: str, body: dict, name: str) -> dict | None:
        """One write: the 202 body, None (and a failure row) if refused."""
        with self.client.post(
            url,
            json=body,
            name=name,
            timeout=HTTP_TIMEOUT,
            catch_response=True,
        ) as r:
            if r.status_code not in (200, 201, 202):
                r.failure(f"{r.status_code}: {_text(r)}")
                return None
            return r.json()

    def cancel(self, execution: str) -> None:
        with self.client.post(
            f"{PREFIX}/executions/{execution}/cancel",
            json={"idempotency_key": f"{MARK}{uuid.uuid4()}"},
            name="POST /executor/executions/[id]/cancel",
            timeout=HTTP_TIMEOUT,
            catch_response=True,
        ) as r:
            # 409: it ended before the cancel
            if r.status_code in (200, 202, 409):
                r.success()
            else:
                r.failure(f"{r.status_code}: {_text(r)}")

    def execute(
        self, code: str, started: float, tag: str = ""
    ) -> tuple[str | None, str | None]:
        """Submits ``code`` and polls it to its end: (id, error text)."""
        accepted = self.submit(code, tag)
        if not accepted:
            return None, "submit refused"
        execution = self.running = accepted["execution_id"]
        try:
            error, _ = self.wait(execution, started, tag or " (poll)")
            return execution, error
        finally:
            self.running = None

    def wait(
        self,
        execution: str,
        started: float,
        tag: str,
        after_version: int | None = None,
        limit: float = RUN_TIMEOUT,
    ) -> tuple[str | None, int]:
        """Polls the execution until it ends: (error text or None, its
        version). With ``after_version`` (MULTI) it also stops, without an
        error, once the execution waits for its next operation at a
        version later than that of the command just accepted."""
        name = f"GET /executor/executions/[id]{tag}"
        while True:
            if time.perf_counter() - started > limit:
                self.cancel(execution)
                return f"not finished in {limit:.0f}s", 0
            time.sleep(POLL_SECONDS)
            r = self.client.get(
                f"{PREFIX}/executions/{execution}",
                name=name,
                timeout=HTTP_TIMEOUT,
            )
            if r.status_code != 200:
                return f"poll {r.status_code}", 0
            body = r.json()
            self.created = body.get("created_at")
            state = body.get("state") or {}
            status, version = state.get("status"), state.get("version") or 0
            if (
                after_version is not None
                and status == "WAITING_FOR_OPERATION"
                and version > after_version
            ):
                return None, version
            if status in EXECUTION_DONE:
                if status == "SUCCEEDED" and after_version is None:
                    return None, version
                why = (state.get("reason") or {}).get("code") or ""
                return f"{status}: {str(why)[:120]}", version

    # -- the analysis flow ---------------------------------------------------
    @_weighted(FLOW_SINGLE_WEIGHT)
    def flow_single(self):
        """The whole flow as one SINGLE execution: every cell in one
        operation, run in order in one kernel."""
        started = time.perf_counter()
        tag = " (flow single)"
        accepted = self.submit(FLOW, tag)
        if not accepted:
            return
        execution = self.running = accepted["execution_id"]
        try:
            error, _ = self.wait(execution, started, tag, limit=FLOW_TIMEOUT)
        finally:
            self.running = None
        self.flow_done("single", execution, started, error)

    @_weighted(FLOW_MULTI_WEIGHT)
    def flow_multi(self):
        """The flow as one MULTI execution: ``FLOW_OPERATION_STEPS`` cells
        an operation, the next one sent when the one before is done (the
        kernel and its variables stay), then finalize."""
        started = time.perf_counter()
        tag = " (flow multi)"
        parts = [
            FLOW[i : i + FLOW_OPERATION_STEPS]
            for i in range(0, len(FLOW), FLOW_OPERATION_STEPS)
        ]
        accepted = self.submit(parts[0], tag, multi=True)
        if not accepted:
            return
        execution = self.running = accepted["execution_id"]
        url = f"{PREFIX}/executions/{execution}"
        try:
            error = self.operations(url, execution, accepted, parts, started)
        finally:
            self.running = None
        self.flow_done("multi", execution, started, error)

    def operations(
        self,
        url: str,
        execution: str,
        accepted: dict,
        parts: list[list[str]],
        started: float,
    ) -> str | None:
        """Follows the first operation, sends the others one by one and
        finalizes. Error text or None; an execution left unfinished by an
        error is cancelled."""
        tag = " (flow multi)"
        sent = version = 0
        for number, cells in enumerate(parts):
            if number:
                if FLOW_THINK_SECONDS:
                    time.sleep(FLOW_THINK_SECONDS)
                accepted = self.command(
                    f"{url}/operations",
                    {
                        "idempotency_key": f"{MARK}{uuid.uuid4()}",
                        "expected_version": version,
                        "spec": _spec(cells, sent),
                    },
                    f"POST /executor/executions/[id]/operations{tag}",
                )
                if not accepted:
                    self.cancel(execution)
                    return f"operation {number + 1} refused"
            sent += len(cells)
            asked = time.perf_counter()
            error, version = self.wait(
                execution,
                started,
                tag,
                accepted["state"]["version"],
                FLOW_TIMEOUT,
            )
            if error:
                if not error.startswith(tuple(EXECUTION_DONE)):
                    self.cancel(execution)
                return f"operation {number + 1}: {error}"
            self.report(
                "RUN",
                f"flow multi: one operation ({len(cells)} steps)",
                (time.perf_counter() - asked) * 1000,
            )
        accepted = self.command(
            f"{url}/finalize",
            {
                "idempotency_key": f"{MARK}{uuid.uuid4()}",
                "expected_version": version,
            },
            f"POST /executor/executions/[id]/finalize{tag}",
        )
        if not accepted:
            self.cancel(execution)
            return "finalize refused"
        error, _ = self.wait(execution, started, tag, limit=FLOW_TIMEOUT)
        return error

    def flow_done(
        self, kind: str, execution: str, started: float, error: str | None
    ) -> None:
        """The flow's own row, and where its time went when it succeeded."""
        self.report(
            "RUN",
            f"flow {kind}: whole flow ({len(FLOW)} steps, submit to end)",
            (time.perf_counter() - started) * 1000,
            error,
        )
        if error or not RUN_PHASES:
            return
        r = self.client.get(
            f"{PREFIX}/executions/{execution}/events?limit=500",
            name=f"GET /executor/executions/[id]/events (flow {kind})",
            timeout=HTTP_TIMEOUT,
        )
        if r.status_code != 200:
            return
        # in the order they happened: each step's start and end, each
        # operation's end after the last step before it, and from there
        # the first step of the next operation (MULTI) or the end
        begun = step_end = op_end = None
        created = _when(self.created)
        for event in r.json().get("items", []):
            kind_of, at = (
                event.get("event_type"),
                _when(event.get("occurred_at")),
            )
            if at is None:
                continue
            if kind_of == "execution.started" and created:
                self.phase(f"flow {kind}: 1 wait for runtime", created, at)
            elif kind_of == "execution.step_started":
                if step_end:
                    self.phase(f"flow {kind}: 3 between steps", step_end, at)
                elif op_end:
                    # the poll that saw the operation end, the think time
                    # and the POST of the next one are in this too
                    self.phase(
                        f"flow {kind}: 5 wait for next operation", op_end, at
                    )
                begun, op_end = at, None
            elif kind_of == "execution.step_completed":
                if begun:
                    self.phase(f"flow {kind}: 2 one step", begun, at)
                begun, step_end = None, at
            elif kind_of == "execution.operation_completed":
                if step_end:
                    self.phase(
                        f"flow {kind}: 4 operation wrap-up", step_end, at
                    )
                step_end, op_end = None, at
            elif kind_of == "execution.completed":
                if op_end:
                    self.phase(f"flow {kind}: 6 close", op_end, at)

    def phase(self, name: str, first: datetime, last: datetime) -> None:
        self.report(
            "PHASE", name, max(0.0, (last - first).total_seconds() * 1000)
        )

    def report(
        self, kind: str, name: str, took: float, error: str | None = None
    ) -> None:
        """A row that is not one HTTP call: ``took`` in milliseconds."""
        events.request.fire(
            request_type=kind,
            name=name,
            response_time=took,
            response_length=0,
            exception=Exception(error) if error else None,
            context={},
        )


def _text(response) -> str:
    """The start of an error body, for the Failures table."""
    return (response.text or "")[:200]

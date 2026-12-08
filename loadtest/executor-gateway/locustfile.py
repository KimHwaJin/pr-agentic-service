"""Load test of the executor through our gateway, as a key caller.

    locust -f loadtest/executor-gateway/locustfile.py --host https://<host>

Every call goes to ``<host>/api/v1/executor/<path>`` with ``X-Api-Key``
only (the user is the key's owner), so a key of any tenant works: nothing
of our own API (``/users/me``, sessions) is called and no LLM runs. A
virtual user repeats three things, by weight:

- read:   one GET of a finished execution (no runtime behind it)
- submit: a submit cancelled at once (the write path, no runtime wait)
- run:    a submit followed to its end by polling (a runtime slot)

Settings come from the environment, then ``.env`` next to this file: see
README.md. Keys are read from there only and never written anywhere.
"""

import itertools
import os
import random
import time
import uuid
from datetime import datetime
from pathlib import Path

from gevent.lock import Semaphore
from locust import HttpUser, LoadTestShape, between, events, task
from locust.exception import StopUser

HERE = Path(__file__).parent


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


# what each scenario does, as (read, submit, run) weights
SCENARIOS = {
    "read": (1, 0, 0),
    "submit": (0, 1, 0),
    "run": (0, 0, 1),
    "mixed": (10, 1, 1),
}
SCENARIO = _env("LOADTEST_SCENARIO", "read").strip().lower()
if SCENARIO not in SCENARIOS:
    raise SystemExit(
        f"[loadtest] LOADTEST_SCENARIO={SCENARIO}: one of {sorted(SCENARIOS)}"
    )
_read, _submit, _run = SCENARIOS[SCENARIO]
# a weight set by itself wins over the scenario's
READ_WEIGHT = int(_env("LOADTEST_READ_WEIGHT", str(_read)))
SUBMIT_WEIGHT = int(_env("LOADTEST_SUBMIT_WEIGHT", str(_submit)))
RUN_WEIGHT = int(_env("LOADTEST_RUN_WEIGHT", str(_run)))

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
POLL_SECONDS = float(_env("LOADTEST_POLL_SECONDS", "0.5"))
RUN_TIMEOUT = float(_env("LOADTEST_RUN_TIMEOUT_SECONDS", "300"))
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
if READ_WEIGHT + SUBMIT_WEIGHT + RUN_WEIGHT <= 0:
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
        f"submit={SUBMIT_WEIGHT} run={RUN_WEIGHT} keys={len(KEYS)} "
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
        execution = self.submit("pass")
        if execution:
            self.cancel(execution)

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
    def submit(self, code: str, tag: str = "") -> str | None:
        """Submits ``code`` as a SINGLE execution: its id, None if refused.
        ``tag`` goes after the row name (the seed's calls: their own rows)."""
        body = {
            "idempotency_key": f"{MARK}{uuid.uuid4()}",
            "lifecycle": {"operation_mode": "SINGLE"},
            "trigger": {"type": "INTERACTIVE"},
            "runtime": {"type": "JUPYTER", "profile": PROFILE},
            "operation": {
                "spec": {
                    "schema_version": "1.0",
                    "steps": [
                        {
                            "sequence": 0,
                            "payload": {
                                "type": "PYTHON_EXECUTE",
                                "source": {"type": "INLINE", "content": code},
                            },
                        }
                    ],
                }
            },
        }
        with self.client.post(
            f"{PREFIX}/executions",
            json=body,
            name=f"POST /executor/executions{tag}",
            timeout=HTTP_TIMEOUT,
            catch_response=True,
        ) as r:
            if r.status_code not in (200, 201, 202):
                r.failure(f"{r.status_code}: {_text(r)}")
                return None
            return r.json()["execution_id"]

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
        execution = self.submit(code, tag)
        if not execution:
            return None, "submit refused"
        self.running = execution
        try:
            return execution, self.wait(execution, started, tag or " (poll)")
        finally:
            self.running = None

    def wait(self, execution: str, started: float, tag: str) -> str | None:
        """Polls the execution until it ends. Error text or None."""
        name = f"GET /executor/executions/[id]{tag}"
        while True:
            if time.perf_counter() - started > RUN_TIMEOUT:
                self.cancel(execution)
                return f"not finished in {RUN_TIMEOUT:.0f}s"
            time.sleep(POLL_SECONDS)
            r = self.client.get(
                f"{PREFIX}/executions/{execution}",
                name=name,
                timeout=HTTP_TIMEOUT,
            )
            if r.status_code != 200:
                return f"poll {r.status_code}"
            body = r.json()
            self.created = body.get("created_at")
            state = body.get("state") or {}
            status = state.get("status")
            if status in EXECUTION_DONE:
                if status == "SUCCEEDED":
                    return None
                why = (state.get("reason") or {}).get("code") or ""
                return f"{status}: {str(why)[:120]}"


def _text(response) -> str:
    """The start of an error body, for the Failures table."""
    return (response.text or "")[:200]

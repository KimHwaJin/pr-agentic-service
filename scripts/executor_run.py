"""Run Python code through the executor gateway with an API key.

Sends the code as one SINGLE execution to ``/api/v1/executor``, waits for
it to end and prints the state, each step's result and the cell outputs.
Standard library only::

    python scripts/executor_run.py --base https://host --key pas_live_... \\
        --code "print(1+1)"
    python scripts/executor_run.py --base ... --key ... --file my.py
    python scripts/executor_run.py --base ... --key ... --code "..." \\
        --user-header e99999   # sent as X-User-Id: must change nothing

``PAS_BASE`` and ``PAS_KEY`` are read when the options are left out.
``--insecure`` skips the TLS certificate check (a local certificate).
"""

import argparse
import json
import os
import ssl
import sys
import time
import urllib.error
import urllib.request
import uuid
from typing import Any

DONE = {"SUCCEEDED", "FAILED", "CANCELLED"}


class Api:
    def __init__(self, base: str, key: str, user: str, insecure: bool):
        self.root = base.rstrip("/") + "/api/v1"
        self.headers = {"X-Api-Key": key, "Accept": "application/json"}
        if user:
            self.headers["X-User-Id"] = user
        self.context = (
            ssl._create_unverified_context() if insecure else None  # noqa: S323
        )

    def call(
        self, method: str, path: str, body: dict[str, Any] | None = None
    ) -> tuple[int, Any]:
        data = None
        headers = dict(self.headers)
        if body is not None:
            data = json.dumps(body).encode()
            headers["Content-Type"] = "application/json"
        request = urllib.request.Request(  # noqa: S310
            self.root + path, data=data, headers=headers, method=method
        )
        try:
            with urllib.request.urlopen(  # noqa: S310
                request, timeout=60, context=self.context
            ) as response:
                status, raw = response.status, response.read()
        except urllib.error.HTTPError as error:
            status, raw = error.code, error.read()
        try:
            return status, json.loads(raw) if raw else None
        except ValueError:
            return status, raw.decode("utf-8", "replace")


def show(title: str, value: Any) -> None:
    print(f"\n== {title}")
    if isinstance(value, str):
        print(value)
    else:
        print(json.dumps(value, ensure_ascii=False, indent=2))


def output_text(output: dict[str, Any]) -> str:
    kind = output.get("output_type")
    if kind == "stream":
        text = output.get("text", "")
        return "".join(text) if isinstance(text, list) else str(text)
    if kind == "error":
        trace = output.get("traceback") or []
        return "\n".join(trace) or (
            f"{output.get('ename')}: {output.get('evalue')}"
        )
    data = output.get("data") or {}
    if "text/plain" in data:
        text = data["text/plain"]
        return "".join(text) if isinstance(text, list) else str(text)
    return f"<{', '.join(data) or kind}>"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--base", default=os.environ.get("PAS_BASE", ""))
    parser.add_argument("--key", default=os.environ.get("PAS_KEY", ""))
    parser.add_argument("--code", help="Python code to run")
    parser.add_argument("--file", help="a file with the code")
    parser.add_argument("--profile", default="default")
    parser.add_argument("--timeout", type=int, default=300)
    parser.add_argument(
        "--user-header",
        default="",
        help="an X-User-Id to send as well: the service must not read it",
    )
    parser.add_argument("--insecure", action="store_true")
    args = parser.parse_args()
    if not args.base or not args.key:
        parser.error("--base and --key (or PAS_BASE, PAS_KEY) are needed")
    if args.file:
        with open(args.file, encoding="utf-8") as source:
            code = source.read()
    else:
        code = args.code or "print(1 + 1)"
    api = Api(args.base, args.key, args.user_header, args.insecure)

    status, me = api.call("GET", "/users/me")
    show(f"호출자 GET /users/me -> {status}", me)

    body = {
        "idempotency_key": str(uuid.uuid4()),
        "lifecycle": {"operation_mode": "SINGLE"},
        "trigger": {"type": "INTERACTIVE"},
        "runtime": {"type": "JUPYTER", "profile": args.profile},
        "operation": {
            "operation_timeout_seconds": args.timeout,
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
            },
        },
    }
    status, created = api.call("POST", "/executor/executions", body)
    show(f"제출 POST /executor/executions -> {status}", created)
    if status >= 300 or not isinstance(created, dict):
        return 1
    execution_id = created.get("execution_id") or created.get("id")
    path = f"/executor/executions/{execution_id}"

    deadline = time.monotonic() + args.timeout + 60
    state, last = "", ""
    detail: Any = None
    while time.monotonic() < deadline:
        status, detail = api.call("GET", path)
        if status != 200 or not isinstance(detail, dict):
            show(f"조회 GET {path} -> {status}", detail)
            return 1
        state = (detail.get("state") or {}).get("status", "")
        if state != last:
            print(f"   상태: {state}")
            last = state
        if state in DONE:
            break
        time.sleep(2)
    else:
        print("시간 안에 끝나지 않았습니다.")
        return 1
    owner = {
        key: detail.get(key)
        for key in ("execution_id", "tenant_id", "user_id", "context")
        if key in detail
    }
    show("실행의 주인 (key의 소유자여야 함)", owner)
    show("끝난 상태", detail.get("state"))

    status, result = api.call("GET", path + "/result")
    show(f"결과 GET {path}/result -> {status}", result)

    status, notebook = api.call(
        "GET", path + "/notebook?view=FULL&start_index=0&limit=50"
    )
    print(f"\n== 출력 GET {path}/notebook -> {status}")
    cells = notebook.get("cells", []) if isinstance(notebook, dict) else []
    if not cells:
        print(json.dumps(notebook, ensure_ascii=False, indent=2))
    for cell in cells:
        outputs = cell.get("outputs") or []
        if not outputs:
            continue
        print(f"--- cell {cell.get('index', '')}")
        for output in outputs:
            print(output_text(output).rstrip())
    return 0 if state == "SUCCEEDED" else 2


if __name__ == "__main__":
    sys.exit(main())

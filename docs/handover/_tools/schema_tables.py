"""02-DB-설계서.md 부록(테이블별 물리 정의)을 실제 DB에서 만든다.

마이그레이션을 head까지 올린 DB(로컬 PostgreSQL)를 읽는다. 컬럼, 타입,
NULL, DB 기본값, 키, 인덱스는 DB에 있는 그대로이고, "앱 생성"은 ORM
모델에 파이썬 기본값만 있는 컬럼이다(DB에 직접 INSERT하면 값을 직접
넣어야 한다). 저장소 루트에서 실행한다.

    DATABASE_URL=postgresql+psycopg://<user>@<host>:5432/<db> \
        uv run python docs/handover/_tools/schema_tables.py > /tmp/schema.md

설명(DESC)은 손으로 관리한다. 컬럼이 생기면 여기에 한 줄 더한다. 설명이
없는 컬럼은 표에 "(설명 필요)"로 나오므로 그 줄을 채운다.
"""

import os
import sys
from pathlib import Path

from sqlalchemy import create_engine, inspect

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT))
try:  # internal/gaia
    import src.dtest.core.models  # noqa: F401
    import src.dtest.gaia_bridge.models  # noqa: F401
    from src.dtest.core.db import Base
except ImportError:  # main
    sys.path.insert(0, str(ROOT / "src"))
    import core.models  # noqa: F401
    from core.db import Base

# 문서에 나오는 순서(02-DB-설계서 3.1절과 같다)
TABLES = [
    "users",
    "projects",
    "project_members",
    "sessions",
    "messages",
    "images",
    "runs",
    "run_requests",
    "run_events",
    "executor_inbox",
    "code_sources",
    "memory_history",
    "memory_extraction_state",
    "workflows",
    "workflow_query_vectors",
    "batch_report_jobs",
    "batch_report_events",
    "api_clients",
    "gaia_sessions",
]
AUDIT = {
    "created_at": "행을 만든 시각",
    "updated_at": "행을 마지막으로 바꾼 시각",
}

DESC = {
    "users": {
        "id": "식별자. SSO 사번을 소문자로 바꾼 값(`user_id_of`). "
        "2026-11-01 전에 만든 사용자는 UUID 그대로",
        "employee_id": "SSO 사번",
        "name": "SSO에서 받은 이름",
        "english_name": "영문 이름",
        "department": "부서",
        "email": "메일",
        "role": "user / admin. DB 제약 없음",
        "is_active": "false면 로그인과 API 호출이 막힌다",
        "batches_disable_pending": "비활성화했지만 pr-batch가 그 사용자의 "
        "배치를 아직 끄지 못함. Worker가 다시 시도한다",
    },
    "projects": {
        "id": "식별자(UUID)",
        "name": "프로젝트 이름",
        "description": "설명",
        "system_prompt": "프로젝트 지시문",
        "code_level": "코드 생성 수준의 프로젝트 기본값",
        "is_default": "첫 로그인 때 만든 기본 프로젝트",
        "created_by": "만든 사용자",
        "deleted_at": "논리 삭제 시각",
    },
    "project_members": {
        "project_id": "프로젝트",
        "user_id": "사용자",
        "role": "owner / editor / viewer. 지금은 owner만 만든다",
    },
    "sessions": {
        "id": "식별자(UUID). LangGraph thread_id로도 쓴다",
        "project_id": "속한 프로젝트",
        "user_id": "세션을 만든 사용자",
        "title": "제목",
        "title_source": "initial(첫 메시지에서) / auto(첫 답변 뒤 LLM 요약) "
        "/ user(사용자가 바꿈)",
        "code_level": "세션의 코드 생성 수준. NULL이면 프로젝트 값",
        "active_run_id": "진행 중인 run. 값이 있으면 새 턴을 받지 않는다. "
        "FK 없음",
        "deleted_at": "논리 삭제 시각",
    },
    "messages": {
        "id": "식별자(UUID)",
        "session_id": "속한 세션",
        "run_id": "이 메시지가 속한 run. FK 없음",
        "role": "user / assistant",
        "content": "본문",
        "attachments": "첨부 목록 JSON(이미지 참조, 결과물 링크)",
    },
    "images": {
        "id": "식별자(UUID)",
        "user_id": "보낸 사용자. FK 없음",
        "project_id": "프로젝트. FK 없음",
        "session_id": "세션. FK 없음",
        "run_id": "이 이미지를 쓴 run",
        "name": "파일 이름",
        "mime_type": "MIME 형식",
        "size_bytes": "크기(바이트)",
        "width": "가로(픽셀)",
        "height": "세로(픽셀)",
        "sha256": "파일 sha256",
        "path": "`STORAGE_ROOT` 아래 상대경로",
    },
    "runs": {
        "id": "식별자(UUID)",
        "session_id": "속한 세션",
        "project_id": "세션의 프로젝트(사본). FK 없음",
        "user_id": "요청한 사용자(사본). FK 없음",
        "status": "queued / running / waiting_input / waiting_executor "
        "/ succeeded / failed / cancelled",
        "model": "사용할 모델 별칭(`MODELS`의 name)",
        "input": "사용자 입력 JSON",
        "resume": "멈춘 run을 이어 갈 때 넘길 값",
        "waiting": "기다리는 대상. executor 대기면 execution_id가 들어 있다",
        "error": "실패 사유",
        "cancel_requested": "취소 요청 여부",
        "lease_owner": "실행 중인 Worker(`호스트이름:pid`)",
        "lease_expires_at": "lease 만료 시각",
        "attempts": "마지막으로 멈춘 뒤 claim된 횟수. "
        "`RUN_MAX_ATTEMPTS`를 넘으면 실패 처리",
        "finished_at": "끝난 시각",
        "recovery_checked_at": "놓친 executor 이벤트를 마지막으로 확인한 "
        "시각(MissedEventRecovery)",
    },
    "run_requests": {
        "session_id": "세션",
        "key": "요청의 Idempotency-Key",
        "request_hash": "요청 본문 해시. 같은 키에 다른 본문이면 거부",
        "run_id": "처음 만든(또는 이어 간) run",
        "resumed": "새 run이 아니라 멈춘 run을 이어 간 요청인지",
    },
    "run_events": {
        "id": "순번. SSE 이벤트 id로 쓴다",
        "session_id": "세션. FK 없음",
        "run_id": "이벤트를 낸 run. FK 없음",
        "type": "이벤트 종류",
        "data": "이벤트 본문 JSON",
    },
    "executor_inbox": {
        "event_id": "executor 이벤트 id. 중복 수신을 막는 키",
        "execution_id": "executor Execution id",
        "event_type": "이벤트 종류",
        "event_sequence": "Execution 안 이벤트 순번",
        "payload": "이벤트 본문 JSON(executor API로 다시 읽어 확인한 값)",
        "received_at": "받은 시각. 보존 정리 기준",
    },
    "code_sources": {
        "id": "식별자(UUID)",
        "user_id": "사용자. FK 없음",
        "project_id": "프로젝트. FK 없음",
        "session_id": "세션. FK 없음",
        "run_id": "이 코드를 만든 run. FK 없음",
        "tool_call_id": "Agent 도구 호출 id",
        "path": "executor 기준 상대경로. 행의 멱등 키",
        "sha256": "파일 sha256",
        "size_bytes": "크기(바이트)",
        "kind": "setup / tool / custom",
        "skill": "skill 이름",
        "tool": "tool 이름",
        "call_key": "계획 안의 호출 키",
        "tool_version": "tool 코드의 sha256",
        "purpose": "코드의 목적",
        "approved_by": "승인한 사용자",
        "edited": "사용자가 코드를 고쳤는지",
        "execution_id": "제출된 executor Execution",
        "operation_id": "executor Operation",
        "step_id": "executor Step",
        "file_deleted_at": "파일을 지운 시각(행은 남는다)",
    },
    "memory_history": {
        "id": "순번",
        "project_id": "프로젝트. FK 없음",
        "item_id": "메모리 주제 id",
        "action": "create / update / delete",
        "before": "바꾸기 전 내용",
        "after": "바꾼 뒤 내용",
        "actor_type": "user / agent",
        "actor_id": "바꾼 주체. user면 users.id, agent면 내부 이름"
        "(대화 Agent는 main)",
        "session_id": "Agent가 대화 중 바꾼 경우 그 세션",
        "run_id": "Agent가 대화 중 바꾼 경우 그 run",
    },
    "memory_extraction_state": {
        "project_id": "프로젝트(PK). FK 없음",
        "processed_until_at": "처리한 마지막 메시지의 created_at",
        "processed_until_id": "처리한 마지막 메시지 id",
        "dirty": "처리할 대화가 있음",
        "last_activity_at": "마지막 대화 시각",
        "pending_turns": "아직 처리하지 않은 턴 수",
        "lease_owner": "처리 중인 Worker",
        "lease_expires_at": "lease 만료. 재시도의 다음 시도 시각으로도 쓴다",
        "attempts": "시도 횟수",
        "last_error": "마지막 오류",
    },
    "workflows": {
        "id": "식별자(UUID)",
        "name": "이름",
        "user_request": "원래 사용자 요청",
        "document": "워크플로우 문서 JSON",
        "user_queries": "검색용 질문 예시",
        "tags": "태그",
        "lifecycle": "candidate / template",
        "author_id": "작성자",
        "source_run_id": "이 워크플로우가 나온 run",
        "source_workflow_id": "복제해 온 원본",
        "revision": "수정 번호",
        "index_state": "검색 색인 상태(처음 값 not_indexed)",
        "deleted_at": "논리 삭제 시각",
    },
    "workflow_query_vectors": {
        "id": "순번",
        "workflow_id": "워크플로우",
        "revision": "벡터를 만든 워크플로우 수정 번호",
        "query": "질문 문장",
        "model": "임베딩 공간(`모델:차원`)",
        "embedding": "임베딩. 컬럼에 차원을 고정하지 않는다",
        "active": "검색 대상인지",
    },
    "batch_report_jobs": {
        "id": "식별자(UUID)",
        "idempotency_key": "`batch-report:{execution_id}`",
        "owner_id": "Execution의 context.user_id. 이 사용자만 본다",
        "execution_id": "executor Execution",
        "batch_id": "pr-batch 배치 id",
        "batch_run_id": "pr-batch 실행 id",
        "execution": "작업을 시작한 Execution의 trigger, context, metadata",
        "state": "QUEUED / COLLECTING / GENERATING / MATERIALIZING "
        "/ SUCCEEDED / FAILED",
        "failed_stage": "실패한 단계",
        "title": "리포트 제목",
        "markdown": "리포트 본문",
        "summary": "같은 배치의 다음 실행이 읽는 요약",
        "artifact_id": "저장한 executor Artifact",
        "error": "실패 사유",
        "lease_owner": "처리 중인 Worker",
        "lease_expires_at": (
            "lease 만료. COLLECTING 대기 중에는 다음 시도 시각"
        ),
        "collecting_since": "노트북을 기다리기 시작한 시각",
        "finished_at": "끝난 시각",
    },
    "batch_report_events": {
        "id": "순번",
        "job_id": "리포트 작업. FK 없음",
        "type": "이벤트 종류(대화 이벤트와 같은 형식)",
        "data": "이벤트 본문 JSON",
    },
    "api_clients": {
        "id": "식별자(UUID)",
        "name": "클라이언트 이름",
        "tenant": "이 키의 실행과 배치가 속하는 executor tenant",
        "key_prefix": "키 앞부분(식별용)",
        "key_sha256": "키의 sha256. 키 원문은 저장하지 않는다",
        "status": "active / revoked",
        "owner_user_id": "키의 주인. 이 키로 온 요청은 모두 이 사용자의 것. "
        "NULL(2026-12-03 전 발급)이면 거부한다",
        "kind": "standard / master",
        "description": "용도 설명",
        "created_by": "발급한 관리자. FK 없음",
        "revoked_at": "폐기 시각",
        "last_used_at": "마지막 사용 시각",
        "batches_disable_pending": "tenant가 끊겼지만 pr-batch가 그 "
        "tenant의 배치를 아직 끄지 못함. Worker가 다시 시도한다",
    },
    "gaia_sessions": {
        "user_id": "gaia 호출자(사용자)",
        "gaia_session_id": "gaia가 준 세션 id",
        "session_id": "이어 가는 우리 세션",
    },
}


def type_of(column) -> str:
    name = str(column["type"])
    return {
        "TIMESTAMP": "timestamptz",
        "DOUBLE PRECISION": "DOUBLE",
    }.get(name, name)


def default_of(table: str, column) -> str:
    server = column.get("default")
    if column.get("autoincrement") and server and "nextval" in server:
        return "시퀀스"
    if server is not None:
        return str(server).split("::")[0].strip("'") or "''"
    orm = Base.metadata.tables.get(table)
    if orm is not None and column["name"] in orm.c:
        if orm.c[column["name"]].default is not None:
            return "앱 생성"
    return ""


def main() -> None:
    url = os.environ["DATABASE_URL"]
    inspector = inspect(create_engine(url))
    for table in TABLES:
        pk = inspector.get_pk_constraint(table)["constrained_columns"]
        fks = inspector.get_foreign_keys(table)
        print(f"### {table}\n")
        print("| 컬럼 | 타입 | NULL | 기본값 | 설명 |")
        print("|---|---|---|---|---|")
        audit = []
        for column in inspector.get_columns(table):
            name = column["name"]
            if name in AUDIT:
                audit.append(name)
                continue
            label = f"`{name}`" + (" PK" if name in pk else "")
            null = "Y" if column["nullable"] else "N"
            text = DESC.get(table, {}).get(name, "(설명 필요)")
            print(
                f"| {label} | {type_of(column)} | {null} "
                f"| {default_of(table, column)} | {text} |"
            )
        if audit:
            print("\n감사 컬럼: " + ", ".join(f"`{a}`" for a in audit))
        lines = []
        for fk in fks:
            cols = ", ".join(fk["constrained_columns"])
            target = ", ".join(fk["referred_columns"])
            lines.append(
                f"- FK `{fk['name']}` ({cols}) → "
                f"{fk['referred_table']}({target})"
            )
        for unique in inspector.get_unique_constraints(table):
            cols = ", ".join(unique["column_names"])
            lines.append(f"- UNIQUE `{unique['name']}` ({cols})")
        for index in sorted(
            inspector.get_indexes(table), key=lambda i: i["name"]
        ):
            if index.get("duplicates_constraint"):
                continue
            cols = ", ".join(
                c if c else e
                for c, e in zip(
                    index["column_names"],
                    index.get("expressions") or index["column_names"],
                    strict=False,
                )
            )
            where = index.get("dialect_options", {}).get("postgresql_where")
            kind = "UNIQUE INDEX" if index.get("unique") else "INDEX"
            using = index.get("dialect_options", {}).get("postgresql_using")
            extra = f" USING {using}" if using and using != "btree" else ""
            cond = f" WHERE {where}" if where else ""
            lines.append(f"- {kind} `{index['name']}` ({cols}){extra}{cond}")
        if lines:
            print("\n" + "\n".join(lines))
        print()


if __name__ == "__main__":
    main()

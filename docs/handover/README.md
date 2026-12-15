# pr-agentic-service 인수인계 문서

기준: 저장소 `pr-agentic-service` `main` `a6448aa` (2026-12-14, `internal/gaia` `003fb4b`와 같은 내용), 스키마 리비전 `0009`

이 폴더의 문서는 위 커밋의 코드, 설정 파일, 마이그레이션을 읽고 쓴 것이다. 코드와 문서가 다르면 코드가 맞다. 코드에 없는 운영 환경 정보(DB 서버 구성, 연결 한도 등)는 이전 인수인계 문서(2026-11-22)의 기록을 옮긴 것이고, 그런 곳에는 "2026-11-22 기록"이라고 적었다. 인수할 때 다시 확인한다.

경로는 `internal/gaia` 기준이다(서비스 코드는 `src/dtest/` 아래). `main`의 경로는 [4절](#4-저장소와-작업-규칙)의 대응 표로 바꿔 읽는다.

| 문서 | 내용 | 먼저 읽을 사람 |
|---|---|---|
| [01-소스코드-설명서](01-소스코드-설명서.md) | 저장소 구조, 계층과 의존 규칙, 모듈 사전, 요청 흐름, Worker, 불변식, 기능 추가 가이드 | 개발자 |
| [02-DB-설계서](02-DB-설계서.md) | 논리·물리 설계, 상태 전이, 인덱스, 잠금, 마이그레이션, 보존, 공유 스토리지와 Redis, 테이블별 컬럼 정의 | 개발자, DBA |
| [03-운영자-가이드](03-운영자-가이드.md) | 부하 지점, 스케일과 재시작, 장애 진단, 진단 SQL, 운영 작업, 금지 사항, 설정 | 운영자 |
| [04-유지보수-가이드](04-유지보수-가이드.md) | 작업 규칙, 변경 체크리스트, 릴리스와 배포, 의존성, 정기 점검, 남은 일 | 개발자, 운영자 |
| [05-SDD-소프트웨어-설계서](05-SDD-소프트웨어-설계서.md) | 요구사항과 제약, 아키텍처 뷰, 동적 설계, 인터페이스, 품질 속성, 추적표 | 설계 검토자 |
| [06-ADR-아키텍처-결정-기록](06-ADR-아키텍처-결정-기록.md) | 구조를 정한 결정과 그 이유, 유보된 결정 | 구조를 바꾸려는 사람 |

`_tools/schema_tables.py`는 02의 부록(테이블별 물리 정의)을 실제 DB에서 만드는 스크립트다.

이전 세트(`00-handover.md`, `01-source-guide.md`, `02-db-logical.md`, `03-db-physical.md`, `04-operator-guide.md`, 2026-11-22 기준)는 이 세트로 대체했다. 그중 `02-db-logical.md`와 `03-db-physical.md`는 산출물 생성 스크립트(`docs/deliverables/tools/`)의 입력이어서 `docs/deliverables/tools/source/`로 옮겨 두었다. 스키마가 바뀌면 그 두 파일도 고친 뒤 산출물을 다시 만든다.

---

## 1. 서비스 정의

pr-agentic-service는 사내 데이터 분석 Agent 서비스다.

- 사용자가 채팅으로 분석을 요청하면 Agent가 분석 계획을 세워 승인을 받고, 분석 코드를 executor에 보내 실행하고, 결과를 읽어 리포트를 쓴다. Agent는 분석 코드를 직접 실행하지 않는다.
- 사용자, 프로젝트, 세션 계층을 가진 채팅 API다. 브라우저는 사내 SSO로 로그인한다.
- 다른 서비스와 에이전트가 executor와 pr-batch를 쓸 때 거치는 게이트웨이다. API 키(`X-Api-Key`)를 이 서비스가 발급하고, 키마다 주인(사용자)이 있다.
- pr-batch의 배치 실행이 성공하면 그 결과를 분석한 리포트를 자동으로 만든다.
- 내부망에서는 gaia 템플릿의 FastAPI 앱에 붙어 동작하고, gaia 채팅 화면에서 workflow `dtest.analyst`로도 쓸 수 있다.

하지 않는 것: 분석 코드 실행과 커널 관리(executor), 배치 예약과 실행(pr-batch), 분석 tool의 내용(별도 담당이 관리. `src/dtest/assets/`는 예시 수준), 프론트엔드 화면(테스트 콘솔 `/dev/`만 있다).

---

## 2. 시스템 구성

```mermaid
flowchart LR
  B[브라우저] -->|SSO 쿠키| API
  X[다른 서비스·에이전트] -->|X-Api-Key| API
  GA[gaia 채팅] -->|workflow dtest.analyst| BR[gaia_bridge]
  subgraph POD["프로세스 1개 (RUN_MODE=all)"]
    API[api_service]
    BR
    W[worker]
    AG[agent]
  end
  API --> PG[(PostgreSQL)]
  BR --> PG
  W --> PG
  API <--> RD[(Redis)]
  W <--> RD
  W --> AG
  AG --> LLM[LLM 게이트웨이]
  AG --> EX[executor]
  API --> EX
  API --> PB[pr-batch]
  EX -->|이벤트 Stream| RD
  AG <--> PV[(공유 PV)]
  EX <--> PV
```

| 구성요소 | 용도 | 끊기면 |
|---|---|---|
| PostgreSQL (pgvector) | 앱 테이블 19개, LangGraph checkpoint와 store | 모든 요청 실패, run 실행 중단. 돌아오면 재시작 없이 복구 |
| Redis | 로그인 세션, SSE 전달, run 깨우기, executor 이벤트 Stream, 취소 재시도 목록 | 로그인 확인이 실패해 인증이 필요한 요청이 모두 실패 |
| executor | 분석 코드 실행, 노트북, Artifact | 분석 실패, 게이트웨이와 결과물 조회 502/504. 일반 대화는 정상 |
| pr-batch | 배치 등록과 조회(게이트웨이로 중계) | 배치 호출만 502/504 |
| LLM 게이트웨이 (OpenAI 호환) | 모델 호출 | run이 `failed`로 끝난다 |
| 임베딩 게이트웨이 | 워크플로우 유사도 검색 | 워크플로우 추천만 안 된다 |
| SSO(IdP) | 로그인 | 새 로그인 불가. 이미 로그인한 세션은 유지 |
| 공유 PV | executor와 코드·결과 파일 교환 | 코드 제출과 결과 읽기 실패 |
| Phoenix (선택) | Agent 추적 | 영향 없음 |

프로세스 하나에 API와 Worker(백그라운드 루프)가 함께 있다. 같은 프로세스를 여러 Pod로 띄워 부하를 나눈다. `RUN_MODE`(`all` | `api` | `worker`)로 둘을 따로 띄울 수 있지만 지금 배포는 `all`이다.

---

## 3. 기술 스택

| 항목 | 값 |
|---|---|
| 언어 | Python 3.11 (`internal/gaia`, `requires-python >=3.11,<3.12`). `main`은 3.12 |
| 웹 | FastAPI 0.136.3 (`>=0.115,<0.137`로 제한), uvicorn 0.54.0 |
| Agent | LangChain 1.4.5 (`create_agent`와 middleware), LangGraph 1.2.15, langchain-openai 1.7.1 |
| 상태 저장 | langgraph-checkpoint-postgres `==3.1.3` (고정) |
| DB | SQLAlchemy 2.1.4 (async), psycopg 3.3.6, Alembic 1.20.0, pgvector 0.5.1 |
| Redis | redis-py 7.4.1 (`>=7,<8`). 서버는 6.2 이상(`XAUTOCLAIM`) |
| HTTP 클라이언트 | httpx 0.28.1 |
| 패키지 관리 | uv (`uv.lock`). `[tool.uv] package = false` |
| 품질 도구 | pytest, ruff(줄 길이 79), ty |

버전은 `uv.lock`에 잠긴 값이다. 내부망에서는 HCP 라이브러리와 gaia 템플릿의 기본 의존성을 `pyproject.toml`에 더한 뒤 `uv lock`을 다시 한다(`docs/internal-network.md`).

---

## 4. 저장소와 작업 규칙

| 브랜치 | 용도 | 구조 |
|---|---|---|
| `main` | 사외 개발·검증 | 코드가 `src/` 바로 아래. 자체 FastAPI 앱(`src/main.py`) |
| `internal/gaia` | 내부망 포팅 | 코드가 `src/dtest/` 아래. gaia 템플릿 앱에 `attach` |

경로 대응은 다음과 같다.

| `internal/gaia` | `main` |
|---|---|
| `src/dtest/{agent,api_service,core,worker}/` | `src/{agent,api_service,core,worker}/` |
| `src/dtest/{assets,catalogs,migrations,web}/`, `src/dtest/alembic.ini` | 저장소 루트의 `assets/`, `catalogs/`, `migrations/`, `web/`, `alembic.ini` |
| `from src.dtest.core.config import ...` | `from core.config import ...` |
| `app.py` + `src/dtest/entry.py`, `src/dtest/local.py` | `src/main.py` |
| `/api/v1/healthz`(생존), `/api/admin/appReady`(준비, gaia 제공) | `/healthz`, `/readyz` |
| `src/dtest/gaia_bridge/`, `src/workflows/dtest/analyst.py`, `src/dtest/core/gaia_scope.py`, `src/dtest/winloop.py` | 없음. `gaia_sessions` 테이블은 마이그레이션 `0004`가 만들므로 `main`의 DB에도 있다 |

작업 규칙(2026-10-19, 2026-10-31 지시):

- 모든 변경은 `main`과 `internal/gaia` 두 브랜치에 함께 반영하고 push한다.
- PR을 만들지 않는다. 로컬에서 `main`에 병합한 뒤 `origin main`으로 push한다.
- 마이그레이션 리비전 번호는 두 브랜치가 같아야 한다.
- gaia 템플릿의 파일(`src/server.py`, `src/config.py`, `src/gaia/`, `src/common/`, `src/lib/`, `src/routers/`)은 건드리지 않는다. 이 저장소에는 그 파일이 없다.

자세한 절차는 [04 유지보수 가이드 1절](04-유지보수-가이드.md#1-작업-규칙)에 있다.

---

## 5. 비밀값

문서에 실제 값을 적지 않는다. 이름으로만 가리킨다.

| 설정 키 | 내용 | 맞출 상대 |
|---|---|---|
| `DATABASE_URL` | PostgreSQL 접속 문자열(계정, 비밀번호 포함) | DBA |
| `REDIS_URL` 또는 `REDIS_SENTINEL_*` | Redis 접속. Sentinel의 `REDIS_SENTINEL_AUTH`는 사내 방식으로 암호화한 값이고 `hcp` 라이브러리로 복호화한다 | executor와 같은 Redis |
| `LLM_API_KEY`, `EMBEDDING_API_KEY` | 모델, 임베딩 게이트웨이 키 | 게이트웨이 |
| `EXECUTOR_API_KEY` | executor를 부르는 우리 키 | executor에 등록된 키 |
| `EXECUTOR_ADMIN_API_KEY` | executor 운영 API용 키. 비면 관리자 화면의 런타임·정비 기능만 503 | executor |
| `BATCH_API_KEY` | pr-batch를 부르는 우리 키 | pr-batch에 등록된 키 |
| `PHOENIX_API_KEY` | Phoenix 키(선택) | Phoenix |

- 저장소의 `config.{dev,stg,prd}.yml`에는 `<...>` 자리표시만 있다. 내부망에서 실제 값을 채운다. 자리표시가 하나라도 남으면 기동이 거부된다.
- 실제 값이 든 설정 파일은 내부망 밖으로 옮기지 않는다.
- 이 서비스가 발급하는 API 키는 원문을 저장하지 않는다(`api_clients.key_sha256`). 원문은 발급 응답에 한 번만 나온다.

---

## 6. 현재 상태와 남은 일

### 6.1 바뀐 것 (이전 인수인계 문서 2026-11-22 이후)

| 날짜 | 변경 | 문서에 반영된 곳 |
|---|---|---|
| 2026-11-24 | executor의 커널·자원 사용량 조회, 남겨진 커널 삭제를 게이트웨이로 중계 | 01 3.2절 |
| 2026-11-25 | 관리자가 브라우저에서 Execution을 취소(다른 tenant 포함) | 01 3.2절 |
| 2026-12-02 | 관리자가 tenant를 골라 모든 사용자의 배치를 읽기(`/api/v1/admin/batch/...`) | 01 3.2절 |
| 2026-12-03 | API 키를 한 사람의 것으로 묶음(`api_clients.owner_user_id`, 리비전 `0009`). 들어오는 `X-User-Id`를 읽지 않음. 주인 없는 이전 키는 401 | 01 3.3절, 05 6절, ADR-008 |
| 2026-12-03 | gaia 대화를 사용자별 "가이아" 프로젝트로 격리. 프로젝트 메모리와 지침을 읽지 않음. 로그인한 적 없는 사번은 만들지 않음 | 01 6절, ADR-010 |
| 2026-12-06 | 끝난 Execution 정리(purge)와 Execution을 넘나드는 Artifact 목록 중계 | 01 3.2절 |
| 2026-12-06 | 재개된 도구 호출이 처음과 같은 경로를 가도록 수정(코드 폴더 선점, 커널 생존 확인 1회) | 01 7절 |
| 2026-12-06 | 노트북 보기 화면과 콘솔에서 값이 스크립트로 실행되지 않게 수정 | |
| 2026-12-08 | executor 게이트웨이 전용 부하 테스트 추가(`loadtest/executor-gateway/`) | 03 2절 |
| 2026-12-10 | `USER_INITIAL_ACTIVE` 추가. false면 첫 로그인 사용자를 비활성으로 만든다 | 03 6절, 9절 |
| 2026-12-14 | executor 게이트웨이 부하 테스트의 상태 조회 간격 기본값을 0.5초에서 2초로 변경(`LOADTEST_POLL_SECONDS`, 게이트웨이 가이드의 권장 2~5초) | `loadtest/executor-gateway/README.md` |
| 2026-12-14 | 다른 tenant 키의 주인이 우리 사용자가 아니라는 답을 게이트웨이가 30초 캐시(호출마다 DB를 두 번 조회하던 것을 없앰) | 01 3.3절, 9.3절, 03 6절, 9절 |
| 2026-12-15 | 산출물의 ERD와 Table 정의서(`docs/deliverables/` 04, 05, 06)를 리비전 `0009`로 현행화(`api_clients.owner_user_id`) | 04 3절 |

### 6.2 진행 중

이 저장소 기준으로 진행 중인 작업 브랜치는 없다. `main`과 `internal/gaia`가 같은 내용이다.

### 6.3 알려진 한계

| 항목 | 내용 |
|---|---|
| 내부망 로그의 요청 ID와 키 가림 | `app.py` 경로의 `attach`는 `install_log_field`만 부른다. 메시지 끝에 `request_id=`를 붙이고 키를 `***`로 가리는 필터(`install_filters`)는 `configure_logging`을 부르는 `src/dtest/local.py`와 `scripts/migrate.py` 경로에서만 설치된다. 내부망에서 두 동작이 필요한지, HCP 로거가 대신하는지 확인이 필요하다 |
| gaia 호출자 신원 | gaia가 주는 사번과 세션 id를 검증할 수 없다. 남의 사번과 그 사람의 gaia 세션 id를 모두 아는 호출은 그 대화를 잇는다. gaia가 사용자 증명을 넘겨 줘야 풀린다(`docs/internal-network.md`) |
| 자동 삭제 없는 테이블 | `messages`, `runs`, `batch_report_jobs`, `memory_history`, `workflow_query_vectors`는 계속 증가한다. 보존 정책이 없다 |
| 프로젝트 공유 | 기능이 없다. `project_members` 테이블만 준비되어 있다 |
| 사용자당 동시 실행 제한 | `RUN_USER_CONCURRENCY`는 소프트 제한이다. 두 Pod가 동시에 claim하면 잠깐 넘을 수 있다 |
| 지표와 경보 | 지표 대시보드가 없다. 상태는 `/api/v1/healthz`, 로그, DB 조회로 본다 |
| 분석 자산 | `src/dtest/assets/`의 skill과 tool은 예시 수준이다 |
| executor 쪽 사안(2026-11-22 로컬 부하 테스트 기록) | 실행 제출(`POST /executions`)이 동시 요청에서 초 단위로 느려짐(초당 3~7건), 실행 목록 조회의 간헐적 500, 메모리 한도로 런타임 배정이 12~13초씩 멈춤. executor 담당에게 전달한 상태였다. 지금 상태는 executor 담당에게 확인한다([03 2절](03-운영자-가이드.md#2-부하를-받는-지점)) |

### 6.4 참고 기록

| 문서 | 내용 |
|---|---|
| `README.md` | 구조 요약, 로컬 실행 |
| `docs/internal-network.md` | gaia 템플릿 반영 방법, gaia 대화 격리, 두 브랜치 운영 |
| `docs/operations.md` | 운영 메모 |
| `docs/load-design.md` | 부하 설계 원칙과 측정 기록 |
| `docs/api-guide.md` | 프론트엔드 연동(API, SSE, HITL) |
| `docs/design/` | 설계 문서 |
| `docs/specs/` | 서비스 간 인증, SSO 확인 절차, Workflow 1.0 |
| `docs/gateway/` | executor, pr-batch 게이트웨이 명세(외부 호출자용) |
| `docs/tool-authoring.md` | 분석 tool 파일 작성 규칙 |
| `docs/phoenix-tracing.md` | Phoenix 추적 |
| `docs/deliverables/` | 개발 산출물(아키텍처, ERD, Table 정의서, 매뉴얼, Redis 정의서) |
| `docs/reviews/` | run API 검토 기록, API 점검 체크리스트, 도구 목록 |
| `config.example.yml` | 모든 설정 키의 설명 |

---

## 7. 담당

| 역할 | 담당 | 연락처 |
|---|---|---|
| 서비스 개발·운영 | (작성 필요) | (작성 필요) |
| executor | (작성 필요) | (작성 필요) |
| pr-batch | (작성 필요) | (작성 필요) |
| 분석 skill·tool | (작성 필요) | (작성 필요) |
| DB(사내 서비스형 PostgreSQL), Redis | (작성 필요) | (작성 필요) |
| SSO(IdP) | (작성 필요) | (작성 필요) |
| LLM·임베딩 게이트웨이 | (작성 필요) | (작성 필요) |
| gaia 템플릿, HCP 라이브러리 | (작성 필요) | (작성 필요) |

# pr-agentic-service 소프트웨어 설계서 (SDD)

| 항목 | 값 |
|---|---|
| 대상 | pr-agentic-service |
| 기준 | 저장소 `pr-agentic-service` `main` `a6448aa` (2026-12-14, `internal/gaia` `003fb4b`와 같은 내용), 스키마 리비전 `0009` |
| 미반영 | 없음. 진행 중인 작업 브랜치가 없다 |
| 관련 문서 | [01 소스코드 설명서](01-소스코드-설명서.md), [02 DB 설계서](02-DB-설계서.md), [03 운영자 가이드](03-운영자-가이드.md), [04 유지보수 가이드](04-유지보수-가이드.md), [06 ADR](06-ADR-아키텍처-결정-기록.md) |

경로는 `internal/gaia` 기준이다. 이 문서는 "무엇을, 왜 이런 구조로 만들었나"를 한곳에 모은 설계서다. 파일 단위 설명은 01, 표 단위는 02, 결정의 근거와 대안은 06에 있고 여기서는 겹치지 않게 연결만 한다.

---

## 1. 개요

### 1.1 목적

pr-agentic-service는 사내 데이터 분석 Agent 서비스다. 사용자가 채팅으로 분석을 요청하면 Agent가 분석 계획을 세워 승인을 받고, 분석 코드를 executor에 보내 실행하고, 결과를 읽어 리포트를 쓴다. Agent는 분석 코드를 직접 실행하지 않는다. 다른 서비스와 에이전트가 executor와 pr-batch를 쓸 때 거치는 입구이기도 하다.

### 1.2 범위

| 포함 | 제외 |
|---|---|
| 사용자, 프로젝트, 세션, 메시지를 가진 채팅 API와 SSE | 프런트엔드 화면(테스트 콘솔 `/dev/`만 있다) |
| Agent의 계획, 사용자 확인(HITL), 실행 요청, 결과 해석, 리포트 작성 | 분석 코드의 실행과 커널 관리(executor) |
| 워크플로우 등록, 검증, 검색, 승격 | 분석 tool의 내용(별도 담당. 저장소의 `src/dtest/assets/`는 예시) |
| 프로젝트 메모리(주제, 본문, 이력) | 배치의 예약과 실행(pr-batch) |
| SSO 로그인, API 키 발급과 검증 | SSO(IdP) 자체, LLM·임베딩 게이트웨이 자체 |
| executor·pr-batch 게이트웨이 | executor·pr-batch의 내부 권한 규칙 |
| 성공한 배치 실행의 리포트 자동 작성 | 지표 수집과 경보(없다) |
| gaia 채팅 연동(workflow `dtest.analyst`) | gaia 템플릿과 HCP 라이브러리 자체 |

### 1.3 용어

| 용어 | 뜻 |
|---|---|
| run | 사용자 턴 하나. `runs` 표의 행 하나 |
| 턴 | 사용자의 메시지 하나와 그에 대한 처리 전체 |
| lease | run 한 건을 어느 Worker가 실행 중인지 나타내는 기록(`lease_owner`, `lease_expires_at`) |
| interrupt | LangGraph가 도구 안에서 그래프를 멈추는 것. 상태는 체크포인트에 남는다 |
| 체크포인트 | 세션별 그래프 상태. `thread_id`가 세션 id다 |
| HITL | 사용자 확인. 질문, 계획 승인, 코드 승인, 워크플로우 저장 제안 |
| 담당자(persona) | 대화 담당 `main`과 분석 담당 `analyst`. 한 그래프의 상태값이다 |
| skill, tool, knowledge | 분석 절차 문서, executor에서 실행되는 분석 함수, 도메인 지식 문서 |
| 워크플로우 | Workflow 1.0 문서. 후보(작성자만 본다)와 템플릿(승격되어 모두가 검색한다) |
| Execution, Operation, Step | executor의 실행 요청 한 건, 한 번에 보낸 Step 묶음, 노트북 셀 하나에 해당하는 코드 |
| Artifact | executor에 등록된 결과물(리포트, 노트북) |
| tenant | executor와 pr-batch에서 호출 서비스를 나누는 단위. 우리 값은 `EXECUTOR_TENANT_ID` |
| 게이트웨이 | `/api/v1/executor/...`, `/api/v1/batch/...`. 호출자를 확인한 뒤 우리 키로 넘긴다 |
| 일반 키, 마스터 키 | API 키의 종류. 게이트웨이의 조회 범위가 주인의 것 또는 tenant 전체다 |

---

## 2. 시스템 맥락

```mermaid
flowchart LR
  B[브라우저] -- "SSO 쿠키" --> S
  X[다른 서비스·에이전트] -- "X-Api-Key" --> S
  GA[gaia 채팅] -- "workflow dtest.analyst" --> S
  subgraph S["pr-agentic-service 인스턴스 × N (API + Worker, 프로세스 1개)"]
  end
  S <-- "앱 표, 체크포인트, store" --> DB[(PostgreSQL)]
  S <-- "로그인 세션, 발행/구독, Stream 소비" --> R[(Redis)]
  S -- "REST (우리 키, 신원 헤더)" --> E[executor]
  S -- "REST (우리 키, 신원 헤더)" --> PB[pr-batch]
  S -- "OpenAI 호환" --> L[LLM·임베딩 게이트웨이]
  S -- "userinfo" --> I[SSO]
  E -- "XADD executor.events.{tenant}" --> R
  PB -- "배치 실행 제출" --> E
  S -- "코드 파일 쓰기, 결과 읽기" --> PV[(공유 저장소)]
  E -- "코드 사본, 결과 쓰기" --> PV
```

| 외부 요소 | 관계 | 계약 |
|---|---|---|
| 브라우저(프런트엔드) | 채팅, SSE, 관리 화면 | `docs/api-guide.md`, OpenAPI |
| 다른 서비스·에이전트 | 게이트웨이로 executor와 pr-batch 사용 | `docs/gateway/` |
| gaia | workflow `dtest.analyst`로 호출 | `docs/internal-network.md` |
| PostgreSQL | 상태의 원본이자 인스턴스 사이의 조율 수단(큐, lease, advisory lock) | [02 DB 설계서](02-DB-설계서.md) |
| Redis | 로그인 세션, 이벤트 발행/구독, run 깨우기, executor 이벤트 Stream | `docs/deliverables/09-redis-definition.md` |
| executor | 코드 실행, 결과, Artifact | executor 저장소의 `docs/handover/` |
| pr-batch | 배치 등록과 실행 | `docs/gateway/batch-gateway.md` |
| 공유 저장소 | 우리가 코드 파일을 쓰고 executor가 결과를 쓴다 | [02 6.1절](02-DB-설계서.md#61-공유-pv) |
| LLM·임베딩 게이트웨이 | 채팅 모델, 임베딩(워크플로우 검색) | 설정 `MODELS`, `EMBEDDING_*` |
| SSO | 사번과 이름 확인 | `docs/specs/sso-check.md`, `src/dtest/idp_login.py` |

---

## 3. 요구사항과 제약

### 3.1 기능 요구사항

받은 요구사항 17개(번호 1~11, 14~19)는 `docs/requirements-tc/README.md`에 시나리오와 테스트 케이스로 정리되어 있다. 아래 표의 "요구" 칸은 그 번호다.

| 번호 | 요구사항 | 요구 | 설계에서 맡는 곳 |
|---|---|---|---|
| F-1 | 채팅으로 분석을 요청하고 진행 상황과 답을 실시간으로 받는다 | 8, 11 | run 큐, SSE([5.2](#52-주요-시나리오)) |
| F-2 | Agent가 skill과 tool로 분석 계획을 세우고 사용자가 승인한다 | 8 | `propose_plans`, HITL |
| F-3 | 승인된 계획의 코드를 executor(Jupyter)에서 실행한다. 데이터 로드, 전처리, EDA, 모델 학습과 평가는 tool로 한다 | 1~4, 6, 7, 15 | `run_plan`, `run_custom_code`, executor 클라이언트 |
| F-4 | 결과를 읽어 리포트와 노트북을 만든다 | 5 | `write_report`, 리포트 Agent |
| F-5 | 결과물, 실행 이력, Artifact를 조회한다 | 9, 16, 17 | Artifact 경로, executor 게이트웨이 |
| F-6 | 대화 맥락과 프로젝트 공유 메모리를 유지한다 | 10, 19 | 체크포인트, 요약, 프로젝트 메모리 |
| F-7 | 분석 계획을 워크플로우로 저장하고 검색해 다시 쓴다 | 8 | 워크플로우 서비스 |
| F-8 | 배치 작업을 등록하고, 성공한 배치 실행의 리포트를 받는다 | 18 | pr-batch 게이트웨이, 배치 리포트 Worker |
| F-9 | 다른 서비스와 에이전트가 API 키로 executor와 pr-batch를 쓴다 | 11 | 게이트웨이, 키 관리 |
| F-10 | 요청과 실행을 로그로 추적한다 | 14 | 요청 ID, 감사 로그, 오류 id |
| F-11 | gaia 채팅에서 쓴다 | | `gaia_bridge` |

### 3.2 비기능 요구사항과 제약

| 번호 | 요구사항·제약 | 출처 | 설계에서 맡는 곳 |
|---|---|---|---|
| N-1 | 1레포 1Deployment, 단일 컨테이너, CPU 기반 HPA | `docs/load-design.md`, `docs/design/00-design-draft.md` | [ADR-001](06-ADR-아키텍처-결정-기록.md#adr-001) |
| N-2 | 사용자 약 200명 | `docs/load-design.md` | [ADR-014](06-ADR-아키텍처-결정-기록.md#adr-014), [7절](#7-품질-속성-설계) |
| N-3 | 사용자 확인과 executor 실행은 몇 초에서 며칠까지 걸린다. 그동안 인스턴스 자원을 잡지 않는다 | `docs/design/00-design-draft.md` | [ADR-003](06-ADR-아키텍처-결정-기록.md#adr-003) |
| N-4 | 인스턴스가 죽거나 교체되어도 진행 중인 턴이 이어진다. 같은 코드를 executor에 두 번 실행하지 않는다 | `docs/design/00-design-draft.md` | [ADR-002](06-ADR-아키텍처-결정-기록.md#adr-002), [ADR-003](06-ADR-아키텍처-결정-기록.md#adr-003) |
| N-5 | 저장소는 PostgreSQL DB 하나와 Redis. DB는 executor, pr-batch와 같이 쓴다 | `docs/design/00-design-draft.md`, `docs/load-design.md` | [ADR-014](06-ADR-아키텍처-결정-기록.md#adr-014) |
| N-6 | 코드 실행 전에 사용자의 승인을 받는다 | `docs/design/00-design-draft.md` | HITL, `_auto_run`의 예외 조건 |
| N-7 | 호출자의 신원은 서버가 확인한 값만 쓴다. 다른 tenant의 키로 우리 사용자의 데이터가 열리지 않는다 | `docs/specs/service-auth.md` 12장 | [ADR-008](06-ADR-아키텍처-결정-기록.md#adr-008) |
| N-8 | 내부망은 gaia 템플릿의 구조를 따른다. Python 3.11, 폐쇄망(CDN 없음), 문서 경로는 끈다 | `docs/internal-network.md` | [ADR-011](06-ADR-아키텍처-결정-기록.md#adr-011) |
| N-9 | Redis에는 접근 제어를 걸 수 없다 | `docs/specs/service-auth.md` 5장 | [ADR-007](06-ADR-아키텍처-결정-기록.md#adr-007) |
| N-10 | 비밀값은 저장소에 두지 않는다. API 키는 해시만 저장한다 | `docs/operations.md` 1장 | [README 5절](README.md#5-비밀값) |

---

## 4. 아키텍처 뷰

### 4.1 논리 뷰

```mermaid
flowchart TD
  subgraph api["api_service"]
    RT[routers] --> SV[services: runs, hitl, access, api_clients]
    RT --> AU[auth: SSO]
    RT --> GW[게이트웨이: executor, batch]
  end
  subgraph wk["worker"]
    SCH[RunScheduler]
    EVC[ExecutorEventConsumer, MissedEventRecovery]
    BR[BatchReportWorker, BatchReportRecovery]
    MW[MemoryWorker]
    MT[Retention, 재시도 루프]
  end
  subgraph ag["agent"]
    GR[AgentGraphs: create_agent + middleware]
    TL[tools]
    RP[report_agent]
  end
  subgraph core["core"]
    CF[config] 
    MD[models, db]
    EV[events, contracts]
    EX[executor: client, storage, sources, cancels]
    ME[memory]
    WF[workflows]
    AS[assets]
  end
  GB[gaia_bridge] --> SV
  SCH --> GR --> TL --> EX
  BR --> RP
  api --> core
  wk --> core
  ag --> core
```

계층과 의존 규칙은 [01 2절](01-소스코드-설명서.md#2-계층-구조와-의존-규칙)에 있다. 핵심은 세 가지다.

- API는 run을 만들기만 하고 Agent 그래프를 부르지 않는다. 실행은 Worker가 한다.
- API와 Worker가 함께 쓰는 형식(이벤트, 멈춤 요청, 첨부)은 `core/contracts/`에 한 번만 정의한다.
- Agent는 그래프 하나다. 행동의 차이는 middleware가 만든다([ADR-004](06-ADR-아키텍처-결정-기록.md#adr-004)).

### 4.2 프로세스(동시성) 뷰

인스턴스 하나는 프로세스 하나, asyncio 이벤트 루프 하나다. 그 안에서 아래가 함께 돈다.

| 실행 단위 | 수 | 조율 수단 |
|---|---|---|
| HTTP 요청 처리 | 요청마다 | |
| SSE 연결 | 연결마다. 프로세스의 Redis 패턴 구독 하나에서 메모리 큐로 받는다 | |
| run 실행 태스크 | 최대 `RUN_CONCURRENCY`(16) | `runs`의 `FOR UPDATE SKIP LOCKED`와 lease |
| run별 heartbeat | 실행 중인 run마다 | lease 갱신 |
| executor 이벤트 소비 | 1 | Redis 소비자 그룹, `XAUTOCLAIM` |
| 배치 리포트 | `BATCH_REPORT_CONCURRENCY`(4) | `batch_report_jobs`의 `FOR UPDATE SKIP LOCKED`와 lease |
| 배치 리포트 복구 | 1 | advisory lock `7202510`을 잡은 인스턴스만 |
| 메모리 정리 | 루프 1개, 동시 `MEMORY_WORKER_CONCURRENCY`(1)건 | `memory_extraction_state`의 `FOR UPDATE SKIP LOCKED`와 lease |
| 정리, 재시도 루프 | 각 1 | 멱등한 작업 |
| 마이그레이션 | 시작 때 | advisory lock `7340001` |

인스턴스 사이에 직접 통신은 없다. 조율은 PostgreSQL의 행 잠금, lease, advisory lock으로 하고, Redis는 신호와 이벤트 전달에만 쓴다. Redis의 신호를 놓쳐도 폴링과 복구 루프가 메운다.

동시 실행의 한도는 다음과 같다.

- LLM 동시 요청은 인스턴스당 최대 `RUN_CONCURRENCY + BATCH_REPORT_CONCURRENCY`다(메모리 정리와 제목 생성은 별도).
- 한 사용자의 동시 실행은 인스턴스를 통틀어 `RUN_USER_CONCURRENCY`(4)다. 느슨한 제한이다.
- 세션에는 진행 중인 run이 하나다.

### 4.3 배포 뷰

`deploy/kubernetes/deployment.yml`은 배포 매니페스트의 예시다. 실제 배포 절차는 [04 4절](04-유지보수-가이드.md#4-릴리스와-배포), 운영 값은 [03 3절](03-운영자-가이드.md#3-스케일-인아웃과-재시작)에 있다.

```mermaid
flowchart LR
  IN[Ingress] --> SVC[Service :80]
  SVC --> P1[인스턴스 1 :8080]
  SVC --> P2[인스턴스 2 :8080]
  P1 --- PV[(공유 저장소 RWX, /mnt/data)]
  P2 --- PV
  P1 --> DB[(PostgreSQL)]
  P2 --> DB
  P1 --> RD[(Redis)]
  P2 --> RD
```

| 항목 | 값(예시 매니페스트) |
|---|---|
| 인스턴스 수 | 기본 2, HPA 최소 2·최대 4, CPU 평균 60% |
| 컨테이너 | 1개. 포트 8080 |
| 자원 | 요청 CPU 500m·메모리 1Gi, 한도 CPU 2·메모리 2Gi |
| readiness | `GET /api/admin/appReady`(템플릿), 5초 간격 |
| liveness | `GET /api/v1/healthz`, 15초 간격, 4번 실패 |
| 종료 | preStop `sleep 5`, `terminationGracePeriodSeconds` 60 |
| 볼륨 | executor와 같이 쓰는 RWX 볼륨을 `/mnt/data`에 마운트 |
| 환경 | `APP_ENV`(dev, stg, prd)가 `config.{APP_ENV}.yml`을 고른다. 설정 파일은 이미지에 들어 있다 |

진입점은 내부망에서 `python app.py`(템플릿이 uvicorn을 띄운다), 템플릿 밖에서는 `python -m src.dtest.local`이다.

### 4.4 데이터 뷰

| 저장소 | 담는 것 | 상세 |
|---|---|---|
| PostgreSQL 앱 표 19개 | 사용자, 프로젝트, 세션, 메시지, run, 이벤트, executor inbox, 워크플로우, 배치 리포트, 코드 색인, 이미지 색인, API 키, 메모리 이력, gaia 세션 | [02 DB 설계서](02-DB-설계서.md) |
| PostgreSQL LangGraph 표 | 체크포인트(`checkpoints`, `checkpoint_writes`, `checkpoint_blobs`), store(`store`): 프로젝트 메모리, 도구 1회 실행 기록, 배치별 이전 실행 요약 | [02 3절](02-DB-설계서.md#3-물리-설계) |
| Redis | 로그인 세션과 로그인 흐름(TTL), 이벤트 채널, run 깨우기 채널, executor 이벤트 Stream의 소비자 그룹, 취소 재시도 해시 | [02 6.2절](02-DB-설계서.md#62-redis) |
| 공유 저장소 | 우리가 쓰는 코드 파일과 이미지(`STORAGE_ROOT`), executor가 쓰는 Step 결과(`EXECUTOR_RESULT_ROOT`, 읽기만) | [02 6.1절](02-DB-설계서.md#61-공유-pv) |

데이터 원칙은 다음과 같다.

- 상태의 원본은 PostgreSQL이다. Redis의 데이터는 잃어도 다시 만들 수 있거나(구독, 소비자 그룹) 사용자가 다시 하면 되는 것(로그인 세션)이다.
- 코드 본문과 실행 결과의 본문은 우리 DB에 두지 않는다. 색인과 요약만 둔다([ADR-006](06-ADR-아키텍처-결정-기록.md#adr-006)).
- 전달용 데이터(이벤트, inbox, 멱등 키, 코드 파일, 이미지, 오래된 체크포인트)는 보존 기간 뒤 지운다. 대화와 run은 지우지 않는다([02 5절](02-DB-설계서.md#5-보존과-증가)).

---

## 5. 동적 설계

### 5.1 상태 기계

**run (`runs.status`)**

```mermaid
stateDiagram-v2
  [*] --> queued: POST /sessions/{id}/runs (input)
  queued --> running: Worker가 선점(lease)
  running --> waiting_input: interrupt (질문, 승인)
  running --> waiting_executor: interrupt (executor_wait)
  running --> queued: 종료(drain)로 반납, 또는 대기 전에 이벤트가 이미 도착
  running --> running: lease 만료 뒤 다른 인스턴스가 선점
  waiting_input --> queued: command.resume 또는 대기 중 input
  waiting_executor --> queued: executor 이벤트 도착 또는 복구
  running --> succeeded: 그래프 끝
  running --> failed: 예외, 또는 반복 선점이 RUN_MAX_ATTEMPTS 초과
  queued --> cancelled: 취소
  waiting_input --> cancelled: 취소
  waiting_executor --> cancelled: 취소(Execution도 취소)
  running --> cancelled: 취소(heartbeat가 보고 멈춤)
  succeeded --> [*]
  failed --> [*]
  cancelled --> [*]
```

- `waiting`에는 멈춘 이유가 들어간다(`kind`가 `input` 또는 `executor`). `resume`에는 재개 값이 들어간다.
- `attempts`는 마지막 멈춤 이후의 선점 횟수다. 멈출 때 0으로 되돌린다.
- 끝난 상태(`succeeded`, `failed`, `cancelled`)에서는 세션의 `active_run_id`가 풀린다.

**배치 리포트 작업 (`batch_report_jobs.state`)**

```mermaid
stateDiagram-v2
  [*] --> QUEUED: 성공한 BATCH Execution
  QUEUED --> COLLECTING
  COLLECTING --> GENERATING: 노트북 준비됨
  COLLECTING --> COLLECTING: 노트북이 아직 없음(lease를 다음 시도 시각으로 두고 반납)
  GENERATING --> MATERIALIZING
  MATERIALIZING --> SUCCEEDED
  COLLECTING --> FAILED
  GENERATING --> FAILED
  MATERIALIZING --> FAILED
  FAILED --> QUEUED: POST /batch-reports/{id}/retry
```

**API 키, 사용자, 워크플로우**

| 대상 | 상태 | 전이 |
|---|---|---|
| API 키(`api_clients.status`) | `active`, `revoked` | 발급하면 바로 `active`. 폐기하면 `revoked`이고 되살리지 않는다. 재발급은 같은 행의 키만 바꾼다 |
| 사용자(`users.is_active`) | 활성, 비활성 | 첫 로그인 때 `USER_INITIAL_ACTIVE`에 따라 정한다. 관리자가 바꾼다. 비활성화하면 그 사용자의 턴과 executor 커널을 멈추고 배치를 끈다 |
| 워크플로우(`workflows.lifecycle`) | `candidate`, `template` | 등록하면 후보(작성자만 본다). 승격하면 템플릿(모두가 검색한다). 누가 승격할 수 있는지는 `WORKFLOW_PROMOTION`(`author` 또는 `admin`)이 정한다 |

### 5.2 주요 시나리오

순서도와 단계별 설명은 [01 4절](01-소스코드-설명서.md#4-요청-한-건의-흐름)에 있다. 여기서는 설계상 요점만 적는다.

| 시나리오 | 요점 |
|---|---|
| 일반 대화 | API는 `runs`에 행을 넣고 202로 응답한다. Worker가 선점해 그래프를 돌리고, 이벤트는 저장 뒤 Redis로 퍼져 SSE로 간다 |
| 사용자 확인 | 도구의 `interrupt` → `waiting_input`, lease 반납 → `command.resume` → `queued` → 같은 지점부터 재개 |
| 분석 실행 | 코드 파일 쓰기 → Execution 제출 → `interrupt(executor_wait)` → Stream 이벤트 → executor에 확인 → inbox → `queued` → 재개 |
| 인스턴스 장애 | lease 만료(60초) → 다른 인스턴스가 선점 → 체크포인트에서 재개. 다시 실행된 도구는 `_once`의 기록과 멱등 키로 같은 결과를 받는다 |
| 이벤트 유실 | `MissedEventRecovery`가 오래 기다리는 run의 Execution을 executor에 직접 물어 깨운다 |
| SSE 끊김 | 브라우저가 `Last-Event-ID`로 다시 붙으면 저장된 이벤트부터 재생한다 |
| 취소 | 실행 중이 아니면 그 자리에서 끝낸다. 실행 중이면 heartbeat가 보고 멈춘다. Execution 취소는 실패하면 재시도 루프가 맡는다 |
| 배포(롤링) | 종료 신호 → 새 run 선점 중단 → 진행 중인 턴을 최대 20초 기다림 → 남은 run을 `queued`로 반납 → 다른 인스턴스가 이어 감 |
| 배치 리포트 | `execution.completed` → executor에 확인(`SUCCEEDED`, trigger `BATCH`) → 작업 등록 → 리포트 Agent → Artifact 등록 |
| gaia 턴 | gaia 메시지 → 가이아 프로젝트의 세션에서 `create_run` → 세션 이벤트를 따라가며 답을 스트리밍 → 사용자 확인은 자동 응답 규칙으로 처리 |

---

## 6. 인터페이스 설계

### 6.1 REST (`/api/v1`)

경로 목록은 [01 3.2절](01-소스코드-설명서.md#32-api_service), 프런트엔드 연동은 `docs/api-guide.md`, 게이트웨이 명세는 `docs/gateway/`에 있다. 설계 원칙만 적는다.

- 시작과 재개는 `POST /sessions/{session_id}/runs` 하나다. 본문은 `input`(새 턴) 또는 `command.resume`(재개) 중 하나다. 응답은 `{run, resumed}`이고 202다.
- `Idempotency-Key` 헤더를 받으면 같은 요청을 다시 보내도 같은 run을 돌려준다. 같은 키에 다른 본문이면 409다. 키는 `run_requests`에 하루 둔다.
- 목록은 키셋 커서로 넘긴다.
- 모델은 설정 `MODELS`의 이름으로 지정한다. 이미지는 run 요청 안에 content block으로 받고, 이미지를 받는 모델(`INPUT`에 `image`)에만 허용한다.
- 요청 본문은 `REQUEST_MAX_BYTES`(32MiB)를 넘으면 413이다.
- 게이트웨이는 허용한 경로만 넘기고 본문과 응답을 가공하지 않는다.

### 6.2 인증과 식별

상세한 판정 순서는 [01 3.3절](01-소스코드-설명서.md#33-인증과-권한)에 있다.

| 호출자 | 증명 | 사용자 | 쓸 수 있는 것 |
|---|---|---|---|
| 브라우저 | SSO 세션 쿠키(`agentic_session`). 쓰기는 `X-CSRF-Token` | 로그인한 사용자 | 모든 API. 관리자 API는 `role=admin` |
| 우리 tenant의 키 | `X-Api-Key` | 키의 주인(우리의 활성 사용자) | 관리자 API를 뺀 API와 게이트웨이 |
| 다른 tenant의 키 | `X-Api-Key` | 키의 주인(사번 또는 시스템 계정) | 게이트웨이, 그리고 `/models`와 카탈로그 |
| gaia | 없음(템플릿 경로로 들어온다) | 요청의 사번. 검증할 수 없다 | 가이아 프로젝트 안의 대화만([ADR-010](06-ADR-아키텍처-결정-기록.md#adr-010)) |

- 키로 온 호출의 사용자는 언제나 키의 주인이다. 들어오는 `X-User-Id`는 읽지 않는다([ADR-008](06-ADR-아키텍처-결정-기록.md#adr-008)).
- 프로젝트와 세션은 경로의 값이 기준이고, 멤버가 아니면 404다.
- executor와 pr-batch로 나가는 호출에는 우리 키와, 우리가 확인한 값으로 만든 신원 헤더(`X-User-Id`, `X-Project-Id`, `X-Session-Id`, `X-Tenant-Id`)를 붙인다.

### 6.3 이벤트 (SSE)

- `GET /sessions/{session_id}/events`와 `GET /batch-reports/{report_id}/stream`이 SSE다. 저장된 이벤트를 먼저 재생하고 실시간 이벤트를 이어 보낸다. 15초 동안 이벤트가 없으면 `: keep-alive`를 보낸다.
- 이벤트는 `{id?, type, run_id, data}`다. 종류와 데이터 모델은 `src/dtest/core/contracts/events.py`의 `EVENTS`가 정의한다([01 3.6절](01-소스코드-설명서.md#36-core)).
- 저장하는 이벤트에는 `id`가 있고 `Last-Event-ID`로 이어 받는다. `token`, `execution_progress`, `activity`는 저장하지 않는다.
- 같은 이벤트를 `GET /runs/{run_id}/events`와 `GET /batch-reports/{report_id}/events`로도 읽는다.

### 6.4 사용자 확인 (HITL)

- 멈춘 run은 `RunRead.waiting`과 `hitl_request` 이벤트로 질문을 내보낸다. 형식은 `src/dtest/core/contracts/hitl.py`가 정의한다.
- 답은 `command.resume`의 `{interrupt_id, value}`다. `value`의 형식은 질문의 종류가 정한다(`src/dtest/api_service/schemas/hitl.py`).
- 서버가 답을 질문에 맞춰 검사한다. 맞지 않으면 필드별 오류와 함께 422다.

### 6.5 오류 형식

`{"error": {"code", "message", "details", "context"?}}` 한 형식이다([ADR-015](06-ADR-아키텍처-결정-기록.md#adr-015), [01 3.2절](01-소스코드-설명서.md#32-api_service)). 호출자는 `code`로 분기한다.

### 6.6 executor와 pr-batch

| 방향 | 인터페이스 | 내용 |
|---|---|---|
| 우리 → executor | REST | Execution 제출, Operation 추가, 마감, 취소, 조회, 이벤트 조회, 결과, 노트북, Artifact. 쓰기에는 본문의 `idempotency_key` |
| executor → 우리 | Redis Stream `executor.events.{tenant}` | 완료와 진행 알림. 알림으로만 쓰고 executor에 다시 확인한다([ADR-007](06-ADR-아키텍처-결정-기록.md#adr-007)) |
| 우리 ↔ executor | 공유 저장소 | 우리가 코드 파일을 쓰고 executor가 Step 결과를 쓴다([ADR-006](06-ADR-아키텍처-결정-기록.md#adr-006)) |
| 우리 → pr-batch | REST | 게이트웨이 중계, 배치 끄기(`disable-by-owner`, `disable-by-tenant`) |

### 6.7 gaia

workflow `dtest.analyst`(`src/workflows/dtest/analyst.py`)가 LangGraph graph를 내보낸다. 노드는 하나이고, 답의 글을 custom stream으로 흘리며 결과물은 `urls`로 보낸다. 상세는 [01 6.5절](01-소스코드-설명서.md#65-gaia)에 있다.

---

## 7. 품질 속성 설계

| 속성 | 설계 | 근거 |
|---|---|---|
| 가용성 | 인스턴스 최소 2개. 인스턴스가 죽으면 lease 만료 뒤 다른 인스턴스가 체크포인트에서 이어 간다. 백그라운드 루프가 죽으면 liveness가 실패해 재시작된다 | [ADR-002](06-ADR-아키텍처-결정-기록.md#adr-002), [ADR-019](06-ADR-아키텍처-결정-기록.md#adr-019) |
| 정확성(중복 방지) | 세션에 run 하나, lease 소유자만 상태 변경, executor 부수 효과는 도구 호출당 한 번, 결정적 멱등 키, inbox의 `event_id` 중복 제거 | [01 7절](01-소스코드-설명서.md#7-지켜야-할-불변식) |
| 확장성 | 인스턴스 수로 확장한다. 오래 기다리는 run은 자원을 잡지 않는다. SSE 연결 수와 Redis 연결 수가 무관하다. DB 연결은 인스턴스당 최대 14 | [ADR-001](06-ADR-아키텍처-결정-기록.md#adr-001), [ADR-012](06-ADR-아키텍처-결정-기록.md#adr-012), [ADR-014](06-ADR-아키텍처-결정-기록.md#adr-014) |
| 성능 | 토큰 50ms 묶음 발행, 체크포인트 비동기 저장(`durability="async"`)과 saver 락 제거, 사용자 30초·키 60초 캐시, 다른 tenant 키 주인 확인 결과 30초 캐시, 파일 자산 5초 간격 확인, HTTP 클라이언트 재사용 | `docs/load-design.md`, [ADR-005](06-ADR-아키텍처-결정-기록.md#adr-005) |
| 보안 | SSO와 CSRF, 키는 해시만 저장하고 주인에 묶음, 다른 tenant의 키는 게이트웨이만, 관리자 API는 SSO만, 신원 헤더는 우리가 확인한 값만, gaia 대화 격리, 로그의 키 가림, 사용자에게는 오류 id만 | [ADR-008](06-ADR-아키텍처-결정-기록.md#adr-008), [ADR-009](06-ADR-아키텍처-결정-기록.md#adr-009), [ADR-010](06-ADR-아키텍처-결정-기록.md#adr-010) |
| 복원력 | Redis 신호를 놓치면 폴링이, Stream 이벤트를 놓치면 복구 루프가, executor 취소와 배치 끄기가 실패하면 재시도 루프가 메운다. Redis 장애 전환은 재시작 없이 다시 붙는다 | [ADR-007](06-ADR-아키텍처-결정-기록.md#adr-007), [ADR-017](06-ADR-아키텍처-결정-기록.md#adr-017) |
| 운영성 | 요청 ID(`X-Request-ID`)를 executor까지 전달, 감사 로그, 실패마다 오류 id, 두 DB 풀의 `application_name` 구분 | [03 운영자 가이드](03-운영자-가이드.md) |
| 변경 용이성 | 프롬프트, skill, tool은 파일이고 재배포 없이 바꾼다. 설정 키는 테스트가 설정 파일과 맞는지 확인한다. 이벤트와 멈춤 요청은 계약 한 곳에서 정의한다 | [01 8절](01-소스코드-설명서.md#8-기능-추가-가이드) |
| Agent의 폭주 방지 | 턴당 모델 호출 40회, 같은 도구의 연속 실패 3회(어떤 오류든 5회), 그래프 재귀 한도 200, 분석 담당의 무응답 2회, 대화 요약(3만 토큰 어림) | [01 3.4절](01-소스코드-설명서.md#34-agent) |

부하 측정값은 `docs/load-design.md`에 있다(로컬, mock LLM 기준). 운영 환경의 값은 아니다.

---

## 8. 가정과 한계

**가정**

| 가정 | 깨지면 |
|---|---|
| 모든 인스턴스와 executor가 같은 공유 저장소를 같은 구조로 마운트한다 | 코드 제출이나 결과 읽기가 실패한다 |
| 우리와 executor가 같은 Redis 서버, 같은 DB 번호를 본다 | 오류 없이 이벤트가 하나도 오지 않는다. 복구 루프가 늦게 메운다 |
| Redis는 6.2 이상이다 | `XAUTOCLAIM`이 실패한다 |
| executor와 pr-batch가 우리 키에 모든 tenant를 허용한다 | 다른 tenant의 게이트웨이 호출이 거절된다 |
| 서빙 모델이 tool calling을 지원한다 | Agent가 도구를 쓰지 못한다 |
| 인스턴스의 시계가 크게 어긋나지 않는다 | lease 만료 판정이 어긋난다 |
| 세 서비스의 사용자 id가 같은 사번이다 | 사용자별 범위와 비활성화 전달이 어긋난다 |

**한계**

운영에 영향을 주는 한계는 [README 6.3절](README.md#63-알려진-한계)에 모았다. 설계 수준에서 알아 둘 것은 다음과 같다.

- gaia 호출자의 신원을 검증할 수 없다. 격리로 피해 범위를 줄였을 뿐이다.
- 저장하지 않는 이벤트(토큰, 진행, 활동)는 다시 붙었을 때 재생되지 않는다.
- 사용자별 동시 실행 제한과 로그인 호출 제한은 느슨하다(인스턴스 사이에 정확히 세지 않는다).
- 프로세스 단위 캐시 때문에 사용자 비활성화는 최대 30초, 키 폐기는 최대 `API_CLIENT_CACHE_SECONDS`(60초) 뒤에 모든 인스턴스에 반영된다.
- 대화와 run의 보존 정책이 없다.
- 지표 수집과 경보가 없다.
- API 키에 만료일이 없다.

---

## 9. 추적표 (요구 → 결정 → 코드)

| 요구 | ADR | 핵심 코드 |
|---|---|---|
| N-1 단일 컨테이너 | [ADR-001](06-ADR-아키텍처-결정-기록.md#adr-001) | `src/dtest/entry.py`, `src/dtest/worker/runtime.py` |
| N-3 기다림에 자원을 쓰지 않음 | [ADR-003](06-ADR-아키텍처-결정-기록.md#adr-003) | `src/dtest/worker/scheduler.py`의 `_wait`, `src/dtest/agent/graph.py`의 `run_turn` |
| N-4 이어 가기, 중복 방지 | [ADR-002](06-ADR-아키텍처-결정-기록.md#adr-002), [ADR-003](06-ADR-아키텍처-결정-기록.md#adr-003), [ADR-006](06-ADR-아키텍처-결정-기록.md#adr-006) | `src/dtest/worker/scheduler.py`의 `_claim`·`_heartbeat`, `src/dtest/agent/tools/analysis.py`의 `_once`·`_claim_folder`, `src/dtest/core/executor/sources.py` |
| N-2, N-5 부하와 DB 연결 | [ADR-005](06-ADR-아키텍처-결정-기록.md#adr-005), [ADR-012](06-ADR-아키텍처-결정-기록.md#adr-012), [ADR-014](06-ADR-아키텍처-결정-기록.md#adr-014) | `src/dtest/core/checkpoints.py`, `src/dtest/core/events.py`, `src/dtest/core/bootstrap.py` |
| N-6 실행 전 승인 | [ADR-003](06-ADR-아키텍처-결정-기록.md#adr-003), [ADR-018](06-ADR-아키텍처-결정-기록.md#adr-018) | `src/dtest/agent/tools/analysis.py`의 `propose_plans`·`run_custom_code`·`_auto_run`, `src/dtest/api_service/services/hitl.py` |
| N-7 신원 | [ADR-008](06-ADR-아키텍처-결정-기록.md#adr-008), [ADR-009](06-ADR-아키텍처-결정-기록.md#adr-009), [ADR-020](06-ADR-아키텍처-결정-기록.md#adr-020) | `src/dtest/api_service/deps.py`, `src/dtest/api_service/services/api_clients.py`, `src/dtest/core/service_headers.py` |
| N-8 내부망 | [ADR-011](06-ADR-아키텍처-결정-기록.md#adr-011), [ADR-019](06-ADR-아키텍처-결정-기록.md#adr-019) | `app.py`, `src/dtest/entry.py`, `src/dtest/api_service/paths.py` |
| N-9 Redis 무접근제어 | [ADR-007](06-ADR-아키텍처-결정-기록.md#adr-007), [ADR-017](06-ADR-아키텍처-결정-기록.md#adr-017) | `src/dtest/worker/executor_events.py`, `src/dtest/core/redis_client.py` |
| F-1 채팅과 SSE | [ADR-002](06-ADR-아키텍처-결정-기록.md#adr-002), [ADR-012](06-ADR-아키텍처-결정-기록.md#adr-012) | `src/dtest/api_service/services/runs.py`, `src/dtest/api_service/sse.py`, `src/dtest/api_service/routers/sessions.py` |
| F-2, F-7 계획과 워크플로우 | [ADR-004](06-ADR-아키텍처-결정-기록.md#adr-004), [ADR-018](06-ADR-아키텍처-결정-기록.md#adr-018) | `src/dtest/agent/middleware/persona.py`, `src/dtest/agent/plan_format.py`, `src/dtest/core/workflows/` |
| F-3 실행 | [ADR-006](06-ADR-아키텍처-결정-기록.md#adr-006), [ADR-007](06-ADR-아키텍처-결정-기록.md#adr-007) | `src/dtest/agent/codegen.py`, `src/dtest/core/executor/client.py`, `src/dtest/worker/executor_events.py` |
| F-4 리포트 | [ADR-004](06-ADR-아키텍처-결정-기록.md#adr-004) | `src/dtest/agent/reporter.py`, `src/dtest/agent/report_agent.py` |
| F-5 조회 | [ADR-009](06-ADR-아키텍처-결정-기록.md#adr-009) | `src/dtest/api_service/routers/executor.py`, `src/dtest/api_service/routers/artifacts.py`, `src/dtest/api_service/services/access.py` |
| F-6 맥락과 메모리 | [ADR-013](06-ADR-아키텍처-결정-기록.md#adr-013) | `src/dtest/core/memory/service.py`, `src/dtest/worker/memory.py`, `src/dtest/agent/middleware/summarization.py` |
| F-8 배치 | [ADR-007](06-ADR-아키텍처-결정-기록.md#adr-007), [ADR-009](06-ADR-아키텍처-결정-기록.md#adr-009) | `src/dtest/api_service/routers/batch.py`, `src/dtest/worker/batch_reports.py`, `src/dtest/agent/batch.py` |
| F-9 게이트웨이 | [ADR-008](06-ADR-아키텍처-결정-기록.md#adr-008), [ADR-009](06-ADR-아키텍처-결정-기록.md#adr-009) | `src/dtest/api_service/routers/executor.py`, `src/dtest/api_service/routers/batch.py`, `src/dtest/api_service/routers/api_clients.py` |
| F-10 추적 | [ADR-015](06-ADR-아키텍처-결정-기록.md#adr-015) | `src/dtest/core/request_context.py`, `src/dtest/api_service/app.py`의 `audit_line`, `src/dtest/core/failures.py` |
| F-11 gaia | [ADR-010](06-ADR-아키텍처-결정-기록.md#adr-010), [ADR-011](06-ADR-아키텍처-결정-기록.md#adr-011) | `src/dtest/gaia_bridge/`, `src/dtest/core/gaia_scope.py` |

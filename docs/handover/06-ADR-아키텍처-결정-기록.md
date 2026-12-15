# pr-agentic-service 아키텍처 결정 기록 (ADR)

기준: 저장소 `pr-agentic-service` `main` `a6448aa` (2026-12-14, `internal/gaia` `003fb4b`와 같은 내용), 스키마 리비전 `0009`

설계 전체 그림은 [05 SDD](05-SDD-소프트웨어-설계서.md), 코드 위치는 [01 소스코드 설명서](01-소스코드-설명서.md)에 있다. 경로는 `internal/gaia` 기준이다.

## 읽는 법

- 결정 하나가 항목 하나다. 각 항목은 **상태, 맥락, 결정, 검토한 대안, 결과(얻은 것과 치른 것), 근거**로 적는다.
- 이 저장소에는 ADR 파일이 따로 없었다. 설계 문서(`docs/design/`), 스펙(`docs/specs/`), 부하 설계(`docs/load-design.md`), 운영 메모(`docs/operations.md`), 내부망 문서(`docs/internal-network.md`)와 코드 주석에 흩어져 있던 결정을 이번에 모았다.
- 날짜는 근거 문서에 적힌 날짜다. 근거 문서에 날짜가 없으면 적지 않았다.
- "검토한 대안"에는 근거 문서에 기록이 남은 것만 적었다. 기록이 없으면 없다고 적었다.
- 상태: `채택`(현재 코드가 따른다), `대체됨`(뒤 결정이 바꿨다), `유보`(정하지 않았다).
- 새 결정은 다음 번호로 추가한다. 바뀐 결정은 지우지 않고 상태를 `대체됨`으로 바꾼 뒤 새 항목을 가리킨다.

## 목록

| 번호 | 결정 | 상태 |
|---|---|---|
| [ADR-001](#adr-001) | API와 Worker를 한 프로세스, 한 컨테이너에 둔다 | 채택 |
| [ADR-002](#adr-002) | run 큐는 PostgreSQL 표와 lease로 하고, 깨우기는 Redis 신호로 한다 | 채택 |
| [ADR-003](#adr-003) | 기다림은 LangGraph `interrupt`와 체크포인트로 하고, 세션에는 run을 하나만 둔다 | 채택 |
| [ADR-004](#adr-004) | Agent는 그래프 하나로 두고, 담당자는 middleware가 바꾸는 상태값으로 한다 | 채택 |
| [ADR-005](#adr-005) | 체크포인트 saver의 락을 풀고 라이브러리 버전을 고정한다 | 채택 |
| [ADR-006](#adr-006) | executor에는 코드를 파일 경로로 보내고 결과는 공유 저장소에서 읽는다 | 채택 |
| [ADR-007](#adr-007) | executor 이벤트는 알림으로만 쓰고 executor에 다시 물어 확정한다 | 채택 |
| [ADR-008](#adr-008) | API 키는 한 사람의 것이고, 호출자의 `X-User-Id`를 읽지 않는다 | 채택 |
| [ADR-009](#adr-009) | 서비스 간 인증은 키 방식만 쓰고, 외부 입구와 tenant 승인을 이 서비스로 모은다 | 채택(신원 규칙은 ADR-008이 바꿈) |
| [ADR-010](#adr-010) | gaia로 들어온 대화는 전용 프로젝트에 격리한다 | 채택 |
| [ADR-011](#adr-011) | 내부망에서는 gaia 템플릿의 앱에 붙고, 코드는 두 브랜치로 유지한다 | 채택 |
| [ADR-012](#adr-012) | 이벤트는 PostgreSQL에 저장하고 Redis 발행/구독으로 퍼뜨리며, 프로세스당 구독은 하나다 | 채택 |
| [ADR-013](#adr-013) | 프로젝트 메모리는 주제별 짧은 Markdown과 백그라운드 정리로 한다 | 채택 |
| [ADR-014](#adr-014) | DB 연결 예산에 맞춰 풀 크기와 동시 실행 수를 정한다 | 채택 |
| [ADR-015](#adr-015) | 오류 응답은 executor와 같은 한 형식으로 한다 | 채택 |
| [ADR-016](#adr-016) | 스키마는 기동 때 한 인스턴스가 올리고, 이전 버전 코드와 함께 돌 수 있게 쓴다 | 채택 |
| [ADR-017](#adr-017) | Redis는 6.2 이상, 운영은 Sentinel로 붙는다 | 채택 |
| [ADR-018](#adr-018) | 모델은 평평한 호출 목록을 쓰고 서버가 Workflow 1.0 문서로 바꾼다 | 채택 |
| [ADR-019](#adr-019) | liveness는 우리 백그라운드 루프의 생존을 보고, readiness는 템플릿의 경로를 쓴다 | 채택 |
| [ADR-020](#adr-020) | 사용자 id는 소문자 사번으로 하고 세 서비스가 같이 쓴다 | 채택 |

---

<a id="adr-001"></a>
## ADR-001. API와 Worker를 한 프로세스, 한 컨테이너에 둔다

- 상태: 채택 (2026-10-13 1차 구현 기준)

**맥락.** 배포 조건이 "1레포 1Deployment, 단일 컨테이너, CPU 기반 HPA"다. 사용자는 약 200명이다.

**결정.**
- 인스턴스 하나가 uvicorn 프로세스 하나로 API와 Worker(run 실행, executor 이벤트 소비, 배치 리포트, 메모리 정리, 정리 작업)를 함께 띄운다.
- `RUN_MODE`(`all`, `api`, `worker`)로 나눠 띄울 수 있게 해 둔다. 현재 배포는 `all`이다.
- 이를 위해 `api_service`가 Agent 그래프를 직접 부르지 않게 한다([01 2절](01-소스코드-설명서.md#2-계층-구조와-의존-규칙)).

**검토한 대안.** 인스턴스 안에서 uvicorn 프로세스를 늘리는 것. 프로세스를 늘리면 백그라운드 루프와 DB 풀이 곱절이 되므로 택하지 않았다(`docs/load-design.md`).

**결과.** 확장은 인스턴스 수로만 한다. CPU가 LLM 대기를 반영하지 않으므로 최소 인스턴스 2개를 유지하고 큐 적체는 `RUN_CONCURRENCY`로 흡수한다. 인스턴스가 내려가면 API와 Worker가 함께 내려가므로 종료 순서를 정해 두었다([03 3절](03-운영자-가이드.md#3-스케일-인아웃과-재시작)).

**근거.** `docs/design/00-design-draft.md` 1장·2장, `docs/load-design.md` "설계 원칙", `src/dtest/entry.py`의 `run_mode`.

<a id="adr-002"></a>
## ADR-002. run 큐는 PostgreSQL 표와 lease로 하고, 깨우기는 Redis 신호로 한다

- 상태: 채택 (2026-10-13 1차 구현 기준)

**맥락.** 사용자 턴은 어느 인스턴스에서든 실행되고, 인스턴스가 죽으면 다른 인스턴스가 이어 가야 한다. 저장소는 PostgreSQL DB 하나와 Redis로 확정되어 있었다.

**결정.**
- 사용자 턴 하나가 `runs` 행 하나다. API는 행을 넣고 바로 응답한다.
- Worker는 `FOR UPDATE SKIP LOCKED`로 행을 선점하고 lease(`RUN_LEASE_SECONDS`, 60초)를 잡는다. lease의 1/3마다 갱신하고, 2/3 동안 갱신하지 못하면 턴을 스스로 멈춘다.
- lease가 만료된 `running` 행은 다른 인스턴스가 선점해 체크포인트에서 이어 간다. 상태를 바꾸는 모든 쓰기는 lease 소유자인지를 조건에 건다.
- 새 run은 Redis 채널로 깨우기 신호를 보내고, 신호를 놓쳐도 `RUN_POLL_SECONDS`(5초)마다 확인한다.

**검토한 대안.** 근거 문서에 기록된 대안은 없다.

**결과.** 큐를 위한 구성 요소가 따로 없고 run의 상태와 큐가 한 트랜잭션에 있다. 대신 선점 쿼리가 DB에 부하를 주므로 폴링은 보조로만 쓰고, 멈춤 없이 반복 선점되는 run은 `RUN_MAX_ATTEMPTS`(5)에서 실패로 끝낸다.

**근거.** `docs/design/00-design-draft.md` 2장, `docs/load-design.md` "run 배분", `src/dtest/worker/scheduler.py`.

<a id="adr-003"></a>
## ADR-003. 기다림은 LangGraph `interrupt`와 체크포인트로 하고, 세션에는 run을 하나만 둔다

- 상태: 채택 (2026-10-13 1차 구현 기준, run API는 `docs/design/02-runs-api.md`로 갱신)

**맥락.** 사용자 확인은 몇 분에서 며칠, executor의 실행은 몇 초에서 며칠이 걸린다. 그동안 인스턴스의 실행 슬롯을 잡고 있으면 동시 실행 수가 곧 바닥난다.

**결정.**
- 승인, 질문, executor 대기는 도구 안에서 `interrupt`로 그래프를 멈춘다. 상태는 체크포인트(`thread_id` = 세션 id)에 남고, run은 `waiting_input` 또는 `waiting_executor`가 되어 lease를 놓는다.
- 답이나 결과가 오면 run을 다시 `queued`로 두고 `Command(resume=...)`로 같은 지점부터 이어 간다.
- 세션에는 진행 중인 run이 하나만 있다. 끝날 때까지 새 메시지는 409로 거절한다.
- 시작과 재개는 `POST /sessions/{id}/runs` 하나로 받는다(`input` 또는 `command.resume`). 질문이 떠 있는 동안 온 일반 메시지는 그 질문에 대한 글 답으로 처리하고 대화 기록에 남긴다.
- 재개할 때 LangGraph가 도구를 처음부터 다시 실행하므로, executor에 대한 부수 효과는 도구 호출당 한 번만 일어나게 한다(`_once`, 결정적 멱등 키, 한 번만 쓰는 코드 파일).

**검토한 대안.** 대기 중에 온 `input`을 409로 거절하는 안(A안). 사용자가 확인 카드에 답하거나 취소해야 다음 메시지를 보낼 수 있어서, 글 답으로 처리하는 안(B안)을 택했다(`docs/design/02-runs-api.md` 1.3절, 5장).

**결과.** 오래 기다리는 run이 인스턴스 자원을 잡지 않고, 인스턴스 수명과 무관하게 이어진다. 대신 도구는 다시 실행되어도 안전하게 써야 하고([01 7절](01-소스코드-설명서.md#7-지켜야-할-불변식) 5·6번), 체크포인트 상태에 필드를 더할 때 이전 체크포인트를 고려해야 한다.

**근거.** `docs/design/00-design-draft.md` 1장·2장, `docs/design/02-runs-api.md`, `docs/design/05-agent-architecture.md` 5장, `src/dtest/agent/tools/analysis.py`의 `_once`.

<a id="adr-004"></a>
## ADR-004. Agent는 그래프 하나로 두고, 담당자는 middleware가 바꾸는 상태값으로 한다

- 상태: 채택 (`docs/design/05-agent-architecture.md`, 기준 2026-10-14)

**맥락.** 초기 설계(`docs/design/00-design-draft.md` 3장)는 대화를 이끄는 main Agent가 전문 서브에이전트(analyst, reporter)에게 위임하는 구조였다.

**결정.**
- LangChain `create_agent` 그래프 하나를 쓴다. 대화 담당(`main`)과 분석 담당(`analyst`)은 체크포인트의 상태값 `active_agent`다.
- `PersonaMiddleware`가 모델을 부를 때마다 그 담당자의 프롬프트와 도구만 보이게 바꾼다. 전환은 도구(`start_analysis`, `finish_analysis`)가 상태를 바꾸는 것이다.
- 두 담당자는 같은 메시지 기록을 보되, 분석 담당이 읽은 카탈로그 자료는 대화 담당에게 가린다.
- 요약, 호출 횟수 제한, 도구 실패 제한, 끝난 분석 정리도 middleware로 붙인다.
- 리포트 작성은 별도의 작은 Agent(`agent/report_agent.py`)가 도구 안에서 맡는다.

**검토한 대안.** 초기 설계의 서브에이전트 위임 구조. 현재 구현 문서는 "서브그래프나 별도 에이전트를 두지 않고" middleware로 행동을 조립한다고 적고 있다. 바꾼 이유는 문서에 남아 있지 않다.

**결과.** 체크포인트와 메시지 기록이 세션에 하나다. 대신 한 그래프에 16개 도구가 모두 등록되고, 담당자별로 보이는 도구를 가리는 일이 middleware 한 곳(`PERSONA_TOOLS`)에 달려 있다. 분석 담당이 도구 없이 글만 내고 멈추는 경우를 middleware가 따로 처리한다(`ANALYST_NUDGES`).

**근거.** `docs/design/05-agent-architecture.md` 2장·3장, `src/dtest/agent/graph.py`, `src/dtest/agent/middleware/persona.py`.

<a id="adr-005"></a>
## ADR-005. 체크포인트 saver의 락을 풀고 라이브러리 버전을 고정한다

- 상태: 채택 (2026-10-31)

**맥락.** LangGraph `AsyncPostgresSaver`는 연결 풀을 받아도 saver 하나에 락을 걸고 모든 읽기·쓰기를 그 안에서 한다. 프로세스가 saver 하나를 같이 쓰므로 `CHECKPOINT_POOL_SIZE`가 얼마든 체크포인트 I/O는 한 번에 하나였다.

**결정.**
- `src/dtest/core/checkpoints.py`의 `PooledPostgresSaver`가 풀일 때 이 락을 끈다. 같은 라이브러리의 store가 풀에서 하는 것과 같다.
- 같은 대화(thread)에 동시에 쓰는 일은 "세션에 run 하나" 규칙([ADR-003](#adr-003))이 막는다.
- 라이브러리 버전을 `langgraph-checkpoint-postgres==3.1.3`으로 고정한다. 락의 위치가 바뀌면 `tests/test_checkpoint_saver.py`가 실패한다.

**검토한 대안.** 근거 문서에 기록된 대안은 없다. 문서는 기존 saver와의 측정값만 남기고 있다.

**결과.** 로컬 측정(PostgreSQL 16, 풀 16, 동시 턴 32개 × 10단계)에서 전체 시간이 1.95~2.30초에서 0.70~0.73초로 줄었고 동시에 일하는 DB 연결이 1개에서 16개가 되었다. 대신 라이브러리 내부 구조에 기대므로 버전을 올릴 때마다 테스트로 확인해야 한다.

**근거.** `docs/load-design.md` "checkpoint 저장이 한 줄로 서던 문제 (2026-10-31)", `src/dtest/core/checkpoints.py`, `pyproject.toml`.

<a id="adr-006"></a>
## ADR-006. executor에는 코드를 파일 경로로 보내고 결과는 공유 저장소에서 읽는다

- 상태: 채택 (`docs/design/01-code-sources.md`, 리비전 `0001`에 포함된 `code_sources`)

**맥락.** executor는 Step의 코드를 PATH(공유 저장소의 파일 경로) 또는 INLINE(요청 본문, 최대 256KiB)으로 받는다. 어느 쪽이든 제출 시점에 불변 사본을 뜬다.

**결정.**
- 코드는 서비스 전용 루트(`STORAGE_ROOT`) 아래 `sources/`에 파일로 쓰고 경로를 보낸다. executor Operation 하나가 폴더 하나(`<NN>-<도구>`)다. 사용자 경로는 사번이다.
- 경로는 결정적이고 파일은 한 번만 쓴다. 재개나 인스턴스 교체로 도구가 다시 실행되면 같은 코드를 다시 보낸다.
- 우리 DB에는 색인(`code_sources`)만 둔다. 코드 본문은 executor의 사본과 노트북에 의존한다. 보낸 파일은 7일 뒤 지운다(`CODE_SOURCE_RETENTION_DAYS`).
- 결과는 executor가 준 상대 경로를 `EXECUTOR_RESULT_ROOT`에 붙여 공유 저장소에서 읽는다.

**검토한 대안.** INLINE으로 보내는 안. 공유 저장소 쓰기와 정리 작업이 없어지는 장점이 있었다. 그러나 256KiB를 넘는 코드는 PATH로 보내야 해서 경로가 둘이 되고, 재전송 멱등성 때문에 보낸 본문을 우리 쪽에 보관해야 하며, 실패한 요청 본문이 executor 로그에 남을 수 있어 PATH를 유지했다.

**결과.** 인스턴스가 공유 저장소를 쓰기 가능하게 마운트해야 하고(배포 조건), 보존 정리 루프가 필요하다. 공유 저장소 없이 시험할 때는 `EXECUTOR_IO_MODE=api`(`core/executor/testmode/`)를 쓴다. 이 모드는 시험 환경 전용이다.

**근거.** `docs/design/01-code-sources.md` 4장·5장, `src/dtest/core/executor/sources.py`, `src/dtest/core/executor/storage.py`.

<a id="adr-007"></a>
## ADR-007. executor 이벤트는 알림으로만 쓰고 executor에 다시 물어 확정한다

- 상태: 채택 (2026-10-29, 확인 방식은 2026-11-01 갱신)

**맥락.** executor는 완료를 tenant별 Redis Stream으로 알린다. 운영 Redis에서는 ACL을 쓸 수 없어 누구나 Stream에 쓸 수 있다.

**결정.**
- 우리 tenant의 Stream `executor.events.{tenant}`만 소비자 그룹으로 읽는다.
- Stream의 내용을 재개 값으로 쓰지 않는다. 이벤트 id로 executor API에 다시 조회해 확인한 내용만 쓴다.
- 확인한 이벤트는 `executor_inbox`에 한 번만 저장(같은 `event_id`는 무시)한 뒤 XACK한다. run이 대기를 시작하기 전에 도착한 이벤트도 inbox에서 찾는다.
- 배치 실행은 우리 `runs`에 없으므로 executor의 Execution 조회로 확인해, trigger가 `BATCH`이고 `SUCCEEDED`일 때만 리포트 작업을 만든다.
- Stream으로 못 받은 이벤트는 `MissedEventRecovery`가 executor에 직접 물어 메운다.
- 확인 조회는 그 이벤트 한 건만 읽는다(2026-11-01). 그 전에는 실행의 타임라인 전체를 매번 읽어, 실행이 길수록 누적이 이벤트 수의 제곱으로 커졌다.

**검토한 대안.** Redis ACL로 Stream 쓰기를 막는 안(운영 Redis에서 불가). 리포트 근거를 executor의 result 조회 대신 우리가 저장한 이벤트로 만드는 안(이벤트에 없는 정보를 우리 상태에서 다시 맞춰야 하고 배치 실행에는 그 정보가 없어 result 조회를 유지).

**결과.** 위조된 이벤트는 run을 깨우지 못한다. 대신 깨우는 이벤트마다 executor 조회가 한 번 더 든다(분석 한 건에 보통 3번).

**근거.** `docs/specs/service-auth.md` 5장·6장, `docs/load-design.md` "executor 조회 부하 (2026-11-01)", `src/dtest/worker/executor_events.py`.

<a id="adr-008"></a>
## ADR-008. API 키는 한 사람의 것이고, 호출자의 `X-User-Id`를 읽지 않는다

- 상태: 채택 (2026-12-03, 보안 조치). [ADR-009](#adr-009)의 신원 규칙을 바꾼다.

**맥락.** 보안 점검에서 "`X-User-Id`를 검증 없이 호출자 신원으로 쓴다"는 지적을 받았다. 키는 어느 서비스(tenant)인지만 증명했고 사용자는 호출자가 보낸 `X-User-Id`가 전부였다. 우리 자체 API는 키의 tenant를 보지 않았으므로, 사번이 세 서비스 공통인 상태에서 다른 tenant의 키에 우리 직원의 사번을 넣으면 그 사람의 프로젝트, 세션, 메모리가 열렸다.

**결정.**
- 키마다 주인을 둔다(`api_clients.owner_user_id`, 리비전 `0009`). 발급할 때 관리자가 정한다.
- 키로 온 호출의 사용자는 언제나 그 키의 주인이다. 들어오는 `X-User-Id` 헤더는 읽지 않는다.
- 주인이 없는 이전 키는 401 `INVALID_API_KEY`다. 재발급도 되지 않으므로 주인을 정해 새로 발급한다.
- 우리 자체 API는 우리 tenant의 키만 받는다. 다른 tenant의 키는 executor·배치 게이트웨이에서만 쓴다. 누구의 것도 아닌 조회(`/models`, 카탈로그)만 예외다.
- 일반 키의 조회는 주인의 것만, 마스터 키의 조회는 그 키의 tenant 전체다. 쓰기는 주인의 이름으로만 한다. 마스터 키의 Execution 취소만 같은 tenant의 다른 사용자 것에도 된다.
- 서비스 오픈 전이라 하위 호환은 두지 않았다.

**검토한 대안.** 근거 문서에 기록된 대안은 없다.

**결과.** 호출자가 다른 사람인 척할 수 없다. 대신 사용자 여러 명을 한 키로 대신하던 호출자는 사용자마다 키를 발급받아야 한다. executor와 pr-batch는 바뀌는 것이 없다(우리가 넘기는 `X-User-Id`의 값이 "호출자가 보낸 값"에서 "키의 주인"으로 바뀌었을 뿐이다). 남는 위험: 우리 tenant의 마스터 키는 우리 사용자 전원의 Execution을 조회하고 취소할 수 있다. 키 만료일은 아직 없다.

**근거.** `docs/specs/service-auth.md` 12장, `docs/operations.md` 1장, `src/dtest/api_service/deps.py`의 `key_identity`·`gateway_scope`, `src/dtest/migrations/versions/0009_api_clients_owner.py`.

<a id="adr-009"></a>
## ADR-009. 서비스 간 인증은 키 방식만 쓰고, 외부 입구와 tenant 승인을 이 서비스로 모은다

- 상태: 채택 (2026-10-29, 2026-11-01·2026-11-08 갱신). 키 호출자의 신원 규칙은 [ADR-008](#adr-008)이 바꿨다.

**맥락.** pr-agentic-service, executor, pr-batch 세 서비스의 인증을 함께 정했다(스펙 최종본 2026-10-29).

**결정.**
- 호출자 인증은 API 키(`X-Api-Key`)와 신원 헤더로 한다. 브라우저는 SSO 쿠키만 쓴다.
- 외부 진입점은 이 서비스로 고정한다. 다른 서비스와 에이전트는 executor와 pr-batch를 직접 부르지 않고 우리 게이트웨이를 거친다.
- 헤더 모드(`AUTH_MODE`, `SERVICE_KEYS_ENABLED`)는 코드에서 지웠다. 키 방식만 있다(2026-11-01).
- 어느 tenant가 executor와 pr-batch를 쓸 수 있는지는 우리의 키 발급으로만 정한다. 두 서비스는 우리 키에 모든 tenant를 허용한다(`allowed_tenants: ["*"]`). 발급한 키는 바로 활성이다(2026-11-01).
- 다른 tenant의 마지막 활성 키가 폐기되면 pr-batch에 그 tenant의 배치를 끄라고 요청한다(2026-11-01).
- 키의 종류를 일반 키와 마스터 키로 나눈다(2026-11-08, 리비전 `0008`). 게이트웨이의 조회 범위만 다르다. 잃어버린 키는 재발급한다.
- 관리자 API는 키로 부를 수 없다.
- 하위 호환은 두지 않고 세 서비스를 같은 시점에 배포했다.

**검토한 대안.** 근거 문서에 기록된 대안은 없다. 스펙은 Redis를 서비스별로 나누지 않고 하나를 같이 쓰는 것을 "알고 가는 위험"으로 적고 있다(executor와 같은 Redis를 쓰는 쪽은 우리 로그인 세션 키를 직접 쓸 수 있다).

**결과.** 새 tenant를 위해 executor와 pr-batch의 설정을 바꾸거나 다시 배포할 일이 없다. 대신 게이트웨이가 tenant의 유일한 경계이고, `EXECUTOR_API_KEY`와 `BATCH_API_KEY`는 모든 tenant의 권한을 가진 비밀이다. stg와 prd에서는 배포 Secret으로만 넣는다.

**근거.** `docs/specs/service-auth.md` 1장·3장·6장·7장·11장, `docs/operations.md` 1장, `docs/design/04-executor-bff.md`, `src/dtest/api_service/routers/executor.py`, `src/dtest/api_service/routers/batch.py`.

<a id="adr-010"></a>
## ADR-010. gaia로 들어온 대화는 전용 프로젝트에 격리한다

- 상태: 채택 (2026-12-03, 보안 조치)

**맥락.** gaia 채팅은 workflow `dtest.analyst`로 이 서비스를 부르면서 사번과 gaia 세션 id를 넘긴다. 우리는 그 값을 검증할 수 없다. gaia 템플릿은 `POST /`(A2A JSON-RPC)에 접근 키 검사를 하지 않으므로(2026-12-03 확인) 본문의 사번은 아무나 넣을 수 있는 값이다.

**결정.**
- 이 서비스에 SSO로 로그인한 적이 있는 사용자만 응답한다. 요청의 사번으로 사용자를 만들지 않는다.
- 세션은 사용자별 "가이아" 프로젝트에 둔다. 프로젝트 id는 사용자 id에서 계산한 고정값(`uuid5`)이라 컬럼이나 마이그레이션이 없다(`core/gaia_scope.py`).
- 가이아 프로젝트의 run은 프로젝트 메모리와 프로젝트 지침을 읽지 않고 메모리 도구도 없다. 우리 화면에서 그 프로젝트로 대화해도 같다.
- 세션은 같은 gaia 세션 id를 보낸 호출만 이어 간다. 세션 id가 없거나 사번과 같은 값이면 호출마다 새 세션을 만들고 연결을 남기지 않는다.
- gaia의 HITL은 쓰지 않고 자동 응답 규칙으로 대신한다(`gaia_bridge/auto_replies.py`).

**검토한 대안.** 근거 문서에 기록된 대안은 없다. 그 전에는 gaia 세션을 사용자의 기본 프로젝트에 만들었다.

**결과.** 사번만 아는 호출은 그 사용자의 다른 프로젝트, 메모리, 지침에 닿지 못한다. 남는 것: 남의 사번과 그 사람의 gaia 세션 id를 둘 다 아는 호출은 그 대화를 잇고, 남의 사번으로 부른 실행은 그 사번의 이름으로 기록된다. 둘 다 gaia가 사용자 증명(SSO 토큰이나 서명한 값)을 넘겨 줘야 풀린다.

**근거.** `docs/internal-network.md` "gaia 채팅에서 쓰기", "gaia 접근 키 검사와 우리 경로", `src/dtest/core/gaia_scope.py`, `src/dtest/gaia_bridge/identity.py`, `src/dtest/worker/scheduler.py`의 `_context`.

<a id="adr-011"></a>
## ADR-011. 내부망에서는 gaia 템플릿의 앱에 붙고, 코드는 두 브랜치로 유지한다

- 상태: 채택 (두 브랜치 동기화 규칙 2026-10-31)

**맥락.** 내부망은 사내 코드 템플릿(gaia)의 구조를 따라야 한다. 템플릿이 FastAPI 앱을 만들고 `main()`에서 앱의 lifespan을 자기 것으로 바꾼다. 내부망 이미지는 Python 3.11이다.

**결정.**
- `internal/gaia` 브랜치는 서비스 코드를 모두 `src/dtest/` 아래에 두고 import를 `src.dtest.`로 시작한다. `main` 브랜치는 기존 구조(`src/` 바로 아래)를 유지한다.
- 코드가 템플릿과 만나는 곳은 `app.py`의 `attach` 호출, `src/workflows/dtest/analyst.py`, 그리고 마지막 노드를 감싸는 템플릿 함수(`src.common.return_node.gaia_return_adapter`, 템플릿 밖에서는 감싸지 않는다)다. 템플릿의 파일은 고치지 않는다.
- 시작과 종료는 ASGI 미들웨어 `DtestLifespan`이 lifespan 메시지를 먼저 받아 처리한다.
- 우리 미들웨어, 오류 형식, OpenAPI 보정은 우리 경로에만 건다(`OwnPaths`). 템플릿의 접근 키 검사는 우리 경로만 건너뛴다.
- 모든 변경은 `main`과 `internal/gaia` 두 브랜치에 반영한다. `main`의 변경은 `git merge main`으로 가져온다. 마이그레이션 리비전 번호는 두 브랜치가 같다.
- FastAPI는 0.137 미만으로 묶는다. 0.137부터 include한 라우터가 `.path` 없는 객체가 되어 템플릿의 계측기가 요청마다 오류를 낸다.

**검토한 대안.** 근거 문서에 기록된 대안은 없다.

**결과.** 같은 코드가 템플릿 안팎에서 돈다(템플릿 밖에서는 `src/dtest/local.py`). 대신 두 브랜치를 계속 맞춰야 하고, `main`에 새 파일을 만들면 병합 뒤 `src/dtest/` 아래로 옮기고 import를 고쳐야 한다. `main`에서 Python 3.12 전용 문법을 쓰면 병합 때 고쳐야 한다. 내부망에서는 로깅을 템플릿과 HCP 라이브러리가 맡고 `attach`는 로깅 설정을 하지 않는다([README 6.3절](README.md#63-알려진-한계)).

**근거.** `docs/internal-network.md`, `src/dtest/entry.py`, `src/dtest/api_service/paths.py`, `pyproject.toml`의 FastAPI 제약 주석, `tests/test_entry.py`.

<a id="adr-012"></a>
## ADR-012. 이벤트는 PostgreSQL에 저장하고 Redis 발행/구독으로 퍼뜨리며, 프로세스당 구독은 하나다

- 상태: 채택 (`docs/load-design.md`의 설계 원칙)

**맥락.** 브라우저는 SSE로 진행 상황을 받는다. 어느 인스턴스가 run을 실행하든 SSE를 잡고 있는 인스턴스로 이벤트가 가야 하고, 끊겼다 다시 붙으면 이어 받아야 한다.

**결정.**
- 저장하는 이벤트는 `run_events`에 넣고 그 id를 붙여 Redis 채널로 발행한다. 브라우저는 `Last-Event-ID`로 어느 인스턴스에서든 이어 받는다.
- 토큰, executor 진행, 활동 표시는 발행만 하고 저장하지 않는다. 토큰은 run별로 50ms 단위로 묶어 발행한다.
- 프로세스마다 Redis 패턴 구독을 하나만 두고 메모리 큐로 각 SSE 연결에 나눠 준다. SSE 연결 수와 Redis 연결 수가 무관하다.
- 실시간 이벤트를 놓쳤을 수 있으면(큐가 참, Redis에 다시 붙음) 그 SSE 스트림을 끝내 브라우저가 다시 붙게 한다.
- 이벤트는 종류별 모델(`core/contracts/events.py`)로 검사한 뒤에 저장하고 발행한다.

**검토한 대안.** 토큰마다 Redis로 발행하는 방식(개선 전 구현). 발행 부하 때문에 50ms 묶음으로 바꿨다. executor 진행 이벤트를 모두 저장하는 방식 대신 `execution_completed` 요약만 저장한다.

**결과.** 로컬 측정(mock LLM, 프로세스 1개, 가상 사용자 50명)에서 개선 전 9.5턴/초가 개선 후 14.4턴/초가 되었다. 대신 저장하지 않는 이벤트는 다시 붙었을 때 재생되지 않는다. `run_events`는 `RUN_EVENT_RETENTION_DAYS`(30일) 뒤 지운다.

**근거.** `docs/load-design.md` "설계 원칙", "측정", `src/dtest/core/events.py`, `src/dtest/api_service/sse.py`.

<a id="adr-013"></a>
## ADR-013. 프로젝트 메모리는 주제별 짧은 Markdown과 백그라운드 정리로 한다

- 상태: 채택 (2026-10-29 개편)

**맥락.** 처음에는 메모리를 항목(item) 단위로 저장하고 임베딩으로 검색했으며, 사용자가 쓴 항목을 잠갔다.

**결정.**
- 프로젝트마다 주제(topic) 목록을 두고, 주제마다 짧은 Markdown 본문을 줄 단위로 둔다. 기본 주제는 네 개이고 프로젝트마다 고칠 수 있다.
- 저장은 LangGraph store에 하고 벡터 색인을 두지 않는다. 프롬프트에 통째로 넣는다. 전체 길이는 `MEMORY_TOTAL_MAX_CHARS`로 제한한다.
- Agent의 도구(`save_memory`, `delete_memory`)는 사용자가 명시적으로 요청한 때만 쓴다. 대화에서 드러난 사실은 백그라운드 `MemoryWorker`가 정리한다.
- 변경 이력을 `memory_history`에 남기고 되돌리기와 복원 API를 둔다.

**검토한 대안.** 항목 단위 저장, 임베딩 검색, 사용자 항목 잠금(이전 구현). 2026-10-29에 버렸다. 버린 이유는 문서에 남아 있지 않다.

**결과.** 메모리 읽기에 임베딩 모델이 필요 없다. 이전 형식의 항목은 마이그레이션 때 기본 주제로 옮긴다(`ProjectMemory.migrate_all_legacy`, 여러 번 실행해도 같다).

**근거.** `docs/design/00-design-draft.md` 1장·8장, `src/dtest/core/memory/service.py`, `src/dtest/worker/memory.py`, `src/dtest/core/bootstrap.py`의 `migrate`.

<a id="adr-014"></a>
## ADR-014. DB 연결 예산에 맞춰 풀 크기와 동시 실행 수를 정한다

- 상태: 채택 (2026-11-01)

**맥락.** pr-agentic-service, executor, pr-batch가 같은 PostgreSQL을 쓴다. 2026-11-01 기록의 `max_connections`는 100이었다. 그 전에는 우리 인스턴스당 최대 26(앱 풀 5 + overflow 5, 체크포인트 풀 16)이고 최대 6 인스턴스라 우리만 156이었다.

**결정.**
- 앱 풀 `DB_POOL_SIZE` 3(overflow 3), 체크포인트·store 풀 `CHECKPOINT_POOL_SIZE` 8로 한다. 인스턴스당 최대 14다.
- 체크포인트 풀은 `RUN_CONCURRENCY`의 절반 이상이어야 하므로 동시 턴을 인스턴스당 32에서 16으로 같이 내렸다.
- HPA는 최소 2, 최대 4다.
- 두 풀은 `pg_stat_activity.application_name`으로 구분한다(`pr-agentic-app`, `pr-agentic-graph`).
- 체크포인트 풀의 연결은 빌려줄 때마다 상태를 확인하고 TCP keepalive를 건다(중간 장비가 조용한 연결을 끊는 문제).

**검토한 대안.** `max_connections`를 올리거나 앞단에 PgBouncer(transaction 모드)를 두는 안. 더 늘려야 할 때의 방법으로 남겨 두었다. 우리 연결은 `prepare_threshold 0`이라 그대로 붙는다.

**결과.** 2026-11-01 기록 기준으로 세 서비스가 모두 최대로 늘어도 합계 84다. 측정(실제 LLM, 턴 32개 동시 시작)에서 앱 풀이 꽉 찬 것은 시작 1초뿐이었고 체크포인트 풀의 동시 사용 최대는 9였다. 운영 DB의 `max_connections`와 다른 서비스의 풀 크기는 그 뒤 바뀌었을 수 있으므로 [03 2절](03-운영자-가이드.md#2-부하를-받는-지점)의 계산을 현재 값으로 다시 한다.

**근거.** `docs/load-design.md` "운영 튜닝", "공용 DB 연결 예산 (2026-11-01)", `src/dtest/core/config.py`, `src/dtest/core/bootstrap.py`의 `checkpoint_pool`, `deploy/kubernetes/deployment.yml`.

<a id="adr-015"></a>
## ADR-015. 오류 응답은 executor와 같은 한 형식으로 한다

- 상태: 채택 (2026-10-31)

**맥락.** 프런트엔드와 외부 호출자는 이 서비스의 오류와, 게이트웨이를 지나온 executor와 pr-batch의 오류를 함께 받는다.

**결정.**
- 모든 경로의 오류 본문을 `{"error": {"code", "message", "details": [{location, type, message, context}], "context"?}}`로 한다. executor와 같은 형식이다.
- `code`는 대문자다. pr-batch의 오류(`{code, message, errors}`)는 게이트웨이에서 이 형식으로 바꾼다.
- 이 형식은 우리 경로에만 적용한다. 템플릿의 API는 원래 처리기를 쓴다.
- 실패한 턴과 리포트는 사용자에게 문장과 오류 id만 준다. 전체 예외는 그 id로 로그에 남긴다.

**검토한 대안.** 근거 문서에 기록된 대안은 없다.

**결과.** 호출자가 어느 서비스의 오류든 같은 방식으로 읽는다.

**근거.** `docs/design/02-runs-api.md` 3장, `src/dtest/api_service/errors.py`, `src/dtest/api_service/routers/batch.py`의 `_batch_error`, `src/dtest/core/failures.py`.

<a id="adr-016"></a>
## ADR-016. 스키마는 기동 때 한 인스턴스가 올리고, 이전 버전 코드와 함께 돌 수 있게 쓴다

- 상태: 채택

**맥락.** 인스턴스 여러 개가 동시에 뜨고, 롤링 배포 동안 두 버전의 코드가 같은 DB를 쓴다.

**결정.**
- `AUTO_MIGRATE`가 true(기본)면 시작할 때 마이그레이션을 실행한다. advisory lock(`7340001`)으로 한 인스턴스만 실행한다.
- 한 번의 `migrate()`가 pgvector 확장, Alembic 리비전, LangGraph 체크포인트·store 표, 이전 메모리 형식의 이전, 워크플로우 벡터 색인을 차례로 맞춘다.
- 마이그레이션은 이전 버전 코드가 계속 동작하도록 쓴다(컬럼 추가, 인덱스 추가).
- 운영(prd)은 `AUTO_MIGRATE`를 false로 두고 배포 단계에서 `python scripts/migrate.py`를 따로 실행하는 것을 권장한다.

**검토한 대안.** 운영에서도 기동 때 자동으로 올리는 방식. 마이그레이션이 실패하면 모든 인스턴스가 시작에 실패하고, 이전 버전 인스턴스가 이미 내려갔으면 서비스가 멈추므로 운영은 따로 실행을 권장한다.

**결과.** dev와 stg는 배포만 하면 스키마가 맞는다. 현재 `config.yml`의 값은 `AUTO_MIGRATE: true`이고 환경별 파일에서 바꾸지 않았다. 운영 전환 때 권장대로 바꿀지 정해야 한다([04 4절](04-유지보수-가이드.md#4-릴리스와-배포)).

**근거.** `docs/operations.md` 3장, `src/dtest/core/bootstrap.py`의 `migrate`, `scripts/migrate.py`.

<a id="adr-017"></a>
## ADR-017. Redis는 6.2 이상, 운영은 Sentinel로 붙는다

- 상태: 채택

**맥락.** Redis는 로그인 세션, 이벤트 발행/구독, run 깨우기, executor 이벤트 Stream 소비, 취소 재시도 목록에 쓴다. executor가 이벤트를 쓰는 것과 같은 서버, 같은 DB 번호를 봐야 한다.

**결정.**
- 서버는 Redis 6.2 이상이다. 처리하다 죽은 소비자의 항목을 `XAUTOCLAIM`으로 가져오기 때문이다.
- `REDIS_MODE=standalone`(로컬, dev, stg)은 `REDIS_URL`로, `REDIS_MODE=sentinel`(prd)은 Sentinel이 알려 주는 현재 마스터의 DB 0번으로 붙는다. 새 연결마다 Sentinel에 묻으므로 장애 전환에 재시작이 필요 없다.
- 응답 없는 서버는 오류를 내지 않으므로 명령은 15초, 구독은 15초 조용하면 PING으로 확인해 다시 붙는다.
- `REDIS_SENTINEL_AUTH`는 사내 가이드대로 AES로 암호화한 값이고 HCP 라이브러리로 푼다.

**검토한 대안.** Sentinel 구성의 노드 하나를 `REDIS_URL`로 직접 가리키는 방식. 우리 명령은 모두 쓰기라 그 노드가 마스터가 아니게 되면 `READONLY` 오류로 멈추므로 쓰지 않는다.

**결과.** 로컬 Sentinel 구성에서 잰 값으로, 마스터 프로세스가 죽으면 쓰기 재개까지 5~9초, 응답 없이 멈추면 약 16초다. 전환 직전 몇 초의 로그인 세션과 executor 이벤트는 새 마스터에 없을 수 있다. 사용자는 다시 로그인하고, 빠진 이벤트는 `MissedEventRecovery`가 메운다. HCP 라이브러리가 없으면 `sentinel` 모드는 시작할 때 오류로 멈춘다.

**근거.** `docs/operations.md` 9장, `docs/deliverables/09-redis-definition.md`, `src/dtest/core/redis_client.py`, `scripts/check_redis_sentinel.py`.

<a id="adr-018"></a>
## ADR-018. 모델은 평평한 호출 목록을 쓰고 서버가 Workflow 1.0 문서로 바꾼다

- 상태: 채택

**맥락.** 분석 계획의 정본은 Workflow 1.0 문서(`docs/specs/workflow-1.0/`)다. 깊게 중첩된 Workflow JSON을 서빙 모델에게 직접 쓰게 하면 괄호가 맞지 않거나 없는 키를 지어내는 일이 생긴다.

**결정.**
- 모델은 평평한 호출 목록(`{"skill", "tool", "args"}`)만 쓴다. 인자 값 `"$input"`은 사용자가 주는 값, `"@<호출 번호>.<출력 이름>"`은 앞선 호출의 출력, 그 밖은 고정값이다.
- 서버가 이 목록을 Workflow 1.0 문서로 바꾸고 검증한다(`agent/plan_format.py`, `core/workflows/spec.py`). 검증 오류는 모델이 쓴 호출 번호로 바꿔 돌려준다.
- 등록된 템플릿은 그대로 후보에 넣는다. 승인 없이 실행하는 조건은 코드가 판정한다(`_auto_run`).
- 실행할 코드는 결정적으로 조립한다. tool 호출 하나가 Step 하나다(`agent/codegen.py`).

**검토한 대안.** 모델이 Workflow 1.0 JSON을 직접 쓰는 방식. 위 맥락의 이유로 택하지 않았다(`agent/plan_format.py`의 모듈 설명).

**결과.** 계획 형식이 바뀌어도 모델의 입력 형식은 그대로 둘 수 있다. 대신 두 형식 사이의 변환(`to_workflow`, `describe`, `apply_overrides`)을 유지해야 한다.

**근거.** `src/dtest/agent/plan_format.py`, `docs/design/05-agent-architecture.md` 4장, `docs/design/00-design-draft.md` 9장, `docs/specs/workflow-1.0/workflow_spec_1.0.md`.

<a id="adr-019"></a>
## ADR-019. liveness는 우리 백그라운드 루프의 생존을 보고, readiness는 템플릿의 경로를 쓴다

- 상태: 채택

**맥락.** 인스턴스가 살아 있어도 run 스케줄러 같은 백그라운드 루프가 죽으면 그 인스턴스는 일을 하지 못한다. 템플릿의 `/api/admin/appReady`는 우리 루프를 모른다.

**결정.**
- liveness는 `GET /api/v1/healthz`다. Worker의 루프가 하나라도 스스로 끝났으면 503을 준다. 로그인 없이 부른다.
- readiness는 템플릿의 `GET /api/admin/appReady`다. uvicorn은 startup이 끝나야 포트를 열므로 우리 준비가 끝난 뒤에야 응답한다.
- 우리 시작이 실패하면 `lifespan.startup.failed`를 보내 프로세스를 끝낸다.
- 종료는 preStop 5초, uvicorn 연결 종료 대기 20초, 진행 중인 턴 마무리 최대 20초, lease 반납 순서이고 `terminationGracePeriodSeconds`는 60초다.

**검토한 대안.** 근거 문서에 기록된 대안은 없다.

**결과.** 루프가 죽은 인스턴스는 재시작된다. liveness는 DB와 Redis의 상태를 보지 않으므로 그쪽 장애로 인스턴스가 재시작되지는 않는다.

**근거.** `docs/internal-network.md` "시작과 종료", `src/dtest/entry.py`, `src/dtest/worker/runtime.py`의 `stop`, `deploy/kubernetes/deployment.yml`.

<a id="adr-020"></a>
## ADR-020. 사용자 id는 소문자 사번으로 하고 세 서비스가 같이 쓴다

- 상태: 채택 (2026-11-01)

**맥락.** executor와 pr-batch에 넘기는 `X-User-Id`, 배치의 owner, executor의 작업 공간 경로가 모두 사용자를 가리킨다. 그 전에는 우리 `users.id`가 UUID였다.

**결정.**
- 새 사용자의 `users.id`는 소문자 사번이다(`api_service/users.py`의 `user_id_of`).
- tenant가 달라도 사번이 같으면 같은 사람이다. 이 원칙은 비활성화에만 쓴다(우리가 비활성화한 사람은 다른 tenant의 키로도 게이트웨이를 쓰지 못한다). 데이터 접근은 (tenant, 사번)으로 격리된다.
- `users.id`(36자)와 `X-User-Id` 형식에 맞지 않는 사번은 로그인을 거부한다(403).

**검토한 대안.** UUID인 `users.id`(이전 구현). 통합 테스트 전 DB 초기화와 함께 전환했다.

**결과.** 세 서비스의 로그와 데이터를 사번 하나로 잇는다. 같은 원칙 때문에 다른 tenant의 키로 우리 자체 API를 열면 안 되고, 이것이 [ADR-008](#adr-008)의 배경이 되었다.

**근거.** `docs/specs/service-auth.md` 2장·11장, `src/dtest/api_service/users.py`, `src/dtest/api_service/deps.py`.

---

## 유보된 결정

정하지 않고 남겨 둔 것이다. 운영상의 한계는 [README 6.3절](README.md#63-알려진-한계), 남은 일은 [04 8절](04-유지보수-가이드.md#8-남은-일과-기술-부채)에 있다.

| 번호 | 주제 | 상태 |
|---|---|---|
| DD-001 | gaia 호출자의 사용자 증명. gaia가 SSO 토큰이나 서명한 값을 넘겨 주는 방식 | 유보([ADR-010](#adr-010)의 남는 위험) |
| DD-002 | API 키의 만료일 | 유보([ADR-008](#adr-008)의 남는 위험) |
| DD-003 | `messages`, `runs`, `batch_report_jobs`, `memory_history`, `workflow_query_vectors`의 보존 정책 | 유보([02 5절](02-DB-설계서.md#5-보존과-증가)) |
| DD-004 | 프로젝트 공유. `project_members` 표와 역할(`owner`, `editor`)만 준비되어 있다 | 유보 |
| DD-005 | 운영(prd)의 `AUTO_MIGRATE`를 false로 두고 배포 단계에서 따로 실행할지 | 유보([ADR-016](#adr-016)) |
| DD-006 | 로그인 세션용 Redis를 executor와 나눌지. 지금은 하나를 같이 쓰는 것을 알고 가는 위험으로 둔다 | 유보([ADR-009](#adr-009)) |
| DD-007 | 내부망 진입점에서 요청 id 덧붙임과 키 가림 필터를 설치할지 | 유보([README 6.3절](README.md#63-알려진-한계)) |
| DD-008 | 지표 수집과 경보 | 유보 |

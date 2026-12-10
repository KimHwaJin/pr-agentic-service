# Redis 정의서

| 항목 | 내용 |
| --- | --- |
| 시스템 | gaia-api-service (사내 데이터 분석 Agent 서비스) |
| 기준 | `main` 9531749 (2026-12-10). `internal/gaia`도 Redis 사용은 같습니다(import 경로만 다름) |
| Redis 서버 | 6.2 이상(`XAUTOCLAIM` 사용), 운영 대상 8.x. executor와 같은 서버, 같은 DB 번호 |
| 클라이언트 | redis-py 7.x (`redis.asyncio`), `decode_responses=True` (값은 모두 문자열) |
| 접속 방식 | dev, stg: standalone (`REDIS_URL`) / prd: Sentinel (`REDIS_SENTINEL_*`, DB 0번 고정) |
| 키 접두어 | `REDIS_NAMESPACE` (기본 `agentic`). executor 이벤트 스트림만 executor가 정한 이름을 씁니다 |
| 접속 코드 | `src/dtest/core/redis_client.py` |
| 관련 문서 | Table 정의서 `06-table-definition.md`, 운영자 메뉴얼 `08-operator-manual.md` 1.4절, 4.1절, 4.2절 |

Redis에는 없어져도 다시 만들 수 있는 것만 둡니다. 대화, 실행, 이벤트 원본은 모두 PostgreSQL에 있고, Redis는 로그인 세션, 실시간 전달, executor 이벤트 수신, 취소 재시도 목록에만 씁니다. 캐시와 분산 락으로는 쓰지 않습니다(run과 리포트 작업의 선점은 PostgreSQL의 lease와 `SKIP LOCKED`로 합니다).

## 1. 표기 규칙

| 항목 | 규칙 |
| --- | --- |
| `{ns}` | `REDIS_NAMESPACE` 값. 기본 `agentic` |
| `{tenant}` | `EXECUTOR_TENANT_ID` 값. 기본 `dtest-agent-service` |
| `{...}` | 그 밖의 중괄호는 실행 중에 정해지는 값입니다 |
| 타입 | String, Hash, Stream은 Redis에 남는 키입니다. Pub/Sub 채널은 키가 아니고, 발행 순간 구독 중인 프로세스에만 전달되며 저장되지 않습니다 |
| TTL | 키에 걸린 만료 시간입니다. "없음"은 만료가 없고 애플리케이션이 지운다는 뜻입니다 |
| 값 | String과 Hash 필드 값, 채널 메시지는 JSON 문자열입니다(UTF-8, 한글 그대로) |
| 생산자, 소비자 | API는 HTTP 요청을 처리하는 쪽, worker는 백그라운드 루프(`worker/runtime.py`)입니다 |

## 2. 목록

### 2.1 키

| No | 키 패턴 | 이름 | 타입 | TTL | 생산자 | 소비자 | 키 수 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `{ns}:auth:login:{sha256(sid)}` | 로그인 세션 | String | 30분 무활동(활동하면 연장), 로그인 후 최대 12시간 | API | API | 로그인 중인 브라우저 수 |
| 2 | `{ns}:auth:flow:{sha256(flow_id)}` | 로그인 진행 기록 | String | 5분 | API | API | 로그인 진행 중인 수. 매우 적음 |
| 3 | `{ns}:executor-cancels` | executor 취소 재시도 목록 | Hash | 없음 (필드 단위로 지움) | API, worker | worker | 1개. 필드는 평소 0개 |
| 4 | `executor.events.{tenant}` | executor 이벤트 스트림 | Stream | 없음 (executor가 보존 기간으로 정리) | executor | worker | 1개 |

### 2.2 Pub/Sub 채널

| No | 채널 패턴 | 이름 | 발행자 | 구독자 | 구독 방식 |
| --- | --- | --- | --- | --- | --- |
| 5 | `{ns}:session:{session_id}` | 세션 이벤트 채널 | API, worker | SSE를 내보내는 모든 프로세스 | `PSUBSCRIBE {ns}:session:*` |
| 6 | `{ns}:batch-report:{job_id}` | 배치 리포트 이벤트 채널 | worker, API | SSE를 내보내는 모든 프로세스 | `PSUBSCRIBE {ns}:batch-report:*` |
| 7 | `{ns}:runs:wake` | run 깨우기 채널 | API, worker | 모든 worker (run 스케줄러) | `SUBSCRIBE` |

### 2.3 소비자 그룹

| No | 스트림 | 그룹 이름 | 소비자 이름 | 시작 위치 |
| --- | --- | --- | --- | --- |
| 8 | `executor.events.{tenant}` | `{ns}:executor-events` | `{호스트 이름}:{pid}` (worker 프로세스마다 하나) | `0` (스트림의 가장 오래된 항목부터) |

## 3. 정의

### 3.1 `{ns}:auth:login:{sha256(sid)}` (로그인 세션)

| 항목 | 내용 |
| --- | --- |
| 타입 | String (JSON) |
| 예 | `agentic:auth:login:9f2c...e1` (sha256 16진수 64자) |
| 용도 | SSO 로그인을 마친 브라우저의 세션입니다. 브라우저는 쿠키(`SESSION_COOKIE_NAME`, 기본 `agentic_session`)로 sid를 들고 있고, 요청마다 이 키를 읽어 사용자를 확인합니다. Redis에는 sid 원문이 아니라 sha256 해시만 남으므로, Redis를 읽을 수 있어도 쿠키 값을 알 수 없습니다. |
| TTL | `EXAT`으로 `expires_at` 시각에 만료합니다. 처음에는 로그인 시각 + `SESSION_TTL_SECONDS`(1800초)이고, 활동이 있으면 뒤로 밀립니다. 밀 수 있는 한도는 로그인 시각 + `SESSION_MAX_SECONDS`(43200초)입니다. 요청마다 쓰지 않도록, 늘어나는 폭이 TTL의 절반 이상일 때만 다시 씁니다. |
| 쓰기 | 로그인 성공 시 `SET ... EXAT`, 활동 시 같은 명령으로 다시 저장 |
| 읽기 | 인증이 필요한 모든 요청에서 `GET` |
| 삭제 | 로그아웃 시 `DEL`. 다시 로그인하면 이전 쿠키의 세션도 `DEL`. 그 밖에는 TTL 만료 |
| 사라지면 | 사용자가 다시 로그인합니다. 데이터 손실은 없습니다 |
| 코드 | `api_service/auth/store.py`, `api_service/auth/service.py` |

| No | 필드 | 한글명 | 타입 | 설명 |
| --- | --- | --- | --- | --- |
| 1 | `user_id` | 사용자 ID | string | `users.id` |
| 2 | `csrf_token` | CSRF 토큰 | string | 세션마다 만드는 무작위 값. 상태를 바꾸는 요청에서 대조 |
| 3 | `expires_at` | 무활동 만료 시각 | int (epoch 초) | 활동하면 뒤로 밀림. 키의 `EXAT`과 같은 값 |
| 4 | `started_at` | 로그인 시각 | int (epoch 초) | `expires_at`을 밀 수 있는 한도의 기준 |

### 3.2 `{ns}:auth:flow:{sha256(flow_id)}` (로그인 진행 기록)

| 항목 | 내용 |
| --- | --- |
| 타입 | String (JSON) |
| 용도 | SSO로 보내기 전에 "로그인 뒤 돌아갈 곳"을 적어 두는 일회용 기록입니다. flow_id는 SSO 콜백 주소와 쿠키(`agentic_login_flow`)에 실리고, 콜백에서 이 기록을 꺼내 로그인을 마칩니다. |
| TTL | `EX` `LOGIN_FLOW_TTL_SECONDS`(300초) |
| 쓰기 | SSO로 리다이렉트할 때 `SET ... EX` |
| 읽기, 삭제 | 콜백에서 `GETDEL`. 한 번 읽으면 지워지므로 같은 콜백 주소를 두 번 쓸 수 없습니다 |
| 사라지면 | 진행 중이던 로그인만 처음부터 다시 합니다 |
| 코드 | `api_service/auth/store.py`, `api_service/auth/service.py` |

| No | 필드 | 한글명 | 타입 | 설명 |
| --- | --- | --- | --- | --- |
| 1 | `return_to` | 돌아갈 주소 | string | 로그인 뒤 브라우저를 보낼 곳 |
| 2 | `target` | 대상 | string | `app` 또는 `docs` |
| 3 | `hops` | 거친 SSO 페이지 수 | int | SSO가 쿠키 없이 되돌려 보내는 일이 반복되면 멈추기 위한 횟수 |

### 3.3 `{ns}:executor-cancels` (executor 취소 재시도 목록)

| 항목 | 내용 |
| --- | --- |
| 타입 | Hash. 필드는 execution_id, 값은 JSON |
| 예 | `agentic:executor-cancels` |
| 용도 | 턴 취소, 세션이나 프로젝트 삭제, 사용자 비활성화 때 executor에 실행 취소를 바로 요청합니다. 그 요청이 실패하면(executor 장애, 네트워크) 커널이 며칠씩 남을 수 있으므로, 여기에 적어 두고 성공할 때까지 다시 요청합니다. 이미 끝난 실행(404, 409)은 성공으로 보고 적지 않습니다. |
| TTL | 없음 |
| 쓰기 | 취소 요청이 실패한 곳(API 또는 worker)에서 `HSETNX`. 같은 실행을 두 번 적지 않습니다 |
| 읽기 | worker의 `executor-cancel-retry` 루프가 60초마다 `HGETALL` |
| 삭제 | 재요청이 성공하면 `HDEL`. 10일이 지나도 실패하면 로그(`executor_cancel_gave_up`)를 남기고 `HDEL` (executor가 그 안에 실행 최대 시간으로 스스로 끝냄) |
| 사라지면 | 아직 전달되지 않은 취소가 잊힙니다. 해당 실행은 executor의 대기 시간이나 최대 실행 시간이 지나면 끝납니다 |
| 코드 | `core/executor/cancels.py` |

| No | 값의 필드 | 한글명 | 타입 | 설명 |
| --- | --- | --- | --- | --- |
| 1 | `key` | 멱등 키 | string | executor 취소 요청의 Idempotency-Key. 재시도해도 같은 값 |
| 2 | `reason` | 사유 | string | executor에 남기는 취소 사유 |
| 3 | `since` | 처음 실패한 시각 | float (epoch 초) | 10일 포기 기준 |

### 3.4 `executor.events.{tenant}` (executor 이벤트 스트림)

| 항목 | 내용 |
| --- | --- |
| 타입 | Stream |
| 예 | `executor.events.dtest-agent-service` |
| 이름 | `EXECUTOR_EVENT_STREAM`(executor의 `REDIS_EVENT_STREAM`과 같은 값, 기본 `executor.events`) + `.` + `EXECUTOR_TENANT_ID`. `REDIS_NAMESPACE`는 붙지 않습니다 |
| 용도 | executor가 우리 tenant로 제출된 실행(에이전트 분석, 우리를 통해 등록한 배치)의 이벤트를 여기에 씁니다. worker가 읽어 executor를 기다리던 run을 다시 큐에 넣고, 진행 상황을 화면에 전달하고, 성공한 배치 실행의 리포트 작업을 만듭니다. |
| 생산자 | executor (`XADD`). 우리는 쓰지 않습니다 |
| 소비자 | worker의 `executor-events` 루프. 소비자 그룹 `{ns}:executor-events` |
| 보존 | executor가 보존 기간에 따라 정리합니다. 우리는 항목을 지우지 않습니다 |
| 전달 보장 | 최소 한 번(at-least-once). 같은 이벤트가 두 번 와도 `executor_inbox`의 `event_id` 중복 제거로 한 번만 반영됩니다 |
| 사라지면 | 그룹이 없어진 것을 알면(`NOGROUP`) 다시 만들고(`executor_event_group_lost` 로그), 그 사이 놓친 이벤트는 놓친 이벤트 복구가 executor의 이벤트 이력 API로 채웁니다(`EXECUTOR_EVENT_RECOVERY_SECONDS`, 기본 120초 뒤) |
| 코드 | `worker/executor_events.py`, `worker/runtime.py` |

우리가 읽는 항목 필드는 다음과 같습니다. 항목의 형식은 executor가 정합니다.

| No | 필드 | 한글명 | 설명 |
| --- | --- | --- | --- |
| 1 | `event_id` | 이벤트 ID | 중복 제거와 진위 확인의 기준. `executor_inbox.event_id` |
| 2 | `execution_id` | 실행 ID | 어느 실행의 이벤트인지 |
| 3 | `event_type` | 이벤트 종류 | `execution.operation_completed`, `execution.completed`는 run을 깨우는 이벤트. 나머지는 진행 상황 |
| 4 | `event_sequence` | 실행 안의 순번 | 정수 문자열. executor 이력에서 같은 이벤트를 찾는 데 씀 |
| 5 | `payload` | 본문 | JSON 문자열 |

소비 방식은 다음과 같습니다.

| 항목 | 내용 |
| --- | --- |
| 그룹 생성 | 시작할 때 `XGROUP CREATE ... 0 MKSTREAM`. 이미 있으면(`BUSYGROUP`) 그대로 씁니다. 스트림이 없으면 빈 스트림을 만듭니다 |
| 읽기 | `XREADGROUP GROUP {ns}:executor-events {호스트}:{pid} COUNT 50 BLOCK 5000 STREAMS ... >` |
| 처리 | run을 깨우는 이벤트는 executor의 이벤트 이력 API에서 같은 `event_id`를 확인한 뒤 그 내용으로 `executor_inbox`에 저장하고 run을 큐에 넣습니다. 그 밖의 이벤트는 `execution_progress`로 세션 채널에 전달합니다 |
| 확인 응답 | 처리가 끝나면 `XACK`. 형식이 깨진 항목과 executor가 모르는 항목은 버리고 `XACK`. 처리 중 오류가 난 항목은 ACK하지 않고 남겨 둡니다 |
| 재처리 | 약 1분마다 `XAUTOCLAIM`(60초 이상 묵은 항목, 50개씩 최대 20번)으로 죽은 프로세스나 실패한 처리의 항목을 가져와 다시 처리합니다. 스트림에서 이미 지워진 항목은 이때 대기 목록에서 빠집니다 |
| 위조 방지 | Redis에 ACL이 없어 누구나 항목을 쓸 수 있으므로, run을 깨우는 이벤트는 스트림 항목이 아니라 executor 이력의 내용을 씁니다 |
| 조회 | 관리자 화면의 이벤트 스트림 탭에서 스트림, 항목, 그룹 대기 목록을 볼 수 있습니다. 이 화면은 Redis를 직접 읽지 않고 executor의 운영 API(`/executor/event-streams...`)를 거칩니다 |

### 3.5 `{ns}:session:{session_id}` (세션 이벤트 채널)

| 항목 | 내용 |
| --- | --- |
| 타입 | Pub/Sub 채널 |
| 예 | `agentic:session:3b0c6a52-...` |
| 용도 | 채팅 세션의 실시간 이벤트를 어느 인스턴스에서 만들든 그 세션의 SSE를 붙들고 있는 인스턴스로 전달합니다. |
| 발행 | `EventBus.emit`. 저장하는 이벤트는 먼저 `run_events`에 INSERT하고 그 `id`를 실어 `PUBLISH`합니다. 저장하지 않는 이벤트(`token`, `execution_progress`, `activity`)는 `id` 없이 `PUBLISH`만 합니다. 토큰은 run마다 0.05초 단위로 모아 초당 약 20번만 발행합니다 |
| 구독 | 프로세스마다 `PSUBSCRIBE` 연결 하나로 받아 메모리 큐(구독자당 1000개)로 SSE 연결에 나눠 줍니다. SSE 연결 수가 늘어도 Redis 연결은 늘지 않습니다 |
| 놓치면 | 채널은 저장되지 않습니다. 구독이 끊겼다가 다시 붙거나 큐가 가득 차면 해당 SSE를 끊고, 브라우저가 `Last-Event-ID`로 다시 연결해 `run_events`에서 이어 받습니다. 저장하지 않는 이벤트는 다시 오지 않습니다 |
| 구독 유지 | 15초 동안 조용하면 PING을 보내고, 15초 안에 답이 없으면 다시 연결합니다(`event_fanout_reconnect` 로그) |
| 코드 | `core/events.py` |

| No | 메시지 필드 | 한글명 | 타입 | 설명 |
| --- | --- | --- | --- | --- |
| 1 | `type` | 이벤트 종류 | string | `run_status`, `token`, `message_final`, `tool_call`, `hitl_request` 등. 종류와 `data` 형식은 `core/contracts/events.py` |
| 2 | `run_id` | 실행 ID | string | `runs.id` |
| 3 | `data` | 본문 | object | 이벤트 종류별 내용. NaN, 무한대는 null로 바꿔 보냅니다 |
| 4 | `id` | 이벤트 ID | int | 저장하는 이벤트에만 있습니다. `run_events.id`, SSE의 이벤트 id |

### 3.6 `{ns}:batch-report:{job_id}` (배치 리포트 이벤트 채널)

| 항목 | 내용 |
| --- | --- |
| 타입 | Pub/Sub 채널 |
| 예 | `agentic:batch-report:7d1e...` |
| 용도 | 배치 리포트 작업의 진행을 채팅과 같은 이벤트로 화면에 전달합니다. |
| 발행 | worker의 리포트 작업과 API의 배치 리포트 요청 처리가 `EventBus.emit_report`로. 저장하는 이벤트는 `batch_report_events`에 INSERT한 뒤 `PUBLISH` |
| 구독 | 3.5와 같은 연결에서 `PSUBSCRIBE {ns}:batch-report:*` |
| 메시지 | 3.5와 같은 형식. `run_id`에는 job_id가, `id`에는 `batch_report_events.id`가 들어갑니다 |
| 놓치면 | 3.5와 같습니다. `batch_report_events`에서 이어 받습니다 |
| 코드 | `core/events.py`, `worker/batch_reports.py`, `api_service/routers/batch_reports.py` |

### 3.7 `{ns}:runs:wake` (run 깨우기 채널)

| 항목 | 내용 |
| --- | --- |
| 타입 | Pub/Sub 채널 |
| 예 | `agentic:runs:wake` |
| 용도 | 실행할 run이 생겼다고 모든 worker에 알립니다. 알림을 받은 스케줄러는 곧바로 PostgreSQL의 `runs`에서 실행할 run을 선점합니다. 어떤 run을 실행할지는 채널이 아니라 `runs` 테이블이 정합니다. |
| 발행 | run이 큐에 들어갈 때마다 `PUBLISH`. API가 run을 만들 때, worker가 executor 이벤트나 놓친 이벤트 복구로 run을 다시 큐에 넣을 때 |
| 메시지 | run_id 문자열 또는 빈 문자열. 구독자는 내용을 쓰지 않고 신호로만 씁니다 |
| 구독 | worker마다 `SUBSCRIBE` 연결 하나 |
| 놓치면 | 스케줄러가 `RUN_POLL_SECONDS`(5초)마다 `runs`를 직접 확인하므로, 최대 그만큼 늦게 시작할 뿐입니다 |
| 코드 | `core/events.py`, `worker/scheduler.py`, `api_service/services/runs.py` |

## 4. 설정

| 설정 | 기본값 | 구분 | 설명 |
| --- | --- | --- | --- |
| `REDIS_MODE` | `standalone` | 환경별 | `standalone` 또는 `sentinel`. dev, stg는 standalone, prd는 sentinel |
| `REDIS_URL` | `redis://localhost:6379/0` | 환경별 | standalone일 때만 씁니다. URL 끝의 숫자가 DB 번호 |
| `REDIS_SENTINEL_HOST` | (없음) | 환경별 | Sentinel 주소. 여러 개면 쉼표로, 각자 `:포트`를 붙일 수 있음 |
| `REDIS_SENTINEL_PORT` | 26379 | 환경별 | 주소에 포트가 없을 때 쓰는 포트 |
| `REDIS_SENTINEL_MASTER_NAME` | (없음) | 환경별 | Sentinel에 묻는 마스터 이름 |
| `REDIS_SENTINEL_USERNAME` | (없음) | 환경별 | Sentinel과 Redis에 같이 쓰는 계정. 비밀번호만 쓰면 비움 |
| `REDIS_SENTINEL_AUTH` | (없음) | 환경별 | AES로 암호화한 비밀번호. 사내 `hcp` 라이브러리로 복호화 |
| `REDIS_NAMESPACE` | `agentic` | 공통 | 키와 채널, 소비자 그룹 이름의 접두어 |
| `EXECUTOR_EVENT_STREAM` | `executor.events` | 공통 | executor의 `REDIS_EVENT_STREAM`과 같은 값 |
| `EXECUTOR_TENANT_ID` | `dtest-agent-service` | 공통 | 스트림 이름의 뒷부분 |
| `EXECUTOR_EVENT_RECOVERY_SECONDS` | 120 | 공통 | 이 시간 넘게 기다린 run은 executor에 직접 이벤트를 묻습니다 |
| `SESSION_COOKIE_NAME` | `agentic_session` | 공통 | sid를 담는 쿠키 이름 |
| `SESSION_TTL_SECONDS` | 1800 | 공통 | 로그인 세션 무활동 만료(60~86400) |
| `SESSION_MAX_SECONDS` | 43200 | 공통 | 로그인 후 세션 최대 수명(300~604800). TTL 이상이어야 함 |
| `LOGIN_FLOW_TTL_SECONDS` | 300 | 공통 | 로그인 진행 기록 만료(60~1800) |
| `RUN_POLL_SECONDS` | 5 | 공통 | 깨우기 알림을 놓쳤을 때를 대비한 확인 간격 |

코드에 고정된 값은 다음과 같습니다.

| 값 | 크기 | 위치 | 설명 |
| --- | --- | --- | --- |
| 연결 제한 시간 | 5초 | `core/redis_client.py` | 접속이 이 안에 되지 않으면 실패 |
| 응답 제한 시간 | 15초 | `core/redis_client.py` | 명령의 응답이 이 안에 없으면 끊고 다시 연결. `XREADGROUP`의 BLOCK 5초보다 깁니다 |
| 구독 PING 간격 | 15초 | `core/redis_client.py` | 조용한 구독에 PING, 다시 15초 안에 답이 없으면 재연결 |
| 스트림 읽기 | 50개, BLOCK 5초 | `worker/executor_events.py` | 한 번에 읽는 항목 수와 대기 시간 |
| 재처리 기준 | 60초, 50개씩 20번 | `worker/executor_events.py` | `XAUTOCLAIM`의 최소 대기 시간과 한 번에 훑는 양(최대 1000개) |
| 취소 재시도 간격 | 60초 | `core/executor/cancels.py` | 재시도 목록을 훑는 간격 |
| 취소 포기 | 10일 | `core/executor/cancels.py` | executor의 실행 최대 시간에 맞춘 값 |
| 토큰 모으기 | 0.05초 | `core/events.py` | 토큰 이벤트 발행 간격 |
| SSE 큐 | 1000개 | `core/events.py` | 구독자당 메모리 큐 크기 |

## 5. 운영 참고

| 항목 | 내용 |
| --- | --- |
| executor와 같은 Redis | 서버나 DB 번호가 다르면 오류 없이 executor 이벤트가 하나도 오지 않습니다. `REDIS_URL` 또는 `REDIS_SENTINEL_*`을 executor와 똑같이 맞춥니다 |
| 환경 분리 | 두 환경이 같은 Redis와 같은 `REDIS_NAMESPACE`를 쓰면 로그인 세션과 이벤트가 섞입니다. Redis를 나누거나 접두어를 다르게 합니다. 스트림은 접두어가 아니라 `EXECUTOR_TENANT_ID`로 나뉩니다 |
| 마스터에만 접속 | 세션 저장, `XREADGROUP`, `XACK`, `PUBLISH` 모두 쓰기라서 레플리카에서는 `READONLY`로 실패합니다. Sentinel 환경은 반드시 `REDIS_MODE: sentinel`로 둡니다 |
| Redis가 죽으면 | 로그인 확인이 실패해 모든 요청이 실패합니다. 살아나면 자동으로 다시 붙습니다. Sentinel 환경은 장애 전환 뒤 재시작 없이 복구됩니다 |
| Redis가 비워지면 | 로그인 세션이 사라져 모두 다시 로그인합니다. 소비자 그룹은 자동으로 다시 만들고, 놓친 executor 이벤트는 복구 절차가 채웁니다. 전달되지 않은 취소 재시도 목록은 사라집니다 |
| 연결 수 | 프로세스당 고정(약 16개)이고 SSE 연결 수와 무관합니다 |
| 메모리 | 우리 키는 로그인 세션 수에 비례하는 작은 String뿐입니다. 크기가 커지는 것은 executor가 관리하는 스트림입니다 |
| 확인 명령 | `redis-cli --scan --pattern 'agentic:*'`, `HGETALL agentic:executor-cancels`, `XINFO GROUPS executor.events.dtest-agent-service`, `XPENDING executor.events.dtest-agent-service agentic:executor-events`, `PUBSUB NUMPAT` |

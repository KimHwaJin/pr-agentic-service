# pr-agentic-service 인증 변경 스펙 (최종)

작성일 2026-10-29 · 최종 (pr-batch v5 최종, Executor 최종과 맞춤) · 관련: `pr-batch-auth-spec-final.md`, `executor-auth-spec-final.md`

## 1. 요약

- 호출자 인증은 **API key(`X-Api-Key`) + 신원 헤더**로 한다. 브라우저는 지금처럼 SSO 쿠키만 쓴다.
- **외부 진입점은 pr-agentic-service로 고정한다.** 다른 서비스·에이전트는 executor·pr-batch를 직접 부르지 않는다.
- 우리는 외부 호출자 key를 발급하고, 그 호출자의 tenant를 executor·pr-batch로 넘기는 **중계자**다.
- **하위호환은 두지 않는다.** 세 서비스를 같은 시점에 배포하고, JWT·본문 `context`·`tenant_id`는 바로 제거한다. Executor DB·공유 PV와 pr-batch DB는 초기화된다(9장).

우리가 갖는 key:

| key | 대상 | 우리 쪽 권한 |
| --- | --- | --- |
| `EXECUTOR_API_KEY` (`exe_live_…`) | executor | relay, 기본 tenant `pr-agentic-service` |
| `BATCH_API_KEY` (`bat_live_…`) | pr-batch | relay, admin (`disable-by-owner`) |

## 2. 공통 헤더 규칙 (세 서비스 동일)

| 헤더 | 규칙 |
| --- | --- |
| `X-Api-Key` | stg·prd 필수 |
| `X-User-Id` | 소문자로 바꾼 뒤 `^[a-z0-9][a-z0-9._-]{0,63}$`. 값은 **SSO 사번(소문자)**. 우리 `users.id`가 곧 소문자 사번이다(2026-11-01). 외부 tenant도 사번을 보내고, 사람이 아닌 호출은 `svc-` 접두어를 쓴다 |
| `X-Project-Id` | 선택. `^[A-Za-z0-9][A-Za-z0-9._-]{0,254}$`, `unscoped` 금지 |
| `X-Session-Id` | 선택. 있으면 `X-Project-Id` 필수. pr-batch는 무시 |
| `X-Tenant-Id` | relay key만, `allowed_tenants` 안의 값만. 우리 key는 executor·pr-batch에서 `["*"]`(형식에 맞고 예약어가 아닌 모든 tenant, 2026-11-01) |

- 신원 헤더는 **항상 우리가 검증한 값으로 새로 만든다.** 브라우저나 외부 호출자가 보낸 `X-*` 헤더를 넘기지 않는다.
- 상태 코드: key 문제 401, 신원 헤더 문제 400 `INVALID_IDENTITY`, 허용되지 않은 tenant·권한 403, 남의 리소스·없는 리소스 404.

## 3. 받는 쪽 (외부 호출자 입구)

### 3.1 인증 순서 (`src/dtest/api_service/deps.py` `current_user`)

1. SSO 쿠키가 있으면 SSO 세션으로만 판정한다. 쿠키가 무효면 401이고 key 경로로 넘어가지 않는다. CSRF 검사는 이 경로에만 적용한다.
2. 쿠키가 없고 `X-Api-Key`가 있으면 등록된 호출자인지 확인한다. 모르거나 폐기된 key는 401.
3. `X-User-Id`를 2장 규칙으로 검사한다(없거나 형식 오류 400). 우리 DB에 없거나 비활성이면 403. 자동 생성하지 않는다.
4. 둘 다 없으면 401.

### 3.2 권한

- 관리자 API(`AdminDep`)는 key 경로로 부를 수 없다. 403.
- 프로젝트·세션은 경로 값이 기준이다. `X-Project-Id`·`X-Session-Id`가 오면 경로와 같은지만 보고, 다르면 400.
- 멤버십과 세션 소유는 지금처럼 우리 DB로 확인한다(멤버가 아니면 404, 남의 세션 404).
- executor·배치 게이트웨이(3.4)는 project 없이 부를 수 있다. 이때는 활성 사용자만 확인하고 남의 실행은 executor가 404로 막는다.
- SSE는 같은 헤더로 연결하고 연결 시점에만 확인한다. 최대 연결 시간 1시간.

### 3.3 외부 호출자 key 발급

- SSO admin 전용 API·화면. 테이블 `api_clients`: `id`, `name`, `tenant`, `key_prefix`, `key_sha256`, `status`(`active`·`revoked`. 옛 `pending`은 마이그레이션 0006에서 `active`로 바뀜), `created_by`, `created_at`, `revoked_at`, `last_used_at`.
- key는 32바이트 이상 무작위 + 접두어 `pas_live_…`(dev `pas_dev_…`). 원문은 발급 응답에서 한 번만 보여 주고 SHA-256 해시만 저장. 비교는 `hmac.compare_digest`.
- `tenant`는 관리자가 반드시 정한다. executor `TENANT_ID_PATTERN`, 예약어 `dlq`·`work`. 우리 tenant(`pr-agentic-service`)는 `own_tenant: true`를 함께 줄 때만 발급한다.
- `kind`: `standard`(일반키, 기본값) 또는 `master`(마스터키) (2026-11-08, 마이그레이션 0008). 게이트웨이 조회 범위만 다르다(3.5). 그 전에 발급한 key는 `standard`다.
- **tenant 승인은 우리만 한다** (2026-11-01). executor와 pr-batch는 우리 key에 `allowed_tenants: ["*"]`를 주므로, 발급한 key는 바로 `active`이고 두 서비스의 설정 변경·재배포가 없다. 그만큼 게이트웨이(3.4·3.5)가 tenant의 유일한 경계이고, `EXECUTOR_API_KEY`·`BATCH_API_KEY`는 모든 tenant 권한을 가진 비밀이다(stg·prd는 배포 Secret으로만 주입).
- tenant를 끊을 때는 그 tenant의 key를 한 번에 폐기한다: `POST /admin/api-clients/tenants/{tenant}/revoke`.
- key를 잃어버리면 재발급한다: `POST /admin/api-clients/{id}/reissue`(2026-11-08). 같은 행의 `key_prefix`·`key_sha256`만 새 key로 바꾸고 이름·tenant·종류는 그대로 둔다. 이전 key는 즉시 거부되고(다른 pod는 캐시 만료까지 최대 `api_client_cache_seconds`), 유예 기간은 없다. 폐기된 key는 재발급하지 않는다(409).
- 폐기는 `revoked`로 즉시 반영(검증 캐시 최대 60초). key 경로 요청은 감사 로그에 client, user_id, 메서드, 경로, 결과 코드를 남긴다.

### 3.4 게이트웨이

| 경로 | 대상 | 규칙 |
| --- | --- | --- |
| `/api/v1/batch/{path}` (기존 `batch_gateway`) | pr-batch | `with_tenant`(본문 `tenant_id` 주입) 제거. pr-batch는 본문 `tenant_id`를 422로 거부함 |
| `/api/v1/executor/{path}` (신규, 필수) | executor | 3.5 참고 |

- 호출자의 tenant를 `X-Tenant-Id`로 붙인다. SSO 사용자는 `pr-agentic-service`.
- pr-batch에는 **모든 호출에** `X-Tenant-Id`를 보낸다(`GET /runtimes` 제외). pr-batch는 스크립트·배치를 (tenant, 사용자)로 찾으므로, 스크립트 등록·배치 등록·이후 조회와 변경이 모두 같은 tenant를 말해야 한다. 빠뜨리면 key의 기본 tenant에서 찾아 404가 될 수 있다. `scripts/from-notebook`, 스크립트 화면도 호출자의 tenant를 붙인다(SSO 사용자는 우리 tenant, key 호출자는 key의 tenant). 그래야 외부 tenant key가 from-notebook으로 올린 스크립트로 같은 tenant에 배치를 등록할 수 있다. `disable-by-owner`만 예외로 `X-Tenant-Id`를 보내지 않는다. 그러면 pr-batch가 우리 key가 쓸 수 있는 모든 tenant(`["*"]`)에서 그 사번의 배치를 끈다.
- `X-Project-Id`는 배치 등록 때만 의미가 있다. pr-batch는 project를 바꿀 수 없으므로 우리 화면에서도 배치의 프로젝트 이동은 "새 배치 만들기"로 안내한다.

### 3.5 executor 게이트웨이 상세 (필수 범위)

외부 진입점을 우리로 고정했으므로, 외부 호출자가 executor를 쓰는 유일한 길이다. 이번 범위에 반드시 포함한다.

**호출 방식**

- 경로: `/api/v1/executor/{path}` → executor `/api/v1/{path}`로 그대로 전달한다. 메서드·쿼리·본문·응답(상태 코드, 본문, `Content-Type`, 스트리밍 응답)을 바꾸지 않는다.
- 인증: **key 경로만** 받는다. SSO 쿠키 요청은 403(우리 화면은 내부 `ExecutorClient`를 쓴다).
- 우리가 붙이는 헤더: `X-Api-Key: EXECUTOR_API_KEY`, `X-User-Id`(검증한 값), `X-Tenant-Id`(호출자 tenant). 호출자가 보낸 `X-Api-Key`·`X-Tenant-Id`·`Authorization`·`Cookie`는 버린다.
- `X-Project-Id`·`X-Session-Id`
  - 호출자 tenant가 `pr-agentic-service`이면 우리 프로젝트·세션이므로 멤버십·소유를 우리 DB로 확인한다(아니면 404).
  - 외부 tenant이면 **그 호출자가 정한 값**으로 보고 확인 없이 형식(2장)만 검사해 넘긴다. executor 작업 공간이 `tenants/{tenant}/…` 아래라 우리 프로젝트와 섞이지 않는다.
- 본문은 그대로 넘긴다. `context`·`tenant_id`가 들어 있으면 executor가 422로 거부한다. 멱등키(`idempotency_key`)도 호출자 값 그대로다.
- `X-User-Id`는 key 종류와 관계없이 **모든 호출에 필수**다(없으면 우리가 400 `INVALID_IDENTITY`). "누가 호출했나"를 남기는 값이다 (2026-11-08).
- 조회(GET)의 범위는 key 종류가 정한다 (`deps.gateway_scope`).
  - 일반키: `X-User-Id`를 그대로 executor에 넘긴다(그 사용자 것만). 쿼리 `user_id`는 빼고 넘기며, `X-User-Id`와 다르면 우리가 403 `FORBIDDEN`.
  - 마스터키: `X-User-Id`를 빼고 넘긴다(tenant 전체 시스템 조회). 쿼리 `user_id`가 있으면 소문자로 바꿔 필터로 넘긴다(executor가 tenant 전체 조회를 그 사용자로 거른다).
- 쓰기는 두 종류 모두 `X-User-Id`를 넘긴다. 쿼리 `user_id`·`tenant_id`는 넘기지 않는다.
- 배치 게이트웨이(3.4)도 같은 규칙이다. pr-batch는 `X-User-Id` 없는 조회와 쿼리 `user_id` 필터를 받아야 한다(pr-batch 변경 요청).
- 타임아웃은 `EXECUTOR_TIMEOUT`을 따르고, executor 연결 실패는 502, 타임아웃은 504로 돌려준다.

**허용 경로** (그 외는 우리가 404)

| 메서드 | executor 경로 |
| --- | --- |
| POST | `/executions` |
| GET | `/executions` |
| GET | `/executions/{id}`, `/executions/{id}/result` |
| POST | `/executions/{id}/operations`, `/finalize`, `/cancel`, `/retry` |
| GET | `/executions/{id}/operations`, `/operations/{op}`, `/operations/{op}/result`, `/operations/{op}/steps` |
| GET | `/executions/{id}/steps`, `/steps/{step}` |
| GET | `/executions/{id}/events` |
| GET | `/executions/{id}/notebook`, `/notebook/cells/{n}` |
| GET·POST | `/executions/{id}/artifacts` |
| GET | `/artifacts/{artifact_id}`, `/artifacts/{artifact_id}/content` |

**막는 경로**: `/runtime-pools`, `/runtime-targets*`, `/maintenance*`(admin 전용 운영 API), `/executions/{id}/diagnostics`(내부 진단 정보), `/executions/{id}/attempts*`(재시도 이력, 관리자 화면 전용).

**이벤트**: 게이트웨이는 이벤트를 중계하지 않는다. 외부 호출자는 `executor.events.<tenant>`를 직접 읽거나 `GET /executions/{id}`·`/events`로 폴링한다.

**감사 로그**: 쓰기 요청마다 client, tenant, user_id, 메서드, executor 경로, `execution_id`, 결과 코드.

**테스트**

- 허용 경로는 executor 응답이 그대로 오고, 막는 경로·목록에 없는 경로는 404.
- 호출자가 보낸 `X-Tenant-Id`·`X-Api-Key`는 무시되고 호출자 tenant·우리 key로 바뀐다.
- 외부 tenant의 `X-Project-Id`는 확인 없이 전달, `pr-agentic-service` tenant의 남의 프로젝트는 404.
- SSO 쿠키 요청 403. 아티팩트 content 다운로드가 스트리밍으로 전달된다.

## 4. 호출하는 쪽

### 4.1 공통 헤더 모듈

pr-batch·executor 호출의 헤더를 한 곳(`src/dtest/core/service_headers.py` 가칭)에서 만든다.

```python
identity_headers(
    api_key, user_id=None, project_id=None, session_id=None, tenant_id=None
)
```

### 4.2 pr-batch 호출 (`src/dtest/api_service/routers/batch.py`)

- 제거: `_batch_token()`, `_private_key()`, `Authorization: Bearer`, `sets_tenant`/`with_tenant`, 설정 `BATCH_JWT_*`, `keys/`, Dockerfile `COPY keys`.
- 추가: `X-Api-Key: BATCH_API_KEY`, `X-User-Id`, `X-Tenant-Id`(모든 호출), (등록 때) `X-Project-Id`.
- `GET /runtimes`는 key만으로 부른다(pr-batch가 자기 설정 `BATCH_RUNTIMES`로 응답).

### 4.3 executor 호출 (`src/dtest/core/executor/client.py`)

- 모든 메서드가 신원(`Identity(user_id, project_id, session_id, tenant)` 또는 시스템 호출)을 받는다. 본문 `context`·`tenant_id`(제출)와 조회 파라미터 `user_id`·`tenant_id`를 **지운다**. executor는 이 필드를 422로 거부한다.
- 사용자 호출: 에이전트 도구(`agent/tools/analysis.py`, `agent/tools/batch.py`), `agent/reporter.py`, `api_service/services/access.py`, 누락 이벤트 복구(`worker/executor_events.py` `MissedEventRecovery`)는 run·세션의 사용자로 부른다.
- 시스템 호출(`X-User-Id` 없음, GET만, 실효 tenant 범위):
  - 배치 리포트 누락 복구 `worker/batch_reports.py` `_recover`: `executions(tenant_id=…)` 필터를 빼고 `trigger_type`·`status`만 보낸다. 범위는 key의 tenant가 정한다.
  - 배치 리포트 처리 시 실행 재조회(5장).

### 4.4 사용자 비활성화

관리자가 사용자를 비활성화하면 pr-batch를 부른다. 실패하면 재시도 큐에 넣는다(멱등).

```
POST /batches:disable-by-owner
X-Api-Key: BATCH_API_KEY
{"owner_id": "<users.id>", "reason": "USER_DEACTIVATED"}
```

다시 활성화해도 배치는 되살리지 않는다(owner가 직접 켬). 우리 화면은 `disabled_reason=USER_DEACTIVATED`를 표시하고, 그 배치의 수동 실행 409(`OWNER_DEACTIVATED`)를 안내 문구로 바꾼다.

## 5. 이벤트 소비

Redis ACL은 쓰지 않는다(운영 Redis에서 불가). 그래서 **이벤트는 위조될 수 있다고 보고 알림으로만 쓴다.**

- 우리 tenant 스트림 `executor.events.pr-agentic-service`만 읽는다. 공유 스트림 `executor.events`는 없어지므로 구독하지 않는다.
- 대화형 실행: `execution_id`로 우리 `runs`를 찾고, 없으면 경고 로그 후 버린다. 있으면 executor API로 상태·결과를 다시 읽어 재개 값으로 쓴다(payload를 재개 값으로 쓰지 않음).
- **배치 실행**: pr-batch가 제출한 실행이라 우리 DB에 없다. "DB에 없으면 버림" 규칙을 그대로 적용하면 리포트가 하나도 안 만들어지므로, 이 경우만 **executor 시스템 조회 `GET /executions/{id}`로 확인**한다. 우리 key의 tenant로 범위가 좁혀지므로 404가 아니면 우리 tenant의 실행이다. trigger가 `BATCH`이고 상태가 `SUCCEEDED`일 때만, 그 응답의 `context`로 owner를 정해 리포트 작업을 만든다.

## 6. 남는 위험과 우리 쪽 조치

| 위험 | 조치 |
| --- | --- |
| 우리 SSO 세션 위조. executor와 같은 Redis를 쓰는 사람은 우리 세션 키(`<namespace>:auth:*`)를 직접 쓸 수 있다 | **알고 가는 위험으로 둔다**(2026-10-29 결정). Redis는 지금처럼 하나의 `REDIS_URL`을 쓴다 |
| 이벤트 위조 | 5장대로 알림으로만 쓰고 executor API로 확정 |
| JupyterLab | 현행 유지(범위 밖). 노트북 링크(`notebook_links.py`)도 그대로 |
| key가 든 레포 = 권한 | 레포 접근 권한을 필요한 사람으로 좁힌다 |

## 7. 설정과 기동 검사

```yaml
BATCH_API_KEY: "bat_live_…"
EXECUTOR_API_KEY: "exe_live_…"
REDIS_URL: "redis://…"              # 지금과 같음 (세션·큐·executor 이벤트)
```

- **key 방식만 있다** (2026-11-01): 헤더 모드(`AUTH_MODE: header`, `SERVICE_KEYS_ENABLED: false`)는 코드에서 삭제했다. 들어오는 쪽은 언제나 `X-Api-Key`, 나가는 쪽도 언제나 우리 key를 보낸다. executor·pr-batch도 헤더 모드를 삭제한다. 옛 설정 키가 남아 있어도 무시된다.
- `APP_ENV`가 있으면(dev·stg·prd) `BATCH_API_KEY`·`EXECUTOR_API_KEY`가 비면 기동 거부. 설정 어디에든 템플릿 값(`<...>`, `REPLACE`)이 남아 있거나, `SSO_ADAPTER: idp`인데 `SSO_ALLOWED_ORIGINS`가 비어 있어도 기동 거부. 로컬은 executor compose의 로컬 key를 쓴다(`docker-compose.yml`, `.env.example`).
- 로그 마스킹: `X-Api-Key`, `pas_*`·`exe_*`·`bat_*` 패턴을 접근·오류·httpx 로그에서 지운다.

## 8. 테스트

- pr-batch·executor 호출에 key와 헤더가 붙고, 본문에 `context`·`tenant_id`가 없다. 조회에 `user_id`·`tenant_id` 파라미터가 없다.
- 브라우저·외부 호출자가 보낸 `X-*` 헤더가 그대로 전달되지 않는다.
- key 경로: 모르는 key 401, `revoked` key 401, `X-User-Id` 없음·형식 오류 400, 미등록·비활성 사용자 403, 관리자 API 403, 경로와 다른 `X-Project-Id` 400, 멤버가 아닌 프로젝트 404.
- 쿠키 경로는 기존과 같고, 쿠키와 key가 함께 오면 쿠키로 판정한다.
- 게이트웨이: 외부 호출자는 그 tenant로, SSO 사용자는 `pr-agentic-service`로 넘어간다. pr-batch PATCH에는 `X-Tenant-Id`가 없다. executor 운영 경로는 404.
- 이벤트: DB에 없는 대화형 `execution_id`는 버린다. 배치 이벤트는 executor 재조회로 확인한 경우에만 리포트를 만들고, payload의 `context`를 위조해도 owner는 재조회 값이다.
- 사용자 비활성화 시 `disable-by-owner`가 호출되고, 실패하면 재시도한다.
- 기동: `APP_ENV` 있음(dev·stg·prd) + key 없음·템플릿 값·빈 `SSO_ALLOWED_ORIGINS`면 실패.

## 9. 배포

세 서비스를 같은 시점에 배포한다. 배포 사이의 호출 실패는 허용한다.

- 개발 단계라 하위호환·데이터 이관은 하지 않는다. Executor DB·공유 PV, pr-batch DB가 초기화되므로 우리 DB도 필요하면 같이 초기화한다(이전 실행을 가리키는 run·리포트·링크는 정리하지 않음).
- 배포 전 확인: 세 서비스 `AUTH_CLIENTS`에 서로의 key 해시, executor·pr-batch의 우리 key 항목이 `allowed_tenants: ["*"]`인지(executor는 pr-batch key 항목도).

## 10. 작업량

| 작업 | 규모 |
| --- | --- |
| 공통 헤더, pr-batch 전환, JWT·`with_tenant` 제거, `disable-by-owner` | 1.5일 |
| ExecutorClient 신원 전달, 본문·파라미터 제거, 시스템 호출 | 1.5~2일 |
| 이벤트 소비(재조회, 배치 확인) | 0.5일 |
| key 입구, `api_clients`, 발급 API, 감사 로그 | 2일 |
| executor 게이트웨이 (필수, 3.5) | 2~3일 |
| 테스트·설정 | 1일 |
| **합계** | **약 8.5~10일** |

개발 단계라 하위호환·이관·데이터 정리 작업은 없다.

## 11. 구현 메모 (2026-10-29)

스펙과 다르게 또는 더 구체적으로 정한 부분입니다.

- **tenant 값**: 우리 tenant는 설정 `EXECUTOR_TENANT_ID`(`dtest-agent-service`, 2026-11-01)입니다. 이 문서의 `pr-agentic-service`는 그 값을 가리킵니다. executor·pr-batch의 우리 key 항목 `tenant`도 같은 이름이어야 합니다.
- **executor 게이트웨이와 브라우저**: `/api/v1/executor/{path}`는 key 호출자의 입구이면서, 기존처럼 브라우저(SSO)의 조회 중계도 계속 맡습니다(실행 이력·시스템 화면). 쿠키 요청은 403이 아니라 기존 규칙(멤버십 확인 후 시스템 조회, 관리자 경로)으로 처리합니다. 쓰기와 `/artifacts/*`는 key 호출자만 씁니다.
- **runtime·maintenance**: executor의 admin 전용 API라 운영 key `EXECUTOR_ADMIN_API_KEY`로 부릅니다. `EXECUTOR_API_KEY`는 있는데 운영 key가 비어 있으면 시스템 화면의 그 탭은 503 `EXECUTOR_ADMIN_KEY_MISSING`입니다. key 없이 부르는 경우는 없습니다.
- **tenant 헤더**: 우리 executor 호출은 모두 `X-Tenant-Id: EXECUTOR_TENANT_ID`를 붙입니다(운영 API 제외). 범위가 key의 기본 tenant에 기대지 않게 하기 위해서입니다. 우리 relay key는 `allowed_tenants: ["*"]`라 따로 맞출 것이 없습니다.
- **관리자 실행 목록의 사용자 필터**: executor가 `user_id` 파라미터를 받지 않으므로 그 값을 `X-User-Id`로 바꿔 보냅니다.
- **비활성화 재시도**: 사용자 비활성화 때 바로 `disable-by-owner`를 부르고, 실패하면 `users.batches_disable_pending`이 남아 워커가 5분마다 다시 부릅니다.
- **key 발급 상태** (2026-11-01 변경): 모든 키는 발급하면 바로 `active`입니다. 활성화 단계(`/activate`)는 없앴습니다. 접두어는 `pas_live_`(stg·prd)·`pas_dev_`(local·dev).
- **헤더 모드 삭제** (2026-11-01 변경): 로컬을 포함한 모든 환경이 key 방식만 씁니다. `AUTH_MODE`·`SERVICE_KEYS_ENABLED` 설정은 없어졌습니다(남아 있어도 무시).
- **tenant 폐기와 배치** (2026-11-01): 다른 tenant의 마지막 active key가 폐기되면(개별 폐기나 `POST /admin/api-clients/tenants/{tenant}/revoke`) pr-batch `POST /api/v1/batches:disable-by-tenant`(`X-Tenant-Id`, `{"reason": "TENANT_REVOKED"}`)를 부릅니다. 실패하면 `api_clients.batches_disable_pending`이 남고 워커가 5분마다 다시 부릅니다(멱등). 우리 tenant는 대상이 아닙니다.
- **비활성 사번은 다른 tenant 키로도 막음** (2026-11-01): executor·배치 게이트웨이에서 다른 tenant 키가 보낸 `X-User-Id`가 우리가 비활성화한 사용자의 사번이면 403입니다. 우리 사용자 목록에 없는 사번은 그대로 통과합니다.
- **X-User-Id 범위** (2026-10-29 결정): 우리 API와 우리 tenant 키는 우리 활성 사용자만 받고, `users.id` 또는 사번을 받아 `users.id`로 바꿔 넘깁니다. 다른 tenant 키가 executor·배치 게이트웨이를 부를 때는 형식만 확인하고 받은 값을 그대로 넘깁니다(그 tenant 공간 안의 사용자).
- **이벤트 확인**: wake 이벤트(`operation_completed`, `completed`)는 executor 타임라인에서 같은 `event_id`를 찾아 그 값으로 씁니다. 못 찾으면 버립니다. 배치 리포트는 `GET /executions/{id}`(시스템 조회)로 상태·trigger·owner를 정합니다.
- **외부 tenant 배치의 리포트** (2026-11-01): 외부 tenant로 등록된 배치의 실행 이벤트는 `executor.events.<그 tenant>`로 가고, 우리는 우리 tenant 스트림만 읽습니다. 누락 복구(`BatchReportRecovery`)도 우리 key의 기본 tenant만 조회합니다. 그래서 배치 리포트는 우리 tenant 배치에만 만들어지고, 외부 tenant 배치는 리포트 대상이 아닙니다. 외부 호출자는 실행 결과를 executor 게이트웨이로 조회합니다.
- **관리자의 tenant 전체 배치 읽기** (2026-12-02): `GET /api/v1/admin/batch/{path}`는 관리자 SSO 로그인만 쓰는 읽기 전용 API입니다(key 호출과 일반 사용자는 403). 쿼리 `tenant_id`로 tenant 하나를 고르고(생략하면 우리 tenant), pr-batch에는 `X-Tenant-Id`만 붙이고 `X-User-Id` 없이 보내 그 tenant 모든 사용자의 것을 읽습니다. 받는 경로는 게이트웨이의 GET 중 `batches`, `batches/{id}`, `batches/{id}/runs`, `batches/{id}/runs/{id}`, `batches/{id}/skipped-windows`, `scripts` 이하이고(`runtimes` 제외), 그 밖은 404입니다. 목록의 `user_id` 쿼리는 pr-batch의 사용자 필터로 넘기고, `limit`·`cursor`·`script_id`는 그대로 넘깁니다. pr-batch 읽기는 호출 한 번에 tenant 하나라서 전체 tenant를 한 목록으로 보지는 못합니다. 쓰기(켜기·끄기·실행·취소)는 pr-batch가 소유자 이름으로만 받으므로 이 API에 없습니다. 화면은 배치 > "전체 배치 · 관리자" 탭이고, 스크립트 노트북은 `/view/batch-scripts/{id}/versions/{id}?tenant_id=`(관리자만 적용, 빈 값은 우리 tenant)로 엽니다. 상태·이름 필터는 불러온 목록을 화면에서 거릅니다(pr-batch에 그 필터가 없음).
- **pr-batch PATCH의 다른 tenant**: pr-batch는 배치를 (tenant, 사용자)로 찾으므로, 저장된 tenant와 다른 tenant로 부르면 403이 아니라 404입니다(존재 여부를 드러내지 않음).
- **사용자 = SSO 사번** (2026-11-01, 세 서비스 공통): 새 사용자의 `users.id`는 소문자 사번입니다(`api_service/users.py` `user_id_of`). 그래서 executor·pr-batch에 보내는 `X-User-Id`, 배치 owner, `disable-by-owner`의 `owner_id`, executor 작업 공간 `tenants/{tenant}/users/{사번}/…`이 모두 사번입니다. tenant가 달라도 사번이 같으면 같은 사람이고, 이 원칙은 비활성화에만 씁니다. 데이터 접근은 지금처럼 (tenant, 사번)으로 격리됩니다. `users.id`(36자)와 `X-User-Id` 형식에 맞지 않는 사번은 로그인을 거부합니다(403). 이전에 만들어진 사용자는 uuid가 남으므로 통합테스트 전 DB 리셋과 함께 전환합니다.
- **외부 tenant의 사번 검증**: 외부 tenant key의 `X-User-Id`는 형식을 검사하고, `EMPLOYEE_ID_PATTERN`(정규식, 소문자 전체 일치)을 설정하면 그 패턴도 검사합니다. `SERVICE_USER_PREFIX`(`svc-`)로 시작하는 값은 시스템 계정이라 패턴 검사를 건너뜁니다. 외부 tenant에 key를 발급할 때 "X-User-Id = SSO 사번"을 약속받습니다.

## 12. 변경: key는 한 사람 것 (2026-12-03, 보안조치)

보안 점검에서 "`X-User-Id`를 검증 없이 호출자 신원으로 쓴다"는 지적을 받아, key 경로의 신원 규칙을 바꿨습니다. **이 장이 2장, 3.1, 3.3, 3.5와 11장의 `X-User-Id` 설명보다 우선합니다.** 서비스 오픈 전이라 하위호환은 두지 않습니다.

**무엇이 문제였나**

- key는 "어느 서비스(tenant)인가"만 증명했고, 사용자는 호출자가 보낸 `X-User-Id`가 전부였습니다.
- 우리 자체 API(`current_user`)는 key의 tenant를 보지 않았습니다. 사번이 세 서비스 공통이라, 다른 tenant key에 우리 직원 사번을 넣으면 그 사람의 프로젝트·세션·메모리가 열렸습니다.
- 일반키의 "자기 것만 조회"도 기준이 호출자가 고른 헤더였습니다.

**바뀐 규칙** (`src/api_service/deps.py` `key_identity`)

| 항목 | 규칙 |
| --- | --- |
| 소유자 | `api_clients.owner_user_id`(마이그레이션 0009). 발급할 때 관리자가 정합니다(`POST /admin/api-clients`의 `user_id`, 필수). 우리 tenant는 활성 사용자여야 하고 `users.id`로 저장합니다. 다른 tenant는 사번(설정 시 `EMPLOYEE_ID_PATTERN`) 또는 `svc-…`이고, 우리가 비활성화한 사번에는 발급하지 않습니다 |
| 신원 | 언제나 key의 소유자입니다. 들어오는 `X-User-Id` 헤더는 없앴습니다(2026-12-03, 읽지 않으므로 보내도 소유자로 동작하고 OpenAPI에도 없습니다) |
| 소유자 없는 key | 2026-12-03 이전에 발급한 key는 401 `INVALID_API_KEY`입니다. 재발급도 409이고, 소유자를 정해 새로 발급합니다 |
| 우리 자체 API | 우리 tenant key만 받습니다. 다른 tenant key는 소유자가 누구든 403 `FORBIDDEN`입니다. 누구의 것도 아닌 조회(`/models`, `/catalog`)만 예외입니다 |
| 게이트웨이 | 모든 tenant의 key가 씁니다. executor·pr-batch에는 소유자를 `X-User-Id`로 넘깁니다 |
| 일반키 | 조회는 소유자 것만. 쿼리 `user_id`가 소유자와 다르면 403 |
| 마스터키 | 조회는 그 key의 tenant 전체(`X-User-Id` 없이 넘기고 `user_id`는 필터). 다른 tenant는 보지 못합니다. 쓰기는 소유자 이름으로만 합니다 |
| 마스터키의 취소 | 예외 하나: `POST /executor/executions/{id}/cancel`은 같은 tenant의 다른 사용자 실행에도 됩니다(`routers/executor.py` `_master_cancel`). executor가 실행 주인의 취소만 받으므로 그 주인 이름으로 넘기고, 우리 tenant면 그 실행을 기다리던 채팅 턴을 먼저 취소합니다. 로그 `executor_master_cancel`에 key 이름, 소유자, 실행 주인이 남습니다 |
| 관리자 API | 그대로 key로는 403(`This API needs an SSO login.`)입니다. 테스트로 고정했습니다 |
| 감사 로그 | `api_client_request`의 `user`는 key의 소유자입니다. 발급·재발급 로그(`api_client_issued`, `api_client_reissued`)에 종류와 소유자를 남깁니다 |

**executor·pr-batch**: 바뀌는 것이 없습니다. 호출자에게서 `X-User-Id`를 받지 않게 됐지만, 우리가 executor·pr-batch로 넘기는 `X-User-Id`는 그대로 있고 값이 "호출자가 보낸 값"에서 "key의 소유자"로 바뀌었을 뿐이고, 헤더와 형식은 같습니다.

**호출자가 바꿀 것**: 사용자 여러 명을 한 key로 대신하던 호출자는 사용자마다 key를 발급받아야 합니다. 부하 테스트(`locust/`)도 사번마다 key를 씁니다.

**남는 위험**: 우리 tenant 마스터키는 우리 사용자 전원의 실행을 조회·취소할 수 있습니다. 발급은 SSO 관리자만 하고, 필요한 사람에게만 줍니다. key 만료일은 아직 없습니다.

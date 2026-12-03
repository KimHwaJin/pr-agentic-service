# 내부망(gaia 템플릿) 반영

내부망은 사내 코드 템플릿(gaia) 구조를 따라야 합니다. 이 브랜치(`internal/gaia`)는 그 구조에 맞춘 버전이고, `main`은 기존 구조를 유지합니다. 두 버전을 나란히 작업합니다.

## 템플릿과 만나는 곳

| 템플릿 파일 | 이 서비스가 하는 일 |
| --- | --- |
| `app.py` | `GaiaService()` 다음, `main()` 전에 `attach(gaia_service.app)` 한 줄. 레포의 `app.py`가 그 형태 그대로입니다 |
| `src/router.py` | `users` 예제 include만 지웁니다. 우리 라우터는 `attach`가 붙입니다 |
| `src/workflows/dtest/analyst.py` | gaia workflow로 쓸 graph를 내보내는 두 줄(아래 "gaia 채팅에서 쓰기") |
| `src/server.py`, `src/config.py`, `src/gaia/`, `src/common/`, `src/lib/`, `src/routers/` | 손대지 않음 |
| `config.yml`, `config.{dev,stg,prd}.yml`, `logger.yml` | 우리 설정 그대로. 템플릿 고정값 `PORT`, `PROJECT_NAME`, `SERVICE_NAME`만 추가 |

서비스 코드는 전부 `src/dtest/`에 있습니다. 내부망 레포에는 `src/dtest/`, `src/workflows/dtest/`, `app.py`(또는 템플릿 `app.py`에 위 한 줄), `tests/`, `scripts/`, `deploy/`, `docs/`, `Dockerfile`, `pyproject.toml`, `uv.lock`, 설정 yml을 가져갑니다.

## 시작과 종료

`GaiaService.main()`은 앱의 lifespan을 자기 것으로 바꾸므로 lifespan이나 startup 훅은 쓸 수 없습니다. `attach`는 ASGI 미들웨어 `DtestLifespan`을 붙여, uvicorn의 lifespan 메시지를 먼저 받아 DB/Redis 연결과 worker를 띄우고(종료 때는 반대로) 메시지를 gaia 쪽으로 넘깁니다(`src/dtest/entry.py`).

- uvicorn은 startup이 끝나야 포트를 열기 때문에 `/api/admin/appReady`(gaia 제공)는 우리 준비가 끝난 뒤에야 응답합니다. k8s readiness probe는 이 경로를 씁니다.
- liveness probe는 우리 `/api/v1/healthz`입니다(`attach`가 붙임, 로그인 없음). 실행 스케줄러 같은 백그라운드 루프가 하나라도 죽으면 503을 줘서 Pod가 재시작됩니다. appReady는 이 루프들을 모릅니다.
- 우리 startup이 실패하면 `lifespan.startup.failed`를 보내 프로세스가 종료됩니다(재시작은 k8s가 함). 그냥 예외를 던지면 uvicorn이 "lifespan 미지원"으로 보고 서비스 없이 떠 버리기 때문입니다.
- `RUN_MODE=all | api | worker`는 그대로입니다.

## 앱을 함께 쓰는 부분

- 경로: 우리는 `/api/v1/...`, `/view/artifacts/{id}`, `/dev`(local/dev만). gaia는 `/workflows`, `/{workflow}/gaia/completion`, `/{workflow}/api/completion`, `/api/common/...`, `/api/admin/appReady`. 겹치지 않습니다.
- 우리 것은 우리 경로(`/api/v1/`, `/view/`, `/dev/`)에만 걸립니다(`src/dtest/api_service/paths.py`). 인증, CSRF, API 키는 우리 라우터의 의존성이고, 앱 전체에 붙이는 미들웨어(`X-Request-ID`, 요청 크기 제한 413, CORS, 감사 로그)는 `OwnPaths`로 감싸 gaia 경로 요청은 그대로 지나갑니다. 에러 응답 형식도 우리 경로에만 쓰고, 다른 경로는 원래 핸들러(gaia가 등록한 것 또는 FastAPI 기본)를 씁니다(`errors.py`). OpenAPI의 보안 헤더 합치기도 우리 operation만 고칩니다. 예외는 `DOCS_ENABLED=false`일 때 gaia의 `/docs`, `/redoc`, `/openapi.json`도 끄는 것 하나입니다(내부망 규칙).
- CORS: `CORS_ORIGINS`는 우리 경로에만 적용됩니다. 우리 화면이 다른 도메인에서 우리 API를 부를 때만 채우고, gaia 경로의 CORS는 gaia가 맡습니다.
- 로깅: gaia/HCP가 맡습니다. `attach`는 로깅 설정을 하지 않습니다.
- Phoenix: gaia는 자기 워크플로우 파일 안에서만 등록하므로 우리 run은 거기에 잡히지 않습니다. 같은 키 `PHOENIX_ENDPOINT`, `PHOENIX_API_KEY`, `SERVICE_ID`(프로젝트 이름)로 우리가 직접 등록합니다([phoenix-tracing.md](phoenix-tracing.md)).

## gaia 채팅에서 쓰기 (workflow)

`src/workflows/dtest/analyst.py`가 gaia workflow `dtest.analyst`입니다(`/analyst/api/completion`, gaia 화면). 파일은 두 줄이고 구현은 전부 `src/dtest/gaia_bridge/`에 있습니다. API와 agent는 이 다리를 모르고, worker는 가이아 프로젝트인지만 봅니다(아래 격리).

- gaia 메시지 하나가 우리 채팅의 한 턴입니다. `POST /sessions/{id}/runs`와 같은 `create_run`으로 run을 만들고 worker가 실행하며, 다리는 세션 이벤트를 따라가다 run이 끝나면 답을 돌려줍니다. 답 텍스트는 오는 대로 LangGraph custom stream(`str`)으로 흘려 gaia가 바로 보여 줍니다.
- 사용자: gaia `user_id`(SSO 사번)로 우리 사용자를 찾습니다. 우리 서비스에 SSO로 로그인한 적이 없는 사번이면 사용자를 만들지 않고 "먼저 로그인해 주세요"로 답합니다(로그 `gaia_unknown_user`).
- 격리(2026-12-03 보안 조치): gaia가 주는 `user_id`는 우리가 검증할 수 없으므로, gaia로 들어온 대화는 사번만으로는 아무것도 얻지 못하게 막아 둡니다.
  - 프로젝트: 기본 프로젝트가 아니라 사용자별 "가이아" 프로젝트에 세션을 만듭니다. 프로젝트 id는 사용자 id에서 계산한 고정값이라 컬럼이나 마이그레이션이 없습니다(`core/gaia_scope.py`). 처음 쓸 때 만들고, 우리 화면에서 지웠으면 되살립니다.
  - 메모리와 지침: 가이아 프로젝트의 run은 프로젝트 메모리와 프로젝트 지침을 읽지 않고, 메모리 저장·삭제 도구도 없습니다(`RunContext.memory`, worker가 정함). 우리 화면에서 그 프로젝트로 대화해도 같습니다.
  - 세션: gaia `session_id`가 같을 때만 대화가 이어집니다(`gaia_sessions` 테이블, migration 0004). `session_id`가 없거나 사번과 같은 값이면 호출마다 새 세션을 만들고 연결을 남기지 않아 다음 호출에서 찾을 수 없습니다. `trace_id`는 세션으로 쓰지 않습니다. 로그 `gaia_turn`의 `continues`로 이어지는 호출인지 볼 수 있습니다.
  - 이전에 기본 프로젝트에 만들어진 gaia 세션은 지우지 않지만 gaia에서 다시 이어지지 않습니다(같은 `session_id`가 와도 가이아 프로젝트에 새 세션).
  - 본인은 SSO로 우리 화면에 들어와 "가이아" 프로젝트에서 그 대화를 볼 수 있습니다.
  - 남는 것: 남의 사번과 그 사람의 gaia `session_id`를 둘 다 아는 호출은 그 대화를 잇습니다. 남의 사번으로 부른 실행은 그 사번 이름으로 기록됩니다. 둘 다 gaia가 사용자 증명(SSO 토큰이나 서명한 값)을 넘겨 줘야 풀립니다.
- 확인 질문(gaia HITL은 쓰지 않음): 계획 승인은 첫 후보로 자동 승인(필수 입력값이 비면 그 값을 물음), 코드 승인은 승인, 메모리 변경과 워크플로우 저장 제안은 거절합니다. Agent의 질문은 그 질문을 답으로 보내 턴을 끝내고, 다음 gaia 메시지가 그 질문의 답이 됩니다(우리 채팅에서 질문 중에 입력한 글과 같음).
- 결과물: 리포트, 노트북 같은 artifact는 `urls`(`{"name", "url"}`)로 보냅니다. `docs`는 비어 있고 gaia가 주는 모델 이름과 세션 system prompt는 쓰지 않습니다.
- gaia 연결이 끊겨도 run은 worker에서 끝까지 돕니다. 같은 세션에 다음 메시지가 오면, 아직 돌고 있는 run이 있을 때 그 run을 이어서 따라갑니다.
- `src.common.return_node.gaia_return_adapter`로 마지막 노드를 감쌉니다(템플릿 밖에서는 감싸지 않음).

## 사용자가 채울 것

- `pyproject.toml`: HCP 라이브러리와 gaia 기본 requirements를 dependencies에 추가하고 `uv lock`. fastapi, pydantic, uvicorn 버전이 부딪치면 우리 쪽 하한을 낮춥니다. FastAPI는 0.137 미만으로 묶여 있습니다: 0.137부터 include한 라우터가 `.path` 없는 `_IncludedRouter`가 되어 gaia의 Instrumentor(prometheus-fastapi-instrumentator)가 요청마다 `AttributeError`를 냅니다.
- `config.yml`: `PORT`(8080, Dockerfile EXPOSE와 deployment의 containerPort와 같게), `PROJECT_NAME`, `SERVICE_NAME`.
- 이미지 빌드: `docker build --build-arg BASE_IMAGE=<사내 uv + Python 3.11 이미지> --build-arg APP_ENV=prd .`
- SSO: `src/dtest/idp_login.py`의 로그인 페이지·userinfo 주소와 `FIELDS`. 확인 순서는 `docs/specs/sso-check.md`.

## 실행

- 내부망(Windows 개발 PC 포함): 레포 루트에서 `uv run python app.py`
- 사외: `uv run python -m src.dtest.local`(레포 루트에서, 포트 8080 또는 `PORT`) 또는 `docker compose up -d --build`. gaia 없이 일반 FastAPI에 같은 `attach`를 붙이고 `/api/admin/appReady`도 흉내 냅니다.
- Windows 이벤트 루프: psycopg async는 Windows 기본 루프(Proactor)에서 안 돌고, uvicorn 0.36+는 Windows에서 스스로 Proactor를 고릅니다. gaia가 `uvicorn.run()`을 `loop` 인자 없이 부르므로 `attach`가 그 전에 uvicorn의 루프 선택을 Selector로 바꿉니다(`src/dtest/winloop.py`, 다른 OS에서는 아무것도 안 함). uvicorn CLI로 직접 띄울 때는 앱을 읽기 전에 루프가 정해지므로 `--loop asyncio:SelectorEventLoop`을 붙여야 합니다.

## 두 브랜치 같이 가기

- 기능 작업은 어느 쪽에서 해도 됩니다. `main`의 변경은 `git merge main`으로 이 브랜치에 가져옵니다. 파일을 `git mv`로 옮겨 두어 git이 이동을 따라가므로, 대부분 충돌 없이 `src/dtest/` 아래로 들어옵니다.
- 새 파일을 `main`에 만들면 merge 뒤 `src/dtest/` 아래로 옮기고 import를 `src.dtest.`로 고쳐야 합니다. `tests/test_entry.py`의 import 검사가 빠진 곳을 알려 줍니다.
- Python은 이 브랜치만 3.11입니다(내부망 이미지). `main`에서 3.12 전용 문법(`def f[T]()` 같은)을 쓰면 merge 때 고쳐야 합니다.

## gaia 접근 키 검사와 우리 경로

`GAIA_DEPLOYMENT=development`부터 gaia 템플릿의 `AuthMiddleware`(gaia/core.py)가 `accesskey` 헤더 없는 요청에 401 `{"detail": "Access key is required"}`를 줍니다. 우리 경로(`/api/v1/`, `/view/`, `/dev/`)는 SSO와 우리 API 키로 따로 막혀 있고 브라우저의 `/dev/`는 그 키를 보낼 수 없으므로, `mount_api`의 `skip_gaia_auth`가 앱이 미들웨어 스택을 만들 때 그 미들웨어를 우리 경로만 건너뛰게 감쌉니다(`api_service/paths.py`). gaia 템플릿 API(`/api/admin/appReady`, `/{workflow}/api/completion` 등)는 그대로 키를 검사합니다. 기동 로그 `gaia_auth_skipped_on_own_paths`가 찍히면 적용된 것입니다.

`/`는 GET(HEAD)일 때만 우리 경로로 봅니다(SSO 로그인 뒤 브라우저가 돌아오는 곳). 그 밖의 `/` 요청에서는 gaia 키 검사를 건너뛰지 않습니다(`paths._skips`). **다만 gaia 템플릿 자체가 `/`에는 키 검사를 하지 않습니다(2026-12-03 확인).** 그래서 gaia의 A2A JSON-RPC(`POST /`)는 `accesskey` 없이 호출되고, 본문의 `metadata.user_id`는 아무나 넣을 수 있는 값입니다. 이 경로의 보호는 키 검사가 아니라 위 "격리"(가이아 전용 프로젝트, 메모리·지침 미적재, 세션 값 없는 호출은 일회용 대화, 사용자 자동 생성 없음)가 맡습니다.

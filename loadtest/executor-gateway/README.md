# executor 게이트웨이 부하 테스트 (Locust)

우리 서비스의 executor 게이트웨이(`/api/v1/executor/...`)를 거쳐 executor를 호출하는 경로만 재는 도구입니다. 서비스 코드와 따로 떨어져 있고 이미지에 들어가지 않습니다.

- 모든 호출은 `X-Api-Key` 하나로 들어갑니다. 사용자는 그 키의 소유자입니다(`X-User-Id`를 보내지 않음).
- 우리 API(`/users/me`, 세션, 채팅)를 부르지 않으므로 **다른 테넌트 키로도** 돌릴 수 있습니다. LLM은 쓰지 않습니다.
- 대화·분석 턴, 배치까지 섞어 재려면 저장소의 `locust/`를 씁니다(우리 테넌트 키 전용).

## 시나리오

`LOADTEST_SCENARIO`로 고릅니다.

| 값 | 하는 일 | 재는 것 |
| --- | --- | --- |
| `read` (기본) | 끝난 실행을 조회 한 번(상태 60%, 목록 20%, result·steps·events 20%) | 런타임을 쓰지 않는 조회 수용량 |
| `submit` | `pass` 한 줄을 제출하고 202를 받으면 바로 취소 | 제출 경로. 끝나기를 기다리지 않음 |
| `run` | 코드를 제출하고 끝날 때까지 상태를 조회 | 런타임 슬롯까지 포함한 실행 한 건의 시간 |
| `mixed` | 조회 10, 제출 1, 실행 1의 비율 | 실사용에 가까운 혼합 |
| `flow-single` | 분석 20스텝을 SINGLE 실행 하나로 제출하고 끝까지 조회 | 커널 하나에서 스텝이 이어 도는 통상적인 분석 한 건 |
| `flow-multi` | 같은 20스텝을 MULTI 실행으로 5스텝씩 나눠 보내고 finalize | 에이전트처럼 결과를 보고 이어 가는 분석 한 건 |
| `flow` | `flow-single`과 `flow-multi`를 반반 | 두 방식 비교 |

비율을 직접 정하려면 `LOADTEST_READ_WEIGHT`, `LOADTEST_SUBMIT_WEIGHT`, `LOADTEST_RUN_WEIGHT`, `LOADTEST_FLOW_SINGLE_WEIGHT`, `LOADTEST_FLOW_MULTI_WEIGHT`를 줍니다(시나리오보다 우선, 0이면 그 동작을 하지 않음).

`read`와 `mixed`는 조회할 끝난 실행이 필요합니다. 키 소유자의 `SUCCEEDED` 실행이 `LOADTEST_SEED_EXECUTIONS`개보다 적으면 시작할 때 `pass` 실행을 만들어 채웁니다.

## 분석 플로우 (`flow-single`, `flow-multi`)

`run`은 실행마다 커널을 새로 띄우고 한 줄만 돌립니다. 플로우는 커널 하나에서 여러 스텝이 앞 스텝의 변수를 이어 쓰는, 에이전트의 분석 한 건에 가까운 부하입니다.

- **내장 플로우**(`flow_steps.py`)는 20스텝입니다. 커널 안에서 주문 데이터 2만 행을 만들고(시드 고정) 구조 확인, 결측 처리, 기술통계, 파생 컬럼, 필터, 집계, 피벗, 월별·이동평균, 상관, 이상치, 구간화, 조인, 선형 회귀, 요약 출력을 차례로 합니다. 대상 환경에 데이터가 없어도 되고 pandas와 numpy만 있으면 됩니다.
- **`flow-single`**: 20스텝을 operation 하나에 담아 SINGLE 실행으로 제출하고 `SUCCEEDED`까지 조회합니다.
- **`flow-multi`**: MULTI 실행으로 제출합니다. 첫 operation에 5스텝을 보내고, 실행이 `WAITING_FOR_OPERATION`이 되면 `POST /executions/{id}/operations`로 다음 5스텝을 보내기를 되풀이한 뒤 `POST /executions/{id}/finalize`로 끝냅니다. operation 사이에 커널과 변수가 유지됩니다. `LOADTEST_FLOW_THINK_SECONDS`를 주면 operation 사이에 그만큼 쉬어, 에이전트가 결과를 읽는 동안 커널이 잡혀 있는 상황을 만듭니다.
- 스텝 수는 `LOADTEST_FLOW_STEPS`, operation당 스텝 수는 `LOADTEST_FLOW_OPERATION_STEPS`, 데이터 크기는 `LOADTEST_FLOW_ROWS`로 바꿉니다. 20보다 많은 스텝을 주면 분석 스텝(10번째 이후)을 되풀이합니다.
- 직접 만든 코드를 쓰려면 `# %%`로 셀을 나눈 `.py` 파일을 `LOADTEST_FLOW_FILE`로 줍니다. 셀 하나가 스텝 하나입니다.

```bash
# SINGLE 20스텝, 5명으로 2분
LOADTEST_SCENARIO=flow-single locust -f loadtest/executor-gateway/locustfile.py --headless -u 5 -r 5 -t 2m --reset-stats
# MULTI 5스텝씩 4번, operation 사이에 3초씩 쉼
LOADTEST_SCENARIO=flow-multi LOADTEST_FLOW_THINK_SECONDS=3 \
  locust -f loadtest/executor-gateway/locustfile.py --headless -u 5 -r 5 -t 2m --reset-stats
```

가상 사용자 한 명이 커널 하나를 플로우 내내 잡습니다. 사용자 수가 곧 동시에 잡힌 커널 수입니다.

## 준비

1. Python 3.10 이상이 있는 PC에서 설치합니다.
   ```bash
   pip install -r loadtest/executor-gateway/requirements.txt
   ```
2. 키를 발급받습니다(콘솔 **시스템 > API 키**). 키 하나가 한 사람이므로, 여러 사용자로 재려면 사번마다 키를 발급해 여러 개를 줍니다. 가상 사용자 수가 키 수보다 많으면 키를 돌려 씁니다.
3. 주소와 키를 환경 변수로 줍니다. **키 원문은 커밋하지 않습니다.**
   ```bash
   export LOADTEST_HOST="https://<host>"
   export LOADTEST_API_KEY="<키 원문>"
   # 여러 개면: export LOADTEST_API_KEYS="<키1>,<키2>,<키3>"
   ```
   ```powershell
   $env:LOADTEST_HOST = "https://<host>"
   $env:LOADTEST_API_KEY = "<키 원문>"
   ```
   매번 넣기 싫으면 `.env.example`을 같은 폴더의 `.env`로 복사해 적습니다. `.env`와 `keys*.txt`, 결과 파일(`results/`, `*.html`, `*.csv`)은 `.gitignore`로 커밋에서 빠집니다.

## 실행

저장소 루트에서 실행합니다. PowerShell에서는 `export NAME=값` 대신 `$env:NAME = "값"`을 쓰고 경로의 `/`를 그대로 둬도 됩니다.

**1) 한 명으로 먼저 확인** (실패가 0인지)
```bash
LOADTEST_SCENARIO=mixed locust -f loadtest/executor-gateway/locustfile.py --headless -u 1 -t 1m
```

**2) 화면으로 보면서**
```bash
locust -f loadtest/executor-gateway/locustfile.py
```
브라우저에서 `http://localhost:8089`를 열어 사용자 수와 초당 증가 수를 넣고 시작합니다.

**3) 고정 부하로 보고서 남기기** (예: 30명, 초당 5명씩 증가, 5분)
```bash
mkdir -p loadtest/executor-gateway/results
LOADTEST_SCENARIO=read locust -f loadtest/executor-gateway/locustfile.py --headless \
  -u 30 -r 5 -t 5m \
  --html loadtest/executor-gateway/results/read.html --csv loadtest/executor-gateway/results/read
```

**4) 계단식으로 한계 찾기** (`-u`, `-r`, `-t` 없이)
```bash
# 조회 전용: 30초마다 25명씩 150명까지
LOADTEST_SCENARIO=read LOADTEST_STEP_USERS=25 LOADTEST_STEP_SECONDS=30 LOADTEST_MAX_USERS=150 \
  locust -f loadtest/executor-gateway/locustfile.py --headless \
  --csv loadtest/executor-gateway/results/s1 --csv-full-history

# 제출 전용: 30초마다 10명씩 60명까지
LOADTEST_SCENARIO=submit LOADTEST_STEP_USERS=10 LOADTEST_STEP_SECONDS=30 LOADTEST_MAX_USERS=60 \
  locust -f loadtest/executor-gateway/locustfile.py --headless \
  --csv loadtest/executor-gateway/results/s2 --csv-full-history

# 혼합: 실행은 전체 합쳐 동시에 2개까지만, 나머지 차례는 조회
LOADTEST_SCENARIO=mixed LOADTEST_RUN_MAX_ACTIVE=2 LOADTEST_STEP_USERS=10 LOADTEST_STEP_SECONDS=60 LOADTEST_MAX_USERS=50 \
  locust -f loadtest/executor-gateway/locustfile.py --headless \
  --csv loadtest/executor-gateway/results/s3 --csv-full-history
```
`*_stats_history.csv`에 시각별 사용자 수, 응답 시간, 실패 수가 남으므로 어느 단계에서 꺾였는지 볼 수 있습니다.

## 설정 (환경 변수)

값을 읽는 순서는 환경 변수, `.env` 파일, 기본값입니다.

| 이름 | 기본값 | 뜻 |
| --- | --- | --- |
| `LOADTEST_HOST` | (없음, 필수) | 우리 서비스 주소. 명령의 `--host`가 있으면 그쪽이 우선 |
| `LOADTEST_API_KEY` | (없음) | 키 원문 하나 |
| `LOADTEST_API_KEYS` | (없음) | 키 여러 개(쉼표 구분) |
| `LOADTEST_API_KEYS_FILE` | (없음) | 키 파일 경로. 한 줄에 키 하나(`사번,키` 형식도 됨) |
| `LOADTEST_ENV_FILE` | 이 폴더의 `.env`(있으면) | 읽을 설정 파일. 환경 변수로만 줌 |
| `LOADTEST_API_PREFIX` | `/api/v1` | API 경로 앞부분(뒤에 `/executor`가 붙음) |
| `LOADTEST_VERIFY_TLS` | true | 인증서 검증. 사내 인증서를 PC가 믿지 않아 실패할 때만 false |
| `LOADTEST_SCENARIO` | read | `read` / `submit` / `run` / `mixed` |
| `LOADTEST_READ_WEIGHT` / `LOADTEST_SUBMIT_WEIGHT` / `LOADTEST_RUN_WEIGHT` | 시나리오가 정함 | 조회, 제출 후 취소, 실행의 비율 |
| `LOADTEST_FLOW_SINGLE_WEIGHT` / `LOADTEST_FLOW_MULTI_WEIGHT` | 시나리오가 정함 | 분석 플로우 SINGLE, MULTI의 비율 |
| `LOADTEST_FLOW_STEPS` / `LOADTEST_FLOW_OPERATION_STEPS` | 20 / 5 | 플로우의 스텝 수, MULTI에서 operation 하나의 스텝 수 |
| `LOADTEST_FLOW_THINK_SECONDS` | 0 | MULTI에서 다음 operation을 보내기 전에 쉬는 시간(초) |
| `LOADTEST_FLOW_ROWS` | 20000 | 내장 플로우가 만드는 데이터의 행 수 |
| `LOADTEST_FLOW_FILE` | (없음) | 내장 플로우 대신 쓸 코드 파일(`# %%`로 셀을 나눈 `.py`) |
| `LOADTEST_FLOW_WAIT_TIMEOUT_SECONDS` | 600 | MULTI 실행이 다음 operation을 기다리는 시간(30 이상) |
| `LOADTEST_STEP_USERS` / `LOADTEST_STEP_SECONDS` / `LOADTEST_MAX_USERS` | 0 / 30 / 100 | 계단식 부하. `LOADTEST_STEP_USERS`가 0이면 끄고 `-u`, `-r`, `-t`를 따름 |
| `LOADTEST_RUN_CODE` | `print(1 + 1)` | `run`이 실행할 코드(`\n`으로 줄바꿈). 실행 하나가 슬롯을 잡는 시간을 이 코드로 정함 |
| `LOADTEST_RUN_MAX_ACTIVE` | 0 | `run`을 전체 사용자 합쳐 동시에 몇 개까지(0이면 제한 없음). 다 차면 그 차례는 조회를 함 |
| `LOADTEST_RUNTIME_PROFILE` | default | executor 런타임 프로필 |
| `LOADTEST_RUN_PHASES` | true | `run`과 플로우가 성공한 실행의 이벤트를 한 번 읽어 구간별 시간을 `PHASE` 줄로 남김 |
| `LOADTEST_POLL_SECONDS` | 2 | `run`과 플로우의 상태 조회 간격(초). 게이트웨이 가이드의 권장(2~5초)에 맞춘 값. 줄이면 사용자 수 ÷ 간격만큼 조회가 초당 더 가서 executor의 DB 부하가 커지고, 늘리면 `RUN` 줄의 시간이 최대 그만큼 길게 잡힘(`PHASE` 줄은 영향 없음) |
| `LOADTEST_RUN_TIMEOUT_SECONDS` | 300 | `run`의 실행 하나의 제한 시간(초). 넘으면 취소하고 실패 |
| `LOADTEST_FLOW_TIMEOUT_SECONDS` | 1800 | 플로우 한 건 전체의 제한 시간(초). 넘으면 취소하고 실패 |
| `LOADTEST_SEED_EXECUTIONS` | 5 | 조회에 쓸, 키마다 필요한 끝난 실행 수 |
| `LOADTEST_WAIT_MIN_SECONDS` / `LOADTEST_WAIT_MAX_SECONDS` | 0 / 0 | 한 사용자가 동작 하나를 끝내고 다음 동작까지 쉬는 시간(초)의 범위 |
| `LOADTEST_HTTP_TIMEOUT_SECONDS` | 60 | 호출 한 번의 제한 시간(초). 게이트웨이는 30초에 504를 냄 |
| `LOADTEST_PROJECT_ID` | (없음) | 주면 `X-Project-Id`로 보냄. 우리 테넌트 키는 프로젝트 멤버 확인이 더해짐 |
| `LOADTEST_IDEMPOTENCY_PREFIX` | `loadtest-` | 이 테스트가 만드는 실행의 멱등키 앞부분 |

## 결과 읽기

- `POST /executor/executions`의 req/s가 초당 새 실행 수, 응답 시간이 제출 응답 시간입니다.
- 종류가 `RUN`인 `execution (submit to end)` 줄은 제출부터 `SUCCEEDED`까지의 시간입니다. 코드가 도는 시간을 뺀 값이 대기와 준비 시간이고, 사용자 수를 올렸을 때 이 값이 늘기 시작하면 런타임 슬롯이 찬 것입니다. `FAILED`·`CANCELLED`로 끝나거나 제한 시간을 넘으면 실패로 셉니다.
- 종류가 `PHASE`인 줄은 `run`이 성공한 실행 한 건의 시간을 executor가 기록한 이벤트 시각으로 나눈 것입니다. 사용자 수를 올릴 때 어느 줄이 늘어나는지로 병목 구간을 봅니다. 이벤트가 아직 없거나 정리된 구간은 빠집니다.

  | 줄 | 구간 | 들어 있는 것 |
  | --- | --- | --- |
  | `1 wait for runtime` | 실행 생성(`created_at`)부터 `execution.started` | 대기열, 런타임 배정, 커널 준비 |
  | `2 code` | `execution.started`부터 `execution.step_completed` | 코드 실행 |
  | `3 wrap-up` | `execution.step_completed`부터 `execution.operation_completed` | 스텝이 끝난 뒤의 완료 처리 |
  | `4 close` | `execution.operation_completed`부터 `execution.completed` | 실행 종료 처리 |

  네 구간의 합과 `RUN` 줄의 차이는 제출 응답 시간과 상태 조회 간격(최대 `LOADTEST_POLL_SECONDS`)입니다.
- 플로우의 줄은 이름이 `flow single:` 또는 `flow multi:`로 시작합니다.

  | 종류 | 줄 | 뜻 |
  | --- | --- | --- |
  | `RUN` | `whole flow (20 steps, submit to end)` | 제출부터 `SUCCEEDED`까지. MULTI는 operation 사이에 쉰 시간도 들어감 |
  | `RUN` | `flow multi: one operation (5 steps)` | operation 하나를 보낸 뒤 실행이 다음 operation을 기다리게 될 때까지 |
  | `PHASE` | `1 wait for runtime` | 실행 생성부터 `execution.started` |
  | `PHASE` | `2 one step` | 스텝 하나의 시작부터 끝(스텝마다 한 건) |
  | `PHASE` | `3 between steps` | 같은 operation 안에서 스텝이 끝나고 다음 스텝이 시작하기까지 |
  | `PHASE` | `4 operation wrap-up` | operation의 마지막 스텝이 끝나고 `execution.operation_completed`까지 |
  | `PHASE` | `5 wait for next operation` | MULTI만. operation이 끝나고 다음 operation의 첫 스텝이 시작하기까지. 상태 조회 간격(최대 `LOADTEST_POLL_SECONDS`), `LOADTEST_FLOW_THINK_SECONDS`, operation 추가 호출이 들어 있고 나머지가 executor 안의 대기 |
  | `PHASE` | `6 close` | 마지막 operation이 끝나고(MULTI는 finalize를 거쳐) `execution.completed`까지 |

  호출 줄은 뒤에 `(flow single)`, `(flow multi)`가 붙습니다. `POST .../operations`와 `POST .../finalize`는 MULTI에서만 나옵니다.
- `(check)`는 시작할 때 키 확인, `(seed)`는 조회용 실행 준비, `(poll)`은 `run`의 상태 조회, `(phases)`는 구간 시간을 재려는 이벤트 조회입니다. 수용량을 볼 때는 이 줄들을 빼고 봅니다.
- 실패 사유는 끝에 나오는 Error report(화면에서는 Failures 탭)에 상태 코드와 응답 앞부분으로 나옵니다.

화면이나 로그에 `locust.exception.StopUser`가 보이면 시작할 때의 키 확인(`(check)`)이나 조회용 실행 준비(`(seed)`)가 실패해 그 가상 사용자가 멈춘 것입니다. 원인은 Failures 탭과 콘솔의 `[loadtest] check failed` 줄에 나옵니다.

| 상태 | 뜻 |
| --- | --- |
| 401 | 모르는 키, 폐기된 키 |
| 403 | 키 소유자가 비활성 사용자 |
| 404 | `LOADTEST_PROJECT_ID`의 프로젝트 멤버가 아님, 또는 게이트웨이가 열지 않은 경로 |
| 500 | executor 내부 오류(응답 본문은 executor 형식) |
| 502 / 504 | 게이트웨이가 executor에 연결 실패 / 30초 초과 |

실행하는 동안 서비스 쪽에서는 우리 앱과 executor의 CPU, executor 로그의 `Executor Worker full`과 `Runtime admission blocked`, PostgreSQL 연결 수를 함께 봅니다. 2026-11-22 로컬 측정에서는 조회가 초당 약 310건(프로세스 1개의 CPU 한계), 제출이 초당 3~7건(executor 제출 처리)에서 막혔습니다.

## 주의

- **실제 executor와 런타임을 씁니다.** 공유 환경에서는 시간과 강도를 미리 알리고 수행합니다.
- 테스트가 만든 실행은 키의 테넌트에 남습니다. 멱등키가 `loadtest-`로 시작하므로 나중에 구분할 수 있습니다.
- `submit`은 제출 직후 취소하고, `run`은 테스트가 끝날 때 진행 중이던 실행을 취소합니다. 강제로 중단하면(Ctrl+C 두 번) 실행이 남을 수 있습니다.
- 키나 주소가 없으면 이유를 출력하고 시작하지 않습니다.

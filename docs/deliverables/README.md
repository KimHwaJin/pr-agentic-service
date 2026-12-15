# 개발 산출물

문서 본문은 Markdown, 목록과 정의서는 Excel, 그림 원본은 Draw.io입니다. ERD와 Table 정의서는 같은 내용을 PPT로도 둡니다.

| 번호 | 산출물 | 파일 | 그림 원본 |
| --- | --- | --- | --- |
| 1 | 전체 시스템 구성도 | `01-system-architecture.md`, `01-system-architecture.pptx` (PPT 도형, Jupyter 런타임 포함) | `diagrams/01-system-architecture.drawio` |
| 2 | 프로그램 목록 (Agent workflow) | `02-program-list.xlsx` | `diagrams/02-agent-workflow.drawio` |
| 3 | 프로그램 명세서 (Agent Graph) | `03-program-spec.md` | `diagrams/03-agent-graph.drawio` |
| 4 | 논리 ERD | `04-erd-logical.md`, `04-erd-logical.pptx` | `diagrams/04-erd-logical.drawio` |
| 5 | 물리 ERD | `05-erd-physical.md`, `05-erd-physical.pptx` | `diagrams/05-erd-physical.drawio` |
| 6 | Table 정의서 (RDB, Vector 저장소) | `06-table-definition.xlsx`, `06-table-definition.md`, `06-table-definition.pptx` | |
| 7 | 사용자 메뉴얼 | `07-user-manual.pptx` (PPT. API, API 키와 권한, executor와 batch 호출, 관리자 기능, 부록에 화면별 기능). 화면 사용법 원문은 `07-user-manual.md` | `diagrams/07-user-flow.drawio` |
| 8 | 운영자 메뉴얼 | `08-operator-manual.pptx` (공식 양식, PPT). 상세 원문은 `08-operator-manual.md` | `diagrams/08-ops-flow.drawio`, `diagrams/09-ops-sw-interface.drawio` |
| 9 | Redis 정의서 (키, 스트림, 채널) | `09-redis-definition.md`, `09-redis-definition.xlsx` | |

- Table 정의서의 Excel과 Markdown은 batch의 Table 정의서와 같은 양식입니다. 표지, 테이블 목록, 테이블 관계, 그리고 테이블마다 한 장(머리 정보, 컬럼, 제약, 인덱스)으로 되어 있습니다.
- `diagrams/export/`는 그림의 PNG, SVG 미리보기입니다. 문서 본문은 이 PNG를 참조합니다.
- `tools/`는 그림과 Excel을 만든 스크립트입니다. ERD와 Table 정의서는 `tools/source/03-db-physical.md`와 `tools/source/02-db-logical.md`를 읽어 만듭니다(예전 인수인계 문서의 DB 설계서로, 지금의 인수인계 문서는 `docs/handover/02-DB-설계서.md`입니다).
- 전체 시스템 구성도 PPT는 `tools/build_arch_pptx.py`로 만듭니다(`python3 build_arch_pptx.py <출력.pptx>`, python-pptx).
- 운영자 메뉴얼 PPT는 `tools/build_ops_pptx.js`로 만듭니다(pptxgenjs).
- 사용자 메뉴얼 PPT는 `tools/build_user_pptx.js`로 만듭니다(`tools` 폴더에서 `node build_user_pptx.js <출력.pptx>`). 부록 A의 점선 상자는 실제 화면 그림을 넣을 자리입니다.
- ERD와 Table 정의서는 앱 테이블 19개와 LangGraph, Alembic 테이블 7개, 모두 26개 테이블의 컬럼 234개를 빠짐없이 싣습니다. 한글 속성명과 LangGraph 테이블 정의는 `tools/names.py`에 있습니다.
- ERD와 Table 정의서를 다시 만드는 순서(`tools` 폴더에서): `python3 erd.py source/03-db-physical.md <출력 폴더>`로 그림, `python3 gen_md.py`로 04, 05 Markdown, `python3 tabledef.py`로 Table 정의서 Excel과 Markdown(06), `python3 export_json.py` 뒤 `node build_erd_pptx.js logical|physical|tabledef <출력.pptx>`로 PPT.
- 사용자 메뉴얼의 `[화면 그림 n]`은 실제 화면을 찍어 넣을 자리입니다.
- Redis 정의서 엑셀은 `09-redis-definition.md`를 읽어 만듭니다(`tools` 폴더에서 `python3 xls_redis.py ../09-redis-definition.xlsx`).

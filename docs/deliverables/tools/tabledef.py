"""Table 정의서 (06-table-definition.xlsx, 06-table-definition.md).

batch의 Table 정의서와 같은 양식이다: 표지, 테이블 목록, 테이블 관계, 그리고
테이블마다 한 장(머리 정보, 컬럼, 제약, 인덱스).

사용: python3 tabledef.py   (tools 폴더에서. 산출물 폴더의 두 파일을 갱신한다)
"""
import math
import os
import re
import sys
import unicodedata

sys.argv = sys.argv[:1]  # gen_md가 산출물 폴더(../)의 04, 05를 그대로 갱신한다
import gen_md as G

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

D = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..") + os.sep
T, ALL = G.T, G.ALL

SYSTEM = "gaia-api-service (사내 데이터 분석 Agent 서비스)"
VERSION = "0.4"
DATE = "2026-12-15"
REVISION = "0009"
SCHEMA = "public"
AUTO = "(자동 부여)"
HISTORY = [
    ("0.1 / 2026-11-25", "초안 작성 (마이그레이션 0008 기준)"),
    ("0.2 / 2026-11-27", "모든 컬럼에 한글명 추가, LangGraph 체크포인트·store와 alembic_version 테이블의 컬럼 정의 추가"),
    ("0.3 / 2026-12-15", "마이그레이션 0009 반영: api_clients.owner_user_id 컬럼과 ix_api_clients_owner_user_id 인덱스 추가"),
    ("0.4 / 2026-12-15", "batch의 Table 정의서 양식으로 다시 작성: 표지, 테이블 목록, 테이블 관계, 테이블별 시트(컬럼, 제약, 인덱스). 테이블 구조 변경 없음"),
]
META = [
    ("시스템명", SYSTEM),
    ("문서명", "Table 정의서"),
    ("문서 버전", VERSION),
    ("작성일", DATE),
    ("기준 DB revision", f"{REVISION} (Alembic, 0001~{REVISION})"),
    ("DBMS", "PostgreSQL (로컬 검증은 16). vector 확장(pgvector) 필요"),
    ("데이터베이스 / 스키마", f"dev: dtest / prd: dtestprd (DATABASE_URL의 마지막 부분) / 스키마 {SCHEMA}"),
    ("테이블 수", ""),  # filled below
    ("컬럼 수", ""),
    ("VectorDB", "별도 제품 없음. 같은 PostgreSQL의 pgvector를 씁니다 (workflow_query_vectors.embedding)"),
    ("모델 정의", "src/dtest/core/models.py, src/dtest/gaia_bridge/models.py"),
    ("마이그레이션", f"src/dtest/migrations/versions/ (Alembic, 0001~{REVISION})"),
    ("작성 방법", "컬럼·타입·NULL 여부·키·제약·인덱스는 SQLAlchemy 모델과 마이그레이션을 대조해 적었습니다. "
               "LangGraph 테이블은 라이브러리의 setup()이 만드는 정의입니다. 한글 이름과 설명은 DB 설계서와 소스 주석을 근거로 작성했습니다."),
]
LEGEND = [
    ("PK / FK / UQ", "기본키 / 외래키 제약(참조 대상 표기) / 유일 제약에 포함"),
    ("FK (참조)의 (값만)", "FK 제약 없이 값으로만 가리키는 컬럼. DB가 값을 검사하지 않으므로 부모 행이 없을 수 있습니다"),
    ("NN", "NOT NULL. Y면 NULL 불가"),
    ("TIMESTAMPTZ", "TIMESTAMP WITH TIME ZONE. UTC로 저장합니다"),
    ("VARCHAR(36)", "UUID 문자열"),
    ("기본값", "(앱)은 DB 기본값이 아니라 애플리케이션이 넣는 값입니다. DB에 직접 INSERT할 때는 직접 넣어야 합니다"),
    (AUTO, "이름을 지정하지 않아 PostgreSQL이 이름을 붙이는 제약"),
]
LIST_NOTE = ("참고: 1~19는 앱 테이블이고 20~26은 LangGraph 라이브러리와 Alembic이 같은 데이터베이스에 만드는 테이블입니다. "
             "우리 마이그레이션이 만들지 않지만 운영과 백업 대상이라 함께 실었습니다.")
REL_NOTE = ("제약명이 없음인 관계는 FK 제약 없이 값으로만 참조합니다(LEFT JOIN 권장). FK 제약은 핵심 계층(사용자, 프로젝트, 세션, 메시지, run, 워크플로우)에만 있고 "
            "모두 ON DELETE 지정이 없습니다(NO ACTION). 관계 설명의 괄호는 논리 카디널리티(부모 : 자식)입니다. "
            "다른 시스템의 값을 담는 컬럼(execution_id 등)은 05-erd-physical.md 7.1절에 있습니다.")
DEF_NOTE = "NULL의 N은 NOT NULL, Y는 NULL 허용입니다. 키의 PK는 기본키, FK는 외래키 제약, UQ는 유일 제약에 포함된 컬럼입니다."


# ---------------------------------------------------------------- data
def pk_text(n):
    return ", ".join(c["name"] for c in T[n]["cols"] if "PK" in c["key"])


def col_fk(c):
    """FK (참조) cell: the FK target, or a value-only reference marked (값만)."""
    if c["fk"]:
        return c["fk"]
    r = c.get("ref") or ""
    if r.endswith("(값만)") and re.match(r"^[a-z_]+\.[a-z_]+ \(값만\)$", r):
        return r
    return ""


def keys(c):
    k = []
    if "PK" in c["key"]:
        k.append("PK")
    if c["fk"]:
        k.append("FK")
    if "UK" in c["key"]:
        k.append("UQ")
    return ", ".join(k)


def constraints(n):
    out = [("PRIMARY KEY", AUTO, pk_text(n))]
    for c in T[n]["cols"]:
        if c["fk"]:
            pt, pc = c["fk"].split(".")
            out.append(("FOREIGN KEY", AUTO, f"({c['name']}) → {pt} ({pc})"))
    for c in T[n]["cols"]:
        if "UK" in c["key"]:
            out.append(("UNIQUE", AUTO, c["name"]))
    return out


def indexes(n):
    out = []
    for x in G.IDX:
        if x["table"] != n:
            continue
        cols, cond = x["cols"], ""
        if ", 조건 " in cols:
            cols, cond = cols.split(", 조건 ")
        m = re.match(r"^(\w+) \((.+ IS NOT NULL)\)$", cols)
        if m:
            cols, cond = m.group(1), m.group(2)
        cols = cols.strip()
        if cols.startswith("(") and cols.endswith(")"):
            cols = cols[1:-1]
        out.append((x["name"], cols, cond, x["use"]))
    return out


def relations():
    out = []
    for p, c, card, join, fk, note in G.REL:
        extra = ""
        m = re.match(r"^([a-z_]+)\.\(?([a-z_, ]+)\)? = ([a-z_]+)\.\(?([a-z_, ]+)\)?(.*)$", join)
        if m and m.group(1) == c and m.group(3) == p:
            ccol, pcol, rest = m.group(2).strip(), m.group(4).strip(), m.group(5).strip(" ,")
            if rest:
                extra = "조인 조건: " + join
        else:
            m2 = re.match(r"^([a-z_]+)\.([a-z_]+) = CONCAT\('([a-z_.]+)', ([a-z_]+)\.([a-z_]+)\)$", join)
            m3 = re.match(r"^([a-z_]+)\.([a-z_]+)(->>'[a-z_]+') = ([a-z_]+)\.([a-z_]+)$", join)
            if m2:
                ccol, pcol = m2.group(2), m2.group(5)
                extra = f"{m2.group(2)} = '{m2.group(3)}' + {m2.group(4)}.{m2.group(5)}"
            else:
                # written parent side first: runs.waiting->>'execution_id' = executor_inbox.execution_id
                assert m3 and m3.group(1) == p and m3.group(4) == c, join
                pcol, ccol = m3.group(2) + m3.group(3), m3.group(5)
        child_card = "0..1" if card == "1:1" else "0..N"
        what = (note or T[c]["ko"]).rstrip(".")
        remark = "; ".join(x for x in ("" if fk == "있음" else "값으로만 참조", extra) if x)
        out.append((p, pcol, c, ccol, f"{what} (1 : {child_card})", AUTO if fk == "있음" else "없음", remark))
    return out


REL = relations()
NCOL = sum(len(T[n]["cols"]) for n in ALL)
META = [(k, {"테이블 수": f"{len(ALL)}개 (앱 테이블 19개, LangGraph와 Alembic 테이블 7개)",
             "컬럼 수": f"{NCOL}개"}.get(k, v)) for k, v in META]
LIST = [(i, SCHEMA, n, T[n]["ko"], T[n]["area"], G.about(n), T[n]["cleanup"], T[n]["growth"], len(T[n]["cols"]))
        for i, n in enumerate(ALL, 1)]


# ---------------------------------------------------------------- xlsx
FONT = "맑은 고딕"
LINE = Side(style="thin", color="8C8C8C")
BOX = Border(left=LINE, right=LINE, top=LINE, bottom=LINE)
HEAD = PatternFill("solid", fgColor="D9E2F3")
LABEL = PatternFill("solid", fgColor="F2F2F2")


def put(ws, ref, v, bold=False, fill=None, align="left", size=10, box=True, to=None):
    c = ws[ref]
    c.value = v
    c.font = Font(name=FONT, size=size, bold=bold)
    c.alignment = Alignment(horizontal=align, vertical="center", wrap_text=True)
    if fill:
        c.fill = fill
    if to:
        ws.merge_cells(f"{ref}:{to}")
    if box:
        rng = ws[f"{ref}:{to}"] if to else ((c,),)
        for row in rng:
            for x in row:
                x.border = BOX
    return c


def width(s):
    return sum(2 if unicodedata.east_asian_width(ch) in "WF" else 1 for ch in str(s))


def lines(s, w):
    return max(1, math.ceil(width(s) / max(1.0, w * 0.95)))


def height(ws, r, cells, base=18.0):
    """cells: [(text, column width)]. Row height from the tallest wrapped cell."""
    n = max(lines(t, w) for t, w in cells if t not in (None, ""))
    ws.row_dimensions[r].height = base if n == 1 else 15.0 * n + 3


def setup(ws, widths, landscape=True, freeze=None):
    for i, w in enumerate(widths, 1):
        ws.column_dimensions[get_column_letter(i)].width = w
    ws.page_setup.orientation = "landscape" if landscape else "portrait"
    ws.page_setup.paperSize = 9
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.print_options.horizontalCentered = True
    for side in ("left", "right"):
        setattr(ws.page_margins, side, 0.4)
    if freeze:
        ws.freeze_panes = freeze


def cover(wb):
    ws = wb.active
    ws.title = "표지"
    setup(ws, [4, 22, 60, 4], landscape=False)
    put(ws, "B4", "Table 정의서", bold=True, size=24, align="center", box=False, to="C4")
    put(ws, "B5", SYSTEM, size=14, align="center", box=False, to="C5")
    ws.row_dimensions[4].height = 46
    r = 8
    for k, v in META:
        put(ws, f"B{r}", k, bold=True, fill=LABEL)
        put(ws, f"C{r}", v)
        height(ws, r, [(v, 60)], base=22.0)
        r += 1
    r += 1
    put(ws, f"B{r}", "개정 이력", bold=True, fill=HEAD, align="center", to=f"C{r}")
    r += 1
    put(ws, f"B{r}", "버전 / 일자", bold=True, fill=LABEL)
    put(ws, f"C{r}", "내용", bold=True, fill=LABEL)
    r += 1
    for k, v in HISTORY:
        put(ws, f"B{r}", k)
        put(ws, f"C{r}", v)
        height(ws, r, [(v, 60)], base=20.0)
        r += 1
    r += 1
    put(ws, f"B{r}", "표기", bold=True, fill=HEAD, align="center", to=f"C{r}")
    r += 1
    for k, v in LEGEND:
        put(ws, f"B{r}", k, bold=True, fill=LABEL)
        put(ws, f"C{r}", v)
        height(ws, r, [(v, 60)], base=20.0)
        r += 1


def table(ws, r, heads, rows, widths, aligns, base=18.0):
    """A header row and data rows from row r. heads: [(first col, last col, text)]."""
    L = get_column_letter
    for a, b, text in heads:
        put(ws, f"{L(a)}{r}", text, bold=True, fill=HEAD, align="center", to=f"{L(b)}{r}" if b > a else None)
    for row in rows:
        r += 1
        cells = []
        for (a, b, _), v, al in zip(heads, row, aligns):
            put(ws, f"{L(a)}{r}", v if v != "" else None, align=al, to=f"{L(b)}{r}" if b > a else None)
            cells.append((v, sum(widths[a - 1:b])))
        height(ws, r, cells, base)
    return r


def list_sheet(wb):
    ws = wb.create_sheet("테이블 목록")
    W = [5, 10, 26, 22, 20, 62, 24, 30, 8]
    setup(ws, W, freeze="A4")
    put(ws, "A1", "테이블 목록", bold=True, size=14, align="center", box=False, to="I1")
    ws.row_dimensions[1].height = 28
    heads = [(i, i, h) for i, h in enumerate(["No", "스키마", "테이블 ID", "테이블명", "주제 영역", "설명", "삭제·보존", "증가 요인", "컬럼 수"], 1)]
    r = table(ws, 3, heads, LIST, W, ["center", "center", "left", "left", "center", "left", "left", "left", "center"])
    put(ws, f"A{r + 2}", LIST_NOTE, box=False, to=f"I{r + 2}")
    ws.row_dimensions[r + 2].height = 32


def rel_sheet(wb):
    ws = wb.create_sheet("테이블 관계")
    W = [5, 22, 30, 26, 34, 44, 14, 50]
    setup(ws, W, freeze="A4")
    put(ws, "A1", "테이블 관계", bold=True, size=14, align="center", box=False, to="H1")
    ws.row_dimensions[1].height = 28
    heads = [(i, i, h) for i, h in enumerate(["No", "부모 테이블", "부모 컬럼", "자식 테이블", "자식 컬럼", "관계 설명", "제약명", "비고"], 1)]
    rows = [(i,) + x for i, x in enumerate(REL, 1)]
    r = table(ws, 3, heads, rows, W, ["center"] + ["left"] * 7, base=20.0)
    put(ws, f"A{r + 2}", REL_NOTE, box=False, to=f"H{r + 2}")
    ws.row_dimensions[r + 2].height = 48


def table_sheet(wb, n):
    t = T[n]
    ws = wb.create_sheet(n)
    W = [5, 28, 20, 15, 6, 6, 26, 6, 14, 62]
    setup(ws, W, freeze="A9")
    put(ws, "A1", f"테이블 정의서: {n} ({t['ko']})", bold=True, size=14, box=False, to="J1")
    ws.row_dimensions[1].height = 28
    put(ws, "A3", "테이블 ID", bold=True, fill=LABEL, to="B3")
    put(ws, "C3", f"{SCHEMA}.{n}", to="F3")
    put(ws, "G3", "테이블명", bold=True, fill=LABEL)
    put(ws, "H3", t["ko"], to="J3")
    put(ws, "A4", "주제 영역", bold=True, fill=LABEL, to="B4")
    put(ws, "C4", t["area"], to="F4")
    put(ws, "G4", "삭제·보존", bold=True, fill=LABEL)
    put(ws, "H4", t["cleanup"], to="J4")
    put(ws, "A5", "설명", bold=True, fill=LABEL, to="B5")
    put(ws, "C5", G.about(n), to="J5")
    height(ws, 5, [(G.about(n), sum(W[2:]))])
    put(ws, "A6", "기본키", bold=True, fill=LABEL, to="B6")
    put(ws, "C6", pk_text(n), to="F6")
    put(ws, "G6", "증가 요인", bold=True, fill=LABEL)
    put(ws, "H6", t["growth"], to="J6")

    heads = [(i, i, h) for i, h in enumerate(["No", "컬럼 ID", "컬럼명", "데이터 타입", "NN", "PK", "FK (참조)", "UQ", "기본값", "설명"], 1)]
    rows = [(i, c["name"], c["ko"], c["type"].upper(), "Y" if c["null"] == "N" else "", "Y" if "PK" in c["key"] else "",
             col_fk(c), "Y" if "UK" in c["key"] else "", c["default"], c["desc"])
            for i, c in enumerate(t["cols"], 1)]
    r = table(ws, 8, heads, rows, W, ["center", "left", "left", "left", "center", "center", "left", "center", "center", "left"])

    r += 2
    put(ws, f"A{r}", "제약", bold=True, size=11, box=False, to=f"J{r}")
    heads = [(1, 1, "No"), (2, 2, "제약명"), (3, 4, "종류"), (5, 10, "내용")]
    rows = [(i, name, kind, body) for i, (kind, name, body) in enumerate(constraints(n), 1)]
    r = table(ws, r + 1, heads, rows, W, ["center", "left", "left", "left"])

    r += 2
    put(ws, f"A{r}", "인덱스", bold=True, size=11, box=False, to=f"J{r}")
    idx = indexes(n)
    if idx:
        heads = [(1, 1, "No"), (2, 2, "인덱스명"), (3, 6, "컬럼"), (7, 7, "조건 (부분 인덱스)"), (8, 10, "용도")]
        rows = [(i,) + x for i, x in enumerate(idx, 1)]
        table(ws, r + 1, heads, rows, W, ["center", "left", "left", "left", "left"])
    else:
        put(ws, f"A{r + 1}", "기본키와 UNIQUE 제약이 만드는 인덱스 외에는 없음", box=False, to=f"J{r + 1}")


def write_xlsx(path):
    wb = Workbook()
    cover(wb)
    list_sheet(wb)
    rel_sheet(wb)
    for n in ALL:
        table_sheet(wb, n)
    wb.save(path)
    return len(wb.sheetnames)


# ---------------------------------------------------------------- md
def esc(v):
    return str(v).replace("|", "\\|").replace("\n", " ")


def write_md(path):
    o = ["# gaia-api-service Table 정의서", "",
         f"스키마 `{SCHEMA}` · PostgreSQL(pgvector) · DB revision `{REVISION}` · 작성 {DATE} · v{VERSION}", "",
         f"v{VERSION} 변경 ({DATE}): {HISTORY[-1][1]}. 같은 내용의 엑셀은 `06-table-definition.xlsx`입니다.", "",
         "| 항목 | 내용 |", "|---|---|"]
    o += [f"| {k} | {esc(v)} |" for k, v in META]
    o += ["", "표기는 다음과 같습니다.", "", "| 표기 | 뜻 |", "|---|---|"]
    o += [f"| {k} | {esc(v)} |" for k, v in LEGEND]
    o += ["", "## 1. 테이블 목록", "",
          "| No | 테이블 ID | 테이블명 | 주제 영역 | 설명 | 삭제·보존 | 증가 요인 | 컬럼 수 |", "|---|---|---|---|---|---|---|---|"]
    o += [f"| {i} | `{n}` | {ko} | {area} | {esc(about)} | {esc(cl)} | {esc(gr)} | {nc} |"
          for i, _, n, ko, area, about, cl, gr, nc in LIST]
    o += ["", LIST_NOTE, "", "## 2. 테이블 관계", "",
          "| No | 부모 테이블 | 부모 컬럼 | 자식 테이블 | 자식 컬럼 | 관계 설명 | 제약명 | 비고 |", "|---|---|---|---|---|---|---|---|"]
    o += [f"| {i} | `{p}` | {pc} | `{c}` | {cc} | {esc(what)} | {name} | {esc(rm)} |"
          for i, (p, pc, c, cc, what, name, rm) in enumerate(REL, 1)]
    o += ["", REL_NOTE, "", "## 3. 테이블 정의", "", DEF_NOTE, ""]
    for i, n in enumerate(ALL, 1):
        t = T[n]
        o += [f"### 3.{i} {n} ({t['ko']})", "", "| 항목 | 내용 |", "|---|---|",
              f"| 테이블 ID | `{SCHEMA}.{n}` |", f"| 테이블명 | {t['ko']} |", f"| 주제 영역 | {t['area']} |",
              f"| 설명 | {esc(G.about(n))} |", f"| 삭제·보존 | {esc(t['cleanup'])} |", f"| 증가 요인 | {esc(t['growth'])} |",
              f"| 기본키 | {pk_text(n)} |", f"| 컬럼 수 | {len(t['cols'])} |", "", "**컬럼**", "",
              "| No | 컬럼 ID | 컬럼명 | 데이터 타입 | NULL | 키 | 기본값 | 설명 |", "|---|---|---|---|---|---|---|---|"]
        for j, c in enumerate(t["cols"], 1):
            d = c["desc"]
            ref = col_fk(c)
            if ref and ref.split(" ")[0] not in d:
                d = (d + ". " if d else "") + ("참조: " + ref)
            o.append(f"| {j} | `{c['name']}` | {esc(c['ko'])} | {c['type'].upper()} | {c['null']} | {keys(c)} | {esc(c['default'])} | {esc(d)} |")
        o += ["", "**제약 조건**", "", "| 종류 | 제약명 | 내용 |", "|---|---|---|"]
        short = {"PRIMARY KEY": "PK", "FOREIGN KEY": "FK", "UNIQUE": "UNIQUE"}
        o += [f"| {short[kind]} | {name} | {esc(body)} |" for kind, name, body in constraints(n)]
        o += ["", "**인덱스**", ""]
        idx = indexes(n)
        if idx:
            o += ["| 인덱스명 | 유일 | 컬럼 | 조건 (부분 인덱스) | 용도 |", "|---|---|---|---|---|"]
            o += [f"| `{name}` |  | {esc(cols)} | {esc(cond)} | {esc(use)} |" for name, cols, cond, use in idx]
        else:
            o.append("기본키와 UNIQUE 제약이 만드는 인덱스 외에는 없습니다.")
        o.append("")
    open(path, "w", encoding="utf-8").write("\n".join(o).rstrip() + "\n")


if __name__ == "__main__":
    sheets = write_xlsx(D + "06-table-definition.xlsx")
    write_md(D + "06-table-definition.md")
    print("sheets", sheets, "tables", len(ALL), "columns", NCOL, "relations", len(REL), "indexes", len(G.IDX))

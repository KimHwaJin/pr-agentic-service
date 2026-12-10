"""Redis 정의서 엑셀: 09-redis-definition.md를 읽어 만든다.

python3 xls_redis.py ../09-redis-definition.xlsx
"""
import os, re, sys
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

HERE = os.path.dirname(os.path.abspath(__file__))
MD = open(os.path.join(HERE, "..", "09-redis-definition.md"), encoding="utf-8").read()

FONT = "맑은 고딕"
thin = Side(style="thin", color="999999")
BORDER = Border(left=thin, right=thin, top=thin, bottom=thin)
HEAD = PatternFill("solid", fgColor="DAE8FC")
LABEL = PatternFill("solid", fgColor="F2F2F2")
SPAN = 8  # 시트 너비로 쓰는 열 수
WIDTHS = [11, 34, 24, 16, 30, 16, 26, 26]
# 2열 표(항목, 내용)는 내용을 B~H로 합친다
SHEETS = {
    "3.1": "로그인 세션", "3.2": "로그인 진행 기록", "3.3": "취소 재시도 목록",
    "3.4": "executor 이벤트 스트림", "3.5": "세션 이벤트 채널",
    "3.6": "배치 리포트 이벤트 채널", "3.7": "run 깨우기 채널",
}


def clean(s):
    return s.replace("`", "").strip()


def cell(ws, r, c, v, bold=False, fill=None, align="left", size=10):
    x = ws.cell(row=r, column=c, value=v)
    x.font = Font(name=FONT, size=size, bold=bold)
    x.alignment = Alignment(wrap_text=True, vertical="center", horizontal=align)
    x.border = BORDER
    if fill:
        x.fill = fill
    return x


def title(ws, text, back=True):
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=SPAN - 1)
    c = ws.cell(row=1, column=1, value=text)
    c.font = Font(name=FONT, size=14, bold=True)
    c.alignment = Alignment(vertical="center")
    ws.row_dimensions[1].height = 28
    if back:
        b = ws.cell(row=1, column=SPAN, value="← 목록")
        b.hyperlink = "#'목록'!A1"
        b.font = Font(name=FONT, size=10, color="0563C1", underline="single")
    for i, w in enumerate(WIDTHS, 1):
        ws.column_dimensions[get_column_letter(i)].width = w


def lines_needed(text, chars):
    return sum(max(1, -(-len(p) * 1.7 // chars)) for p in str(text).split("\n"))


def merged(ws, r, c1, c2, v, **kw):
    if c2 > c1:
        ws.merge_cells(start_row=r, start_column=c1, end_row=r, end_column=c2)
    x = cell(ws, r, c1, v, **kw)
    for c in range(c1 + 1, c2 + 1):
        ws.cell(row=r, column=c).border = BORDER
    return x


def spans(n):
    """n열 표를 SPAN열에 펴는 (시작, 끝) 열 목록."""
    if n == 2:
        return [(1, 1), (2, SPAN)]
    if n >= SPAN:
        return [(i, i) for i in range(1, n + 1)]
    # 마지막 열이 남는 열을 모두 가진다
    return [(i, i) for i in range(1, n)] + [(n, SPAN)]


def put_table(ws, r, rows):
    head, body = rows[0], rows[1:]
    sp = spans(len(head))
    keyed = len(head) == 2
    for (a, b), v in zip(sp, head):
        merged(ws, r, a, b, clean(v), bold=True, fill=HEAD, align="center")
    r += 1
    for row in body:
        h = 1
        for i, ((a, b), v) in enumerate(zip(sp, row)):
            v = clean(v)
            if i == 0 and v.isdigit():
                v = int(v)
            merged(ws, r, a, b, v, bold=keyed and i == 0,
                   fill=LABEL if keyed and i == 0 else None,
                   align="center" if isinstance(v, int) else "left")
            width = sum(WIDTHS[a - 1:b])
            h = max(h, lines_needed(v, width))
        ws.row_dimensions[r].height = max(18, 15 * h + 3)
        r += 1
    return r + 1


def put_text(ws, r, text):
    merged(ws, r, 1, SPAN, clean(text))
    for c in range(1, SPAN + 1):
        ws.cell(row=r, column=c).border = Border()
    ws.row_dimensions[r].height = 15 * lines_needed(text, sum(WIDTHS)) + 3
    return r + 2


def blocks(text):
    """('table', rows) | ('text', str) | ('h3', str) 순서대로."""
    out, table = [], []
    for line in text.split("\n") + [""]:
        if line.startswith("|"):
            cols = [c.strip() for c in line.strip().strip("|").split("|")]
            if not all(set(c) <= set("-: ") for c in cols):
                table.append(cols)
            continue
        if table:
            out.append(("table", table))
            table = []
        if line.startswith("### "):
            out.append(("h3", line[4:].strip()))
        elif line.strip():
            out.append(("text", line.strip()))
    return out


def fill(ws, items, r=3):
    for kind, v in items:
        if kind == "table":
            r = put_table(ws, r, v)
        elif kind == "h3":
            merged(ws, r, 1, SPAN, clean(v), bold=True, size=11)
            for c in range(1, SPAN + 1):
                ws.cell(row=r, column=c).border = Border()
            r += 1
        else:
            r = put_text(ws, r, v)
    return r


parts = re.split(r"^## ", MD, flags=re.M)
intro, sections = parts[0], {p.split("\n", 1)[0].strip(): p.split("\n", 1)[1] for p in parts[1:]}

wb = Workbook()
ws = wb.active
ws.title = "표지"
title(ws, "Redis 정의서", back=False)
r = fill(ws, [b for b in blocks(intro.split("\n", 1)[1])])
merged(ws, r, 1, SPAN, "표기 규칙", bold=True, size=11)
for c in range(1, SPAN + 1):
    ws.cell(row=r, column=c).border = Border()
fill(ws, blocks(sections["1. 표기 규칙"]), r + 1)

ws = wb.create_sheet("개정 이력")
title(ws, "개정 이력", back=False)
put_table(ws, 3, [["버전", "일자", "내용"],
                  ["0.1", "2026-12-10", "초안 작성 (main 9531749 기준)"]])

ws = wb.create_sheet("목록")
title(ws, "목록", back=False)
fill(ws, blocks(sections["2. 목록"]))

defs = re.split(r"^### ", sections["3. 정의"], flags=re.M)[1:]
links = {}
for d in defs:
    head, body = d.split("\n", 1)
    no = head.split(" ", 1)[0]
    ws = wb.create_sheet(SHEETS[no])
    title(ws, clean(head.split(" ", 1)[1]))
    fill(ws, blocks(body))
    links[clean(re.match(r"\S+ (\S+)", head).group(1))] = SHEETS[no]

# 목록의 키, 채널 이름에서 정의 시트로
ws = wb["목록"]
for row in ws.iter_rows(min_row=3):
    c = row[1]
    if isinstance(c.value, str) and c.value in links:
        c.hyperlink = f"#'{links[c.value]}'!A1"
        c.font = Font(name=FONT, size=10, color="0563C1", underline="single")

for name, key in (("설정", "4. 설정"), ("운영 참고", "5. 운영 참고")):
    ws = wb.create_sheet(name)
    title(ws, name)
    fill(ws, blocks(sections[key]))

wb.save(sys.argv[1])

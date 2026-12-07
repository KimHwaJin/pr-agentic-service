import sys
from pptx import Presentation
from pptx.util import Inches, Pt, Emu
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.oxml.ns import qn
from lxml import etree

FONT = "맑은 고딕"
E = 914400
COL = {
    "caller": ("FFE6CC", "D79B00"),
    "ours": ("DAE8FC", "6C8EBF"),
    "related": ("D5E8D4", "82B366"),
    "ext": ("F5F5F5", "666666"),
    "store": ("FFF2CC", "D6B656"),
}
LINE = "404040"
NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"'

prs = Presentation()
prs.slide_width = Inches(13.333)
prs.slide_height = Inches(7.5)
BLANK = prs.slide_layouts[6]


def rgb(h):
    return RGBColor.from_string(h)


def set_font(run, size, bold=False, color="222222"):
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.color.rgb = rgb(color)
    run.font.name = FONT
    rPr = run._r.get_or_add_rPr()
    for tag in ("a:ea", "a:cs"):
        el = rPr.find(qn(tag))
        if el is None:
            el = etree.SubElement(rPr, qn(tag))
        el.set("typeface", FONT)


class S:
    def __init__(self, slide):
        self.s = slide
        self.kind = {}

    def text(self, shape, lines, align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE, margin=0.04):
        tf = shape.text_frame
        tf.word_wrap = True
        tf.vertical_anchor = anchor
        for m in ("margin_left", "margin_right", "margin_top", "margin_bottom"):
            setattr(tf, m, Inches(margin))
        first = True
        for (t, size, bold, color) in lines:
            p = tf.paragraphs[0] if first else tf.add_paragraph()
            first = False
            p.alignment = align
            r = p.add_run()
            r.text = t
            set_font(r, size, bold, color)

    def box(self, name, x, y, w, h, kind, title, subs=(), tsize=12, ssize=9, can=False, dashed=False):
        shp = self.s.shapes.add_shape(MSO_SHAPE.CAN if can else MSO_SHAPE.ROUNDED_RECTANGLE,
                                      Inches(x), Inches(y), Inches(w), Inches(h))
        shp.name = name
        if can:
            shp.adjustments[0] = 0.18
        else:
            shp.adjustments[0] = min(0.08 / min(w, h), 0.5)
        fill, line = COL[kind]
        shp.fill.solid()
        shp.fill.fore_color.rgb = rgb(fill)
        shp.line.color.rgb = rgb(line)
        shp.line.width = Pt(1)
        shp.shadow.inherit = False
        shp._element.find('.//' + qn('a:effectRef')).set('idx', '0')
        lines = [(title, tsize, True, "1A1A1A")] + [(t, ssize, False, "333333") for t in subs]
        self.text(shp, lines)
        self.kind[shp.shape_id] = "can" if can else "rect"
        shp._geo = (x, y, w, h)
        return shp

    def group(self, name, x, y, w, h, label, fill="F4F7FC", line="6C8EBF", align=PP_ALIGN.LEFT, lsize=11):
        shp = self.s.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(h))
        shp.name = name
        shp.adjustments[0] = min(0.1 / min(w, h), 0.5)
        shp.fill.solid()
        shp.fill.fore_color.rgb = rgb(fill)
        shp.line.color.rgb = rgb(line)
        shp.line.width = Pt(1)
        shp.line.dash_style = 4  # dash
        shp.shadow.inherit = False
        shp._element.find('.//' + qn('a:effectRef')).set('idx', '0')
        if label:
            self.text(shp, [(label, lsize, True, "1A1A1A")], align=align, anchor=MSO_ANCHOR.TOP, margin=0.1)
        self.kind[shp.shape_id] = "rect"
        shp._geo = (x, y, w, h)
        return shp

    def label(self, t, cx, cy, size=9, w=None, fill=True, align=PP_ALIGN.CENTER, color="333333", bold=False):
        lines = t.split("\n")
        if w is None:
            def width(s):
                return sum(1.0 if ord(c) > 0x2000 else 0.56 for c in s) * size / 72
            w = max(width(l) for l in lines) + 0.12
        h = len(lines) * size * 1.3 / 72 + 0.04
        if align == PP_ALIGN.LEFT:
            x = cx
        elif align == PP_ALIGN.RIGHT:
            x = cx - w
        else:
            x = cx - w / 2
        tb = self.s.shapes.add_textbox(Inches(x), Inches(cy - h / 2), Inches(w), Inches(h))
        tb.name = "라벨: " + lines[0]
        if fill:
            tb.fill.solid()
            tb.fill.fore_color.rgb = rgb("FFFFFF")
        tf = tb.text_frame
        tf.word_wrap = False
        for m in ("margin_left", "margin_right", "margin_top", "margin_bottom"):
            setattr(tf, m, Inches(0.02))
        tf.vertical_anchor = MSO_ANCHOR.MIDDLE
        for i, l in enumerate(lines):
            p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
            p.alignment = align
            r = p.add_run()
            r.text = l
            set_font(r, size, bold, color)
        return tb

    # ---- connectors -------------------------------------------------
    def site(self, shp, side):
        k = self.kind[shp.shape_id]
        return {"rect": {"T": 0, "L": 1, "B": 2, "R": 3}, "can": {"T": 1, "L": 2, "B": 3, "R": 4}}[k][side]

    def pt(self, shp, side, pos=None):
        x, y, w, h = shp._geo
        if side == "T":
            return (pos if pos is not None else x + w / 2, y)
        if side == "B":
            return (pos if pos is not None else x + w / 2, y + h)
        if side == "L":
            return (x, pos if pos is not None else y + h / 2)
        return (x + w, pos if pos is not None else y + h / 2)

    def conn(self, a, aside, b, bside, apos=None, bpos=None, mode="straight", mid=None,
             both=False, dashed=False, arrow=True, name=None):
        x1, y1 = self.pt(a, aside, apos)
        x2, y2 = self.pt(b, bside, bpos)
        adj = ""
        rot = ""
        if mode == "straight":
            prst = "straightConnector1"
            ox, oy, w, h = min(x1, x2), min(y1, y2), abs(x2 - x1), abs(y2 - y1)
            fh, fv = x2 < x1, y2 < y1
        elif mode == "hvh":
            prst = "bentConnector3"
            ox, oy, w, h = min(x1, x2), min(y1, y2), abs(x2 - x1), abs(y2 - y1)
            fh, fv = x2 < x1, y2 < y1
            frac = (mid - x1) / (x2 - x1)
            adj = '<a:gd name="adj1" fmla="val %d"/>' % round(frac * 100000)
        else:  # vhv
            prst = "bentConnector3"
            w, h = abs(y2 - y1), abs(x2 - x1)
            cx, cy = (x1 + x2) / 2, (y1 + y2) / 2
            ox, oy = cx - w / 2, cy - h / 2
            fv = x2 > x1
            fh = y2 < y1
            rot = ' rot="5400000"'
            frac = (mid - y1) / (y2 - y1)
            adj = '<a:gd name="adj1" fmla="val %d"/>' % round(frac * 100000)
        cid = max([sp.shape_id for sp in self.s.shapes] + [1]) + 1
        flips = (' flipH="1"' if fh else "") + (' flipV="1"' if fv else "")
        head = '<a:headEnd type="triangle" w="med" len="med"/>' if both else ""
        tail = '<a:tailEnd type="triangle" w="med" len="med"/>' if arrow else ""
        dash = '<a:prstDash val="dash"/>' if dashed else ""
        glue = ""
        if apos is None:
            glue += '<a:stCxn id="%d" idx="%d"/>' % (a.shape_id, self.site(a, aside))
        if bpos is None:
            glue += '<a:endCxn id="%d" idx="%d"/>' % (b.shape_id, self.site(b, bside))
        nm = name or ("연결: %s → %s" % (a.name, b.name))
        xml = f'''<p:cxnSp {NS}>
<p:nvCxnSpPr><p:cNvPr id="{cid}" name="{nm}"/>
<p:cNvCxnSpPr>{glue}</p:cNvCxnSpPr><p:nvPr/></p:nvCxnSpPr>
<p:spPr><a:xfrm{rot}{flips}><a:off x="{round(ox*E)}" y="{round(oy*E)}"/><a:ext cx="{round(w*E)}" cy="{round(h*E)}"/></a:xfrm>
<a:prstGeom prst="{prst}"><a:avLst>{adj}</a:avLst></a:prstGeom>
<a:ln w="12700"><a:solidFill><a:srgbClr val="{LINE}"/></a:solidFill>{dash}<a:round/>{head}{tail}</a:ln></p:spPr>
</p:cxnSp>'''
        self.s.shapes._spTree.append(etree.fromstring(xml))

    def title(self, t, sub=None):
        tb = self.s.shapes.add_textbox(Inches(0.4), Inches(0.25), Inches(8.5), Inches(0.5))
        tb.name = "제목"
        tf = tb.text_frame
        tf.margin_left = 0
        tf.word_wrap = True
        tf.paragraphs[0].alignment = PP_ALIGN.LEFT
        r = tf.paragraphs[0].add_run()
        r.text = t
        set_font(r, 22, True, "1A1A1A")

    def legend(self, x, y):
        items = [("호출자", "caller"), ("우리 시스템", "ours"), ("연관 시스템", "related"), ("외부 기반", "ext"), ("저장소", "store")]
        for i, (t, k) in enumerate(items):
            self.box("범례: " + t, x + i * 0.9, y, 0.82, 0.28, k, t, tsize=9)


# =====================================================================
# Slide 1: 논리 구성
# =====================================================================
d = S(prs.slides.add_slide(BLANK))
d.title("전체 시스템 아키텍처: 논리 구성")
d.legend(8.47, 0.36)

inst = d.group("gaia-api-service 인스턴스", 2.5, 2.2, 8.35, 1.8,
               "gaia-api-service 인스턴스 (프로세스 1개, 수평 확장)", align=PP_ALIGN.RIGHT)

# callers
browser = d.box("브라우저", 2.45, 1.0, 1.3, 0.6, "caller", "브라우저", ["웹 화면 사용자"])
other = d.box("다른 서비스·에이전트", 3.85, 1.0, 1.65, 0.6, "caller", "다른 서비스·에이전트", ["API 키 호출자"], tsize=11)
gaia = d.box("gaia 채팅 화면", 5.65, 1.0, 1.5, 0.6, "caller", "gaia 채팅 화면", ["사내 채팅 플랫폼"])

# ours
api = d.box("api_service", 2.7, 2.65, 2.4, 1.1, "ours", "api_service",
            ["FastAPI 라우터, 인증", "채팅 API, SSE 이벤트", "executor·배치 게이트웨이"])
bridge = d.box("gaia_bridge", 5.75, 2.65, 1.3, 1.1, "ours", "gaia_bridge", ["gaia workflow", "dtest.analyst"])
worker = d.box("worker", 7.55, 2.65, 1.3, 1.1, "ours", "worker", ["RunScheduler", "executor 이벤트 수신", "메모리, 배치 리포트"], ssize=8)
agent = d.box("agent", 9.35, 2.65, 1.3, 1.1, "ours", "agent", ["LangGraph 그래프", "middleware, 도구", "skill"])

# left
sso = d.box("SSO (IdP)", 0.4, 2.65, 1.4, 0.45, "ext", "SSO (IdP)")
batch = d.box("batch", 0.4, 3.2, 1.4, 0.55, "related", "batch", ["배치 등록 · 스케줄"])

# right
llm = d.box("LLM 게이트웨이", 11.45, 2.05, 1.48, 0.6, "ext", "LLM 게이트웨이", ["OpenAI 호환 모델 호출"], tsize=11, ssize=8)
emb = d.box("임베딩 게이트웨이", 11.45, 2.9, 1.48, 0.6, "ext", "임베딩 게이트웨이", ["워크플로우 검색"], tsize=11)
phx = d.box("Phoenix", 11.45, 3.75, 1.48, 0.6, "ext", "Phoenix", ["실행 추적 (선택)"])

# bottom row
pg = d.box("PostgreSQL", 3.2, 5.25, 1.75, 0.95, "store", "PostgreSQL",
           ["앱 테이블, run 큐", "pgvector, 체크포인트"], can=True, ssize=8)
redis = d.box("Redis", 5.45, 5.25, 1.7, 0.95, "store", "Redis",
              ["로그인 세션, 이벤트 발행/구독", "executor 이벤트 스트림"], can=True, ssize=8)
pv = d.box("공유 저장소 (PV)", 7.7, 5.25, 1.5, 0.95, "store", "공유 저장소 (PV)",
           ["분석 코드 파일", "실행 결과 파일"], can=True, tsize=11, ssize=8)
ex = d.box("executor", 9.6, 5.25, 1.35, 1.05, "related", "executor",
           ["분석 실행 접수·관리", "런타임 배정, 커널 관리"], ssize=8)
rt = d.group("Jupyter 런타임", 11.4, 4.95, 1.53, 1.35, "Jupyter 런타임", fill="D5E8D4", line="82B366", align=PP_ALIGN.CENTER)
rt.line.dash_style = None
d.label("커널에서 분석 코드 실행", 12.165, 5.35, size=8, fill=False)
d.box("Interactive 풀", 11.52, 5.5, 1.29, 0.32, "ext", "Interactive 풀", tsize=9)
d.box("Batch 풀", 11.52, 5.88, 1.29, 0.32, "ext", "Batch 풀", tsize=9)
rtpv = d.box("런타임 저장소", 11.4, 6.5, 1.53, 0.6, "store", "런타임 저장소", ["노트북 · 결과물"], can=True, tsize=10, ssize=8)

# --- connectors
d.conn(browser, "B", api, "T", bpos=3.1)
d.conn(other, "B", api, "T", apos=4.7, bpos=4.7)
d.conn(gaia, "B", bridge, "T")
d.conn(bridge, "L", api, "R")
d.conn(worker, "R", agent, "L")
d.conn(api, "L", sso, "R", apos=2.875)
d.conn(api, "L", batch, "R", apos=3.475)
d.conn(agent, "R", llm, "L", apos=2.9, mode="hvh", mid=11.15)
d.conn(agent, "R", emb, "L")
d.conn(agent, "R", phx, "L", apos=3.5, mode="hvh", mid=11.15, dashed=True)

d.conn(api, "B", pg, "T", apos=4.075, both=True)
d.conn(api, "B", redis, "T", apos=4.85, bpos=6.0, mode="vhv", mid=4.35, both=True)
d.conn(worker, "B", pg, "T", apos=7.85, bpos=4.6, mode="vhv", mid=4.7, both=True)
d.conn(worker, "B", redis, "T", apos=8.3, bpos=6.8, mode="vhv", mid=5.0, both=True)
d.conn(agent, "B", pv, "T", apos=9.6, bpos=8.75, mode="vhv", mid=4.4, both=True)
d.conn(agent, "B", ex, "T", apos=10.275)
d.conn(ex, "L", pv, "R", both=True)
d.conn(ex, "R", rt, "L", apos=5.625, bpos=5.625)
d.conn(rt, "B", rtpv, "T", both=True)
d.conn(ex, "B", redis, "B", apos=9.9, mode="vhv", mid=6.5)
d.conn(api, "B", ex, "B", apos=2.95, bpos=10.275, mode="vhv", mid=6.78)
d.conn(batch, "B", ex, "B", bpos=10.65, mode="vhv", mid=7.05)

# --- labels
L = PP_ALIGN.LEFT
R = PP_ALIGN.RIGHT
d.label("HTTPS · SSE\n(SSO 쿠키)", 3.05, 1.9, align=R, fill=False)
d.label("X-Api-Key", 4.75, 1.9, align=L, fill=False)
d.label("workflow 호출", 6.45, 1.9, align=L, fill=False)
d.label("run 생성", 5.425, 3.05, size=8, fill=False)
d.label("턴 실행", 9.1, 3.05, size=8, fill=False)
d.label("로그인 확인", 2.14, 2.875, size=8)
d.label("배치 중계", 2.14, 3.475, size=8)
d.label("앱 데이터\nrun 등록", 4.02, 4.85, size=8, align=R, fill=False)
d.label("세션 · 이벤트 구독", 5.45, 4.35, size=8)
d.label("run 가져가기 (lease)", 7.0, 4.7, size=8)
d.label("이벤트 발행 · 스트림 수신", 7.6, 5.0, size=8)
d.label("코드 · 결과 파일", 9.17, 4.27, size=8, fill=False)
d.label("분석 코드\n실행 제출", 10.33, 4.75, size=8, align=L, fill=False)
d.label("실행", 11.175, 5.5, size=8, fill=False)
d.label("완료 이벤트 스트림", 8.3, 6.5, size=8)
d.label("게이트웨이 중계 · 결과물·커널 조회", 5.6, 6.78, size=8)
d.label("배치 실행 제출", 4.3, 7.05, size=8)

# =====================================================================
# Slide 2: 환경·배포 구성
# =====================================================================
d = S(prs.slides.add_slide(BLANK))
d.title("전체 시스템 아키텍처: 환경·배포 구성")
d.legend(8.47, 0.36)

pgsrv = d.group("PostgreSQL 서버", 0.4, 4.95, 10.8, 1.75, "PostgreSQL 서버 (dev·prd 공용)", fill="FAFAFA", line="999999")
envs = []
for gx, env, dbs in ((0.4, "dev", ("dtest", "executor", "batch")), (5.9, "prd", ("dtestprd", "executorprd", "batchprd"))):
    g = d.group(env + " 환경", gx, 1.0, 5.3, 3.5, env + " 환경")
    route = d.box(env + " 앞단 라우팅", gx + 1.3, 1.08, 3.8, 0.36, "ext", "앞단 라우팅 (사내 플랫폼)", tsize=10)
    ins = d.box(env + " gaia-api-service 인스턴스", gx + 0.2, 1.85, 2.05, 1.05, "ours", "gaia-api-service × N",
                ["APP_ENV=%s · config.%s.yml" % (env, env), "포트 5000 · UID/GID 1000", "RUN_MODE=all (API + worker)"],
                tsize=11, ssize=8)
    bt = d.box(env + " batch", gx + 2.65, 1.85, 1.15, 0.4, "related", "batch", tsize=11)
    exe = d.box(env + " executor", gx + 2.65, 2.45, 1.15, 0.45, "related", "executor", tsize=11)
    run = d.box(env + " Jupyter 런타임", gx + 4.15, 1.85, 0.97, 1.05, "related", "Jupyter 런타임",
                ["Interactive 풀", "Batch 풀"], tsize=9, ssize=8)
    rd = d.box(env + " Redis", gx + 0.2, 3.4, 2.05, 0.95, "store", "Redis (%s)" % env,
               ["standalone 또는 Sentinel", "executor와 같은 서버·DB 번호"], can=True, tsize=11, ssize=8)
    sh = d.box(env + " 공유 저장소", gx + 2.6, 3.4, 1.25, 0.95, "store", "공유 저장소",
               ["/mnt/data 마운트", "executor와 함께 사용"], can=True, tsize=10, ssize=8)
    rs = d.box(env + " 런타임 저장소", gx + 4.1, 3.4, 1.07, 0.95, "store", "런타임 저장소",
               ["노트북 · 결과물"], can=True, tsize=9, ssize=8)
    # routing -> instance : straight down from routing bottom-left area
    d.conn(route, "B", ins, "T", apos=gx + 1.75, bpos=gx + 1.75)
    d.conn(ins, "R", bt, "L", apos=2.05)
    d.conn(ins, "R", exe, "L", apos=2.675)
    d.conn(bt, "B", exe, "T")
    d.conn(exe, "R", run, "L", bpos=2.675)
    d.conn(ins, "B", rd, "T", both=True)
    d.conn(ins, "B", sh, "T", apos=gx + 1.95, bpos=gx + 2.95, mode="vhv", mid=3.15, both=True)
    d.conn(exe, "B", sh, "T", apos=gx + 3.45, bpos=gx + 3.45, both=True)
    d.conn(run, "B", rs, "T", both=True)
    # databases
    sub = d.group(env + " 데이터베이스", gx + 0.2, 5.3, 4.9, 1.05, None, fill="FFFFFF", line="BBBBBB")
    owners = ("gaia-api-service", "executor", "batch")
    kinds = ("store", "related", "related")
    for i in range(3):
        d.box("%s DB %s" % (env, dbs[i]), gx + 0.4 + i * 1.6, 5.42, 1.3, 0.8, kinds[i], dbs[i], [owners[i]],
              can=True, tsize=10, ssize=8)
    d.conn(g, "B", sub, "T")
    d.label("DATABASE_URL (데이터베이스 이름으로 환경 구분)", gx + 2.72, 4.72, size=8, align=L, fill=False)

d.label("사내 서비스형 DB, pgvector 확장 · dev와 prd가 같은 서버를 쓰고 데이터베이스 이름으로 나뉨 · 연결 한도 150을 함께 사용 · prd 서버 분리 예정",
        0.55, 6.52, size=8, align=L, fill=False)

cm = d.group("공통 기반", 11.4, 1.0, 1.53, 3.5, "공통 기반", fill="FAFAFA", line="999999")
commons = [("SSO (IdP)", "로그인 확인"), ("LLM 게이트웨이", "모델 호출"), ("임베딩 게이트웨이", "워크플로우 검색"),
           ("키바나", "로그 조회"), ("Phoenix", "실행 추적 (선택)")]
for i, (t, sub) in enumerate(commons):
    d.box("공통: " + t, 11.5, 1.38 + i * 0.62, 1.33, 0.52, "ext", t, [sub], tsize=9, ssize=8)
d.label("환경별 주소와 키는\nconfig.{env}.yml에 있음", 11.4, 5.2, size=8, align=L, fill=False)
d.label("stg 환경도 같은 형태입니다 (APP_ENV=stg, config.stg.yml). 런타임은 환경별 executor에 등록합니다.", 0.4, 6.95, size=9, align=L, fill=False)

prs.save(sys.argv[1])

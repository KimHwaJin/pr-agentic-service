// 사용자 메뉴얼 PPT (API 위주 본문, 부록에 화면별 기능).
// 사용: node build_user_pptx.js <출력.pptx>  (tools 폴더에서 실행)
const pptxgen = require("pptxgenjs");
const { applyTheme } = require("/mnt/skills/public/pptx/scripts/apply_theme.js");
const D = "../";
const OUT = process.argv[2] || "07-user-manual.pptx";
const DOCTITLE = "gaia-api-service 사용자 메뉴얼";

const THEME = {
  name: "OpsManual",
  headFontFace: "맑은 고딕",
  bodyFontFace: "맑은 고딕",
  colors: {
    dk1: "1F2933", lt1: "FFFFFF", dk2: "12343B", lt2: "F3F6F7",
    accent1: "0F766E", accent2: "B45309", accent3: "475569",
    accent4: "B91C1C", accent5: "D9E8E6", accent6: "CBD5E1",
    hlink: "0F766E", folHlink: "475569",
  },
};
const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE"; // 13.33 x 7.5
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
pres.title = DOCTITLE;
const C = pres.SchemeColor;
const W = 13.33, MX = 0.5, CW = W - 2 * MX;
const FOOT = DOCTITLE;

pres.defineSlideMaster({
  title: "COVER", background: { color: THEME.colors.dk2 },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: 0.9, y: 2.3, w: 11.5, h: 1.3, fontSize: 40, bold: true, color: THEME.colors.lt1, align: "left", valign: "bottom" }, text: "" } },
    { placeholder: { options: { name: "body", type: "body", x: 0.9, y: 3.8, w: 11.5, h: 1.6, fontSize: 16, color: THEME.colors.accent5, align: "left", valign: "top" }, text: "" } },
  ],
});
pres.defineSlideMaster({
  title: "SECTION", background: { color: THEME.colors.dk2 },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: 0.9, y: 2.6, w: 11.5, h: 1.1, fontSize: 36, bold: true, color: THEME.colors.lt1, align: "left", valign: "bottom" }, text: "" } },
    { placeholder: { options: { name: "body", type: "body", x: 0.9, y: 3.85, w: 11.5, h: 2.2, fontSize: 16, color: THEME.colors.accent5, align: "left", valign: "top" }, text: "" } },
  ],
  slideNumber: { x: 12.2, y: 6.95, w: 0.7, h: 0.3, fontSize: 10, color: THEME.colors.accent5, align: "right" },
});
pres.defineSlideMaster({
  title: "CONTENT", background: { color: THEME.colors.lt1 },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: MX, y: 0.35, w: CW, h: 0.7, fontSize: 24, bold: true, color: THEME.colors.dk2, align: "left", valign: "middle", margin: 0 }, text: "" } },
    { text: { text: FOOT, options: { x: MX, y: 6.98, w: 6, h: 0.3, fontSize: 10, color: THEME.colors.accent3, margin: 0 } } },
  ],
  slideNumber: { x: 12.13, y: 6.98, w: 0.7, h: 0.3, fontSize: 10, color: THEME.colors.accent3, align: "right" },
});

let SEC = "";
let n = 0;
const Y0 = 1.25; // content top
const H0 = 5.55; // content height (to 6.8)

function section(title, lines) {
  SEC = title;
  pres.addSection({ title });
  const s = pres.addSlide({ masterName: "SECTION", sectionTitle: SEC });
  s.addText(title, { placeholder: "title" });
  s.addText(lines.map((t, i) => ({ text: t, options: { breakLine: i < lines.length - 1 } })), { placeholder: "body" });
}
function slide(title) {
  const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: SEC });
  s.addText(title, { placeholder: "title" });
  n++;
  return s;
}
function lead(s, text, y = Y0, h = 0.5) {
  s.addText(text, { x: MX, y, w: CW, h, fontSize: 14, color: C.text1, margin: 0, valign: "top", isTextBox: true, objectName: "lead" });
}
function table(s, head, rows, colW, o = {}) {
  const fs = o.fontSize || 13;
  const cell = (t, opt) => ({ text: String(t), options: Object.assign({ fontSize: fs, color: C.text1, valign: "middle", margin: o.margin || [3, 6, 3, 6] }, opt) });
  const data = [head.map(h => cell(h, { bold: true, color: C.background1, fill: { color: C.text2 } }))];
  rows.forEach((r, i) => data.push(r.map((t, j) => cell(t, {
    fill: { color: i % 2 ? C.background2 : C.background1 },
    bold: j === 0 && o.boldFirst !== false,
    fontFace: (o.mono || []).includes(j) ? "Courier New" : undefined,
  }))));
  const total = colW.reduce((a, b) => a + b, 0);
  s.addTable(data, {
    x: o.x ?? MX, y: o.y ?? Y0, w: total, colW,
    border: { type: "solid", pt: 0.75, color: THEME.colors.accent6 },
    objectName: o.name || "table",
  });
}
function bullets(s, items, o = {}) {
  s.addText(items.map((t, i) => ({ text: t, options: { bullet: true, breakLine: i < items.length - 1 } })), {
    x: o.x ?? MX, y: o.y ?? Y0, w: o.w ?? CW, h: o.h ?? 2, fontSize: o.fontSize || 14, color: C.text1,
    paraSpaceAfter: 6, valign: "top", margin: 0, isTextBox: true, objectName: o.name || "bullets",
  });
}
function image(s, path, pxW, pxH, o = {}) {
  const bx = o.x ?? MX, by = o.y ?? Y0, bw = o.w ?? CW, bh = o.h ?? H0;
  const r = Math.min(bw / pxW, bh / pxH);
  const w = pxW * r, h = pxH * r;
  s.addImage({ path, x: bx + (o.left ? 0 : (bw - w) / 2), y: by, w, h, altText: o.alt || "그림", objectName: o.name || "picture" });
}
function card(s, x, y, w, h, title, body, o = {}) {
  s.addShape(pres.ShapeType.roundRect, { x, y, w, h, rectRadius: 0.08, fill: { color: o.fill || C.background2 }, line: { color: THEME.colors.accent6, width: 0.75 }, objectName: "card" });
  s.addText(title, { x: x + 0.2, y: y + 0.15, w: w - 0.4, h: 0.4, fontSize: 14, bold: true, color: o.titleColor || C.accent1, margin: 0, isTextBox: true, objectName: "card title" });
  s.addText(body, { x: x + 0.2, y: y + 0.6, w: w - 0.4, h: h - 0.75, fontSize: o.fontSize || 12, color: C.text1, margin: 0, valign: "top", isTextBox: true, paraSpaceAfter: 4, objectName: "card body" });
}
function steps(s, items, o = {}) {
  // numbered step chips in a row
  const y = o.y ?? Y0, h = o.h ?? 1.5, gap = 0.2;
  const w = (CW - gap * (items.length - 1)) / items.length;
  items.forEach(([t, d], i) => {
    const x = MX + i * (w + gap);
    s.addShape(pres.ShapeType.roundRect, { x, y, w, h, rectRadius: 0.08, fill: { color: C.background2 }, line: { color: THEME.colors.accent6, width: 0.75 }, objectName: "step" });
    s.addShape(pres.ShapeType.ellipse, { x: x + 0.15, y: y + 0.15, w: 0.42, h: 0.42, fill: { color: C.accent1 }, line: { color: C.accent1 }, objectName: "step no bg" });
    s.addText(String(i + 1 + (o.start || 0)), { x: x + 0.15, y: y + 0.15, w: 0.42, h: 0.42, fontSize: 13, bold: true, color: C.background1, align: "center", valign: "middle", margin: 0, isTextBox: true, objectName: "step no" });
    s.addText(t, { x: x + 0.65, y: y + 0.13, w: w - 0.75, h: 0.46, fontSize: 13, bold: true, color: C.text2, margin: 0, valign: "middle", isTextBox: true, objectName: "step title" });
    s.addText(d, { x: x + 0.15, y: y + 0.68, w: w - 0.3, h: h - 0.78, fontSize: o.fontSize || 12, color: C.text1, margin: 0, valign: "top", isTextBox: true, objectName: "step body" });
  });
}
function code(s, text, o = {}) {
  s.addShape(pres.ShapeType.rect, { x: o.x ?? MX, y: o.y ?? Y0, w: o.w ?? CW, h: o.h ?? 2, fill: { color: C.background2 }, line: { color: THEME.colors.accent6, width: 0.75 }, objectName: "code bg" });
  s.addText(text, { x: (o.x ?? MX) + 0.15, y: (o.y ?? Y0) + 0.1, w: (o.w ?? CW) - 0.3, h: (o.h ?? 2) - 0.2, fontFace: "Courier New", fontSize: o.fontSize || 11, color: C.text1, margin: 0, valign: "top", isTextBox: true, objectName: "code" });
}
function note(s, text, y = 6.35) {
  s.addText(text, { x: MX, y, w: CW, h: 0.45, fontSize: 11, color: C.accent3, margin: 0, valign: "top", isTextBox: true, objectName: "note" });
}

// ---- layout estimate: where a table ends, so blocks can be stacked
function textW(s, fs, mono) {
  let w = 0;
  for (const ch of String(s)) w += ch.charCodeAt(0) > 0x2e80 ? fs : fs * (mono ? 0.6 : 0.56);
  return w;
}
function rowH(row, colW, fs, mono = []) {
  let lines = 1;
  row.forEach((c, j) => {
    const avail = colW[j] * 72 - 13;
    let n = 0;
    String(c).split("\n").forEach(part => { n += Math.max(1, Math.ceil(textW(part, fs, mono.includes(j)) / avail)); });
    lines = Math.max(lines, n);
  });
  return (lines * fs * 1.2 + 9) / 72;
}
const WARN = [];
// table that returns its estimated bottom y
function T(s, head, rows, colW, o = {}) {
  const fs = o.fontSize || 12, y = o.y ?? Y0;
  table(s, head, rows, colW, Object.assign({ boldFirst: false }, o, { y, fontSize: fs }));
  const b = y + rowH(head, colW, fs) + rows.reduce((a, r) => a + rowH(r, colW, fs, o.mono || []), 0);
  if (b > 6.9) WARN.push(`${s.__t} table ends ${b.toFixed(2)}`);
  return b;
}
function S(title) { const s = slide(title); s.__t = title; return s; }
function sub(s, text, y) {
  s.addText(text, { x: MX, y, w: CW, h: 0.32, fontSize: 13, bold: true, color: C.accent1, margin: 0, isTextBox: true, objectName: "sub" });
  return y + 0.36;
}
function shot(s, x, y, w, h, label) {
  s.addShape(pres.ShapeType.rect, { x, y, w, h, fill: { color: C.background2 }, line: { color: THEME.colors.accent6, width: 1, dashType: "dash" }, objectName: "shot frame" });
  s.addText(label, { x: x + 0.2, y, w: w - 0.4, h, fontSize: 12, color: C.accent3, align: "center", valign: "middle", margin: 0, isTextBox: true, objectName: "shot label" });
}
const DG = D + "diagrams/export/";
const sizeOf = (p) => { const b = require("fs").readFileSync(p); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

// section slide: long lists go in two columns
function section2(title, lines) {
  if (lines.length <= 8) return section(title, lines);
  SEC = title;
  pres.addSection({ title });
  const s = pres.addSlide({ masterName: "SECTION", sectionTitle: SEC });
  s.addText(title, { placeholder: "title" });
  const half = Math.ceil(lines.length / 2);
  [lines.slice(0, half), lines.slice(half)].forEach((col, k) => {
    s.addText(col.map((t, i) => ({ text: t, options: { breakLine: i < col.length - 1 } })),
      { x: 0.9 + k * 5.8, y: 3.85, w: 5.6, h: 2.6, fontSize: 16, color: THEME.colors.accent5, align: "left", valign: "top", isTextBox: true, objectName: "section list " + (k + 1) });
  });
}

// ================= 표지, 개정 이력, 목차
{
  pres.addSection({ title: "표지" });
  SEC = "표지";
  const c = pres.addSlide({ masterName: "COVER", sectionTitle: SEC });
  c.addText("gaia-api-service 사용자 메뉴얼", { placeholder: "title" });
  c.addText([
    { text: "사내 데이터 분석 Agent 서비스", options: { breakLine: true } },
    { text: "초안 v0.2", options: {} },
  ], { placeholder: "body" });

  let s = S("개정 이력");
  T(s, ["버전", "일자", "내용", "작성", "검토"], [
    ["0.1", "2026-12-01", "초안 작성", "", ""],
    ["0.2", "2026-12-01", "API 키와 권한, executor, batch, 관리자 기능을 별도 장으로 추가. 워크플로우 문서 규격 반영", "", ""],
    ["", "", "", "", ""],
  ], [1.2, 1.8, 6.33, 1.5, 1.5], { fontSize: 13 });
  bullets(s, [
    "gaia-api-service는 API 백엔드이므로 이 문서는 API를 호출하는 사용자를 중심으로 씁니다. 웹 화면 사용법은 부록 A에 있습니다.",
    "이 문서만 보고 호출할 수 있도록 경로, 요청과 응답, 오류, 권한을 모두 적었습니다. executor와 batch는 이 서비스를 통해서만 호출하므로 두 서비스의 API도 여기에 적습니다.",
    "접속 주소, 계정, API 키 같은 환경별 실제 값은 적지 않습니다. 운영 담당자에게 받습니다.",
    "숫자 한도는 config.yml의 기본값이고 설정 키 이름을 함께 적었습니다. 운영 설정에 따라 달라질 수 있습니다(부록 C).",
    "부록 A의 점선 상자는 실제 화면을 찍어 넣을 자리입니다.",
  ], { y: 3.0, h: 3.2 });

  const tocA = [
    ["1. 개요", ["1.1 문서 개요", "1.2 서비스 개요", "1.3 주요 개념", "1.4 분석 한 건의 흐름", "1.5 API 한눈에 보기"]],
    ["2. 시작하기", ["2.1 기준 경로와 공통 규칙", "2.2 브라우저 인증 (SSO)", "2.3 API 키 인증", "2.4 내 정보와 모델", "2.5 오류 응답"]],
    ["3. 대화와 분석", ["3.1 프로젝트", "3.2 세션과 메시지", "3.3 에이전트 실행", "3.4 실시간 이벤트 (SSE)", "3.5 사용자 확인 (HITL)", "3.6 결과물"]],
    ["4. 워크플로우와 메모리", ["4.1 워크플로우 (API, 공개, 문서 규격, 검증)", "4.2 skill, tool 카탈로그", "4.3 프로젝트 메모리"]],
    ["5. API 키와 권한", ["5.1 호출자와 권한", "5.2 API 키", "5.3 사용자와 조회 범위", "5.4 프로젝트, 세션 헤더", "5.5 응답 헤더와 멱등성", "5.6 제한과 공통 오류"]],
  ];
  const tocB = [
    ["6. executor", ["6.1 특성과 개념", "6.2 경로와 권한", "6.3 한 번 실행 (SINGLE)", "6.4 실행 제출", "6.5 이어서 실행 (MULTI)", "6.6 상태", "6.7 목록과 상태 조회", "6.8 결과 읽기", "6.9 노트북", "6.10 이벤트 이력", "6.11 결과물", "6.12 취소, 재시도", "6.13 화면에서의 조회", "6.14 오류 코드", "6.15 제약"]],
    ["7. batch", ["7.1 특성과 개념", "7.2 기본 흐름", "7.3 경로와 권한", "7.4 헤더 규칙", "7.5 스크립트와 버전", "7.6 배치 등록", "7.7 일정", "7.8 정책", "7.9 배치 수정", "7.10 켜기와 끄기", "7.11 실행 (Run)", "7.12 결과 받기", "7.13 대화 노트북 등록", "7.14 배치 리포트", "7.15 오류 코드", "7.16 제약"]],
    ["8. 관리자 기능", ["8.1 관리자 권한", "8.2 사용자 관리", "8.3 API 키 관리", "8.4 실행 관리", "8.5 executor 운영 경로"]],
    ["9. 문제 해결", ["9.1 오류 코드", "9.2 자주 겪는 상황", "9.3 문의할 때"]],
    ["부록", ["A. 화면별 기능", "B. 화면과 API 대응", "C. 한도와 설정값"]],
  ];
  const cw = (CW - 0.2 * 4) / 5;
  [["목차 (1/2)", tocA, 12], ["목차 (2/2)", tocB, 11]].forEach(([title, toc, fs]) => {
    s = S(title);
    toc.forEach(([h, items], i) => {
      const x = MX + i * (cw + 0.2);
      s.addShape(pres.ShapeType.roundRect, { x, y: Y0, w: cw, h: 5.5, rectRadius: 0.08, fill: { color: C.background2 }, line: { color: THEME.colors.accent6, width: 0.75 }, objectName: "toc card" });
      s.addText(h, { x: x + 0.18, y: Y0 + 0.15, w: cw - 0.36, h: 0.5, fontSize: 15, bold: true, color: C.accent1, margin: 0, isTextBox: true, objectName: "toc head" });
      s.addText(items.map((it, k) => ({ text: it, options: { breakLine: k < items.length - 1 } })), { x: x + 0.18, y: Y0 + 0.72, w: cw - 0.36, h: 4.65, fontSize: fs, color: C.text1, margin: 0, valign: "top", paraSpaceAfter: fs === 12 ? 7 : 3, isTextBox: true, objectName: "toc items" });
    });
  });
}

// ================= 1. 개요
section2("1. 개요", ["1.1 문서 개요", "1.2 서비스 개요", "1.3 주요 개념", "1.4 분석 한 건의 흐름", "1.5 API 한눈에 보기"]);
{
  let s = S("1.1 문서 개요");
  const w = (CW - 0.3 * 2) / 3;
  card(s, MX, Y0, w, 1.7, "목적", "gaia-api-service의 API로 대화와 데이터 분석을 요청하고 결과를 받는 방법, 그리고 이 서비스를 통해 executor와 batch를 호출하는 방법을 이 문서만으로 알 수 있게 합니다.");
  card(s, MX + w + 0.3, Y0, w, 1.7, "대상", "API를 호출하는 화면 개발자, 다른 서비스와 에이전트의 개발자, 웹 화면에서 분석을 요청하는 사용자, 사용자와 API 키를 관리하는 관리자.");
  card(s, MX + 2 * (w + 0.3), Y0, w, 1.7, "범위", "이 서비스로 부를 수 있는 API 전체와 화면. executor와 batch 중계, 관리자 API를 포함합니다. 서버 배포와 장애 대응 절차는 이 문서의 범위가 아닙니다.");
  let y = sub(s, "사용자 유형과 읽을 곳", 3.2);
  T(s, ["사용자", "쓰는 방법", "인증", "읽을 곳"], [
    ["화면 사용자", "웹 화면(Analysis Agent)에서 채팅으로 분석을 요청", "사내 SSO 로그인", "1장, 부록 A"],
    ["화면 개발자", "브라우저에서 API를 호출하는 프론트엔드를 만듦", "SSO 로그인 쿠키와 CSRF 토큰", "2장, 3장, 4장, 부록 B"],
    ["다른 서비스, 에이전트", "서버에서 API를 호출해 코드 실행(executor)과 배치(batch)를 씀", "API 키와 사용자 헤더", "2.3절, 5장, 6장, 7장"],
    ["관리자", "사용자와 API 키를 관리하고 실행과 런타임을 살핌", "SSO 로그인(role이 admin)", "5장, 8장, 부록 A.9"],
  ], [2.4, 5.0, 2.7, 2.23], { y });

  s = S("1.2 서비스 개요");
  lead(s, "gaia-api-service는 채팅으로 데이터 분석을 요청하는 Agent 서비스의 API입니다. 분석하고 싶은 내용을 글로 보내면 Agent가 계획을 세우고, 분석 코드를 실행하고, 결과를 답변과 표, 그림, 노트북으로 돌려줍니다.", Y0, 0.8);
  y = T(s, ["할 수 있는 일", "설명", "API", "절"], [
    ["대화와 분석", "질문에 답하고, 데이터 분석을 계획부터 결과까지 수행", "/projects, /sessions, /runs", "3.1~3.5"],
    ["결과 다시 보기", "리포트, 노트북, 그림을 다시 열어 봄", "/artifacts, /view/artifacts", "3.6"],
    ["워크플로우", "자주 하는 분석 절차를 저장해 다음에 추천받음", "/workflows, /catalog", "4.1, 4.2"],
    ["프로젝트 메모리", "프로젝트에서 Agent가 기억할 내용을 관리", "/projects/{id}/memory", "4.3"],
    ["코드 실행 (executor)", "Python 코드를 Jupyter 커널에서 실행하고 실행 기록과 결과물을 조회", "/executor", "6장"],
    ["배치 (batch)", "노트북을 일정에 따라 반복 실행하고 리포트를 받음", "/batch, /batch-reports", "7장"],
    ["관리", "사용자, API 키, 실행과 런타임 관리(관리자)", "/admin, /executor", "8장"],
  ], [2.4, 5.6, 2.9, 1.43], { y: 2.15, fontSize: 11.5, mono: [2] });
  bullets(s, [
    "executor와 batch는 별도 서비스이지만 호출자는 이 서비스에만 접속합니다. 이 서비스가 호출자를 확인하고, 호출자의 tenant와 사용자를 붙여 자기 키로 대신 호출합니다. 두 서비스의 주소와 키는 호출자에게 주지 않습니다.",
    "분석 코드는 executor의 Jupyter 런타임에서 실행됩니다. 배치의 등록과 일정 실행은 batch가 맡고, 이 서비스는 성공한 배치 실행의 리포트를 만듭니다.",
  ], { y: y + 0.2, h: 1.5, fontSize: 12.5 });

  s = S("1.3 주요 개념");
  T(s, ["용어", "뜻", "API에서"], [
    ["프로젝트", "대화를 묶는 단위. 같은 프로젝트의 대화는 프로젝트 지침과 공유 메모리를 함께 씀. 처음 로그인하면 기본 프로젝트가 하나 생김", "/projects/{id}"],
    ["세션", "대화 하나. 제목과 코드 레벨을 가짐", "/sessions/{id}"],
    ["메시지", "화면에 보이는 대화 내용. 사용자 글과 Agent의 확정 답변", "/sessions/{id}/messages"],
    ["run", "메시지 하나를 Agent가 처리하는 작업 단위(턴). 한 세션에 진행 중인 run은 하나", "/runs/{id}"],
    ["이벤트", "run이 진행되며 내는 알림. 답변 글, 도구 호출, 실행 결과, 확인 요청", "/sessions/{id}/events"],
    ["확인 요청 (HITL)", "Agent가 사용자의 판단이 필요할 때 멈추고 묻는 것. 질문, 계획 승인, 코드 승인, 워크플로우 저장", "hitl_request 이벤트"],
    ["실행 (execution)", "executor가 분석 코드를 돌린 기록. 단계별 결과와 노트북을 가짐", "/executor/executions/{id}"],
    ["결과물 (artifact)", "분석이 만든 리포트(.md)와 노트북(.ipynb)", "/artifacts/{id}"],
    ["워크플로우", "분석 절차를 skill과 tool의 순서로 저장한 것. 비슷한 질문에 계획 후보로 추천됨", "/workflows/{id}"],
    ["skill, tool", "skill은 분석 단계, tool은 그 안에서 실행되는 함수", "/catalog"],
    ["코드 레벨", "Agent가 코드를 직접 작성해도 되는 범위. 1(tool만)부터 4(자유 코드)", "code_level"],
  ], [2.2, 7.3, 2.83], { fontSize: 11.5, mono: [2] });

  s = S("1.4 분석 한 건의 흐름");
  const p = DG + "07-user-flow-1.png";
  const [pw, ph] = sizeOf(p);
  image(s, p, pw, ph, { y: Y0, h: 4.6, alt: "분석 한 건의 흐름" });
  note(s, "API로는 메시지 전송(POST runs), 진행 수신(SSE), 확인 답(POST runs의 command), 결과 조회(artifacts) 순서로 호출합니다. 자세한 호출 순서는 3.3절에 있습니다.", 6.1);

  s = S("1.5 API 한눈에 보기");
  T(s, ["묶음", "경로 (/api/v1 아래)", "하는 일", "절"], [
    ["인증", "/auth/login/sso, /auth/session, /auth/logout", "SSO 로그인, 로그인 확인, 로그아웃", "2.2"],
    ["사용자, 모델", "/users/me, /users/lookup, /models", "내 정보와 권한, 사용자 이름 조회, 고를 수 있는 모델", "2.4"],
    ["프로젝트", "/projects, /projects/{id}", "프로젝트 목록, 생성, 수정, 삭제", "3.1"],
    ["세션, 메시지", "/projects/{id}/sessions, /sessions/{id}, /sessions/{id}/messages", "대화 생성과 목록, 제목과 코드 레벨, 대화 기록", "3.2"],
    ["에이전트 실행", "/sessions/{id}/runs, /runs/{id}, /runs/{id}/cancel", "메시지 전송, 확인 답, 상태 조회, 취소", "3.3"],
    ["이벤트", "/sessions/{id}/events, /runs/{id}/events", "실시간 진행(SSE), 저장된 이벤트 다시 받기", "3.4"],
    ["결과물", "/artifacts/{id}, /sessions/{id}/outputs, /images/{id}", "리포트와 노트북, 결과 그림, 보낸 이미지", "3.6"],
    ["워크플로우", "/workflows, /workflows/search, /catalog/skills, /catalog/tools", "분석 절차 저장, 검색, skill과 tool 목록", "4.1, 4.2"],
    ["메모리", "/projects/{id}/memory", "프로젝트 공유 메모리 조회, 수정, 이력", "4.3"],
    ["executor", "/executor/executions, /executor/artifacts", "코드 실행 제출, 상태와 결과 조회, 결과물(executor 중계)", "6장"],
    ["batch", "/batch/scripts, /batch/batches, /batch/runtimes, /batch-reports", "스크립트와 배치 등록, 실행(batch 중계), 배치 리포트", "7장"],
    ["관리자", "/admin/users, /admin/api-clients", "사용자 관리, API 키 발급과 폐기", "8장"],
  ], [1.8, 5.4, 4.1, 1.03], { fontSize: 11.5, mono: [1] });
  note(s, "리포트와 노트북을 렌더링한 화면은 /api/v1 밖의 /view/artifacts/{id}입니다. 배치 스크립트 버전은 /view/batch-scripts/{script_id}/versions/{version_id}로 엽니다.", 6.45);
}

// ================= 2. 시작하기
section2("2. 시작하기", ["2.1 기준 경로와 공통 규칙", "2.2 브라우저 인증 (SSO)", "2.3 API 키 인증", "2.4 내 정보와 모델", "2.5 오류 응답"]);
{
  let s = S("2.1 기준 경로와 공통 규칙");
  T(s, ["항목", "규칙"], [
    ["기준 경로", "/api/v1. 이 문서의 경로는 따로 적지 않으면 모두 이 아래입니다"],
    ["API 문서", "/docs(Swagger)와 /openapi.json에 전체 스키마가 있습니다. DOCS_ENABLED가 true인 환경에서만 열립니다(기본 false, 로컬 개발 환경에서 켬)"],
    ["본문", "요청과 응답은 JSON입니다. 시각은 시간대가 붙은 ISO 8601입니다"],
    ["목록", "세션, 메시지, run, 카탈로그, 배치 리포트 목록은 {items, next_cursor}입니다. next_cursor를 그대로 ?cursor=에 넘기면 다음(더 오래된) 페이지를 받습니다. limit은 1~200, 기본 50입니다. 프로젝트와 워크플로우 목록은 배열 그대로입니다"],
    ["요청 ID", "모든 응답에 X-Request-ID 헤더가 붙습니다. 요청에 X-Request-ID(영문, 숫자, ._:- 128자 이내)를 보내면 그 값을 쓰고, 없으면 서버가 만듭니다. 서버 로그에 같은 값이 남으므로 문의할 때 함께 전달합니다"],
    ["멱등성 키", "실행 요청(POST runs)에 Idempotency-Key 헤더를 주면, 같은 키로 다시 보낸 요청은 처음 결과를 그대로 받습니다. RUN_REQUEST_RETENTION_DAYS(기본 1일) 동안 기억하고, 같은 키에 본문이 다르면 409입니다. 배치 쓰기 요청은 이 헤더가 필수입니다"],
    ["요청 크기", "요청 하나가 REQUEST_MAX_BYTES(기본 32MB)를 넘으면 413 TOO_LARGE입니다"],
    ["오류", "모든 오류는 {error: {code, message, details, context}} 모양입니다(2.5절)"],
  ], [2.0, 10.33], { boldFirst: true });

  s = S("2.2 브라우저 인증 (SSO)");
  steps(s, [
    ["로그인으로 이동", "GET /api/v1/auth/login/sso?return_to=/\nXHR이 아니라 페이지 이동으로 호출합니다. SSO를 거쳐 화면으로 돌아옵니다."],
    ["로그인 확인", "GET /api/v1/auth/session\n{user_id, csrf_token, expires_at}을 받습니다. 401이면 1번으로 이동합니다."],
    ["API 호출", "쿠키를 함께 보냅니다(credentials: \"include\"). GET이 아닌 요청에는 X-CSRF-Token 헤더가 필요합니다."],
    ["로그아웃", "POST /api/v1/auth/logout\n이 서비스의 로그인만 끝냅니다. SSO 전체 로그아웃은 아닙니다."],
  ], { y: Y0, h: 1.95, fontSize: 11.5 });
  code(s, [
    "const { csrf_token } = await (await fetch(\"/api/v1/auth/session\", { credentials: \"include\" })).json();",
    "await fetch(`/api/v1/sessions/${sessionId}/runs`, {",
    "  method: \"POST\", credentials: \"include\",",
    "  headers: { \"Content-Type\": \"application/json\", \"X-CSRF-Token\": csrf_token },",
    "  body: JSON.stringify({ input: { content: \"지난주 수율 추이 분석해줘\" } }),",
    "});",
  ].join("\n"), { y: 3.4, h: 1.35, fontSize: 11 });
  T(s, ["항목", "내용"], [
    ["처음 로그인", "사용자가 자동으로 등록되고 기본 프로젝트가 하나 만들어집니다"],
    ["로그인 유지", "SESSION_TTL_SECONDS(기본 30분) 동안 호출이 없거나 로그인한 지 SESSION_MAX_SECONDS(기본 12시간)가 지나면 풀립니다. 이후 호출은 401 LOGIN_REQUIRED이고 다시 로그인으로 이동합니다. 진행 중이던 run은 계속됩니다"],
    ["다른 주소의 화면", "화면이 API와 다른 origin이면 운영 담당자에게 CORS_ORIGINS 등록을 요청합니다"],
  ], [2.0, 10.33], { y: 4.95, fontSize: 11.5, boldFirst: true });

  s = S("2.3 API 키 인증");
  lead(s, "브라우저가 아닌 호출자(다른 서비스, 에이전트)는 쿠키 없이 API 키와 사용자를 헤더로 보냅니다. CSRF 토큰은 필요 없습니다. 키는 운영 담당자(관리자)가 시스템 화면에서 발급합니다.", Y0, 0.75);
  let y = T(s, ["헤더", "필수", "규칙"], [
    ["X-Api-Key", "필수", "발급받은 키. 모르는 키와 폐기된 키는 401 INVALID_API_KEY"],
    ["X-User-Id", "필수", "누구의 이름으로 호출하는지. 이 서비스의 사용자 ID 또는 사번. 없거나 형식이 틀리면 400 INVALID_IDENTITY, 등록되지 않았거나 비활성 사용자면 403. 모델과 카탈로그 조회는 생략할 수 있습니다"],
    ["X-Project-Id", "선택", "경로의 프로젝트와 다르면 400. 배치 등록에서는 배치가 속할 프로젝트를 정합니다"],
    ["X-Session-Id", "선택", "경로의 세션과 다르면 400"],
  ], [2.2, 1.0, 9.13], { y: 2.1, mono: [0] });
  code(s, [
    "curl -H \"X-Api-Key: $API_KEY\" -H \"X-User-Id: <사번>\" \\",
    "     https://<서비스 주소>/api/v1/projects",
  ].join("\n"), { y: y + 0.2, h: 0.7, fontSize: 11 });
  bullets(s, [
    "키 원문은 발급할 때 한 번만 보입니다. 잃어버리면 재발급을 요청합니다. 재발급하면 이전 키는 바로 끊깁니다.",
    "같은 요청에 로그인 쿠키가 있으면 쿠키로만 판정하고 헤더는 무시합니다.",
    "관리자 API(/admin/...)는 키로 부를 수 없습니다(403). 키로 한 요청은 감사 로그에 남습니다.",
    "키의 종류(일반키, 마스터키), tenant, 호출자별 권한은 5장에, executor와 batch 호출은 6장과 7장에 있습니다.",
  ], { y: y + 1.1, h: 1.9, fontSize: 12.5 });

  s = S("2.4 내 정보와 모델");
  y = T(s, ["Method", "Path", "응답과 쓰임"], [
    ["GET", "/users/me", "{user, default_project_id, permissions}. user는 {id, employee_id, name, department, email, role, is_active}. 화면을 열 때 기본 프로젝트를 정하는 데 씁니다"],
    ["GET", "/users/lookup?ids=a,b", "{id: {id, employee_id, name, department}}. 실행 기록에 나오는 사용자 ID를 이름으로 바꿀 때 씁니다. 한 번에 200개까지, 일반 사용자는 본인 ID만 조회됩니다"],
    ["GET", "/models", "{items: [{name, label, default, input, max_images}]}. 고를 수 있는 모델 목록입니다"],
  ], [1.0, 2.7, 8.63], { mono: [0, 1] });
  y = sub(s, "permissions: 메뉴와 탭을 보여 줄지는 이 값으로 정합니다. 역할(user.role)을 비교해 판단하지 않습니다.", y + 0.2);
  y = T(s, ["값", "true일 때 보여 주는 것"], [
    ["system", "시스템 화면(관리자 API)"],
    ["all_executions", "실행 이력의 사용자 필터(모든 사용자의 실행)"],
    ["execution_internals", "실행 상세의 진단, 시도 탭"],
  ], [2.6, 9.73], { y, fontSize: 11.5, mono: [0] });
  y = sub(s, "모델: 요청의 model에는 name을 보내고, 화면에는 label(없으면 name)을 보여 줍니다.", y + 0.2);
  T(s, ["필드", "뜻"], [
    ["default", "model을 생략했을 때 쓰는 기본 모델"],
    ["input", "[\"text\"] 또는 [\"text\", \"image\"]. image가 있는 모델만 이미지를 받습니다"],
    ["max_images", "한 번에 보낼 수 있는 이미지 장수"],
  ], [2.6, 9.73], { y, fontSize: 11.5, mono: [0] });

  s = S("2.5 오류 응답");
  lead(s, "모든 오류는 같은 모양입니다. executor와 batch를 거쳐 온 오류도 이 모양으로 옵니다.", Y0, 0.4);
  code(s, [
    "{\"error\": {",
    "  \"code\": \"INVALID_BODY\",",
    "  \"message\": \"Invalid request.\",",
    "  \"details\": [{\"location\": [\"body\", \"input\", \"content\"], \"type\": \"too_long\",",
    "               \"message\": \"List should have at most 50 items\",",
    "               \"context\": {\"max_length\": 50}}],",
    "  \"context\": {\"run\": {\"id\": \"...\"}}",
    "}}",
  ].join("\n"), { y: 1.75, h: 1.8, fontSize: 11 });
  y = T(s, ["필드", "뜻", "쓰는 법"], [
    ["code", "기계가 읽는 코드. 대문자 snake_case(예: SESSION_BUSY)", "화면 문구와 분기는 이 값으로 정합니다. 전체 목록은 9.1절"],
    ["message", "개발자용 영문 설명", "사용자에게 그대로 보여 주지 않는 것을 권합니다"],
    ["details[]", "잘못된 값마다 하나. location(요청 안의 위치), type(이유), message, context(판단 근거 값)", "location으로 해당 입력칸을 찾아 그 옆에 message를 보여 줍니다. 요청 전체에 대한 오류면 빈 목록입니다"],
    ["context", "특정 값에 묶이지 않는 정보. 없으면 빠집니다", "예: SESSION_BUSY의 진행 중인 run, UNKNOWN_MODEL의 모델 목록"],
  ], [1.5, 5.3, 5.53], { y: 3.75, fontSize: 11.5, mono: [0] });
  note(s, "화면은 입력값을 미리 막지 말고 그대로 보낸 뒤 서버의 오류를 보여 주는 것을 권합니다. 한도와 검증 기준은 서버 설정에 따라 달라질 수 있기 때문입니다.", y + 0.15);
}

// ================= 3. 대화와 분석
section2("3. 대화와 분석", ["3.1 프로젝트", "3.2 세션과 메시지", "3.3 에이전트 실행", "3.4 실시간 이벤트 (SSE)", "3.5 사용자 확인 (HITL)", "3.6 결과물"]);
{
  let s = S("3.1 프로젝트");
  let y = T(s, ["Method", "Path", "설명"], [
    ["GET", "/projects", "내가 속한 프로젝트 목록(배열)"],
    ["POST", "/projects", "생성. {name, description?, system_prompt?, code_level?}"],
    ["GET", "/projects/{id}", "프로젝트 하나"],
    ["PATCH", "/projects/{id}", "바꿀 항목만 보냅니다"],
    ["DELETE", "/projects/{id}", "삭제(204). 기본 프로젝트는 삭제할 수 없습니다"],
  ], [1.1, 2.6, 8.63], { mono: [0, 1] });
  y = sub(s, "항목", y + 0.25);
  y = T(s, ["필드", "뜻", "제한"], [
    ["name", "프로젝트 이름", "1~200자"],
    ["description", "무엇을 하는 프로젝트인지", ""],
    ["system_prompt", "프로젝트 지침. 이 프로젝트의 모든 대화에서 Agent가 따릅니다. 예: 사용할 데이터, 용어, 답변 형식", "8,000자 이하"],
    ["code_level", "새 대화의 코드 레벨 기본값. null이면 서비스 기본값(DEFAULT_CODE_LEVEL)", "1~4 또는 null"],
    ["is_default", "처음 로그인할 때 만들어진 기본 프로젝트인지", "읽기 전용"],
  ], [2.0, 7.9, 2.43], { y, fontSize: 11.5, mono: [0] });
  bullets(s, [
    "진행 중인 run이 있는 프로젝트는 삭제할 수 없습니다(409). 먼저 run을 취소합니다.",
    "삭제하면 그 프로젝트의 대화가 목록에서 사라지고, 열려 있는 분석 코드 실행도 취소됩니다.",
  ], { y: y + 0.2, h: 0.9, fontSize: 12.5 });

  s = S("3.2 세션과 메시지");
  y = T(s, ["Method", "Path", "설명"], [
    ["POST", "/projects/{id}/sessions", "대화 생성. {input?, title?, code_level?, model?}. input이 있으면 대화를 만들고 바로 첫 턴을 시작합니다(응답 {session, run}). 첫 턴이 거절되면(모델 이름 오류 등) 대화도 만들지 않습니다"],
    ["GET", "/projects/{id}/sessions", "대화 목록(최근 수정순). active_run_id가 있으면 작업 중인 대화입니다"],
    ["GET", "/sessions/{id}", "대화 하나"],
    ["PATCH", "/sessions/{id}", "title, code_level(1~4, null이면 프로젝트 기본값) 변경"],
    ["DELETE", "/sessions/{id}", "대화 삭제(204). 작업 중이면 그 작업도 중지됩니다"],
    ["GET", "/sessions/{id}/messages", "대화 기록(읽기 전용). 최근 limit개를 오래된 것부터 주고, next_cursor로 더 이전 메시지를 받습니다"],
  ], [1.1, 3.0, 8.23], { fontSize: 11.5, mono: [0, 1] });
  y = sub(s, "응답에서 눈여겨볼 값", y + 0.2);
  T(s, ["값", "뜻"], [
    ["title_source", "제목이 어떻게 붙었는지. initial(첫 메시지 앞부분), auto(첫 답변 뒤 모델이 요약), user(직접 바꿈, 이후 자동으로 바뀌지 않음)"],
    ["effective_code_level", "실제로 적용되는 코드 레벨. 세션, 프로젝트, 서비스 기본값 순으로 정해집니다"],
    ["messages[].role", "user 또는 assistant. assistant 메시지는 확정 답변(message_final)만 남습니다"],
    ["messages[].run_id", "그 메시지를 만든 run. GET /runs/{id}/events로 그 턴의 진행 과정을 다시 그립니다"],
    ["messages[].attachments", "user 메시지에는 보낸 이미지({kind: image, image_id, name, width, height}), assistant 메시지에는 리포트와 노트북"],
  ], [2.6, 9.73], { y, fontSize: 11.5, mono: [0] });

  s = S("3.3 에이전트 실행: 요청 보내기");
  lead(s, "POST /api/v1/sessions/{id}/runs 하나로 새 질문과 확인 답을 모두 보냅니다. 본문에는 input과 command 중 정확히 하나를 담습니다. 응답은 202 {run, resumed}이고, 진행은 SSE로 받습니다(3.4절).", Y0, 0.75);
  code(s, [
    "// 새 턴: content는 문자열",
    "{\"input\": {\"content\": \"지난주 수율 추이 분석해줘\"}, \"model\": \"<모델 name>\"}",
    "",
    "// 새 턴, 이미지와 함께: content는 block 목록",
    "{\"input\": {\"content\": [",
    "   {\"type\": \"text\", \"text\": \"이 웨이퍼 맵에서 이상 패턴 찾아줘\"},",
    "   {\"type\": \"image\", \"base64\": \"iVBOR...\", \"mime_type\": \"image/png\", \"name\": \"wafer.png\"}",
    " ]}}",
    "",
    "// 재개: 기다리던 확인 요청의 interrupt_id와 답(3.5절)",
    "{\"command\": {\"resume\": {\"interrupt_id\": \"...\", \"value\": {\"action\": \"approve\", \"index\": 0}}}}",
  ].join("\n"), { y: 2.1, h: 2.45, fontSize: 11 });
  T(s, ["항목", "규칙"], [
    ["content", "문자열, 또는 text와 image block 목록(50개 이하). text 하나는 20,000자 이하"],
    ["model", "GET /models의 name. 생략하면 기본 모델"],
    ["응답", "새 턴이면 resumed: false와 새 run, 재개면 resumed: true와 기다리던 그 run(같은 id)"],
    ["Idempotency-Key", "선택 헤더. 네트워크 오류로 다시 보낼 때 같은 키를 쓰면 run이 두 번 만들어지지 않습니다"],
  ], [2.2, 10.13], { y: 4.75, fontSize: 11.5, mono: [0] });

  s = S("3.3 에이전트 실행: 이미지와 확인 대기 중 입력");
  y = sub(s, "이미지", Y0);
  y = T(s, ["항목", "규칙", "설정 키"], [
    ["형식", "image/png, image/jpeg, image/webp", ""],
    ["크기", "장당 10MB, 한 요청의 합계 20MB(기본값). 넘으면 413 IMAGE_TOO_LARGE", "IMAGE_MAX_BYTES, IMAGE_MAX_TOTAL_BYTES"],
    ["장수", "고른 모델의 max_images까지. 넘으면 422 INVALID_IMAGE(details의 context에 limit, requested)", "모델 설정"],
    ["모델", "input에 image가 있는 모델만. 아니면 422 MODEL_NOT_MULTIMODAL", "모델 설정"],
    ["크기 조정", "긴 변이 1568px를 넘으면 서버가 줄여서 모델에 보냅니다", ""],
    ["기억 범위", "모델은 최근 3턴(기본값)의 이미지까지 봅니다", "IMAGE_CONTEXT_TURNS"],
    ["다시 보기", "대화 기록의 image_id로 GET /images/{image_id}", ""],
  ], [1.6, 7.2, 3.53], { y, fontSize: 11.5, mono: [2] });
  y = sub(s, "확인을 기다리는 중에 input을 보내면 그 글이 확인에 대한 답이 됩니다 (응답 resumed: true, 글은 대화 기록에 남음)", y + 0.25);
  T(s, ["기다리던 확인", "input 글의 처리"], [
    ["question", "질문에 대한 답"],
    ["plan_approval", "계획 수정 요청의 피드백"],
    ["code_approval, workflow_save", "거절로 처리하고 그 글을 Agent에게 전달"],
  ], [3.4, 8.93], { y, fontSize: 11.5, mono: [0] });

  s = S("3.3 에이전트 실행: run 상태와 취소");
  y = T(s, ["status", "뜻", "호출자가 할 일"], [
    ["queued", "접수되어 차례를 기다림. 동시에 처리하는 run 수에는 한도가 있습니다(전체 RUN_CONCURRENCY, 사용자별 RUN_USER_CONCURRENCY)", "기다림"],
    ["running", "Agent가 처리 중", "SSE로 진행 표시"],
    ["waiting_input", "사용자 확인을 기다림. run.waiting에 지금 질문이 있습니다", "답을 보냄(3.5절)"],
    ["waiting_executor", "분석 코드 실행을 기다림", "실행 단계 표시"],
    ["succeeded", "끝남. message_final이 확정 답변", "결과 표시"],
    ["failed", "실패. run.error에 사유", "사유를 보여 주고 다시 보내게 함"],
    ["cancelled", "취소됨", "입력창을 다시 엶"],
  ], [2.0, 7.4, 2.93], { fontSize: 11.5, mono: [0] });
  y = T(s, ["Method", "Path", "설명"], [
    ["GET", "/runs/{id}", "run 하나. {id, session_id, status, model, waiting, error, created_at, updated_at, finished_at}"],
    ["GET", "/sessions/{id}/runs", "그 대화의 run 이력"],
    ["POST", "/runs/{id}/cancel", "취소(202). 실행 중인 분석 코드도 함께 취소됩니다"],
  ], [1.1, 2.6, 8.63], { y: y + 0.25, fontSize: 11.5, mono: [0, 1] });
  bullets(s, [
    "한 대화에서 진행 중인 run은 하나입니다. 끝나기 전에 새 input을 보내면 409 SESSION_BUSY입니다(확인 대기 중이면 답으로 처리).",
    "run은 서버에서 진행되므로 브라우저를 닫거나 연결이 끊겨도 계속됩니다. 다시 열어 상태와 이벤트를 받으면 이어집니다.",
  ], { y: y + 0.2, h: 0.95, fontSize: 12.5 });

  s = S("3.3 에이전트 실행: 거절되는 경우");
  T(s, ["상태", "code", "언제", "대응"], [
    ["409", "SESSION_BUSY", "다른 턴이 돌고 있음. error.context.run에 진행 중인 run", "끝난 뒤 보내거나 취소"],
    ["409", "NOT_WAITING", "재개인데 기다리는 질문이 없음(이미 답했거나 끝남)", "run 상태를 다시 조회"],
    ["409", "STALE_INTERRUPT", "interrupt_id가 지금 질문이 아님. error.context.run.waiting에 현재 질문", "현재 질문으로 카드를 다시 그림"],
    ["409", "IDEMPOTENCY_CONFLICT", "같은 키에 다른 본문", "새 키로 보냄"],
    ["422", "INVALID_BODY", "input과 command가 둘 다 있거나 둘 다 없음, 형식 오류(details)", "요청 형식 확인"],
    ["422", "INVALID_ANSWER", "답이 질문과 맞지 않음. 예: 후보 번호 범위 밖, 필수 입력 빈칸(details)", "해당 칸 옆에 message 표시"],
    ["422", "UNKNOWN_MODEL", "model이 목록에 없음. error.context.models에 가능한 모델", "모델을 다시 고름"],
    ["422", "MODEL_NOT_MULTIMODAL", "글만 받는 모델에 이미지를 보냄. error.context.models에 이미지 가능한 모델", "모델을 바꿈"],
    ["422", "INVALID_IMAGE", "이미지가 아니거나 형식, 장수 초과", "이미지를 확인"],
    ["413", "IMAGE_TOO_LARGE", "이미지 크기 초과", "이미지를 줄임"],
    ["413", "TOO_LARGE", "요청 전체가 REQUEST_MAX_BYTES 초과", "나누어 보냄"],
  ], [0.8, 2.7, 6.0, 2.83], { fontSize: 11.5, mono: [1] });

  s = S("3.3 에이전트 실행: 호출 순서 예시");
  y = T(s, ["순서", "호출", "받는 것과 할 일"], [
    ["1", "GET /auth/session (또는 API 키 헤더)", "csrf_token. 이후 쓰기 요청의 X-CSRF-Token"],
    ["2", "GET /users/me, GET /models", "기본 프로젝트 ID, 고를 수 있는 모델"],
    ["3", "POST /projects/{pid}/sessions  {input}", "{session, run}. 대화를 만들고 첫 턴을 시작"],
    ["4", "GET /sessions/{sid}/events (SSE)", "token으로 답변 글, tool_call로 진행 단계를 받아 그림"],
    ["5", "hitl_request 이벤트 수신", "확인 카드를 그리고 사용자의 답을 받음"],
    ["6", "POST /sessions/{sid}/runs  {command: {resume}}", "{run, resumed: true}. 같은 run이 이어서 진행"],
    ["7", "run_status(waiting_executor), execution_progress, execution_completed", "분석 코드 실행 단계와 결과(표, 그림)를 그림"],
    ["8", "message_final, artifact 이벤트", "확정 답변과 리포트, 노트북 링크(/view/artifacts/{id})"],
    ["9", "POST /sessions/{sid}/runs  {input}", "같은 대화에서 다음 질문. 앞의 분석을 기억한 채로 답함"],
  ], [0.8, 5.4, 6.13], { fontSize: 11.5, mono: [1] });
  bullets(s, [
    "SSE를 쓸 수 없는 호출자는 GET /runs/{id}를 주기적으로 조회해 status를 보고, waiting_input이면 run.waiting의 질문에 답하고, 끝나면 GET /runs/{id}/events와 GET /sessions/{id}/messages로 결과를 받습니다. 이때 답변 글이 흘러나오는 token은 받을 수 없습니다.",
    "지난 대화를 다시 열 때는 GET /sessions/{id}/messages로 메시지를, 메시지의 run_id마다 GET /runs/{id}/events로 진행 과정을 받아 그립니다.",
  ], { y: y + 0.2, h: 1.4, fontSize: 12 });

  s = S("3.3 에이전트 실행: 코드 레벨");
  lead(s, "Agent가 분석할 때 등록된 tool만 쓸지, 코드를 직접 작성해도 되는지를 정하는 값입니다. 숫자가 클수록 Agent가 자유롭게 코드를 씁니다.", Y0, 0.75);
  y = T(s, ["레벨", "이름", "뜻"], [
    ["1", "tool만", "등록된 tool만 사용"],
    ["2", "연결 코드", "tool을 쓰고, tool 사이를 잇는 코드만 작성"],
    ["3", "tool 우선", "tool을 먼저 쓰고, 필요하면 새 함수를 작성"],
    ["4", "자유 코드", "코드를 자유롭게 작성"],
  ], [1.2, 2.4, 8.73], { y: 2.1 });
  y = sub(s, "정해지는 순서", y + 0.25);
  y = T(s, ["순서", "어디서", "바꾸는 법"], [
    ["1", "세션의 code_level", "PATCH /sessions/{id} {code_level}. null이면 2번으로"],
    ["2", "프로젝트의 code_level", "PATCH /projects/{id} {code_level}. null이면 3번으로"],
    ["3", "서비스 기본값 DEFAULT_CODE_LEVEL(기본 3)", "운영 설정"],
  ], [1.2, 4.6, 6.53], { y });
  note(s, "실제로 적용되는 값은 세션과 프로젝트 응답의 effective_code_level에 나옵니다. Agent가 직접 작성한 코드는 실행 전에 승인을 요청할 수 있습니다(3.5절 code_approval).", y + 0.2);

  // ---- 3.4 SSE
  s = S("3.4 실시간 이벤트 (SSE): 연결과 재연결");
  lead(s, "GET /api/v1/sessions/{id}/events 를 EventSource(withCredentials: true)로 엽니다. 각 이벤트의 event 이름이 type이고, data는 {id?, type, run_id, data}입니다.", Y0, 0.75);
  T(s, ["상황", "동작과 권장 처리"], [
    ["저장되는 이벤트", "id가 있는 이벤트는 저장됩니다. 재연결할 때 Last-Event-ID를 보내면 그 뒤부터 이어 받습니다. RUN_EVENT_RETENTION_DAYS(기본 30일) 동안 보관합니다"],
    ["저장되지 않는 이벤트", "token(답변 글 조각), activity(진행 문구), execution_progress(실행 단계 진행)는 실시간으로만 옵니다. 놓쳐도 message_final과 execution_completed로 결과는 받습니다"],
    ["커서 없이 연결", "진행 중인 run이 있으면 그 run의 이벤트를 처음부터 다시 받습니다"],
    ["연결 전에 run이 끝남", "짧은 턴은 POST 직후 연결하기 전에 끝날 수 있고, 이때는 아무 이벤트도 오지 않습니다. SSE를 연결한 뒤 GET /runs/{id}로 상태를 한 번 확인하고, 이미 끝났으면 GET /runs/{id}/events로 결과를 받습니다. 대화 화면을 열 때 SSE를 미리 열어 두면 이 확인이 필요 없습니다"],
    ["서버가 연결을 닫음", "서버가 실시간 이벤트를 놓쳤을 수 있으면 스트림을 닫습니다. EventSource는 자동으로 다시 연결해 놓친 저장 이벤트를 받습니다. 직접 구현한 클라이언트도 끊기면 Last-Event-ID로 다시 연결해야 합니다"],
    ["지난 턴 다시 보기", "GET /runs/{id}/events?types=execution_completed,artifact 처럼 저장된 이벤트를 종류로 걸러 받습니다"],
  ], [2.5, 9.83], { y: 2.1, fontSize: 11.5, boldFirst: true });

  s = S("3.4 실시간 이벤트 (SSE): 이벤트 종류 (1/2)");
  T(s, ["type", "data", "화면 처리"], [
    ["run_status", "{status, execution_id?, operation_id?, steps?}", "상태 표시. waiting_executor면 실행 중 단계, waiting_input이면 확인 카드"],
    ["token", "{text}", "답변 글을 이어 붙여 보여 줌. 뒤이어 tool_call이 오면 중간 출력으로 옮김"],
    ["message_final", "{content}", "확정 답변(Markdown). 대화 기록에 남는 것은 이것 하나"],
    ["tool_call", "{name, args, label}", "Agent가 하는 일. label(예: \"실행 계획 작성\")을 그대로 보여 줌"],
    ["agent_switched", "{agent: main | analyst, task?}", "담당 전환 표시(일반 대화와 데이터 분석 사이)"],
    ["activity", "시작 {id, kind, state: started, label}, 끝 {id, kind, state, elapsed_ms}", "오래 걸리는 작업의 진행 문구. 시작의 label을 띄우고 같은 id의 끝이 오면 내림"],
    ["hitl_request", "{interrupt_id, type, ...}", "확인 카드를 그림(3.5절)"],
    ["hitl_resolved", "{interrupt_id}", "카드를 닫음"],
    ["plan_approved, plan_revised", "계획 정보", "진행 단계로 표시"],
    ["plan_auto_approved", "{title, source: {workflow_id, revision, name, similarity}}", "확인 카드 없이 워크플로우로 바로 실행됨을 알림"],
    ["run_error", "{message}", "실패 사유 표시"],
  ], [2.4, 4.7, 5.23], { fontSize: 11, mono: [0, 1] });

  s = S("3.4 실시간 이벤트 (SSE): 이벤트 종류 (2/2)");
  let yy = T(s, ["type", "data", "화면 처리"], [
    ["execution_progress", "{event_type, status, step, error, reason?, paused_seconds?}", "분석 코드의 단계별 진행. 실행 단계를 다른 워커가 넘겨받는 중이라는 알림도 여기로 옴(정보 표시용)"],
    ["execution_completed", "{execution_id, results: [{call, tool, status, observations, stdout, images[], error}], error}", "실행 순서대로 담긴 단계 결과. 표와 그림을 그림. 그림 파일은 3.6절"],
    ["artifact", "{kind: report | notebook, artifact_id, title, lab_url}", "결과물 링크 /view/artifacts/{artifact_id}. 노트북은 lab_url로 JupyterLab에서 열기"],
    ["memory_updated", "{topic, title, content, version, updated_at, by: user | agent}", "프로젝트 메모리 주제의 본문이 바뀜"],
    ["workflow_saved", "{workflow_id, name}", "워크플로우 저장 알림"],
    ["context_summarized", "{messages, summary_chars}", "이전 대화가 요약으로 정리됨. 대화 중간에 구분선으로 표시"],
    ["session_titled", "{title}", "대화 제목이 자동으로 붙음. 목록과 머리글에 반영"],
  ], [2.4, 4.9, 5.03], { fontSize: 11, mono: [0, 1] });
  yy = sub(s, "답변 글을 다루는 법", yy + 0.25);
  bullets(s, [
    "token으로 흘러온 글 뒤에 tool_call이 오면 그 글은 답이 아니라 도구를 부르기 전의 중간 출력입니다(\"스킬을 확인하겠습니다\" 같은 진행 멘트). 채팅 답변에서 빼고 단계 표시 아래 접힌 영역에 따로 보여 줍니다.",
    "사용자에게 하는 말은 message_final 하나입니다. 지난 대화를 다시 열 때도 이것만 메시지로 남습니다.",
    "data의 모양은 type마다 정해져 있습니다. 위 두 표의 data 열에 적은 필드가 옵니다.",
  ], { y: yy, h: 1.6, fontSize: 12 });

  // ---- 3.5 HITL
  s = S("3.5 사용자 확인 (HITL): 흐름과 종류");
  steps(s, [
    ["확인 요청 수신", "hitl_request 이벤트 또는 run.waiting에서 interrupt_id와 type을 받습니다."],
    ["카드 표시", "type에 맞는 카드를 그리고 사용자의 답을 받습니다."],
    ["답 보내기", "POST /sessions/{id}/runs 에 command.resume {interrupt_id, value}를 보냅니다."],
    ["이어서 진행", "hitl_resolved가 오면 카드를 닫습니다. 같은 run이 계속됩니다."],
  ], { y: Y0, h: 1.45, fontSize: 11.5 });
  T(s, ["type", "언제", "받는 데이터", "답 (value)"], [
    ["question", "진행에 필요한 정보를 물을 때", "question, options[], fields[]", "문자열 답변, 또는 fields가 있으면 {<key>: 값}"],
    ["plan_approval", "분석을 시작하기 전 계획 확인", "candidates[], allow_reject_templates", "{action: approve, index, input_values?, overrides?}\n{action: revise, feedback}\n{action: cancel}\n{action: reject_templates}"],
    ["code_approval", "Agent가 직접 작성한 코드를 실행하기 전", "purpose, code, code_level", "{approve: true, code?: 수정한 코드}\n{approve: false, feedback?}"],
    ["workflow_save", "분석이 끝난 뒤 워크플로우로 저장할지", "name, user_queries[], tags[], document, excluded_custom_steps", "{approve: true, name?, user_queries?}\n{approve: false}"],
  ], [1.9, 3.0, 3.4, 4.03], { y: 2.95, fontSize: 11, mono: [0, 3] });
  note(s, "카드 대신 입력창의 글을 input으로 보내도 답이 됩니다(3.3절). 답(value)의 형식은 위 표의 마지막 열을 따릅니다.", 6.4);

  s = S("3.5 사용자 확인 (HITL): 계획 승인");
  let y5 = T(s, ["항목", "내용"], [
    ["candidates[]", "계획 후보. {title, rationale, source, document, calls[], input_slots[]}. source가 있으면 등록된 워크플로우에서 온 후보이고({workflow_id, revision, name, similarity}), null이면 Agent가 새로 세운 계획입니다"],
    ["calls[]", "실행할 tool 목록. {index, key, skill, tool, summary, execution, condition, params[]}"],
    ["params[]", "tool의 파라미터. {name, type, required, doc, key, source, value, default}. source는 값의 출처(literal, input, tool_output, default)"],
    ["index", "승인할 후보의 번호(0부터)"],
    ["input_values", "사용자가 채운 값. 키는 \"<step 번호>.<tool 번호>.<파라미터>\"(예: \"0.0.lot_cd\"). 값은 입력칸 글자 그대로 문자열로 보내도 서버가 파라미터 type에 맞춰 바꿉니다(int이면 \"500\"을 500으로)"],
    ["overrides", "Agent가 정한 값을 고칠 때. 키 형식은 input_values와 같습니다"],
    ["reject_templates", "추천 말고 새로 만들기. 추천 워크플로우를 모두 거절하고 Agent가 계획을 새로 세워 다시 제안합니다. allow_reject_templates가 true일 때만 보낼 수 있습니다"],
  ], [2.3, 10.03], { fontSize: 11.5, mono: [0] });
  y5 = sub(s, "확인 카드 없이 바로 실행되는 경우 (plan_auto_approved 이벤트)", y5 + 0.2);
  bullets(s, [
    "후보 중 등록된 워크플로우가 하나뿐이고, 그 워크플로우가 즉시 실행을 허용하고, 필수 입력이 모두 요청에서 채워졌고, 검색 유사도가 WORKFLOW_AUTO_RUN_SIMILARITY(기본 0.77) 이상일 때만 바로 실행합니다.",
    "이때 어떤 워크플로우로 실행했는지 사용자가 알 수 있게 표시합니다. 이어서 plan_approved가 옵니다.",
  ], { y: y5, h: 1.1, fontSize: 12 });

  s = S("3.5 사용자 확인 (HITL): 답 검증과 오류");
  lead(s, "서버는 답을 두 번 검사합니다. 먼저 질문 종류에 맞는 형식인지, 그다음 질문 내용과 맞는지(후보 번호 범위, 필수 입력칸, 계획에 없는 파라미터)를 봅니다.", Y0, 0.75);
  y = T(s, ["응답", "뜻", "화면 처리"], [
    ["422 INVALID_ANSWER", "답이 질문과 맞지 않음. details[]에 칸마다 location과 message", "location 끝의 키(예: input_values의 \"0.1.lot_cd\")로 입력칸을 찾아 그 옆에 message 표시"],
    ["422 INVALID_BODY", "값이 문자열도 객체도 아님, 모르는 항목, 틀린 타입", "요청 형식 확인"],
    ["409 NOT_WAITING", "이미 답했거나 끝난 질문", "카드를 닫고 run 상태를 다시 조회"],
    ["409 STALE_INTERRUPT", "화면의 질문이 지금 질문과 다름. error.context.run.waiting에 현재 질문", "현재 질문으로 카드를 다시 그림"],
  ], [2.6, 5.0, 4.73], { y: 2.1, fontSize: 11.5, mono: [0] });
  bullets(s, [
    "승인할 수 있는지는 서버가 판단합니다. 화면은 승인 버튼을 막지 말고 보낸 뒤 422의 details를 보여 줍니다.",
    "required가 true인 칸이 비어 있으면 승인되지 않습니다. 선택 입력은 비워 두면 기본값을 씁니다.",
    "여러 창에서 같은 대화를 열었다면 한쪽에서 답한 뒤 다른 쪽 카드는 hitl_resolved로 닫힙니다.",
    "답을 보내지 않으면 run은 waiting_input 상태로 계속 기다립니다. 필요 없으면 POST /runs/{id}/cancel로 취소합니다.",
  ], { y: y + 0.25, h: 2, fontSize: 12.5 });

  // ---- 3.6
  s = S("3.6 결과물");
  y = T(s, ["Method", "Path", "설명"], [
    ["GET", "/view/artifacts/{artifact_id}", "리포트(.md)와 노트북(.ipynb)을 렌더링한 HTML 화면. 새 탭 링크만 걸면 됩니다. 로그인 쿠키로 인증하고, 볼 수 없는 결과물이면 404. 경로가 /api/v1 밖입니다"],
    ["GET", "/artifacts/{artifact_id}", "메타데이터와 view_url, 노트북이면 lab_url"],
    ["GET", "/artifacts/{artifact_id}/content", "원본 파일 내려받기. 화면 안에 직접 그릴 때 씁니다"],
    ["GET", "/sessions/{sid}/outputs?execution_id=&path=", "execution_completed의 images[]에 나온 결과 그림 파일"],
    ["GET", "/images/{image_id}", "사용자가 메시지에 붙여 보낸 이미지"],
  ], [1.0, 4.4, 6.93], { fontSize: 11.5, mono: [0, 1] });
  y = sub(s, "결과물이 나오는 곳", y + 0.25);
  y = T(s, ["어디서", "내용"], [
    ["artifact 이벤트", "{kind: report | notebook, artifact_id, title, lab_url}. 분석이 끝날 때 옵니다"],
    ["메시지의 attachments", "assistant 메시지에 그 턴의 리포트와 노트북이 붙습니다. 지난 대화를 다시 열 때 씁니다"],
    ["배치 실행", "배치 실행의 노트북과 리포트도 /artifacts/{id}로 봅니다(배치 소유자만)"],
  ], [2.6, 9.73], { y, fontSize: 11.5 });
  bullets(s, [
    "lab_url은 노트북을 사내 JupyterLab에서 여는 링크입니다. 사용자마다 작업 공간이 따로 있어 다른 사람의 화면과 겹치지 않습니다. 리포트이거나 NOTEBOOK_LAB_BASE_URL이 비어 있으면 null입니다.",
    "노트북은 채팅 결과를 그대로 배치로 돌릴 때도 씁니다(7.13절).",
  ], { y: y + 0.2, h: 1.2, fontSize: 12 });

}

// ================= 4. 워크플로우와 메모리
section2("4. 워크플로우와 메모리", ["4.1 워크플로우 (API, 공개, 문서 규격, 검증)", "4.2 skill, tool 카탈로그", "4.3 프로젝트 메모리"]);
{
  let s = S("4.1 워크플로우: API");
  lead(s, "워크플로우는 분석 절차를 skill과 tool의 순서로 저장한 문서(Workflow 1.0)입니다. 비슷한 질문을 하면 Agent가 계획 후보로 추천합니다.", Y0, 0.75);
  T(s, ["Method", "Path", "설명"], [
    ["POST", "/workflows", "{document, user_queries[], tags[]}. 후보(candidate)로 만들어지고 작성자에게만 보입니다"],
    ["GET", "/workflows?lifecycle=&q=&tag=", "공개된 것 전체와 내 후보. 요약만 줍니다(steps, call_count, mine, can_promote, can_delete, recommendable)"],
    ["GET", "/workflows/{id}", "문서 전체와 calls(tool별 설명, 파라미터 출처). 계획 승인 화면과 같은 형식"],
    ["PATCH", "/workflows/{id}", "수정. expected_revision이 필수이고 다른 곳에서 먼저 바뀌었으면 409"],
    ["DELETE", "/workflows/{id}", "삭제. 작성자 또는 관리자"],
    ["POST", "/workflows/validate", "문서 검증만. 오류는 422 INVALID_WORKFLOW의 details에 문서 안의 위치와 함께"],
    ["POST", "/workflows/search", "{query}. 공개된 것만 유사도 순으로 {items: [{workflow, similarity, matched_query}]}"],
    ["POST", "/workflows/{id}/promote", "후보를 공개(template)로 올림. can_promote가 true일 때"],
    ["POST", "/workflows/{id}/clone", "복제. 공개 워크플로우를 내 후보로 복사해 고칠 때"],
    ["POST", "/workflows/{id}/reindex", "검색용 색인을 다시 만듦"],
  ], [1.1, 3.4, 7.83], { y: 2.1, fontSize: 11.5, mono: [0, 1] });

  s = S("4.1 워크플로우: 후보에서 공개까지");
  steps(s, [
    ["만들기", "대화에서 분석이 끝난 뒤 저장 카드(workflow_save)로 저장하거나, POST /workflows로 직접 올립니다."],
    ["후보 (candidate)", "작성자에게만 보입니다. 고치고 검증합니다. 추천 대상이 아닙니다."],
    ["공개 (template)", "promote로 올리면 모든 사용자의 비슷한 질문에 계획 후보로 추천됩니다."],
    ["추천과 실행", "질문과 예시 질문(user_queries)의 유사도로 찾습니다. 계획 승인 카드의 후보로 나옵니다."],
  ], { y: Y0, h: 1.7, fontSize: 11.5 });
  let y = T(s, ["항목", "규칙", "설정 키"], [
    ["누가 공개하나", "author(기본)이면 작성자가 자기 워크플로우를, admin이면 관리자만 올립니다. 목록과 상세의 can_promote로 버튼을 보여 줍니다", "WORKFLOW_PROMOTION"],
    ["추천 기준", "질문과 예시 질문의 유사도가 기본 0.70 이상인 공개 워크플로우가 후보가 됩니다", "WORKFLOW_SIMILARITY"],
    ["바로 실행", "유사도가 기본 0.77 이상이고 3.5절의 조건을 모두 채우면 확인 카드 없이 실행합니다", "WORKFLOW_AUTO_RUN_SIMILARITY"],
    ["추천되지 않을 때", "recommendable이 false면 not_recommendable_reason에 이유가 있습니다. 화면에 그대로 보여 줍니다", ""],
    ["유사도가 null", "임베딩 없이 모델이 고른 검색 결과입니다. 0%로 보여 주지 말고 \"모델 추천\"처럼 표시합니다", ""],
    ["직접 작성한 코드", "Agent가 직접 작성한 코드 단계는 저장에서 빠집니다(excluded_custom_steps)", ""],
  ], [2.1, 6.6, 3.63], { y: 3.2, fontSize: 11.5, mono: [2] });
  note(s, "사람이 직접 작성해 올리는 워크플로우 문서의 규격과 서버 검증 규칙은 다음 쪽부터 적었습니다.", y + 0.15);

  s = S("4.1 워크플로우: 문서 구조 (Workflow 1.0)");
  code(s, [
    "workflow_version",
    "workflow",
    "├─ actor",
    "│  ├─ type",
    "│  └─ id",
    "├─ name",
    "├─ user_request",
    "├─ execution_mode",
    "├─ allow_immediate_execution",
    "└─ steps[]",
    "   ├─ skill",
    "   └─ tools[]",
    "      ├─ tool",
    "      ├─ execution",
    "      └─ arguments",
  ].join("\n"), { x: MX, y: Y0, w: 3.3, h: 3.45, fontSize: 11 });
  s.addText("워크플로우 문서는 요청을 수행할 skill과 tool의 구성, 실행 순서, 인자 연결을 적은 JSON입니다. 사람이 작성해 올리거나 Agent가 대화 결과로 만듭니다. 단계와 tool은 적힌 순서대로 실행하고, step_index와 tool_index는 0부터 셉니다. 정의되지 않은 필드가 있으면 거절합니다.", { x: MX, y: 4.85, w: 3.3, h: 1.9, fontSize: 10.5, color: C.text1, margin: 0, valign: "top", isTextBox: true, objectName: "wf note" });
  T(s, ["필드", "필수", "설명"], [
    ["workflow_version", "필수", "규격 버전. \"1.0\" 고정"],
    ["workflow.actor", "필수", "작성 주체 {type, id}. type은 USER 또는 AGENT. 사람이 작성했으면 USER와 사번"],
    ["workflow.name", "필수", "이름. 빈 문자열은 안 됩니다"],
    ["workflow.user_request", "필수", "이 워크플로우가 수행할 요청(목적). 빈 문자열은 안 됩니다"],
    ["workflow.execution_mode", "필수", "static 또는 adaptive. 보낸 값과 관계없이 서버가 다시 계산합니다"],
    ["workflow.allow_immediate_execution", "필수", "true면 조건이 맞을 때 확인 카드 없이 실행하는 것을 허용합니다. 실제 실행 여부는 서버 정책(유사도, 필수 입력)이 정합니다"],
    ["workflow.steps[]", "필수", "순서대로 수행할 단계. 1개 이상"],
    ["steps[].skill", "필수", "등록된 skill 이름"],
    ["steps[].tools[]", "필수", "그 단계에서 호출할 tool. 1개 이상"],
    ["tools[].tool", "필수", "그 skill에 속한 등록된 tool 이름"],
    ["tools[].execution", "필수", "always(항상 실행) 또는 conditional(앞 결과를 보고 실행하거나 생략). skill 정의와 같아야 합니다"],
    ["tools[].arguments", "선택", "파라미터 이름별 값 또는 참조. 기본값 {}"],
  ], [3.1, 0.7, 5.03], { x: MX + 3.5, y: Y0, fontSize: 11, mono: [0] });

  s = S("4.1 워크플로우: 인자와 실행 방식");
  y = sub(s, "tools[].arguments: 값의 출처 (source)", Y0);
  y = T(s, ["source", "뜻", "작성 예", "규칙"], [
    ["literal", "고정값", "{\"source\": \"literal\", \"value\": 30}", "value가 필수입니다. 그 파라미터에 맞는 JSON 값을 씁니다"],
    ["input", "사용자에게 받을 값", "{\"source\": \"input\"}", "타입과 설명은 tool 정의를 따릅니다. (단계, tool, 파라미터)마다 따로 받고, 이름이 같아도 다른 호출과 공유하지 않습니다"],
    ["tool_output", "앞선 tool 호출의 출력", "{\"source\": \"tool_output\", \"step_index\": 0,\n \"tool_index\": 1, \"output\": \"data\"}", "지금 호출보다 앞선 호출만 가리킵니다. 같은 단계의 앞 tool도 됩니다. output은 그 tool의 출력 이름입니다"],
  ], [1.4, 2.0, 4.3, 4.63], { y, fontSize: 11, mono: [0, 2] });
  bullets(s, [
    "생략한 인자는 tool의 기본값을 씁니다. 기본값이 없는 필수 인자는 반드시 적습니다.",
    "출력 이름은 tool 함수가 dict를 돌려주면 그 키들이고, 아니면 result 하나입니다. 카탈로그의 outputs로 확인합니다(4.2절).",
    "conditional tool의 출력을 가리킬 때는 그 tool이 생략되어도 연결이 성립해야 합니다. always 호출은 conditional 호출의 출력에 기댈 수 없습니다.",
  ], { y: y + 0.15, h: 1.15, fontSize: 11.5 });
  y = sub(s, "실행 방식 (등록된 워크플로우)", y + 1.4);
  T(s, ["방식", "조건", "실행"], [
    ["static", "모든 tool이 always", "Agent는 파라미터만 채웁니다(모르는 값은 사용자에게 묻습니다). executor SINGLE 실행 한 번으로 정의된 그대로 실행합니다. 인자 수정, 재실행, 코드 추가가 없고 실패하면 리포트 없이 실패로 끝납니다"],
    ["adaptive", "conditional tool이 하나 이상", "파라미터 처리는 같습니다. executor MULTI 실행에서 앞 결과를 보고 conditional tool을 실행할지 Agent가 그때그때 정합니다"],
  ], [1.3, 2.6, 8.43], { y, fontSize: 11, mono: [0] });

  s = S("4.1 워크플로우: 올리는 형식과 예시");
  y = T(s, ["본문 필드", "필수", "설명"], [
    ["document", "필수", "Workflow 1.0 문서"],
    ["user_queries", "필수", "추천 질문. 1개 이상. 이런 질문이 오면 이 워크플로우를 추천합니다. 빈 값과 중복을 버리고 질문당 4000자, 최대 1000개까지 저장합니다"],
    ["tags", "선택", "분류 태그. 소문자로 바꾸고 중복을 없애 정렬해 저장합니다"],
  ], [1.5, 0.7, 2.9], { fontSize: 11, mono: [0] });
  bullets(s, [
    "API(POST /workflows)는 이 형식만 받습니다.",
    "화면의 \"워크플로우 만들기\"는 문서만 든 .json 파일이나 붙여넣기도 받습니다. 이때 추천 질문은 화면의 칸에 직접 적습니다.",
    "화면에서 올리면 이름과 목적 칸의 값이 문서의 name, user_request를 덮어씁니다.",
    "올리면 항상 새 워크플로우가 생깁니다. 이름이 같아도 덮어쓰지 않습니다. 고치려면 PATCH /workflows/{id}(expected_revision 필수), 남의 것은 clone 뒤 고칩니다.",
  ], { x: MX, w: 5.1, y: y + 0.2, h: 3.3, fontSize: 11.5 });
  code(s, [
    "{",
    "  \"document\": {",
    "    \"workflow_version\": \"1.0\",",
    "    \"workflow\": {",
    "      \"actor\": {\"type\": \"USER\", \"id\": \"<사번>\"},",
    "      \"name\": \"표본 데이터 통계 분석\",",
    "      \"user_request\": \"데이터를 로드하고 표본을 뽑아 기술 통계를 확인\",",
    "      \"execution_mode\": \"static\",",
    "      \"allow_immediate_execution\": false,",
    "      \"steps\": [",
    "        {\"skill\": \"data_load\", \"tools\": [",
    "          {\"tool\": \"extract_data\", \"execution\": \"always\",",
    "           \"arguments\": {\"lot_cd\": {\"source\": \"input\"},",
    "                         \"start_dt\": {\"source\": \"input\"}}}]},",
    "        {\"skill\": \"dataset_preparation\", \"tools\": [",
    "          {\"tool\": \"sample_data\", \"execution\": \"always\",",
    "           \"arguments\": {",
    "             \"data\": {\"source\": \"tool_output\", \"step_index\": 0,",
    "                      \"tool_index\": 0, \"output\": \"data\"},",
    "             \"sample_size\": {\"source\": \"input\"},",
    "             \"method\": {\"source\": \"literal\", \"value\": \"random\"}}}]}",
    "      ]",
    "    }",
    "  },",
    "  \"user_queries\": [\"표본 뽑아서 기술통계 보여줘\"],",
    "  \"tags\": [\"eda\"]",
    "}",
  ].join("\n"), { x: MX + 5.3, y: Y0, w: CW - 5.3, h: 5.45, fontSize: 10 });
  note(s, "예시는 형식을 보이기 위한 것으로 인자 일부를 줄였습니다. skill과 tool 이름, 파라미터는 카탈로그(4.2절)에서 확인한 값을 씁니다.", 6.75);

  s = S("4.1 워크플로우: 서버 검증 규칙");
  lead(s, "POST /workflows/validate와 POST /workflows(등록)는 같은 검증을 거칩니다. 먼저 문서 구조를 검사하고, 통과하면 지금 서버에 등록된 skill, tool 카탈로그로 의미를 검사합니다.", Y0, 0.75);
  y = T(s, ["규칙", "실패 메시지 예"], [
    ["steps[].skill은 등록된 skill이어야 합니다", "unknown skill 'x'"],
    ["tools[].tool은 그 skill의 tool 목록에 있어야 합니다", "tool 'x' does not belong to skill 'y'"],
    ["tools[].execution은 skill 정의의 실행 방식(항상, 조건부)과 같아야 합니다", "'x' must be 'conditional' per skill 'y'"],
    ["tool 코드가 정상적으로 로드되어야 합니다", "unknown tool 'x', tool 'x' failed to load: ..."],
    ["arguments의 키는 tool 함수의 파라미터여야 합니다", "'x' has no parameter 'p'"],
    ["기본값이 없는 파라미터는 반드시 arguments에 있어야 합니다", "'x' is missing required parameter 'p'"],
    ["tool_output은 앞선 호출만 가리킵니다", "tool_output must reference an earlier call"],
    ["tool_output.output은 가리킨 tool의 출력 이름이어야 합니다", "'x' has no output 'o' (['data', ...])"],
    ["always 호출은 conditional 호출의 출력에 기댈 수 없습니다", "an always-run call cannot depend on conditional call 1.0"],
  ], [6.4, 5.93], { y: 2.1, fontSize: 11.5, mono: [1] });
  bullets(s, [
    "skill과 tool의 정의는 서버가 읽은 카탈로그가 기준입니다. 다른 환경에서 만든 워크플로우는 카탈로그가 다르면 검증에 실패할 수 있습니다.",
  ], { y: y + 0.15, h: 0.6, fontSize: 12 });

  s = S("4.1 워크플로우: 검증과 등록의 응답");
  y = T(s, ["요청", "성공", "실패"], [
    ["POST /workflows/validate\n본문: Workflow 1.0 문서", "200 {\"valid\": true, \"document\": 정규화된 문서}", "200 {\"valid\": false, \"errors\": [\"steps[0].tools[1]: ...\", ...]}"],
    ["POST /workflows\n본문: {document, user_queries, tags}", "201 등록된 워크플로우. id, lifecycle은 candidate, revision은 1, index_state 등", "422 INVALID_WORKFLOW. details마다 문서 안의 위치(location)와 이유. user_queries가 비었거나 형식이 틀리면 422 INVALID_BODY"],
  ], [3.6, 4.2, 4.53], { fontSize: 11.5, mono: [0] });
  code(s, [
    "# 검증만 (문서만 보냄)",
    "curl -X POST \"https://<서비스 주소>/api/v1/workflows/validate\" \\",
    "  -H \"Content-Type: application/json\" -H \"X-Api-Key: $API_KEY\" -H \"X-User-Id: <사번>\" \\",
    "  -d @workflow_document.json",
    "",
    "# 등록 ({document, user_queries, tags})",
    "curl -X POST \"https://<서비스 주소>/api/v1/workflows\" \\",
    "  -H \"Content-Type: application/json\" -H \"X-Api-Key: $API_KEY\" -H \"X-User-Id: <사번>\" \\",
    "  -d @workflow_upload.json",
  ].join("\n"), { y: y + 0.2, h: 1.75, fontSize: 10.5 });
  bullets(s, [
    "등록된 워크플로우는 후보(candidate)입니다. 작성자에게만 보이고 추천 대상이 아닙니다. 공개는 POST /workflows/{id}/promote로 합니다.",
    "등록하면 추천 질문이 검색용으로 색인됩니다. index_state가 ready가 아니면 공개해도 추천에 걸리지 않습니다. POST /workflows/{id}/reindex로 다시 색인합니다.",
    "API 키로 부르면 X-User-Id의 사용자가 작성자가 됩니다. 브라우저에서는 로그인 쿠키와 X-CSRF-Token으로 부릅니다.",
  ], { y: y + 2.1, h: 1.5, fontSize: 12 });

  s = S("4.2 skill, tool 카탈로그");
  lead(s, "워크플로우에 쓸 수 있는 skill과 tool의 목록입니다. 서버가 읽은 skill, tool 파일 그대로이고 워크플로우 검증 기준과 같습니다. tool 코드는 주지 않습니다.", Y0, 0.75);
  y = T(s, ["Method", "Path", "설명"], [
    ["GET", "/catalog/skills?q=&cursor=&limit=", "skill 목록(이름순). {items: [{name, description, category, tool_count}], next_cursor}. q는 이름과 설명 검색"],
    ["GET", "/catalog/skills/{name}", "skill 하나와 본문(Markdown body)"],
    ["GET", "/catalog/tools?skill=&q=&cursor=&limit=", "tool 목록. {items: [{skill, name, execution, summary, role, outputs[], broken}], next_cursor}. skill을 주면 그 skill의 tool만, q는 tool 이름, 설명, 역할 검색"],
    ["GET", "/catalog/tools/{name}?skill=", "tool 하나. 목록 필드에 더해 condition, signature, params[]{name, type, required, default, doc}, docstring"],
  ], [1.0, 4.2, 7.13], { y: 2.1, fontSize: 11.5, mono: [0, 1] });
  y = sub(s, "워크플로우 문서와의 대응", y + 0.25);
  y = T(s, ["카탈로그 값", "워크플로우 문서에서"], [
    ["skills의 name", "steps[].skill"],
    ["tools의 name", "steps[].tools[].tool"],
    ["tools의 execution (always | conditional)", "tools[].execution. conditional은 앞 결과를 보고 Agent가 실행 여부를 정하는 tool"],
    ["tools의 outputs", "뒤 단계가 참조하는 tool_output.output"],
  ], [4.4, 7.93], { y, fontSize: 11.5 });
  note(s, "API 키 호출자는 카탈로그 조회에서 X-User-Id를 생략할 수 있습니다.", y + 0.15);

  s = S("4.3 프로젝트 메모리: 구조");
  lead(s, "프로젝트 메모리는 주제(topic)마다 짧은 Markdown 본문입니다. 그 프로젝트의 모든 대화에서 Agent가 참고합니다. 대화가 끝나면 Agent가 사용자가 말한 사실과 선호를 정리해 넣고, 직접 고칠 수도 있습니다.", Y0, 0.8);
  y = sub(s, "기본 주제 (프로젝트마다 고칠 수 있음)", 2.15);
  y = T(s, ["id", "제목", "담는 내용", "글자 한도"], [
    ["overview", "Overview", "프로젝트 배경, 목적, 분석 대상", "500"],
    ["preferences", "Preferences", "분석 방식, 보고서 형식, 용어 선호", "500"],
    ["core_interests", "Core Interests", "계속 관심 두는 제품, 공정, 설비, 지표", "500"],
    ["key_events", "Key Events", "날짜가 있는 사건과 결정. 날짜(YYYY-MM-DD)로 시작, 최신이 위", "700"],
  ], [2.2, 2.2, 6.4, 1.53], { y, fontSize: 11.5, mono: [0] });
  y = sub(s, "주제의 제한", y + 0.25);
  y = T(s, ["항목", "제한"], [
    ["주제 수", "1~6개"],
    ["제목", "1~40자, 중복 불가"],
    ["설명", "200자 이하 한 줄. Agent가 어떤 내용을 어느 주제에 넣을지 정하는 기준이므로 형식 규칙도 여기에 씁니다"],
    ["글자 한도", "주제마다 100 이상, 합계는 MEMORY_TOTAL_MAX_CHARS(기본 2200) 이하"],
  ], [2.2, 10.13], { y, fontSize: 11.5 });
  note(s, "프로젝트 지침(system_prompt)은 사용자가 정한 고정 지시이고, 메모리는 쓰면서 쌓이는 내용이라는 점이 다릅니다.", y + 0.15);

  s = S("4.3 프로젝트 메모리: API");
  T(s, ["Method", "Path (/projects/{id} 아래)", "설명"], [
    ["GET", "/memory", "모든 주제와 본문. {topics: [{topic, title, description, max_chars, content, lines[], version, updated_at}], topics_version, total_max_chars, limits}. 빈 주제도 포함"],
    ["GET", "/memory/topics", "주제 목록과 한도(limits). version 0은 고친 적 없는 기본 주제"],
    ["PUT", "/memory/topics", "주제 목록 전체를 순서대로 보냅니다. {topics: [{id?, title, description?, max_chars, replace?}], expected_version}. id가 있으면 수정(본문 유지), 없으면 새 주제, replace: true면 교체, 목록에서 빼면 삭제"],
    ["PUT", "/memory/{topic}", "{content, expected_version}. 주제 본문 전체를 바꿉니다. 한도 초과나 제목 줄(#, ##)은 422"],
    ["GET", "/memory/history?topic=&removed=&limit=", "변경 이력(최신 먼저). {action, before, after, version, actor, session_id, run_id, created_at}"],
    ["POST", "/memory/{topic}/revert", "{history_id, expected_version?}. 그 변경 직전 본문으로 되돌립니다"],
    ["POST", "/memory/history/{history_id}/restore", "교체되거나 삭제된 주제를 그때의 본문 그대로 되살립니다"],
  ], [1.0, 3.9, 7.43], { fontSize: 11.5, mono: [0, 1] });
  bullets(s, [
    "expected_version이 지금 버전과 다르면 409입니다. 다른 곳(다른 창, Agent)에서 먼저 바뀐 것이므로 새로 불러옵니다.",
    "limits는 안내 문구(남은 글자 수, 최대 개수)에만 쓰고 저장 버튼을 막는 데 쓰지 않습니다. 판단은 PUT의 422가 하고, details의 location으로 해당 칸을 찾습니다.",
    "Agent와 백그라운드 정리도 사용자가 쓴 줄을 고칠 수 있습니다. 잘못 바뀌면 이력에서 되돌립니다. 대화 중 바뀌면 memory_updated 이벤트가 옵니다.",
  ], { y: 5.0, h: 1.6, fontSize: 12 });
}

// ================= 5. API 키와 권한
section2("5. API 키와 권한", ["5.1 호출자와 권한 한눈에 보기", "5.2 API 키", "5.3 사용자(X-User-Id)와 조회 범위", "5.4 프로젝트, 세션 헤더와 전달되는 헤더", "5.5 응답 헤더와 멱등성", "5.6 제한과 공통 오류"]);
{
  let s = S("5.1 호출자와 권한 한눈에 보기");
  lead(s, "executor와 batch는 이 서비스를 통해서만 호출합니다. 이 서비스가 호출자를 확인한 뒤 자기 키로 대신 호출하므로, 누가 무엇을 할 수 있는지는 이 서비스의 로그인 방식과 API 키 종류가 정합니다.", Y0, 0.75);
  let y = T(s, ["호출자", "인증", "대화, 워크플로우, 메모리", "executor (/executor)", "batch (/batch)", "관리자 API"], [
    ["화면 사용자", "SSO 로그인 쿠키. 쓰기는 CSRF 토큰", "내가 속한 프로젝트와 내 대화", "조회만. 내 실행과 내가 속한 프로젝트의 실행", "내 스크립트, 배치, 리포트", "불가 (403)"],
    ["관리자", "SSO 로그인. role이 admin", "화면 사용자와 같음", "모든 사용자의 실행 조회, 다른 tenant 조회, 실행 취소, 운영 경로", "내 것. 다른 사용자의 배치는 읽기만", "가능"],
    ["일반키 (standard)", "X-Api-Key와 X-User-Id", "X-User-Id 사용자의 권한으로", "조회는 X-User-Id 사용자 것만. 제출, 취소 가능", "조회는 X-User-Id 사용자 것만. 등록, 실행 가능", "불가 (403)"],
    ["마스터키 (master)", "X-Api-Key와 X-User-Id", "X-User-Id 사용자의 권한으로", "조회는 tenant 전체. 쓰기는 X-User-Id 사용자로", "조회는 tenant 전체. 쓰기는 X-User-Id 사용자로", "불가 (403)"],
  ], [1.7, 2.0, 2.2, 2.7, 2.5, 1.23], { y: 2.1, fontSize: 11, boldFirst: true });
  bullets(s, [
    "tenant는 자원을 나누는 공간입니다. 화면 사용자는 모두 이 서비스의 tenant(설정 키 EXECUTOR_TENANT_ID)에 속하고, API 키는 발급할 때 정한 tenant 하나에 속합니다. tenant가 다르면 서로의 실행, 배치, 결과물이 보이지 않습니다(404).",
    "다른 tenant의 키는 executor와 batch 중계를 쓰는 용도입니다. 대화, 워크플로우, 메모리, 배치 리포트 API는 X-User-Id가 이 서비스의 활성 사용자일 때만 받습니다(아니면 403).",
    "같은 요청에 로그인 쿠키와 키가 함께 오면 쿠키로만 판정합니다. 키로 호출할 때는 쿠키를 보내지 않습니다.",
  ], { y: y + 0.2, h: 1.9, fontSize: 12 });

  s = S("5.2 API 키");
  lead(s, "키는 관리자가 시스템 화면의 \"API 키\" 탭에서 발급합니다(8.3절). 호출자는 서비스 이름, 쓸 tenant, 키 종류를 정해 운영 담당자에게 요청합니다.", Y0, 0.5);
  T(s, ["항목", "내용"], [
    ["형식", "운영과 검증 환경의 키는 pas_live_ 로, 개발 환경의 키는 pas_dev_ 로 시작합니다"],
    ["보내는 법", "모든 요청에 X-Api-Key 헤더로 보냅니다"],
    ["tenant", "키마다 하나입니다. 발급할 때 정하고 바꿀 수 없습니다. 이 키로 만든 실행과 배치는 모두 그 tenant에 속합니다"],
    ["종류 (kind)", "standard(일반키, 기본값) 또는 master(마스터키). 조회 범위만 다르고(5.3절) 쓰기 권한은 같습니다"],
    ["원문 보관", "원문은 발급 응답에서 한 번만 보입니다. 서버는 해시만 저장하므로 다시 볼 수 없습니다. 설정이나 환경 변수에 두고 코드와 로그에 남기지 않습니다"],
    ["재발급", "잃어버리면 관리자가 재발급합니다. 이름, tenant, 종류는 그대로이고 이전 키는 바로 끊깁니다. 유예 기간이 없으므로 새 키로 곧바로 바꿉니다"],
    ["폐기", "관리자가 키 하나 또는 tenant 전체를 폐기합니다. 기본 60초(API_CLIENT_CACHE_SECONDS) 안에 반영되고 그 뒤로는 401 INVALID_API_KEY입니다"],
    ["tenant 폐기와 배치", "다른 tenant의 마지막 키가 폐기되면 그 tenant의 배치가 모두 꺼집니다(disabled_reason이 TENANT_REVOKED). 수동 실행도 409입니다"],
    ["기록", "키로 한 쓰기 요청은 키 이름, tenant, 사용자, 메서드, 경로, 결과 코드가 감사 로그에 남습니다. 마지막 사용 시각도 키마다 기록됩니다"],
  ], [2.3, 10.03], { y: 1.85, fontSize: 11.5, boldFirst: true });

  s = S("5.3 사용자(X-User-Id)와 조회 범위");
  lead(s, "X-User-Id는 누가 호출했는지를 남기는 값입니다. 두 키 종류 모두, 조회를 포함한 executor와 batch의 모든 호출에 보냅니다. 없거나 형식이 틀리면 400 INVALID_IDENTITY입니다.", Y0, 0.75);
  y = T(s, ["키의 tenant", "X-User-Id에 넣는 값", "확인"], [
    ["이 서비스의 tenant", "이 서비스 사용자의 사번(또는 사용자 ID)", "활성 사용자여야 합니다. 모르거나 비활성이면 403 FORBIDDEN"],
    ["다른 tenant", "사번. 사람이 아닌 호출은 svc- 로 시작하는 시스템 계정", "형식만 봅니다(소문자와 숫자로 시작하고 소문자, 숫자, 점, 밑줄, 하이픈으로 64자 이하). EMPLOYEE_ID_PATTERN이 설정되어 있으면 그 패턴도 봅니다. 이 서비스에서 비활성화한 사번이면 403"],
  ], [2.2, 3.9, 6.23], { y: 2.1, fontSize: 11.5, boldFirst: true });
  y = sub(s, "조회 범위는 키 종류가 정합니다", y + 0.2);
  y = T(s, ["", "일반키 (standard)", "마스터키 (master)"], [
    ["조회(GET)가 보는 것", "X-User-Id 사용자 것만", "tenant 전체"],
    ["쿼리 user_id", "넣지 않아도 됩니다. 넣으면 X-User-Id와 같아야 하고, 다르면 403 FORBIDDEN", "넣으면 그 사용자 것으로 거릅니다"],
    ["남의 자원 상세 조회", "404. 있는지 여부도 알려 주지 않습니다", "같은 tenant면 볼 수 있습니다"],
    ["쓰기 (제출, 취소, 등록, 수정, 삭제)", "X-User-Id 사용자의 것으로 만들어집니다", "같습니다"],
  ], [3.2, 4.9, 4.23], { y, fontSize: 11.5, boldFirst: true });
  bullets(s, [
    "대문자로 보내도 소문자로 바꿔 씁니다. 상위 호출자나 브라우저가 보낸 값을 그대로 넘기지 말고, 호출하는 서비스가 직접 인증한 사용자로 만듭니다.",
    "쓰기 요청의 쿼리 user_id와 모든 요청의 쿼리 tenant_id는 무시합니다. tenant는 키가 정합니다.",
  ], { y: y + 0.15, h: 0.95, fontSize: 12 });

  s = S("5.4 프로젝트, 세션 헤더와 전달되는 헤더");
  y = sub(s, "X-Project-Id, X-Session-Id (선택)", Y0);
  y = T(s, ["항목", "규칙"], [
    ["형식", "영문자나 숫자로 시작하고 영문자, 숫자, 점, 밑줄, 하이픈으로 255자 이하. unscoped는 쓸 수 없습니다. X-Session-Id는 X-Project-Id가 있어야 합니다(없으면 400)"],
    ["이 서비스 tenant의 키", "이 서비스의 프로젝트와 세션이어야 합니다. X-User-Id 사용자가 그 프로젝트의 구성원이 아니거나 세션이 그 프로젝트 것이 아니면 404입니다"],
    ["다른 tenant의 키", "호출자가 정한 값으로 보고 형식만 확인합니다"],
    ["쓰이는 곳", "executor는 실행 제출(POST /executions) 때만 실행의 context로 저장합니다. batch는 배치 등록(POST /batches) 때의 X-Project-Id만 저장하고 X-Session-Id는 받지 않습니다"],
  ], [2.4, 9.93], { y, fontSize: 11.5, boldFirst: true });
  y = sub(s, "요청 헤더가 넘어가는 범위", y + 0.2);
  T(s, ["헤더", "executor", "batch"], [
    ["X-Api-Key, X-User-Id", "필수", "필수"],
    ["X-Project-Id, X-Session-Id", "선택", "X-Project-Id만, 배치 등록 때만"],
    ["Content-Type", "전달", "전달"],
    ["Idempotency-Key, If-Match, Accept", "전달하지 않음. 멱등키는 본문의 idempotency_key", "전달. 쓰기에는 Idempotency-Key가 필수"],
    ["Range", "전달하지 않음. 파일은 항상 전체(200)", "해당 없음"],
    ["X-Tenant-Id, Authorization, Cookie, 그 밖", "무시", "무시"],
  ], [3.9, 4.4, 4.03], { y, fontSize: 11.5, mono: [0] });

  s = S("5.5 응답 헤더와 멱등성");
  y = T(s, ["응답 헤더", "executor", "batch"], [
    ["Content-Type, ETag", "그대로", "그대로. ETag는 If-Match에 씁니다"],
    ["Location", "executor 기준 경로(/api/v1/executions/{id})", "batch 기준 경로(/api/v1/batches/{id})"],
    ["Content-Disposition", "그대로(결과물 파일 이름)", "없음"],
    ["X-Request-ID", "요청 ID. 문의할 때 전달합니다", "같음"],
  ], [3.0, 4.9, 4.43], { fontSize: 11.5, mono: [0] });
  bullets(s, [
    "Location을 따라갈 때는 앞의 /api/v1/ 을 /api/v1/executor/ 또는 /api/v1/batch/ 로 바꿉니다. 예: /api/v1/executions/abc 는 /api/v1/executor/executions/abc.",
    "성공 응답 본문은 executor와 batch의 것을 그대로 돌려줍니다. 오류는 2.5절의 모양 하나이고 분기는 error.code로 합니다.",
  ], { y: y + 0.15, h: 0.95, fontSize: 12 });
  y = sub(s, "멱등성, 재시도, 목록", y + 1.2);
  T(s, ["항목", "규칙"], [
    ["멱등키", "모든 쓰기에 있습니다. executor는 본문의 idempotency_key, batch는 Idempotency-Key 헤더입니다. 둘 다 1~255자입니다"],
    ["재시도", "작업 하나에 키 하나를 처음 보내기 전에 만들고(UUID 권장), 시간 초과, 연결 오류, 502, 503, 504 뒤에는 같은 키와 같은 본문으로 다시 보냅니다. 처음 결과를 그대로 받습니다"],
    ["충돌", "같은 키에 다른 본문을 보내면 409 IDEMPOTENCY_CONFLICT입니다. 그 밖의 4xx는 다시 보내도 같으므로 값을 고칩니다"],
    ["목록", "limit과 cursor를 받고 {items, next_cursor}를 돌려줍니다. 받은 next_cursor를 그대로 cursor에 넣고, null이면 마지막 페이지입니다. limit 범위는 경로마다 다릅니다"],
  ], [1.6, 10.73], { y, fontSize: 11.5, boldFirst: true });

  s = S("5.6 제한과 공통 오류");
  y = T(s, ["항목", "값", "넘으면"], [
    ["요청 본문 (이 서비스)", "32MB (REQUEST_MAX_BYTES)", "413 TOO_LARGE"],
    ["요청 본문 (executor)", "30MiB", "413 REQUEST_BODY_TOO_LARGE"],
    ["업로드 파일 (batch)", "10MiB", "413 UPLOAD_TOO_LARGE"],
    ["executor 응답 대기", "30초 (EXECUTOR_TIMEOUT_SECONDS)", "504 EXECUTOR_TIMEOUT"],
    ["batch 응답 대기", "60초", "504"],
  ], [3.6, 4.6, 4.13], { fontSize: 11, mono: [2] });
  y = sub(s, "이 서비스가 중계 전에 내는 오류", y + 0.15);
  y = T(s, ["상태", "code", "언제", "재시도"], [
    ["400", "INVALID_IDENTITY", "X-User-Id가 없거나 형식 오류, X-Project-Id와 X-Session-Id 형식 오류, X-Session-Id만 있음, 쿼리 user_id 형식 오류", "아니오"],
    ["401", "LOGIN_REQUIRED, INVALID_API_KEY", "X-Api-Key가 없음, 모르는 키 또는 폐기된 키", "아니오"],
    ["403", "FORBIDDEN", "모르거나 비활성인 사용자, 일반키가 남의 user_id로 조회", "아니오"],
    ["404", "NOT_FOUND", "허용되지 않은 경로와 메서드, 구성원이 아닌 프로젝트, 남의 세션", "아니오"],
    ["502", "EXECUTOR_UNAVAILABLE, BAD_GATEWAY", "executor 또는 batch에 연결되지 않음", "예. 잠시 뒤 같은 멱등키로"],
    ["504", "EXECUTOR_TIMEOUT, ERROR", "executor 또는 batch가 시간 안에 답하지 않음", "예. 잠시 뒤 같은 멱등키로"],
  ], [0.8, 3.5, 5.8, 2.23], { y, fontSize: 11, mono: [1] });
  bullets(s, [
    "executor와 batch가 낸 오류도 같은 모양으로 옵니다. 404는 없음과 남의 것을 구분하지 않고, 409는 지금 상태에서 할 수 없다는 뜻이며, 422는 값을 고쳐야 합니다(본문의 모르는 필드 포함). 503은 일시 장애이므로 같은 멱등키로 다시 보냅니다.",
    "실행은 비동기라 응답 대기 시간과 관계없습니다. 제출하면 바로 202가 오고 상태는 조회로 확인합니다.",
  ], { y: y + 0.1, h: 0.95, fontSize: 11 });
}


// ================= 6. executor
section2("6. executor (코드 실행)", ["6.1 특성과 개념", "6.2 경로와 호출자별 권한", "6.3 한 번 실행하고 끝 (SINGLE)", "6.4 실행 제출", "6.5 결과를 보고 이어서 실행 (MULTI)", "6.6 상태", "6.7 실행 목록과 상태 조회", "6.8 결과 읽기", "6.9 노트북", "6.10 이벤트 이력", "6.11 결과물", "6.12 취소, 재시도, 커널 사용량", "6.13 화면 사용자와 관리자의 조회", "6.14 오류 코드", "6.15 알려진 제약"]);
{
  let s = S("6.1 executor의 특성과 개념");
  lead(s, "executor는 Python 코드를 Jupyter 커널에서 실행하고 결과(노트북, 출력, 결과물 파일)를 보관하는 서비스입니다. 채팅의 분석 코드와 배치의 노트북이 모두 여기서 실행됩니다. /api/v1/executor/{경로}로 호출하면 이 서비스가 executor의 /api/v1/{경로}로 메서드, 쿼리, 본문을 그대로 중계하고 응답도 그대로 돌려줍니다.", Y0, 1.0);
  code(s, [
    "Execution 1 ── * Operation 1 ── * Step    (Step 하나 = 코드 셀 하나)",
    "Execution 1 ── * Artifact                 (노트북, 리포트, 그림, 파일)",
    "Execution 1 ── 1 Notebook                 (실행한 셀과 출력이 쌓이는 .ipynb)",
  ].join("\n"), { y: 2.35, h: 0.8, fontSize: 11 });
  let y = T(s, ["개념", "설명"], [
    ["Execution", "실행 한 건. 커널 하나를 잡고 Operation을 차례로 실행합니다. 호출자의 tenant, X-User-Id(소유자), X-Project-Id, X-Session-Id가 context로 붙고 바뀌지 않습니다"],
    ["Operation", "한 번에 제출하는 Step 묶음. 최초 제출에 하나가 들어 있고, MULTI에서는 이후 계속 추가합니다"],
    ["Step", "실행할 Python 코드 하나. sequence는 Execution 전체에서 0부터 이어지는 번호입니다"],
    ["SINGLE", "제출한 Operation을 끝까지 실행하고 Execution을 끝냅니다"],
    ["MULTI", "Operation이 끝나면 커널을 살려 둔 채 WAITING_FOR_OPERATION으로 기다립니다. 다음 Operation을 붙이거나 finalize로 끝냅니다. 변수가 커널에 남아 있어 이전 Step의 결과를 이어서 씁니다"],
    ["Artifact", "실행이 남긴 파일. 노트북은 처음 저장될 때부터 등록되고 실행 중에도 받을 수 있습니다"],
  ], [1.6, 10.73], { y: 3.3, fontSize: 11.5, mono: [0] });
  bullets(s, [
    "모든 명령(제출, 추가, finalize, 취소, 재시도)은 비동기입니다. 202는 저장되어 대기열에 들어갔다는 뜻이고 결과는 조회로 확인합니다. 실시간 이벤트 스트림은 없습니다.",
  ], { y: y + 0.1, h: 0.6, fontSize: 12 });

  s = S("6.2 경로와 호출자별 권한");
  T(s, ["구분", "Method", "경로 (/api/v1/executor 아래)", "하는 일", "화면 사용자", "관리자", "API 키"], [
    ["실행", "POST", "/executions", "실행 제출", "불가", "불가", "가능"],
    ["실행", "GET", "/executions", "실행 목록", "내 것", "전체", "가능"],
    ["실행", "GET", "/executions/{id}", "상태", "구성원", "전체", "가능"],
    ["결과", "GET", "/executions/{id}/result, /steps, /steps/{step_id}", "통합 결과, Step 조회", "구성원", "전체", "가능"],
    ["결과", "GET", "/executions/{id}/operations, /operations/{op}, /operations/{op}/result, /operations/{op}/steps", "Operation 조회", "구성원", "전체", "가능"],
    ["노트북", "GET", "/executions/{id}/notebook, /notebook/cells/{n}", "셀 코드와 출력 원문", "구성원", "전체", "가능"],
    ["이벤트", "GET", "/executions/{id}/events", "진행 이벤트 이력", "구성원", "전체", "가능"],
    ["자원", "GET", "/executions/{id}/kernel-usage", "커널의 메모리, CPU", "구성원", "전체", "가능"],
    ["결과물", "GET", "/executions/{id}/artifacts", "결과물 목록", "구성원", "전체", "가능"],
    ["결과물", "POST", "/executions/{id}/artifacts", "텍스트를 결과물로 저장", "불가", "불가", "가능"],
    ["결과물", "GET", "/artifacts/{artifact_id}, /artifacts/{artifact_id}/content", "결과물 상세, 파일 받기", "불가", "불가", "가능"],
    ["명령", "POST", "/executions/{id}/operations, /finalize, /retry", "MULTI 추가와 종료, 재시도", "불가", "불가", "가능"],
    ["명령", "POST", "/executions/{id}/cancel", "취소", "불가", "가능", "가능"],
    ["내부", "GET", "/executions/{id}/attempts, /attempts/{id}, /attempts/{id}/steps, /diagnostics", "재시도 이력, 내부 진단", "불가", "가능", "불가"],
    ["운영", "GET, POST, DELETE", "/runtime-targets, /runtime-pools, /maintenance, /event-streams", "런타임, 점검, 이벤트 스트림", "불가", "가능", "불가"],
  ], [0.8, 1.0, 4.9, 2.3, 1.2, 0.9, 1.23], { fontSize: 10.5, mono: [1, 2] });
  note(s, "표에 없는 경로와 메서드는 404입니다. 키의 조회 범위는 5.3절, 화면 사용자와 관리자의 범위는 6.13절, 관리자 전용 경로는 8.4절과 8.5절에 있습니다.", 6.62);

  s = S("6.3 한 번 실행하고 끝 (SINGLE)");
  steps(s, [
    ["제출", "POST /executions. 202와 execution_id를 받습니다. 상태는 QUEUED입니다."],
    ["상태 확인", "GET /executions/{id}를 2~5초 간격으로 읽거나 ?wait_seconds=로 기다립니다(6.7절). SUCCEEDED, FAILED, CANCELLED에서 멈춥니다."],
    ["결과 요약", "GET /executions/{id}/result로 Step별 상태와 출력 요약을 봅니다."],
    ["출력 원문", "필요하면 GET /executions/{id}/notebook?view=FULL로 셀 코드와 출력 전체를 읽습니다."],
  ], { y: Y0, h: 1.55, fontSize: 11.5 });
  code(s, [
    "POST /api/v1/executor/executions",
    "X-Api-Key: $API_KEY",
    "X-User-Id: <사번>",
    "X-Project-Id: <프로젝트 ID>        (선택)",
    "X-Session-Id: <세션 ID>            (선택. X-Project-Id가 있어야 함)",
    "Content-Type: application/json",
    "",
    "{",
    "  \"idempotency_key\": \"report-agent-7f3c2a10\",",
    "  \"lifecycle\": {\"operation_mode\": \"SINGLE\"},",
    "  \"trigger\": {\"type\": \"INTERACTIVE\"},",
    "  \"runtime\": {\"type\": \"JUPYTER\", \"profile\": \"default\"},",
    "  \"operation\": {",
    "    \"operation_timeout_seconds\": 600,",
    "    \"spec\": {\"schema_version\": \"1.0\", \"steps\": [",
    "      {\"sequence\": 0,",
    "       \"payload\": {\"type\": \"PYTHON_EXECUTE\",",
    "         \"source\": {\"type\": \"INLINE\",",
    "           \"content\": \"import pandas as pd\\nprint(pd.__version__)\"}},",
    "       \"step_timeout_seconds\": 300}]}",
    "  },",
    "  \"metadata\": {\"caller_task_id\": \"t-100\"}",
    "}",
  ].join("\n"), { x: MX, y: 3.0, w: 6.9, h: 3.85, fontSize: 9.5 });
  code(s, [
    "202 Accepted",
    "Location: /api/v1/executions/0b1e...",
    "",
    "{",
    "  \"execution_id\": \"0b1e...\",",
    "  \"operation\": {",
    "    \"operation_id\": \"5c2d...\",",
    "    \"steps\": [{\"sequence\": 0,",
    "               \"step_id\": \"9a7f...\"}]},",
    "  \"state\": {\"status\": \"QUEUED\", \"version\": 0},",
    "  \"created_by\": \"<사번>\",",
    "  \"updated_by\": \"<사번>\",",
    "  \"created_at\": \"2026-11-08T05:00:00Z\",",
    "  \"updated_at\": \"2026-11-08T05:00:00Z\"",
    "}",
  ].join("\n"), { x: MX + 7.1, y: 3.0, w: CW - 7.1, h: 3.85, fontSize: 9.5 });

  s = S("6.4 실행 제출 (POST /executions)");
  y = T(s, ["본문 필드", "필수", "설명"], [
    ["idempotency_key", "필수", "1~255자. tenant 안에서 구분합니다. 같은 키와 같은 본문이면 같은 Execution을 돌려주고, 같은 키에 다른 본문은 409입니다"],
    ["lifecycle.operation_mode", "필수", "SINGLE 또는 MULTI"],
    ["lifecycle.operation_wait_timeout_seconds", "MULTI만", "MULTI에서 다음 요청을 기다리는 시간(초, 30 이상). SINGLE에 넣으면 422입니다"],
    ["trigger.type", "필수", "INTERACTIVE(대화형) 또는 BATCH(일괄). 이 값으로 커널 풀이 정해집니다. MULTI는 INTERACTIVE만 됩니다"],
    ["runtime.type, runtime.profile", "필수", "type은 JUPYTER. profile은 커널 환경이고 기본은 default입니다. 쓸 수 있는 값은 GET /api/v1/batch/runtimes의 profile로 확인합니다"],
    ["operation.spec.schema_version", "필수", "\"1.0\""],
    ["operation.spec.steps[]", "필수", "1개 이상. 한 Operation에 최대 100개, Execution 전체 1000개. sequence는 0부터 빈틈없이 적습니다"],
    ["steps[].payload", "필수", "{\"type\": \"PYTHON_EXECUTE\", \"source\": {\"type\": \"INLINE\", \"content\": \"<코드>\"}}"],
    ["steps[].step_timeout_seconds", "선택", "Step 하나의 제한(초, 1 이상). 없으면 제한이 없습니다"],
    ["steps[].lineage", "선택", "{skill_name?, tool_name?, input_parameters?}. 추적용으로 그대로 저장됩니다"],
    ["operation.operation_timeout_seconds", "선택", "Operation 전체 제한(초). 없으면 제한이 없습니다"],
    ["operation.metadata, metadata", "선택", "호출자 값. 키 32개 이하(소문자로 시작하는 snake_case, 64자 이하), JSON 4096바이트 이하. 조회 결과와 완료 이벤트에 그대로 나옵니다. 비밀값을 넣지 않습니다"],
  ], [3.9, 1.0, 7.43], { fontSize: 10.5, mono: [0] });
  bullets(s, [
    "본문에 context, tenant_id, actor를 넣지 않습니다(422). 사용자, 프로젝트, 세션, tenant는 헤더와 키로 정해지고 created_by는 X-User-Id로 기록됩니다.",
    "코드는 INLINE으로만 보내고 Step 하나의 코드는 256KiB까지입니다. 한도를 넘으면 422 INVALID_EXECUTION_SPEC이고 details[].context에 한도와 실제 값이 들어갑니다. executor가 받지 않는 profile은 422 UNSUPPORTED_RUNTIME_PROFILE입니다.",
  ], { y: y + 0.1, h: 1.0, fontSize: 11 });

  s = S("6.5 결과를 보고 이어서 실행 (MULTI)");
  code(s, [
    "POST /executions                    operation_mode: MULTI, operation_wait_timeout_seconds: 600   → 202",
    "GET  /executions/{id}               WAITING_FOR_OPERATION이 될 때까지 읽고 state.version을 기억",
    "GET  /executions/{id}/result        결과 확인 (또는 /notebook)",
    "POST /executions/{id}/operations    {expected_version: 방금 읽은 version, spec: {steps: [...]}}   → 202",
    "                                    다시 WAITING_FOR_OPERATION까지. 필요한 만큼 반복",
    "POST /executions/{id}/finalize      {expected_version: 최신 version}   → 202",
    "GET  /executions/{id}               SUCCEEDED 또는 FAILED",
  ].join("\n"), { y: Y0, h: 1.75, fontSize: 10.5 });
  T(s, ["항목", "규칙"], [
    ["Step 번호", "Execution 전체에서 이어집니다. 첫 Operation이 0, 1을 썼으면 다음은 2부터입니다"],
    ["expected_version", "직전에 읽은 state.version입니다. 그사이 상태가 바뀌었으면 409 EXECUTION_VERSION_CONFLICT이고, 다시 읽은 뒤 판단합니다. 같은 버전으로 두 요청이 동시에 오면 하나만 성공합니다"],
    ["추가 요청의 본문", "최초 제출과 달리 operation, lifecycle, runtime, trigger를 다시 보내지 않습니다. spec과 시간 제한을 본문 바로 아래에 둡니다. 멱등키는 그 Execution 안에서 구분합니다"],
    ["대기 기한", "operation_wait_timeout_seconds 안에 아무것도 보내지 않으면 Execution이 스스로 끝납니다(state.reason.code가 WAIT_TIMEOUT). 조회는 기한을 늘리지 않습니다"],
    ["finalize", "WAITING_FOR_OPERATION이고 마지막 Operation이 성공했을 때만 됩니다. Execution을 닫는 명령이고 리포트를 만들어 주지는 않습니다"],
    ["마지막 Operation이 실패", "finalize는 409입니다. 고친 코드로 Operation을 하나 더 성공시킨 뒤 finalize하거나 cancel합니다"],
    ["응답", "202의 state.version이 새 버전이고 operation.operation_id가 새 Operation입니다"],
  ], [2.3, 10.03], { y: 3.2, fontSize: 11.5, boldFirst: true });

  s = S("6.5 이어서 실행: 요청 본문 예시");
  const mw = (CW - 0.4) / 3;
  [["최초 제출 (POST /executions)", [
    "{",
    "  \"idempotency_key\": \"agent-7f3c-start\",",
    "  \"lifecycle\": {",
    "    \"operation_mode\": \"MULTI\",",
    "    \"operation_wait_timeout_seconds\": 600},",
    "  \"trigger\": {\"type\": \"INTERACTIVE\"},",
    "  \"runtime\": {\"type\": \"JUPYTER\",",
    "              \"profile\": \"default\"},",
    "  \"operation\": {\"spec\": {",
    "    \"schema_version\": \"1.0\",",
    "    \"steps\": [{\"sequence\": 0,",
    "      \"payload\": {",
    "        \"type\": \"PYTHON_EXECUTE\",",
    "        \"source\": {\"type\": \"INLINE\",",
    "          \"content\": \"df = load()\"}}}]}}",
    "}",
  ]], ["다음 Operation (POST .../operations)", [
    "{",
    "  \"idempotency_key\": \"agent-7f3c-op2\",",
    "  \"expected_version\": 4,",
    "  \"operation_timeout_seconds\": 600,",
    "  \"spec\": {",
    "    \"schema_version\": \"1.0\",",
    "    \"steps\": [{\"sequence\": 1,",
    "      \"payload\": {",
    "        \"type\": \"PYTHON_EXECUTE\",",
    "        \"source\": {\"type\": \"INLINE\",",
    "          \"content\": \"df.describe()\"}}}]},",
    "  \"metadata\": {}",
    "}",
  ]], ["종료 (POST .../finalize)", [
    "{",
    "  \"idempotency_key\": \"agent-7f3c-fin\",",
    "  \"expected_version\": 7",
    "}",
    "",
    "응답은 세 요청 모두 202와",
    "{execution_id, operation, state, ...}",
    "입니다. state.version을 다음",
    "요청의 expected_version으로 쓰지",
    "말고, WAITING_FOR_OPERATION이 된",
    "뒤 GET으로 읽은 값을 씁니다.",
  ]]].forEach(([title, lines], i) => {
    const x = MX + i * (mw + 0.2);
    s.addText(title, { x, y: Y0, w: mw, h: 0.32, fontSize: 13, bold: true, color: C.accent1, margin: 0, isTextBox: true, objectName: "sub" });
    code(s, lines.join("\n"), { x, y: Y0 + 0.4, w: mw, h: 3.9, fontSize: 10 });
  });
  bullets(s, [
    "Step의 sequence는 최초 제출이 0을 썼으므로 다음 Operation은 1부터입니다.",
    "코드가 만든 변수(df)는 커널에 남아 있어 다음 Operation에서 그대로 씁니다.",
  ], { y: 5.75, h: 0.9, fontSize: 12 });

  s = S("6.6 상태");
  y = T(s, ["state.status", "뜻", "끝"], [
    ["QUEUED", "대기. 커널 배정 전", ""],
    ["RUNNING", "실행 중", ""],
    ["WAITING_FOR_OPERATION", "MULTI에서 다음 Operation이나 finalize를 기다림", ""],
    ["FINALIZING", "finalize 처리 중", ""],
    ["CANCEL_REQUESTED", "취소 요청을 받고 정리 중", ""],
    ["SUCCEEDED", "성공", "예"],
    ["FAILED", "실패. state.reason.code에 이유", "예"],
    ["CANCELLED", "취소 확정", "예"],
  ], [3.2, 4.2, 0.8], { fontSize: 11.5, mono: [0] });
  T(s, ["대상", "result.status"], [
    ["Operation", "QUEUED, RUNNING, SUCCEEDED, FAILED, CANCELLED"],
    ["Step", "PENDING, RUNNING, SUCCEEDED, FAILED, SKIPPED(앞 Step의 실패나 취소로 실행되지 않음), CANCELLED(실행 중 취소)"],
  ], [1.2, 2.73], { x: MX + 8.4, y: Y0, fontSize: 11 });
  bullets(s, [
    "state.version은 상태가 바뀔 때마다 늘어납니다. MULTI 명령의 expected_version에 씁니다.",
    "state.reason은 {code, message, detail}로 왜 이 상태인지를 알려 줍니다. 정상적으로 실행 중(RUNNING)일 때만 null입니다. 코드 목록은 다음 쪽에 있습니다.",
    "retry.strategy는 NOT_RETRYABLE, FROM_FAILED_STEP(보존한 커널에서 실패한 Step부터. 보존은 1시간), FROM_START(새 커널에서 처음부터) 중 하나입니다. executor가 정하고 호출자는 고르지 않습니다.",
    "CANCELLED여도 커널 정리가 끝났다는 보장은 없습니다. recovery.runtime_session_cleanup_status로 확인합니다.",
  ], { y: y + 0.2, h: 2.2, fontSize: 12 });

  s = S("6.6 상태: 이유 (state.reason.code)");
  T(s, ["상태", "reason.code", "뜻"], [
    ["QUEUED", "ADMISSION_DRAINING", "점검으로 신규 시작이 중단됨"],
    ["QUEUED", "NO_ACTIVE_TARGET, PROFILE_UNSUPPORTED", "쓸 수 있는 런타임이 없음, 그 profile을 받는 런타임이 없음"],
    ["QUEUED", "CAPACITY_FULL, MEMORY_LIMIT", "런타임이 모두 동시 실행 한도에 참, 메모리 한도"],
    ["QUEUED", "TARGET_UNAVAILABLE", "커널을 가진 런타임이 내려감"],
    ["QUEUED", "WAITING_FOR_WORKER", "자리는 있고 차례를 기다림. detail.queue_position이 대기 순번"],
    ["RUNNING", "WORKER_HANDOVER", "다른 서버가 이어받는 중"],
    ["WAITING_FOR_OPERATION", "AWAITING_NEXT_OPERATION", "다음 Operation이나 finalize를 기다림"],
    ["FINALIZING, SUCCEEDED", "COMPLETED, AGENT, WAIT_TIMEOUT, MAX_RUNTIME", "SINGLE의 정상 종료, finalize로 종료, 대기 기한으로 종료, 전체 수명으로 종료"],
    ["CANCEL_REQUESTED, CANCELLED", "CANCELLED_BY_REQUEST, MAX_RUNTIME", "요청으로 취소(message가 취소 사유), 전체 수명"],
    ["FAILED", "TOOL_ERROR", "코드 오류"],
    ["FAILED", "STEP_TIMEOUT, OPERATION_TIMEOUT, OPERATION_WAIT_TIMEOUT", "Step 시간 제한, Operation 시간 제한, MULTI 대기 기한"],
    ["FAILED", "EXECUTION_TIMEOUT, QUEUE_TIMEOUT", "전체 수명(7일) 초과, 대기 한도(24시간) 초과"],
    ["FAILED", "OUTPUT_LIMIT_EXCEEDED", "출력 한도 초과"],
    ["FAILED", "RUNTIME_UNAVAILABLE, RUNTIME_SESSION_LOST, INFRASTRUCTURE_ERROR, WORKER_SHUTDOWN, LEASE_EXPIRED", "런타임 또는 서버 문제. retry.strategy를 보고 재시도"],
    ["FAILED", "COMPLETION_FAILED, INTERNAL_ERROR", "노트북과 결과물 후처리 실패(재시도 불가), executor 내부 오류"],
  ], [2.7, 5.2, 4.43], { fontSize: 10, mono: [0, 1] });

  s = S("6.7 실행 목록 (GET /executions)");
  lead(s, "최신순 목록입니다. 필터는 모두 AND로 걸립니다. 각 항목의 context.user_id로 소유자를 압니다.", Y0, 0.4);
  y = T(s, ["쿼리", "설명"], [
    ["user_id", "소유자로 거릅니다. 마스터키와 관리자가 씁니다. 일반키는 빼거나 X-User-Id와 같은 값만 넣을 수 있고, 다르면 403 FORBIDDEN입니다"],
    ["project_id, session_id", "실행의 context로 거릅니다. X-Project-Id, X-Session-Id와 같은 형식 검사를 받습니다"],
    ["trigger_type", "INTERACTIVE 또는 BATCH"],
    ["status", "state.status 값(6.6절)"],
    ["cursor, limit", "limit은 1~200, 기본 100. 응답은 {items, next_cursor}"],
  ], [2.6, 9.73], { y: 1.75, fontSize: 11, mono: [0] });
  y = sub(s, "목록 항목의 필드", y + 0.15);
  T(s, ["필드", "설명"], [
    ["execution_id, operation_mode, trigger", "실행 ID, SINGLE 또는 MULTI, 제출할 때의 trigger"],
    ["tenant_id, context", "실행이 속한 tenant, {user_id, project_id, session_id}"],
    ["state, lifecycle", "{status, version, reason}, 시작과 종료 시각"],
    ["step_count, metadata", "Step 수, 제출할 때의 metadata"],
    ["created_by, updated_by, created_at, updated_at", "그 쓰기를 한 X-User-Id와 시각"],
  ], [4.4, 7.93], { y, fontSize: 11, mono: [0] });

  s = S("6.7 실행 상태 (GET /executions/{id})");
  y = T(s, ["필드", "설명"], [
    ["state", "status, version, reason({code, message, detail}. 이 상태인 이유)"],
    ["lifecycle", "operation_mode, operation_wait_timeout_seconds, started_at, finished_at"],
    ["retry", "strategy, count, from_sequence, retained_runtime_session_until"],
    ["deadlines", "operation_wait_expires_at(MULTI 대기 기한), execution_expires_at"],
    ["context", "user_id, project_id, session_id"],
    ["runtime", "type, pool, profile, target_id, kernel_id. kernel_id는 Jupyter 커널 ID이고 호출자의 X-Session-Id와 무관합니다. 커널을 만들기 전과 정리한 뒤에는 null입니다"],
    ["workspace", "path, notebook_path, notebook_projection{status, attempt_count, error_message, projected_at}. 노트북에 최신 출력이 반영됐는지를 봅니다"],
    ["recovery", "커널 정리 상태(runtime_session_cleanup_status, runtime_abort_status)"],
    ["trigger, metadata, tenant_id", "제출할 때의 값"],
    ["created_by, updated_by", "그 쓰기를 한 X-User-Id"],
    ["created_by_client, updated_by_client", "executor가 본 호출 서비스의 이름. 이 서비스를 거친 요청은 모두 이 서비스의 이름으로 기록되고, 호출자 키의 이름이 아닙니다"],
  ], [3.8, 8.53], { fontSize: 11.5, mono: [0] });
  bullets(s, [
    "현재 상태의 원본입니다. 이벤트나 다른 응답과 다르면 이 응답을 기준으로 판단합니다.",
    "?wait_seconds=N(0~30, 기본 0)을 붙이면 실행이 WAITING_FOR_OPERATION이나 끝 상태가 될 때까지 최대 N초 응답을 붙잡았다가, 시간이 다 되면 그때의 상태를 줍니다. 이 서비스의 executor 응답 대기(EXECUTOR_TIMEOUT_SECONDS, 기본 30초)보다 충분히 작은 값을 씁니다. 같은 값이면 504가 날 수 있습니다.",
  ], { y: y + 0.1, h: 1.1, fontSize: 11 });

  s = S("6.8 결과 읽기");
  steps(s, [
    ["상태", "GET /executions/{id}로 끝났는지와 state.reason을 봅니다."],
    ["요약", "GET /executions/{id}/result로 Step별 status, error_message, output_summary를 봅니다. 여기까지는 응답이 작습니다."],
    ["원문", "출력 원문이 필요할 때만 /notebook?view=FULL 또는 /notebook/cells/{n}을 읽습니다."],
    ["파일", "/artifacts 목록에서 찾아 /artifacts/{artifact_id}/content로 받습니다."],
  ], { y: Y0, h: 1.7, fontSize: 11.5 });
  y = T(s, ["경로 (/executions/{id} 아래)", "내용", "용도"], [
    ["/result", "Execution 상태와 모든 Operation, Step, 시도 요약, 결과물 요약 (페이지 없음)", "한 번에 전체 결과"],
    ["/steps", "모든 Step의 현재 상태 (페이지)", "진행 확인"],
    ["/steps/{step_id}", "Step 하나: 실행한 코드 출처(source), lineage, 결과", "실패한 Step 확인"],
    ["/operations", "Operation 이력 (페이지)", "MULTI의 흐름"],
    ["/operations/{operation_id}", "Operation 하나", ""],
    ["/operations/{operation_id}/result", "Operation과 그 Step 결과 전부", "MULTI에서 방금 붙인 것만 볼 때"],
    ["/operations/{operation_id}/steps", "그 Operation의 Step (페이지)", ""],
  ], [3.6, 5.6, 3.13], { y: 3.15, fontSize: 11, mono: [0] });
  bullets(s, [
    "Step 결과(operations[].steps[].result)는 status, error_message, output_summary(출력 종류와 개수, has_image, has_error), result_ref입니다.",
    "result_ref는 내부 저장 경로라 호출자가 열 수 없습니다. 출력 원문은 노트북 경로로 읽습니다(6.9절).",
  ], { y: y + 0.1, h: 0.95, fontSize: 11.5 });

  s = S("6.9 노트북: 셀 코드와 출력 원문");
  y = T(s, ["경로 (/executions/{id} 아래)", "설명"], [
    ["/notebook?view=SUMMARY&start_index=0&limit=20", "셀 목록. SUMMARY(기본)는 코드 미리보기와 출력 요약만 줍니다"],
    ["/notebook?view=FULL", "페이지 안 셀의 코드 전체와 출력 전체(outputs[])"],
    ["/notebook/cells/{cell_index}", "셀 하나. 항상 전체"],
  ], [5.2, 7.13], { fontSize: 11.5, mono: [0] });
  y = sub(s, "셀의 필드", y + 0.2);
  y = T(s, ["필드", "설명"], [
    ["index, id, type", "노트북 안의 순서, 셀 ID, 셀 종류(code, markdown)"],
    ["execution_count, line_count", "실행 번호, 코드 줄 수"],
    ["source_preview, source_truncated", "SUMMARY에서 코드 앞부분과 잘렸는지 여부"],
    ["source", "FULL과 셀 하나 조회에서 코드 전체"],
    ["output_summary", "output_count, output_types, mime_types, has_image, image_count, has_error"],
    ["outputs[]", "FULL과 셀 하나 조회에서 출력 전체. Jupyter 출력 형식(stream, execute_result, display_data, error)"],
  ], [3.8, 8.53], { y, fontSize: 11.5, mono: [0] });
  bullets(s, [
    "limit은 1~200(기본 20)입니다. 응답의 page(start_index, limit, total_count, has_more)로 다음 페이지를 압니다.",
    "출력 원문을 읽는 방법은 이것뿐입니다. 이미지는 display_data.data[\"image/png\"]에 base64로 옵니다.",
    "셀 번호는 노트북 순서이고 Step의 sequence와 같지 않을 수 있습니다. SUMMARY로 먼저 셀을 찾습니다.",
    "노트북은 실행 중과 실패 뒤에도 읽을 수 있습니다. 최신 출력이 반영됐는지는 workspace.notebook_projection.status로 봅니다.",
  ], { y: y + 0.1, h: 1.7, fontSize: 11.5 });

  s = S("6.10 이벤트 이력");
  lead(s, "GET /executions/{id}/events?after_sequence=&cursor=&limit= 로 읽습니다. limit은 1~500(기본 200)이고 event_sequence 오름차순입니다. 각 항목은 event_id, event_sequence, event_type, payload, occurred_at을 가집니다.", Y0, 0.75);
  y = T(s, ["event_type", "언제"], [
    ["execution.started", "런타임을 준비하고 처음 실행을 시작할 때 한 번(재시도에서는 다시 오지 않음). payload.runtime은 {provider, profile, target_id, kernel_id}. 런타임 준비 전에 실패하면 이 이벤트 없이 execution.completed가 옵니다"],
    ["execution.operation_started", "Operation 시작"],
    ["execution.step_started, execution.step_completed", "Step 시작과 끝(시도마다)"],
    ["execution.step_handover_started, execution.step_handover_completed", "실행 중인 Step의 담당 서버가 바뀜"],
    ["execution.operation_completed", "Operation 끝. payload.status와 payload.execution_status(MULTI는 WAITING_FOR_OPERATION)"],
    ["execution.completed", "Execution 끝. 성공뿐 아니라 실패와 취소도 이 이벤트입니다. payload.status를 봅니다"],
  ], [5.0, 7.33], { y: 2.1, fontSize: 11.5, mono: [0] });
  y = sub(s, "진행 상황을 보는 두 가지 방법", y + 0.2);
  bullets(s, [
    "GET /executions/{id}를 2~5초 간격으로 읽습니다. 가장 간단합니다.",
    "GET /executions/{id}/events?after_sequence=<마지막으로 본 event_sequence>로 새 이벤트만 읽습니다. 응답에 next_cursor가 있으면 그대로 cursor로 넘겨 이어 읽고, 이때 after_sequence는 뺍니다.",
    "이벤트는 깨우는 신호로만 쓰고 최종 판단은 상태 조회로 합니다.",
  ], { y, h: 1.4, fontSize: 12 });

  s = S("6.11 결과물 (artifact)");
  y = T(s, ["경로 (/api/v1/executor 아래)", "설명"], [
    ["GET /executions/{id}/artifacts", "그 실행의 결과물 목록. limit은 1~1000, 기본 100"],
    ["GET /artifacts/{artifact_id}", "결과물 하나의 정보"],
    ["GET /artifacts/{artifact_id}/content", "파일 내용. Content-Type은 파일 종류, Content-Disposition에 파일 이름, ETag는 내용의 SHA-256"],
    ["POST /executions/{id}/artifacts", "호출자가 쓴 텍스트(리포트 등)를 그 실행의 결과물로 저장. 201"],
  ], [4.6, 7.73], { fontSize: 11.5, mono: [0] });
  y = sub(s, "결과물의 필드", y + 0.2);
  y = T(s, ["필드", "설명"], [
    ["artifact_id, name, description", "ID, 이름, 설명"],
    ["type", "NOTEBOOK, REPORT, PLOT, DATASET, MODEL, METRIC, LOG, OTHER"],
    ["status", "AVAILABLE, INCOMPLETE, DELETED. 노트북이 AVAILABLE이어도 분석이 성공했다는 뜻은 아닙니다"],
    ["storage", "type, uri, relative_path, media_type, size_bytes, checksum_sha256. 파일 내용은 /content 경로로 받습니다"],
    ["produced_by, lineage", "만든 실행과 Step의 ID(execution_id, execution_step_id 등), 바탕이 된 결과물(parent_artifact_id)"],
    ["metadata", "저장할 때 붙인 값"],
  ], [3.4, 8.93], { y, fontSize: 11.5, mono: [0] });
  bullets(s, [
    "파일은 받는 시점의 전체 내용입니다. Range를 넘기지 않으므로 항상 200 전체로 옵니다.",
    "실행 노트북(NOTEBOOK, notebooks/execution.ipynb)은 실행 중에도 받을 수 있습니다.",
    "화면 사용자는 이 경로 대신 /api/v1/artifacts/{id}와 /view/artifacts/{id}를 씁니다(3.6절).",
  ], { y: y + 0.1, h: 1.2, fontSize: 11.5 });

  s = S("6.11 결과물: 텍스트를 결과물로 저장");
  lead(s, "POST /executions/{id}/artifacts는 성공한(SUCCEEDED) 실행에만 됩니다. 리포트처럼 호출자가 쓴 텍스트를 그 실행의 결과물로 남기고, 원하면 노트북 끝에 붙입니다.", Y0, 0.75);
  y = T(s, ["본문 필드", "필수", "설명"], [
    ["idempotency_key", "필수", "1~255자"],
    ["type", "필수", "REPORT, NOTEBOOK, PLOT, METRIC, LOG, OTHER. DATASET과 MODEL은 안 됩니다"],
    ["source", "필수", "{\"type\": \"INLINE\", \"content\": \"<UTF-8 텍스트>\"}"],
    ["name", "선택", "1~255자"],
    ["description", "선택", "4000자 이하"],
    ["media_type", "선택", "예: text/markdown"],
    ["append_to_notebook", "선택", "true면 Markdown 셀로 실행 노트북 끝에 붙입니다. type이 REPORT일 때만 됩니다"],
    ["metadata", "선택", "호출자 값"],
  ], [2.6, 0.9, 3.9], { y: 2.1, fontSize: 11.5, mono: [0] });
  code(s, [
    "POST /api/v1/executor/executions/{id}/artifacts",
    "X-Api-Key: $API_KEY",
    "X-User-Id: <사번>",
    "Content-Type: application/json",
    "",
    "{",
    "  \"idempotency_key\": \"report-7f3c2a10\",",
    "  \"type\": \"REPORT\",",
    "  \"name\": \"weekly-report.md\",",
    "  \"media_type\": \"text/markdown\",",
    "  \"source\": {\"type\": \"INLINE\",",
    "             \"content\": \"# 주간 리포트\\n...\"},",
    "  \"append_to_notebook\": true",
    "}",
    "",
    "→ 201  {artifact_id, name, type, status, storage, ...}",
  ].join("\n"), { x: MX + 7.6, y: 2.1, w: CW - 7.6, h: 3.6, fontSize: 10 });

  s = S("6.12 취소, 재시도, 커널 사용량");
  y = T(s, ["경로 (/executions/{id} 아래)", "본문", "동작"], [
    ["POST /cancel", "{idempotency_key, reason?}\n사유는 2000자 이하", "CANCEL_REQUESTED를 거쳐 CANCELLED(또는 FAILED)가 됩니다. 조회로 확인합니다. 이미 취소 요청 중이면 현재 상태를 그대로 돌려주고, 끝난 실행은 409입니다. 실행 중이던 Step은 CANCELLED, 시작 전 Step은 SKIPPED가 됩니다"],
    ["POST /retry", "{idempotency_key}", "SINGLE이 FAILED이고 retry.strategy가 NOT_RETRYABLE이 아닐 때만 됩니다. 새 Execution을 만들지 않고 같은 ID로 다시 돕니다. 시작 Step은 상태 조회의 retry.from_sequence입니다. 조건이 안 맞으면 409입니다"],
    ["POST /finalize", "{idempotency_key, expected_version}", "MULTI를 닫습니다(6.5절). FINALIZING을 거쳐 SUCCEEDED가 되고, 후처리가 실패하면 FAILED(COMPLETION_FAILED)입니다"],
    ["GET /kernel-usage", "", "그 실행의 커널 상태(kernel_state)와 지금의 메모리(kernel.memory_bytes), CPU(kernel.cpu_seconds), 프로세스 수, 관측 시각(observed_at). 끝난 Step이 기록한 최대 메모리와 CPU 시간(steps)도 줍니다"],
  ], [2.5, 3.0, 6.83], { fontSize: 11.5, mono: [0, 1] });
  bullets(s, [
    "MULTI는 재시도 대신 고친 코드를 새 Operation으로 붙입니다.",
    "취소 사유(reason)는 실행의 state.reason.message에 남습니다.",
    "관리자는 화면에서 어떤 실행이든 취소할 수 있습니다(8.4절). 화면 사용자는 채팅의 \"중지\"(POST /runs/{id}/cancel)로 자기 분석을 멈춥니다. 이때 실행 중인 분석 코드도 함께 취소됩니다.",
  ], { y: y + 0.2, h: 1.5, fontSize: 12 });

  s = S("6.13 화면 사용자와 관리자의 조회");
  lead(s, "브라우저(SSO 로그인)에서는 같은 경로로 조회를 합니다. 화면의 \"실행 이력\"이 이 경로를 씁니다. 분석 실행 자체는 채팅(3.3절)으로 요청하고, 실행을 직접 제출하는 것은 API 키 호출자만 할 수 있습니다.", Y0, 0.75);
  y = T(s, ["호출자", "목록 (GET /executions)", "상세 (GET /executions/{id}/...)", "그 밖"], [
    ["화면 사용자", "서버가 로그인한 사용자로 고정합니다. project_id와 session_id는 내가 속한 프로젝트와 내 세션만 됩니다(아니면 404). session_id를 주면 project_id는 서버가 채웁니다", "실행이 속한 프로젝트의 구성원이면 볼 수 있습니다. 프로젝트 없이 만들어진 실행은 소유자만 봅니다. 아니면 404입니다", "쓰기와 /artifacts 경로는 404, 재시도 이력과 진단은 403입니다"],
    ["관리자", "모든 사용자의 실행입니다. user_id로 한 사용자, tenant_id로 다른 tenant의 실행을 봅니다", "모든 실행. 재시도 이력(attempts)과 내부 진단(diagnostics)도 봅니다", "POST /executions/{id}/cancel로 어떤 실행이든 취소합니다(8.4절)"],
  ], [1.6, 4.0, 4.0, 2.73], { y: 2.1, fontSize: 11.5, boldFirst: true });
  bullets(s, [
    "화면이 어떤 메뉴를 보여 줄지는 GET /users/me의 permissions로 정합니다. all_executions가 true면 모든 사용자의 실행과 사용자 필터를, execution_internals가 true면 진단과 시도 탭을 보여 줍니다.",
    "브라우저의 쓰기 요청(관리자의 취소)에는 X-CSRF-Token이 필요합니다.",
    "executor에 연결되지 않으면 502 EXECUTOR_UNAVAILABLE, 시간 안에 답하지 않으면 504 EXECUTOR_TIMEOUT입니다. 잠시 후 다시 시도합니다.",
  ], { y: y + 0.2, h: 1.7, fontSize: 12 });

  s = S("6.14 오류 코드");
  lead(s, "이 서비스가 중계 전에 내는 오류(400, 401, 403, 404, 413, 502, 504)는 5.6절에 있습니다. 아래는 executor가 내는 코드입니다.", Y0, 0.4);
  y = T(s, ["상태", "code", "뜻", "대처"], [
    ["404", "EXECUTION_NOT_FOUND, ARTIFACT_NOT_FOUND 등 *_NOT_FOUND", "없거나, 다른 tenant 또는 (일반키) 다른 사용자의 것", "ID 확인"],
    ["409", "EXECUTION_VERSION_CONFLICT", "expected_version이 현재와 다름", "상태를 다시 읽고 판단"],
    ["409", "INVALID_STATE_TRANSITION", "지금 상태에서 할 수 없음(끝난 실행 취소, 대기 중이 아닌데 추가 등)", "상태 확인"],
    ["409", "IDEMPOTENCY_CONFLICT", "같은 멱등키에 다른 본문", "새 작업은 새 키로"],
    ["409", "EXECUTION_NOTEBOOK_NOT_AVAILABLE, ARTIFACT_CONTENT_UNAVAILABLE", "노트북이 아직 없음, 결과물이 AVAILABLE이 아니라 내용을 줄 수 없음", "잠시 뒤 다시"],
    ["413", "REQUEST_BODY_TOO_LARGE", "본문 30MiB 초과", "코드 줄이기"],
    ["422", "REQUEST_VALIDATION_ERROR", "필수 값 누락, 타입과 길이와 패턴 오류, 모르는 필드", "details대로 고치기"],
    ["422", "INVALID_EXECUTION_SPEC", "규칙 위반: Step 수와 크기와 시간 한도, sequence 순서, SINGLE과 MULTI 규칙", "details[].type과 context대로 고치기"],
    ["422", "UNSUPPORTED_RUNTIME_PROFILE, INVALID_CURSOR, NOTEBOOK_READ_ERROR", "받지 않는 profile, 잘못된 cursor, 노트북 페이지 값 오류나 깨진 노트북", "값 확인"],
    ["400", "ARTIFACT_REGISTRATION_ERROR", "결과물로 저장할 내용이 비었거나 너무 큼", "내용 확인"],
    ["500", "INTERNAL_ERROR", "executor 내부 오류", "X-Request-ID와 함께 문의"],
    ["503", "DATABASE_UNAVAILABLE, RUNTIME_UNAVAILABLE", "executor DB 일시 장애, 런타임이 커널 정보를 주지 않음", "같은 멱등키로 잠시 뒤"],
  ], [0.8, 4.4, 4.6, 2.53], { y: 1.75, fontSize: 10.5, mono: [1] });
  note(s, "오류의 모양은 2.5절과 같습니다. details는 항상 있고(없으면 빈 목록), 잘못된 값마다 location, type, context(한도와 실제 값)가 들어갑니다.", y + 0.2);

  s = S("6.14 오류 코드: INVALID_EXECUTION_SPEC의 details[].type");
  T(s, ["type", "뜻"], [
    ["too_many_steps, execution_step_limit_exceeded, steps_empty", "Operation의 Step 수 초과, Execution 전체 Step 수 초과, Step이 없음"],
    ["inline_source_too_large, source_blank", "코드가 너무 큼, 코드가 비어 있음"],
    ["sequence_not_contiguous, first_sequence_not_zero", "sequence에 빈틈이 있음, 첫 번호가 0이 아님"],
    ["not_allowed_for_single, required_for_multi, multi_requires_interactive", "SINGLE에 대기 시간을 넣음, MULTI에 대기 시간이 없음, MULTI인데 trigger가 INTERACTIVE가 아님"],
    ["unsupported_schema_version, exceeds_max_runtime, session_without_project, reserved_value", "schema_version 오류, 시간 제한이 전체 수명을 넘음, 세션만 있고 프로젝트가 없음, 예약된 값을 씀"],
  ], [6.2, 6.13], { fontSize: 11.5, mono: [0] });

  s = S("6.15 알려진 제약");
  T(s, ["제약", "이렇게 씁니다"], [
    ["실시간 이벤트 스트림이 없습니다", "상태 조회나 /events를 주기적으로 읽습니다(6.10절)"],
    ["Step 결과 파일(result_ref)은 열 수 없습니다", "노트북 경로로 출력을 읽습니다(6.9절)"],
    ["Range를 받지 않습니다", "파일은 항상 전체로 받습니다"],
    ["Location이 executor 기준 경로입니다", "앞의 /api/v1/ 을 /api/v1/executor/ 로 바꿔 씁니다"],
    ["코드를 파일 경로로 넘길 수 없습니다", "source는 INLINE만 씁니다. 외부 호출자는 executor의 입력 저장소에 쓸 수 없습니다"],
    ["Idempotency-Key 헤더를 쓰지 않습니다", "멱등키는 본문의 idempotency_key로 보냅니다"],
    ["본문으로 소유자를 정할 수 없습니다", "context, tenant_id, actor를 본문에 넣으면 422입니다. 헤더와 키가 정합니다"],
    ["다른 tenant의 실행 이벤트로 채팅이 이어지지 않습니다", "이 서비스의 채팅과 배치 리포트는 이 서비스 tenant의 실행만 따라갑니다. 다른 tenant의 호출자는 조회로 결과를 확인합니다"],
  ], [5.0, 7.33], { fontSize: 12, boldFirst: true });
}


// ================= 7. batch
section2("7. batch (배치)", ["7.1 특성과 개념", "7.2 기본 흐름", "7.3 경로와 호출자별 권한", "7.4 헤더 규칙", "7.5 런타임, 스크립트와 버전", "7.6 배치 등록", "7.7 일정", "7.8 정책", "7.9 배치 수정", "7.10 켜기와 끄기", "7.11 실행 (Run)", "7.12 결과 받기", "7.13 대화의 노트북을 스크립트로", "7.14 배치 리포트", "7.15 오류 코드", "7.16 알려진 제약"]);
{
  let s = S("7.1 batch의 특성과 개념");
  lead(s, "batch는 Jupyter 노트북을 올려 두고 일정이나 수동 요청으로 실행하는 서비스입니다. 실행 자체는 executor가 하고, batch는 스크립트 보관, 일정, 실행 접수와 추적을 맡습니다. /api/v1/batch/{경로}로 호출하면 batch의 /api/v1/{경로}로 중계됩니다. 배치 리포트와 대화 노트북 등록은 이 서비스가 직접 처리합니다.", Y0, 1.0);
  code(s, [
    "Script (노트북) 1 ── * Version     (바이트가 고정된 한 벌. 번호 1, 2, 3 ...)",
    "Batch 1 ── 1 Version (고정) + runtime + schedule + policy     (등록하면 꺼진 상태)",
    "Batch 1 ── * Run                   (실행 한 번 = executor Execution 하나)",
    "Batch 1 ── * SkippedWindow         (실행하지 않고 지나간 예약 구간)",
  ].join("\n"), { y: 2.35, h: 1.0, fontSize: 11 });
  T(s, ["개념", "설명"], [
    ["Script", "올린 노트북. 이름과 버전 목록을 가집니다. 타입은 NOTEBOOK 하나입니다"],
    ["Version", "노트북 원본 한 벌. 같은 바이트를 다시 올리면 새로 만들지 않습니다. 비어 있지 않은 코드 셀 하나가 Step 하나가 됩니다"],
    ["Batch", "어떤 버전을, 어떤 런타임에서, 언제, 어떤 정책으로 돌릴지를 정한 것. 등록하면 꺼져 있고 enable로 켭니다"],
    ["Run", "실행 한 번. 수동 실행이나 예약 시각에 생기고 executor Execution 하나와 1:1입니다"],
    ["소유", "모든 자원은 (tenant, 사용자)의 것입니다. tenant는 키가, 사용자는 X-User-Id가 정합니다(화면 사용자는 이 서비스의 tenant와 로그인한 사용자). 응답의 user_id가 소유자입니다"],
    ["기록", "created_by와 updated_by는 요청한 사용자입니다. 예약 실행이나 상태 반영처럼 사람이 하지 않은 변경은 null입니다"],
  ], [1.6, 10.73], { y: 3.5, fontSize: 11.5, mono: [0] });

  s = S("7.2 기본 흐름");
  steps(s, [
    ["런타임 확인", "GET /batch/runtimes로 고를 수 있는 런타임을 봅니다."],
    ["노트북 업로드", "POST /batch/scripts로 .ipynb를 올립니다. 채팅 결과 노트북은 from-notebook으로 올립니다."],
    ["배치 등록", "POST /batch/batches. 꺼진 상태로 만들어집니다."],
    ["시험과 켜기", "POST .../runs로 한 번 돌려 보고 POST .../enable로 일정을 켭니다."],
    ["결과", "GET .../runs/{run_id}로 상태를 보고, 끝나면 executor 경로로 결과 노트북을 받습니다."],
  ], { y: Y0, h: 1.75, fontSize: 11 });
  code(s, [
    "POST /api/v1/batch/scripts",
    "X-Api-Key: $API_KEY",
    "X-User-Id: <사번>",
    "Idempotency-Key: 1b6c2f0e-...",
    "Content-Type: multipart/form-data; boundary=...",
    "",
    "(file=@daily.ipynb, type=NOTEBOOK, name=Daily line report)",
    "",
    "→ 201 ScriptView  {id, name, latest_version: {id, version_number, ...}}",
  ].join("\n"), { x: MX, y: 3.2, w: 6.0, h: 1.75, fontSize: 9.5 });
  code(s, [
    "POST /api/v1/batch/batches",
    "X-Api-Key: $API_KEY",
    "X-User-Id: <사번>",
    "X-Project-Id: <프로젝트 ID>",
    "Idempotency-Key: 8d1f...",
    "Content-Type: application/json",
    "",
    "{\"name\": \"Weekdays 08:00\", \"script_id\": \"<script id>\",",
    " \"runtime\": {\"type\": \"JUPYTER\", \"profile\": \"default\"},",
    " \"schedule\": {\"definition\": {\"kind\": \"CRON\",",
    "               \"expression\": \"0 8 * * MON-FRI\"}}}",
    "",
    "→ 201 BatchView  {id, enabled: false, ...}   ETag: \"1\"",
  ].join("\n"), { x: MX + 6.2, y: 3.2, w: CW - 6.2, h: 2.5, fontSize: 9.5 });
  code(s, [
    "GET  /api/v1/batch/batches/<batch id>      → 200, ETag: \"1\"",
    "POST /api/v1/batch/batches/<batch id>/enable",
    "If-Match: \"1\"",
    "Idempotency-Key: 4a0e...",
    "→ 200 BatchView  {enabled: true, ...}   ETag: \"2\"",
  ].join("\n"), { x: MX, y: 5.1, w: 6.0, h: 1.1, fontSize: 9.5 });
  note(s, "화면 사용자는 같은 경로를 로그인 쿠키와 X-CSRF-Token으로 부릅니다. Idempotency-Key와 If-Match 규칙은 같습니다.", 6.4);

  s = S("7.3 경로와 호출자별 권한");
  T(s, ["구분", "Method", "경로 (/api/v1/batch 아래)", "하는 일", "화면 사용자", "일반키", "마스터키"], [
    ["런타임", "GET", "/runtimes", "고를 수 있는 런타임", "가능", "가능", "가능"],
    ["스크립트", "GET", "/scripts, /scripts/{id}", "목록, 상세", "내 것", "X-User-Id 것", "tenant 전체"],
    ["스크립트", "POST", "/scripts", "노트북 업로드", "가능", "가능", "가능"],
    ["스크립트", "PATCH, DELETE", "/scripts/{id}", "이름 변경, 삭제", "내 것", "X-User-Id 것", "X-User-Id 것"],
    ["버전", "GET", "/scripts/{id}/versions, /versions/{version_id}, /versions/{version_id}/content", "버전 목록, 상세, 원본 파일", "내 것", "X-User-Id 것", "tenant 전체"],
    ["버전", "POST", "/scripts/{id}/versions", "새 버전 업로드", "내 것", "X-User-Id 것", "X-User-Id 것"],
    ["배치", "GET", "/batches, /batches/{id}, /batches/{id}/skipped-windows", "목록, 상세, 건너뛴 일정", "내 것", "X-User-Id 것", "tenant 전체"],
    ["배치", "POST", "/batches", "등록", "가능", "가능", "가능"],
    ["배치", "PATCH, DELETE", "/batches/{id}", "수정, 삭제", "내 것", "X-User-Id 것", "X-User-Id 것"],
    ["배치", "POST", "/batches/{id}/enable, /disable", "일정 켜기, 끄기", "내 것", "X-User-Id 것", "X-User-Id 것"],
    ["실행", "GET", "/batches/{id}/runs, /runs/{run_id}", "실행 이력, 실행 상세", "내 것", "X-User-Id 것", "tenant 전체"],
    ["실행", "POST", "/batches/{id}/runs, /runs/{run_id}/cancel", "지금 실행, 취소", "내 것", "X-User-Id 것", "X-User-Id 것"],
    ["이 서비스", "POST", "/scripts/from-notebook", "대화의 노트북을 스크립트로", "가능", "이 서비스 사용자만", "이 서비스 사용자만"],
    ["이 서비스", "GET, POST", "/api/v1/batch-reports (7.14절)", "배치 리포트", "내 것", "X-User-Id 것", "X-User-Id 것"],
  ], [0.9, 1.3, 4.3, 2.1, 1.1, 1.3, 1.33], { fontSize: 10.5, mono: [1, 2] });
  note(s, "표에 없는 경로는 404입니다. 관리자도 배치는 자기 것만 다루고, 다른 사용자의 배치는 GET /api/v1/admin/users/{user_id}/batches로 읽기만 합니다(8.2절). 배치 리포트는 이 서비스 tenant의 배치에만 만들어집니다.", 6.42);

  s = S("7.4 헤더 규칙");
  let y = T(s, ["항목", "규칙"], [
    ["Idempotency-Key", "쓰기(POST, PATCH, DELETE)마다 필수 헤더입니다. 1~255자, 공백 없는 ASCII. 같은 tenant, 사용자, 작업, 키, 본문이면 처음 응답을 그대로 돌려주고(7일 보관), 같은 키에 다른 본문은 409 IDEMPOTENCY_CONFLICT입니다"],
    ["If-Match", "스크립트 이름 변경과 삭제, 배치 수정, 삭제, 켜기, 끄기에 필수입니다. 상세 GET이나 직전 쓰기 응답의 ETag 값을 따옴표까지 그대로 보냅니다(예: \"3\"). 낡았으면 409 REVISION_CONFLICT, 따옴표가 없으면 422 INVALID_REVISION, 헤더가 없으면 422입니다"],
    ["X-Project-Id", "배치 등록(POST /batches) 때만 넘어가고 배치에 저장됩니다. 나중에 바꿀 수 없어서 프로젝트를 옮기려면 새로 등록합니다. 이 서비스 tenant면 구성원인 프로젝트여야 합니다"],
    ["X-Session-Id", "넘기지 않습니다"],
    ["쿼리 user_id", "GET /scripts와 GET /batches에서 받습니다. 범위 규칙은 5.3절과 같습니다"],
    ["GET /runtimes", "누구에게나 같은 목록입니다. 그래도 키 호출자는 X-User-Id를 보내야 합니다"],
    ["Location", "batch 기준 경로(/api/v1/batches/{id})입니다. 앞의 /api/v1/ 을 /api/v1/batch/ 로 바꿔 씁니다"],
    ["본문", "tenant_id 같은 모르는 필드를 넣으면 422입니다. tenant는 키(화면 사용자는 이 서비스)가 정합니다"],
  ], [2.0, 10.33], { fontSize: 11.5, mono: [0] });
  bullets(s, [
    "409 REVISION_CONFLICT를 받으면 다시 GET해서 새 ETag를 받고, 새 Idempotency-Key로 보냅니다. details[0].context에 expected와 current가 있습니다.",
    "Idempotency-Key는 작업 한 번을 가리킵니다. 등록할 때마다 새 값을 쓰고, 같은 요청을 재시도할 때만 같은 값을 씁니다.",
  ], { y: y + 0.15, h: 1.0, fontSize: 12 });

  s = S("7.5 런타임, 스크립트와 버전");
  y = T(s, ["경로", "본문, 쿼리", "성공", "메모"], [
    ["GET /runtimes", "", "200 {items: [{type, profile}]}", "배치 등록의 runtime에 항목 하나를 그대로 넣습니다. executor의 runtime.profile에도 이 값을 씁니다"],
    ["POST /scripts", "multipart: file(.ipynb), type=NOTEBOOK, name?", "201 ScriptView", "Idempotency-Key"],
    ["GET /scripts", "limit(1~100, 기본 50), cursor, user_id", "200 {items, next_cursor}", ""],
    ["GET /scripts/{id}", "", "200 ScriptView와 ETag", ""],
    ["PATCH /scripts/{id}", "{\"name\": \"...\"}", "200 ScriptView", "Idempotency-Key, If-Match"],
    ["DELETE /scripts/{id}", "", "204", "Idempotency-Key, If-Match. 배치가 쓰고 있으면 409 SCRIPT_IN_USE, 진행 중인 run이 있으면 409 SCRIPT_HAS_ACTIVE_RUNS"],
    ["POST /scripts/{id}/versions", "multipart: file", "201 VersionView. 같은 바이트면 200과 기존 버전", "Idempotency-Key. 스크립트의 revision이 올라갑니다"],
    ["GET /scripts/{id}/versions", "limit, cursor", "200 (버전 번호 역순)", ""],
    ["GET /scripts/{id}/versions/{version_id}", "", "200 VersionDetail", "cell_list로 셀마다 실행 여부와 Step 번호를 줍니다"],
    ["GET .../versions/{version_id}/content", "", "200 .ipynb 원본", "파일 이름은 버전의 filename으로 정합니다"],
  ], [3.5, 3.0, 2.6, 3.23], { fontSize: 10.5, mono: [0] });
  bullets(s, [
    "새 버전을 올려도 기존 배치는 바뀌지 않습니다. 배치를 PATCH해서 script_version_number를 바꾸거나 null(최신)로 다시 고정합니다.",
  ], { y: y + 0.1, h: 0.6, fontSize: 12 });

  s = S("7.5 스크립트: 업로드 제한과 응답 필드");
  y = T(s, ["노트북 업로드 규칙", "기본값", "오류"], [
    ["파일 이름이 .ipynb이고 nbformat v4 JSON", "", "422 INVALID_NOTEBOOK"],
    ["파일 크기", "10MiB", "413 UPLOAD_TOO_LARGE, REQUEST_TOO_LARGE"],
    ["전체 셀 수(Markdown 포함)", "1000", "422 TOO_MANY_CELLS"],
    ["비어 있지 않은 코드 셀 수(executor 한도)", "100", "422 TOO_MANY_CELLS"],
    ["코드 셀 하나의 크기", "1MiB", "422 CELL_TOO_LARGE"],
    ["코드 셀이 하나 이상", "", "422 EMPTY_NOTEBOOK"],
    ["언어가 적혀 있으면 Python", "", "422 UNSUPPORTED_LANGUAGE"],
  ], [5.2, 1.6, 5.53], { fontSize: 11.5, mono: [2] });
  y = sub(s, "응답의 필드", y + 0.2);
  T(s, ["응답", "필드"], [
    ["ScriptView", "id, name, type(NOTEBOOK), user_id(소유자), revision(If-Match에 쓰는 번호), latest_version(VersionView), created_at, updated_at, created_by, updated_by, created_by_client, updated_by_client"],
    ["VersionView", "id, script_id, version_number, filename, sha256, code_hash, size_bytes, cells{total, executable, skipped}"],
    ["VersionDetail", "VersionView에 cell_list[{index, type, executed, sequence}]가 더해집니다. executed가 true인 셀이 Step이 되고 sequence가 그 Step 번호입니다. 빈 셀과 Markdown 셀은 건너뜁니다"],
  ], [2.0, 10.33], { y, fontSize: 11.5, mono: [0] });
  note(s, "name은 1~255자이고 생략하면 파일 이름에서 확장자를 뺀 값이 됩니다. created_by_client는 batch가 본 호출 서비스 이름(이 서비스)입니다. 화면에서는 /view/batch-scripts/{script_id}/versions/{version_id}로 버전의 노트북을 Step 번호와 함께 엽니다.", 6.4);

  s = S("7.6 배치 등록 (POST /batches)");
  code(s, [
    "{",
    "  \"name\": \"평일 08시 라인 리포트\",",
    "  \"script_id\": \"<script id>\",",
    "  \"script_version_number\": 2,",
    "  \"runtime\": {\"type\": \"JUPYTER\", \"profile\": \"default\"},",
    "  \"schedule\": {",
    "    \"definition\": {\"kind\": \"CRON\",",
    "                   \"expression\": \"0 8 * * MON-FRI\"},",
    "    \"timezone\": \"Asia/Seoul\",",
    "    \"start_at\": null,",
    "    \"end_at\": null",
    "  },",
    "  \"policy\": {",
    "    \"overlap\": {\"mode\": \"QUEUE\", \"max_queued\": 100},",
    "    \"misfire\": {\"mode\": \"LATEST\", \"grace_seconds\": 300}",
    "  }",
    "}",
  ].join("\n"), { x: MX, y: Y0, w: 5.0, h: 3.6, fontSize: 10 });
  T(s, ["필드", "필수", "설명"], [
    ["name", "필수", "1~255자"],
    ["script_id", "필수", "올려 둔 스크립트"],
    ["script_version_number", "선택", "없으면 등록 시점의 최신 버전에 고정됩니다"],
    ["runtime", "필수", "GET /runtimes의 항목 하나를 그대로"],
    ["schedule", "선택", "없으면 수동 실행 전용이고 켤 수 없습니다(7.7절)"],
    ["schedule.timezone", "선택", "Asia/Seoul만 받습니다"],
    ["schedule.start_at, end_at", "선택", "시간대를 포함한 시각. 시작은 포함, 끝은 미포함"],
    ["policy", "선택", "기본은 overlap SKIP, misfire SKIP(7.8절)"],
  ], [2.9, 0.8, 3.43], { x: MX + 5.2, y: Y0, fontSize: 11, mono: [0] });
  bullets(s, [
    "성공하면 201과 BatchView가 오고 enabled는 false입니다. 등록만으로는 일정이 돌지 않습니다.",
    "배치가 속할 프로젝트는 X-Project-Id 헤더로 정합니다. 나중에 바꿀 수 없습니다.",
    "배치는 등록한 사용자(X-User-Id 또는 로그인한 사용자)의 것이 되고, 실행도 그 사용자의 이름으로 executor에 제출됩니다.",
  ], { y: 5.1, h: 1.5, fontSize: 12 });

  s = S("7.7 일정 (schedule.definition)");
  y = T(s, ["일정", "definition", "메모"], [
    ["한 번", "{\"kind\": \"ONCE\", \"at\": \"2026-12-01T09:00:00+09:00\"}", "시간대를 포함한 시각. start_at 이상, end_at 미만"],
    ["간격", "{\"kind\": \"INTERVAL\", \"seconds\": 1800, \"anchor\": null}", "60~31536000초. anchor는 주기의 기준 시각"],
    ["매일", "{\"kind\": \"CALENDAR\", \"frequency\": \"DAILY\", \"at\": \"08:00:00\"}", "at은 서울 시각. 시간대와 소수 초 없이"],
    ["매주", "{\"kind\": \"CALENDAR\", \"frequency\": \"WEEKLY\", \"at\": \"08:00:00\",\n \"weekdays\": [\"MON\", \"FRI\"]}", "weekdays 필수. MON~SUN"],
    ["매월 (날짜)", "{\"kind\": \"CALENDAR\", \"frequency\": \"MONTHLY\", \"at\": \"09:00:00\",\n \"month_days\": [1, 15]}", "말일은 \"last_day\": true"],
    ["매월 (몇째 요일)", "{\"kind\": \"CALENDAR\", \"frequency\": \"MONTHLY\", \"at\": \"09:00:00\",\n \"nth_weekdays\": [{\"weekday\": \"MON\", \"nth\": 1}]}", "nth는 1~5 또는 -1(마지막)"],
    ["Cron", "{\"kind\": \"CRON\", \"expression\": \"*/10 9-17 * * MON-FRI\"}", "5필드 또는 매크로. 128자 이하"],
  ], [1.9, 6.9, 3.53], { fontSize: 10.5, mono: [1] });
  y = sub(s, "지킬 것", y + 0.12);
  bullets(s, [
    "시간대는 Asia/Seoul입니다. start_at, end_at, ONCE의 at은 +09:00을 붙인 ISO 8601로 보냅니다. 브라우저의 datetime-local 값은 시간대가 없으므로 그대로 보내지 않습니다.",
    "start_at 시각은 포함하고 end_at 시각은 포함하지 않습니다. end_at은 start_at보다 뒤여야 합니다. 종료일까지 돌리려면 end_at을 종료일 23:59:59로 보냅니다.",
    "간격 일정의 anchor를 생략하면 start_at이, 그것도 없으면 저장한 시각이 기준이 됩니다. 응답의 anchor에 채워진 값이 옵니다.",
    "매월 일정은 month_days, last_day, nth_weekdays 가운데 하나 이상이 필요하고, 함께 쓰면 어느 하나에 맞는 날마다 돕니다.",
    "Cron은 요일과 월 이름(MON, JAN)과 @yearly, @annually, @monthly, @weekly, @daily, @midnight, @hourly를 받습니다. 초 필드와 L, W, #은 안 됩니다. 일과 요일을 둘 다 지정하면 둘 중 하나만 맞아도 돕니다.",
  ], { y, h: 2.1, fontSize: 11 });

  s = S("7.8 정책 (policy)");
  lead(s, "앞 실행이 아직 끝나지 않았을 때(overlap)와 예약 시각을 놓쳤을 때(misfire) 어떻게 할지를 정합니다. 고른 mode가 쓰는 필드만 보냅니다. 다른 필드를 함께 보내면 422입니다.", Y0, 0.75);
  y = T(s, ["구분", "mode", "동작", "필드 (기본값, 범위)"], [
    ["overlap", "SKIP (기본)", "제출 대기(QUEUED)나 실행 중(RUNNING)인 run이 있으면 새 run을 SKIPPED(skip_reason OVERLAP)로 남깁니다", ""],
    ["overlap", "QUEUE", "한 번에 하나씩 순서대로 실행합니다. 기다리는 run이 max_queued개면 새 run은 SKIPPED(SKIPPED_CAPACITY)입니다", "max_queued (100, 1~10000)"],
    ["overlap", "PARALLEL", "max_concurrent개까지 동시에 실행하고 나머지는 기다립니다. 대기 한도는 QUEUE와 같습니다", "max_concurrent (필수, 1~100), max_queued (100)"],
    ["overlap", "REPLACE", "기다리던 run은 바로 CANCELLED로 만들고 실행 중인 run에는 취소를 요청한 뒤, 멈추면 새 run을 시작합니다", ""],
    ["misfire", "SKIP (기본)", "놓친 예약을 모두 건너뜁니다", "grace_seconds (300, 1~86400)"],
    ["misfire", "LATEST", "놓친 예약 가운데 가장 최근 한 번만 실행합니다", "grace_seconds"],
    ["misfire", "CATCH_UP", "놓친 예약을 최근 것부터 max_runs개까지, max_age_seconds보다 오래되지 않은 것만 실행합니다", "grace_seconds, max_runs (10, 1~1000), max_age_seconds (86400, 60~31536000)"],
  ], [1.1, 1.5, 6.0, 3.73], { y: 2.05, fontSize: 10.5, mono: [0, 1] });
  bullets(s, [
    "grace_seconds는 지각 허용 시간입니다. 예약 시각에서 이 시간 안에 접수되면 늦어도 그대로 실행하고, 이 시간을 넘긴 예약만 놓친 것으로 보고 misfire 정책을 적용합니다. 서버가 오래 멈췄던 경우가 여기에 해당합니다.",
    "결과 수집(COLLECTING) 중인 run은 실행 중으로 세지 않습니다. 코드 실행이 끝나면 다음 run이 시작됩니다.",
    "수동 실행도 overlap 정책을 따릅니다(7.11절). misfire는 예약 실행에만 적용됩니다.",
    "PATCH로 mode를 바꾸면 그 구간은 새 mode의 기본값에서 시작합니다. mode에 맞지 않는 필드는 422 INVALID_POLICY입니다.",
  ], { y: y + 0.3, h: 1.6, fontSize: 11 });

  s = S("7.8 정책: 건너뛴 예약 (skipped-windows)");
  lead(s, "GET /batches/{id}/skipped-windows는 예약 시각이 됐지만 실행하지 않은 구간을 최신순으로 줍니다. limit(1~100, 기본 50)과 cursor를 받습니다. 배치가 꺼져 있던 동안의 예약은 기록하지 않습니다.", Y0, 0.75);
  y = T(s, ["reason", "뜻"], [
    ["MISFIRE_SKIP, MISFIRE_LATEST, MISFIRE_CATCH_UP", "grace_seconds를 넘겨 놓친 예약 가운데 그 misfire 정책이 실행하지 않은 구간"],
    ["REPLACED_BY_LATEST", "overlap이 REPLACE인데 예약이 여러 개 밀려 있어 가장 최근 것만 실행함"],
    ["DISABLED, DELETED, SCHEDULE_REPLACED", "끄기, 삭제, 일정 변경을 하는 시점에 이미 시각이 됐지만 아직 접수되지 않은 예약"],
    ["OWNER_DEACTIVATED, TENANT_REVOKED", "소유자 비활성화, tenant 폐기로 꺼지는 시점에 이미 시각이 된 예약"],
    ["SCHEDULER_ERROR", "예약 접수가 거듭 실패해 건너뜀. 기본 300초 간격으로 3번 다시 시도한 뒤입니다"],
  ], [5.2, 7.13], { y: 2.1, fontSize: 11.5, mono: [0] });
  y = sub(s, "항목의 필드", y + 0.2);
  y = T(s, ["필드", "설명"], [
    ["id, batch_id, config_number", "항목 ID, 배치, 그때의 배치 설정 번호"],
    ["from_at, until_at, occurrences", "건너뛴 구간의 시작과 끝, 그 구간에 들어 있던 예약 수"],
    ["reason, created_at", "위 표의 이유, 기록한 시각"],
  ], [5.2, 7.13], { y, fontSize: 11.5, mono: [0] });
  note(s, "여기에는 접수되지 않은 예약만 남습니다. overlap 정책으로 건너뛴 실행은 run(status SKIPPED)으로 실행 이력에 남습니다.", Math.min(y + 0.2, 6.5));

  s = S("7.9 배치 수정 (PATCH /batches/{id})");
  lead(s, "바꿀 필드만 보냅니다. Idempotency-Key와 If-Match가 필수이고, 성공하면 새 BatchView와 새 ETag가 옵니다.", Y0, 0.4);
  y = T(s, ["보내는 값", "결과"], [
    ["{}", "422. 바꿀 필드가 하나는 있어야 합니다"],
    ["name, script_id, runtime, policy에 null", "422. null로 지울 수 없는 필드입니다"],
    ["script_version_number: 숫자", "그 버전으로 고정합니다"],
    ["script_version_number: null, 또는 script_id만", "그 스크립트의 지금 최신 버전으로 다시 고정합니다"],
    ["schedule: null", "일정을 지웁니다. 켜져 있는 배치면 409 SCHEDULE_REQUIRED입니다"],
    ["schedule: 일정", "보낸 일정으로 바꿉니다. anchor 없는 간격 일정은 지금이 새 기준이 됩니다. 일정이 그대로면 schedule을 본문에서 뺍니다. 켜져 있는 배치에 남은 실행 시각이 없는 일정을 보내면 422 NO_FUTURE_OCCURRENCE입니다"],
    ["policy의 한 구간만", "구간별로 합쳐집니다. 다른 mode로 바꾸면 그 구간이 새 mode의 기본값으로 바뀝니다. mode에 맞지 않는 필드는 422 INVALID_POLICY입니다"],
  ], [4.2, 8.13], { y: 1.75, fontSize: 11.5, mono: [0] });
  bullets(s, [
    "name만 바꾸면 revision만 오릅니다. 스크립트, 버전, 런타임, 일정, 정책 가운데 하나라도 바꾸면 config_number도 1 오르고 새 설정이 됩니다. 이미 만들어진 run은 자기 config_number의 설정으로 돕니다.",
    "배치를 다른 프로젝트로 옮기거나 소유자를 바꾸는 필드는 없습니다. 새 배치를 등록합니다.",
  ], { y: y + 0.15, h: 1.1, fontSize: 11.5 });

  s = S("7.9 배치 수정: 응답(BatchView)의 필드");
  T(s, ["필드", "설명"], [
    ["id, name", "배치 ID, 이름"],
    ["script_id, runtime, schedule, policy", "등록하거나 수정한 값"],
    ["user_id, project_id, tenant_id", "소유자, 등록할 때의 프로젝트, tenant"],
    ["script_version_id, script_version_number", "고정된 스크립트 버전"],
    ["enabled, can_enable, can_disable", "켜짐 여부와 지금 켜기, 끄기를 할 수 있는지. 버튼은 이 값으로만 보여 줍니다"],
    ["enable_blocked_reason, disabled_reason, disabled_at", "켤 수 없는 이유, 꺼진 이유와 시각(7.10절)"],
    ["next_run_at, preview_runs", "다음 실행 시각, 앞으로의 실행 시각 미리보기(최대 5개)"],
    ["revision", "If-Match에 쓰는 번호. 1에서 시작해 수정, 켜기, 끄기마다 1씩 오릅니다"],
    ["config_number", "실행 설정의 번호. 1에서 시작해 이름 말고 다른 것을 바꿀 때마다 1씩 오릅니다. run의 config_number로 어떤 설정으로 돌았는지 압니다"],
    ["created_at, updated_at, created_by, updated_by", "만들고 고친 시각과 사용자. created_by_client, updated_by_client는 batch가 본 호출 서비스 이름"],
  ], [4.6, 7.73], { fontSize: 11.5, mono: [0] });
  bullets(s, [
    "목록(GET /batches)은 limit(1~100, 기본 50), cursor, script_id(그 스크립트를 쓰는 배치만), user_id를 받습니다.",
    "삭제(DELETE /batches/{id})는 Idempotency-Key와 If-Match가 필수이고 204입니다. 진행 중인 run이 있으면 409 BATCH_HAS_ACTIVE_RUNS입니다.",
    "상세 GET의 ETag가 다음 쓰기의 If-Match입니다. 쓰기 응답도 새 ETag를 줍니다.",
  ], { y: 5.3, h: 1.4, fontSize: 11.5 });

  s = S("7.10 켜기와 끄기");
  T(s, ["상태 변화", "결과"], [
    ["등록", "꺼진 상태로 만들어집니다"],
    ["enable", "켜집니다. 지금부터 일정을 셉니다"],
    ["disable", "꺼집니다. disabled_reason은 OWNER"],
    ["소유자가 비활성화됨", "켜져 있던 배치만 꺼집니다(USER_DEACTIVATED). 그 배치의 수동 실행은 409 OWNER_DEACTIVATED"],
    ["tenant의 키가 모두 폐기됨", "꺼져 있던 것까지 모든 배치가 TENANT_REVOKED가 됩니다. 수동 실행은 409 TENANT_REVOKED"],
  ], [2.6, 4.2], { fontSize: 10.5, boldFirst: true });
  T(s, ["enable_blocked_reason", "enable의 응답", "뜻"], [
    ["SCHEDULE_REQUIRED", "409", "일정이 없음"],
    ["NO_FUTURE_OCCURRENCE", "422", "남은 실행 시각이 없음"],
    ["UNKNOWN_RUNTIME,\nRUNTIME_NOT_SUPPORTED", "422", "고른 런타임을 쓸 수 없음"],
    ["EXECUTOR_NOT_CONFIGURED,\nRUNTIMES_NOT_CONFIGURED", "503", "서버 설정 문제. 문의"],
  ], [2.6, 1.0, 1.73], { x: MX + 7.0, y: Y0, fontSize: 10, mono: [0] });
  let y2 = T(s, ["disabled_reason", "뜻"], [
    ["OWNER", "소유자가 껐습니다"],
    ["USER_DEACTIVATED", "소유자가 비활성화되어 꺼졌습니다. 다시 활성화되어도 자동으로 켜지지 않고 소유자가 직접 켭니다"],
    ["TENANT_REVOKED", "그 tenant의 API 키가 모두 폐기되어 꺼졌습니다"],
  ], [3.0, 9.33], { y: 3.6, fontSize: 11.5, mono: [0] });
  bullets(s, [
    "enable과 disable은 본문 없이 보내고 Idempotency-Key와 If-Match가 필수입니다. 이미 켜진 배치를 켜거나 꺼진 배치를 끄면 200이고 아무것도 바뀌지 않습니다.",
    "켜면 지금부터 일정을 셉니다. 꺼져 있던 동안의 예약은 채우지 않습니다. 켜면 disabled_reason이 지워집니다.",
    "소유자 비활성화나 tenant 폐기로 꺼질 때 기다리던(WAITING) run은 SKIPPED가 되고, 이미 executor에 제출된 실행은 끝까지 돕니다.",
    "can_enable이 true여도 그사이 시간이 지나거나 배치가 바뀌면 켜기가 거절될 수 있습니다. 응답의 오류를 그대로 보여 줍니다.",
    "수동 실행은 꺼진 배치와 일정 없는 배치에서도 됩니다(disabled_reason이 USER_DEACTIVATED, TENANT_REVOKED인 배치 제외).",
  ], { y: y2 + 0.12, h: 1.95, fontSize: 11 });

  s = S("7.11 실행 (Run)");
  y = T(s, ["경로 (/batches/{id} 아래)", "본문", "성공", "메모"], [
    ["POST /runs", "없음 또는 {}", "202 RunView", "지금 한 번 실행. Idempotency-Key. 다른 본문은 422"],
    ["GET /runs", "limit, cursor", "200 {items, next_cursor}", "실행 이력(최신순)"],
    ["GET /runs/{run_id}", "", "200 RunDetail", "5초 이상 간격으로 읽습니다. steps[]로 Step별 상태를 줍니다"],
    ["POST /runs/{run_id}/cancel", "없음", "202 RunView", "Idempotency-Key. 끝난 run은 409 NOT_CANCELLABLE"],
  ], [3.2, 2.2, 3.0, 3.93], { fontSize: 11.5, mono: [0] });
  code(s, [
    "WAITING → QUEUED → RUNNING → COLLECTING → COMPLETED 또는 FAILED",
    "WAITING, QUEUED, RUNNING → CANCELLED      (취소는 이 세 상태에서만)",
    "SKIPPED                                   (정책이 실행하지 않기로 함. 만들어질 때 끝)",
  ].join("\n"), { y: y + 0.2, h: 0.85, fontSize: 10.5 });
  y = T(s, ["status", "뜻"], [
    ["WAITING", "접수됨. 동시 실행 자리를 기다림"],
    ["QUEUED", "자리를 잡음. executor 제출을 기다림"],
    ["RUNNING", "executor에서 코드 실행 중"],
    ["COLLECTING", "코드 실행이 끝남. Step 결과를 모으는 중"],
  ], [2.2, 3.9], { y: y + 1.25, fontSize: 11, mono: [0] });
  bullets(s, [
    "끝 상태는 COMPLETED, FAILED, CANCELLED, SKIPPED입니다. 이 상태에서 조회를 멈춥니다.",
    "executor 실행이 SUCCEEDED면 COMPLETED, CANCELLED면 CANCELLED, 그 밖에는 FAILED가 됩니다.",
    "WAITING에서 취소하면 바로 CANCELLED입니다. QUEUED와 RUNNING에서는 202에 cancel_requested: true와 같은 상태가 오고, CANCELLED가 될 때까지 다시 읽습니다.",
  ], { x: MX + 6.4, y: y - 1.55, w: 5.93, h: 1.9, fontSize: 11 });

  s = S("7.11 실행: 수동 실행의 응답");
  lead(s, "POST /batches/{id}/runs는 배치의 overlap 정책에 따라 결과가 달라집니다. 202여도 실행되지 않은 경우가 있으므로 응답의 status를 확인합니다.", Y0, 0.5);
  y = T(s, ["상황", "응답", "run"], [
    ["진행 중인 run이 없거나 동시 실행 자리가 있음", "202", "QUEUED. 곧 executor에 제출됩니다"],
    ["overlap이 QUEUE, PARALLEL이고 자리가 없음", "202", "WAITING. 앞 run이 끝나면 차례대로 실행됩니다"],
    ["overlap이 SKIP이고 진행 중인 run이 있음", "202", "SKIPPED, skip_reason OVERLAP. 실행되지 않습니다"],
    ["overlap이 REPLACE", "202", "진행 중이던 run이 취소되고 새 run이 그 뒤에 시작됩니다"],
    ["기다리는 run이 max_queued개", "409 CONFLICT", "SKIPPED, skip_reason SKIPPED_CAPACITY. 오류의 context에 RunView가 들어 있습니다"],
    ["disabled_reason이 USER_DEACTIVATED, TENANT_REVOKED", "409 OWNER_DEACTIVATED, TENANT_REVOKED", "만들어지지 않습니다"],
    ["batch에 executor 설정이 없음", "503 EXECUTOR_NOT_CONFIGURED", "만들어지지 않습니다"],
  ], [4.6, 3.4, 4.33], { y: 1.9, fontSize: 11, mono: [1] });
  bullets(s, [
    "409 CONFLICT의 본문은 {\"error\": {\"code\": \"CONFLICT\", ..., \"context\": RunView}} 모양입니다. 앞 run이 끝난 뒤 새 Idempotency-Key로 다시 실행합니다.",
    "같은 Idempotency-Key로 다시 보내면 처음 응답(같은 run)이 그대로 옵니다. 한 번 더 돌리려면 새 키를 씁니다.",
    "수동 실행의 trigger는 MANUAL이고 scheduled_for는 null입니다. 예약 실행은 SCHEDULED이고 scheduled_for에 예약 시각이 들어갑니다.",
  ], { y: y + 0.15, h: 1.5, fontSize: 11.5 });

  s = S("7.11 실행: 응답 필드와 실패 유형");
  y = T(s, ["RunView 필드", "설명"], [
    ["id, batch_id, user_id", "run ID, 배치, 소유자"],
    ["status, skip_reason", "상태. SKIPPED일 때 이유: OVERLAP, SKIPPED_CAPACITY, OWNER_DEACTIVATED, TENANT_REVOKED"],
    ["trigger, scheduled_for", "MANUAL 또는 SCHEDULED, 예약 실행이면 예약 시각"],
    ["cancel_requested, cancel_source, cancel_reason", "취소 요청 여부, 누가(USER: 소유자, POLICY: overlap REPLACE), 사유"],
    ["execution_id, operation_id, execution_status", "이 run의 executor 실행과 마지막으로 본 상태(observed_version, observed_at)"],
    ["failure_type, last_error, retry_info", "FAILED일 때의 실패 유형, 마지막 오류, executor의 retry 정보"],
    ["notebook_status, result.notebook_artifact_id", "결과 노트북의 준비 상태, 결과 노트북의 결과물 ID(AVAILABLE일 때만)"],
    ["config_number, script_id, script_version_id, runtime", "이 run이 쓴 배치 설정 번호, 스크립트와 버전, 런타임"],
    ["snapshot", "접수할 때의 일정, 정책, 스크립트 해시, tenant, 프로젝트"],
    ["artifacts, attempts", "끝난 뒤 executor가 준 결과물과 시도 요약"],
    ["submitted_at, started_at, finished_at, completed_at", "제출, 시작, 실행 종료, run 종료 시각"],
    ["steps[] (RunDetail만)", "sequence, original_index(노트북의 셀 번호), source_sha256, step_id, status, result_ref"],
  ], [5.0, 7.33], { fontSize: 10.5, mono: [0] });
  y = sub(s, "failure_type (status가 FAILED일 때만)", y + 0.12);
  T(s, ["값", "뜻"], [
    ["executor의 state.reason.code", "실패한 실행의 이유가 그대로 옵니다. 예: TOOL_ERROR(코드 오류), STEP_TIMEOUT. 목록은 6.6절"],
    ["SUBMIT_REJECTED", "executor가 제출을 거절했습니다. 같은 내용으로는 다시 해도 안 됩니다"],
    ["ABANDONED", "executor 호출이 계속 실패해 포기했습니다. 기본 24시간 뒤입니다"],
  ], [3.6, 8.73], { y, fontSize: 10.5, mono: [0] });

  s = S("7.12 결과 받기");
  lead(s, "batch는 실행 결과 파일을 주지 않습니다. run이 COMPLETED가 되면 run의 ID로 executor 경로에서 결과를 받습니다. 같은 키와 같은 X-User-Id로 호출합니다.", Y0, 0.75);
  y = T(s, ["받을 것", "어디서", "호출"], [
    ["결과 노트북 파일", "run의 result.notebook_artifact_id", "GET /api/v1/executor/artifacts/{notebook_artifact_id}/content"],
    ["실행 상태와 실패 이유", "run의 execution_id", "GET /api/v1/executor/executions/{execution_id}"],
    ["Step별 결과 요약", "run의 execution_id", "GET /api/v1/executor/executions/{execution_id}/result"],
    ["셀 출력 원문", "run의 execution_id", "GET /api/v1/executor/executions/{execution_id}/notebook?view=FULL"],
    ["그 밖의 결과물", "run의 execution_id", "GET /api/v1/executor/executions/{execution_id}/artifacts"],
    ["리포트(이 서비스 tenant만)", "배치 리포트의 artifact_id", "GET /api/v1/batch-reports?execution_id=, GET /api/v1/artifacts/{artifact_id}/content"],
  ], [2.9, 3.2, 6.23], { y: 2.1, fontSize: 11.5, mono: [2] });
  bullets(s, [
    "화면 사용자는 결과 노트북과 리포트를 /view/artifacts/{artifact_id}로 열고, 파일은 /api/v1/artifacts/{artifact_id}/content로 받습니다. 배치 실행의 결과물은 배치 소유자가 볼 수 있습니다.",
    "실행 화면의 상세 탭(단계, 이벤트, 노트북, 산출물)은 GET /api/v1/executor/executions/{execution_id}/... 를 씁니다(6.13절).",
    "노트북은 채팅 결과를 그대로 배치로 돌릴 때도 씁니다(7.13절).",
  ], { y: y + 0.2, h: 1.6, fontSize: 12 });

  s = S("7.13 대화의 노트북을 배치 스크립트로");
  lead(s, "POST /api/v1/batch/scripts/from-notebook 은 채팅에서 만든 분석 노트북을 배치 스크립트로 등록합니다. 이 서비스가 노트북을 읽어 batch에 올리고, batch의 응답(ScriptView)을 그대로 돌려줍니다.", Y0, 0.75);
  code(s, [
    "POST /api/v1/batch/scripts/from-notebook",
    "Idempotency-Key: 5f0c...",
    "Content-Type: application/json",
    "",
    "{\"artifact_id\": \"<노트북 결과물 ID>\", \"name\": \"주간 분석\"}",
    "",
    "→ 201 ScriptView",
  ].join("\n"), { x: MX, y: 2.1, w: 5.6, h: 1.6, fontSize: 10 });
  T(s, ["항목", "규칙"], [
    ["artifact_id", "채팅 결과의 노트북(artifact 이벤트나 메시지의 attachments에서 kind가 notebook인 것). 노트북이 아니면 422"],
    ["name", "선택. 스크립트 이름"],
    ["누가", "그 결과물을 볼 수 있는 이 서비스의 사용자. 키 호출자는 X-User-Id가 이 서비스의 활성 사용자여야 합니다"],
    ["어디에", "호출자의 tenant에 등록됩니다. 화면 사용자는 이 서비스의 tenant, 키 호출자는 키의 tenant"],
  ], [1.5, 4.93], { x: MX + 5.9, y: 2.1, fontSize: 11, mono: [0] });
  bullets(s, [
    "Idempotency-Key 헤더가 필수입니다(없거나 형식이 틀리면 422 INVALID_BODY). 키는 등록 한 번을 가리킵니다. 같은 노트북을 다시 등록할 때(스크립트를 지운 뒤, 또는 다른 이름으로)는 새 키를 쓰고, 새 스크립트가 만들어집니다.",
    "응답의 ETag와 Location, 오류(batch가 답하지 않으면 504, 연결되지 않으면 502)는 중계 경로와 같습니다.",
    "등록한 스크립트는 POST /batch/batches의 script_id로 바로 씁니다.",
  ], { y: 4.75, h: 1.8, fontSize: 12 });

  s = S("7.14 배치 리포트");
  lead(s, "배치 실행이 성공하면 이 서비스가 Agent로 결과를 분석해 리포트를 쓰고, executor 결과물로 저장해 실행 노트북 끝에 붙입니다. 같은 배치의 이전 실행 요약을 읽고 달라진 점도 함께 씁니다. 실패한 실행은 리포트가 없습니다.", Y0, 0.8);
  y = T(s, ["Method", "Path (/api/v1 아래)", "설명"], [
    ["GET", "/batch-reports?batch_id=&execution_id=&status=&cursor=&limit=", "내 배치 실행의 리포트 목록(최신순). status는 쉼표로 여러 개"],
    ["GET", "/batch-reports/{id}", "상세. id, execution_id, batch_id, batch_run_id, state, title, markdown(리포트 본문), summary(다음 실행이 비교할 요약), artifact_id(리포트 결과물), error, failed_stage, owner{id, employee_id, name}, execution(trigger, context, metadata)"],
    ["GET", "/batch-reports/{id}/events?types=", "저장된 진행 이벤트. 채팅의 GET /runs/{id}/events와 같은 모양이고 run_id가 리포트 ID입니다. token과 activity는 저장되지 않습니다"],
    ["GET", "/batch-reports/{id}/stream", "SSE. 저장된 이벤트를 먼저 보내고 실시간 이벤트를 이어 보냅니다. Last-Event-ID 헤더(또는 ?after=)로 이어 받습니다. 15초마다 keep-alive 주석이 옵니다"],
    ["POST", "/batch-reports/{id}/retry", "FAILED인 작업만 다시 대기열로(202). 다른 상태는 409"],
  ], [0.9, 4.6, 6.83], { y: 2.15, fontSize: 11.5, mono: [0, 1] });
  note(s, "이 서비스 tenant의 배치만 대상이고 소유자 것만 보입니다. 키 호출자는 X-User-Id가 이 서비스의 활성 사용자여야 합니다.", y + 0.2);

  s = S("7.14 배치 리포트: 상태와 이벤트");
  y = T(s, ["state", "뜻"], [
    ["QUEUED", "대기 중"],
    ["COLLECTING", "실행 노트북이 준비되기를 기다림. 기본 30분까지(BATCH_REPORT_COLLECT_TIMEOUT_SECONDS)"],
    ["GENERATING", "Agent가 리포트를 쓰는 중"],
    ["MATERIALIZING", "리포트를 결과물로 저장하고 실행 노트북 끝에 붙이는 중"],
    ["SUCCEEDED", "끝남. markdown, summary, artifact_id가 채워집니다"],
    ["FAILED", "실패. error에 사유, failed_stage에 멈춘 단계. POST /batch-reports/{id}/retry로 다시 시도"],
  ], [2.4, 9.93], { fontSize: 11.5, mono: [0] });
  y = sub(s, "진행 이벤트 (events, stream)", y + 0.2);
  y = T(s, ["type", "내용"], [
    ["run_status", "queued, running, (waiting_executor), succeeded 또는 failed"],
    ["token, activity", "리포트 글 조각, 진행 문구. 실시간으로만 오고 저장되지 않습니다"],
    ["tool_call", "Agent가 결과를 읽기 위해 부른 도구"],
    ["artifact", "리포트와 노트북"],
    ["message_final", "리포트 Markdown 전체"],
    ["run_error", "실패 사유"],
  ], [2.4, 9.93], { y, fontSize: 11.5, mono: [0] });
  bullets(s, [
    "data의 모양은 채팅 이벤트(3.4절)와 같아서 채팅 화면의 컴포넌트를 그대로 쓸 수 있습니다.",
    "다른 tenant의 배치는 리포트가 만들어지지 않습니다. executor 경로로 결과를 조회합니다(7.12절).",
  ], { y: y + 0.15, h: 0.9, fontSize: 12 });

  s = S("7.15 오류 코드 (1/2)");
  lead(s, "이 서비스가 중계 전에 내는 오류는 5.6절에 있습니다. 아래는 batch가 내는 코드입니다.", Y0, 0.4);
  T(s, ["상태", "code", "뜻", "재시도"], [
    ["400, 403", "INVALID_IDENTITY, FORBIDDEN", "X-User-Id나 user_id 형식 오류, user_id가 X-User-Id와 다름", "아니오"],
    ["404", "NOT_FOUND", "없음, 다른 tenant나 (일반키) 다른 사용자의 것, 삭제됨", "아니오"],
    ["409", "IDEMPOTENCY_CONFLICT", "같은 키에 다른 본문", "새 키로"],
    ["409", "REVISION_CONFLICT", "If-Match가 현재 revision과 다름(details[0].context에 expected, current)", "GET 뒤 새 ETag와 새 키로"],
    ["409", "SCRIPT_IN_USE, SCRIPT_HAS_ACTIVE_RUNS, BATCH_HAS_ACTIVE_RUNS, SCHEDULE_REQUIRED, NOT_CANCELLABLE, OWNER_DEACTIVATED, TENANT_REVOKED", "지금 상태에서 할 수 없음", "상태를 바꾼 뒤"],
    ["409", "CONFLICT (context에 RunView)", "수동 실행이 대기 한도(max_queued)에 걸림", "앞 run이 끝난 뒤"],
  ], [1.0, 5.4, 3.9, 2.03], { y: 1.75, fontSize: 11.5, mono: [1] });

  s = S("7.15 오류 코드 (2/2)");
  T(s, ["상태", "code", "뜻", "재시도"], [
    ["413", "REQUEST_TOO_LARGE, UPLOAD_TOO_LARGE", "본문 또는 파일 크기 초과", "아니오"],
    ["422", "VALIDATION_ERROR", "필드 누락, 형식과 범위 오류, 모르는 필드", "아니오"],
    ["422", "INVALID_REVISION, INVALID_CURSOR, INVALID_POLICY, INVALID_NOTEBOOK, TOO_MANY_CELLS, CELL_TOO_LARGE, EMPTY_NOTEBOOK, UNSUPPORTED_LANGUAGE, UNKNOWN_RUNTIME, RUNTIME_NOT_SUPPORTED, NO_FUTURE_OCCURRENCE", "값 오류", "아니오"],
    ["500", "INTERNAL_ERROR", "batch 내부 오류(details[0].context.error_id)", "아니오. 문의"],
    ["503", "DATABASE_UNAVAILABLE, STORAGE_UNAVAILABLE, INCONSISTENT_STATE", "일시 장애", "예. 같은 Idempotency-Key로"],
    ["503", "EXECUTOR_NOT_CONFIGURED, RUNTIMES_NOT_CONFIGURED", "서버 설정 누락", "설정이 고쳐진 뒤"],
  ], [1.0, 5.4, 3.9, 2.03], { fontSize: 11.5, mono: [1] });

  s = S("7.16 알려진 제약");
  T(s, ["제약", "이렇게 씁니다"], [
    ["실행 결과 파일을 batch 경로로 받을 수 없습니다", "run의 result.notebook_artifact_id를 executor 경로에서 받습니다(7.12절)"],
    ["Location이 batch 기준 경로입니다", "앞의 /api/v1/ 을 /api/v1/batch/ 로 바꿔 씁니다"],
    ["수동 실행 409의 모양이 다릅니다", "error.code가 CONFLICT이고 error.context에 RunView가 들어 있습니다. context.skip_reason으로 구분합니다"],
    ["버전 원본에 Content-Disposition이 없습니다", "저장할 파일 이름은 버전의 filename으로 정합니다"],
    ["배치의 프로젝트를 바꿀 수 없습니다", "다른 프로젝트로 옮기려면 새 배치를 등록합니다"],
    ["배치 리포트와 from-notebook은 이 서비스 사용자만 씁니다", "다른 tenant의 키는 X-User-Id가 이 서비스 사용자가 아니면 403입니다. 결과는 executor 경로로 조회합니다"],
    ["실시간 진행 스트림은 배치 리포트에만 있습니다", "run의 진행은 GET /batches/{id}/runs/{run_id}를 5초 이상 간격으로 읽습니다"],
  ], [5.0, 7.33], { fontSize: 12, boldFirst: true });
}


// ================= 8. 관리자 기능
section2("8. 관리자 기능", ["8.1 관리자 권한", "8.2 사용자 관리", "8.3 API 키 관리", "8.4 실행 관리", "8.5 executor 운영 경로"]);
{
  let s = S("8.1 관리자 권한");
  lead(s, "관리자는 role이 admin인 사용자입니다. 관리자 API(/api/v1/admin/...)와 executor 운영 경로는 관리자의 SSO 로그인으로만 쓸 수 있습니다. API 키로는 부를 수 없고(403), X-User-Id에 관리자의 사번을 넣어도 마찬가지입니다.", Y0, 0.75);
  let y = T(s, ["GET /users/me의 permissions", "true인 경우", "화면"], [
    ["system", "관리자가 SSO로 로그인", "\"시스템\" 메뉴(런타임, 점검, 이벤트 스트림, 사용자, API 키, API 호출 시험)"],
    ["all_executions", "관리자", "실행 이력에서 모든 사용자의 실행과 사용자, tenant 필터"],
    ["execution_internals", "관리자", "실행 상세의 진단, 시도 탭"],
  ], [3.4, 2.6, 6.33], { y: 2.1, fontSize: 11, mono: [0] });
  y = sub(s, "관리자가 더 할 수 있는 일", y + 0.15);
  y = T(s, ["하는 일", "경로 (/api/v1 아래)", "절"], [
    ["사용자 목록, 역할 변경, 비활성화", "/admin/users, /admin/users/{user_id}", "8.2"],
    ["API 키 발급, 재발급, 폐기", "/admin/api-clients", "8.3"],
    ["모든 사용자와 다른 tenant의 실행 조회, 취소, 내부 정보", "/executor/executions...", "8.4"],
    ["런타임, 점검, 이벤트 스트림", "/executor/runtime-targets, /executor/maintenance, /executor/event-streams", "8.5"],
    ["모든 결과물 읽기(이 서비스 tenant. tenant_id 쿼리로 다른 tenant)", "/artifacts/{id}, /view/artifacts/{id}", "3.6"],
    ["워크플로우 삭제, 공개(WORKFLOW_PROMOTION이 admin일 때는 관리자만)", "/workflows/{id}, /workflows/{id}/promote", "4.1"],
  ], [5.4, 5.8, 1.13], { y, fontSize: 10.5, mono: [1] });
  note(s, "프로젝트와 대화는 관리자도 자기가 구성원인 것만 봅니다. 관리자 여부는 화면에서 role을 직접 비교하지 말고 permissions로 판단합니다.", Math.min(y + 0.3, 6.5));

  s = S("8.2 사용자 관리");
  y = T(s, ["Method", "Path (/api/v1 아래)", "설명"], [
    ["GET", "/admin/users?q=", "사용자 목록(최근 등록순, 최대 500명). q는 이름 또는 사번의 일부. 각 항목은 id, employee_id, name, english_name, department, email, role, is_active, batches_disable_pending"],
    ["PATCH", "/admin/users/{user_id}", "{role?: \"user\" | \"admin\", is_active?: true | false}. 바꿀 값만 보냅니다. 자기 자신은 비활성화할 수 없습니다(409). 없는 사용자는 404"],
    ["GET", "/admin/users/{user_id}/batches?limit=", "그 사용자의 배치 목록(읽기 전용, 최대 100개). 비활성화한 사용자의 배치가 꺼졌는지(disabled_reason) 확인할 때 씁니다"],
  ], [1.0, 3.9, 7.43], { fontSize: 11.5, mono: [0, 1] });
  y = sub(s, "사용자를 비활성화하면", y + 0.2);
  T(s, ["대상", "일어나는 일"], [
    ["로그인과 호출", "그 사용자는 로그인할 수 없고, 그 사번을 X-User-Id로 보낸 키 호출도 403입니다. 다른 tenant의 키로 보내도 막힙니다. 30초 안에 반영됩니다"],
    ["진행 중인 작업", "진행 중이거나 기다리던 run이 취소되고, 그 사용자의 대화가 잡고 있던 executor 실행도 취소됩니다"],
    ["배치", "그 사용자의 배치가 모두 꺼집니다(disabled_reason이 USER_DEACTIVATED). batch에 전달하지 못하면 batches_disable_pending이 true로 남고 5분마다 다시 시도합니다"],
    ["다시 활성화", "로그인과 호출은 다시 됩니다. 배치는 자동으로 켜지지 않고 소유자가 직접 켭니다"],
  ], [2.2, 10.13], { y, fontSize: 11.5, boldFirst: true });
  note(s, "사용자는 처음 SSO로 로그인할 때 자동으로 등록되고 기본 프로젝트가 하나 만들어집니다. 사용자 ID는 소문자 사번입니다.", 6.5);

  s = S("8.3 API 키 관리");
  y = T(s, ["Method", "Path (/api/v1 아래)", "설명"], [
    ["GET", "/admin/api-clients", "키 목록(최근 발급순). 원문은 없고 앞부분(key_prefix)만 보입니다"],
    ["POST", "/admin/api-clients", "{name, tenant, kind?, own_tenant?, description?}. 201 {client, api_key}. api_key 원문은 이 응답에서만 볼 수 있습니다"],
    ["POST", "/admin/api-clients/{id}/reissue", "같은 이름, tenant, 종류로 새 키를 줍니다. 이전 키는 바로 끊깁니다. 폐기된 키는 409이므로 새로 발급합니다"],
    ["POST", "/admin/api-clients/{id}/revoke", "키 하나를 폐기합니다. 이미 폐기됐으면 409"],
    ["POST", "/admin/api-clients/tenants/{tenant}/revoke", "그 tenant의 키를 한 번에 폐기합니다. {tenant, revoked(폐기한 수), batches_disabled, batches_disable_pending}"],
  ], [1.0, 4.4, 6.93], { fontSize: 11.5, mono: [0, 1] });
  bullets(s, [
    "발급한 키는 바로 쓸 수 있습니다. 폐기와 재발급은 기본 60초(API_CLIENT_CACHE_SECONDS) 안에 모든 서버에 반영됩니다.",
    "호출자에게 주는 것은 키 원문 하나입니다. executor와 batch의 주소와 키는 주지 않습니다.",
    "다른 tenant의 마지막 active 키가 폐기되면 batch에 그 tenant의 배치를 끄도록 알립니다. 전달하지 못하면 batches_disable_pending이 남고 5분마다 다시 시도합니다. 이 서비스의 tenant는 대상이 아닙니다.",
  ], { y: y + 0.25, h: 1.6, fontSize: 12 });

  s = S("8.3 API 키 관리: 발급 필드와 규칙");
  y = T(s, ["필드", "규칙"], [
    ["name", "1~64자. 같은 이름이 있으면 409"],
    ["tenant", "소문자로 시작하고 소문자, 숫자, 하이픈으로 3~64자. 예약된 이름은 422. 이 서비스의 tenant로 발급하려면 own_tenant: true를 함께 보냅니다"],
    ["kind", "standard(일반키, 기본값) 또는 master(마스터키). 조회 범위만 다릅니다(5.3절)"],
    ["description", "2000자 이하"],
    ["응답의 client", "id, name, tenant, kind, key_prefix, status(active 또는 revoked), description, created_by, created_at, revoked_at, last_used_at, batches_disable_pending"],
    ["응답의 api_key", "키 원문. 발급과 재발급 응답에서만 볼 수 있습니다"],
  ], [2.2, 10.13], { fontSize: 12, mono: [0] });
  y = sub(s, "종류와 tenant를 고르는 기준", y + 0.25);
  y = T(s, ["경우", "발급"], [
    ["사용자 한 명의 이름으로 자기 것만 다루는 서비스", "일반키. 조회가 X-User-Id 사용자 것으로 좁혀집니다"],
    ["여러 사용자의 실행과 배치를 모아 보는 서비스(대시보드, 운영 도구)", "마스터키. tenant 전체를 조회하고 user_id로 거릅니다"],
    ["이 서비스의 사용자, 프로젝트와 함께 쓰는 호출자", "이 서비스의 tenant(own_tenant: true). X-User-Id는 이 서비스의 활성 사용자여야 합니다"],
    ["자기 사용자 체계를 가진 다른 서비스", "그 서비스의 tenant. 자원이 이 서비스와 섞이지 않습니다. X-User-Id에 SSO 사번을 보낸다는 약속을 받습니다"],
  ], [5.6, 6.73], { y, fontSize: 11.5 });

  s = S("8.4 실행 관리");
  y = T(s, ["Method", "Path (/api/v1/executor 아래)", "설명"], [
    ["GET", "/executions?user_id=&tenant_id=&project_id=&session_id=&trigger_type=&status=", "모든 사용자의 실행 목록. user_id로 한 사용자, tenant_id로 키를 발급한 다른 tenant의 실행을 봅니다. tenant_id가 없으면 이 서비스의 tenant입니다"],
    ["GET", "/executions/{id}/...?tenant_id=", "모든 실행의 상세(상태, 결과, 단계, 이벤트, 노트북, 결과물, 커널 사용량)"],
    ["GET", "/executions/{id}/attempts, /attempts/{attempt_id}, /attempts/{attempt_id}/steps", "재시도 이력. 시도마다의 상태와 Step"],
    ["GET", "/executions/{id}/diagnostics", "내부 진단 정보. 실패 원인을 찾을 때 봅니다"],
    ["POST", "/executions/{id}/cancel?tenant_id=", "어떤 실행이든 취소합니다. 본문은 필요 없습니다. 202와 executor의 응답에 cancelled_run_id가 더해져 옵니다"],
  ], [1.0, 5.2, 6.13], { fontSize: 11.5, mono: [0, 1] });
  y = sub(s, "관리자의 취소", y + 0.2);
  bullets(s, [
    "런타임을 너무 오래 잡고 있는 작업을 끝내는 방법입니다. 누구의 실행이든, 어느 tenant의 실행이든 됩니다.",
    "취소는 그 실행 소유자의 이름으로 executor에 전달되고, 취소 사유에 요청한 관리자가 기록됩니다. 멱등키와 사유는 서버가 만듭니다.",
    "그 실행을 기다리던 채팅 run이 있으면 먼저 취소합니다. 취소된 실행을 실패로 읽고 코드를 다시 돌리는 일을 막기 위해서입니다. 응답의 cancelled_run_id가 그 run입니다(없으면 null).",
    "이미 끝난 실행은 409, 없는 실행은 404가 executor의 오류 그대로 옵니다.",
    "tenant_id는 관리자에게만 뜻이 있습니다. 다른 호출자가 보내면 무시합니다.",
  ], { y, h: 2.4, fontSize: 12 });

  s = S("8.5 executor 운영 경로");
  lead(s, "런타임과 점검은 executor의 운영 API입니다. 관리자의 SSO 로그인으로만 호출하고, 이 서비스가 executor 운영 키(설정 키 EXECUTOR_ADMIN_API_KEY)로 중계합니다. 운영 키가 설정되지 않았으면 503 EXECUTOR_ADMIN_KEY_MISSING입니다.", Y0, 0.65);
  y = T(s, ["화면 탭", "Method", "경로 (/api/v1/executor 아래)", "하는 일"], [
    ["런타임", "GET", "/runtime-pools, /runtime-targets, /runtime-targets/{id}", "풀과 런타임(실행 대상) 목록, 상세"],
    ["런타임", "GET", "/runtime-targets/{id}/kernels", "그 런타임에서 도는 커널과 커널을 잡은 실행(모든 tenant)"],
    ["런타임", "POST", "/runtime-targets", "런타임 등록 또는 수정. 등록하면서 점검합니다. 풀은 INTERACTIVE 또는 BATCH"],
    ["런타임", "POST", "/runtime-targets/{id}/probe", "지금 점검"],
    ["런타임", "POST", "/runtime-targets/{id}/drain, /activate", "새 작업 배정을 멈추고 진행 중인 작업은 마저 끝냄, 다시 배정 대상으로 돌림"],
    ["런타임", "POST, DELETE", "/runtime-targets/{id}/disable, /runtime-targets/{id}", "사용 중지(실행 이력은 남음), 사용 중지된 대상을 목록에서 제거"],
    ["런타임", "DELETE", "/runtime-targets/{id}/kernels/{kernel_id}", "어떤 실행도 잡고 있지 않은 커널 정리"],
    ["점검", "GET", "/maintenance, /maintenance/runs/{id}, /maintenance/runs/{id}/targets", "점검 상태와 진행 중인 점검 작업"],
    ["점검", "POST", "/maintenance/drain, /maintenance/activate", "executor 전체에서 새 실행 접수를 멈춤, 다시 시작"],
    ["점검", "POST", "/maintenance/runs", "{action: \"STOP_ACTIVE_EXECUTIONS\"}. 지금 진행 중인 실행을 모두 멈춤"],
    ["이벤트 스트림", "GET", "/event-streams, /event-streams/{tenant}, .../entries, .../groups/{group}/pending", "tenant별 이벤트 스트림의 상태, 항목, 처리되지 않은 항목"],
  ], [1.4, 1.3, 5.0, 4.63], { y: 1.95, fontSize: 10, mono: [1, 2] });
  note(s, "쓰기 요청의 본문에는 idempotency_key를 넣습니다. 새 실행 접수가 멈춘 동안 제출된 실행은 QUEUED에 머물고 state.reason.code가 ADMISSION_DRAINING입니다(6.6절).", Math.min(y + 0.05, 6.5));
}


// ================= 9. 문제 해결
section2("9. 문제 해결", ["9.1 오류 코드", "9.2 자주 겪는 상황", "9.3 문의할 때"]);
{
  let s = S("9.1 오류 코드 (1/2)");
  T(s, ["code", "상태", "뜻", "화면 문구 예"], [
    ["LOGIN_REQUIRED", "401", "로그인이 필요하거나 풀림", "(로그인으로 이동)"],
    ["INVALID_API_KEY", "401", "모르는 키 또는 폐기된 키", "API 키를 확인하세요."],
    ["INVALID_IDENTITY", "400", "X-User-Id가 없거나 형식 오류", "사용자 정보가 없습니다."],
    ["FORBIDDEN", "403", "권한 없음(작성자, 관리자 전용 등)", "권한이 없습니다."],
    ["NOT_FOUND", "404", "없거나 볼 수 없는 대상", "찾을 수 없습니다."],
    ["CONFLICT", "409", "다른 곳에서 먼저 바뀜(버전 충돌), 진행 중인 대화가 있어 삭제할 수 없음 등", "다른 곳에서 바뀌었습니다. 새로 불러오세요."],
    ["SESSION_BUSY", "409", "다른 턴이 진행 중", "이전 요청을 처리하고 있습니다. 끝난 뒤 보내거나 중지하세요."],
    ["NOT_WAITING", "409", "답할 질문이 없음", "이미 답했거나 끝난 질문입니다."],
    ["STALE_INTERRUPT", "409", "화면의 질문이 지금 질문과 다름", "질문이 바뀌었습니다. 새로 불러오세요."],
    ["IDEMPOTENCY_CONFLICT", "409", "같은 Idempotency-Key에 다른 본문", "(재시도 키를 새로 만듦)"],
    ["BAD_REQUEST", "400", "그 밖의 잘못된 요청", "요청을 확인하세요."],
  ], [2.9, 0.8, 4.6, 4.03], { fontSize: 11.5, mono: [0] });

  s = S("9.1 오류 코드 (2/2)");
  let y = T(s, ["code", "상태", "뜻", "화면 문구 예"], [
    ["INVALID_BODY", "422", "요청 형식 오류. details에 칸별 이유", "입력값을 확인하세요."],
    ["INVALID_ANSWER", "422", "확인 답이 질문과 맞지 않음(details)", "입력칸을 확인하세요."],
    ["INVALID_WORKFLOW", "422", "워크플로우 문서 검증 실패(details)", "워크플로우 내용을 확인하세요."],
    ["UNKNOWN_MODEL", "422", "없는 모델(context.models)", "모델을 다시 고르세요."],
    ["MODEL_NOT_MULTIMODAL", "422", "이미지를 못 받는 모델", "이미지를 받을 수 있는 모델을 고르세요."],
    ["INVALID_IMAGE", "422", "이미지가 아니거나 장수 초과", "이미지 형식과 장수를 확인하세요."],
    ["IMAGE_TOO_LARGE", "413", "이미지 크기 초과", "이미지가 너무 큽니다."],
    ["TOO_LARGE", "413", "요청 전체가 한도 초과", "요청이 너무 큽니다."],
    ["BAD_GATEWAY", "502", "executor 또는 batch가 응답하지 않음", "잠시 후 다시 시도하세요."],
    ["EXECUTOR_UNAVAILABLE", "502", "executor가 응답하지 않음", "잠시 후 다시 시도하세요."],
    ["EXECUTOR_TIMEOUT", "504", "executor 응답 시간 초과", "잠시 후 다시 시도하세요."],
  ], [2.9, 0.8, 4.6, 4.03], { fontSize: 11.5, mono: [0] });
  note(s, "이 서비스가 내는 코드입니다. executor와 batch가 직접 낸 코드(예: EXECUTION_VERSION_CONFLICT, SCHEDULE_REQUIRED)도 같은 모양으로 전달되고, 목록은 6.14절과 7.15절에 있습니다.", y + 0.2);

  s = S("9.2 자주 겪는 상황: 대화와 분석");
  T(s, ["상황", "원인과 해결"], [
    ["갑자기 401 LOGIN_REQUIRED", "무활동 시간 또는 최대 로그인 시간이 지나 로그인이 풀렸습니다. 다시 로그인합니다. 진행 중이던 run은 계속되고 있습니다"],
    ["쓰기 요청이 403", "X-CSRF-Token 헤더가 없거나 오래된 값입니다. GET /auth/session으로 새 토큰을 받습니다"],
    ["POST runs가 409 SESSION_BUSY", "그 대화에서 run이 진행 중입니다. 끝나기를 기다리거나 POST /runs/{id}/cancel 뒤 보냅니다. 다른 작업은 새 대화에서 합니다"],
    ["run이 queued에서 오래 머묾", "동시에 처리 중인 요청이 많아 차례를 기다리는 중입니다. 계속되면 운영 담당자에게 문의합니다"],
    ["SSE에 아무것도 오지 않음", "연결하기 전에 run이 이미 끝났을 수 있습니다. GET /runs/{id}로 상태를 확인하고 GET /runs/{id}/events로 결과를 받습니다"],
    ["답변 글이 두 번 보임", "token으로 받은 글과 message_final을 둘 다 그렸습니다. message_final이 오면 token으로 그린 글을 그것으로 바꿉니다"],
    ["확인 답이 409", "이미 답했거나(NOT_WAITING) 질문이 바뀌었습니다(STALE_INTERRUPT). run을 다시 조회해 현재 질문으로 카드를 다시 그립니다"],
    ["분석이 failed로 끝남", "run.error와 run_error 이벤트의 사유를 확인하고 같은 메시지를 다시 보냅니다. 반복되면 요청 ID와 함께 문의합니다"],
    ["워크플로우가 추천되지 않음", "공개되지 않았거나 예시 질문이 실제 질문과 많이 다릅니다. 예시 질문을 보강하고 POST /workflows/search로 시험합니다"],
  ], [3.3, 9.03], { fontSize: 11.5, boldFirst: true });

  s = S("9.2 자주 겪는 상황: executor와 batch 호출");
  T(s, ["상황", "원인과 해결"], [
    ["조회가 403 FORBIDDEN", "일반키로 쿼리 user_id에 다른 사용자를 넣었습니다. user_id를 빼거나 마스터키를 씁니다. X-User-Id가 모르거나 비활성인 사용자여도 403입니다"],
    ["방금 만든 실행이나 배치가 404", "다른 X-User-Id(일반키)나 다른 tenant의 키로 조회했습니다. 만든 때와 같은 키, 같은 사용자로 조회합니다"],
    ["쓰기가 422", "본문에 tenant_id, context, actor 같은 모르는 필드가 있습니다. 소유자와 tenant는 헤더와 키가 정하므로 본문에서 뺍니다"],
    ["batch 쓰기가 422", "Idempotency-Key나 If-Match 헤더가 없거나, If-Match에 따옴표가 빠졌습니다(INVALID_REVISION). ETag 값을 따옴표까지 그대로 보냅니다"],
    ["409 REVISION_CONFLICT", "다른 곳에서 먼저 바뀌었습니다. 다시 GET해서 새 ETag를 받고 새 Idempotency-Key로 보냅니다"],
    ["409 EXECUTION_VERSION_CONFLICT", "expected_version이 지금 버전과 다릅니다. GET /executions/{id}로 상태를 다시 읽고 판단합니다"],
    ["실행이 QUEUED에서 오래 머묾", "state.reason.code를 봅니다. CAPACITY_FULL이면 런타임이 가득 찼고, ADMISSION_DRAINING이면 점검 중입니다(6.6절)"],
    ["배치를 켤 수 없음", "배치의 can_enable과 enable_blocked_reason을 봅니다(7.10절). 일정이 없거나 남은 실행 시각이 없는 경우가 많습니다"],
    ["수동 실행이 409 CONFLICT", "기다리는 run이 대기 한도(max_queued)만큼 찼습니다. error.context.skip_reason이 SKIPPED_CAPACITY입니다. 앞 run이 끝난 뒤 다시 실행합니다"],
    ["수동 실행이 202인데 돌지 않음", "응답의 status가 SKIPPED이고 skip_reason이 OVERLAP이면 overlap 정책이 SKIP인데 앞 run이 아직 돌고 있는 것입니다(7.11절)"],
    ["배치가 일정에 실행되지 않음", "배치가 켜져 있는지, 시작과 종료 시각 안인지 확인합니다. GET /batches/{id}/skipped-windows에서 사유를 봅니다(7.8절)"],
    ["Location을 따라가면 404", "Location은 executor, batch 기준 경로입니다. 앞의 /api/v1/ 을 /api/v1/executor/ 또는 /api/v1/batch/ 로 바꿉니다"],
    ["502 또는 504", "executor나 batch가 답하지 않았습니다. 잠시 뒤 같은 멱등키와 같은 본문으로 다시 보냅니다. 조회는 그대로 다시 보냅니다"],
  ], [3.3, 9.03], { fontSize: 10.5, boldFirst: true });

  s = S("9.3 문의할 때");
  lead(s, "운영 담당자에게 문의할 때 아래를 함께 전달하면 원인을 빨리 찾을 수 있습니다.", Y0, 0.4);
  y = T(s, ["전달할 것", "어디서 찾나"], [
    ["요청 ID", "오류 응답의 X-Request-ID 헤더. 화면에서는 오류 메시지 옆에 나오고 누르면 복사됩니다"],
    ["오류 코드와 메시지", "응답 본문의 error.code, error.message"],
    ["run ID, 세션 ID", "POST runs 응답의 run.id, 대화의 주소 또는 응답의 session_id"],
    ["실행 ID", "분석 코드 실행 문제면 run_status 또는 execution_completed 이벤트의 execution_id"],
    ["시각과 한 일", "문제가 난 시각, 무엇을 하다가 생겼는지"],
    ["배치와 run", "배치 문제면 배치 ID와 run ID, 리포트 문제면 리포트 ID"],
    ["호출자", "API 키 호출이면 키의 이름(키 원문은 보내지 않습니다)과 X-User-Id"],
  ], [2.6, 9.73], { y: 1.75, boldFirst: true });
  bullets(s, [
    "요청에 X-Request-ID를 직접 넣어 보내면 호출자 쪽 로그와 서버 로그를 같은 값으로 이을 수 있습니다.",
    "API 키가 노출되었으면 바로 운영 담당자에게 재발급을 요청합니다. 재발급하면 이전 키는 바로 끊깁니다.",
  ], { y: y + 0.3, h: 1.1, fontSize: 13 });
}

// ================= 부록 A. 화면별 기능
section2("부록 A. 화면별 기능", ["A.1 화면 구성", "A.2 프로젝트", "A.3 채팅", "A.4 확인 카드", "A.5 결과 보기와 실행 이력", "A.6 워크플로우", "A.7 배치", "A.8 프로젝트 설정과 공유 메모리", "A.9 시스템 화면 (관리자)", "A.10 화면에서 자주 겪는 상황"]);
{
  let s = S("A.1 화면 구성");
  // wireframe of the screen
  const X = MX, Yw = Y0, Ww = 6.4, Hw = 5.2, SB = 1.9;
  const box = (x, y, w, h, fill, name) => s.addShape(pres.ShapeType.rect, { x, y, w, h, fill: { color: fill }, line: { color: THEME.colors.accent6, width: 0.75 }, objectName: name });
  const txt = (t, x, y, w, h, o = {}) => s.addText(t, Object.assign({ x, y, w, h, fontSize: 10, color: C.text1, margin: 0, valign: "middle", isTextBox: true, objectName: "wire text" }, o));
  const dot = (nn, x, y) => {
    s.addShape(pres.ShapeType.ellipse, { x, y, w: 0.3, h: 0.3, fill: { color: C.accent2 }, line: { color: C.accent2 }, objectName: "callout bg" });
    s.addText(String(nn), { x, y, w: 0.3, h: 0.3, fontSize: 10, bold: true, color: C.background1, align: "center", valign: "middle", margin: 0, isTextBox: true, objectName: "callout" });
  };
  box(X, Yw, Ww, Hw, C.background1, "wire frame");
  box(X, Yw, SB, Hw, C.background2, "wire sidebar");
  box(X + 0.15, Yw + 0.15, SB - 0.3, 0.32, C.background1, "wire search");
  txt("대화 검색", X + 0.25, Yw + 0.15, SB - 0.5, 0.32, { color: C.accent3 });
  ["새 대화", "프로젝트", "워크플로우", "실행 이력", "배치", "시스템"].forEach((m, i) => txt(m, X + 0.2, Yw + 0.6 + i * 0.3, SB - 0.6, 0.28));
  txt("프로젝트 이름", X + 0.2, Yw + 2.55, SB - 0.4, 0.28, { bold: true, color: C.text2 });
  ["지난주 수율 추이", "설비별 불량 비교", "LOT 이상 원인"].forEach((m, i) => txt(m, X + 0.2, Yw + 2.85 + i * 0.28, SB - 0.4, 0.26, { color: C.accent3 }));
  box(X + 0.15, Yw + Hw - 0.5, SB - 0.3, 0.35, C.background1, "wire user");
  txt("내 이름", X + 0.25, Yw + Hw - 0.5, SB - 0.5, 0.35);
  const MXw = X + SB, MW = Ww - SB;
  txt("대화 제목", MXw + 0.25, Yw + 0.12, MW - 0.5, 0.35, { bold: true, fontSize: 11, color: C.text2 });
  s.addShape(pres.ShapeType.roundRect, { x: MXw + MW - 2.6, y: Yw + 0.65, w: 2.35, h: 0.4, rectRadius: 0.06, fill: { color: C.accent5 }, line: { color: C.accent5 }, objectName: "wire user msg" });
  txt("지난주 수율 추이 분석해줘", MXw + MW - 2.5, Yw + 0.65, 2.2, 0.4);
  txt("실행 계획 작성 · 분석 skill 확인", MXw + 0.25, Yw + 1.2, MW - 0.5, 0.28, { color: C.accent3 });
  s.addShape(pres.ShapeType.roundRect, { x: MXw + 0.25, y: Yw + 1.55, w: MW - 0.5, h: 1.25, rectRadius: 0.06, fill: { color: C.background2 }, line: { color: C.accent2, width: 1 }, objectName: "wire card" });
  txt("확인 필요: 실행 계획 확인", MXw + 0.4, Yw + 1.6, MW - 0.8, 0.3, { bold: true });
  txt("후보, 파라미터 입력", MXw + 0.4, Yw + 1.92, MW - 0.8, 0.28, { color: C.accent3 });
  ["승인하고 실행", "수정 요청"].forEach((b, i) => {
    s.addShape(pres.ShapeType.roundRect, { x: MXw + 0.4 + i * 1.35, y: Yw + 2.32, w: 1.25, h: 0.32, rectRadius: 0.05, fill: { color: i ? C.background1 : C.accent1 }, line: { color: C.accent1 }, objectName: "wire button" });
    txt(b, MXw + 0.4 + i * 1.35, Yw + 2.32, 1.25, 0.32, { align: "center", color: i ? C.accent1 : C.background1 });
  });
  s.addShape(pres.ShapeType.roundRect, { x: MXw + 0.25, y: Yw + 2.95, w: MW - 0.5, h: 0.95, rectRadius: 0.06, fill: { color: C.background1 }, line: { color: THEME.colors.accent6 }, objectName: "wire answer" });
  txt("답변, 표와 그림", MXw + 0.4, Yw + 3.0, MW - 0.8, 0.3);
  txt("보기 · JupyterLab에서 열기", MXw + 0.4, Yw + 3.45, MW - 0.8, 0.3, { color: C.accent1 });
  s.addShape(pres.ShapeType.roundRect, { x: MXw + 0.25, y: Yw + Hw - 1.05, w: MW - 0.5, h: 0.85, rectRadius: 0.08, fill: { color: C.background1 }, line: { color: THEME.colors.accent3, width: 1 }, objectName: "wire input" });
  txt("분석하고 싶은 내용을 적습니다", MXw + 0.4, Yw + Hw - 1.02, MW - 0.8, 0.35, { color: C.accent3 });
  txt("이미지 · 모델 · 코드 레벨", MXw + 0.4, Yw + Hw - 0.62, 2.6, 0.32, { color: C.accent3 });
  s.addShape(pres.ShapeType.roundRect, { x: MXw + MW - 1.15, y: Yw + Hw - 0.62, w: 0.75, h: 0.32, rectRadius: 0.05, fill: { color: C.accent1 }, line: { color: C.accent1 }, objectName: "wire send" });
  txt("전송", MXw + MW - 1.15, Yw + Hw - 0.62, 0.75, 0.32, { align: "center", color: C.background1 });
  dot(1, X + SB - 0.4, Yw + 0.16); dot(2, X + SB - 0.4, Yw + 0.6); dot(3, X + SB - 0.4, Yw + 2.55); dot(4, X + SB - 0.4, Yw + Hw - 0.48);
  dot(5, MXw + MW - 0.4, Yw + 0.15); dot(6, MXw + MW - 0.4, Yw + 1.6); dot(7, MXw + MW - 0.4, Yw + 3.0); dot(8, MXw + MW - 0.4, Yw + Hw - 1.0);
  T(s, ["번호", "항목", "설명"], [
    ["1", "대화 검색", "불러온 대화 목록에서 제목으로 찾음"],
    ["2", "메뉴", "새 대화, 프로젝트, 워크플로우, 실행 이력, 배치. 시스템은 관리자에게만 보임"],
    ["3", "대화 목록", "현재 프로젝트의 대화. 누르면 그 대화가 열림"],
    ["4", "사용자 메뉴", "내 이름, 로그아웃"],
    ["5", "대화 제목", "자동으로 붙고, 눌러서 바꿀 수 있음"],
    ["6", "확인 카드", "Agent가 판단을 요청할 때 나옴(A.4)"],
    ["7", "답변과 결과물", "요약, 표, 그림, 노트북 링크(A.5)"],
    ["8", "입력창", "이미지 첨부, 모델, 코드 레벨, 전송(A.3)"],
  ], [0.7, 1.5, 3.33], { x: MX + Ww + 0.4, fontSize: 11 });
  note(s, "접속 주소는 환경마다 다릅니다. 운영 담당자에게 받은 주소로 접속하고, 로그인되어 있지 않으면 사내 SSO 로그인으로 넘어갑니다.", 6.55);

  s = S("A.2 프로젝트");
  lead(s, "프로젝트는 대화를 묶는 단위입니다. 업무나 주제별로 나누어 쓰면 Agent가 그 업무의 맥락(프로젝트 지침, 공유 메모리)을 유지합니다.", Y0, 0.75);
  let y = T(s, ["기능", "방법"], [
    ["프로젝트 만들기", "왼쪽 메뉴의 \"프로젝트\"에서 \"새 프로젝트\"를 누르고 이름, 설명, 프로젝트 지침, 기본 코드 레벨을 넣습니다. 저장하면 그 프로젝트가 현재 프로젝트가 됩니다"],
    ["프로젝트 바꾸기", "프로젝트 목록에서 고릅니다. 왼쪽의 대화 목록이 그 프로젝트의 대화로 바뀝니다"],
    ["설정 바꾸기", "왼쪽의 프로젝트 이름 옆 \"프로젝트 설정\"에서 기본 정보와 공유 메모리(A.8)를 고칩니다"],
    ["삭제", "프로젝트 설정에서 삭제합니다. 그 프로젝트의 대화가 목록에서 사라지고 열려 있는 코드 실행도 취소되므로 주의합니다. 기본 프로젝트는 삭제할 수 없습니다"],
  ], [2.4, 9.93], { y: 2.1, boldFirst: true });
  y = sub(s, "입력 항목", y + 0.25);
  T(s, ["항목", "설명"], [
    ["이름", "프로젝트 이름"],
    ["설명", "무엇을 하는 프로젝트인지"],
    ["프로젝트 지침", "이 프로젝트의 모든 대화에서 Agent가 따를 지시. 예: 사용할 데이터, 용어, 답변 형식"],
    ["기본 코드 레벨", "새 대화의 코드 레벨 기본값. 비우면 서비스 기본값"],
  ], [2.4, 9.93], { y, fontSize: 11.5 });

  s = S("A.3 채팅: 입력창");
  const LW = 7.4;
  y = T(s, ["기능", "설명"], [
    ["새 대화", "왼쪽 메뉴의 \"새 대화\"를 누르고 입력창에 분석하고 싶은 내용을 적습니다"],
    ["보내기", "Enter로 보냅니다. 줄을 바꾸려면 Shift+Enter"],
    ["이미지 첨부", "png, jpeg, webp 이미지를 함께 보냅니다. \"텍스트+이미지\" 모델에서만 됩니다"],
    ["모델 선택", "답변에 쓸 모델을 고릅니다"],
    ["코드 레벨", "Agent가 직접 코드를 작성할 수 있는 범위. 1(tool만), 2(연결 코드), 3(tool 우선), 4(자유 코드), 기본"],
    ["전송, 중지", "메시지를 보냅니다. Agent가 작업하는 동안에는 \"중지\"로 바뀝니다"],
    ["대화 제목", "첫 메시지를 보고 자동으로 붙습니다. 화면 위의 제목을 눌러 바꿉니다"],
  ], [1.7, LW - 1.7], { fontSize: 11.5, boldFirst: true });
  shot(s, MX + LW + 0.3, Y0, CW - LW - 0.3, 3.2, "[화면 그림 1]\n입력창: 이미지 첨부, 모델 선택, 코드 레벨, 전송 버튼");
  bullets(s, [
    "글만 받는 모델을 고른 상태에서는 이미지를 보낼 수 없습니다. 텍스트+이미지 모델로 바꿉니다.",
    "작업 중에는 같은 대화에 새 메시지를 보낼 수 없습니다. 다른 작업은 새 대화에서 합니다.",
    "필요 없는 대화는 대화 목록에서 삭제합니다. 작업 중인 대화를 삭제하면 작업도 중지됩니다.",
  ], { y: Math.max(y, Y0 + 3.2) + 0.3, h: 1.5, fontSize: 12.5 });

  s = S("A.3 채팅: 진행 상황과 중지");
  lead(s, "메시지를 보내면 답변 자리에 진행 상황이 실시간으로 나옵니다.", Y0, 0.4);
  y = T(s, ["표시", "뜻"], [
    ["실행 대기 중", "요청이 접수되어 차례를 기다림"],
    ["생각하는 중", "Agent가 답을 만들거나 다음 행동을 정함"],
    ["도구 이름 (예: 실행 계획 작성)", "그 도구를 실행하는 중"],
    ["분석 담당이 이어서 진행", "일반 대화에서 데이터 분석으로 넘어감"],
    ["대화 담당으로 복귀", "분석을 마치고 일반 대화로 돌아옴"],
    ["확인을 기다리는 중", "사용자의 답이 필요함(A.4)"],
    ["승인 없이 바로 실행 · 워크플로우 이름", "등록된 워크플로우와 질문이 아주 비슷해 확인 카드 없이 실행함"],
  ], [4.2, 8.13], { y: 1.75 });
  y = sub(s, "중지와 이어 하기", y + 0.25);
  bullets(s, [
    "Agent가 작업하는 동안 \"중지\"를 누르면 작업이 멈춥니다. 실행 중이던 분석 코드도 함께 취소됩니다.",
    "브라우저를 닫아도 작업은 계속됩니다. 다시 그 대화를 열면 진행 상황과 결과가 이어서 보입니다.",
    "작업이 끝난 뒤에는 같은 대화에서 이어서 질문할 수 있습니다. 앞의 분석 내용을 기억한 채로 답합니다.",
  ], { y, h: 1.4, fontSize: 12.5 });

  s = S("A.4 확인 카드");
  lead(s, "Agent는 진행에 사용자의 판단이 필요하면 \"확인 필요\" 카드를 띄우고 기다립니다. 카드에 답해야 다음으로 넘어갑니다. 카드 대신 입력창에 글을 적어 보내도 그 내용으로 답한 것이 됩니다.", Y0, 0.75);
  y = T(s, ["카드", "언제", "할 수 있는 것"], [
    ["질문", "Agent가 진행에 필요한 정보를 물을 때", "보기가 있으면 고르고, 없거나 맞는 보기가 없으면 직접 답변을 입력"],
    ["실행 계획 확인", "분석을 시작하기 전", "후보를 고르고 파라미터를 확인. \"입력 필요\" 값은 채워야 하고 Agent가 정한 값도 고칠 수 있음.\n승인하고 실행, 수정 요청(바꿀 내용을 적음), 추천 말고 새로 만들기"],
    ["코드 실행 승인", "Agent가 직접 작성한 코드를 실행하기 전", "코드와 목적을 확인. 카드에서 코드를 고치면 고친 내용으로 실행.\n실행, 거절(사유를 적으면 Agent가 그에 맞춰 다시 시도)"],
    ["워크플로우 저장", "분석이 끝난 뒤", "이름과 예시 질문(줄마다 하나)을 확인하고 저장, 또는 저장 안 함"],
  ], [2.0, 3.4, 6.93], { y: 2.1, fontSize: 11.5, boldFirst: true });
  shot(s, MX, y + 0.25, 5.2, 6.75 - (y + 0.25), "[화면 그림 2]\n확인 필요 카드(실행 계획 확인)");
  bullets(s, [
    "비슷한 워크플로우가 있으면 \"추천 워크플로우\"가 후보로 함께 나오고, 없으면 \"새 계획\"만 나옵니다.",
    "선택 입력은 비워 두면 기본값을 씁니다.",
    "저장한 워크플로우는 다음에 비슷한 요청을 할 때 계획 후보로 추천됩니다. Agent가 직접 작성한 코드 단계는 저장에서 빠집니다.",
  ], { x: MX + 5.5, w: CW - 5.5, y: y + 0.25, h: 2, fontSize: 12 });

  s = S("A.5 결과 보기와 실행 이력");
  y = T(s, ["항목", "설명"], [
    ["답변", "분석 결과 요약과 해석"],
    ["표, 그림", "답변 안에 바로 보임"],
    ["보기", "노트북이나 리포트를 새 탭에서 열어 봄"],
    ["JupyterLab에서 열기", "분석 노트북을 JupyterLab에서 열어 직접 이어서 작업"],
  ], [2.4, 4.9], { fontSize: 11.5, boldFirst: true });
  shot(s, MX + 7.6, Y0, CW - 7.6, y - Y0, "[화면 그림 3]\n분석 결과 답변. 그림과 \"보기\", \"JupyterLab에서 열기\"");
  y = sub(s, "실행 이력 (왼쪽 메뉴. 프로젝트, 대화, 상태, 실행 종류로 걸러 보고, 실행을 누르면 상세가 열림)", y + 0.25);
  T(s, ["탭", "내용"], [
    ["개요", "상태, 시작과 종료 시각, 실행 환경"],
    ["커널·자원", "실행이 쓰는 커널과 메모리, CPU 사용량"],
    ["단계", "단계별 진행과 결과"],
    ["이벤트", "실행 중 발생한 이벤트"],
    ["결과", "최종 결과"],
    ["노트북", "실행된 노트북. \"노트북 전체 보기\"로 새 탭에서 열림"],
    ["산출물", "실행이 만든 파일 목록"],
    ["진단, 시도", "실패 원인 정보와 재시도 기록. 권한이 있는 사용자에게만 보임"],
  ], [2.4, 9.93], { y, fontSize: 11.5 });

  s = S("A.6 워크플로우");
  const L6 = 7.2;
  y = T(s, ["표시", "뜻"], [
    ["번호가 붙은 이름", "skill. 분석 단계이고 번호는 단계 순서"],
    ["칩", "tool. 실제로 실행되는 함수이고 항상 실행됨"],
    ["색이 다른 칩", "조건부 tool. 앞 결과를 보고 Agent가 실행 여부를 정함"],
    ["화살표", "실행 순서"],
    ["공개", "비슷한 질문에 계획 후보로 추천됨"],
    ["내 후보", "나만 보임"],
  ], [2.2, L6 - 2.2], { fontSize: 11.5 });
  shot(s, MX + L6 + 0.3, Y0, CW - L6 - 0.3, y - Y0, "[화면 그림 4]\n워크플로우 목록");
  y = sub(s, "만들기와 고치기 (위의 필터로 전체, 공개, 후보를 나누어 봅니다)", y + 0.25);
  T(s, ["작업", "방법"], [
    ["대화에서 저장", "분석이 끝난 뒤 나오는 \"워크플로우 저장\" 카드에서 저장. 가장 쉬운 방법"],
    ["직접 만들기", "목록의 \"워크플로우 만들기\"에서 skill과 tool을 골라 순서를 정하거나, 직접 작성한 문서 파일(.json)을 올림"],
    ["수정, 복제", "카드를 열어 \"수정\" 또는 \"복제\". 공개 워크플로우를 내 것으로 복사해 고칠 때는 복제"],
    ["추천 확인", "질문을 넣어 어떤 워크플로우가 추천되는지 시험. 공개된 것만 추천 대상"],
    ["공개", "내 후보를 모든 사용자에게 추천되도록 올림"],
  ], [2.2, 10.13], { y, fontSize: 11.5, boldFirst: true });

  s = S("A.7 배치");
  lead(s, "배치는 노트북을 정해진 일정에 따라 반복 실행하는 기능입니다. \"배치\" 화면에는 배치, 스크립트, 리포트 탭이 있습니다.", Y0, 0.4);
  y = T(s, ["탭", "기능", "방법"], [
    ["스크립트", "스크립트 등록", ".ipynb 파일을 올리거나, 대화에서 만든 분석 노트북의 artifact ID를 넣음. ID는 채팅 결과의 노트북 \"보기\" 링크에 있음. 고쳐서 다시 등록하면 새 버전"],
    ["배치", "새 배치", "이름, 프로젝트, 스크립트와 버전, 런타임(실행 환경), 일정(수동, 간격(분), 매일 시각, Cron), 시작과 종료 시각(선택)을 넣음. 시간대는 Asia/Seoul"],
    ["배치", "켜기, 끄기", "만든 직후에는 꺼져 있음. \"켜기\"를 눌러야 일정대로 실행됨"],
    ["배치", "지금 실행", "일정과 관계없이 바로 한 번 실행"],
    ["배치", "실행 이력", "배치를 눌러 실행별 상태와 노트북을 확인. 실행을 누르면 실행 상세(A.5)가 열림"],
    ["배치", "건너뛴 일정", "실행되지 못하고 지나간 일정과 사유"],
    ["리포트", "리포트 읽기", "성공한 실행마다 Agent가 쓴 리포트. 같은 배치의 이전 실행과 비교함. 실행이 끝난 뒤 몇 분 걸릴 수 있음"],
  ], [1.4, 1.8, 9.13], { y: 1.75, fontSize: 11.5, boldFirst: true });
  shot(s, MX, y + 0.2, 5.0, 6.75 - (y + 0.2), "[화면 그림 5]\n배치 화면. 배치, 스크립트, 리포트 탭");
  bullets(s, [
    "\"꺼짐 · 사용자 비활성화\"로 표시되면 계정이 비활성화되면서 꺼진 것입니다. 계정이 다시 활성화되어도 자동으로 켜지지 않으므로 직접 다시 켭니다.",
    "채팅으로 분석을 만들어 본 뒤 그 노트북을 그대로 배치로 돌릴 수 있습니다.",
  ], { x: MX + 5.3, w: CW - 5.3, y: y + 0.2, h: 1.4, fontSize: 12 });

  s = S("A.8 프로젝트 설정과 공유 메모리");
  lead(s, "공유 메모리는 프로젝트의 모든 대화에서 Agent가 참고하는 내용입니다. 주제별로 나뉘어 있고, 왼쪽의 \"프로젝트 설정\"에서 \"공유 메모리\"를 열어 관리합니다.", Y0, 0.75);
  y = T(s, ["기능", "설명"], [
    ["자동 정리", "대화가 끝나면 Agent가 사용자가 말한 사실과 선호를 정리해 넣습니다"],
    ["바로 저장", "대화에서 \"기억해줘\"라고 하면 바로 저장합니다"],
    ["직접 고치기", "주제의 내용을 Markdown으로 적어 저장합니다"],
    ["주제 관리", "주제를 추가하고, 제목과 설명, 글자 한도를 고칩니다. 설명은 Agent가 어떤 내용을 어느 주제에 넣을지 정하는 기준입니다"],
    ["기록", "바뀐 내용의 이전 상태를 보고 되돌립니다. 지운 주제도 되살릴 수 있습니다"],
  ], [2.2, 10.13], { y: 2.1, boldFirst: true });
  bullets(s, [
    "프로젝트 지침은 사용자가 정한 고정 지시이고, 공유 메모리는 쓰면서 쌓이는 내용입니다.",
    "다른 창이나 Agent가 먼저 고쳤으면 저장할 때 \"다른 곳에서 바뀌었습니다\"가 나옵니다. 새로 불러온 뒤 다시 고칩니다.",
    "Agent가 잘못 정리한 내용은 \"기록\"에서 되돌리면 됩니다.",
  ], { y: y + 0.3, h: 1.5, fontSize: 12.5 });

  s = S("A.9 시스템 화면 (관리자)");
  lead(s, "왼쪽 메뉴의 \"시스템\"은 관리자에게만 보입니다. executor의 런타임과 점검, 이벤트 스트림, 사용자, 다른 서비스가 쓰는 API 키를 관리합니다.", Y0, 0.5);
  y = T(s, ["탭", "기능", "방법"], [
    ["런타임", "런타임 목록", "풀(INTERACTIVE, BATCH)별 런타임과 상태를 봅니다. 런타임을 누르면 그 런타임의 커널과 커널을 잡은 실행이 보입니다"],
    ["런타임", "추가, 점검", "이름과 풀을 정해 런타임을 추가합니다. \"점검\"으로 지금 상태를 확인합니다"],
    ["런타임", "배정 중지, 재개", "새 작업 배정을 멈추고 진행 중인 작업은 마저 끝내거나, 다시 배정 대상으로 돌립니다"],
    ["런타임", "사용 중지, 제거", "사용을 중지합니다(실행 이력은 남음). 중지된 대상은 목록에서 제거할 수 있습니다. 어떤 실행도 잡고 있지 않은 커널은 정리할 수 있습니다"],
    ["점검", "접수 중지, 재개", "\"새 실행 접수 중지\"와 \"접수 재개\"로 executor 전체의 새 실행 시작을 멈추고 다시 엽니다"],
    ["점검", "진행 중 실행 멈추기", "지금 진행 중인 실행을 모두 멈춥니다. 서버 점검 전에 씁니다"],
    ["이벤트 스트림", "스트림 보기", "tenant별 이벤트 스트림의 길이, 항목, 처리되지 않은 항목을 봅니다. 자동 갱신은 없고 새로 고침으로 다시 읽습니다"],
    ["사용자", "검색, 역할, 활성", "이름이나 사번으로 찾고, 관리자와 일반을 바꾸고, 비활성화하거나 다시 활성화합니다. \"배치 보기\"로 그 사용자의 배치가 꺼졌는지 확인합니다"],
    ["API 키", "발급, 재발급, 폐기", "이름, tenant, 종류(일반키, 마스터키)를 정해 발급합니다. 원문은 발급 직후 한 번만 보이므로 바로 복사해 전달합니다. tenant 단위로 한 번에 폐기할 수도 있습니다"],
    ["API 호출 시험", "요청 보내 보기", "키 호출자가 하듯이 요청을 하나 보내 상태 코드와 응답을 확인합니다. 키와 권한 설정이 뜻대로 동작하는지 볼 때 씁니다"],
  ], [1.6, 2.2, 8.53], { y: 1.85, fontSize: 11, boldFirst: true });
  note(s, "실행 이력에서도 관리자는 모든 사용자의 실행을 보고, 사용자와 tenant로 거르고, 실행을 취소할 수 있습니다. 각 기능이 부르는 API는 8장과 부록 B에 있습니다.", 6.6);

  s = S("A.10 화면에서 자주 겪는 상황");
  T(s, ["상황", "원인과 해결"], [
    ["갑자기 로그인 화면으로 넘어감", "한동안 쓰지 않았거나 로그인한 지 오래되어 로그인이 풀렸습니다. 다시 로그인하면 됩니다. 진행 중이던 작업은 계속되고 있습니다"],
    ["\"실행 대기 중\"이 오래 감", "동시에 처리 중인 요청이 많아 차례를 기다리는 중입니다. 계속되면 운영 담당자에게 문의합니다"],
    ["입력창이 막혀 있음", "그 대화에서 Agent가 작업 중이거나 확인 카드의 답을 기다리는 중입니다. 카드에 답하거나 \"중지\"를 누르거나 새 대화를 씁니다"],
    ["이미지를 보낼 수 없음", "글만 받는 모델이 선택되어 있습니다. 텍스트+이미지 모델로 바꿉니다"],
    ["\"요청이 너무 큽니다\"", "한 번에 보내는 요청의 한도를 넘었습니다. 이미지 수나 크기를 줄입니다"],
    ["분석이 실패로 끝남", "답변 자리의 오류 메시지를 확인하고 같은 메시지를 다시 보냅니다. 반복되면 문의합니다"],
    ["분석이 오래 끝나지 않음", "데이터가 크면 오래 걸릴 수 있습니다. 실행 이력에서 그 실행의 상태를 확인합니다. 멈추려면 \"중지\""],
    ["화면이 실시간으로 갱신되지 않음", "새로 고침하면 최신 상태가 보입니다. 반복되면 문의합니다"],
    ["배치가 일정에 실행되지 않음", "배치가 켜져 있는지, 시작과 종료 시각 안인지 확인합니다. \"건너뛴 일정\"에서 사유를 봅니다"],
    ["워크플로우가 추천되지 않음", "공개되지 않았거나 예시 질문이 실제 질문과 많이 다릅니다. 예시 질문을 보강하고 \"추천 확인\"으로 시험합니다"],
  ], [3.3, 9.03], { fontSize: 11.5, boldFirst: true });
  note(s, "오류 메시지 옆의 \"요청 ID\"를 누르면 복사됩니다. 문의할 때 요청 ID, 문제가 난 시각과 대화 제목, 무엇을 하다가 생겼는지를 함께 전달합니다.", 6.5);
}

// ================= 부록 B, C
section2("부록 B, C", ["부록 B. 화면과 API 대응", "부록 C. 한도와 설정값"]);
{
  let s = S("부록 B. 화면과 API 대응 (1/3)");
  T(s, ["화면", "기능", "API (/api/v1 아래)"], [
    ["공통", "로그인, 로그인 확인, 로그아웃", "GET /auth/login/sso, GET /auth/session, POST /auth/logout"],
    ["공통", "내 이름, 권한에 따른 메뉴 표시", "GET /users/me"],
    ["프로젝트", "목록, 만들기", "GET /projects, POST /projects"],
    ["프로젝트", "설정 바꾸기, 삭제", "PATCH /projects/{id}, DELETE /projects/{id}"],
    ["대화 목록", "목록, 제목 바꾸기, 삭제", "GET /projects/{id}/sessions, PATCH /sessions/{id}, DELETE /sessions/{id}"],
    ["채팅", "새 대화의 첫 메시지", "POST /projects/{id}/sessions"],
    ["채팅", "메시지 보내기, 확인 카드에 답하기", "POST /sessions/{id}/runs"],
    ["채팅", "실시간 진행 표시", "GET /sessions/{id}/events (SSE)"],
    ["채팅", "지난 대화 다시 열기", "GET /sessions/{id}/messages, GET /runs/{id}/events"],
    ["채팅", "중지", "POST /runs/{id}/cancel"],
    ["입력창", "모델 선택, 코드 레벨", "GET /models, PATCH /sessions/{id}"],
    ["결과", "보기, 결과 그림, 보낸 이미지", "/view/artifacts/{id}, GET /sessions/{id}/outputs, GET /images/{id}"],
    ["실행 이력", "목록, 상세 탭", "GET /executor/executions, GET /executor/executions/{id}/..."],
  ], [1.7, 4.0, 6.63], { fontSize: 11.5, mono: [2] });

  s = S("부록 B. 화면과 API 대응 (2/3)");
  T(s, ["화면", "기능", "API (/api/v1 아래)"], [
    ["워크플로우", "목록, 상세", "GET /workflows, GET /workflows/{id}"],
    ["워크플로우", "만들기, 수정, 삭제", "POST /workflows, PATCH /workflows/{id}, DELETE /workflows/{id}"],
    ["워크플로우", "skill과 tool 고르기", "GET /catalog/skills, GET /catalog/tools"],
    ["워크플로우", "복제, 공개, 추천 확인", "POST /workflows/{id}/clone, /promote, POST /workflows/search"],
    ["배치", "스크립트 목록, 등록, 버전", "GET /batch/scripts, POST /batch/scripts, GET /batch/scripts/{id}/versions"],
    ["배치", "대화의 노트북을 스크립트로", "POST /batch/scripts/from-notebook"],
    ["배치", "배치 목록, 새 배치, 수정", "GET /batch/batches, POST /batch/batches, PATCH /batch/batches/{id}"],
    ["배치", "켜기, 끄기, 지금 실행", "POST /batch/batches/{id}/enable, /disable, POST /batch/batches/{id}/runs"],
    ["배치", "실행 이력, 건너뛴 일정", "GET /batch/batches/{id}/runs, GET /batch/batches/{id}/skipped-windows"],
    ["배치", "리포트 목록, 읽기, 다시 만들기", "GET /batch-reports, GET /batch-reports/{id}, POST /batch-reports/{id}/retry"],
    ["프로젝트 설정", "공유 메모리 보기, 본문 고치기", "GET /projects/{id}/memory, PUT /projects/{id}/memory/{topic}"],
    ["프로젝트 설정", "주제 관리", "GET /projects/{id}/memory/topics, PUT /projects/{id}/memory/topics"],
    ["프로젝트 설정", "기록, 되돌리기, 되살리기", "GET /projects/{id}/memory/history, POST .../{topic}/revert, POST .../history/{id}/restore"],
  ], [1.7, 3.6, 7.03], { fontSize: 11.5, mono: [2] });

  s = S("부록 B. 화면과 API 대응 (3/3)");
  T(s, ["화면", "기능", "API (/api/v1 아래)"], [
    ["실행 이력", "개요, 단계, 이벤트, 결과 탭", "GET /executor/executions/{id}, /steps, /events, /result"],
    ["실행 이력", "노트북, 산출물, 커널·자원 탭", "GET /executor/executions/{id}/notebook, /artifacts, /kernel-usage"],
    ["실행 이력", "진단, 시도 탭 (관리자)", "GET /executor/executions/{id}/diagnostics, /attempts"],
    ["실행 이력", "사용자와 tenant 필터, 취소 (관리자)", "GET /executor/executions?user_id=&tenant_id=, POST /executor/executions/{id}/cancel"],
    ["배치", "스크립트 버전 노트북 보기", "/view/batch-scripts/{script_id}/versions/{version_id}"],
    ["배치", "실행 취소", "POST /batch/batches/{id}/runs/{run_id}/cancel"],
    ["시스템: 런타임", "목록, 상세, 커널", "GET /executor/runtime-pools, /runtime-targets, /runtime-targets/{id}/kernels"],
    ["시스템: 런타임", "추가, 점검, 배정 중지와 재개, 사용 중지, 제거", "POST /executor/runtime-targets, /{id}/probe, /drain, /activate, /disable, DELETE /{id}"],
    ["시스템: 점검", "상태, 접수 중지와 재개, 진행 중 실행 멈추기", "GET /executor/maintenance, POST /maintenance/drain, /activate, /runs"],
    ["시스템: 이벤트 스트림", "스트림 목록과 항목", "GET /executor/event-streams, /event-streams/{tenant}/entries"],
    ["시스템: 사용자", "목록, 역할과 활성 변경, 배치 보기", "GET /admin/users, PATCH /admin/users/{id}, GET /admin/users/{id}/batches"],
    ["시스템: API 키", "목록, 발급, 재발급, 폐기", "GET, POST /admin/api-clients, POST /admin/api-clients/{id}/reissue, /revoke"],
    ["시스템: API 키", "tenant 전체 폐기", "POST /admin/api-clients/tenants/{tenant}/revoke"],
  ], [2.2, 4.0, 6.13], { fontSize: 11, mono: [2] });

  s = S("부록 C. 한도와 설정값 (1/3): 대화와 분석");
  lead(s, "아래 숫자는 config.yml의 기본값입니다. 환경별 설정으로 바뀔 수 있으므로, 화면과 호출 코드에 숫자를 고정해 두지 말고 서버의 오류 응답을 따릅니다.", Y0, 0.75);
  T(s, ["항목", "설정 키", "기본값"], [
    ["로그인 유지(무활동)", "SESSION_TTL_SECONDS", "1800초(30분)"],
    ["로그인 최대 시간", "SESSION_MAX_SECONDS", "43200초(12시간)"],
    ["요청 하나의 크기", "REQUEST_MAX_BYTES", "32MB"],
    ["이미지 한 장, 한 요청 합계", "IMAGE_MAX_BYTES, IMAGE_MAX_TOTAL_BYTES", "10MB, 20MB"],
    ["모델이 보는 이미지 범위", "IMAGE_CONTEXT_TURNS", "최근 3턴"],
    ["동시에 처리하는 run(전체, 사용자별)", "RUN_CONCURRENCY, RUN_USER_CONCURRENCY", "16, 4"],
    ["멱등성 키 기억(채팅 run)", "RUN_REQUEST_RETENTION_DAYS", "1일"],
    ["저장된 이벤트 보관", "RUN_EVENT_RETENTION_DAYS", "30일"],
    ["서비스 기본 코드 레벨", "DEFAULT_CODE_LEVEL", "3"],
    ["워크플로우 추천 유사도", "WORKFLOW_SIMILARITY", "0.70"],
    ["워크플로우 바로 실행 유사도", "WORKFLOW_AUTO_RUN_SIMILARITY", "0.77"],
    ["워크플로우 공개 권한", "WORKFLOW_PROMOTION", "author"],
    ["프로젝트 메모리 글자 합계", "MEMORY_TOTAL_MAX_CHARS", "2200"],
    ["API 문서(/docs) 열기", "DOCS_ENABLED", "false"],
  ], [4.4, 5.2, 2.73], { y: 2.1, fontSize: 11, mono: [1] });

  s = S("부록 C. 한도와 설정값 (2/3): API 키, executor");
  let yc = T(s, ["항목 (이 서비스)", "설정 키", "기본값"], [
    ["API 키 폐기와 재발급 반영", "API_CLIENT_CACHE_SECONDS", "60초"],
    ["다른 tenant의 사번 형식, 시스템 계정 접두어", "EMPLOYEE_ID_PATTERN, SERVICE_USER_PREFIX", "비어 있음(형식만 확인), svc-"],
    ["executor 응답 대기", "EXECUTOR_TIMEOUT_SECONDS", "30초"],
    ["batch 응답 대기", "(고정값)", "60초"],
    ["배치 리포트의 노트북 대기", "BATCH_REPORT_COLLECT_TIMEOUT_SECONDS", "1800초(30분)"],
  ], [4.4, 5.2, 2.73], { fontSize: 10.5, mono: [1] });
  yc = sub(s, "executor가 정한 한도", yc + 0.12);
  T(s, ["항목", "값", "넘으면"], [
    ["요청 본문", "30MiB", "413 REQUEST_BODY_TOO_LARGE"],
    ["한 Operation의 Step 수, Execution 전체의 Step 수", "100, 1000", "422 INVALID_EXECUTION_SPEC"],
    ["Step 하나의 코드(INLINE)", "256KiB", "422 INVALID_EXECUTION_SPEC"],
    ["상태 조회의 wait_seconds", "0~30초", "422"],
    ["metadata", "키 32개, JSON 4096바이트", "422"],
    ["MULTI 대기 시간(operation_wait_timeout_seconds)", "30초 이상", "422"],
    ["대기열에 머무는 시간, 실행 전체 수명", "24시간, 7일", "FAILED (QUEUE_TIMEOUT, EXECUTION_TIMEOUT)"],
    ["실패한 실행의 커널 보존(재시도용)", "1시간", "그 뒤의 재시도는 처음부터(FROM_START)"],
    ["목록 limit", "실행 1~200, 이벤트 1~500, 결과물 1~1000, 노트북 셀 1~200", "422"],
  ], [5.0, 3.6, 3.73], { y: yc, fontSize: 10, mono: [2] });

  s = S("부록 C. 한도와 설정값 (3/3): batch");
  lead(s, "executor와 batch의 한도는 각 서비스의 설정으로 바뀔 수 있습니다. 오류 응답의 details[].context에 들어 있는 한도와 실제 값을 따릅니다.", Y0, 0.5);
  T(s, ["항목", "값", "넘으면"], [
    ["업로드 파일", "10MiB", "413 UPLOAD_TOO_LARGE"],
    ["노트북의 전체 셀 수", "1000", "422 TOO_MANY_CELLS"],
    ["비어 있지 않은 코드 셀 수", "100", "422 TOO_MANY_CELLS"],
    ["코드 셀 하나의 크기", "1MiB", "422 CELL_TOO_LARGE"],
    ["Idempotency-Key 보관", "7일", ""],
    ["배치와 스크립트 이름, Cron 식", "1~255자, 128자 이하", "422"],
    ["간격 일정(INTERVAL)", "60~31536000초", "422"],
    ["정책: max_queued, max_concurrent", "1~10000(기본 100), 1~100", "422 INVALID_POLICY"],
    ["정책: grace_seconds, max_runs, max_age_seconds", "1~86400(기본 300), 1~1000(기본 10), 60~31536000(기본 86400)", "422 INVALID_POLICY"],
    ["목록 limit", "1~100, 기본 50", "422"],
    ["실행 시각 미리보기(preview_runs)", "최대 5개", ""],
    ["예약 접수 실패", "300초 간격으로 3번 재시도", "그 예약을 건너뜀 (SCHEDULER_ERROR)"],
    ["executor 호출이 계속 실패하는 run", "24시간 뒤 FAILED (ABANDONED)", ""],
  ], [5.0, 4.2, 3.13], { y: 1.85, fontSize: 11, mono: [2] });
}


(async () => {
  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  console.log("slides", n);
  if (WARN.length) console.log("WARN\n" + WARN.join("\n"));
})();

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

// ================= 표지, 개정 이력, 목차
{
  pres.addSection({ title: "표지" });
  SEC = "표지";
  const c = pres.addSlide({ masterName: "COVER", sectionTitle: SEC });
  c.addText("gaia-api-service 사용자 메뉴얼", { placeholder: "title" });
  c.addText([
    { text: "사내 데이터 분석 Agent 서비스", options: { breakLine: true } },
    { text: "초안 v0.1", options: {} },
  ], { placeholder: "body" });

  let s = S("개정 이력");
  T(s, ["버전", "일자", "내용", "작성", "검토"], [
    ["0.1", "2026-12-01", "초안 작성", "", ""],
    ["", "", "", "", ""],
  ], [1.2, 1.8, 6.33, 1.5, 1.5], { fontSize: 13 });
  bullets(s, [
    "gaia-api-service는 API 백엔드이므로 이 문서는 API를 호출하는 사용자를 중심으로 씁니다. 웹 화면 사용법은 부록 A에 있습니다.",
    "접속 주소, 계정, API 키 같은 환경별 실제 값은 적지 않습니다. 운영 담당자에게 받습니다.",
    "숫자 한도는 config.yml의 기본값이고 설정 키 이름을 함께 적었습니다. 운영 설정에 따라 달라질 수 있습니다(부록 C).",
    "관리자 전용 API와 시스템 화면은 운영자 메뉴얼에서 다룹니다.",
    "부록 A의 점선 상자는 실제 화면을 찍어 넣을 자리입니다.",
  ], { y: 2.6, h: 3 });

  s = S("목차");
  const toc = [
    ["1. 개요", ["1.1 문서 개요", "1.2 서비스 개요", "1.3 주요 개념", "1.4 분석 한 건의 흐름", "1.5 API 한눈에 보기"]],
    ["2. 시작하기", ["2.1 기준 경로와 공통 규칙", "2.2 브라우저 인증 (SSO)", "2.3 API 키 인증", "2.4 내 정보와 모델", "2.5 오류 응답"]],
    ["3. 대화와 분석", ["3.1 프로젝트", "3.2 세션과 메시지", "3.3 에이전트 실행", "3.4 실시간 이벤트 (SSE)", "3.5 사용자 확인 (HITL)", "3.6 결과물", "3.7 실행 이력 조회"]],
    ["4. 부가 기능", ["4.1 워크플로우", "4.2 skill, tool 카탈로그", "4.3 프로젝트 메모리", "4.4 배치", "4.5 배치 리포트", "4.6 다른 서비스에서 호출하기"]],
    ["5. 문제 해결과 부록", ["5.1 오류 코드", "5.2 자주 겪는 상황", "5.3 문의할 때", "부록 A. 화면별 기능", "부록 B. 화면과 API 대응", "부록 C. 한도와 설정값"]],
  ];
  const cw = (CW - 0.2 * 4) / 5;
  toc.forEach(([h, items], i) => {
    const x = MX + i * (cw + 0.2);
    s.addShape(pres.ShapeType.roundRect, { x, y: Y0, w: cw, h: 5.3, rectRadius: 0.08, fill: { color: C.background2 }, line: { color: THEME.colors.accent6, width: 0.75 }, objectName: "toc card" });
    s.addText(h, { x: x + 0.18, y: Y0 + 0.15, w: cw - 0.36, h: 0.5, fontSize: 15, bold: true, color: C.accent1, margin: 0, isTextBox: true, objectName: "toc head" });
    s.addText(items.map((it, k) => ({ text: it, options: { breakLine: k < items.length - 1 } })), { x: x + 0.18, y: Y0 + 0.75, w: cw - 0.36, h: 4.4, fontSize: 12, color: C.text1, margin: 0, valign: "top", paraSpaceAfter: 7, isTextBox: true, objectName: "toc items" });
  });
}

// ================= 1. 개요
section("1. 개요", ["1.1 문서 개요", "1.2 서비스 개요", "1.3 주요 개념", "1.4 분석 한 건의 흐름", "1.5 API 한눈에 보기"]);
{
  let s = S("1.1 문서 개요");
  const w = (CW - 0.3 * 2) / 3;
  card(s, MX, Y0, w, 1.9, "목적", "gaia-api-service의 API로 대화와 데이터 분석을 요청하고 결과를 받는 방법을 이 문서만으로 알 수 있게 합니다.");
  card(s, MX + w + 0.3, Y0, w, 1.9, "대상", "API를 호출하는 화면 개발자, 다른 서비스와 에이전트의 개발자, 그리고 웹 화면에서 분석을 요청하는 사용자.");
  card(s, MX + 2 * (w + 0.3), Y0, w, 1.9, "범위", "사용자가 쓰는 API와 화면. 관리자 API, 배포, 장애 대응은 운영자 메뉴얼을 봅니다.");
  let y = sub(s, "사용자 유형과 읽을 곳", 3.4);
  T(s, ["사용자", "쓰는 방법", "인증", "읽을 곳"], [
    ["화면 사용자", "웹 화면(Analysis Agent)에서 채팅으로 분석을 요청", "사내 SSO 로그인", "1장, 부록 A"],
    ["화면 개발자", "브라우저에서 API를 호출하는 프론트엔드를 만듦", "SSO 로그인 쿠키와 CSRF 토큰", "2장, 3장, 4장, 부록 B"],
    ["다른 서비스, 에이전트", "서버에서 API를 호출해 분석 실행과 배치를 씀", "API 키와 사용자 헤더", "2.3, 4.6"],
  ], [2.4, 5.0, 2.9, 2.03], { y });

  s = S("1.2 서비스 개요");
  lead(s, "gaia-api-service는 채팅으로 데이터 분석을 요청하는 Agent 서비스의 API입니다. 분석하고 싶은 내용을 글로 보내면 Agent가 계획을 세우고, 분석 코드를 실행하고, 결과를 답변과 표, 그림, 노트북으로 돌려줍니다.", Y0, 0.8);
  y = T(s, ["할 수 있는 일", "설명", "API", "절"], [
    ["대화와 분석", "질문에 답하고, 데이터 분석을 계획부터 결과까지 수행", "/projects, /sessions, /runs", "3.1~3.5"],
    ["결과 다시 보기", "리포트, 노트북, 그림, 실행 기록을 다시 열어 봄", "/artifacts, /executor/executions", "3.6, 3.7"],
    ["워크플로우", "자주 하는 분석 절차를 저장해 다음에 추천받음", "/workflows, /catalog", "4.1, 4.2"],
    ["프로젝트 메모리", "프로젝트에서 Agent가 기억할 내용을 관리", "/projects/{id}/memory", "4.3"],
    ["배치", "노트북을 일정에 따라 반복 실행하고 리포트를 받음", "/batch, /batch-reports", "4.4, 4.5"],
  ], [2.2, 5.4, 3.3, 1.43], { y: 2.15, mono: [2] });
  bullets(s, [
    "분석 코드는 이 서비스가 직접 실행하지 않고 executor 서비스의 Jupyter 런타임에서 실행합니다. 실행 기록과 노트북은 executor가 가지고, 이 서비스는 그 조회를 중계합니다.",
    "배치의 등록과 일정 실행은 batch 서비스가 맡습니다. 이 서비스는 인증을 처리하고 요청을 중계하며, 성공한 실행의 리포트를 만듭니다.",
  ], { y: y + 0.25, h: 1.5, fontSize: 13 });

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
    ["실행 이력", "/executor/executions, /executor/executions/{id}", "분석 코드 실행 기록(executor 중계)", "3.7"],
    ["워크플로우", "/workflows, /workflows/search, /catalog/skills, /catalog/tools", "분석 절차 저장, 검색, skill과 tool 목록", "4.1, 4.2"],
    ["메모리", "/projects/{id}/memory", "프로젝트 공유 메모리 조회, 수정, 이력", "4.3"],
    ["배치", "/batch/{경로}, /batch-reports", "배치 등록과 실행(batch 중계), 배치 리포트", "4.4, 4.5"],
  ], [1.8, 5.2, 4.3, 1.03], { fontSize: 11.5, mono: [1] });
  note(s, "리포트와 노트북을 렌더링한 화면은 /api/v1 밖의 /view/artifacts/{id}입니다. 관리자 API(/admin/...)는 운영자 메뉴얼에서 다룹니다.", 6.4);
}

// ================= 2. 시작하기
section("2. 시작하기", ["2.1 기준 경로와 공통 규칙", "2.2 브라우저 인증 (SSO)", "2.3 API 키 인증", "2.4 내 정보와 모델", "2.5 오류 응답"]);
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
    "키 종류(일반키, 마스터키)에 따른 조회 범위와 executor, 배치 호출은 4.6절에 있습니다.",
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
    ["code", "기계가 읽는 코드. 대문자 snake_case(예: SESSION_BUSY)", "화면 문구와 분기는 이 값으로 정합니다. 전체 목록은 5.1절"],
    ["message", "개발자용 영문 설명", "사용자에게 그대로 보여 주지 않는 것을 권합니다"],
    ["details[]", "잘못된 값마다 하나. location(요청 안의 위치), type(이유), message, context(판단 근거 값)", "location으로 해당 입력칸을 찾아 그 옆에 message를 보여 줍니다. 요청 전체에 대한 오류면 빈 목록입니다"],
    ["context", "특정 값에 묶이지 않는 정보. 없으면 빠집니다", "예: SESSION_BUSY의 진행 중인 run, UNKNOWN_MODEL의 모델 목록"],
  ], [1.5, 5.3, 5.53], { y: 3.75, fontSize: 11.5, mono: [0] });
  note(s, "화면은 입력값을 미리 막지 말고 그대로 보낸 뒤 서버의 오류를 보여 주는 것을 권합니다. 한도와 검증 기준은 서버 설정에 따라 달라질 수 있기 때문입니다.", y + 0.15);
}

// ================= 3. 대화와 분석
section("3. 대화와 분석", ["3.1 프로젝트", "3.2 세션과 메시지", "3.3 에이전트 실행", "3.4 실시간 이벤트 (SSE)", "3.5 사용자 확인 (HITL)", "3.6 결과물", "3.7 실행 이력 조회"]);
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
    "안쪽 data의 모양은 type마다 정해져 있고 OpenAPI의 RunEvents.items(예: ToolCallEvent)에 그대로 나옵니다.",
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
  note(s, "카드 대신 입력창의 글을 input으로 보내도 답이 됩니다(3.3절). 답의 형식은 OpenAPI의 Resume.value에 종류별 모델로 나옵니다.", 6.4);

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
    "노트북은 채팅 결과를 그대로 배치로 돌릴 때도 씁니다(4.4절의 from-notebook).",
  ], { y: y + 0.2, h: 1.2, fontSize: 12 });

  s = S("3.7 실행 이력 조회");
  lead(s, "분석 코드의 실행 기록은 executor가 가지고 있고, /api/v1/executor/<경로>로 조회를 중계합니다. 응답 본문은 executor의 것을 그대로 돌려줍니다.", Y0, 0.75);
  y = T(s, ["Method", "Path (/api/v1/executor 아래)", "설명"], [
    ["GET", "/executions?project_id=&session_id=&status=&cursor=&limit=", "내 실행 목록. 사용자는 서버가 로그인한 사용자로 고정합니다. project_id와 session_id는 내가 속한 것만"],
    ["GET", "/executions/{id}", "실행 하나. 상태, 시작과 종료 시각, 실행 환경"],
    ["GET", "/executions/{id}/steps, /steps/{step_id}", "단계별 진행과 결과"],
    ["GET", "/executions/{id}/result", "최종 결과"],
    ["GET", "/executions/{id}/events", "실행 중 발생한 이벤트"],
    ["GET", "/executions/{id}/notebook", "실행된 노트북"],
    ["GET", "/executions/{id}/artifacts", "실행이 만든 파일 목록"],
    ["GET", "/executions/{id}/kernel-usage", "실행이 쓰는 커널의 메모리, CPU 사용량"],
  ], [1.0, 5.3, 6.03], { y: 2.1, fontSize: 11.5, mono: [0, 1] });
  bullets(s, [
    "실행 상세는 그 실행이 속한 프로젝트의 구성원이 볼 수 있습니다.",
    "진단(diagnostics)과 시도(attempts), 런타임 관리 경로는 관리자 전용입니다. 운영자 메뉴얼을 봅니다.",
    "executor가 응답하지 않으면 502 EXECUTOR_UNAVAILABLE, 시간 초과는 504 EXECUTOR_TIMEOUT입니다. 잠시 후 다시 시도합니다.",
  ], { y: y + 0.2, h: 1.3, fontSize: 12 });
}

// ================= 4. 부가 기능
section("4. 부가 기능", ["4.1 워크플로우", "4.2 skill, tool 카탈로그", "4.3 프로젝트 메모리", "4.4 배치", "4.5 배치 리포트", "4.6 다른 서비스에서 호출하기"]);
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
  note(s, "사람이 직접 작성해 올리는 워크플로우 문서의 규격은 저장소의 docs/specs/workflow-1.0/workflow_upload_spec.md에 있습니다.", y + 0.15);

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

  s = S("4.4 배치");
  lead(s, "배치는 노트북을 정해진 일정에 따라 반복 실행하는 기능입니다. /api/v1/batch/{경로}는 batch 서비스의 /api/v1/{경로}로 그대로 중계됩니다. 요청과 응답 형식은 batch 서비스의 API 가이드를 따릅니다.", Y0, 0.8);
  y = T(s, ["Method", "Path (/api/v1/batch 아래)", "설명"], [
    ["GET, POST", "/scripts, /scripts/{id}, /scripts/{id}/versions", "스크립트(배치로 돌릴 노트북) 등록과 버전"],
    ["POST", "/scripts/from-notebook", "{artifact_id, name?}. 대화에서 만든 분석 노트북을 스크립트로 등록"],
    ["GET", "/runtimes", "고를 수 있는 실행 환경"],
    ["GET, POST, PATCH, DELETE", "/batches, /batches/{id}", "배치 등록, 수정, 삭제. 만든 직후에는 꺼져 있습니다"],
    ["POST", "/batches/{id}/enable, /disable", "일정 실행 켜기, 끄기"],
    ["GET, POST", "/batches/{id}/runs", "실행 이력, 지금 한 번 실행"],
    ["GET", "/batches/{id}/skipped-windows", "실행되지 못하고 지나간 일정"],
  ], [2.6, 4.2, 5.53], { y: 2.15, fontSize: 11.5, mono: [0, 1] });
  bullets(s, [
    "쓰기 요청에는 Idempotency-Key 헤더가 필수입니다(없으면 422). 등록할 때마다 새 값을 쓰고, 재시도만 같은 값을 씁니다. If-Match 헤더도 그대로 전달됩니다.",
    "배치 등록에는 프로젝트(X-Project-Id)가 붙습니다. 배치의 프로젝트는 바꿀 수 없어서 옮기려면 새로 만듭니다. 본문에 tenant_id를 넣으면 422입니다.",
    "켜기, 끄기 버튼은 배치 객체의 can_enable, can_disable로만 보여 줍니다. 켤 수 없는 이유는 enable_blocked_reason에 있습니다.",
    "사용자가 비활성화되면 그 사람의 배치가 꺼집니다(disabled_reason: USER_DEACTIVATED). 다시 활성화되어도 자동으로 켜지지 않습니다.",
  ], { y: y + 0.2, h: 2.0, fontSize: 11.5 });

  s = S("4.4 배치: 일정 보내는 법");
  y = T(s, ["일정", "본문의 schedule"], [
    ["간격 실행", "{\"kind\": \"INTERVAL\", \"seconds\": 분 × 60}"],
    ["매일 실행", "{\"kind\": \"CALENDAR\", \"frequency\": \"DAILY\", \"at\": \"HH:MM:SS\"}"],
    ["Cron", "{\"kind\": \"CRON\", \"expression\": \"0 9 * * MON-FRI\"}"],
    ["수동", "일정 없이 등록하고 필요할 때 POST /batches/{id}/runs"],
  ], [2.2, 10.13], { mono: [1] });
  y = sub(s, "지킬 것", y + 0.25);
  bullets(s, [
    "시각은 서울 시간 기준이고 +09:00을 붙인 ISO 8601로 보냅니다(예: 2026-12-01T09:00:00+09:00). 브라우저의 datetime-local 값은 시간대가 없으므로 그대로 보내지 않습니다.",
    "매일 실행의 기간을 날짜로 받으면 start_at은 시작일 00:00:00, end_at은 종료일 23:59:59로 보냅니다(종료일 포함).",
    "배치를 수정할 때 일정이 바뀌지 않았으면 schedule을 본문에서 뺍니다. 같은 일정을 다시 보내면 새 일정으로 보고 간격 실행의 주기를 지금부터 다시 셉니다.",
  ], { y, h: 1.4, fontSize: 12 });
  T(s, ["켤 수 없는 이유 (enable_blocked_reason)", "뜻"], [
    ["SCHEDULE_REQUIRED", "일정이 없음"],
    ["NO_FUTURE_OCCURRENCE", "남은 실행 시각이 없음(종료 시각이 지남)"],
    ["RUNTIME_NOT_SUPPORTED, UNKNOWN_RUNTIME", "고른 실행 환경을 쓸 수 없음"],
    ["EXECUTOR_NOT_CONFIGURED, RUNTIMES_NOT_CONFIGURED", "운영 설정 문제. 운영 담당자에게 문의"],
  ], [5.4, 6.93], { y: y + 1.5, fontSize: 11, mono: [0] });
  note(s, "can_enable이 true여도 그사이 시간이 지나거나 배치가 바뀌면 켜기가 거절될 수 있습니다. 켜기 응답의 오류를 그대로 보여 줍니다.", 6.5);

  s = S("4.5 배치 리포트");
  lead(s, "배치 실행이 성공하면 서버가 Agent로 결과를 분석해 리포트를 쓰고, 실행 노트북 끝에 붙입니다. 같은 배치의 이전 실행 요약을 읽고 달라진 점을 함께 씁니다. 실패한 실행은 리포트가 없습니다.", Y0, 0.8);
  y = T(s, ["Method", "Path", "설명"], [
    ["GET", "/batch-reports?batch_id=&execution_id=&status=&cursor=&limit=", "내 배치 실행의 리포트 목록(최신순). status는 쉼표로 여러 개"],
    ["GET", "/batch-reports/{id}", "상세. markdown(리포트 본문), summary(다음 실행이 비교할 요약), artifact_id, error, failed_stage, owner, execution"],
    ["GET", "/batch-reports/{id}/events?types=", "저장된 진행 이벤트. 채팅의 GET /runs/{id}/events와 같은 모양"],
    ["GET", "/batch-reports/{id}/stream", "SSE. 저장된 이벤트를 먼저 보내고 실시간 이벤트를 이어서 보냅니다. Last-Event-ID로 이어 받기"],
    ["POST", "/batch-reports/{id}/retry", "FAILED인 작업만 다시 대기열로"],
  ], [1.0, 5.2, 6.13], { y: 2.15, fontSize: 11, mono: [0, 1] });
  y = T(s, ["status", "뜻"], [
    ["QUEUED, COLLECTING", "대기 중, 실행 노트북이 준비되기를 기다림"],
    ["GENERATING, MATERIALIZING", "Agent가 리포트를 쓰는 중, 리포트를 저장하고 노트북에 붙이는 중"],
    ["SUCCEEDED, FAILED", "끝남. 실패면 error와 failed_stage에 사유"],
  ], [3.2, 9.13], { y: y + 0.2, fontSize: 11, mono: [0] });
  note(s, "이벤트 종류와 data가 채팅 SSE와 같아서 채팅 화면의 컴포넌트를 그대로 쓸 수 있습니다. 리포트는 실행이 끝난 뒤 만들어지므로 몇 분 걸릴 수 있습니다.", 6.5);

  s = S("4.6 다른 서비스에서 호출하기");
  lead(s, "다른 서비스와 에이전트는 executor와 batch를 직접 부르지 않고 이 서비스를 거칩니다. 2.3절의 API 키 헤더로 호출하면, 이 서비스가 인증을 확인하고 호출자의 tenant를 붙여 중계합니다.", Y0, 0.8);
  y = T(s, ["Method", "Path (/api/v1/executor 아래)", "설명"], [
    ["GET, POST", "/executions", "실행 목록, 실행 생성"],
    ["GET", "/executions/{id}, /result, /steps, /steps/{id}, /events, /notebook, /notebook/cells/{n}", "실행 조회"],
    ["GET", "/executions/{id}/operations, /operations/{id}, /operations/{id}/result, /operations/{id}/steps", "작업(operation) 조회"],
    ["POST", "/executions/{id}/operations, /finalize, /cancel, /retry", "작업 추가, 마무리, 취소, 재시도"],
    ["GET, POST", "/executions/{id}/artifacts", "실행의 결과물 목록, 등록"],
    ["GET", "/artifacts/{id}, /artifacts/{id}/content", "결과물 조회, 내려받기"],
  ], [1.4, 6.6, 4.33], { y: 2.15, fontSize: 11, mono: [0, 1] });
  y = T(s, ["항목", "규칙"], [
    ["조회 범위", "일반키는 X-User-Id 사용자의 것만 보입니다(?user_id=에 다른 값이면 403). 마스터키는 tenant 전체가 보이고 ?user_id=로 거릅니다"],
    ["X-User-Id", "조회와 쓰기 모두 필수입니다. 다른 tenant의 키는 SSO 사번을 보냅니다(시스템 호출은 svc-로 시작하는 ID)"],
    ["이벤트", "실행 이벤트는 중계하지 않습니다. /executions/{id}/events를 주기적으로 조회합니다"],
    ["배치", "브라우저와 같은 /api/v1/batch/{경로}를 씁니다. 배치 등록에는 그 키의 tenant가 붙습니다"],
    ["그 밖의 경로", "위 표에 없는 executor 경로(운영, 진단, 시도)는 404입니다"],
  ], [1.8, 10.53], { y: y + 0.2, fontSize: 11, boldFirst: true });
}

// ================= 5. 문제 해결
section("5. 문제 해결과 부록", ["5.1 오류 코드", "5.2 자주 겪는 상황", "5.3 문의할 때", "부록 A. 화면별 기능", "부록 B. 화면과 API 대응", "부록 C. 한도와 설정값"]);
{
  let s = S("5.1 오류 코드 (1/2)");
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

  s = S("5.1 오류 코드 (2/2)");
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
  note(s, "executor와 batch가 직접 만든 오류 코드(예: OWNER_DEACTIVATED, SCHEDULE_REQUIRED)는 같은 모양으로 그대로 전달됩니다. 뜻은 각 서비스의 가이드를 봅니다.", y + 0.2);

  s = S("5.2 자주 겪는 상황");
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
    ["배치가 일정에 실행되지 않음", "배치가 켜져 있는지, 시작과 종료 시각 안인지 확인합니다. skipped-windows에서 사유를 봅니다"],
  ], [3.3, 9.03], { fontSize: 11.5, boldFirst: true });

  s = S("5.3 문의할 때");
  lead(s, "운영 담당자에게 문의할 때 아래를 함께 전달하면 원인을 빨리 찾을 수 있습니다.", Y0, 0.4);
  y = T(s, ["전달할 것", "어디서 찾나"], [
    ["요청 ID", "오류 응답의 X-Request-ID 헤더. 화면에서는 오류 메시지 옆에 나오고 누르면 복사됩니다"],
    ["오류 코드와 메시지", "응답 본문의 error.code, error.message"],
    ["run ID, 세션 ID", "POST runs 응답의 run.id, 대화의 주소 또는 응답의 session_id"],
    ["실행 ID", "분석 코드 실행 문제면 run_status 또는 execution_completed 이벤트의 execution_id"],
    ["시각과 한 일", "문제가 난 시각, 무엇을 하다가 생겼는지"],
    ["호출자", "API 키 호출이면 키의 이름(키 원문은 보내지 않습니다)과 X-User-Id"],
  ], [2.6, 9.73], { y: 1.75, boldFirst: true });
  bullets(s, [
    "요청에 X-Request-ID를 직접 넣어 보내면 호출자 쪽 로그와 서버 로그를 같은 값으로 이을 수 있습니다.",
    "API 키가 노출되었으면 바로 운영 담당자에게 재발급을 요청합니다. 재발급하면 이전 키는 바로 끊깁니다.",
  ], { y: y + 0.3, h: 1.1, fontSize: 13 });
}

// ================= 부록 A. 화면별 기능
section("부록 A. 화면별 기능", ["A.1 화면 구성", "A.2 프로젝트", "A.3 채팅", "A.4 확인 카드", "A.5 결과 보기와 실행 이력", "A.6 워크플로우", "A.7 배치", "A.8 프로젝트 설정과 공유 메모리", "A.9 화면에서 자주 겪는 상황"]);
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

  s = S("A.9 화면에서 자주 겪는 상황");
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
section("부록 B, C", ["부록 B. 화면과 API 대응", "부록 C. 한도와 설정값"]);
{
  let s = S("부록 B. 화면과 API 대응 (1/2)");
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

  s = S("부록 B. 화면과 API 대응 (2/2)");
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
  note(s, "시스템 화면(사용자 관리, API 키, 런타임, 점검)의 API는 운영자 메뉴얼에 있습니다.", 6.5);

  s = S("부록 C. 한도와 설정값");
  lead(s, "아래 숫자는 config.yml의 기본값입니다. 환경별 설정으로 바뀔 수 있으므로, 화면과 호출 코드에 숫자를 고정해 두지 말고 서버의 오류 응답을 따릅니다.", Y0, 0.75);
  T(s, ["항목", "설정 키", "기본값"], [
    ["로그인 유지(무활동)", "SESSION_TTL_SECONDS", "1800초(30분)"],
    ["로그인 최대 시간", "SESSION_MAX_SECONDS", "43200초(12시간)"],
    ["요청 하나의 크기", "REQUEST_MAX_BYTES", "32MB"],
    ["이미지 한 장, 한 요청 합계", "IMAGE_MAX_BYTES, IMAGE_MAX_TOTAL_BYTES", "10MB, 20MB"],
    ["모델이 보는 이미지 범위", "IMAGE_CONTEXT_TURNS", "최근 3턴"],
    ["동시에 처리하는 run(전체, 사용자별)", "RUN_CONCURRENCY, RUN_USER_CONCURRENCY", "16, 4"],
    ["멱등성 키 기억", "RUN_REQUEST_RETENTION_DAYS", "1일"],
    ["저장된 이벤트 보관", "RUN_EVENT_RETENTION_DAYS", "30일"],
    ["서비스 기본 코드 레벨", "DEFAULT_CODE_LEVEL", "3"],
    ["워크플로우 추천 유사도", "WORKFLOW_SIMILARITY", "0.70"],
    ["워크플로우 바로 실행 유사도", "WORKFLOW_AUTO_RUN_SIMILARITY", "0.77"],
    ["워크플로우 공개 권한", "WORKFLOW_PROMOTION", "author"],
    ["프로젝트 메모리 글자 합계", "MEMORY_TOTAL_MAX_CHARS", "2200"],
    ["API 문서(/docs) 열기", "DOCS_ENABLED", "false"],
  ], [4.4, 5.2, 2.73], { y: 2.1, fontSize: 11, mono: [1] });
}

(async () => {
  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  console.log("slides", n);
  if (WARN.length) console.log("WARN\n" + WARN.join("\n"));
})();

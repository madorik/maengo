// 스토어 스크린샷·그래픽 만들기. node compose.mjs <rawDir> <outDir> <iconSvgPath> [--en]
// --en: Play 맞춤 등록정보(해외 30개국)용 영어 캡션판, 안드로이드만(2026-11-06). 앱 화면은 한국어 그대로
import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";

const [rawDir, outDir, iconPath] = process.argv.slice(2).filter((a) => a !== "--en");
// 앵커 사진(로그인 화면과 같은 AI 가상 앵커, 2026-12-07 첫 장·Play 그래픽): rawDir에 anchor-female.webp·anchor-male.webp(apps/web/app/login/)를 둔다
const photo = (name) => `data:image/webp;base64,${readFileSync(`${rawDir}/${name}`).toString("base64")}`;
const EN = process.argv.includes("--en");
const img = (p) => `data:image/png;base64,${readFileSync(p).toString("base64")}`;
const icon = `data:image/svg+xml;base64,${readFileSync(iconPath).toString("base64")}`;

// 2026-11-10 개편판: 하루 두 번 브리핑(출근길·퇴근길)부터, 듣기·맹고 AI·관심사 찾기·요약·보관함 골라 듣기·주간 리포트(Premium).
// Play 휴대전화 스크린샷은 8장까지. 원본은 로컬 개발 서버에서 데모 계정으로 찍었다(raw2.mjs, 맹고-문서/스토어-스크린샷.md)
const SLIDES_KO = [
  // 2026-12-07 '앵커가 경제 뉴스 브리핑하는 느낌'(사용자): 첫 장은 AI 가상 앵커 사진 + 앵커 브리핑 플레이어(hero, 남색 바탕), 둘째 장 앵커 브리핑 원고,
  // 그다음 오늘 출근길 → 받은 알림 → 묶어서 요약 → 이슈 분석(영향) → 이번 주 리포트. 원본은 블로그 비교 글(12-07)과 같은 로컬 개발 서버 캡처(393×852 ×3)를 iOS·안드로이드 둘 다에 쓴다
  // (11-29판: 오늘 → 듣기 → 이번 주 리포트 → 묶어서 요약 → 맹고 분석 → 맹고 AI, raw6.mjs)
  { raw: "anchor", lines: ["오늘의 경제 뉴스,", "<em>앵커</em>가 브리핑해요"], hero: "anchor-female.webp" },
  { raw: "anchor", lines: ["3분 앵커 브리핑,", "원고를 보며 들어요"] },
  { raw: "today", lines: ["출근길·퇴근길,", "오늘 경제 핵심만"] },
  // 받은 알림(사용자 12-07 '알림 받을 수 있는것도 캡쳐해'): 이번 주 리포트·출근길 브리핑·결과 알림·장중 급변이 한 화면에. 개발 DB 데모 계정에 실제 기사(11-30 코스피 급등 속보, 12-01 11월 수출)로 알림 4줄을 넣고 찍은 뒤 되돌렸다
  { raw: "alerts", lines: ["일정 결과·장중 급변,", "바로 알려 드려요"] },
  { raw: "article", lines: ["같은 사건 기사는", "하나로 묶어 요약해요"] },
  { raw: "issue", lines: ["그게 나한테", "어떤 영향을 주지?"] },
  { raw: "report", lines: ["이번 주 경제 일정,", "월요일에 미리 봐요"] },
];

const SLIDES_EN = [
  { raw: "playlist", lines: ["Your own playlist,", "played in a row"] },
  { raw: "ask", lines: ["Got a question?", "Ask Maengo AI"] },
  { raw: "today", lines: ["Only your topics,", "top stories first"] },
  { raw: "article", lines: ["Key points first,", "plus the source"] },
  { raw: "listen", lines: ["No time to read?", "Listen in Korean"] },
  { raw: "links", lines: ["Follow any blog", "with just a link"] },
  { raw: "library", lines: ["Past stories,", "all in one place"] },
  { raw: "article-dark", lines: ["Dark mode", "for night reading"], dark: true },
];
const SLIDES = EN ? SLIDES_EN : SLIDES_KO;

const FONT = `<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">`;

function slideHtml({ src, lines, dark, hero }, W, H) {
  // W·H는 CSS px(3배로 찍는다). 글씨·폰 크기는 폭 기준
  const pad = Math.round(W * 0.075);
  const cap = Math.round(W * 0.083);
  // 안드로이드(360×640)는 폰 아래가 많이 잘려서(79%만 보인다) 조금 좁혀 화면이 더 보이게(아래 떠 있는 버튼 윗줄이 비치지 않을 만큼만)
  const phoneW = Math.round(W * (W < 400 ? 0.785 : 0.8));
  const bezel = Math.round(W * 0.022);
  const radius = Math.round(W * 0.095);
  const top = Math.round(H * 0.075 + cap * 1.28 * 2 + H * 0.045);
  if (hero) {
    // 첫 장: 남색 바탕, 왼쪽 위에 AI 가상 앵커 사진, 오른쪽 아래에 앵커 브리핑 플레이어 화면(앱을 쓰는 모습이 보이게)
    const pw = Math.round(W * 0.66), ph = Math.round(pw * 1.32);
    const fw = Math.round(W * 0.56), fb = Math.round(W * 0.02), fr = Math.round(W * 0.08);
    return `<!doctype html><html><head><meta charset="utf-8">${FONT}<style>
    *{box-sizing:border-box;margin:0}
    html,body{width:${W}px;height:${H}px;overflow:hidden}
    body{background:#1F2340;font-family:"Pretendard Variable",Pretendard,sans-serif;position:relative}
    h1{position:absolute;left:${pad}px;right:${pad}px;top:${Math.round(H * 0.075)}px;font-size:${cap}px;line-height:1.28;font-weight:900;letter-spacing:-0.045em;color:#fff;word-break:keep-all}
    h1 em{font-style:normal;color:#FFC23D}
    .ph{position:absolute;left:${pad}px;top:${top}px;width:${pw}px;height:${ph}px;border-radius:${Math.round(W * 0.06)}px;overflow:hidden;box-shadow:0 ${Math.round(W * 0.04)}px ${Math.round(W * 0.09)}px rgba(0,0,0,.35)}
    .ph img{width:100%;height:100%;object-fit:cover;object-position:46% 40%;display:block}
    .ph span{position:absolute;right:${Math.round(W * 0.035)}px;top:${Math.round(W * 0.03)}px;font-size:${Math.round(W * 0.03)}px;font-weight:650;color:rgba(255,255,255,.88);text-shadow:0 1px 3px rgba(0,0,0,.5)}
    .phone{position:absolute;right:${Math.round(pad * 0.7)}px;top:${top + Math.round(ph * 0.6)}px;width:${fw}px;padding:${fb}px;border-radius:${fr}px;background:#0E1024;box-shadow:0 ${Math.round(W * 0.04)}px ${Math.round(W * 0.1)}px rgba(0,0,0,.45)}
    .phone img{display:block;width:100%;border-radius:${fr - fb}px}
  </style></head><body><h1>${lines.join("<br>")}</h1><div class="ph"><img src="${photo(hero)}"><span>AI 가상 앵커</span></div><div class="phone"><img src="${src}"></div></body></html>`;
  }
  return `<!doctype html><html><head><meta charset="utf-8">${FONT}<style>
    *{box-sizing:border-box;margin:0}
    html,body{width:${W}px;height:${H}px;overflow:hidden}
    body{background:${dark ? "#151722" : "#FFC23D"};font-family:"Pretendard Variable",Pretendard,sans-serif;position:relative}
    h1{position:absolute;left:${pad}px;right:${pad}px;top:${Math.round(H * 0.075)}px;font-size:${cap}px;line-height:1.28;font-weight:900;letter-spacing:${EN ? "-0.02em;white-space:nowrap" : "-0.045em"};color:${dark ? "#FFC23D" : "#1F2340"};word-break:keep-all}
    .phone{position:absolute;left:50%;transform:translateX(-50%);top:${top}px;width:${phoneW}px;padding:${bezel}px;border-radius:${radius}px;background:${dark ? "#2A2E40" : "#1F2340"};box-shadow:0 ${Math.round(W * 0.04)}px ${Math.round(W * 0.09)}px rgba(31,35,64,${dark ? 0.6 : 0.28})}
    .phone img{display:block;width:100%;border-radius:${radius - bezel}px}
  </style></head><body><h1>${lines.join("<br>")}</h1><div class="phone"><img src="${src}"></div></body></html>`;
}

function featureHtml(shot) {
  if (EN) {
    return `<!doctype html><html><head><meta charset="utf-8">${FONT}<style>
    *{box-sizing:border-box;margin:0}
    html,body{width:1024px;height:500px;overflow:hidden}
    body{background:#FFC23D;font-family:"Pretendard Variable",Pretendard,sans-serif;position:relative;color:#1F2340}
    .icon{position:absolute;left:72px;top:96px;width:120px;height:120px;border-radius:28px;box-shadow:0 10px 24px rgba(31,35,64,.18)}
    h1{position:absolute;left:72px;top:236px;font-size:76px;font-weight:900;letter-spacing:-0.05em;line-height:1}
    p{position:absolute;left:72px;top:330px;width:470px;font-size:30px;font-weight:700;letter-spacing:-0.03em;line-height:1.35;word-break:keep-all}
    .phone{position:absolute;right:84px;top:58px;width:300px;padding:9px;border-radius:38px;background:#1F2340;transform:rotate(4deg);box-shadow:0 22px 48px rgba(31,35,64,.3)}
    .phone img{display:block;width:100%;border-radius:30px}
  </style></head><body><img class="icon" src="${icon}"><h1>Maengo</h1><p>Korean news on your topics, summarized and read aloud</p><div class="phone"><img src="${shot}"></div></body></html>`;
  }
  // 2026-12-07: 남색 바탕, 왼쪽에 아이콘·맹고·대표 문장, 오른쪽에 AI 가상 앵커 두 사람(로그인 화면 사진)
  return `<!doctype html><html><head><meta charset="utf-8">${FONT}<style>
    *{box-sizing:border-box;margin:0}
    html,body{width:1024px;height:500px;overflow:hidden}
    body{background:#1F2340;font-family:"Pretendard Variable",Pretendard,sans-serif;position:relative;color:#fff}
    .brand{position:absolute;left:68px;top:92px;display:flex;align-items:center;gap:20px}
    .brand img{width:92px;height:92px;border-radius:22px}
    .brand b{font-size:60px;font-weight:900;letter-spacing:-0.05em}
    h1{position:absolute;left:68px;top:226px;font-size:52px;font-weight:900;letter-spacing:-0.045em;line-height:1.25}
    h1 em{font-style:normal;color:#FFC23D}
    .duo{position:absolute;right:56px;top:56px;display:flex;gap:16px}
    .duo div{position:relative;width:196px;height:388px;border-radius:26px;overflow:hidden;box-shadow:0 18px 40px rgba(0,0,0,.35)}
    .duo img{width:100%;height:100%;object-fit:cover;display:block}
    .duo span{position:absolute;right:14px;top:12px;font-size:15px;font-weight:650;color:rgba(255,255,255,.88);text-shadow:0 1px 3px rgba(0,0,0,.5)}
  </style></head><body><div class="brand"><img src="${icon}"><b>맹고</b></div><h1>오늘의 경제 뉴스,<br><em>앵커</em>가 브리핑해요</h1>
  <div class="duo"><div><img src="${photo("anchor-female.webp")}" style="object-position:46% 50%"><span>AI 가상 앵커</span></div><div><img src="${photo("anchor-male.webp")}" style="object-position:56% 50%"><span>AI 가상 앵커</span></div></div></body></html>`;
}

const browser = await chromium.launch({ channel: "chrome" });
async function render(html, w, h, scale, path) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
  await page.setContent(html, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  await page.screenshot({ path });
  await page.close();
  console.log("made", path);
}

for (const [platform, W, H] of EN ? [["android", 360, 640]] : [["ios", 430, 932], ["android", 360, 640]]) {
  for (const [i, s] of SLIDES.entries()) {
    await render(slideHtml({ ...s, src: img(`${rawDir}/${platform}-${s.raw}.png`) }, W, H), W, H, 3, `${outDir}/${platform}-${i + 1}-${s.raw}.png`);
  }
}
await render(featureHtml(EN ? img(`${rawDir}/android-today.png`) : null), 1024, 500, 1, `${outDir}/play-feature-1024x500.png`);
await browser.close();

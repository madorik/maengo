// 2027-01-02 스토어·소개 페이지 원본 캡처. node raw7.mjs <outDir> <ios|android> <시각 ISO|now> <찍을 것,…>
// 로컬 개발 서버(:3100, ~/.maengo/shots/dev.sh, AI 꺼짐)를 같은 시각(FAKE_NOW·DEV_BRIEFING_SLOT)으로 켜 둔다.
// 자료는 운영의 공통 브리핑(2026-12-30 출근길·퇴근길)·증시·일정을 로컬 DB에 잠깐 넣은 것(README '2027-01-02'). 음성은 부르지 않고 소리 없는 파일로 바꿔 튼다
import { createRequire } from "node:module";
const { chromium } = createRequire(`${process.env.HOME}/.maengo/pw/`)("playwright-core");
const [outDir, platform, at, names] = process.argv.slice(2);
const B = "http://localhost:3100/maengo";
const [W, H] = platform === "ios" ? [393, 852] : [360, 800];
const UA = {
  ios: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MaengoApp/1.4.5 (ios)",
  android: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36 MaengoApp/1.4.5 (android)",
}[platform];
// 소리 없는 3분짜리 음성
const RATE = 8000, SEC = 170;
const wav = Buffer.alloc(44 + RATE * SEC, 128);
wav.write("RIFF", 0); wav.writeUInt32LE(36 + RATE * SEC, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(RATE, 24); wav.writeUInt32LE(RATE, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write("data", 36); wav.writeUInt32LE(RATE * SEC, 40);

const browser = await chromium.launch({ channel: "chrome", args: ["--autoplay-policy=no-user-gesture-required", "--mute-audio"] });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, colorScheme: "light", locale: "ko-KR", timezoneId: "Asia/Seoul", userAgent: UA });
await ctx.addInitScript((iso) => {
  localStorage.setItem("maengo_terms_seen", "2026-11-01");
  localStorage.setItem("maengo_feature_tour_seen", "1");
  if (iso === "now") return;
  const R = Date, off = R.parse(iso) - R.now();
  class D extends R { constructor(...a) { if (a.length) super(...a); else super(R.now() + off); } static now() { return R.now() + off; } }
  globalThis.Date = D;
}, at);
await ctx.route(/anchor-audio|anchor-preview|deep-audio|urgent\/audio|bridge|\/wait/, async (r) => {
  const m = /bytes=(\d+)-(\d*)/.exec(r.request().headers().range ?? "");
  const from = m ? Number(m[1]) : 0, to = m && m[2] ? Number(m[2]) : wav.length - 1;
  await r.fulfill({ status: m ? 206 : 200, headers: { "content-type": "audio/wav", "accept-ranges": "bytes", "content-length": String(to - from + 1), ...(m ? { "content-range": `bytes ${from}-${to}/${wav.length}` } : {}) }, body: wav.subarray(from, to + 1) });
});
await ctx.addCookies([{ name: "maengo_session", value: process.env.LOCAL_SESSION, url: "http://localhost:3100" }]);
const page = await ctx.newPage();
page.on("pageerror", (e) => /Firebase/.test(String(e)) || console.log("  화면 오류", String(e).slice(0, 200)));
page.setDefaultTimeout(8000);
setTimeout(() => { console.log("시간 초과"); process.exit(1); }, 50000);
/** 이름이 맞는 단추를 누른다(화면 밖·덮인 것도) */
const tap = (re) => page.evaluate((src) => { const x = [...document.querySelectorAll("button")].find((e) => new RegExp(src).test(`${e.getAttribute("aria-label") ?? ""}|${e.innerText.replace(/\\s+/g, " ")}`)); x?.click(); return x ? "누름" : "없음"; }, re);
const HIDE = "nextjs-portal{display:none!important} *{caret-color:transparent!important}";
async function go(path) {
  await page.goto(B + path, { waitUntil: "load", timeout: 40000 });
  await page.waitForLoadState("networkidle", { timeout: 6000 }).catch(() => {});
  await page.addStyleTag({ content: HIDE });
  await page.waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout: 6000 }).catch(() => {});
  await page.waitForTimeout(1200);
}
const save = async (name) => { await page.evaluate(() => document.activeElement?.blur()); await page.waitForTimeout(150); await page.screenshot({ path: `${outDir}/${platform}-${name}.png` }); console.log("찍음", platform, name, page.url().replace(B, "")); };
// '앵커가 읽어 드릴까요?' 띠가 아래를 덮는다: 듣는 그림이 아니면 접는다
const quiet = async () => { await page.evaluate(() => { const y = [...document.querySelectorAll("button")].find((e) => /네, 알려주세요/.test(e.innerText)); const box = y?.parentElement; [...(box?.querySelectorAll("button") ?? [])].at(-1)?.click(); }); await page.waitForTimeout(600);
  const no = page.getByRole("button", { name: "괜찮아요" }); if (await no.count()) { await no.first().click(); await page.waitForTimeout(700); } };
/** 제목이 머리말 바로 아래 오게 내린다(언론사 사진이 있는 첫 칸을 지난다) */
const under = async (text, gap = 20) => {
  await page.evaluate(([t, g]) => {
    const h = [...document.querySelectorAll("h2,h3")].find((e) => e.textContent.trim().startsWith(t));
    const bar = document.querySelector("header")?.getBoundingClientRect().height ?? 56;
    scrollTo(0, h.getBoundingClientRect().top + scrollY - bar - g);
  }, [text, gap]);
  await page.waitForTimeout(700);
};
const SHOTS = {
  today: async () => { await go("/today"); await quiet(); await under("국내 증시 예상"); await save("today"); },
  top: async () => { await go("/today"); await quiet(); await save("top"); },
  player: async () => {
    await go("/today");
    // 권유 띠의 '네, 들을게요'(없으면 아래 바의 재생) → 플레이어 창 열기
    if ((await tap("네, 들을게요")) === "없음") await tap("앵커 브리핑 재생");
    await page.waitForTimeout(2500);
    console.log("창", await tap("플레이어 창 열기")); await page.waitForTimeout(1500);
    // 셋째 문단쯤으로(읽는 문단에 표시)
    for (let i = 0; i < Number(process.env.NEXT ?? 0); i++) { await tap("다음 이슈"); await page.waitForTimeout(500); }
    await page.waitForTimeout(1500);
    await save("player");
  },
  issue: async () => { await go("/today"); await page.waitForTimeout(1500); await quiet(); console.log("이슈", await tap(process.env.ISSUE ?? "코스피 5200선 회복")); await page.waitForTimeout(2500); // 관련 기사의 언론사 사진은 스토어 그림에 쓰지 않는다: 작은 사진 칸만 감춘다
    await page.evaluate(() => { for (const i of document.images) { const r = i.getBoundingClientRect(); if (r.width > 40 && r.width < 90 && r.top > 400 && r.top < innerHeight) i.parentElement.style.display = "none"; } }); await save("issue"); },
  player2: async () => { await SHOTS.player(); },
  alerts: async () => { await go("/notifications"); await quiet(); await save("alerts"); },
  report: async () => { await go("/report"); await quiet(); await save("report"); await page.screenshot({ path: `${outDir}/${platform}-report-full.png`, fullPage: true }); },
  market: async () => { await go("/market"); await quiet(); await save("market"); await page.screenshot({ path: `${outDir}/${platform}-market-full.png`, fullPage: true }); },
};
for (const n of names.split(",")) await SHOTS[n]();
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 1500))]);
process.exit(0);

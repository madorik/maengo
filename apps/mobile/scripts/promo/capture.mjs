// 홍보 영상(2026-11-26 판)용 실제 앱 화면. 로컬 개발 서버(:3000, PORT로 바꿈, 로컬 DB 데모 계정, Premium). node capture.mjs [outDir]
// 393×852 @3x(아이폰 화면 비율). 읽은 소식 흐림은 찍을 때만 끈다. 위치(CSS px)는 raw/meta.json에.
import { chromium } from "playwright-core";
import { writeFileSync } from "node:fs";
const outDir = process.argv[2] || "raw";
const PORT = process.env.PORT || "3000";
const BASE = `http://localhost:${PORT}/maengo`;
const W = 393, H = 852, SCALE = 3;
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MaengoApp/1.3.6 (ios)";
const CSS = `nextjs-portal{display:none!important}
li[data-cluster] p.text-faint{color:var(--color-mango-deep)!important}
li[data-cluster] h3.text-faint{color:var(--color-ink)!important}
li[data-cluster] .opacity-55{opacity:1!important}
[aria-label^="플레이어 펼치기"]{visibility:hidden!important}`;
const meta = {};
const audio = new Set();
const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: SCALE, isMobile: true, hasTouch: true, colorScheme: "light", locale: "ko-KR", userAgent: UA });
await ctx.addInitScript(() => { localStorage.setItem("maengo_terms_seen", "2026-11-01"); localStorage.setItem("maengo_feature_tour_seen", "1"); });
await ctx.addCookies([{ name: "maengo_listen_collapsed", value: "1", url: `http://localhost:${PORT}` }]);
const page = await ctx.newPage();
page.on("response", (r) => { const ct = r.headers()["content-type"] || ""; if (ct.startsWith("audio/") || /\.(mp3|wav|ogg|m4a)(\?|$)/.test(r.url())) audio.add(r.url()); });
await page.goto(`${BASE}/login`, { waitUntil: "load" });
await page.getByRole("button", { name: /데모/ }).first().click();
await page.waitForURL(/\/(today|onboarding)/, { timeout: 60000 });

async function settle(ms = 2500) {
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  await page.addStyleTag({ content: CSS });
  await page.waitForTimeout(ms);
}
async function shot(name, opts = {}) {
  await page.addStyleTag({ content: CSS });
  await page.screenshot({ path: `${outDir}/${name}.png`, ...opts });
  console.log("shot", name, page.url());
}
async function rect(locator, key) {
  const b = await locator.first().boundingBox().catch(() => null);
  const sy = await page.evaluate(() => window.scrollY);
  if (b) meta[key] = { x: b.x, y: b.y + sy, w: b.width, h: b.height };
  console.log("rect", key, meta[key]);
}

// 리포트를 먼저 열어 오늘 화면의 '리포트가 나왔어요' 카드를 거둔다
await page.goto(`${BASE}/report`, { waitUntil: "load" });
await settle(4000);
await shot("report-full", { fullPage: true });
meta.reportHeight = await page.evaluate(() => document.documentElement.scrollHeight);

// 오늘(맨 위, 전체)
await page.goto(`${BASE}/today`, { waitUntil: "load" });
await settle(4000);
await page.evaluate(() => window.scrollTo(0, 0));
await shot("today");
await shot("today-full", { fullPage: true });
meta.todayHeight = await page.evaluate(() => document.documentElement.scrollHeight);
await rect(page.locator("header"), "header");
await rect(page.locator('[data-tour="listen-all"]'), "listenAll");
await rect(page.locator('[aria-label="오늘의 흐름 카드"]'), "flowCard");
await rect(page.locator("li[data-cluster]"), "firstItem");
await rect(page.getByText(/언론 \d+곳/), "outlets");
await rect(page.locator("main h1, main h2").first(), "headline");

// 오늘의 흐름 카드 2·3번째(옆으로 넘긴 상태)
for (const k of [2, 3]) {
  const dot = page.getByRole("button", { name: `${k}번째 흐름` });
  if (await dot.count()) {
    await dot.first().click();
    await page.waitForTimeout(1200);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(400);
    await shot(`today-flow${k}`);
  }
}
const dot1 = page.getByRole("button", { name: "1번째 흐름" });
if (await dot1.count()) { await dot1.first().click(); await page.waitForTimeout(1000); }

// 오늘의 흐름 상세 시트
const flowAll = page.locator("section", { has: page.getByText("오늘의 흐름", { exact: true }) }).getByText("전체 보기").first();
if (await flowAll.count()) {
  await flowAll.click();
  await page.waitForTimeout(2500);
  await shot("flow-sheet");
  const dlg = page.getByRole("dialog").first();
  if (await dlg.count()) {
    await dlg.evaluate((el) => { const s = [el, ...el.querySelectorAll("*")].find((n) => n.scrollHeight > n.clientHeight + 40 && getComputedStyle(n).overflowY !== "visible"); if (s) s.scrollTop = 420; });
    await page.waitForTimeout(800);
    await shot("flow-sheet-2");
  }
  await page.keyboard.press("Escape");
  await page.waitForTimeout(1000);
}

// 듣는 중: 인사이트 옆 재생 원
await page.goto(`${BASE}/today`, { waitUntil: "load" });
await settle(3000);
await page.evaluate(() => window.scrollTo(0, 0));
await page.locator('[data-tour="listen-all"]').first().click();
for (let i = 0; i < 60; i++) {
  if (await page.evaluate(() => [...document.querySelectorAll("audio")].some((a) => !a.paused && a.currentTime > 0.3))) break;
  await page.waitForTimeout(500);
}
await page.waitForTimeout(1500);
await page.evaluate(() => window.scrollTo(0, 0));
await shot("today-playing");
meta.audioSrc = await page.evaluate(() => [...document.querySelectorAll("audio")].map((a) => a.currentSrc || a.src).filter(Boolean));
// 플레이어 펼친 모습
const unfold = page.getByRole("button", { name: /플레이어 펼치기/ });
if (await unfold.count()) { await unfold.first().click(); await page.waitForTimeout(1500); await shot("today-playing-bar"); }
await page.evaluate(() => document.querySelectorAll("audio").forEach((a) => a.pause()));

// 글 화면(첫 소식)
const href = await page.locator("li[data-cluster] a[href*='/article/']").first().getAttribute("href");
await page.goto(`http://localhost:${PORT}${href}`, { waitUntil: "load" });
await settle(3000);
await shot("article");
await shot("article-full", { fullPage: true });
meta.articleHeight = await page.evaluate(() => document.documentElement.scrollHeight);

meta.audio = [...audio];
writeFileSync(`${outDir}/meta.json`, JSON.stringify({ viewport: { W, H, SCALE }, ...meta }, null, 2));
await browser.close();

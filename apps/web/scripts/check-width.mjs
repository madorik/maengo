// 좁은 폰에서 화면이 옆으로 밀리는지 주요 화면을 열어 본다(2026-12-27 서비스 점검: 증시 화면이 폭 320에서 옆으로 밀렸는데 아무도 몰랐다).
// 화면을 고친 배포 전에 한 번: 개발 서버(3300)를 띄우고 pnpm --filter @maengo/web check:width
// 로그인 화면은 MAENGO_SESSION=<로컬 DB 세션 토큰>을 주면 본다. 없으면 로그인 없이 열리는 화면만. 운영 주소로는 돌리지 않는다.
// 같은 김에 화면을 여는 동안 난 오류(콘솔 오류, 화면 스크립트 오류, 서버 5xx, 안 뜬 그림)도 적는다(2026-12-27 점검: 폭만 보면 화면이 떠도 속에서 난 오류를 모른다).
// 몇 화면만 볼 땐 PATHS=/market,/today. 밀린 화면이 있으면 넘친 칸을 적고 1로 끝난다. 브라우저는 저장소에 넣지 않고 PLAYWRIGHT(기본 ~/.maengo/pw)의 playwright-core와 설치된 크롬을 쓴다
import { homedir } from "node:os";
import { join } from "node:path";

const BASE = process.env.BASE ?? "http://localhost:3300/maengo";
if (!/^https?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(BASE)) throw new Error("로컬 주소에서만 돌린다");
const WIDTHS = [320, 344, 360, 393];
const OPEN = ["/", "/login", "/try", "/premium", "/contact", "/privacy", "/terms"];
const only = process.env.PATHS?.split(",");
const MEMBER = ["/today", "/market", "/market/kospi", "/market/sp500", "/report", "/library", "/listen", "/playlist", "/keywords", "/notifications", "/settings", "/premium"];
const token = process.env.MAENGO_SESSION?.trim();

const { chromium } = await import(join(process.env.PLAYWRIGHT ?? join(homedir(), ".maengo/pw"), "node_modules/playwright-core/index.mjs"));
const browser = await chromium.launch({ channel: "chrome" });
const bad = [];
/** 화면별 오류 → 난 폭들 */
const broken = new Map();
/** 개발 서버에서만 나거나 바깥 탓이라 세지 않는 것(실시간 새로 고침, 광고·분석 막힘, 앱 이름표만 달아 네이티브 알림이 없는 것) */
const QUIET = /No Firebase App|webpack-hmr|\[HMR\]|Fast Refresh|ERR_BLOCKED_BY_CLIENT|googletagmanager|google-analytics/;
let seen = 0;
const contexts = [];
/** 폭마다 창 하나. 화면은 아래에서 여섯씩 같이 연다 */
const prepare = async (width, paths, member) => {
  const ctx = await browser.newContext({
    viewport: { width, height: 780 },
    isMobile: true,
    hasTouch: true,
    locale: "ko-KR",
    ...(member ? { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MaengoApp/1.4.5 (ios)" } : {}),
  });
  await ctx.addInitScript(() => localStorage.setItem("maengo_feature_tour_seen", "1"));
  if (member) {
    const url = new URL(BASE).origin;
    await ctx.addCookies([{ name: "maengo_session", value: token, url }, { name: "maengo_signed_in", value: "1", url }]);
  }
  contexts.push(ctx);
  return paths.filter((p) => !only || only.includes(p)).map((path) => async () => {
    const page = await ctx.newPage();
    const errors = new Set();
    page.on("pageerror", (e) => !QUIET.test(String(e?.message)) && errors.add(`스크립트 오류 ${String(e?.message ?? e).split("\n")[0].slice(0, 160)}`));
    page.on("console", (m) => { if (m.type() === "error" && !QUIET.test(m.text())) errors.add(`콘솔 오류 ${m.text().replace(/\s+/g, " ").slice(0, 200)}`); });
    page.on("response", (r) => { if (r.status() >= 500) errors.add(`서버 ${r.status()} ${new URL(r.url()).pathname}`); });
    const res = await page.goto(BASE + (path === "/" ? "" : path), { waitUntil: "load", timeout: 60_000 });
    await page.waitForTimeout(800);
    const got = await page.evaluate((w) => {
      // 스스로 옆으로 넘기는 칸(가로 목록) 안의 것은 넘쳐도 된다
      const scrolls = (e) => { for (let p = e.parentElement; p; p = p.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX) && p !== document.body && p !== document.documentElement) return true; return false; };
      const over = [...document.querySelectorAll("body *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > w + 1 && !scrolls(e); });
      return { width: document.documentElement.scrollWidth, at: location.pathname, over: over.slice(0, 5).map((e) => `${e.tagName.toLowerCase()} '${(e.textContent ?? "").trim().slice(0, 30)}' 오른쪽 끝 ${Math.round(e.getBoundingClientRect().right)}`) };
    }, width);
    seen++;
    if ((res?.status() ?? 0) >= 400) bad.push(`${width} ${path}: HTTP ${res.status()}`);
    // 로그인 화면으로 넘어갔으면 보려던 화면을 못 본 것이다(토큰이 틀렸거나 끝남)
    else if (member && /\/login$/.test(got.at)) bad.push(`${width} ${path}: 로그인이 안 돼 못 봄(MAENGO_SESSION 확인)`);
    else if (got.width > width) bad.push(`${width} ${path}: 화면 너비 ${got.width}\n    ${got.over.join("\n    ")}`);
    for (const img of await page.evaluate(() => [...document.images].filter((i) => i.complete && !i.naturalWidth && i.getBoundingClientRect().width > 0 && i.currentSrc).map((i) => i.currentSrc.slice(0, 120)))) errors.add(`안 뜬 그림 ${img}`);
    for (const e of errors) broken.set(`${path}: ${e}`, [...(broken.get(`${path}: ${e}`) ?? []), width]);
    await page.close();
  });
};
const jobs = (await Promise.all(WIDTHS.flatMap((w) => [prepare(w, OPEN, false), ...(token ? [prepare(w, MEMBER, true)] : [])]))).flat();
await Promise.all(Array.from({ length: 6 }, async () => { for (let job = jobs.shift(); job; job = jobs.shift()) await job(); }));
await Promise.all(contexts.map((c) => c.close()));
await browser.close();
console.log(`${seen}개 화면 확인${token ? "" : "(로그인 화면은 안 봄, MAENGO_SESSION 없음)"}: ${bad.length ? `문제 ${bad.length}곳` : "모두 폭 안에 들어옴"}`);
for (const b of bad) console.log(`- ${b}`);
if (broken.size) console.log(`오류 ${broken.size}가지`);
for (const [e, widths] of broken) console.log(`- ${e} (폭 ${[...new Set(widths)].sort((a, b) => a - b).join("·")})`);
process.exit(bad.length || broken.size ? 1 : 0);

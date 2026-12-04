// 아이콘·스플래시 원본 PNG를 만든다. 아이콘은 "소리 막대 망고"(2026-11-25 사용자 결정: 웃는 망고 캐릭터가 너무 가벼워 보인다 →
// 남색 바탕에 음성 막대로 그린 주황 망고). apps/web/app/icon.svg·components/MangoIcon.tsx와 같은 그림이다. 스플래시는 남색 바탕에 같은 모양.
// 만든 PNG로 `npx @capacitor/assets@3.0.5 generate --ios --android`가 iOS·안드로이드 크기별 파일을 만든다(APP_PLAN.md 참고).
// 안드로이드 12+ 스플래시 아이콘(res/drawable-*/splash_icon.png), 웹 apple-icon.png, iOS 위젯 머리 아이콘(Mango.imageset)은 이 스크립트가 바로 넣는다.
// 로딩 화면 F(2026-12-03 사용자, 시안 캔버스 '맹고 로딩 화면 시안' 마지막 안): 로딩 내내 지금처럼 막대가 차례로 솟고 잎이 내려앉기를 2초마다 되풀이,
// '맹고'와 대표 문구 두 줄('오늘 경제 핵심 요약' / '출퇴근길 듣기')은 표시 바로 아래. 시스템 로딩 화면은 남색 바탕만 두고(안드로이드 12+는 이름 그림을
// 맨 아래에만 둘 수 있고 iOS는 그림 한 장뿐이라), 앱이 그 위에 직접 그린다(안드로이드 LaunchCoverView.java, iOS LaunchCover.swift).
// 이 스크립트는 그 화면의 글 그림(launch_text, LaunchText)과 iOS 실행 그림(Splash.imageset: 남색 + 글, 막대는 앱이 솟게 그리므로 없음)을 만든다.
// 배치는 852pt 높이 화면 기준(LAUNCH). 세 곳(이 파일·LaunchCoverView.java·LaunchCover.swift)의 숫자가 같아야 실행 그림에서 앱 화면으로 튀지 않는다.
//   node scripts/render-assets.mjs            모두
//   node scripts/render-assets.mjs --splash   로딩 화면 그림만
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import sharp from "sharp";

const NAVY = "#1B1F3B";
const ORANGE = "#FFAA00";
const LEAF = "#FFD27A";

// 막대 다섯 개(망고 몸)와 잎. 좌표는 icon.svg와 같은 120×120
const MARK = [
  [25, 58.5, 28],
  [40, 44.5, 54],
  [55, 37.5, 66],
  [70, 42.5, 56],
  [85, 56.5, 30],
]
  .map(([x, y, h]) => `<rect x="${x}" y="${y}" width="10" height="${h}" rx="5" fill="${ORANGE}"/>`)
  .join("")
  .concat(`<path d="M64 32.5 C67 21.5 78 16.5 90 18.5 C87 29.5 76 34.5 64 32.5 Z" fill="${LEAF}"/>`);

/** 바탕까지 꽉 찬 아이콘(모서리는 각지게, 둥근 마스크는 OS가 씌운다) */
const iconSvg = (size) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 120 120"><rect width="120" height="120" fill="${NAVY}"/>${MARK}</svg>`;

// 그림의 가운데와 가장 먼 점(잎 끝)까지의 거리. 스플래시는 이 원이 안드로이드 12+ 마스크 원(300칸에서 반지름 97) 안에 들게 줄인다
const CX = 60;
const CY = 61;
const R = 52;
const SPLASH_MARK = `<g transform="translate(150 150) scale(${97 / R}) translate(${-CX} ${-CY})">${MARK}</g>`;

const files = {
  // iOS·옛 안드로이드 아이콘: 꽉 찬 사각형(투명 모서리 없이)
  "icon-only": iconSvg(1024),
  // 안드로이드 적응형 아이콘 바탕
  "icon-background": `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 120 120"><rect width="120" height="120" fill="${NAVY}"/></svg>`,
  // 적응형 아이콘 앞면. @capacitor/assets가 두 층 모두 16.7% 안쪽으로 넣어서(inset) 이 그림 전체가 보이는 72dp가 된다.
  // 런처가 원으로 자르면 내접원만 남으므로 잎 끝까지 원 안에 여유 있게 들도록 0.92배로 줄인다
  "icon-foreground": `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 120 120"><g transform="translate(60 60) scale(0.92) translate(-60 -60)">${MARK}</g></svg>`,
  // 스플래시(2732, iOS·안드로이드 11 이하): 화면을 채우도록 가운데가 잘려 보인다. 393pt 폭 아이폰에서
  // 안드로이드 12+와 같은 크기(300칸 = 288dp)가 되게 300칸을 923px로 둔다(높이 852pt에 맞춰 보이는 폭 = 2732×393/852)
  splash: `<svg xmlns="http://www.w3.org/2000/svg" width="2732" height="2732" viewBox="0 0 2732 2732"><rect width="2732" height="2732" fill="${NAVY}"/><g transform="translate(904.5 904.5) scale(${923 / 300})">${SPLASH_MARK}</g></svg>`,
};

const SPLASH_ONLY = process.argv.includes("--splash");

// ---------- 로딩 화면 F: 표시 아래 이름·대표 문구 ----------
// 글자는 웹과 같은 Pretendard(apps/web/assets/fonts, 굵은 두 가지만 있다)
const FONTS = resolve("../web/assets/fonts");
/** 852pt 높이 화면 기준 배치(pt). 화면에선 높이/852배로 늘리고 줄인다. 무리 가운데는 높이의 48% */
// 표시(104칸)는 화면 정가운데, 크기는 안드로이드 12+ 시스템 아이콘 안 표시와 같은 186.24(= 104 × 0.96 × 97/52). 앱이 켜지는 동안 시스템이 가운데에만
// 아이콘을 그릴 수 있어서 같은 자리에서 앱이 이어받게 했다(시안은 무리 전체를 48%에 뒀다). 글은 표시 아래 GAP
// GROUP_MID·GROUP_Y: 보이는 무리(잎 끝 ~ 문구 끝)의 가운데를 화면 높이 48%에(2026-12-04 사용자 '아이콘이랑 설명글이 너무 밑에 있어', 예전엔 표시가 정가운데)
const LAUNCH = { REF_H: 852, STAGE: 186.24, GAP: 39, TEXT_W: 280, TEXT_H: 113, NAME_PX: 39, NAME_LH: 43, TAG_GAP: 13, TAG_PX: 19, TAG_LH: 28.5, GROUP_MID: 177.2, GROUP_Y: 0.48 };
const NAME = "맹고";
const TAGS = ["오늘 경제 핵심 요약", "출퇴근길 듣기"];
/** 글 한 줄을 투명 바탕 PNG로(글자 높이만큼 딱 맞게 잘린다). spacing은 글자 사이(em) */
async function textLine(text, { weight, px, alpha = 1, spacing = 0 }) {
  const file = weight === "black" ? "Pretendard-Black.otf" : "Pretendard-Bold.otf";
  const family = weight === "black" ? "Pretendard Black" : "Pretendard Bold";
  const markup = `<span foreground="#FFFFFF" alpha="${Math.round(alpha * 100)}%" letter_spacing="${Math.round(spacing * px * 1024)}">${text}</span>`;
  const { data, info } = await sharp({ text: { text: markup, font: `${family} ${px}px`, fontfile: `${FONTS}/${file}`, rgba: true, dpi: 72 } })
    .png()
    .toBuffer({ resolveWithObject: true });
  return { input: data, width: info.width, height: info.height };
}
/** 글 묶음(TEXT_W×TEXT_H pt를 k배): 이름(흰색), 아래 두 줄 대표 문구(66% 흰색), 모두 가운데. 줄마다 줄 상자 가운데에 놓는다 */
async function launchText(k) {
  const W = Math.round(LAUNCH.TEXT_W * k);
  const H = Math.round(LAUNCH.TEXT_H * k);
  const name = await textLine(NAME, { weight: "black", px: Math.round(LAUNCH.NAME_PX * k), spacing: -0.05 });
  const tags = await Promise.all(TAGS.map((t) => textLine(t, { weight: "bold", px: Math.round(LAUNCH.TAG_PX * k), alpha: 0.66, spacing: -0.02 })));
  const boxes = [
    { img: name, top: 0, h: LAUNCH.NAME_LH },
    ...tags.map((img, i) => ({ img, top: LAUNCH.NAME_LH + LAUNCH.TAG_GAP + i * LAUNCH.TAG_LH, h: LAUNCH.TAG_LH })),
  ];
  return sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(boxes.map(({ img, top, h }) => ({ input: img.input, left: Math.round((W - img.width) / 2), top: Math.round(top * k + (h * k - img.height) / 2) })))
    .png()
    .toBuffer();
}

// iOS 실행 그림 2732(LaunchScreen.storyboard가 화면을 꽉 채우게 늘린다 = 높이 852pt 화면에서 1pt = 2732/852px):
// 남색 바탕에 가운데 다 솟은 표시와 아래 글 묶음, 앱 화면(LaunchCover.swift)의 첫 모습과 같은 자리
const PT = 2732 / LAUNCH.REF_H;
const stagePx = LAUNCH.STAGE * PT;
const stageTop = (LAUNCH.REF_H * LAUNCH.GROUP_Y - LAUNCH.GROUP_MID) * PT;
const markSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="2732" height="2732" viewBox="0 0 2732 2732"><rect width="2732" height="2732" fill="${NAVY}"/><g transform="translate(${1366 - stagePx / 2} ${stageTop}) scale(${stagePx / 104}) translate(-8 -9)">${MARK}</g></svg>`;
const textPng = await launchText(PT);
const textMeta = await sharp(textPng).metadata();
const splashPng = await sharp(Buffer.from(markSvg))
  .composite([{ input: textPng, left: Math.round((2732 - textMeta.width) / 2), top: Math.round(stageTop + stagePx + LAUNCH.GAP * PT) }])
  .png()
  .toBuffer();
for (const [name, body] of Object.entries(files)) {
  if (SPLASH_ONLY && name !== "splash") continue;
  if (name === "splash") await sharp(splashPng).toFile("assets/splash.png");
  else await sharp(Buffer.from(body)).png().toFile(`assets/${name}.png`);
  console.log(`assets/${name}.png`);
}
for (const k of [1, 2, 3]) {
  const out = `ios/App/App/Assets.xcassets/Splash.imageset/Default@${k}x~universal~anyany.png`;
  await sharp(splashPng).toFile(out);
  console.log(out);
}
// 앱이 그리는 로딩 화면의 글 그림: iOS LaunchText(@2x·@3x), 안드로이드 drawable-nodpi/launch_text.png(4배, 앱이 화면에 맞춰 줄인다)
mkdirSync("ios/App/App/Assets.xcassets/LaunchText.imageset", { recursive: true });
for (const k of [2, 3]) {
  const out = `ios/App/App/Assets.xcassets/LaunchText.imageset/LaunchText@${k}x.png`;
  await sharp(await launchText(k)).toFile(out);
  console.log(out);
}
(await import("node:fs")).writeFileSync(
  "ios/App/App/Assets.xcassets/LaunchText.imageset/Contents.json",
  JSON.stringify({ images: [{ idiom: "universal", scale: "1x" }, { idiom: "universal", filename: "LaunchText@2x.png", scale: "2x" }, { idiom: "universal", filename: "LaunchText@3x.png", scale: "3x" }], info: { author: "xcode", version: 1 } }, null, 2) + "\n",
);
mkdirSync("android/app/src/main/res/drawable-nodpi", { recursive: true });
await sharp(await launchText(4)).toFile("android/app/src/main/res/drawable-nodpi/launch_text.png");
console.log("android/app/src/main/res/drawable-nodpi/launch_text.png");
if (SPLASH_ONLY) process.exit(0);

// 안드로이드 12+ 스플래시 아이콘(styles.xml의 windowSplashScreenAnimatedIcon). @capacitor/assets가 만들지 않아 여기서 밀도별로 넣는다
const DENSITY = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [d, k] of Object.entries(DENSITY)) {
  const size = 288 * k;
  const out = `android/app/src/main/res/drawable-${d}/splash_icon.png`;
  mkdirSync(dirname(out), { recursive: true });
  await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 300 300">${SPLASH_MARK}</svg>`)).png().toFile(out);
  console.log(out);
}

// 웹 apple-icon.png(180, 모서리 없이 — iOS가 둥글게 자른다)와 iOS 위젯 머리 아이콘(20pt, 위젯이 둥글게 자른다)
for (const [out, size] of [
  ["../web/app/apple-icon.png", 180],
  ["ios/App/MaengoWidget/Assets.xcassets/Mango.imageset/Mango@2x.png", 40],
  ["ios/App/MaengoWidget/Assets.xcassets/Mango.imageset/Mango@3x.png", 60],
]) {
  await sharp(Buffer.from(iconSvg(size))).png().toFile(out);
  console.log(out);
}

// 아이콘·스플래시 원본 PNG를 만든다. 아이콘은 "소리 막대 망고"(2026-11-25 사용자 결정: 웃는 망고 캐릭터가 너무 가벼워 보인다 →
// 남색 바탕에 음성 막대로 그린 주황 망고). apps/web/app/icon.svg·components/MangoIcon.tsx와 같은 그림이다. 스플래시는 남색 바탕에 같은 모양.
// 만든 PNG로 `npx @capacitor/assets@3.0.5 generate --ios --android`가 iOS·안드로이드 크기별 파일을 만든다(APP_PLAN.md 참고).
// 안드로이드 12+ 스플래시 아이콘(res/drawable-*/splash_icon.png), 웹 apple-icon.png, iOS 위젯 머리 아이콘(Mango.imageset)은 이 스크립트가 바로 넣는다.
// 로딩 화면 E(2026-12-01 사용자 '로딩 E에 밑에다가 텍스트 추가'): 스플래시 아래에 '맹고'와 '오늘 경제 핵심 요약, 출퇴근길 듣기'.
// 스플래시 그림(iOS Splash.imageset, 안드로이드 11 이하 drawable*/splash.png)과 안드로이드 12+ 아래 글 그림(splash_branding.png)도 이 스크립트가 바로 넣는다
// (@capacitor/assets를 다시 돌리면 아이콘까지 새로 만들어지니 스플래시만 바꿀 때는 --splash).
// 막대가 솟고 잎이 내려앉는 안드로이드 12+ 움직이는 아이콘은 손으로 쓴 res/drawable/splash_icon_anim.xml(values-v31/styles.xml).
//   node scripts/render-assets.mjs            모두
//   node scripts/render-assets.mjs --splash   스플래시·아래 글 그림만
import { mkdirSync, readdirSync } from "node:fs";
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

// ---------- 로딩 화면 E: 아래 이름·대표 문구 ----------
// 글자는 웹과 같은 Pretendard(apps/web/assets/fonts, 굵은 두 가지만 있다). 시안(캔버스 '로딩 E')의 852pt 높이 화면 기준 크기를 픽셀로 옮긴다
const FONTS = resolve("../web/assets/fonts");
const TITLE = "맹고";
const TAGLINE = "오늘 경제 핵심 요약, 출퇴근길 듣기";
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
/** 이름(굵게)과 대표 문구(62% 흰색)를 가운데 맞춰 쌓은 층. bottom: 대표 문구 글자 아래 끝 y */
async function brandLayers(width, bottom, titlePx, gap) {
  const t = await textLine(TITLE, { weight: "black", px: titlePx, spacing: -0.05 });
  const g = await textLine(TAGLINE, { weight: "bold", px: titlePx / 2, alpha: 0.62, spacing: -0.02 });
  const gTop = Math.round(bottom - g.height);
  const tTop = Math.round(gTop - gap - t.height);
  return [
    { input: t.input, left: Math.round((width - t.width) / 2), top: tTop },
    { input: g.input, left: Math.round((width - g.width) / 2), top: gTop },
  ];
}

// 스플래시 2732: 852pt 높이 화면에 맞춰 늘린 크기(1pt = 2732/852px). 이름 30pt, 대표 문구 15pt, 아래 여백 64pt(시안 로딩 E).
// 가운데가 잘려 보이므로(가로 화면은 아래 글이 잘린다) 글은 393pt 폭 아이폰에서 보이는 가운데 폭(1260px) 안에 든다
const PT = 2732 / 852;
const splashPng = await sharp(Buffer.from(files.splash))
  .composite(await brandLayers(2732, Math.round(2732 - 64 * PT - 12), Math.round(30 * PT), Math.round(15 * PT)))
  .png()
  .toBuffer();
for (const [name, body] of Object.entries(files)) {
  if (SPLASH_ONLY && name !== "splash") continue;
  if (name === "splash") await sharp(splashPng).toFile("assets/splash.png");
  else await sharp(Buffer.from(body)).png().toFile(`assets/${name}.png`);
  console.log(`assets/${name}.png`);
}

// iOS 실행 화면(LaunchScreen.storyboard가 Splash 그림을 화면에 꽉 채운다): 2732 세 장
for (const k of [1, 2, 3]) {
  const out = `ios/App/App/Assets.xcassets/Splash.imageset/Default@${k}x~universal~anyany.png`;
  await sharp(splashPng).toFile(out);
  console.log(out);
}
// 안드로이드 11 이하(android:background): 밀도·방향마다 있는 크기 그대로, 가운데를 채워 자른다
const RES = "android/app/src/main/res";
for (const dir of readdirSync(RES).filter((d) => d === "drawable" || d.startsWith("drawable-port-") || d.startsWith("drawable-land-"))) {
  const out = `${RES}/${dir}/splash.png`;
  let meta;
  try {
    meta = await sharp(out).metadata();
  } catch {
    continue;
  }
  await sharp(splashPng).resize(meta.width, meta.height, { fit: "cover", position: "centre" }).png().toFile(`${out}.tmp`);
  await sharp(`${out}.tmp`).toFile(out);
  (await import("node:fs")).rmSync(`${out}.tmp`);
  console.log(out, `${meta.width}×${meta.height}`);
}
// 안드로이드 12+ 아래 글 그림(android:windowSplashScreenBrandingImage, 200×80dp로 정해져 있다). 이름 26dp·문구 13dp
for (const [d, k] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
  const w = 200 * k;
  const h = 80 * k;
  const layers = await brandLayers(w, 0, Math.round(26 * k), Math.round(6 * k));
  // 두 줄 묶음을 세로 가운데로
  const top = Math.min(...layers.map((l) => l.top));
  const shift = Math.round((h - (0 - top)) / 2 - top);
  const out = `${RES}/drawable-${d}/splash_branding.png`;
  await sharp({ create: { width: w, height: h, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(layers.map((l) => ({ ...l, top: l.top + shift })))
    .png()
    .toFile(out);
  console.log(out);
}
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

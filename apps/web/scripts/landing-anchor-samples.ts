// 소개 페이지 첫 화면 '앵커 브리핑 들어 보기' 샘플(2026-12-07 사용자 '브리핑 여자, 남자꺼 하나씩 뽑아서 듣기 기능으로 추가해줘봐').
// 운영 앵커 브리핑(lib/server/anchor.ts synth)과 같은 엔진(Premium 목소리)·persona·앵커 말투로, 첫 화면 앵커 브리핑 화면(components/landing/app-anchor.webp)의
// 12월 7일 출근길 원고 앞 네 문단(lib/landing-anchor.ts)을 여자·남자 목소리로 한 번씩 읽는다. 사용자 브리핑으로 만든 음성은 그 사람 것이라 쓰지 않고 따로 만든다(Gemini 두 번, 몇 센트).
// 다시 만들 때(apps/web에서): npx tsx --conditions=react-server --env-file=.env.local scripts/landing-anchor-samples.ts
// → public/anchor-samples/anchor-f.mp3·anchor-m.mp3. 만든 뒤 두 파일 음량을 맞췄다(ffmpeg loudnorm I=-16, 24kHz 모노 48kbps)
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PERSONA, SEGMENT_TAIL_MS, withTrailingSilence } from "@maengo/core/audio";
import type { Voice } from "@maengo/core/types";
import { premiumTts } from "../lib/server/ai";
import { ANCHOR_STYLE } from "../lib/server/anchor";
import { LANDING_ANCHOR_SCRIPT } from "../lib/landing-anchor";
import { encodeMp3 } from "../lib/server/mp3";

const out = join(process.cwd(), "public/anchor-samples");
mkdirSync(out, { recursive: true });
for (const voice of ["f", "m"] as Voice[]) {
  const speech = await premiumTts.client.speak({ model: premiumTts.model, persona: PERSONA, voice, lines: LANDING_ANCHOR_SCRIPT.map((text) => ({ text })), styleExtra: ANCHOR_STYLE });
  if (speech.bitsPerSample !== 16) throw new Error("16비트 PCM만 MP3로 바꿀 수 있어요");
  const mp3 = encodeMp3(withTrailingSilence(speech.pcm, speech.sampleRate, 16, SEGMENT_TAIL_MS), speech.sampleRate);
  writeFileSync(join(out, `anchor-${voice}.mp3`), mp3);
  console.log(`${voice} ${premiumTts.id} ${premiumTts.model} ${(speech.durationMs / 1000).toFixed(1)}초 ${(mp3.length / 1024).toFixed(0)}KB`);
}

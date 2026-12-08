// 설정 > 듣기 미리 듣기 샘플과 음성을 만드는 동안 트는 안내(MP3)를 기본 음성(Chirp, Free)과 Premium 음성(Gemini)으로 하나씩 만든다. 이미 있는 파일은 건너뛴다.
// 안내 뒤에는 띵 소리를 붙인다(wait-chime.ts). 안내는 Free 것(wait-*.mp3)도 Premium 목소리로 만든다(2026-12-01, lib/player/labels.ts waitStages).
// 실행(apps/web에서): node --conditions=react-server --env-file=.env.local --import tsx scripts/voice-samples.ts [--force | --wait]
// --force는 모두 다시, --wait는 안내만 다시 만든다.
// react-server 조건은 server-only 모듈(mp3·ai)을 스크립트에서 불러오려고 붙인다.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { basicTts, premiumTts } from "../lib/server/ai";
import { ANCHOR_STYLE } from "../lib/server/anchor";
import { encodeMp3 } from "../lib/server/mp3";
import { SAMPLE_LINES, SAMPLES, samplePath, waitCues, waitPath, waitTipCount } from "../lib/voice-samples";
import { composeWait } from "./wait-chime";

/** 기다림 안내 파일 길이. 마지막 말(Free 약 28초) 뒤로 띵 소리가 조금 더 이어지고 조용해진다 */
const WAIT_TOTAL_MS = 40_000;

const force = process.argv.includes("--force");
/** --only=파일이름: 그 파일만 다시 만든다(시험용, 예: --only=wait-tip1.mp3) */
const only = process.argv.find((a) => a.startsWith("--only="))?.slice("--only=".length);
/**
 * 기다림 안내 말투: 목소리 말투(브리핑과 같다)에 덧붙인다. 2026-12-04 사용자 '목소리를 만들고 이써엿! 이런 느낌, 음성 속도가 너무 빠른 듯'
 * → 천천히, 차분하게, 문장 끝을 올리거나 늘이지 않게
 */
const WAIT_STYLE = "For this short in-app waiting notice: speak noticeably slower than usual, calm and gentle, relaxed pace with small natural pauses between sentences. Keep sentence endings soft and natural; do not raise, stretch or exaggerate the final syllables.";
const waitOnly = process.argv.includes("--wait");
const pub = path.join(import.meta.dirname, "..", "public");
/** 안내 파일마다 말이 차지한 구간(ms). 플레이어가 하던 말을 끝낸 뒤 소식을 틀 때 쓴다(lib/voice-samples.ts waitSpeechLeftMs) */
const spansFile = path.join(import.meta.dirname, "..", "lib", "wait-spans.json");
const spans: Record<string, [number, number][]> = existsSync(spansFile) ? JSON.parse(readFileSync(spansFile, "utf8")) : {};

// 안내는 꿀팁마다 하나, 여자 목소리만(2026-12-04 사용자 '여자 목소리 프리미엄 퀄리티로만', 듣는 목소리와 상관없이 같은 안내)
const jobs = [
  ...[basicTts, premiumTts].flatMap((engine) =>
    SAMPLES.map(({ persona, voice }) => ({ engine, persona, voice, file: samplePath(persona, voice, engine.id), lines: SAMPLE_LINES, wait: false, tip: 0 })),
  ),
  ...[basicTts, premiumTts].flatMap((engine) =>
    Array.from({ length: waitTipCount(engine.id) }, (_, tip) => ({ engine, persona: "announcer" as const, voice: "f" as const, file: waitPath(engine.id, tip), lines: [], wait: true, tip })),
  ),
].filter((job) => (!waitOnly || job.wait) && (!only || path.basename(job.file) === only));

for (const { engine, persona, voice, file: rel, lines, wait, tip } of jobs) {
  const file = path.join(pub, rel);
  if (existsSync(file) && !force && !waitOnly) {
    console.log(`건너뜀 ${path.basename(file)}(이미 있음)`);
    continue;
  }
  if (wait) {
    // 기다림 안내: 단계마다 말을 따로 만들어 그 시각에 두고 사이를 띵 소리로 채운다(lib/voice-samples.ts waitCues)
    // 목소리는 Free 안내도 Premium(Gemini)으로(2026-12-01 사용자: 기다리는 동안 Premium 목소리로 '더 자연스러운 말투로 들어 보세요'). 말(단계)은 엔진마다 다르다
    const cues = [];
    let rate = 0;
    for (const { atMs, text } of waitCues(engine.id, tip)) {
      const speech = await premiumTts.client.speak({ model: premiumTts.model, persona, voice, lines: [{ text }], styleExtra: WAIT_STYLE });
      rate = speech.sampleRate;
      cues.push({ atMs, pcm16: speech.pcm });
    }
    const wait = composeWait(cues, rate, WAIT_TOTAL_MS);
    const mp3 = encodeMp3(wait.pcm, rate);
    writeFileSync(file, mp3);
    spans[path.basename(file)] = wait.spans;
    // 예전 목소리별 안내(wait-f.mp3 등) 구간은 지운다
    for (const old of Object.keys(spans)) if (/wait-[fm]\.mp3$/.test(old)) delete spans[old];
    writeFileSync(spansFile, `{\n${Object.entries(spans).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(",\n")}\n}\n`);
    console.log(`만듦 ${path.basename(file)} 말 ${cues.length}개 ${(WAIT_TOTAL_MS / 1000).toFixed(0)}초 ${(mp3.length / 1024).toFixed(0)}KB`);
    continue;
  }
  // Premium 미리 듣기도 앵커 브리핑·소식 듣기와 같은 앵커 말투로(2026-12-08 사용자 '목소리와 앵커, 아나운서의 말투가 계속 어긋난다면…')
  const speech = await engine.client.speak({ model: engine.model, persona, voice, lines, ...(engine === premiumTts && premiumTts !== basicTts ? { styleExtra: ANCHOR_STYLE } : {}) });
  const mp3 = encodeMp3(speech.pcm, speech.sampleRate);
  writeFileSync(file, mp3);
  console.log(`만듦 ${path.basename(file)} ${(speech.durationMs / 1000).toFixed(1)}초 ${(mp3.length / 1024).toFixed(0)}KB`);
}

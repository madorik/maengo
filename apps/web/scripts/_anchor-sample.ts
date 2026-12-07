// 브리핑 원고 음성 시험(2026-12-05, 임시): Premium 여자 목소리 + 경제 뉴스 앵커 말투로 세 문장
import { writeFileSync } from "node:fs";
import { premiumTts } from "../lib/server/ai";
import { encodeMp3 } from "../lib/server/mp3";

const ANCHOR_STYLE =
  "Read this as a Korean TV economic news anchor delivering a morning business briefing: clear, confident and trustworthy, a steady professional pace (neither rushed nor slow), crisp articulation and measured authority. Polished broadcast tone with natural Korean news intonation. Keep sentence endings firm and clean; do not raise, stretch or sing the final syllables.";
const lines = [
  "12월 2일 수요일 출근길 경제 브리핑입니다.",
  "오늘은 AI 관련주의 주가수익비율이 낮아졌다고 해서 저평가를 단정하기 어렵다는 점과 엔비디아의 칩 관리 강화, 건설 현장의 자동화 흐름을 짚어보겠습니다.",
  "엔비디아의 향후 12개월 예상 주가수익비율은 연초 25배에서 9.8배로 낮아졌습니다.",
].map((text) => ({ text }));
const out = process.argv[2]!;
const speech = await premiumTts.client.speak({ model: premiumTts.model, persona: "announcer", voice: "f", lines, styleExtra: ANCHOR_STYLE });
const mp3 = encodeMp3(speech.pcm, speech.sampleRate);
writeFileSync(out, mp3);
console.log(`엔진 ${premiumTts.id} ${premiumTts.model} · ${(speech.durationMs / 1000).toFixed(1)}초 · ${(mp3.length / 1024).toFixed(0)}KB → ${out}`);

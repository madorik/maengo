import type { Persona, ScriptLine, Voice } from "@maengo/core/types";
import { withBase } from "./base-path";
import { WAIT_DELAY_MS, waitStages, waitTips } from "./player/labels";
import WAIT_SPANS from "./wait-spans.json";

// 설정 > 듣기의 미리 듣기. 음성 엔진·목소리마다 짧은 인사를 한 번만 만들어 public/voice-samples에 두고(scripts/voice-samples.ts),
// 들을 때는 정적 파일만 튼다(TTS를 다시 부르지 않는다). 문구를 바꾸면 스크립트를 --force로 다시 돌린다.
// 엔진은 Free = 기본 음성(chirp), Premium = gemini(lib/server/ai.ts). 기본 음성 파일은 이름에 엔진을 붙이지 않는다(예전 파일 그대로)
export const SAMPLE_LINES: ScriptLine[] = [{ text: "안녕하세요, 맹고 아나운서예요. 관심 있는 주제를 모아서 요약해 드릴게요." }];

/** 만들어 둘 샘플: 아나운서의 여성·남성 목소리 */
export const SAMPLES: { persona: Persona; voice: Voice }[] = [
  { persona: "announcer", voice: "f" },
  { persona: "announcer", voice: "m" },
];

/** 음성 엔진(lib/server/ai.ts TtsEngine id). 화면은 음성 듣기 플랜(Premium)이면 gemini로 본다 */
export type VoiceEngine = "chirp" | "gemini";
export const engineOf = (audioPlan: boolean): VoiceEngine => (audioPlan ? "gemini" : "chirp");
const prefix = (engine: VoiceEngine) => (engine === "gemini" ? "gemini-" : "");

export function samplePath(persona: Persona, voice: Voice, engine: VoiceEngine): string {
  return `/voice-samples/${prefix(engine)}${persona}-${voice}.mp3`;
}

export function sampleUrl(persona: Persona, voice: Voice, engine: VoiceEngine): string {
  return withBase(samplePath(persona, voice, engine));
}

/**
 * 음성을 만드는 동안 틀어 주는 안내(PlayerProvider). 화면의 기다림 칸과 같은 단계(lib/player/labels.ts waitStages)의 말을 같은 때 아나운서 목소리로 한다
 * (2026-11-27 사용자: 음성으로도 알려 줘야지. 전엔 첫 말 하나 뒤로 띵 소리만). 말 사이는 띵 소리로 채운다(scripts/wait-chime.ts).
 * 안내는 기다리기 시작하고 WAIT_DELAY_MS 뒤에 처음부터 나오므로 그만큼 앞당겨 둔다.
 * 2026-12-04: 꿀팁마다 파일 하나(Free 5개·Premium 6개), 목소리는 듣는 목소리와 상관없이 Premium(Gemini) 여자 목소리 하나(사용자 '여자 목소리 프리미엄 퀄리티로만')
 */
export function waitCues(engine: VoiceEngine, tip = 0): { atMs: number; text: string }[] {
  return waitStages(engine === "gemini", tip).map((s) => ({ atMs: Math.max(0, s.atMs - WAIT_DELAY_MS), text: s.say }));
}

/** 엔진마다 꿀팁 수(파일 수) */
export const waitTipCount = (engine: VoiceEngine) => waitTips(engine === "gemini").length;

export function waitPath(engine: VoiceEngine, tip = 0): string {
  return `/voice-samples/${prefix(engine)}wait-tip${tip + 1}.mp3`;
}

export function waitUrl(engine: VoiceEngine, tip = 0): string {
  return withBase(waitPath(engine, tip));
}

/** 하던 말을 끝내려고 소식을 붙잡아 두는 가장 긴 시간(구간 표가 잘못돼도 오래 막지 않게) */
const HOLD_MAX_MS = 8000;

/**
 * 안내 파일의 지금 자리(ms)에서 하던 말이 끝나기까지 남은 시간. 말 사이(띵 소리)·말이 끝난 뒤면 0.
 * 음성이 다 되어도 하던 말은 끝낸 뒤 소식을 튼다(2026-12-01 사용자: 생성 중이라는 음성이 다 재생된 이후에 플레이되도록).
 * 구간은 안내 파일을 만들 때 함께 적는다(scripts/voice-samples.ts → lib/wait-spans.json)
 */
export function waitSpeechLeftMs(engine: VoiceEngine, tip: number, atMs: number, spans: Record<string, readonly (readonly number[])[]> = WAIT_SPANS): number {
  const list = spans[waitPath(engine, tip).split("/").pop()!] ?? [];
  const span = list.find(([a, b]) => atMs >= a! && atMs < b!);
  return span ? Math.min(HOLD_MAX_MS, Math.max(0, span[1]! - atMs)) : 0;
}

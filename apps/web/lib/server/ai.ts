import 'server-only';
import { createDummyAi, GEMINI_MODELS, type AiClient, type UsageEvent } from '@maengo/core/ai';
import { createGeminiAi, GEMINI_TTS_VOICES } from '@maengo/core/gemini';
import { kstDate } from '@maengo/core/kst';
import { db } from './db';
import type { Voice } from '@maengo/core/types';
import { chirpVoiceId, createGoogleTts, type TtsClient } from './google-tts';

// 웹은 요약·why를 만들지 않는다(파이프라인이 만든다). 문장→토픽은 키워드 매칭(더미, 비용 0).
export const ai = createDummyAi();

// 듣기 음성(사용자가 듣기를 누를 때만, 만든 음성은 캐시, episode.ts)은 Free는 Google Cloud TTS Chirp 3 HD(GOOGLE_TTS_API_KEY),
// Premium은 Gemini Flash Lite TTS로 만든다(2026-10-29 사용자 결정: 대본 전체를 한 번에 읽어 문장이 자연스럽게 이어진다).
// 키가 없으면 있는 쪽으로, 둘 다 없으면 더미 신호음. Gemini는 기타 관심사의 성인 관련어 검사(topics.ts)와 내 관심 링크 사이트 검사(links.ts)에도 쓴다.
const key = process.env.GEMINI_API_KEY?.trim();
const googleTtsKey = process.env.GOOGLE_TTS_API_KEY?.trim();

// 100만 토큰당 달러(추정치, core/ai/models.ts의 고정 모델 단가). TTS는 2027-01-01부터 두 배
const PRICE = { tts: { input: 0.5, output: 6 }, text: { input: 0.25, output: 1.5 } };

export function logUsage(e: UsageEvent) {
  const price = e.kind === 'tts' ? PRICE.tts : PRICE.text;
  const usd = (e.inputTokens * price.input + (e.outputTokens + e.thinkingTokens) * price.output) / 1e6;
  void db
    .from('usage_log')
    .insert({ provider: 'gemini', kind: e.kind, units: e.inputTokens + e.outputTokens, est_usd: Number(usd.toFixed(4)) })
    .then(({ error }) => error && console.error('usage_log', error.message));
}

const gemini = key ? createGeminiAi({ apiKey: key, onUsage: logUsage, log: (m) => console.log(`[gemini] ${m}`) }) : null;

/** Chirp 3 HD는 글자 수 과금(100만 자당 $30, 매월 100만 자 무료라 무료 한도 안이면 실제 청구 0) */
function logTtsChars(chars: number) {
  void db
    .from('usage_log')
    .insert({ provider: 'google', kind: 'tts', units: chars, est_usd: Number(((chars * 30) / 1e6).toFixed(4)) })
    .then(({ error }) => error && console.error('usage_log', error.message));
}

/** 음성 엔진. model·voiceId는 음성 캐시 키에 들어가서(episode.ts segmentKey) 엔진을 바꾸면 새로 만든다 */
export interface TtsEngine {
  /** 미리 듣기·안내 음성 파일 이름에도 쓴다(lib/voice-samples.ts) */
  id: 'chirp' | 'gemini';
  model: string;
  /** 실제 목소리 이름(Chirp만). Gemini는 undefined라 캐시 키에서 빠진다 */
  voiceId: (voice: Voice) => string | undefined;
  /** 이 엔진만의 합성 방식 차례(올리면 이 엔진 음성만 새로 만든다). 없으면 캐시 키에서 빠진다(Gemini) */
  version?: number;
  client: TtsClient;
}

const chirpTts: TtsEngine | null = googleTtsKey
  ? // version 2: 문단마다가 아니라 소식 하나를 한 번에 합성(2026-11-27, google-tts.ts). Premium(Gemini) 음성은 그대로 둔다
    // version 3: 문단 사이 줄바꿈 대신 띄어쓰기 + 합성 뒤 문단 쉼 늘리기(2026-12-02 문단 첫머리 '으' 군소리, google-tts.ts)
    { id: 'chirp', model: 'chirp3-hd', voiceId: chirpVoiceId, version: 3, client: createGoogleTts({ apiKey: googleTtsKey, onChars: logTtsChars }) }
  : null;
/**
 * Gemini 음성의 캐시 키용 목소리: 말투가 붙은 목소리(여성 ko-kr-podcaster-6, 남성 ko-kr-podcaster-8)는 이름·말투를 넣어 바꾸면 새로 만들게 한다.
 * 말투 없는 목소리는 예전처럼 빼서(그때 Kore·Charon) 이미 만든 음성을 그대로 쓴다
 */
const geminiVoiceId = (voice: Voice) => {
  const v = GEMINI_TTS_VOICES[voice];
  return v.style ? `${v.name}|${v.style}` : undefined;
};
const geminiTts: TtsEngine | null = gemini ? { id: 'gemini', model: GEMINI_MODELS.tts, voiceId: geminiVoiceId, client: gemini } : null;

/** 기본 음성(Free, 그리고 Premium이 Gemini를 못 쓸 때): Chirp 3 HD, 키가 없으면 Gemini, 그것도 없으면 더미 신호음 */
export const basicTts: TtsEngine = chirpTts ?? geminiTts ?? { id: 'gemini', model: GEMINI_MODELS.tts, voiceId: () => undefined, client: ai };
/** Premium 음성: Gemini Flash Lite TTS. Gemini 키가 없으면 기본 음성 */
export const premiumTts: TtsEngine = geminiTts ?? basicTts;

/**
 * Premium Gemini 음성의 하루(KST) 지출 상한(달러). 넘으면 그날은 Premium도 기본 음성으로 만든다(상한 없는 비용을 막는 안전장치).
 * 요약 쪽 상한(파이프라인 GEMINI_DAILY_USD_CAP)과는 따로 센다: 음성이 많이 나가도 소식 요약이 멈추지 않게.
 * 기본 $2 → $5(2026-12-07 사용자 '프리미엄 음성 하루 상한 5달러로 늘려', 소식 듣기도 앵커 말투로 바꿔 Premium 음성을 다시 만들 때). 운영 환경변수는 두지 않았다
 */
const TTS_DAILY_USD_CAP = Number(process.env.GEMINI_TTS_DAILY_USD_CAP) || 5;
const spend = new Map<UsageEvent['kind'], { at: number; usd: number }>();

/** 오늘(KST) 이 종류의 Gemini 추정 지출(usage_log). 1분 동안은 읽은 값을 다시 쓴다 */
async function geminiSpentToday(kind: 'tts' | 'ask'): Promise<number> {
  const hit = spend.get(kind);
  if (hit && Date.now() - hit.at < 60_000) return hit.usd;
  const { data, error } = await db.from('usage_log').select('est_usd').eq('provider', 'gemini').eq('kind', kind).gte('at', `${kstDate()}T00:00:00+09:00`);
  if (error) {
    console.error(`usage_log ${kind} today`, error.message);
    return 0;
  }
  const usd = (data as { est_usd: number | string }[]).reduce((n, r) => n + Number(r.est_usd), 0);
  spend.set(kind, { at: Date.now(), usd });
  return usd;
}

/** 이 사람의 음성을 만들 엔진: 음성 듣기 플랜(Premium)이면 Gemini(오늘 상한 안에서), 아니면 기본 음성 */
export async function ttsEngineFor(audioPlan: boolean): Promise<TtsEngine> {
  if (!audioPlan || premiumTts === basicTts) return basicTts;
  return (await geminiSpentToday('tts')) < TTS_DAILY_USD_CAP ? premiumTts : basicTts;
}

/**
 * 소식 물어보기(lib/server/ask.ts)의 하루(KST) 지출 상한(달러). 사람마다 하루 횟수가 있고, 이건 서비스 전체 안전장치다.
 * 질문 하나 약 $0.0012라 $1이면 하루 800번쯤. 넘으면 그날은 답하지 않는다(요약·음성 상한과 따로 센다)
 */
const ASK_DAILY_USD_CAP = Number(process.env.GEMINI_ASK_DAILY_USD_CAP) || 1;

export async function askBudgetLeft(): Promise<boolean> {
  return (await geminiSpentToday('ask')) < ASK_DAILY_USD_CAP;
}

export const screener: Pick<AiClient, 'provider' | 'screenInterest' | 'screenSite'> = gemini ?? ai;

/** 관심사·내 관심 링크 검사 모델(고정 버전) */
export function screenModel(): string {
  return GEMINI_MODELS.screen;
}


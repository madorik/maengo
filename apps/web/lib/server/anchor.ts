import 'server-only';
import { createHash } from 'node:crypto';
import { GEMINI_MODELS, OPENAI_MODELS } from '@maengo/core/ai';
import { geminiChatJson } from '@maengo/core/gemini';
import { PERSONA, SEGMENT_TAIL_MS, trimSilence, withTrailingSilence } from '@maengo/core/audio';
import { BRIEFING_EDIT_SYSTEM, BRIEFING_JUDGE_SCHEMA, BRIEFING_JUDGE_SYSTEM, BRIEFING_SCRIPT_SCHEMA, briefingEditPrompt, briefingJudgePrompt, briefingScriptPrompt, briefingScriptSystem, cleanBriefingScript, judgeIssues, previewSpeech, type BriefingIssue, type BriefingScriptInput } from '@maengo/core/briefing-script';
import { addDays, kstDate } from '@maengo/core/kst';
import { SLOT_LABEL, slotName } from '@maengo/core/sections';
import type { Voice } from '@maengo/core/types';
import type { FeedItem } from '../types';
import { basicTts, logUsage, premiumTts, ttsEngineFor, type TtsEngine } from './ai';
import { audioStore } from './audio-store';
import type { BriefingInsight } from './briefing-insight';
import { db } from './db';
import { pastBriefingItems } from './feed';
import { recordUse } from './limits';
import { encodeMp3 } from './mp3';
import { openAiKey, openaiJson } from './openai';
import { loadProfile, type Profile } from './profile';

// 앵커 브리핑(2026-12-05 사용자 '너가 얘기한 대로 진행해 봐, 구현까지 시작해', 이름 '앵커 브리핑'). Premium만.
// 그 브리핑(출근길·퇴근길)의 이슈 분석과 소식으로 루나가 쓴 경제 뉴스 앵커 원고(core/briefing-script: 쓰기 → 데스크 다듬기, 합쇼체, 1,350자 안 = 3분 안)를
// Premium 목소리에 앵커 말투를 얹어 합성하고, 플레이어의 '앵커 브리핑' 탭(components/providers/AnchorProvider.tsx, 2026-12-06)이 따로 <audio> 하나로 튼다.
// - 원고는 그 브리핑의 분석 줄(briefing_insights.data.anchor)에 둔다: 브리핑마다 한 번, 보관은 그 줄과 같이 14일(따로 표를 두지 않는다).
// - 음성은 저장소 audio/anchor/<원고·목소리 해시>.mp3. 원고가 같으면 다시 만들지 않는다.
// - 배송 직후(app/api/cron/deliveries) Premium의 원고와 음성을 미리 만들어 둔다(prewarmAnchors). 못 만들었으면 누를 때 만든다(수십 초).

const VERSION = 1;

/** 앵커 말투(Gemini 음성 지시). 2026-12-05 사용자 '브리핑 뉴스 앵커 같은 목소리로 말해야 해'. 소개 페이지 샘플(scripts/landing-anchor-samples.ts)과 소식 듣기(episode.ts, 2026-12-07)도 같은 말투 */
export const ANCHOR_STYLE =
  'Read this as a Korean TV economic news anchor delivering a commute business briefing: clear, confident and trustworthy, a steady professional pace (neither rushed nor slow), crisp articulation and measured authority. Polished broadcast tone with natural Korean news intonation and short natural pauses between paragraphs. Keep sentence endings firm and clean; do not raise, stretch or sing the final syllables.';

type Anchor = { v: number; paragraphs: string[]; at: string };
type Row = { data: (BriefingInsight & { anchor?: Anchor }) | null };

async function readRow(userId: string, date: string, slot: 'am' | 'pm'): Promise<Row['data']> {
  const { data, error } = await db.from('briefing_insights').select('data').eq('user_id', userId).eq('date', date).eq('slot', slot).maybeSingle();
  if (error) throw new Error(`briefing_insights: ${error.message}`);
  return (data as Row | null)?.data ?? null;
}

/** 그 브리핑 이슈 이름 앞 둘(플레이어 '앵커 브리핑' 탭 제목 '…부터 …까지'). 분석이 없으면 빈 배열 */
export async function anchorTopics(userId: string, date: string, slot: 'am' | 'pm'): Promise<string[]> {
  const { data, error } = await db.from('briefing_insights').select('t0:data->flows->0->>title,t1:data->flows->1->>title').eq('user_id', userId).eq('date', date).eq('slot', slot).maybeSingle();
  if (error || !data) return [];
  const row = data as { t0?: string | null; t1?: string | null };
  return [row.t0, row.t1].filter((t): t is string => typeof t === 'string' && t.length > 0);
}

const dateLabel = (date: string) => {
  const d = new Date(`${date}T00:00:00Z`);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${'일월화수목금토'[d.getUTCDay()]}요일`;
};

/**
 * 다듬기 방식(2026-12-06 사용자 'Jev 같은 스킬로 분석 퀄리티·성능·속도는 높이고 비용은 낮추게', scripts/eval-anchor.ts로 견줘 고른다).
 * - always: 쓰기 → 루나 데스크 다듬기(예전 방식, 루나 두 번)
 * - judge: 쓰기 → 판단 모델(Gemini Flash-Lite) 검사 → 걸린 원고만 짚은 곳 위주로 다듬기
 * - none: 쓰기만
 */
export type AnchorEditMode = 'always' | 'judge' | 'none';
// 2026-12-06 시험(scripts/eval-anchor.ts, 최근 브리핑 10개, 루나가 방식 모르게 채점): 늘 다듬기 3.9/3.9/사실 오류 0.5·16.9초,
// 검사 뒤 다듬기 3.9/4.2/0.2·24.5초(Gemini 검사가 3~15초 걸리고 10개 중 9개를 걸었다), 다듬기 없음 4.1/4.2/0.3·10.1초 → 다듬기 없음
export const ANCHOR_EDIT_MODE: AnchorEditMode = 'none';

export interface ScriptRun {
  paragraphs: string[] | null;
  draft: string[];
  /** 검사가 짚은 곳(judge일 때) */
  issues: BriefingIssue[];
  edited: boolean;
  ms: { draft: number; judge: number; edit: number };
}

/** 원고 쓰기. 다듬기가 안 되면 초안을 다듬어 쓴다. 못 쓰면 paragraphs가 null. kinds는 비용 기록 종류(시험은 따로 센다) */
export async function writeScriptWith(input: BriefingScriptInput, mode: AnchorEditMode, kinds = { draft: 'anchor', edit: 'anchor_edit' }): Promise<ScriptRun> {
  const run: ScriptRun = { paragraphs: null, draft: [], issues: [], edited: false, ms: { draft: 0, judge: 0, edit: 0 } };
  const apiKey = openAiKey();
  if (!apiKey) return run;
  const source = briefingScriptPrompt(input);
  let t = Date.now();
  const draft = await openaiJson<unknown>({ apiKey, model: OPENAI_MODELS.anchor, kind: kinds.draft, system: briefingScriptSystem(), user: source, schema: BRIEFING_SCRIPT_SCHEMA, name: 'briefing_script', timeoutMs: 60_000, effort: 'medium' });
  run.ms.draft = Date.now() - t;
  run.draft = ((draft as { paragraphs?: unknown }).paragraphs as unknown[] | undefined)?.filter((p): p is string => typeof p === 'string') ?? [];
  if (!run.draft.length) return run;
  if (mode === 'none') {
    run.paragraphs = cleanBriefingScript(draft, source);
    return run;
  }
  if (mode === 'judge') {
    t = Date.now();
    run.issues = await judgeScript(run.draft, source);
    run.ms.judge = Date.now() - t;
    // 걸린 곳이 없으면 초안 그대로(루나 다듬기를 건너뛴다)
    if (!run.issues.length) {
      run.paragraphs = cleanBriefingScript(draft, source);
      if (run.paragraphs) return run;
    }
  }
  t = Date.now();
  const cleaned = await editDraft(run.draft, run.issues, source, kinds.edit);
  run.ms.edit = Date.now() - t;
  run.edited = !!cleaned;
  run.paragraphs = cleaned ?? cleanBriefingScript(draft, source);
  return run;
}

/** 루나 데스크 다듬기(짚은 곳이 있으면 그곳 위주로). 못 하면 null */
export async function editDraft(draft: string[], issues: BriefingIssue[], source: string, kind = 'anchor_edit'): Promise<string[] | null> {
  const apiKey = openAiKey();
  if (!apiKey) return null;
  const edited = await openaiJson<unknown>({ apiKey, model: OPENAI_MODELS.anchor, kind, system: BRIEFING_EDIT_SYSTEM, user: briefingEditPrompt(draft, issues), schema: BRIEFING_SCRIPT_SCHEMA, name: 'briefing_script_edit', timeoutMs: 60_000, effort: 'medium' }).catch(() => null);
  return edited ? cleanBriefingScript(edited, source) : null;
}

/** 원고 검사(판단 모델). 키가 없거나 실패하면 '짚은 곳 없음'이 아니라 다듬기로 넘어가게 문제 하나를 돌려준다 */
async function judgeScript(paragraphs: string[], source: string): Promise<BriefingIssue[]> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const fallback: BriefingIssue[] = [{ paragraph: 1, sentence: paragraphs[0]!.slice(0, 80), problem: '검사를 못 해 전체를 다듬는다' }];
  if (!apiKey) return fallback;
  try {
    const raw = await geminiChatJson<unknown>({ apiKey, model: GEMINI_MODELS.judge, kind: 'anchor_judge', system: BRIEFING_JUDGE_SYSTEM, turns: [{ role: 'user', text: briefingJudgePrompt(paragraphs, source) }], schema: BRIEFING_JUDGE_SCHEMA, timeoutMs: 20_000, onUsage: logUsage });
    return judgeIssues(raw, paragraphs.length);
  } catch (e) {
    console.warn('[anchor] 원고 검사 실패, 전체를 다듬는다', String((e as Error)?.message ?? e).slice(0, 120));
    return fallback;
  }
}

/** 원고 쓰기(운영): 정해 둔 다듬기 방식으로 */
async function writeScript(input: BriefingScriptInput): Promise<string[] | null> {
  return (await writeScriptWith(input, ANCHOR_EDIT_MODE)).paragraphs;
}

/** 그 브리핑의 앵커 원고 재료(이슈 분석 + 소식). 분석이 없거나 소식이 2개 미만이면 null. 시험(scripts/eval-anchor.ts)도 같은 재료를 쓴다 */
export async function anchorInput(profile: Profile, date: string, slot: 'am' | 'pm', items?: FeedItem[], row?: Row['data']): Promise<BriefingScriptInput | null> {
  const data = row ?? (await readRow(profile.id, date, slot));
  if (!data?.flows?.length) return null;
  const list = items ?? (await pastBriefingItems(profile, date, slot)) ?? [];
  if (list.length < 2) return null;
  return {
    dateLabel: dateLabel(date),
    slotLabel: slotName(slot, date),
    headline: data.headline ?? '',
    issues: data.flows.map((f) => ({
      title: f.title,
      claim: f.claim,
      fact: f.fact,
      effect: f.effect,
      figure: f.figure,
      watch: (f.watch ?? []).map((text, k) => ({ text, date: f.watchDates?.[k] || undefined })),
    })),
    items: list.map((i) => ({ title: i.title, short: i.short, body: i.body })),
  };
}

const g = globalThis as typeof globalThis & { __maengoAnchorScript?: Map<string, Promise<string[] | null>>; __maengoAnchorAudio?: Map<string, Promise<string>> };
const scriptInflight = (g.__maengoAnchorScript ??= new Map());
const audioInflight = (g.__maengoAnchorAudio ??= new Map());

/**
 * 그 브리핑의 앵커 원고. 저장된 것이 있으면 그것을, 없으면 이슈 분석과 소식으로 써서 저장한다. 분석이 없거나 소식이 2개 미만이면 null.
 * items를 주면(오늘 화면이 이미 읽은 소식) 다시 읽지 않는다
 */
export async function anchorScript(profile: Profile, date: string, slot: 'am' | 'pm', items?: FeedItem[]): Promise<string[] | null> {
  const key = `${profile.id}:${date}:${slot}`;
  const running = scriptInflight.get(key);
  if (running) return running;
  const job = (async () => {
    const row = await readRow(profile.id, date, slot);
    // 주말 원고인데 '출근길·퇴근길'로 쓴 것(2026-12-06 오전·오후로 바꾸기 전)은 다시 쓴다
    const stale = slotName(slot, date) !== SLOT_LABEL[slot] && /출근길|퇴근길/.test(row?.anchor?.paragraphs?.[0] ?? '');
    if (row?.anchor?.v === VERSION && row.anchor.paragraphs.length && !stale) return row.anchor.paragraphs;
    const input = await anchorInput(profile, date, slot, items, row);
    if (!input) return null;
    const paragraphs = await writeScript(input);
    if (!paragraphs) return null;
    // 그 사이 결과 알림·연 표시(marks)가 바뀌었을 수 있어 다시 읽어 합친다(앵커만 더한다)
    const latest = await readRow(profile.id, date, slot);
    if (latest) {
      const anchor: Anchor = { v: VERSION, paragraphs, at: new Date().toISOString() };
      const { error } = await db.from('briefing_insights').update({ data: { ...latest, anchor } }).eq('user_id', profile.id).eq('date', date).eq('slot', slot);
      if (error) console.error('[anchor] 원고 저장 실패', error.message);
    }
    return paragraphs;
  })().finally(() => scriptInflight.delete(key));
  scriptInflight.set(key, job);
  return job;
}

function audioKey(script: readonly string[], voice: Voice, engine: TtsEngine): string {
  const hash = createHash('sha256')
    .update(JSON.stringify({ v: VERSION, script, voice, style: ANCHOR_STYLE, engine: engine.id, model: engine.model, voiceId: engine.voiceId(voice) ?? null, version: engine.version ?? null }))
    .digest('hex')
    .slice(0, 24);
  return `audio/anchor/${hash}.mp3`;
}

async function synth(script: readonly string[], voice: Voice, engine: TtsEngine, key: string, userId: string): Promise<string> {
  const speech = await engine.client.speak({ model: engine.model, persona: PERSONA, voice, lines: script.map((text) => ({ text })), styleExtra: ANCHOR_STYLE });
  if (speech.bitsPerSample !== 16) throw new Error('16비트 PCM만 MP3로 바꿀 수 있어요');
  const mp3 = encodeMp3(withTrailingSilence(speech.pcm, speech.sampleRate, 16, SEGMENT_TAIL_MS), speech.sampleRate);
  await audioStore.put(key, mp3, 'audio/mpeg');
  await recordUse(userId, 'voice');
  console.log(`[anchor] ${voice} ${engine.id} ${Math.round(speech.durationMs / 1000)}초 ${Math.round(mp3.length / 1024)}KB ${key}`);
  return key;
}

/** 앵커 브리핑 음성 파일의 저장소 키. 없으면 만든다(Premium 목소리 + 앵커 말투, 실패하면 기본 목소리) */
export async function anchorAudioObject(script: readonly string[], voice: Voice, userId: string): Promise<string> {
  const engine = await ttsEngineFor(true);
  const key = audioKey(script, voice, engine);
  if (await audioStore.exists(key)) return key;
  const running = audioInflight.get(key);
  if (running) return running;
  const job = (async () => {
    try {
      return await synth(script, voice, engine, key, userId);
    } catch (e) {
      if (engine === basicTts) throw e;
      console.warn(`[anchor] Premium 목소리 실패, 기본 목소리로: ${String((e as Error)?.message ?? e).slice(0, 160)}`);
      const basicKey = audioKey(script, voice, basicTts);
      return (await audioStore.exists(basicKey)) ? basicKey : synth(script, voice, basicTts, basicKey, userId);
    }
  })().finally(() => audioInflight.delete(key));
  audioInflight.set(key, job);
  return job;
}

/**
 * 앵커 브리핑을 다 듣고 오늘 소식으로 넘어갈 때 앵커가 하는 말(2026-12-08 사용자 '다음은 오늘 소식입니다. 라고하자', '문장 앞 뒤 쉬는 듯한 텀은 둬야해. 자연스럽게').
 * 앵커 브리핑과 같은 목소리·말투(Premium 목소리 + ANCHOR_STYLE)로 목소리마다 한 번만 만들어 저장한다(말투를 바꾸면 키가 바뀌어 새로 만든다).
 * 앞뒤 쉼은 파일 안에 넣는다: 화면을 끈 채로는 타이머로 쉬는 동안 앱이 잠들어 오늘 소식이 안 나올 수 있다(components/providers/AnchorProvider.tsx)
 */
export const BRIDGE_TEXT = '다음은 오늘 소식입니다.';
const BRIDGE_VERSION = 1;
/** 앞 쉼. 앵커 음성 끝에 이미 무음 1초(SEGMENT_TAIL_MS)가 있어 짧게 둔다 */
const BRIDGE_LEAD_MS = 400;
/** 뒤 쉼. 이어서 첫 소식이 열리는 시간(미리 만들어 둔 파일, 1초 안팎)이 더해진다 */
const BRIDGE_TAIL_MS = 900;
/** 이보다 길면 대본대로 읽지 않은 것으로 본다(짧은 글은 지어내 읽을 수 있다, core gemini.ts ttsRuns 설명) */
const BRIDGE_MAX_SPEECH_MS = 5000;
const bridgeInflight = new Map<string, Promise<string>>();

/** 넘어가는 말 음성 파일의 저장소 키. 없으면 만든다. Premium 목소리로만(못 만들면 던진다: 앵커와 다른 목소리로 이어 붙이지 않는다) */
export async function bridgeAudioObject(voice: Voice, userId: string | null): Promise<string> {
  const engine = premiumTts;
  const hash = createHash('sha256')
    .update(JSON.stringify({ v: BRIDGE_VERSION, text: BRIDGE_TEXT, voice, style: ANCHOR_STYLE, engine: engine.id, model: engine.model, voiceId: engine.voiceId(voice) ?? null, lead: BRIDGE_LEAD_MS, tail: BRIDGE_TAIL_MS }))
    .digest('hex')
    .slice(0, 32);
  const key = `audio/anchor/bridge-${hash}.mp3`;
  if (await audioStore.exists(key)) return key;
  const running = bridgeInflight.get(key);
  if (running) return running;
  const job = (async () => {
    const speech = await engine.client.speak({ model: engine.model, persona: PERSONA, voice, lines: [{ text: BRIDGE_TEXT }], styleExtra: ANCHOR_STYLE });
    if (speech.bitsPerSample !== 16) throw new Error('16비트 PCM만 MP3로 바꿀 수 있어요');
    const rate = speech.sampleRate;
    const said = trimSilence(speech.pcm, rate, 30);
    const saidMs = (said.length / (rate * 2)) * 1000;
    if (saidMs > BRIDGE_MAX_SPEECH_MS) throw new Error(`넘어가는 말이 너무 길어요(${Math.round(saidMs / 100) / 10}초)`);
    const silence = (ms: number) => Math.round((rate * ms) / 1000) * 2;
    const pcm = new Uint8Array(silence(BRIDGE_LEAD_MS) + said.length + silence(BRIDGE_TAIL_MS));
    pcm.set(said, silence(BRIDGE_LEAD_MS));
    await audioStore.put(key, encodeMp3(pcm, rate), 'audio/mpeg');
    await recordUse(userId, 'voice');
    console.log(`[anchor] 넘어가는 말 ${voice} ${engine.id} ${(saidMs / 1000).toFixed(1)}초 ${key}`);
    return key;
  })().finally(() => bridgeInflight.delete(key));
  bridgeInflight.set(key, job);
  return job;
}

/** 브리핑을 만든 지 이 시간 안의 사람만 미리 만든다 */
const RECENT_MS = 3 * 3600_000;
/** 한 사람(원고 루나 두 번 + 음성 합성)에 드는 시간(여유 포함). 마감까지 이보다 적게 남으면 그 사람은 시작하지 않는다. Free는 첫머리 음성만이라 짧다 */
const PER_USER_MS = { premium: 90_000, free: 45_000 } as const;
const MAX_PER_RUN = 24;
const PARALLEL = 3;
/** Free: 최근 이만큼 안에 온 사람(알림을 받는 사람은 더 넓게, 알림을 누르면 앵커 쪽이 먼저 열린다) */
const FREE_ACTIVE_DAYS = 2;
const FREE_NOTIFIED_ACTIVE_DAYS = 6;

/**
 * 배송 직후(app/api/cron/deliveries): 오늘 브리핑을 받은 Premium의 앵커 원고와 음성을 미리 만든다(누르면 바로 나오게, 사용자 '비용보다 사용성').
 * Free는 원고와 미리 듣기 음성(첫머리)을 만든다(2026-12-05 Free 미리 듣기). Premium이 먼저다.
 * 2026-12-07 넓힘(사용자 '위에 고칠것 전부 다 고쳐' — 서비스 핵심 점검 4번): 알림을 받는 Free 약 19명 중 대부분이 누를 때 만들어
 * 원고만 14초쯤 기다렸다(최근 2일 안에 온 사람·한 번에 6명·한 명씩). 이제 알림을 받는 Free는 최근 7일 안에 온 사람까지, 셋씩 함께 만든다.
 * 오늘의 흐름(이슈 분석)이 있어야 쓴다(prewarmInsights 뒤에 돈다. 알림을 받는 사람은 알림 문구를 만들 때 흐름이 생긴다). 이미 원고와 음성이 있으면 건너뛴다. 못 한 사람은 다음 실행이나 누를 때 만든다
 */
export async function prewarmAnchors(deadline: number): Promise<{ candidates: number; made: number; failed: number }> {
  const out = { candidates: 0, made: 0, failed: 0 };
  const date = kstDate();
  const { data: jobs, error } = await db
    .from('delivery_jobs')
    .select('user_id,slot,status')
    .eq('date', date)
    // 알림을 끈 사람(muted)도(2026-12-06, 이슈 분석 미리 만들기와 같게). 알림 시각 전에 미리 본 사람(seen)도(2026-12-08 알림 시각 고르기: 전엔 ready였다)
    .in('status', ['ready', 'sending', 'sent', 'no_device', 'muted', 'seen'])
    .gte('built_at', new Date(Date.now() - RECENT_MS).toISOString());
  if (error || !jobs?.length) return out;
  const rows = jobs as { user_id: string; slot: 'am' | 'pm' | null; status: string }[];
  const ids = [...new Set(rows.map((r) => r.user_id))];
  const [{ data: plus }, { data: visits }] = await Promise.all([
    db.from('profiles').select('id,premium_until').in('id', ids).eq('plan', 'plus'),
    db.from('visits').select('user_id,date').in('user_id', ids).gte('date', addDays(date, -FREE_NOTIFIED_ACTIVE_DAYS)),
  ]);
  const premium = new Set(((plus ?? []) as { id: string; premium_until: string | null }[]).filter((p) => !p.premium_until || Date.parse(p.premium_until) > Date.now()).map((p) => p.id));
  const lastVisit = new Map<string, string>();
  for (const v of (visits ?? []) as { user_id: string; date: string }[]) if ((lastVisit.get(v.user_id) ?? '') < v.date) lastVisit.set(v.user_id, v.date);
  const recent = addDays(date, -FREE_ACTIVE_DAYS);
  // 알림을 받는(받을) 사람: 보냈거나 보낼 차례(ready·sending). 알림을 끈 사람(muted)·기기 없음은 최근 2일 안에 온 사람만
  const freeWanted = (r: (typeof rows)[number]) => {
    const last = lastVisit.get(r.user_id);
    if (!last) return false;
    return last >= recent || ['ready', 'sending', 'sent'].includes(r.status);
  };
  // Premium 먼저, 그다음 Free(최근에 온 사람부터)
  const free = rows.filter((r) => !premium.has(r.user_id) && freeWanted(r)).sort((a, b) => (lastVisit.get(b.user_id) ?? '').localeCompare(lastVisit.get(a.user_id) ?? ''));
  const targets = [...rows.filter((r) => premium.has(r.user_id)), ...free].slice(0, MAX_PER_RUN);
  out.candidates = targets.length;
  // 넘어가는 말(목소리마다 한 번만 만든다. 이미 있으면 저장소 확인 두 번)
  if (targets.length) await Promise.all((['f', 'm'] as const).map((v) => bridgeAudioObject(v, null).catch((e) => console.warn('[anchor] 넘어가는 말 실패', v, String((e as Error)?.message ?? e).slice(0, 160)))));
  let next = 0;
  const worker = async () => {
    while (next < targets.length) {
      const t = targets[next]!;
      if (deadline - Date.now() < PER_USER_MS[premium.has(t.user_id) ? 'premium' : 'free']) break;
      next++;
      try {
        const profile = await loadProfile(t.user_id, { provider: 'google', email: null, avatarUrl: null, demo: false });
        if (!profile) continue;
        const script = await anchorScript(profile, date, t.slot ?? 'am');
        if (!script) continue;
        // Premium은 전체, Free는 첫머리와 끝 한 마디(미리 듣기, api/briefing/anchor-preview와 같은 글)
        await anchorAudioObject(profile.limits.audio ? script : previewSpeech(script), profile.voice, profile.id);
        out.made++;
      } catch (e) {
        out.failed++;
        console.warn('[anchor] 미리 만들기 실패', String((e as Error)?.message ?? e).slice(0, 160));
      }
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  if (out.candidates) console.log(`[anchor] 미리 만들기 ${out.made}/${out.candidates}${out.failed ? `, 실패 ${out.failed}` : ''}`);
  return out;
}

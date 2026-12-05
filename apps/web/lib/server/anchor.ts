import 'server-only';
import { createHash } from 'node:crypto';
import { OPENAI_MODELS } from '@maengo/core/ai';
import { PERSONA, SEGMENT_TAIL_MS, withTrailingSilence } from '@maengo/core/audio';
import { anchorLead, BRIEFING_EDIT_SYSTEM, BRIEFING_SCRIPT_SCHEMA, briefingEditPrompt, briefingScriptPrompt, briefingScriptSystem, cleanBriefingScript, previewOf, type BriefingScriptInput } from '@maengo/core/briefing-script';
import { addDays, kstDate } from '@maengo/core/kst';
import type { Voice } from '@maengo/core/types';
import type { FeedItem } from '../types';
import { basicTts, ttsEngineFor, type TtsEngine } from './ai';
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
// Premium 목소리에 앵커 말투를 얹어 합성하고, 오늘 화면 '앵커 브리핑'(components/today/AnchorListen.tsx)이 따로 <audio> 하나로 튼다(딥리서치 듣기와 같은 방식).
// - 원고는 그 브리핑의 분석 줄(briefing_insights.data.anchor)에 둔다: 브리핑마다 한 번, 보관은 그 줄과 같이 14일(따로 표를 두지 않는다).
// - 음성은 저장소 audio/anchor/<원고·목소리 해시>.mp3. 원고가 같으면 다시 만들지 않는다.
// - 배송 직후(app/api/cron/deliveries) Premium의 원고와 음성을 미리 만들어 둔다(prewarmAnchors). 못 만들었으면 누를 때 만든다(수십 초).

const VERSION = 1;

/** 앵커 말투(Gemini 음성 지시). 2026-12-05 사용자 '브리핑 뉴스 앵커 같은 목소리로 말해야 해' */
const ANCHOR_STYLE =
  'Read this as a Korean TV economic news anchor delivering a commute business briefing: clear, confident and trustworthy, a steady professional pace (neither rushed nor slow), crisp articulation and measured authority. Polished broadcast tone with natural Korean news intonation and short natural pauses between paragraphs. Keep sentence endings firm and clean; do not raise, stretch or sing the final syllables.';

type Anchor = { v: number; paragraphs: string[]; at: string };
type Row = { data: (BriefingInsight & { anchor?: Anchor }) | null };

async function readRow(userId: string, date: string, slot: 'am' | 'pm'): Promise<Row['data']> {
  const { data, error } = await db.from('briefing_insights').select('data').eq('user_id', userId).eq('date', date).eq('slot', slot).maybeSingle();
  if (error) throw new Error(`briefing_insights: ${error.message}`);
  return (data as Row | null)?.data ?? null;
}

/**
 * 오늘 화면 '앵커 브리핑' 칸의 첫 문장(시안 B, 2026-12-05): 저장된 원고에서만 읽는다(없으면 만들지 않고 null → 화면은 이슈 이름 한 줄).
 * 원고 첫 두 문단만 가져온다
 */
export async function storedAnchorLead(userId: string, date: string, slot: 'am' | 'pm'): Promise<string | null> {
  const { data, error } = await db.from('briefing_insights').select('p0:data->anchor->paragraphs->>0,p1:data->anchor->paragraphs->>1').eq('user_id', userId).eq('date', date).eq('slot', slot).maybeSingle();
  if (error || !data) return null;
  const row = data as { p0?: string | null; p1?: string | null };
  return anchorLead([row.p0, row.p1].filter((p): p is string => typeof p === 'string'));
}

const dateLabel = (date: string) => {
  const d = new Date(`${date}T00:00:00Z`);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${'일월화수목금토'[d.getUTCDay()]}요일`;
};

/** 원고 쓰기(루나 두 번: 쓰기 → 데스크 다듬기). 다듬기가 안 되면 초안을 다듬어 쓴다. 못 쓰면 null */
async function writeScript(input: BriefingScriptInput): Promise<string[] | null> {
  const apiKey = openAiKey();
  if (!apiKey) return null;
  const source = briefingScriptPrompt(input);
  const draft = await openaiJson<unknown>({ apiKey, model: OPENAI_MODELS.anchor, kind: 'anchor', system: briefingScriptSystem(), user: source, schema: BRIEFING_SCRIPT_SCHEMA, name: 'briefing_script', timeoutMs: 60_000, effort: 'medium' });
  const paragraphs = ((draft as { paragraphs?: unknown }).paragraphs as unknown[] | undefined)?.filter((p): p is string => typeof p === 'string') ?? [];
  if (!paragraphs.length) return null;
  const edited = await openaiJson<unknown>({ apiKey, model: OPENAI_MODELS.anchor, kind: 'anchor_edit', system: BRIEFING_EDIT_SYSTEM, user: briefingEditPrompt(paragraphs), schema: BRIEFING_SCRIPT_SCHEMA, name: 'briefing_script_edit', timeoutMs: 60_000, effort: 'medium' }).catch(() => null);
  return (edited ? cleanBriefingScript(edited, source) : null) ?? cleanBriefingScript(draft, source);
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
    if (row?.anchor?.v === VERSION && row.anchor.paragraphs.length) return row.anchor.paragraphs;
    if (!row?.flows?.length) return null;
    const list = items ?? (await pastBriefingItems(profile, date, slot)) ?? [];
    if (list.length < 2) return null;
    const paragraphs = await writeScript({
      dateLabel: dateLabel(date),
      slotLabel: slot === 'pm' ? '퇴근길' : '출근길',
      headline: row.headline ?? '',
      issues: row.flows.map((f) => ({
        title: f.title,
        claim: f.claim,
        fact: f.fact,
        effect: f.effect,
        figure: f.figure,
        watch: (f.watch ?? []).map((text, k) => ({ text, date: f.watchDates?.[k] || undefined })),
      })),
      items: list.map((i) => ({ title: i.title, short: i.short, body: i.body })),
    });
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

/** 브리핑을 만든 지 이 시간 안의 Premium만 미리 만든다 */
const RECENT_MS = 3 * 3600_000;
/** 한 사람(원고 루나 두 번 + 음성 합성)에 드는 시간(여유 포함). 마감까지 이보다 적게 남으면 그만둔다 */
const PER_USER_MS = 90_000;
const MAX_PER_RUN = 6;

/**
 * 배송 직후(app/api/cron/deliveries): 오늘 브리핑을 받은 Premium의 앵커 원고와 음성을 미리 만든다(누르면 바로 나오게, 사용자 '비용보다 사용성').
 * 남는 시간에 최근 2일 안에 온 Free의 원고와 미리 듣기 음성(첫머리)도 만든다(2026-12-05 Free 미리 듣기). Premium이 먼저다.
 * 오늘의 흐름(이슈 분석)이 있어야 쓴다(prewarmInsights 뒤에 돈다). 이미 원고와 음성이 있으면 건너뛴다. 못 한 사람은 다음 실행이나 누를 때 만든다
 */
export async function prewarmAnchors(deadline: number): Promise<{ candidates: number; made: number; failed: number }> {
  const out = { candidates: 0, made: 0, failed: 0 };
  const date = kstDate();
  const { data: jobs, error } = await db
    .from('delivery_jobs')
    .select('user_id,slot')
    .eq('date', date)
    .in('status', ['ready', 'sending', 'sent', 'no_device'])
    .gte('built_at', new Date(Date.now() - RECENT_MS).toISOString());
  if (error || !jobs?.length) return out;
  const rows = jobs as { user_id: string; slot: 'am' | 'pm' | null }[];
  const ids = [...new Set(rows.map((r) => r.user_id))];
  const [{ data: plus }, { data: visits }] = await Promise.all([
    db.from('profiles').select('id,premium_until').in('id', ids).eq('plan', 'plus'),
    db.from('visits').select('user_id').in('user_id', ids).gte('date', addDays(date, -2)),
  ]);
  const premium = new Set(((plus ?? []) as { id: string; premium_until: string | null }[]).filter((p) => !p.premium_until || Date.parse(p.premium_until) > Date.now()).map((p) => p.id));
  const active = new Set(((visits ?? []) as { user_id: string }[]).map((v) => v.user_id));
  // Premium 먼저, 그다음 최근 2일 안에 온 Free(미리 듣기)
  const targets = [...rows.filter((r) => premium.has(r.user_id)), ...rows.filter((r) => !premium.has(r.user_id) && active.has(r.user_id))].slice(0, MAX_PER_RUN);
  out.candidates = targets.length;
  for (const t of targets) {
    if (deadline - Date.now() < PER_USER_MS) break;
    try {
      const profile = await loadProfile(t.user_id, { provider: 'google', email: null, avatarUrl: null, demo: false });
      if (!profile) continue;
      const script = await anchorScript(profile, date, t.slot ?? 'am');
      if (!script) continue;
      // Premium은 전체, Free는 첫머리만(미리 듣기)
      await anchorAudioObject(profile.limits.audio ? script : previewOf(script), profile.voice, profile.id);
      out.made++;
    } catch (e) {
      out.failed++;
      console.warn('[anchor] 미리 만들기 실패', String((e as Error)?.message ?? e).slice(0, 160));
    }
  }
  if (out.candidates) console.log(`[anchor] 미리 만들기 ${out.made}/${out.candidates}${out.failed ? `, 실패 ${out.failed}` : ''}`);
  return out;
}

import 'server-only';
import { ASK_PER_DAY, GAIN, gainsBetween, isWorkday, mondayOf, seasonByKey, seasonDaysLeft, seasonOf, startScores, TIERS, tierOf, weeklyRaw, type AbilityId, type AbilityScores, type Gain, type TierId } from '@maengo/core/abilities';
import { addDays, kstDate } from '@maengo/core/kst';
import { quizAnswer, type QuizPick } from '@maengo/core/quiz';
import { briefingSlot, type BriefingSlot } from '@maengo/core/sections';
import { db } from './db';
import type { Profile } from './profile';
import { outlookOf } from './report';

// 경제 능력치와 출퇴근 도장(2026-12-02 사용자). 규칙은 packages/core/src/abilities.ts, 표·점수 계산은 마이그레이션 20261202150000_abilities.sql.
// - 오르는 일: 소식을 처음 들음(청취력, 그날 오전·오후 첫 소식이면 출근·퇴근 도장 = 지구력), 소식을 처음 엶(독해력),
//   맹고 AI 질문(분석력, 하루 2개까지), Premium은 이슈 분석 자세히·딥리서치(분석력, 하루 한 번씩). Free가 연 이슈 분석은 독해력.
// - 깎이는 일은 정산 때(settle): 도장 없는 평일은 다음 날, 나머지는 월요일에 지난주 기록으로. 따로 도는 일 없이 그 사람이 무언가 할 때·능력치 화면을 열 때 한다.
// - 처음 기록한 날(started_on)이 없으면 '자라나는 새싹': 깎지 않는다. 능력치 일로 원래 일(읽음·들음 기록, 질문)이 실패하지 않게 모두 잡아서 남기기만 한다.

type Item = { key: string; ability: AbilityId; raw: number; week: string; cap?: boolean; topic?: string | null };
type Row = { scores: AbilityScores; last_week: AbilityScores | null; started_on: string | null; settled_day: string | null; settled_week: string | null; season: string | null };
type LogRow = { key: string; ability: AbilityId; raw: number; applied: number; topic: string | null; week: string; created_at: string };

/** 이 정도 지난 기록은 지운다(월요일 정산이 끝난 주만, 8주) */
const KEEP_WEEKS = 8;

async function rowOf(userId: string): Promise<Row | null> {
  const { data, error } = await db.from('abilities').select('scores,last_week,started_on,settled_day,settled_week,season').eq('user_id', userId).maybeSingle();
  if (error) throw new Error(`abilities: ${error.message}`);
  return data as Row | null;
}

/**
 * 시즌이 바뀌었으면(분기 시작일) 지난 시즌을 남기고 처음으로 돌린다: 모두 30점, 처음 기록한 날·정산·지난주 없음('자라나는 새싹').
 * 지난 시즌에 남은 정산(빠진 평일·월요일)은 하지 않고 버린다. 동시에 들어와도 한 번만 돌리게 season이 그대로일 때만 고친다
 */
async function rollSeason(userId: string, row: Row | null, today: string): Promise<Row | null> {
  const season = seasonOf(today).key;
  if (!row) return null;
  if (row.season === season) return row;
  if (row.season === null) {
    // 시즌을 처음 적는 줄(표를 만든 뒤 처음): 지금 시즌으로만 적는다
    await db.from('abilities').update({ season }).eq('user_id', userId).is('season', null);
    return { ...row, season };
  }
  if (row.started_on) {
    const { error } = await db
      .from('ability_seasons')
      .upsert({ user_id: userId, season: row.season, scores: row.scores, tier: tierOf(row.scores, await pastStampDays(userId, row.season)).id, started_on: row.started_on }, { onConflict: 'user_id,season', ignoreDuplicates: true });
    if (error) throw new Error(`ability_seasons: ${error.message}`);
  }
  const reset = { scores: startScores(), last_week: null, started_on: null, settled_day: null, settled_week: null, season };
  const { error } = await db.from('abilities').update(reset).eq('user_id', userId).eq('season', row.season);
  if (error) throw new Error(`abilities season: ${error.message}`);
  return reset;
}

async function apply(userId: string, items: Item[], today: string): Promise<{ scores: AbilityScores; applied: Map<string, number | null> }> {
  const { data, error } = await db.rpc('ability_apply', { p_user: userId, p_items: items, p_today: today });
  if (error) throw new Error(`ability_apply: ${error.message}`);
  const out = data as { scores: AbilityScores; items: { key: string; applied: number | null }[] };
  return { scores: out.scores, applied: new Map(out.items.map((i) => [i.key, i.applied === null ? null : Number(i.applied)])) };
}

/** 지난 정산부터 어제까지(빠진 평일), 지난주까지(월요일 정산)를 맞춘다 */
async function settle(userId: string, today: string): Promise<Row | null> {
  const row = await rollSeason(userId, await rowOf(userId), today);
  if (!row?.started_on) return row;
  const items: Item[] = [];
  const yesterday = addDays(today, -1);
  const patch: Partial<Row> = {};

  // 도장 없는 평일: 처음 기록한 다음 날부터
  const from = row.settled_day ? addDays(row.settled_day, 1) : addDays(row.started_on, 1);
  if (from <= yesterday) {
    const { data, error } = await db.from('ability_log').select('key').eq('user_id', userId).like('key', 'stamp:%').gte('week', mondayOf(from));
    if (error) throw new Error(`ability_log stamps: ${error.message}`);
    const stamped = new Set((data as { key: string }[]).map((r) => r.key.split(':')[1]));
    for (let d = from; d <= yesterday; d = addDays(d, 1)) {
      if (isWorkday(d) && !stamped.has(d)) items.push({ key: `miss:${d}`, ability: 'endure', raw: GAIN.miss, week: mondayOf(d) });
    }
    patch.settled_day = yesterday;
  }

  // 월요일 정산: 처음 기록한 주는 깎지 않는다
  const lastDone = addDays(mondayOf(today), -7);
  const startWeek = row.settled_week ? addDays(row.settled_week, 7) : mondayOf(row.started_on);
  if (startWeek <= lastDone) {
    const { data, error } = await db.from('ability_log').select('key,ability,topic,week').eq('user_id', userId).gte('week', startWeek).lte('week', lastDone);
    if (error) throw new Error(`ability_log week: ${error.message}`);
    const logs = (data as Pick<LogRow, 'key' | 'ability' | 'topic' | 'week'>[]).filter((r) => !r.key.startsWith('week:') && !r.key.startsWith('miss:'));
    const quizzes = await quizzesByWeek(startWeek, lastDone);
    for (let w = startWeek; w <= lastDone; w = addDays(w, 7)) {
      const rows = logs.filter((r) => r.week === w);
      const raw = weeklyRaw(
        {
          listen: rows.filter((r) => r.ability === 'listen').length,
          read: rows.filter((r) => r.ability === 'read').length,
          analyze: rows.filter((r) => r.ability === 'analyze').length,
          topics: new Set(rows.flatMap((r) => (r.topic ? [r.topic] : []))).size,
          picks: rows.filter((r) => r.key.startsWith('pick:')).length,
          quizzes: quizzes.get(w) ?? 0,
        },
        w === mondayOf(row.started_on),
      );
      for (const [ability, v] of Object.entries(raw) as [AbilityId, number][]) items.push({ key: `week:${w}:${ability}`, ability, raw: v, week: w, cap: false });
    }
    patch.settled_week = lastDone;
    // 지난주 점수(능력치 화면의 점선)는 월요일 정산 바로 전 점수
    patch.last_week = row.scores;
  }

  const scored = await quizItems(userId, today);
  items.push(...scored.items);

  let scores = row.scores;
  if (items.length) scores = (await apply(userId, items, today)).scores;
  // 점수를 넣은 뒤에 매긴 것으로 적는다(먼저 적고 실패하면 점수를 잃는다. 다시 넣어도 key가 같아 한 번만 센다)
  for (const p of scored.done) {
    await db.from('quiz_picks').update({ scored_at: new Date().toISOString(), correct: p.correct }).eq('user_id', userId).eq('start_date', p.start).eq('event_idx', p.k);
  }
  if (Object.keys(patch).length) {
    const { error } = await db.from('abilities').update(patch).eq('user_id', userId);
    if (error) throw new Error(`abilities settle: ${error.message}`);
    if (patch.settled_week) await db.from('ability_log').delete().eq('user_id', userId).lt('week', addDays(mondayOf(today), -7 * KEEP_WEEKS));
  }
  return { ...row, ...patch, scores };
}

/** 결과 맞히기 질문이 있었던 주와 질문 수(없는 주는 예지력을 깎지 않는다) */
async function quizzesByWeek(from: string, to: string): Promise<Map<string, number>> {
  const { data, error } = await db.from('report_outlooks').select('start_date,quiz:data->quiz').gte('start_date', from).lte('start_date', to);
  if (error) throw new Error(`report_outlooks quiz: ${error.message}`);
  return new Map((data as { start_date: string; quiz: Record<string, unknown> | null }[]).map((r) => [r.start_date, Object.keys(r.quiz ?? {}).length]));
}

/** 결과가 나온 결과 맞히기를 매긴다: 맞히면 예지력 +6, 틀리면 −6, 어느 갈래도 아니면 점수 없이 */
async function quizItems(userId: string, today: string): Promise<{ items: Item[]; done: { start: string; k: number; correct: boolean | null }[] }> {
  const { data, error } = await db.from('quiz_picks').select('start_date,event_idx,pick').eq('user_id', userId).is('scored_at', null);
  if (error) throw new Error(`quiz_picks: ${error.message}`);
  const picks = data as { start_date: string; event_idx: number; pick: QuizPick }[];
  const items: Item[] = [];
  const done: { start: string; k: number; correct: boolean | null }[] = [];
  for (const start of new Set(picks.map((p) => p.start_date))) {
    const o = await outlookOf(start);
    for (const p of picks.filter((x) => x.start_date === start)) {
      const r = o?.results?.[String(p.event_idx)];
      if (!r) continue;
      const answer = quizAnswer(r);
      // 지난 시즌 주의 맞히기는 점수 없이 매긴 것으로만(새 시즌을 지난 시즌 기록으로 시작하지 않게)
      if (p.start_date < seasonOf(today).start && mondayOf(seasonOf(today).start) !== p.start_date) {
        done.push({ start, k: p.event_idx, correct: answer ? answer === p.pick : null });
        continue;
      }
      done.push({ start, k: p.event_idx, correct: answer ? answer === p.pick : null });
      if (answer) items.push({ key: `quiz:${start}:${p.event_idx}`, ability: 'foresee', raw: answer === p.pick ? GAIN.right : GAIN.wrong, week: mondayOf(today), cap: false });
    }
  }
  return { items, done };
}

/** 내 등급(듣기 화면의 맹고 아이콘, (app) 레이아웃). 정산·쓰기는 하지 않고 지금 줄만 읽는다. 시즌이 바뀌었거나 못 읽으면 그린 */
export async function myTier(userId: string): Promise<TierId> {
  try {
    const today = kstDate();
    const row = await rowOf(userId);
    if (!row?.started_on || (row.season && row.season !== seasonOf(today).key)) return 'green';
    return tierOf(row.scores, (await stampDaysOf(userId, today)).size).id;
  } catch (e) {
    console.error('[abilities] 내 등급', (e as Error).message);
    return 'green';
  }
}

/** 정산만 한다(이번 주 리포트가 결과 맞히기 점수를 보이기 전에, lib/server/quiz.ts) */
export async function settleAbilities(userId: string): Promise<void> {
  try {
    await settle(userId, kstDate());
  } catch (e) {
    console.error('[abilities] 정산', (e as Error).message);
  }
}

/** 지난 시즌(키)에 도장을 찍은 날 수: 시즌을 닫을 때 등급을 매기려고 */
async function pastStampDays(userId: string, key: string): Promise<number> {
  const s = seasonByKey(key);
  if (!s) return 0;
  const { data } = await db.from('ability_log').select('key').eq('user_id', userId).like('key', 'stamp:%').gte('created_at', new Date(`${s.start}T00:00:00+09:00`).toISOString()).lte('created_at', new Date(`${s.end}T23:59:59+09:00`).toISOString());
  return new Set(((data ?? []) as { key: string }[]).map((r) => r.key.split(':')[1])).size;
}

/** 이번 시즌에 도장을 찍은 날(라이트 맹고는 이틀이면 된다) */
async function stampDaysOf(userId: string, today: string): Promise<Set<string>> {
  const since = new Date(`${seasonOf(today).start}T00:00:00+09:00`).toISOString();
  const { data, error } = await db.from('ability_log').select('key').eq('user_id', userId).like('key', 'stamp:%').gte('created_at', since);
  if (error) throw new Error(`ability_log stamp days: ${error.message}`);
  return new Set((data as { key: string }[]).map((r) => r.key.split(':')[1]!));
}

async function topicOf(clusterId: number): Promise<string | null> {
  const { data } = await db.from('summaries').select('category').eq('cluster_id', clusterId).eq('tier', 'basic').maybeSingle();
  return (data as { category: string } | null)?.category ?? null;
}

export type StampResult = { slot: BriefingSlot; gain: number; before: AbilityScores; after: AbilityScores; stampDays: number; tierBefore: TierId; tierAfter: TierId };

/**
 * 소식을 처음 들었거나 처음 열었을 때(lib/server/feed.ts markRead). 그날 그 때(오전·오후) 처음 들은 소식이면 도장을 찍어 돌려준다.
 * 화면은 도장과 '지구력 +2'를 잠깐 보인다(components/abilities/StampToast.tsx)
 */
export async function noteListenRead(profile: Profile, clusterId: number, { listened, read }: { listened: boolean; read: boolean }): Promise<{ stamp: StampResult | null; gains: Gain[] }> {
  if (!listened && !read) return { stamp: null, gains: [] };
  try {
    const now = new Date();
    const today = kstDate(now);
    const week = mondayOf(today);
    const [row, topic, days] = await Promise.all([settle(profile.id, today), topicOf(clusterId), stampDaysOf(profile.id, today)]);
    const before = row?.scores ?? startScores();
    const daysBefore = days.size;
    const slot = briefingSlot(now);
    const stampKey = `stamp:${today}:${slot}`;
    const items: Item[] = [];
    if (listened) {
      items.push({ key: stampKey, ability: 'endure', raw: GAIN.stamp, week });
      items.push({ key: `listen:${clusterId}`, ability: 'listen', raw: GAIN.listen, week, topic });
    }
    if (read) items.push({ key: `read:${clusterId}`, ability: 'read', raw: GAIN.read, week, topic });
    const res = await apply(profile.id, items, today);
    const gain = res.applied.get(stampKey);
    const gains = gainsBetween(before, res.scores);
    if (!listened || gain === null || gain === undefined) return { stamp: null, gains };
    days.add(today);
    return { stamp: { slot, gain, before, after: res.scores, stampDays: days.size, tierBefore: tierOf(before, daysBefore).id, tierAfter: tierOf(res.scores, days.size).id }, gains };
  } catch (e) {
    console.error('[abilities] 듣기·읽기', (e as Error).message);
    return { stamp: null, gains: [] };
  }
}

/** 맹고 AI 답을 다 받았을 때(lib/server/ask.ts). n: 오늘 몇 번째 질문인지. 하루 2개까지만 센다 */
export async function noteAsk(profile: Profile, n: number): Promise<Gain[]> {
  if (n < 1 || n > ASK_PER_DAY) return [];
  return note(profile.id, (today) => [{ key: `ask:${today}:${n}`, ability: 'analyze', raw: GAIN.ask, week: mondayOf(today) }], '질문');
}

/** 오늘의 이슈 분석 흐름 상세를 열었을 때. Premium은 분석력(하루 한 번), Free는 읽은 것으로 독해력 */
export async function noteInsightOpen(profile: Profile, ref: { date: string; slot: string; flow: number }): Promise<Gain[]> {
  return note(
    profile.id,
    (today) =>
      profile.plan === 'plus'
        ? [{ key: `insight:${today}`, ability: 'analyze', raw: GAIN.premiumAnalyze, week: mondayOf(today) }]
        : [{ key: `insight-read:${ref.date}:${ref.slot}:${ref.flow}`, ability: 'read', raw: GAIN.read, week: mondayOf(today) }],
    '이슈 분석',
  );
}

/** 딥리서치를 열었을 때. Premium만 분석력(하루 한 번) */
export async function noteDeepView(profile: Profile): Promise<Gain[]> {
  if (profile.plan !== 'plus') return [];
  return note(profile.id, (today) => [{ key: `deep:${today}`, ability: 'analyze', raw: GAIN.premiumAnalyze, week: mondayOf(today) }], '딥리서치');
}

/** 결과 맞히기를 골랐을 때: 점수는 결과가 나온 뒤에, 여기서는 고른 기록만(월요일 정산의 '하나도 안 골랐으면 −3'이 센다) */
export async function notePick(profile: Profile, start: string, k: number): Promise<Gain[]> {
  return note(profile.id, (today) => [{ key: `pick:${start}:${k}`, ability: 'foresee', raw: 0, week: mondayOf(today) }], '결과 맞히기');
}

/** 점수를 넣고 화면에 띄울 오른 점수를 돌려준다(실패해도 원래 일은 막지 않는다) */
async function note(userId: string, make: (today: string) => Item[], what: string): Promise<Gain[]> {
  try {
    const today = kstDate();
    const row = await settle(userId, today);
    const res = await apply(userId, make(today), today);
    return gainsBetween(row?.scores ?? startScores(), res.scores);
  } catch (e) {
    console.error(`[abilities] ${what}`, (e as Error).message);
    return [];
  }
}

export type AbilityChange = { delta: number; why: string };
export type AbilitiesView = {
  scores: AbilityScores;
  last: AbilityScores | null;
  started: boolean;
  premium: boolean;
  /** 이번 주(월요일부터) 바뀐 점수와 그 까닭 한 줄 */
  changes: Record<AbilityId, AbilityChange>;
  /** 지금 시즌(분기)과 끝까지 남은 날 */
  season: { label: string; endLabel: string; daysLeft: number };
  /** 바로 지난 시즌에 오른 등급(기록이 있을 때) */
  lastSeason: { label: string; tier: TierId } | null;
  /** 이번 시즌에 도장을 찍은 날 수(라이트 맹고는 이틀이면 된다) */
  stampDays: number;
};

/** 능력치 화면 */
export async function abilitiesView(profile: Profile): Promise<AbilitiesView> {
  const today = kstDate();
  const monday = mondayOf(today);
  const row = await settle(profile.id, today);
  const premium = profile.plan === 'plus';
  const { data, error } = await db
    .from('ability_log')
    .select('key,ability,raw,applied,topic,week,created_at')
    .eq('user_id', profile.id)
    .gte('created_at', new Date(`${monday}T00:00:00+09:00`).toISOString());
  if (error) throw new Error(`ability_log view: ${error.message}`);
  const logs = (data as LogRow[]).map((r) => ({ ...r, raw: Number(r.raw), applied: Number(r.applied) }));
  const done = logs.filter((r) => r.week === monday && !r.key.startsWith('week:') && !r.key.startsWith('miss:'));
  const settled = (ab: AbilityId) => logs.find((r) => r.key.startsWith('week:') && r.ability === ab);
  const count = (pre: string) => done.filter((r) => r.key.startsWith(pre)).length;
  const sum = (ab: AbilityId) => logs.filter((r) => r.ability === ab).reduce((n, r) => n + r.applied, 0);

  const why: Record<AbilityId, string> = {
    listen: `이번 주 들은 소식 ${count('listen:')}개`,
    read: `이번 주 읽은 소식 ${count('read:') + count('insight-read:')}개`,
    analyze: premium
      ? `이번 주 이슈 분석 ${count('insight:')}번, 딥리서치 ${count('deep:')}번, 맹고 AI ${count('ask:')}번`
      : `이번 주 맹고 AI 질문 ${count('ask:')}번`,
    insight: insightLine(new Set(done.flatMap((r) => (r.topic ? [r.topic] : []))).size),
    foresee: foreseeLine(done, logs),
    endure: endureLine(done, logs),
  };
  const settledWhy: Record<AbilityId, (raw: number) => string> = {
    listen: (raw) => (raw <= -6 ? '지난주 들은 소식이 없어서 깎였어요' : '지난주 들은 소식이 15개보다 적어서 깎였어요'),
    read: (raw) => (raw <= -5 ? '지난주 읽은 소식이 없어서 깎였어요' : '지난주 읽은 소식이 3개보다 적어서 깎였어요'),
    analyze: () => (premium ? '지난주 분석을 한 번도 안 봐서 깎였어요' : '지난주 맹고 AI 질문 0번이라 깎였어요'),
    insight: (raw) => (raw > 0 ? '지난주 여러 주제를 고르게 봐서 올랐어요' : '지난주 본 주제가 적어서 깎였어요'),
    foresee: () => '지난주 결과 맞히기를 안 해서 깎였어요',
    endure: () => '',
  };
  const changes = {} as Record<AbilityId, AbilityChange>;
  for (const ab of Object.keys(why) as AbilityId[]) {
    const s = settled(ab);
    changes[ab] = { delta: sum(ab), why: s && s.applied !== 0 && done.every((r) => r.ability !== ab) ? settledWhy[ab](s.raw) : why[ab] };
  }
  const now = seasonOf(today);
  const prev = seasonOf(addDays(now.start, -1));
  const { data: past } = await db.from('ability_seasons').select('tier').eq('user_id', profile.id).eq('season', prev.key).maybeSingle();
  const pastTier = (past as { tier: string } | null)?.tier;
  return {
    scores: row?.scores ?? startScores(),
    last: row?.last_week ?? null,
    started: !!row?.started_on,
    premium,
    changes,
    season: { label: now.label, endLabel: now.endLabel, daysLeft: seasonDaysLeft(today) },
    lastSeason: pastTier && TIERS.some((t) => t.id === pastTier) && prev.key !== now.key ? { label: prev.label, tier: pastTier as TierId } : null,
    stampDays: (await stampDaysOf(profile.id, today)).size,
  };
}

function insightLine(topics: number): string {
  return topics >= 5 ? `이번 주 주제 ${topics}가지, 월요일에 5점 올라요` : `이번 주 주제 ${topics}가지, 5가지부터 올라요`;
}

function foreseeLine(done: LogRow[], logs: LogRow[]): string {
  const picks = done.filter((r) => r.key.startsWith('pick:')).length;
  const scored = logs.filter((r) => r.key.startsWith('quiz:'));
  const right = scored.filter((r) => r.raw > 0).length;
  if (scored.length) return `이번 주 결과 ${scored.length}번 중 ${right}번 맞힘`;
  return picks ? `이번 주 ${picks}개 골라 결과를 기다리는 중` : '이번 주 리포트에서 결과를 맞혀 보세요';
}

function endureLine(done: LogRow[], logs: LogRow[]): string {
  const days = new Set(done.filter((r) => r.key.startsWith('stamp:')).map((r) => r.key.split(':')[1])).size;
  const missed = logs.filter((r) => r.key.startsWith('miss:') && r.applied < 0).length;
  return missed ? `이번 주 도장 ${days}일, 빠진 평일 ${missed}일` : `이번 주 도장 ${days}일`;
}

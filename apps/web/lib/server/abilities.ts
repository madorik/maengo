import 'server-only';
import { ABILITY_IDS, ASK_PER_DAY, GAIN, gainsBetween, goldHeld, KEEP_RATE, mondayOf, STAMP_DAYS_WINDOW, startScores, tierOf, weeklyRaw, type AbilityId, type AbilityScores, type Gain, type TierId } from '@maengo/core/abilities';
import { addDays, kstDate } from '@maengo/core/kst';
import { quizAnswer, type QuizPick } from '@maengo/core/quiz';
import { briefingSlot, type BriefingSlot } from '@maengo/core/sections';
import { db } from './db';
import type { Profile } from './profile';
import { outlookOf } from './report';

// 경제 능력치와 출퇴근 도장(2026-12-02 사용자). 규칙은 packages/core/src/abilities.ts, 표·점수 계산은 마이그레이션 20261202150000_abilities.sql.
// - 오르는 일: 소식을 처음 들음(청취력, 그날 첫 소식이면 출석 도장 = 지구력, 2026-12-12부터 하루 한 번), 소식을 처음 엶(독해력),
//   맹고 AI 질문(분석력, 하루 2개까지), Premium은 이슈 분석 자세히·딥리서치(분석력, 하루 한 번씩). Free가 연 이슈 분석은 독해력.
// - 깎이는 일은 정산 때(settle): 도장 없는 날(주말·공휴일도)은 다음 날, 나머지는 월요일에 지난주 기록으로(아예 안 한 능력만 깎고, 모든 능력에서 유지비 KEEP_RATE를 뺀다).
//   따로 도는 일 없이 그 사람이 무언가 할 때·능력치 화면을 열 때 한다. 시즌(분기 초기화)은 12-03 없앴다(사용자 '시즌제로 하지 말자').
// - 처음 기록한 날(started_on)이 없으면 '자라나는 새싹': 깎지 않는다. 능력치 일로 원래 일(읽음·들음 기록, 질문)이 실패하지 않게 모두 잡아서 남기기만 한다.

/** keep: 월요일 유지비 비율(DB 함수가 그때 점수로 뺄 만큼을 계산한다, 마이그레이션 20261203130000) */
type Item = { key: string; ability: AbilityId; raw: number; week: string; cap?: boolean; topic?: string | null; keep?: number };
/** gold: 골드 맹고로 지켜지고 있는지(한 번 오르면 모두 70·예지력 75 밑으로 갈 때까지, core goldHeld) */
type Row = { scores: AbilityScores; last_week: AbilityScores | null; started_on: string | null; settled_day: string | null; settled_week: string | null; gold: boolean };
type LogRow = { key: string; ability: AbilityId; raw: number; applied: number; topic: string | null; week: string; created_at: string };

/** 이 정도 지난 기록은 지운다(월요일 정산이 끝난 주만, 8주) */
const KEEP_WEEKS = 8;

async function rowOf(userId: string): Promise<Row | null> {
  const { data, error } = await db.from('abilities').select('scores,last_week,started_on,settled_day,settled_week,gold').eq('user_id', userId).maybeSingle();
  if (error) throw new Error(`abilities: ${error.message}`);
  return data as Row | null;
}

/** 점수를 넣고, 골드를 지키는지(abilities.gold)도 새 점수로 맞춘다. wasGold: 넣기 전 골드였는지 */
async function apply(userId: string, items: Item[], today: string, wasGold: boolean): Promise<{ scores: AbilityScores; applied: Map<string, number | null>; gold: boolean }> {
  const { data, error } = await db.rpc('ability_apply', { p_user: userId, p_items: items, p_today: today });
  if (error) throw new Error(`ability_apply: ${error.message}`);
  const out = data as { scores: AbilityScores; items: { key: string; applied: number | null }[] };
  const gold = goldHeld(out.scores, wasGold);
  if (gold !== wasGold) {
    const { error: e2 } = await db.from('abilities').update({ gold }).eq('user_id', userId);
    if (e2) console.error('[abilities] 골드', e2.message);
  }
  return { scores: out.scores, applied: new Map(out.items.map((i) => [i.key, i.applied === null ? null : Number(i.applied)])), gold };
}

/** 지난 정산부터 어제까지(도장 없는 날), 지난주까지(월요일 정산)를 맞춘다 */
async function settle(userId: string, today: string): Promise<Row | null> {
  const row = await rowOf(userId);
  if (!row?.started_on) return row;
  const items: Item[] = [];
  const yesterday = addDays(today, -1);
  const patch: Partial<Row> = {};

  // 도장 없는 날: 처음 기록한 다음 날부터. 주말·공휴일도 센다(2026-12-05 사용자 '출퇴근은 토일 포함해 매일 하는 거야')
  const from = row.settled_day ? addDays(row.settled_day, 1) : addDays(row.started_on, 1);
  if (from <= yesterday) {
    const { data, error } = await db.from('ability_log').select('key').eq('user_id', userId).like('key', 'stamp:%').gte('week', mondayOf(from));
    if (error) throw new Error(`ability_log stamps: ${error.message}`);
    const stamped = new Set((data as { key: string }[]).map((r) => r.key.split(':')[1]));
    for (let d = from; d <= yesterday; d = addDays(d, 1)) {
      if (!stamped.has(d)) items.push({ key: `miss:${d}`, ability: 'endure', raw: GAIN.miss, week: mondayOf(d) });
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
      // 유지비: 30점 위 부분의 KEEP_RATE(첫 주는 빼지 않는다). 키가 week:로 시작해 한 주 기록 세기에서 빠진다
      if (w !== mondayOf(row.started_on)) {
        for (const ability of ABILITY_IDS) items.push({ key: `week:${w}:keep:${ability}`, ability, raw: 0, week: w, cap: false, keep: KEEP_RATE });
      }
    }
    patch.settled_week = lastDone;
    // 지난주 점수(능력치 화면의 점선)는 월요일 정산 바로 전 점수
    patch.last_week = row.scores;
  }

  const scored = await quizItems(userId, today);
  items.push(...scored.items);

  let scores = row.scores;
  let gold = row.gold;
  if (items.length) ({ scores, gold } = await apply(userId, items, today, row.gold));
  // 점수를 넣은 뒤에 매긴 것으로 적는다(먼저 적고 실패하면 점수를 잃는다. 다시 넣어도 key가 같아 한 번만 센다)
  for (const p of scored.done) {
    await db.from('quiz_picks').update({ scored_at: new Date().toISOString(), correct: p.correct }).eq('user_id', userId).eq('start_date', p.start).eq('event_idx', p.k);
  }
  if (Object.keys(patch).length) {
    const { error } = await db.from('abilities').update(patch).eq('user_id', userId);
    if (error) throw new Error(`abilities settle: ${error.message}`);
    if (patch.settled_week) await db.from('ability_log').delete().eq('user_id', userId).lt('week', addDays(mondayOf(today), -7 * KEEP_WEEKS));
  }
  return { ...row, ...patch, scores, gold };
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
      done.push({ start, k: p.event_idx, correct: answer ? answer === p.pick : null });
      if (answer) items.push({ key: `quiz:${start}:${p.event_idx}`, ability: 'foresee', raw: answer === p.pick ? GAIN.right : GAIN.wrong, week: mondayOf(today), cap: false });
    }
  }
  return { items, done };
}

/** 내 등급(듣기 화면의 맹고 아이콘, (app) 레이아웃). 정산·쓰기는 하지 않고 지금 줄만 읽는다. 못 읽으면 그린 */
export async function myTier(userId: string): Promise<TierId> {
  try {
    const today = kstDate();
    const row = await rowOf(userId);
    if (!row?.started_on) return 'green';
    return tierOf(row.scores, (await stampDaysOf(userId, today)).size, row.gold).id;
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

/** 최근 STAMP_DAYS_WINDOW(14)일에 도장을 찍은 날(라이트 맹고는 3일이면 된다) */
async function stampDaysOf(userId: string, today: string): Promise<Set<string>> {
  const since = new Date(`${addDays(today, 1 - STAMP_DAYS_WINDOW)}T00:00:00+09:00`).toISOString();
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
 * 소식을 처음 들었거나 처음 열었을 때(lib/server/feed.ts markRead). 그날 처음 들은 소식이고 오늘 도장이 없으면 도장을 찍어 돌려준다
 * (출석 도장은 하루 한 번, 2026-12-12 사용자 '출석 도장은 하루 1회만 출석용으로 받아. 하루 1회'. 전엔 오전·오후 따로 하루 두 번).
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
      // 출석 도장은 하루 한 번: 오늘 이미 찍었으면(오전이든 오후든) 다시 찍지 않는다. 열쇠는 'stamp:날짜:때' 그대로(관리자 통계 함수가 이 꼴로 센다)
      if (!days.has(today)) items.push({ key: stampKey, ability: 'endure', raw: GAIN.stamp, week });
      items.push({ key: `listen:${clusterId}`, ability: 'listen', raw: GAIN.listen, week, topic });
    }
    if (read) items.push({ key: `read:${clusterId}`, ability: 'read', raw: GAIN.read, week, topic });
    const res = await apply(profile.id, items, today, !!row?.gold);
    const gain = res.applied.get(stampKey);
    const gains = gainsBetween(before, res.scores);
    if (!listened || gain === null || gain === undefined) return { stamp: null, gains };
    days.add(today);
    return { stamp: { slot, gain, before, after: res.scores, stampDays: days.size, tierBefore: tierOf(before, daysBefore, !!row?.gold).id, tierAfter: tierOf(res.scores, days.size, res.gold).id }, gains };
  } catch (e) {
    console.error('[abilities] 듣기·읽기', (e as Error).message);
    return { stamp: null, gains: [] };
  }
}

/**
 * 앱을 열었을 때 그날 그때(오전·오후) 출퇴근 도장(2026-12-05 사용자 '출퇴근 도장이 잘 안 찍혀, 앱에 로그인돼 있을 때도 안 찍혀, 토요일하고 일요일도').
 * 전엔 브리핑 소식을 처음 들어야만 찍혀서 열어 보기만 한 날·듣지 못한 Free(같은 날 오전 듣기 잠금)는 도장이 없었다. 요일은 가리지 않는다.
 * 듣기로 찍는 도장(noteListenRead)과 같은 열쇠라 두 번 찍히지 않는다. 이미 찍었으면 null.
 * 2026-12-12부터 하루 한 번(사용자 '출석 도장은 하루 1회만 출석용으로 받아'): 오늘 다른 때에 찍었어도 null
 */
export async function noteAttendance(profile: Profile): Promise<StampResult | null> {
  try {
    const now = new Date();
    const today = kstDate(now);
    const [row, days] = await Promise.all([settle(profile.id, today), stampDaysOf(profile.id, today)]);
    if (days.has(today)) return null;
    const before = row?.scores ?? startScores();
    const daysBefore = days.size;
    const slot = briefingSlot(now);
    const stampKey = `stamp:${today}:${slot}`;
    const res = await apply(profile.id, [{ key: stampKey, ability: 'endure', raw: GAIN.stamp, week: mondayOf(today) }], today, !!row?.gold);
    const gain = res.applied.get(stampKey);
    if (gain === null || gain === undefined) return null;
    days.add(today);
    return { slot, gain, before, after: res.scores, stampDays: days.size, tierBefore: tierOf(before, daysBefore, !!row?.gold).id, tierAfter: tierOf(res.scores, days.size, res.gold).id };
  } catch (e) {
    console.error('[abilities] 앱 열기 도장', (e as Error).message);
    return null;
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

/** 결과 맞히기를 골랐을 때: 점수는 결과가 나온 뒤에, 여기서는 고른 기록만(월요일 정산의 '하나도 안 골랐으면 −2'가 센다) */
export async function notePick(profile: Profile, start: string, k: number): Promise<Gain[]> {
  return note(profile.id, (today) => [{ key: `pick:${start}:${k}`, ability: 'foresee', raw: 0, week: mondayOf(today) }], '결과 맞히기');
}

/** 점수를 넣고 화면에 띄울 오른 점수를 돌려준다(실패해도 원래 일은 막지 않는다) */
async function note(userId: string, make: (today: string) => Item[], what: string): Promise<Gain[]> {
  try {
    const today = kstDate();
    const row = await settle(userId, today);
    const res = await apply(userId, make(today), today, !!row?.gold);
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
  /** 골드 맹고로 지켜지고 있는지(core tierOf의 wasGold) */
  gold: boolean;
  /** 최근 14일에 도장을 찍은 날 수(라이트 맹고는 3일이면 된다) */
  stampDays: number;
  /** 이번 주(월~일) 출퇴근 도장: 날마다 도장을 찍었는지(오전·오후 아무 때나, 능력치 D, 2026-12-05). 주말도 같은 날 */
  week: { date: string; stamped: boolean }[];
  /** 오늘(KST, 도장 줄의 '오늘'·지난 날 판단) */
  today: string;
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
  const settled = (ab: AbilityId) => logs.find((r) => r.key.startsWith('week:') && !r.key.includes(':keep:') && r.ability === ab && r.applied !== 0);
  const kept = (ab: AbilityId) => logs.find((r) => r.key.includes(':keep:') && r.ability === ab && r.applied !== 0);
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
  // 까닭 줄은 정보라 개조식(2026-12-19 사용자 '원고랑 권유 정도만 해요체이면 되지않나'). '결과를 맞혀 보세요' 같은 권유는 해요체
  const settledWhy: Record<AbilityId, (raw: number) => string> = {
    listen: () => '지난주 들은 소식 없어 감점',
    read: () => '지난주 읽은 소식 없어 감점',
    analyze: () => (premium ? '지난주 분석 0번이라 감점' : '지난주 맹고 AI 질문 0번이라 감점'),
    insight: (raw) => (raw > 0 ? '지난주 여러 주제를 고르게 봐 상승' : '지난주 본 주제 없어 감점'),
    foresee: () => '지난주 결과 맞히기 0번이라 감점',
    endure: () => '',
  };
  const changes = {} as Record<AbilityId, AbilityChange>;
  for (const ab of Object.keys(why) as AbilityId[]) {
    // 이번 주에 아직 그 능력을 안 했으면 월요일 정산 까닭을 보인다(깎였거나 오른 것, 아니면 유지비)
    const idle = done.every((r) => r.ability !== ab);
    const s = settled(ab);
    const k = kept(ab);
    const line = idle && s && settledWhy[ab](s.raw) ? settledWhy[ab](s.raw) : idle && k ? '점수가 높을수록 매주 조금씩 감소' : why[ab];
    changes[ab] = { delta: sum(ab), why: line };
  }
  return {
    scores: row?.scores ?? startScores(),
    last: row?.last_week ?? null,
    started: !!row?.started_on,
    premium,
    changes,
    gold: !!row?.gold,
    stampDays: (await stampDaysOf(profile.id, today)).size,
    week: weekStamps(logs, monday),
    today,
  };
}

/** 이번 주 월~일 도장(ability_log 'stamp:날짜:오전·오후' 열쇠, 이번 주 기록은 abilitiesView가 이미 읽었다) */
function weekStamps(logs: LogRow[], monday: string): AbilitiesView['week'] {
  const stamped = new Set(logs.filter((r) => r.key.startsWith('stamp:')).map((r) => r.key.split(':')[1]));
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(monday, i);
    return { date, stamped: stamped.has(date) };
  });
}

function insightLine(topics: number): string {
  return topics >= 3 ? `이번 주 주제 ${topics}가지, 월요일에 ${topics >= 5 ? 6 : 2}점 상승` : `이번 주 주제 ${topics}가지, 3가지부터 상승`;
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
  return missed ? `이번 주 출석 ${days}일, 빠진 날 ${missed}일` : `이번 주 출석 ${days}일`;
}

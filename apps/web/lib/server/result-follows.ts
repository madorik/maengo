import 'server-only';
import { dueOf, watchFollowable } from '@maengo/core/calendar';
import { addDays, kstDate } from '@maengo/core/kst';
import type { Outlook } from '@maengo/core/outlook';
import { followable, isOutlookResult, WATCH_FOLLOW_MAX, watchWindow, type OutlookResult } from '@maengo/core/result';
import { db } from './db';

// 결과 알림 신청(2026-12-01 사용자: '실제로 그 뉴스 기사가 수집되면 알림 보내야 해 … 이번 주 일정 리서치에서도 결과 알림 받기').
// 표는 result_follows(마이그레이션 20261201200000), 찾고 보내기는 pipeline/src/report-result.ts(작업 report_result, 1시간마다).
// 바로 알림은 Premium만(사용자 결정). 딥리서치가 있는 일정은 Premium 모두 자동이고 끄면 active=false 줄, 딥리서치가 없는 일정은 켜면 active=true 줄.

const kstHour = (now: Date) => (now.getUTCHours() + 9) % 24;

/** 이번 주 리포트 일정마다 결과 알림을 받는지(걸 수 있는 일정만, 결과가 나왔거나 지난 일정은 없다) */
export async function eventFollowState(userId: string, start: string, outlook: Pick<Outlook, 'events' | 'deep' | 'results'>, now = new Date()): Promise<Record<number, boolean>> {
  const today = kstDate(now);
  const yesterday = addDays(today, -1);
  const hour = kstHour(now);
  const { data } = await db.from('result_follows').select('event_idx,active').eq('user_id', userId).eq('kind', 'event').eq('start_date', start);
  const rows = new Map(((data ?? []) as { event_idx: number; active: boolean }[]).map((r) => [r.event_idx, r.active]));
  const out: Record<number, boolean> = {};
  outlook.events.forEach((e, k) => {
    if (!followable(e, !!outlook.results?.[String(k)], today, hour, yesterday)) return;
    const row = rows.get(k);
    out[k] = outlook.deep?.[String(k)] ? row !== false : row === true;
  });
  return out;
}

/** 일정 결과 알림 켜기·끄기(Premium). 줄이 있으면 고치고 없으면 넣는다(부분 고유 색인이라 upsert를 못 쓴다) */
export async function setEventFollow(userId: string, start: string, k: number, on: boolean): Promise<void> {
  const { data } = await db.from('result_follows').select('id').eq('user_id', userId).eq('kind', 'event').eq('start_date', start).eq('event_idx', k).maybeSingle();
  const row = data as { id: number } | null;
  const { error } = row
    ? await db.from('result_follows').update({ active: on }).eq('id', row.id)
    : await db.from('result_follows').insert({ user_id: userId, kind: 'event', start_date: start, event_idx: k, active: on });
  if (error) throw new Error(`result_follows event: ${error.message}`);
}

export type WatchPush = 'on' | 'premium' | 'limit' | 'off';

type WatchKey = { date: string; slot: 'am' | 'pm'; flow: number; text: string };

/**
 * 확인거리의 예정일(그 브리핑 인사이트의 watchDates, 없으면 글 속 날짜)과 결과 알림을 걸 수 있는지.
 * 결과 알림은 날짜가 정해진 일정만(core/calendar watchFollowable, 2026-12-25 사용자 '결과 알림 받아야 되는 항목들도 이벤트 중심으로해'). 화면도 같은 규칙(lib/issue-view followableWatch)
 */
export async function watchFollowCheck(userId: string, w: WatchKey): Promise<{ due: string | null; ok: boolean }> {
  const { data: row } = await db.from('briefing_insights').select('data').eq('user_id', userId).eq('date', w.date).eq('slot', w.slot).maybeSingle();
  const flow = (row as { data?: { flows?: { watch?: string[]; watchDates?: (string | null)[] }[] } } | null)?.data?.flows?.[w.flow];
  const j = flow?.watch?.indexOf(w.text) ?? -1;
  const due = j >= 0 ? flow?.watchDates?.[j] || dueOf(w.text, w.date) || null : null;
  return { due, ok: watchFollowable(w.text, due) };
}

/**
 * 오늘의 이슈 분석 '다음에 확인할 것' 결과 알림 켜기(Premium만 바로 알림). 예정일은 그 브리핑 인사이트의 watchDates에서 찾는다.
 * 한꺼번에 WATCH_FOLLOW_MAX개까지(찾는 중인 것). Free는 'premium'(다음 브리핑에서 먼저 보여 주는 것만)
 */
export async function addWatchFollow(
  profile: { id: string; plan: string },
  w: WatchKey,
  now = new Date(),
  /** watchFollowCheck로 이미 읽은 예정일(없으면 여기서 읽는다) */
  known?: { due: string | null; ok: boolean },
): Promise<WatchPush> {
  if (profile.plan !== 'plus') return 'premium';
  const { due, ok } = known ?? (await watchFollowCheck(profile.id, w));
  if (!ok) return 'off';
  const key = { user_id: profile.id, kind: 'watch', insight_date: w.date, slot: w.slot, flow_idx: w.flow, text: w.text };
  const { data: have } = await db.from('result_follows').select('id').match(key).maybeSingle();
  if (have) {
    await db.from('result_follows').update({ active: true }).eq('id', (have as { id: number }).id);
    return 'on';
  }
  const { count } = await db
    .from('result_follows')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', profile.id)
    .eq('kind', 'watch')
    .eq('active', true)
    .is('result', null)
    .gt('until_at', now.toISOString());
  if ((count ?? 0) >= WATCH_FOLLOW_MAX) return 'limit';
  const { since, until } = watchWindow(due, now);
  const { error } = await db.from('result_follows').insert({ ...key, due: due || null, since_at: since.toISOString(), until_at: until.toISOString() });
  if (error && !/duplicate/.test(error.message)) throw new Error(`result_follows watch: ${error.message}`);
  return 'on';
}

/** 확인거리 결과 알림 끄기(이미 찾은 결과는 남긴다) */
export async function removeWatchFollow(userId: string, w: WatchKey): Promise<void> {
  await db
    .from('result_follows')
    .update({ active: false })
    .match({ user_id: userId, kind: 'watch', insight_date: w.date, slot: w.slot, flow_idx: w.flow, text: w.text })
    .is('result', null);
}

/** 알림을 눌러 연 확인거리 결과(내 것만) */
export async function watchResultOf(userId: string, id: number): Promise<{ text: string; result: OutlookResult } | null> {
  const { data } = await db.from('result_follows').select('text,result').eq('id', id).eq('user_id', userId).eq('kind', 'watch').maybeSingle();
  const row = data as { text: string; result: unknown } | null;
  return row && isOutlookResult(row.result) ? { text: row.text, result: row.result } : null;
}

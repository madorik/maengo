import 'server-only';
import { addDays, kstDate } from '@maengo/core/kst';
import { eventPlainName } from '@maengo/core/calendar';
import { briefMarked, briefText } from '@maengo/core/josa';
import { isPolite, politeMarked, politeText, politeThen, tiePercent, type Tense } from '@maengo/core/polite';
import { isOutlookDeep, type OutlookDeep } from '@maengo/core/deep';
import { followable, isOutlookResult, resultRank, type OutlookResult } from '@maengo/core/result';
import { aheadStart, isAheadData, type AheadData, type Outlook, type OutlookEvent, type OutlookPath } from '@maengo/core/outlook';
import type { ReportData, ReportPeriod } from '@maengo/core/report';
import { reportPath } from '@maengo/core/sections';
import { db } from './db';
import { markNotificationsSeen } from './notifications';
import type { ScheduleInput } from '../today-empty';
import type { JustOut, WeekEvent } from '../issue-view';
import { eventClock, justOutLine, justOutSince } from '../today-event';
import { eventFollowState } from './result-follows';
import { entitlements, type Profile } from './profile';

// 리포트 읽기. 2026-11-29부터 '이번 주 리포트'(앞으로의 일정 미리 보기, reports.data v2 + report_outlooks), 그 전 '지난주 리포트'(v1)는 다시 보기만.
// 만드는 쪽은 pipeline/src/reports.ts(스케줄러 05:00 KST 월~목, 알림은 09:00. 화면의 '지금 만들기'는 api/report).
// 표가 없을 때(코드를 먼저 배포하고 마이그레이션 전)는 리포트가 없는 것으로 본다. 규칙은 맹고-문서/리포트.md.

export interface ReportEntry {
  start: string;
  status: 'ready' | 'empty';
}

/** 리포트 한 편: 이번 주 리포트(ahead)는 그 주 일정·정리(outlook)와 함께, 예전 지난주 리포트(past)는 그대로 */
export type ReportView =
  | { kind: 'ahead'; period: ReportPeriod; start: string; data: AheadData; outlook: Outlook }
  | { kind: 'past'; period: ReportPeriod; start: string; data: ReportData };

/** 읽기 실패(표가 아직 없음 등)는 빈 값으로 */
function soft<T>(res: { data: unknown; error: { message: string } | null }, what: string, empty: T): T {
  if (res.error) {
    console.error(`[report] ${what}`, res.error.message);
    return empty;
  }
  return (res.data as T | null) ?? empty;
}

/** 이 종류 리포트 목록(최근 것부터, 시작일·상태만) */
export async function reportList(profile: Profile, period: ReportPeriod): Promise<ReportEntry[]> {
  const rows = soft(
    await db.from('reports').select('start_date,status').eq('user_id', profile.id).eq('period', period).order('start_date', { ascending: false }).limit(60),
    'reports list',
    [] as { start_date: string; status: 'ready' | 'empty' }[],
  );
  return rows.map((r) => ({ start: r.start_date, status: r.status }));
}

/** 그 주 일정·정리(모두에게 같다). 없으면 null */
export async function outlookOf(start: string): Promise<Outlook | null> {
  const row = soft(await db.from('report_outlooks').select('data').eq('start_date', start).maybeSingle(), 'report_outlooks', null as { data: Outlook } | null);
  return row?.data?.v === 1 ? briefOutlook(row.data) : null;
}

/**
 * 설명 글은 합쇼체로(2026-12-27 사용자 '일정 설명해주는 부분은 입니다 체로 바꾸는게 좋겠는데?'): 일정 소개·결과에 따라·결과의 뜻·관심사별 글·딥리서치의 요약·입장·지난 기록·갈래·까닭.
 * 새 글은 지시문이 합쇼체로 쓰고, 개조식·해요체로 저장된 글은 여기서 끝만 바꾼다. 틀림없이 바꿀 수 없는 글(12-27 전에 쓴 것)은 예전처럼 개조식으로 둔다(한 글 안에 두 말투가 섞이지 않게)
 */
function said(text: string, mark?: string, tense?: Tense): { text: string; mark?: string } {
  const t = politeMarked(text, mark, tense);
  const out = isPolite(t.text) ? t : briefMarked(text, mark, true);
  return { text: tiePercent(out.text), ...(out.mark ? { mark: tiePercent(out.mark) } : {}) };
}
/** 딥리서치 한 줄: 합쇼체면 그대로, 아니면 예전 개조식 줄(끝 마침표 없이) */
const saidLine = (text: string, tense?: Tense): string => {
  const t = politeText(text, tense);
  return tiePercent(isPolite(t) ? t : briefText(text));
};
/** 나란히 놓이는 줄들(한 쟁점의 입장·확인할 것): 하나라도 못 바꾸면 모두 예전 개조식으로(한 묶음에 두 말투가 섞이지 않게) */
const saidLines = (texts: readonly string[], tense?: Tense): string[] => {
  const all = texts.map((x) => politeText(x, tense));
  return (all.every(isPolite) ? all : texts.map((x) => briefText(x))).map(tiePercent);
};

/** 쟁점 한 편: 형광펜 구절을 못 찾으면 구절만 뗀다 */
function saidIssue(i: OutlookDeep['issues'][number]): OutlookDeep['issues'][number] {
  const { mark, ...rest } = i;
  const says = saidLines(i.sides.map((x) => x.says));
  const sides = i.sides.map((x, k) => ({ ...x, says: says[k]! }));
  const m = mark && [mark, politeText(mark).replace(/\.$/, ''), briefText(mark)].map(tiePercent).find((x) => sides.some((s) => s.says.includes(x)));
  return { ...rest, sides, ...(m ? { mark: m } : {}) };
}

/** 갈래 하나(소개 글 아래 '결과에 따라'·딥리서치 갈래) */
function saidPath(p: OutlookPath): OutlookPath {
  const { text, mark } = said(politeThen(p.then), p.mark, 'now');
  return { ...p, then: text, mark };
}

/**
 * 제목 옆 정보 줄은 개조식으로(2026-12-19 사용자 '매매가격 상승세 유지. 뭐 이런 문체로' → '개조식으로 하면 좋을 부분들은 다 수정해' → '리포트 안에 내용도 개조식이 맞는듯'·
 * '원고랑 권유 정도만 해요체이면 되지않나'): 지난주 일정 결과·지난주 시장 줄, 결과 한 줄, 딥리서치 숫자 메모·세 줄 요약(12-27 '요약은 개조식으로 해도돼'). 이어 읽는 설명은 12-27부터 합쇼체(위 said).
 * 새 글은 지시문이 개조식으로 쓰고, 그 전에 저장한 해요체 글은 여기서 끝만 바꾼다(core/josa briefText). 딥리서치 듣기 원고(script)는 해요체 그대로
 */
function briefOutlook(given: Outlook): Outlook {
  const b = briefText;
  // 재검토 기록(고치기 전 글·막은 결과, 2026-12-27 core/outlook-review)은 관리자 종만 읽는다. 화면으로 보내지 않는다
  const o: Outlook = { ...given, review: undefined, resultWatch: undefined };
  return {
    ...o,
    events: o.events.map((e) => {
      const t = said(e.teaser, e.mark);
      return { ...e, teaser: t.text, mark: t.mark, ...(e.paths ? { paths: e.paths.map(saidPath) } : {}) };
    }),
    recap: o.recap.map((r) => ({ ...r, result: b(r.result) })),
    ...(o.economy ? { economy: { headline: b(o.economy.headline), notes: o.economy.notes.map((n) => ({ ...n, text: b(n.text) })) } } : {}),
    ...(o.results
      ? {
          results: Object.fromEntries(
            Object.entries(o.results).map(([k, r]) => {
              const m = r.meaning ? said(r.meaning, r.mark, 'now') : { text: r.meaning };
              return [k, { ...r, review: undefined, headline: b(r.headline), meaning: m.text, mark: m.mark }];
            }),
          ),
        }
      : {}),
    ...(o.deep
      ? {
          deep: Object.fromEntries(
            Object.entries(o.deep).map(([k, d]) => [
              k,
              {
                ...d,
                review: undefined,
                summary: d.summary.map((x) => tiePercent(b(x))),
                scenarios: d.scenarios.map(saidPath),
                figures: d.figures.map((f) => ({ ...f, note: f.note ? b(f.note) : f.note })),
                issues: d.issues.map(saidIssue),
                history: d.history ? saidLine(d.history, 'past') : d.history,
                checks: ((why) => d.checks.map((c, i) => ({ ...c, why: why[i]! })))(saidLines(d.checks.map((c) => c.why), 'now')),
              },
            ]),
          ),
        }
      : {}),
  };
}

/**
 * 일정 하나의 딥리서치(2026-12-01, core/deep.ts). 모두에게 같은 글이라 리포트 줄이 없어도 읽는다. 주·차례 번호가 이상하거나 없으면 null.
 * Free에게 보낼 땐 부르는 쪽이 deepPreview로 추린다
 */
export async function deepOf(start: string, k: number): Promise<{ start: string; index: number; event: OutlookEvent; deep: OutlookDeep; result?: OutlookResult } | null> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !Number.isInteger(k) || k < 0 || k > 9) return null;
  const outlook = await outlookOf(start);
  const event = outlook?.events[k];
  const deep = outlook?.deep?.[String(k)];
  const result = outlook?.results?.[String(k)];
  return event && isOutlookDeep(deep) ? { start, index: k, event, deep, ...(isOutlookResult(result) ? { result } : {}) } : null;
}

export async function reportOf(profile: Profile, period: ReportPeriod, start: string): Promise<ReportView | null> {
  const row = soft(
    await db.from('reports').select('data').eq('user_id', profile.id).eq('period', period).eq('start_date', start).eq('status', 'ready').maybeSingle(),
    'reports one',
    null as { data: unknown } | null,
  );
  if (isAheadData(row?.data)) {
    const outlook = await outlookOf(start);
    // 관심사별 글도 합쇼체(said와 같은 까닭)
    const personal = row.data.personal?.map((x) => {
      const t = said(x.text, x.mark, 'now');
      return { ...x, text: t.text, mark: t.mark };
    });
    const data: AheadData = { ...row.data, ...(personal ? { personal } : {}) };
    return outlook ? { kind: 'ahead', period, start, data, outlook } : null;
  }
  return (row?.data as ReportData | undefined)?.v === 1 ? { kind: 'past', period, start, data: row!.data as ReportData } : null;
}

/**
 * 화면의 '지금 만들기'로 만들 수 있는 주의 월요일: 이번 주(요일 상관없이).
 * 이미 있는지는 부르는 쪽이 본다(목록에 있으면 만들지 않는다)
 */
export function makeableStart(_period: ReportPeriod, today = kstDate()): string {
  return aheadStart(today);
}

/**
 * 가입 첫날 Free 회원의 이번 주 리포트를 미리 만든다(2026-12-25 사용자 '모두 다 해' — 온보딩 점검 4번). 오늘 화면이 응답을 보낸 뒤(after) 부른다.
 * 오랜만에 온 Free가 일정 화면을 열 때도 부른다(app/(app)/(main)/report/page.tsx, 2027-01-02).
 * 기능 안내 마지막 카드가 리포트를 짚는데, 아침 작업(월~목 05:00) 뒤에 가입한 회원은 '이번 주 리포트를 지금 만들 수 있어요' 빈 칸만 봤다.
 * 그 주 일정·정리(report_outlooks, 모두에게 같다)가 이미 있을 때만 만든다: Free 리포트는 AI 없이 그 정리를 가리키는 한 줄이라 DB 쓰기 한 번이다.
 * 정리가 없으면(AI로 만들어야 하면) 예전처럼 화면의 '만들기'에 맡긴다. 이미 있으면 아무것도 안 한다. 푸시는 보내지 않는다.
 * 그 주 줄이 있으면(만들었거나 이미 있었거나) true
 */
export async function prebuildFirstReport(profile: Profile, start = makeableStart('week')): Promise<boolean> {
  // Premium의 이번 주 것은 '관심사별로 보면'까지 만들어야 해 여기서 만들지 않는다. 지난주 것은 누구나(오늘 화면 결과 줄이 지난주 일정을 가리킬 때)
  if (entitlements(profile).reports && start === makeableStart('week')) return false;
  const [have, outlook] = await Promise.all([
    db.from('reports').select('user_id').eq('user_id', profile.id).eq('period', 'week').eq('start_date', start).maybeSingle(),
    outlookOf(start),
  ]);
  if (have.error || !outlook) return false;
  if (have.data) return true;
  const { buildReport } = await import('@maengo/pipeline/reports');
  await buildReport(profile.id, 'week', start, { premium: false });
  return true;
}

/** 오늘 화면 안내: 아직 열어 보지 않은 리포트 중 이레 안에 만든 것(2026-11-19부터 Free도, Free는 요약까지 보인다) */
export async function freshReport(profile: Profile): Promise<{ period: ReportPeriod; start: string; headline: string; ahead: boolean } | null> {
  const since = new Date(Date.now() - 7 * 24 * 3600_000).toISOString();
  const rows = soft(
    await db
      .from('reports')
      .select('period,start_date,v:data->v,headline:data->>headline,pastHeadline:data->digest->>headline')
      .eq('user_id', profile.id)
      .eq('status', 'ready')
      .is('seen_at', null)
      .gte('created_at', since)
      // 지난주 줄은 화살표용으로 나중에 채우기도 한다(app report/page.tsx). 새로 온 것처럼 알리지 않는다
      .gte('start_date', makeableStart('week'))
      .order('start_date', { ascending: false })
      .limit(1),
    'reports fresh',
    [] as { period: ReportPeriod; start_date: string; v: number | null; headline: string | null; pastHeadline: string | null }[],
  );
  const r = rows[0];
  return r ? { period: r.period, start: r.start_date, headline: r.headline ?? r.pastHeadline ?? '', ahead: r.v === 2 } : null;
}

/**
 * 오늘 화면('기다리는 동안')이 쓰는 가장 최근 주간 리포트의 일정. 일정과 관심사 줄만 읽는다(본문 전체를 읽지 않는다).
 * 리포트가 없거나 일정이 없으면 null
 */
export async function latestSchedule(profile: Profile): Promise<ScheduleInput | null> {
  const rows = soft(
    await db
      .from('reports')
      .select('start_date,v:data->v,mine:data->personal,next:data->digest->next,personal:data->digest->personal')
      .eq('user_id', profile.id)
      .eq('period', 'week')
      .eq('status', 'ready')
      .order('start_date', { ascending: false })
      .limit(1),
    'reports schedule',
    [] as { start_date: string; v: number | null; mine: AheadData['personal'] | null; next: ScheduleInput['next'] | null; personal: ScheduleInput['personal'] | null }[],
  );
  const r = rows[0];
  if (!r) return null;
  // 이번 주 리포트: 일정은 그 주 일정·정리에서(글 앞에 'M월 D일'을 붙여 화면이 날짜를 읽게), 관심사는 그 일정의 근거 소식이 닿은 것
  if (r.v === 2) {
    const o = await outlookOf(r.start_date);
    if (!o?.events.length) return null;
    const next = o.events.map((e) => ({ text: `${Number(e.date.slice(5, 7))}월 ${Number(e.date.slice(8, 10))}일 ${e.title}`, ids: e.ids }));
    const personal = (r.mine ?? []).map((p) => ({ about: p.about, ids: p.events.flatMap((k) => o.events[k]?.ids ?? []) }));
    return { start: r.start_date, next, personal };
  }
  if (!r.next?.length) return null;
  return { start: r.start_date, next: r.next, personal: r.personal ?? [] };
}

/** 리포트 화면에서 처음 열었다(오늘 화면 안내 카드를 거둔다). 받은 알림 목록(종)의 그 리포트 알림도 읽음으로 하고 남은 안 읽은 수를 돌려준다 */
export async function markReportSeen(profile: Profile, period: ReportPeriod, start: string): Promise<number> {
  const { error } = await db
    .from('reports')
    .update({ seen_at: new Date().toISOString() })
    .eq('user_id', profile.id)
    .eq('period', period)
    .eq('start_date', start)
    .is('seen_at', null);
  if (error) console.error('[report] seen', error.message);
  return markNotificationsSeen(profile.id, reportPath(start));
}

/**
 * 막 나온 일정 결과 하나(예상과 다른 것·큰 일정 먼저, 같으면 늦게 나온 것: 아침 알림 제목과 같은 차례 core/result resultRank).
 * 나온 지 20시간 안, 알림이 가는 날엔 마지막 알림 저녁 뒤부터(월요일이면 금요일 밤 미국 고용, 2027-01-02). 2026-12-26 점검: 그 주에 앱에 온 회원 중 리포트를 본 사람이 5/18·7/14였고, 오늘 일정 줄은 결과가 나오는 순간 사라졌다.
 * 결과 한 줄은 Free도 본다(2027-01-02, 전엔 나왔다는 것만). 일요일 밤 나온 지난주 일정도 보게 지난주까지. 읽지 못하면 null
 */
export async function justOutResult(now = new Date()): Promise<JustOut | null> {
  const today = kstDate(now);
  const start = aheadStart(today);
  const since = justOutSince(now);
  const weeks = await Promise.all([start, addDays(start, -7)].map(async (week) => ({ week, o: await outlookOf(week).catch(() => null) })));
  const hit = weeks
    .flatMap(({ week, o }) => Object.entries(o?.results ?? {}).map(([k, r]) => ({ week, index: Number(k), at: Date.parse(r.at), r, e: o!.events[Number(k)] })))
    .filter((x) => x.e && x.at <= now.getTime() && x.at > since)
    .sort((a, b) => resultRank(b.e!, b.r) - resultRank(a.e!, a.r) || b.at - a.at)[0];
  if (!hit) return null;
  const title = eventPlainName(hit.e!.title);
  return { start: hit.week, index: hit.index, title, short: justOutLine(title, hit.r.short ?? hit.r.headline), at: hit.at };
}

/**
 * 오늘 화면 '이번 주 일정' 줄기(2026-12-04 시안): 이번 주 리포트 일정(모두에게 같은 report_outlooks) 가운데 오늘부터 앞으로의 것과 결과 알림 상태.
 * 리포트 줄이 없는 회원(Free 포함)도 일정은 본다. 결과 알림은 Premium만 켜져 보이고(Free는 종 위 왕관), 결과가 나왔거나 지난 일정은 종이 없다.
 * 읽지 못하면 빈 배열(오늘 화면은 그대로)
 */
export async function weekRailEvents(profile: Profile, now = new Date()): Promise<WeekEvent[]> {
  const today = kstDate(now);
  const start = aheadStart(today);
  const outlook = await outlookOf(start).catch(() => null);
  if (!outlook?.events.length) return [];
  const premium = profile.plan === 'plus';
  const state = premium ? await eventFollowState(profile.id, start, outlook, now).catch(() => ({}) as Record<number, boolean>) : {};
  const hour = (now.getUTCHours() + 9) % 24;
  return outlook.events
    .map((e, index) => ({ e, index }))
    .filter(({ e }) => e.date >= today)
    .map(({ e, index }) => {
      const clock = eventClock(e);
      return {
        start,
        index,
        date: e.date,
        title: e.title,
        ...(e.watch?.value ? { watch: { label: e.watch.label, value: e.watch.value } } : {}),
        // 오늘 화면 '오늘 일정' 줄(2026-12-19 시안 C1)이 쓰는 시장 예상·발표 시각. 시각은 발표 일정 표에서 온 일정만 안다
        ...(e.expect ? { expect: e.expect } : {}),
        ...(e.expect && e.expectPrev ? { expectPrev: e.expectPrev } : {}),
        ...(clock ? { clock } : {}),
        on: !!state[index],
        // 결과가 나왔거나 지난 일정은 종이 없다(Premium은 상태를 읽은 일정만)
        open: premium ? index in state : followable(e, !!outlook.results?.[String(index)], today, hour, addDays(today, -1)),
      };
    });
}

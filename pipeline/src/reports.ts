import { OPENAI_MODELS } from '@maengo/core/ai';
import { fetchUsReleases, withKnownReleases } from '@maengo/core/calendar';
import { isCategory } from '@maengo/core/categories';
import { contextFacts, personalOn, type UserContext } from '@maengo/core/context';
import { fredExpectPrev, unclearExpect, type FredObs } from '@maengo/core/expect-prev';
import { isImpact } from '@maengo/core/feed';
import { addDays, isPushDay, kstDate } from '@maengo/core/kst';
import { marketDayLines, marketDays } from '@maengo/core/market-days';
import { marketPromptLine } from '@maengo/core/markets';
import { openaiChatJson } from '@maengo/core/openai';
import { reviewDue } from '@maengo/core/outlook-review';
import {
  AHEAD_SCHEMA, AHEAD_SYSTEM, aheadDue, aheadPrompt, aheadPushBody, aheadStart, cleanAhead, cleanOutlook, expectSplit, interestTags, isAheadData, mergeBetter,
  OUTLOOK_SCHEMA, OUTLOOK_SYSTEM, outlookCandidates, outlookPrompt, outlookStyleIssues, pickOutlookNews, pickTeaser, REPORT_PUSH_TITLE,
  type AheadData, type AheadPersonal, type NewsLine, type Outlook, type OutlookCandidate, type PrevEvent, type WatchMention,
} from '@maengo/core/outlook';
import { periodEnd, type ReportPeriod } from '@maengo/core/report';
import { reportPath } from '@maengo/core/sections';
import { REPORT_OPENAI_FROM } from '@maengo/core/site';
import { isLinkTopicId, TOPIC_BY_ID } from '@maengo/core/topics';
import { check, db, selectAll } from './lib/db';
import { earningsDates } from './lib/dart';
import { env } from './lib/env';
import { eventFacts } from './lib/event-facts';
import { marketsFor } from './lib/markets';
import { pushToUser, rememberNotification } from './lib/push';
import { recordOpenAiUsage } from './lib/usage';
import { ratesNow, reviewOutlook, reviewPeriods, type ReviewRun } from './report-review';
import { rateNowLine } from '@maengo/core/rate-way';

// 이번 주 리포트 만들기(2026-11-29 사용자: '지난 거 봐서 뭐해? 이번 주에 어떤 이슈들이 있을지 미리 알려 주는 거', 이름 '이번 주 리포트').
// 예전엔 지난주 받은 소식을 정리했다(2026-11-10~11-29, 그 리포트는 화면에서 다시 볼 수만 있다). 규칙은 packages/core/src/outlook.ts, 정책은 맹고-문서/리포트.md.
// - 서버 스케줄러 작업 reports(하루 한 번 05:00 KST, 월~목. 2026-11-29 사용자 '8시엔 부하가 있어')가 runReports를 부른다: 그 주 일정·정리(report_outlooks, 모두에게 같다)를
//   AI 한 번으로 만들고 회원마다 리포트 줄을 만든다. 알림은 새벽에 보내지 않고 줄에 'pending'으로 남겨 두면 report_push 작업(09:00 KST)이 보낸다(runReportPushes). Premium은 '내 관심사에 닿는 것'까지(회원마다 AI 한 번), Free는 AI 없이
//   관심사에 가장 닿는 일정 하나를 맛보기로 고른다(사용자: Free는 미리 보기 형식으로만, 비용 많이 들이지 않고). Free는 지난 7일에 앱을 연 사람만.
// - 리포트 화면의 '지금 만들기'는 웹이 buildReport를 바로 부른다(apps/web/app/api/report/route.ts). 푸시는 없다.
// - 일정 날짜는 AI가 만들지 않는다: 발표 일정(FRED·금통위·FOMC 표), 지난주 브리핑 확인거리의 날짜, 지난주 소식 글의 날짜로 모은 후보에서 고른다.
// - 모델은 gpt-6-luna만(2026-11-29 사용자 'gemini 쓰지 말고 gpt luna 써'). 일정·정리는 회원 정보가 없어 바로 luna로. Premium '관심사별로 보면'은
//   맞춤 정보·읽은 소식 제목을 보내서 처리방침에 리포트를 OpenAI로 만든다고 알린 시행일(REPORT_OPENAI_FROM, 2026-12-02)부터 붙이고,
//   그 전에 만든 Premium 리포트에는 시행일 아침 작업이 더한다(알림은 다시 보내지 않는다).
// 정리를 못 만들면(오류·시간 초과) 저장하지 않는다: 다음 날 작업이나 화면에서 다시 만든다.

/** Premium 한 사람(내 관심사 AI 한 번)을 만들 시간. 남은 시간이 이보다 적으면 다음 실행에 넘긴다 */
const PREMIUM_MS = 45_000;
/** Free 한 사람(DB만)을 만들 시간 */
const FREE_MS = 5_000;
/** 일정·정리는 칸이 많아 OpenAI 시간을 넉넉히 */
const OPENAI_TIMEOUT_MS = 40_000;
/** 내 관심사에 닿는 것을 만들 때 보내는 지난주 읽은 소식 제목 수 */
const READS_MAX = 10;

/** Premium '관심사별로 보면'(맞춤 정보·읽은 소식 제목을 OpenAI로 보낸다)을 만들 수 있는지: 처리방침 시행일부터 */
export const personalAiOn = (now = new Date()) => kstDate(now) >= REPORT_OPENAI_FROM;

/** gpt-6-luna 한 번. 키가 없거나 실패하면 던지고, clean이 던지면(모양이 안 맞으면) 실패 */
async function generate<T>(req: { system: string; user: string; schema: object; name: string }, clean: (raw: unknown, model: string) => T): Promise<{ value: T; model: string }> {
  if (!env.openaiKey) throw new Error('OpenAI 키 없음');
  const logs: Promise<void>[] = [];
  try {
    const raw = await openaiChatJson<unknown>({
      apiKey: env.openaiKey,
      model: OPENAI_MODELS.report,
      kind: 'report',
      system: req.system,
      user: req.user,
      schema: req.schema,
      name: req.name,
      timeoutMs: OPENAI_TIMEOUT_MS,
      onUsage: (u) => logs.push(recordOpenAiUsage(u)),
    });
    return { value: clean(raw, OPENAI_MODELS.report), model: OPENAI_MODELS.report };
  } finally {
    await Promise.all(logs);
  }
}

async function inIds<T>(ids: number[], read: (chunk: number[]) => PromiseLike<{ data: unknown; error: { message: string } | null }>, what: string): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += 200) out.push(...(check(await read(ids.slice(i, i + 200)), what) as T[]));
  return out;
}

const kstDay = (ts: string) => kstDate(new Date(ts));

// ---- 일정·정리(주마다 한 번, 모두에게 같다) ----

/** 저장된 그 주 일정·정리. 없으면 null */
export async function outlookOf(start: string): Promise<Outlook | null> {
  const row = check(await db.from('report_outlooks').select('data').eq('start_date', start).maybeSingle(), 'report_outlooks') as { data: Outlook } | null;
  return row?.data?.v === 1 ? row.data : null;
}

/** 같은 실행 안에서 여러 회원이 동시에 만들지 않게 */
const making = new Map<string, Promise<Outlook>>();

/**
 * 그 주 일정·정리. 없으면 만들어 저장한다(두 곳에서 같이 만들면 먼저 넣은 쪽을 쓴다). 못 만들면 던진다.
 * reviewUntil: 이때까지 AI 재검토를 하고 저장한다(아침 작업). 없으면(화면의 '지금 만들기', 60초 제한) 규칙만 보고 저장하고, AI 재검토는 report_deep이 곧 한다(retryOutlookReview)
 */
export function buildOutlook(start: string, reviewUntil?: number): Promise<Outlook> {
  const running = making.get(start);
  if (running) return running;
  const job = (async () => {
    const have = await outlookOf(start);
    if (have) return have;
    const made = await composeOutlook(start, { review: { until: reviewUntil } });
    check(await db.from('report_outlooks').upsert({ start_date: start, data: made }, { onConflict: 'start_date', ignoreDuplicates: true }), 'report_outlooks save');
    return (await outlookOf(start)) ?? made;
  })().finally(() => making.delete(start));
  making.set(start, job);
  return job;
}

type SummaryRow = { cluster_id: number; title: string; short: string; category: string; impact: string | null; published_at: string | null; created_at: string };

/**
 * 그 주 일정·정리를 만들고 재검토한다(저장하지 않는다. 시험할 때도 이것만 부른다). 자료: 지난주(월~일) 요약된 소식, 지난주 모든 회원 브리핑의 확인거리,
 * 이번 주 미국 지표 발표일(FRED), 금통위·FOMC 표, 큰 기업 실적 발표 예고(전자공시), 지난주 시장(ECOS), 지난 리포트에서 미리 본 일정(결과를 짚는다). 후보가 없거나 정리를 못 만들면 던진다.
 * 재검토(2026-12-27, core/outlook-review)는 저장하기 전에: 규칙은 늘, AI는 review.until까지 시간이 있을 때
 */
export async function composeOutlook(
  start: string,
  opts: { onRaw?: (raw: unknown, model: string) => void; /** AI에게 준 자료(시험·비교용) */ onPrompt?: (prompt: string) => void; /** 재검토 전 글(시험·비교용) */ onDraft?: (o: Outlook) => void; review?: ReviewRun } = {},
): Promise<Outlook> {
  const from = addDays(start, -7);
  const [summaries, insightRows, us, markets, prevOutlook, earnings] = await Promise.all([
    selectAll<SummaryRow>((f, t) =>
      db
        .from('summaries')
        .select('cluster_id,title,short,category,impact,published_at,created_at')
        .eq('tier', 'basic')
        .gte('created_at', `${from}T00:00:00+09:00`)
        .lt('created_at', `${start}T00:00:00+09:00`)
        .order('cluster_id')
        .range(f, t),
    ),
    selectAll<{ date: string; flows: { watch?: string[]; watchDates?: string[] }[] | null }>((f, t) =>
      db.from('briefing_insights').select('date,flows:data->flows').gte('date', from).lt('date', start).order('user_id').order('date').order('slot').range(f, t),
    ),
    env.fredKey
      ? fetchUsReleases(env.fredKey, start, 6).catch((e: unknown) => {
          console.warn('[reports] FRED 발표 일정 받기 실패', String((e as Error)?.message ?? e).slice(0, 120));
          return withKnownReleases([], start, 6);
        })
      : Promise.resolve(withKnownReleases([], start, 6)),
    // 지난주 시장: 앞앞 주부터 받아 지난주 한 주 등락을 견준다. 키가 없거나 못 받으면 빈 배열(지표 칸 없이 만든다)
    marketsFor(addDays(start, -14), from, addDays(start, -1)),
    outlookOf(from),
    // 큰 기업 실적 발표 예고(전자공시, 2026-12-26)
    earningsDates(env.dartKey, start, addDays(start, 6), kstDate()),
  ]);
  const sizes = new Map(
    (await inIds<{ id: number; size: number | null }>(summaries.map((s) => s.cluster_id), (c) => db.from('clusters').select('id,size').in('id', c), 'clusters size')).map((c) => [c.id, c.size ?? 1]),
  );
  const news: NewsLine[] = summaries.map((s) => ({
    id: s.cluster_id,
    date: kstDay(s.published_at ?? s.created_at),
    title: s.title,
    short: s.short,
    category: isCategory(s.category) ? s.category : 'etc',
    impact: isImpact(s.impact) ? s.impact : null,
    size: sizes.get(s.cluster_id) ?? 1,
  }));
  const watches: WatchMention[] = insightRows.flatMap((r) =>
    (r.flows ?? []).flatMap((f) => (f.watch ?? []).map((text, j) => ({ date: r.date, text, ...(f.watchDates?.[j] ? { due: f.watchDates[j] } : {}) }))),
  );
  const found = outlookCandidates(start, { us, watches, news, earnings });
  if (!found.length) throw new Error('이번 주 일정 후보가 없음');
  // 직전 값·갈래의 기준 숫자·지난 발표 뒤 코스피(통계 원자료, 2026-12-27). 못 받은 칸은 비운다
  const { facts, dayPast, sectors } = await eventFacts(found.map((c) => ({ date: c.date, title: c.text })), start, kstDate());
  const candidates = found.map((c, i) => (facts[i] ? { ...c, facts: facts[i] } : c));
  const picked = pickOutlookNews(news, candidates);
  const marketLines = markets.map((m) => marketPromptLine(m, from)).filter((l): l is string => !!l);
  const prev: PrevEvent[] = (prevOutlook?.events ?? []).map((e, k) => ({ ref: `P${k + 1}`, date: e.date, title: e.title }));
  // 기준금리의 지금 방향을 쓰기 전에 알려 준다(2026-12-27, core/rate-way). 이 줄은 방향을 말한 기사로 세지 않는 꼴이다
  const prompt = [outlookPrompt(start, candidates, picked, marketLines, prev, marketDayLines(marketDays(start)), sectors), rateNowLine(await ratesNow())].filter(Boolean).join('\n\n');
  opts.onPrompt?.(prompt);
  console.info('[reports] 이번 주 일정 후보', start, JSON.stringify({ candidates: candidates.length, calendar: candidates.filter((c) => c.source === 'calendar').length, news: picked.length, markets: markets.length, prev: prev.length }));

  const write = (nudge?: string) =>
    generate({ system: OUTLOOK_SYSTEM, user: nudge ? `${prompt}\n\n${nudge}` : prompt, schema: OUTLOOK_SCHEMA, name: 'week_outlook' }, (raw, model) => {
      opts.onRaw?.(raw, model);
      const out = cleanOutlook(raw, candidates, picked.map((n) => n.id), markets.map((m) => m.key), prev, prompt);
      if (!out) throw new Error(`이번 주 정리 모양이 맞지 않음(${model})`);
      return out;
    });
  const cleaned =
    process.env.NODE_ENV !== 'production' && process.env.REPORT_LOCAL_DIGEST === '1'
      ? { value: localOutlook(candidates), model: 'local' }
      : await tryOutlook(write).then((v) => ((opts.review?.until ?? 0) - Date.now() > RESTYLE_MIN_MS ? betterStyle(v, write) : v));
  // 시장 예상을 찾은 일정은 갈래의 기준도 그 예상으로
  const events = (await withExpectPrev(cleaned.value.events, kstDate())).map(expectSplit);
  const draft: Outlook = { v: 1, start, ...cleaned.value, events, ...(markets.length ? { markets } : {}), ...(dayPast ? { dayPast } : {}), ...(sectors ? { sectors } : {}), items: {}, model: cleaned.model };
  opts.onDraft?.(draft);
  // 직전 값을 미국 통계(FRED)로 넣은 일정은 자료와 견주지 않는다
  const prevTrusted = new Set(events.flatMap((e, i) => (e.expectPrev && e.expectPrev !== cleaned.value.events[i]?.expectPrev ? [i] : [])));
  let made = cleaned.model === 'local' ? draft : await reviewOutlook(draft, { source: prompt, periods: await reviewPeriods(draft, addDays(start, -1)), prevTrusted }, opts.review ?? {});
  // 재검토가 시장 예상을 고쳤으면 직전 값을 그 기준으로 다시
  if (made.review?.notes.some((n) => /\.expect$/.test(n.key) && n.action === 'fixed')) made = { ...made, events: (await withExpectPrev(made.events, kstDate())).map(expectSplit) };
  // 재검토가 승부처를 뺐으면 남은 것 가운데 맨 앞이 승부처
  if (!made.events.some((e) => e.key)) made = { ...made, events: made.events.map((e, i) => (i === 0 ? { ...e, key: true as const } : e)) };
  const byId = new Map(news.map((n) => [n.id, n]));
  const items: Outlook['items'] = {};
  for (const id of [...made.events.flatMap((e) => e.ids), ...made.recap.flatMap((r) => r.ids)]) {
    const n = byId.get(id);
    if (n) items[id] = { title: n.title, category: n.category };
  }
  return { ...made, items };
}

/**
 * 저장한 이번 주 일정의 AI 재검토를 다시(만들 때 시간이 모자랐거나 AI가 실패했을 때, core reviewDue). 그때 적어 둔 자료 글(review.source)과 견준다.
 * 일정 차례 번호(결과·딥리서치·알림 신청이 쓴다)는 바뀌지 않게 일정을 빼지 않고, 딥리서치·결과로 이미 고쳐 쓴 칸은 보지 않는다. 고친 칸만 저장 직전에 다시 읽은 줄에 넣는다
 */
export async function retryOutlookReview(start: string, run: ReviewRun): Promise<void> {
  const o = await outlookOf(start);
  if (!o?.review?.source || !reviewDue(o.review)) return;
  const source = o.review.source;
  const skip = new Set([...(o.headlineFirst ? ['headline'] : []), ...Object.keys({ ...o.deep, ...o.results }).map((k) => `e${Number(k) + 1}`)]);
  const prevTrusted = new Set(o.events.flatMap((e, i) => (e.expectPrev ? [i] : [])));
  const { review, ...made } = await reviewOutlook(o, { source, periods: await reviewPeriods(o, addDays(start, -1)), prevTrusted, keepEvents: true, skip }, { ...run, tries: o.review.tries });
  const fresh = await outlookOf(start);
  if (!fresh) return;
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const pick = <K extends keyof Outlook>(k: K): Pick<Outlook, K> => ({ [k]: same(made[k as keyof typeof made], o[k]) ? fresh[k] : made[k as keyof typeof made] }) as Pick<Outlook, K>;
  const data: Outlook = {
    ...fresh,
    ...pick('headline'),
    ...pick('pushTitle'),
    ...pick('recap'),
    ...pick('economy'),
    events: fresh.events.map((e, i) => (made.events[i] && !same(made.events[i], o.events[i]) ? made.events[i]! : e)),
    // 처음에 규칙이 고친 기록도 남긴다
    review: { ...review!, notes: [...o.review.notes, ...review!.notes] },
  };
  check(await db.from('report_outlooks').update({ data }).eq('start_date', start), 'report_outlooks review');
}

/** 정리 만들기를 세 번까지(2026-12-26 점검: 일정이 적은 12-28 주는 AI가 일정을 하나도 고르지 않아 세 번 중 두 번 실패했다). 다시 할 땐 비우지 말라고 덧붙인다 */
async function tryOutlook<T>(make: (nudge?: string) => Promise<T>): Promise<T> {
  for (let n = 1; ; n++) {
    try {
      return await make(n > 1 ? '[다시] 지난 답은 고른 일정이 없거나 모양이 맞지 않았다. headline과 events를 비우지 않는다. 후보 가운데 증시에 가장 가까운 일정을 하나 이상 고른다.' : undefined);
    } catch (e) {
      console.warn(`[reports] 정리 만들기 ${n}번째 실패`, String((e as Error)?.message ?? e).slice(0, 160));
      if (n >= 3) throw e;
    }
  }
}

/** 말을 다듬느라 한 번 더 쓸 시간: 다시 쓰기 한 번과 재검토까지 남아야 한다(화면의 '지금 만들기'는 60초라 하지 않는다) */
const RESTYLE_MIN_MS = 110_000;

/**
 * 거르기는 넘었지만 남는 게 없는 말(갈림길·시험대, 일정마다 되풀이한 숫자, 무엇보다인지 모를 조건)이 있으면 짚어 주고 한 번 다시 쓰게 한다(2026-12-27, core outlookStyleIssues).
 * 다시 쓴 것 가운데 나아진 칸만 가져온다(core mergeBetter). 실패하면 처음 글 그대로
 */
async function betterStyle<T extends { value: Pick<Outlook, 'headline' | 'pushTitle' | 'events'> }>(first: T, make: (nudge?: string) => Promise<T>): Promise<T> {
  const issues = outlookStyleIssues(first.value);
  if (!issues.length) return first;
  try {
    const again = await make(`[다시] 지난 답에서 고칠 것이다. 이 줄들을 고치고 나머지 규칙은 그대로 지켜 전체를 다시 쓴다.\n${issues.slice(0, 12).map((s) => `- ${s}`).join('\n')}`);
    const value = mergeBetter(first.value, again.value);
    console.info('[reports] 일정 글 다시 씀', JSON.stringify({ before: issues.length, after: outlookStyleIssues(value).length }));
    return { ...first, value };
  } catch (e) {
    console.warn('[reports] 일정 글 다시 쓰기 실패', String((e as Error)?.message ?? e).slice(0, 160));
    return first;
  }
}

/**
 * 시장 예상 옆 직전 값을 미국 지표면 FRED로 계산한 값으로(2026-12-24 사용자 '예상치에 기준이랑 직전 값 붙이는 것도 해줘', core/expect-prev).
 * 일정 하루 전 시점 값만 읽는다. FRED 키가 없거나, 미국 지표가 아니거나, 못 받으면 AI가 소식에서 뽑은 값 그대로. report-deep·report-result도 쓴다.
 * 무엇의 값인지도 기준도 모르는 숫자 하나('미국 GDP·PCE'에 '0.0%', core/expect-prev unclearExpect)는 예상째 뺀다(expect가 빈 말이 된다)
 */
export async function withExpectPrev<T extends { title: string; date: string; expect?: string; expectPrev?: string }>(events: readonly T[], today: string): Promise<T[]> {
  const memo = new Map<string, Promise<readonly FredObs[]>>();
  return Promise.all(
    events.map(async (e) => {
      const prev = (await fredExpectPrev(e, { apiKey: env.fredKey, today, memo })) ?? e.expectPrev;
      if (e.expect && unclearExpect(e.title, e.expect, prev)) {
        console.warn('[reports] 기준 모르는 시장 예상 뺌', e.title.slice(0, 30), e.expect);
        const { expect: _x, expectPrev: _p, ...rest } = e;
        return rest as T;
      }
      return prev ? { ...e, expectPrev: prev } : e;
    }),
  );
}

/** 로컬 화면 확인용(REPORT_LOCAL_DIGEST=1, 운영 빌드에서는 무시): AI 없이 후보 글을 옮긴 정리. 비용 0, 뜻은 없다 */
function localOutlook(candidates: readonly OutlookCandidate[]): Pick<Outlook, 'headline' | 'events' | 'recap'> {
  return {
    headline: '화면 확인용 이번 주 한 줄이에요',
    events: candidates.slice(0, 5).map((c) => ({
      date: c.date,
      title: c.text.slice(0, 30),
      teaser: `${c.text}. 화면 확인용 맛보기 글이에요. 결과에 따라 달라지는 것이 있어요.`,
      detail: '화면 확인용 이어 읽는 글이에요. 결과가 예상보다 높거나 낮을 때 달라지는 것을 적는 자리예요.',
      tags: ['국내 주식'],
      ids: c.ids.slice(0, 1),
      source: c.source,
    })),
    recap: [],
  };
}

// ---- 회원 한 사람 ----

/**
 * 회원 정보를 정리에 쓸지(설정 '맞춤 인사이트')와 회원이 알려 준 사정 문장(내 맞춤 정보).
 * 끄면 사정도, 읽은 소식도 보내지 않는다(개인정보 처리방침 5조). 못 읽으면 끈 것처럼
 */
async function factsOf(userId: string): Promise<{ on: boolean; facts: string[] }> {
  const { data, error } = await db.from('user_context').select('key,value,updated_at').eq('user_id', userId);
  if (error) {
    console.error('[reports] 내 맞춤 정보 읽기 실패', error.message);
    return { on: false, facts: [] };
  }
  const ctx: UserContext = Object.fromEntries((data as { key: string; value: string; updated_at: string }[]).map((r) => [r.key, { value: r.value, updatedAt: r.updated_at }]));
  return personalOn(ctx) ? { on: true, facts: contextFacts(ctx) } : { on: false, facts: [] };
}

/** 관심사 이름(고른 관심·직접 적은 키워드, 내 관심 링크는 빼고) */
async function interestNames(userId: string): Promise<string[]> {
  const rows = check(await db.from('user_topics').select('topic_id').eq('user_id', userId).gt('weight', 0), 'user_topics') as { topic_id: string }[];
  const ids = rows.map((r) => r.topic_id).filter((id) => !isLinkTopicId(id));
  const names = new Map<string, string>();
  const unknown = ids.filter((id) => !TOPIC_BY_ID.has(id));
  for (const id of ids) if (TOPIC_BY_ID.has(id)) names.set(id, TOPIC_BY_ID.get(id)!.name);
  if (unknown.length) for (const r of check(await db.from('topics').select('id,name').in('id', unknown), 'topics') as { id: string; name: string }[]) names.set(r.id, r.name);
  return [...new Set(ids.map((id) => names.get(id)).filter((n): n is string => !!n))].slice(0, 12);
}

/** 지난주(from~to 앞날) 읽거나 들은 소식 제목, 들은 것 먼저 READS_MAX개 */
async function readTitles(userId: string, from: string, to: string): Promise<string[]> {
  const since = `${from}T00:00:00+09:00`;
  const until = `${to}T00:00:00+09:00`;
  const { data, error } = await db
    .from('reads')
    .select('cluster_id,read_at,listened_at')
    .eq('user_id', userId)
    .or(`and(read_at.gte.${since},read_at.lt.${until}),and(listened_at.gte.${since},listened_at.lt.${until})`)
    .limit(60);
  if (error) {
    console.error('[reports] 읽은 소식 읽기 실패', error.message);
    return [];
  }
  const rows = (data as { cluster_id: number; read_at: string | null; listened_at: string | null }[]).sort((a, b) => Number(!!b.listened_at) - Number(!!a.listened_at)).slice(0, READS_MAX);
  if (!rows.length) return [];
  const titles = new Map(
    (check(await db.from('summaries').select('cluster_id,title').eq('tier', 'basic').in('cluster_id', rows.map((r) => r.cluster_id)), 'summaries reads') as { cluster_id: number; title: string }[]).map((s) => [s.cluster_id, s.title]),
  );
  return rows.map((r) => titles.get(r.cluster_id)).filter((t): t is string => !!t);
}

/** Premium '내 관심사에 닿는 것'. 근거(사정·관심 분야·읽은 소식)가 하나도 없으면 부르지 않고 빈 배열 */
async function makePersonal(o: Outlook, facts: string[], interests: string[], reads: string[]): Promise<AheadPersonal[]> {
  if (!facts.length && !interests.length && !reads.length) return [];
  const user = aheadPrompt(o, facts, interests, reads);
  // 재검토를 마친 일정에서 옮겨 쓰는 글이라 AI 재검토는 하지 않고, 자료에 없는 숫자가 든 칸만 뺀다(2026-12-27)
  const { value } = await generate({ system: AHEAD_SYSTEM, user, schema: AHEAD_SCHEMA, name: 'week_ahead_personal' }, (raw) => cleanAhead(raw, o.events.length, user));
  return value;
}

/** ready: 새로 만듦(알림을 보낸다), updated: 있던 리포트에 '관심사별로 보면'을 더함(알림 없음), exists: 그대로 */
export type BuildResult = { status: 'ready'; body: string } | { status: 'updated' } | { status: 'exists' };

/**
 * 한 사람의 이번 주 리포트를 만들어 저장한다. 이미 있으면 'exists'(두 실행이 겹쳐도 먼저 넣은 쪽을 둔다).
 * Premium인데 '관심사별로 보면'이 없는 리포트(Free 때 만들었거나 처리방침 시행일 전에 만든 것)는 그것만 더한다. 정리를 못 만들면 던진다(저장하지 않는다)
 */
export async function buildReport(userId: string, period: ReportPeriod, start: string, opts: { premium: boolean }): Promise<BuildResult> {
  const key = { user_id: userId, period, start_date: start };
  const row = check(await db.from('reports').select('data').match(key).maybeSingle(), 'reports exists') as { data: unknown } | null;
  const old = row && isAheadData(row.data) ? row.data : null;
  const mine = opts.premium && personalAiOn();
  if (row && !(mine && old && old.personal === undefined)) return { status: 'exists' };

  const outlook = await buildOutlook(start);
  const [{ on, facts }, interests] = await Promise.all([factsOf(userId), interestNames(userId)]);
  // 맞춤 인사이트를 껐으면 맞춤 정보 문장은 고르는 데도 쓰지 않는다(관심사 이름만)
  const teaser = old?.teaser ?? pickTeaser(outlook.events, interestTags(on ? [...facts, ...interests] : interests));
  const personal = mine ? await makePersonal(outlook, on ? facts : [], interests, on ? await readTitles(userId, addDays(start, -7), start) : []) : undefined;
  // 앱 안 배너에 쓰는 한 줄은 월요일에 쓴 것(주중에 고쳐 쓴 한 줄엔 결과가 들어 있어 Free에게 샌다, 2026-12-26)
  const data: AheadData = { v: 2, headline: outlook.headlineFirst ?? outlook.headline, teaser, ...(personal ? { personal } : {}), personalized: on };
  const body = aheadPushBody(outlook, data);
  if (row) {
    check(await db.from('reports').update({ data }).match(key), 'reports personal');
    return { status: 'updated' };
  }
  const saved = check(
    await db.from('reports').upsert({ ...key, end_date: periodEnd(period, start), status: 'ready', data }, { onConflict: 'user_id,period,start_date', ignoreDuplicates: true }).select('user_id'),
    'reports save',
  ) as unknown[];
  return saved.length ? { status: 'ready', body } : { status: 'exists' };
}

export interface ReportsRun {
  stats: { users: number; ready: number; updated: number; failed: number; queued: number; later: number };
  unfinished: boolean;
}

/**
 * 서버 스케줄러 작업 reports(하루 한 번 05:00 KST). 월~목에 이번 주 리포트가 없는 회원 것을 만들고(Premium 먼저, Free는 지난 7일에 앱을 연 사람),
 * 새로 만든 줄의 알림은 'pending'으로 남긴다(알림을 켠 사람만, 끈 사람은 'muted'. 보내기는 09:00 runReportPushes). '관심사별로 보면'이 빠진 Premium 리포트(시행일 전에 만든 것)는 그것만 더한다(알림 없음).
 * 일정·정리를 먼저 만들고, 못 만들면 오늘은 그만둔다(다음 날 다시).
 * 시간이 모자라면 unfinished로 알려 다음 실행(5분 뒤)이 잇는다
 */
export async function runReports(now = new Date(), deadline = now.getTime() + 240_000): Promise<ReportsRun> {
  const today = kstDate(now);
  const stats: ReportsRun['stats'] = { users: 0, ready: 0, updated: 0, failed: 0, queued: 0, later: 0 };
  if (!aheadDue(today)) return { stats, unfinished: false };
  const start = aheadStart(today);
  const period: ReportPeriod = 'week';
  const activeSince = addDays(start, -7);
  const all = await selectAll<{ id: string; push_enabled: boolean; plan: string; premium_until: string | null; last_seen_at: string | null }>((f, t) =>
    db.from('profiles').select('id,push_enabled,plan,premium_until,last_seen_at').not('onboarded_at', 'is', null).order('id').range(f, t),
  );
  const isPremium = (u: (typeof all)[number]) => u.plan === 'plus' && (!u.premium_until || Date.parse(u.premium_until) > now.getTime());
  const active = (u: (typeof all)[number]) => !!u.last_seen_at && kstDate(new Date(u.last_seen_at)) >= activeSince;
  const users = [...all.filter(isPremium), ...all.filter((u) => !isPremium(u) && active(u))];
  if (!users.length) return { stats, unfinished: false };

  const have = new Set<string>();
  const lacking = new Set<string>();
  for (let i = 0; i < users.length; i += 100) {
    const rows = check(
      await db.from('reports').select('user_id,v:data->v,mine:data->personal').eq('period', period).eq('start_date', start).in('user_id', users.slice(i, i + 100).map((u) => u.id)),
      'reports have',
    ) as { user_id: string; v: number | null; mine: unknown }[];
    for (const r of rows) {
      have.add(r.user_id);
      if (r.v === 2 && r.mine == null) lacking.add(r.user_id);
    }
  }
  const mineOn = personalAiOn(now);
  const todo = users.filter((u) => !have.has(u.id) || (mineOn && isPremium(u) && lacking.has(u.id)));
  if (!todo.length) return { stats, unfinished: false };

  // 일정·정리(모두 같은 것)를 먼저. 못 만들면 실패로 던진다: 스케줄러가 30분 뒤 다시(하루 세 번까지) 하고 관리자에게 알린다.
  // 2026-12-26 전엔 '그만둠'으로 성공 처리돼 그 주 리포트가 통째로 없을 수 있었다
  try {
    await buildOutlook(start, deadline);
  } catch (e) {
    throw new Error(`이번 주 일정·정리를 못 만듦: ${String((e as Error)?.message ?? e).slice(0, 200)}`);
  }

  let unfinished = false;
  for (const [n, u] of todo.entries()) {
    const premium = isPremium(u);
    if (deadline - Date.now() < (premium ? PREMIUM_MS : FREE_MS)) {
      stats.later += todo.length - n;
      unfinished = true;
      break;
    }
    stats.users++;
    try {
      const r = await buildReport(u.id, period, start, { premium });
      if (r.status === 'updated') stats.updated++;
      if (r.status !== 'ready') continue;
      stats.ready++;
      // 새벽에 알림을 보내지 않는다: 09:00 report_push가 보낸다. 알림을 끈 사람도 대기로 둔다(그때 푸시 없이 받은 알림 목록에만 남기고 'muted', 2026-12-08)
      const { error } = await db.from('reports').update({ push_result: PUSH_PENDING }).match({ user_id: u.id, period, start_date: start });
      if (error) console.error('[reports] 알림 대기 기록', error.message);
      else if (u.push_enabled) stats.queued++;
    } catch (e) {
      stats.failed++;
      console.error(`[reports] 만들기 실패 ${u.id.slice(0, 8)} ${start}: ${String((e as Error).message ?? e).slice(0, 200)}`);
    }
  }
  if (stats.users || stats.later) console.log('[reports]', JSON.stringify({ ...stats, unfinished }));
  return { stats, unfinished };
}

/** 아침 작업이 만든 리포트의 알림 대기 표시(reports.push_result). 화면의 '지금 만들기'로 만든 줄은 null이라 알림을 보내지 않는다 */
const PUSH_PENDING = 'pending';
/** 알림 한 사람 보낼 시간 */
const PUSH_MS = 10_000;

/**
 * 서버 스케줄러 작업 report_push(하루 한 번 09:00 KST, 2026-11-29 사용자: 리포트는 새벽 5시에 만들고 알림은 9시에 따로). 이번 주 리포트 줄 가운데
 * 알림 대기('pending')인 것에 알림을 한 번 보낸다(본문 aheadPushBody). 그 사이 리포트를 이미 열었으면 보내지 않고 'seen', 알림을 껐으면 'muted'.
 * 시간이 모자라면 unfinished로 다음 실행이 잇는다
 */
export async function runReportPushes(now = new Date(), deadline = now.getTime() + 240_000): Promise<{ stats: { pending: number; sent: number; skipped: number; later: number }; unfinished: boolean }> {
  const start = aheadStart(kstDate(now));
  const stats = { pending: 0, sent: 0, skipped: 0, later: 0 };
  const rows = await selectAll<{ user_id: string; data: unknown; seen_at: string | null }>((f, t) =>
    db.from('reports').select('user_id,data,seen_at').eq('period', 'week').eq('start_date', start).eq('push_result', PUSH_PENDING).order('user_id').range(f, t),
  );
  stats.pending = rows.length;
  if (!rows.length) return { stats, unfinished: false };
  const outlook = await outlookOf(start);
  if (!outlook) {
    console.error('[reports] 알림을 보낼 이번 주 일정·정리가 없음', start);
    return { stats, unfinished: false };
  }
  const enabled = new Set<string>();
  for (let i = 0; i < rows.length; i += 100) {
    const ps = check(await db.from('profiles').select('id').eq('push_enabled', true).in('id', rows.slice(i, i + 100).map((r) => r.user_id)), 'profiles push') as { id: string }[];
    for (const p of ps) enabled.add(p.id);
  }
  let unfinished = false;
  // 토·일·공휴일에는 푸시를 보내지 않는다(2026-12-13 사용자 '토, 일은 푸시알림 보내지마', 12-25 '공휴일 알림도 쉬자'). 리포트는 월~목에 만들어 그날 09:00에 보내니 대개 없고, 밀린 줄만 종에 남긴다
  const weekend = !isPushDay(kstDate(now));
  for (const [n, r] of rows.entries()) {
    if (deadline - Date.now() < PUSH_MS) {
      stats.later += rows.length - n;
      unfinished = true;
      break;
    }
    const skip = r.seen_at ? 'seen' : !isAheadData(r.data) ? 'skipped: not v2' : !enabled.has(r.user_id) ? 'muted' : weekend ? 'weekend' : null;
    if (skip) {
      stats.skipped++;
      // 알림을 꺼 둔 사람도 받은 알림 목록(종)에는 남긴다(2026-12-08 사용자 '푸시 꺼둬도 종 알림 쌓게해주자. 그래야 뭐가 들어왔었는지 알수있지'). 이미 연 사람은 남기지 않는다
      if (skip === 'muted' || skip === 'weekend') await rememberNotification(r.user_id, reportPush(start, aheadPushBody(outlook, r.data as AheadData), outlook.pushTitle));
      await setPushResult(r.user_id, start, skip);
      continue;
    }
    if (await notify(r.user_id, start, aheadPushBody(outlook, r.data as AheadData), outlook.pushTitle)) stats.sent++;
  }
  if (stats.pending) console.log('[reports] 알림', JSON.stringify({ ...stats, unfinished }));
  return { stats, unfinished };
}

async function setPushResult(userId: string, start: string, result: string): Promise<void> {
  const { error } = await db.from('reports').update({ push_result: result.slice(0, 200) }).match({ user_id: userId, period: 'week', start_date: start });
  if (error) console.error('[reports] 알림 결과 기록', error.message);
}

/**
 * 이번 주 리포트 알림(하루 안에 못 전하면 버린다: 다음 날 '이번 주 리포트' 알림이 뒤늦게 오지 않게).
 * 제목은 이번 주 승부처 한 줄(2026-12-19 제목 점검: '이번 주 리포트가 나왔어요' 고정 제목은 26번 중 0번 눌렸다), 없으면 '이번 주 리포트 도착'
 */
const reportPush = (start: string, body: string, title?: string) => ({ title: title || REPORT_PUSH_TITLE, body, path: `${reportPath(start)}&from=push`, ttlSeconds: 24 * 3600, collapse: `report-${start}` });

/** 잠깐 실패(retry)면 이만큼 쉬었다가 다시(2026-12-04 점검: 하루 한 번 도는 작업이라 한 번 실패하면 그 주 알림이 사라졌다) */
const PUSH_RETRY_MS = [3_000, 10_000];

/** 리포트 알림 한 번(잠깐 실패면 두 번 더). 결과는 그 리포트 줄에 적는다. 보냈으면 true */
async function notify(userId: string, start: string, body: string, title?: string): Promise<boolean> {
  let result = '';
  for (let tries = 0; tries <= PUSH_RETRY_MS.length; tries++) {
    try {
      // 하루 안에 못 전하면 버린다(다음 날 '이번 주 리포트' 알림이 뒤늦게 오지 않게)
      const r = await pushToUser(userId, reportPush(start, body, title));
      result = 'note' in r ? `${r.status}: ${r.note}` : r.status;
      if (r.status !== 'retry') break;
    } catch (e) {
      result = `error: ${String((e as Error).message ?? e)}`;
      break;
    }
    if (tries < PUSH_RETRY_MS.length) await new Promise((r) => setTimeout(r, PUSH_RETRY_MS[tries]));
  }
  await setPushResult(userId, start, result);
  return result === 'sent';
}

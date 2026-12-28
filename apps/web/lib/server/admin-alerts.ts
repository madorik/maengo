import 'server-only';
import { addDays, kstDate } from '@maengo/core/kst';
import { slotName } from '@maengo/core/sections';
import { aheadStart, type Outlook } from '@maengo/core/outlook';
import { isBaseKey, REVIEW_TRIES_MAX, type OutlookReview } from '@maengo/core/outlook-review';
import { reviewSummary, type BriefingReview, type ReviewNote } from '../briefing-review';
import type { ScriptReview } from '../script-review';
import { type AdminAlert, opsAlerts, type SourceState, type TaskState } from '../admin-ops';
import { paymentNotice, NOTICE_EVENT_TYPES } from '../billing/admin-notice';
import type { RcEvent } from '../billing/revenuecat';
import { MARKET_NAME, slashDay, type MarketKey } from '../market-board';
import type { MarketReview } from '../market-review';
import { trustNotice } from '../trust-notice';
import { db, must } from './db';
import { openInquiries, unsentInquiries } from './inquiry';
import { OPENAI_FLAG } from './openai';

// 관리자 화면 알림(위 막대의 종, components/admin/AlertBell.tsx): Gemini가 막혔는지(크레딧 소진 표시, 하루 지출 상한. 파이프라인 lib/ai-guard.ts와 같은 기준),
// 결제 웹훅을 처리하지 못했는지(app/api/billing/revenuecat), 배송·수집이 멈췄거나 실패가 몰렸는지(판단은 lib/admin-ops.ts),
// 그리고 맨 아래에 최근 결제·무료 체험 시작(2026-12-02, 같은 소식을 관리자 앱으로도 푸시한다 lib/server/billing-notify.ts).

export type { AdminAlert };

const FLAG = 'gemini_blocked';
const BILLING_FLAG = 'billing_webhook_failed';
/** 언론사 여러 곳이 다룬 증시 소식을 브리핑에 못 넣었을 때(pipeline deliveries.ts headlineGuard) */
const HEADLINE_FLAG = 'headline_missed';
/** 출근길이 놓친 큰 소식을 퇴근길이 챙겼을 때 무엇을 왜 놓쳤는지(pipeline deliveries.ts flagMorningMissed, 2026-12-28) */
const MISSED_FLAG = 'morning_missed';
/** 결제 웹훅 실패는 마지막 실패에서 하루 동안 보인다 */
const BILLING_FLAG_MS = 24 * 60 * 60 * 1000;

const kstTime = (d: Date) => d.toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

/**
 * 결제 웹훅을 처리하지 못했을 때 남긴다. RevenueCat이 다시 보내지만 계속 실패하면 돈을 낸 사람이 Premium·맹고를 못 받는다.
 * 기록하다 실패해도 웹훅 응답은 그대로 둔다
 */
export async function flagBillingWebhookFailure(note: string, now = new Date()): Promise<void> {
  const until = new Date(now.getTime() + BILLING_FLAG_MS).toISOString();
  const { error } = await db.from('service_flags').upsert({ key: BILLING_FLAG, until, note: `${kstTime(now)} ${note}`.slice(0, 300) }, { onConflict: 'key' });
  if (error) console.error('service_flags billing_webhook_failed', error.message);
}

export async function adminAlerts(now = new Date()): Promise<AdminAlert[]> {
  const out: AdminAlert[] = [];
  const flags = must(await db.from('service_flags').select('key,until,note').in('key', [FLAG, OPENAI_FLAG, BILLING_FLAG, HEADLINE_FLAG, MISSED_FLAG]), 'service_flags') as { key: string; until: string | null; note: string | null }[];
  const live = (key: string) => flags.find((f) => f.key === key && f.until && Date.parse(f.until) > now.getTime());
  const billing = live(BILLING_FLAG);
  if (billing) {
    out.push({
      title: '결제 웹훅을 처리하지 못했어요',
      detail: `마지막 실패 ${billing.note ?? ''}. RevenueCat이 다시 보내지만, 계속 뜨면 Vercel 로그와 RevenueCat 대시보드(Integrations > Webhooks)를 보세요. 하루 동안 실패가 없으면 사라져요.`,
    });
  }
  const headline = live(HEADLINE_FLAG);
  if (headline) out.push({ title: '큰 소식이 브리핑에서 빠졌어요', detail: `${headline.note ?? ''}. 요약을 만들지 못해 넣지 못했어요. 하루 뒤 사라져요.` });
  const missed = live(MISSED_FLAG);
  if (missed) out.push({ title: '출근길이 놓친 큰 소식이 있었어요', detail: `${missed.note ?? ''}. 퇴근길 브리핑에서 챙겼는지까지 적혀 있어요. 하루 뒤 사라져요.` });
  if (live(OPENAI_FLAG)) {
    out.push({
      title: 'OpenAI 크레딧이 바닥났어요',
      detail: '글과 앵커 원고를 Gemini가 대신 쓰고, 검수와 신뢰 점수는 건너뛰어요. 이번 주 일정 글은 만들지 못해요. OpenAI 결제 화면에서 충전하면 반나절 안에 사라져요.',
    });
  }
  const flag = live(FLAG);
  if (flag?.until) {
    const until = new Date(flag.until).toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit' });
    out.push({
      title: 'Gemini 선불 크레딧이 바닥났어요',
      detail: `요약·임베딩이 멈춰 새 소식이 안 만들어져요. AI Studio에서 충전하세요. ${until}에 다시 해 봐요.`,
    });
  }
  // 파이프라인 지킴이와 같은 셈(음성·소식 물어보기는 웹이 따로 상한을 둔다, pipeline/src/lib/ai-guard.ts)
  const cap = Number(process.env.GEMINI_DAILY_USD_CAP?.trim() || 1);
  const rows = must(await db.from('usage_log').select('est_usd').eq('provider', 'gemini').not('kind', 'in', '(tts,ask)').gte('at', `${kstDate(now)}T00:00:00+09:00`), 'usage_log today') as { est_usd: number | string }[];
  const spent = rows.reduce((n, r) => n + Number(r.est_usd), 0);
  if (spent >= cap) {
    out.push({
      title: `오늘 Gemini 지출이 상한 $${cap}에 닿았어요`,
      detail: `오늘 추정 $${spent.toFixed(2)}. 자정(한국 시간)까지 요약·임베딩을 멈추고 이미 요약된 소식으로만 피드를 만들어요. 상한은 GEMINI_DAILY_USD_CAP.`,
    });
  }
  // 답장 기다리는 문의(관리자 > 운영 탭 아래 문의에서 답장)
  const waiting = await openInquiries().catch(() => 0);
  if (waiting > 0) out.push({ title: `답장을 기다리는 문의가 ${waiting}건 있어요`, detail: '문의 탭에서 AI 초안을 보고 보내면 돼요.', href: '/admin?tab=inquiries' });
  // 문의하기 양식은 DB에 남았지만 운영자 메일로 가지 않은 것(RESEND_API_KEY 없음·도메인 인증 전·Resend 실패)
  const unsent = await unsentInquiries(now).catch(() => 0);
  if (unsent > 0) {
    out.push({
      title: `메일로 보내지 못한 문의가 ${unsent}건 있어요`,
      detail: '최근 7일. 내용과 답장 주소는 문의 탭에 있어요(\'운영자 메일 못 감\'). RESEND_API_KEY와 Resend 도메인 인증을 확인하세요.',
      href: '/admin?tab=inquiries',
    });
  }
  out.push(...(await opsState(now)));
  out.push(...(await reviewNotices(now).catch(() => [])));
  out.push(...(await outlookNotices(now).catch(() => [])));
  out.push(...(await billingNotices(now)));
  return out;
}

/**
 * 오늘 공통 브리핑 검수(2026-12-26, lib/briefing-review.ts): 고친 곳·뺀 곳은 알려만 주고, 그대로 둔 곳(못 고침)·검수 못 함은 확인하라고 띄운다.
 * 공통 브리핑은 회원 줄마다 같은 글이라 브리핑마다 한 줄만 읽는다
 */
async function reviewNotices(now: Date): Promise<AdminAlert[]> {
  const today = kstDate(now);
  const rows = must(
    await db.from('briefing_insights').select('slot,review:data->review').eq('date', today).like('ids', '%|common').order('created_at', { ascending: true }).limit(40),
    'briefing_insights review',
  ) as { slot: 'am' | 'pm'; review: BriefingReview | null }[];
  // 앵커 원고 재검토(같은 날, lib/script-review.ts)는 브리핑마다 한 줄뿐인 공통 원고에 남는다
  // 신뢰 점수의 이레 평균도 이 표에서 낸다(하루 두 줄)
  const { data: anchors } = await db.from('briefing_anchors').select('date,slot,review:data->review').gte('date', addDays(today, 1 - TRUST_DAYS)).lte('date', today);
  const past = (anchors ?? []) as { date: string; slot: 'am' | 'pm'; review: ScriptReview | null }[];
  const scripts = past.filter((x) => x.date === today);
  const out: AdminAlert[] = [];
  for (const slot of ['am', 'pm'] as const) {
    const name = slotName(slot, today);
    out.push(...reviewAlerts(rows.find((x) => x.slot === slot && x.review)?.review, `오늘 ${name} 브리핑`), ...reviewAlerts(scripts.find((x) => x.slot === slot)?.review, `오늘 ${name} 앵커 원고`));
    const trust = trustNotice(rows.find((x) => x.slot === slot && x.review)?.review?.trust, scripts.find((x) => x.slot === slot)?.review?.trust, past.map((x) => x.review), `오늘 ${name}`);
    if (trust) out.push(trust);
  }
  // 증시 '왜 그랬나' 재검토(lib/market-review.ts): 까닭이 같은 시장은 기록도 같아 한 번만
  const { data: markets } = await db.from('market_notes').select('day,key,review').gte('day', addDays(today, -1)).not('review', 'is', null);
  const seen = new Set<string>();
  for (const r of (markets ?? []) as { day: string; key: MarketKey; review: MarketReview }[]) {
    if (seen.has(r.review.at)) continue;
    seen.add(r.review.at);
    const what = `증시 ${MARKET_NAME[r.key]} ${slashDay(r.day)} 분석`;
    if (r.review.error) out.push({ title: `${what}을 재검토하지 못했어요`, detail: `${r.review.error}. 분석은 빼고 까닭 한 줄만 보여요.` });
    else out.push(...reviewAlerts(r.review, what));
  }
  return out;
}

/** 신뢰 점수 평균은 최근 이만큼 */
const TRUST_DAYS = 7;

/** 일정 재검토 소식은 최근 이만큼 */
const OUTLOOK_NOTICE_MS = 48 * 60 * 60 * 1000;

/**
 * 이번 주 일정·딥리서치·결과 재검토(2026-12-27, core/outlook-review.ts): 고친 곳·뺀 곳·못 고친 곳, AI 재검토를 못 한 것(세 번까지 다시 한다), 재검토가 막은 결과.
 * 월요일엔 어제(일요일) 결과가 지난주 줄에 있어 그 주도 읽는다
 */
async function outlookNotices(now: Date): Promise<AdminAlert[]> {
  const start = aheadStart(kstDate(now));
  const rows = must(
    await db.from('report_outlooks').select('start_date,events:data->events,review:data->review,deep:data->deep,results:data->results,watch:data->resultWatch').in('start_date', [start, addDays(start, -7)]).order('start_date', { ascending: false }),
    'report_outlooks review',
  ) as { start_date: string; events: Outlook['events'] | null; review: OutlookReview | null; deep: Outlook['deep'] | null; results: Outlook['results'] | null; watch: Outlook['resultWatch'] | null }[];
  const recent = (at: string) => now.getTime() - Date.parse(at) < OUTLOOK_NOTICE_MS;
  const out: AdminAlert[] = [];
  const add = (r: OutlookReview | null | undefined, what: string) => {
    if (!r || !recent(r.at)) return;
    if (r.error && r.tries) out.push({ title: `${what} AI 재검토를 못 했어요`, detail: `${r.error}. 규칙 검사만 넘은 글이 나갔고, ${r.tries < REVIEW_TRIES_MAX ? '다음 실행 때 다시 해요' : '세 번 해 봐서 더는 하지 않아요'}.` });
    // 기준 숫자(직전 값)가 기사와 다르다: 재검토가 고치지 않고 알려만 준다. 조건과 결과 판정이 이 숫자를 쓰니 따로 먼저 보인다(2026-12-27)
    for (const n of r.notes.filter((x) => isBaseKey(x.key))) out.push({ title: `${what}의 기준 숫자를 확인해 주세요`, detail: `지금 기준 '${n.before}', ${n.problem}.${n.evidence ? ` 기사: '${n.evidence}'` : ''} 맞으면 기준 숫자와 '결과에 따라' 조건을 함께 바꿔야 해요.` });
    out.push(...reviewAlerts({ ...r, error: undefined, notes: r.notes.filter((x) => !isBaseKey(x.key)) }, what));
  };
  for (const row of rows) {
    const name = (k: string) => row.events?.[Number(k)]?.title.split(',')[0] ?? `일정 ${Number(k) + 1}`;
    add(row.review, `${slashDay(row.start_date)} 주 일정`);
    for (const [k, d] of Object.entries(row.deep ?? {})) add((d as { review?: OutlookReview }).review, `딥리서치 '${name(k)}'`);
    for (const [k, r] of Object.entries(row.results ?? {})) add((r as { review?: OutlookReview }).review, `결과 '${name(k)}'`);
    for (const [k, w] of Object.entries(row.watch ?? {})) {
      const b = (w as { blocked?: { at: string; headline: string; problem: string } }).blocked;
      if (b && recent(b.at) && !row.results?.[k]) out.push({ title: `결과 '${name(k)}' 알림을 재검토가 막았어요`, detail: `'${b.headline}': ${b.problem}. 새 기사가 나오면 다시 찾아요.` });
    }
  }
  return out;
}

type ReviewNoteLike = Pick<ReviewNote, 'key' | 'problem' | 'before' | 'after' | 'action'>;

/** 검수 기록 하나를 종 알림으로: 못 한 까닭, 못 고친 곳, 고친 곳·뺀 곳 */
function reviewAlerts(r: BriefingReview | ScriptReview | OutlookReview | null | undefined, what: string): AdminAlert[] {
  if (!r) return [];
  if (r.error) return [{ title: `${what} 검수를 못 했어요`, detail: `${r.error}. 글은 만든 그대로 나갔어요.` }];
  const sum = reviewSummary(r);
  if (!sum) return [];
  const line = (n: ReviewNoteLike) => `${n.key} ${n.problem}${n.before ? `: '${n.before}'` : ''}${n.after ? ` → '${n.after}'` : n.action === 'dropped' ? ' 뺌' : ''}`;
  const lines = (pick: (n: ReviewNoteLike) => boolean) => (r.notes as readonly ReviewNoteLike[]).filter(pick).map(line).join(' / ');
  const out: AdminAlert[] = [];
  if (sum.kept) out.push({ title: `${what}에 못 고친 곳이 ${sum.kept}곳 있어요`, detail: lines((n) => n.action === 'kept') });
  if (sum.fixed + sum.dropped) out.push({ title: `${what} 검수가 ${sum.fixed + sum.dropped}곳을 고쳤어요`, detail: lines((n) => n.action !== 'kept') });
  return out;
}

/** 결제·무료 체험 시작 소식은 최근 이만큼, 새것부터 이만큼까지 */
const NOTICE_DAYS = 7;
const NOTICE_MAX = 20;

/** 최근 결제·무료 체험 시작(RevenueCat 웹훅 원본 billing_events). 제목·내용은 앱 푸시와 같고 끝에 받은 시각을 붙인다 */
async function billingNotices(now: Date): Promise<AdminAlert[]> {
  const since = new Date(now.getTime() - NOTICE_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const rows = must(
    await db
      .from('billing_events')
      .select('user_id,event_at,received_at,payload')
      .in('type', [...NOTICE_EVENT_TYPES])
      .gte('received_at', since)
      .order('received_at', { ascending: false })
      .limit(NOTICE_MAX),
    'billing_events notices',
  ) as { user_id: string | null; event_at: string | null; received_at: string; payload: RcEvent }[];
  return rows.flatMap((r) => {
    const n = paymentNotice(r.payload, r.user_id ?? null);
    return n ? [{ title: n.title, detail: `${n.body} · ${kstTime(new Date(r.event_at ?? r.received_at))}`, href: '/admin?tab=sales' }] : [];
  });
}

/** 자동 작업 전부의 상태·켜 둔 기사 출처·오늘과 지난 7일 배송 결과 수 */
async function opsState(now: Date): Promise<AdminAlert[]> {
  const today = kstDate(now);
  const count = async (q: PromiseLike<{ count: number | null; error: { message: string } | null }>, what: string) => {
    const { count: n, error } = await q;
    if (error) throw new Error(`${what}: ${error.message}`);
    return n ?? 0;
  };
  const jobs = () => db.from('delivery_jobs').select('user_id', { count: 'exact', head: true });
  const [tasks, feeds, total, failedRows, noDevice, noDeviceWeek] = await Promise.all([
    db.from('scheduler_tasks').select('name,enabled,next_run_at,running_since,last_finished_at,last_status,last_error,last_stats'),
    // 회원이 넣은 출처(custom)는 뺀다. 문제 있는 것만 고르는 일은 lib/admin-ops.ts가 한다(출처 서른몇 줄)
    db.from('sources').select('name,fail_count,last_ok_at,last_item_at,last_error').eq('active', true).eq('custom', false).limit(200),
    count(jobs().eq('date', today), 'delivery_jobs today'),
    // 실패는 이유(last_error)까지 읽어 알림에 바로 적는다(하루 수십 건이라 줄을 읽어도 가볍다)
    db.from('delivery_jobs').select('last_error').eq('date', today).eq('status', 'failed').limit(1000),
    count(jobs().eq('date', today).eq('status', 'no_device'), 'delivery_jobs no_device'),
    count(jobs().gte('date', addDays(today, -7)).lt('date', today).eq('status', 'no_device'), 'delivery_jobs no_device week'),
  ]);
  type Row = { name: string; enabled: boolean; next_run_at: string | null; running_since: string | null; last_finished_at: string | null; last_status: string | null; last_error: string | null; last_stats: TaskState['lastStats'] };
  const rows = must(tasks, 'scheduler_tasks') as Row[];
  const states: Record<string, TaskState> = Object.fromEntries(
    rows.map((r) => [r.name, { enabled: r.enabled, nextRunAt: r.next_run_at, runningSince: r.running_since, lastFinishedAt: r.last_finished_at, lastStatus: r.last_status, lastError: r.last_error, lastStats: r.last_stats }]),
  );
  const sources = (must(feeds, 'sources') as { name: string; fail_count: number; last_ok_at: string | null; last_item_at: string | null; last_error: string | null }[]).map(
    (s): SourceState => ({ name: s.name, failCount: s.fail_count, lastOkAt: s.last_ok_at, lastItemAt: s.last_item_at, lastError: s.last_error }),
  );
  const failedErrors = (must(failedRows, 'delivery_jobs failed') as { last_error: string | null }[]).map((r) => r.last_error);
  return opsAlerts({ now, deliveries: states.deliveries ?? null, ingest: states.ingest ?? null, tasks: states, sources, today: { total, failed: failedErrors.length, noDevice, failedErrors }, noDeviceAvg: noDeviceWeek / 7 });
}

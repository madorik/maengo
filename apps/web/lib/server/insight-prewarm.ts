import 'server-only';
import { addDays, kstDate } from '@maengo/core/kst';
import { shownCheck } from '@maengo/core/market-call';
import { briefingInsight, type BriefingInsight } from './briefing-insight';
import { db } from './db';
import { getTodayData } from './feed';
import { loadProfile } from './profile';
import { getUserContext } from './user-context';
import type { PushInsight } from '@maengo/pipeline/deliveries';

// 오늘의 흐름 미리 만들기(2026-11-11 사용자: 성능 1번 — 매일 처음 열 때 인사이트 자리가 몇 초 회색).
// 배송(5분마다, app/api/cron/deliveries)이 오늘 브리핑을 만든 사람의 오늘의 흐름을 그 자리에서 만들어 둔다. 열면 바로 보인다.
// 최근 3일 이상 접속하지 않은 사람은 만들지 않는다(사용자 결정: 안 볼 사람 몫의 Gemini 비용을 쓰지 않게). 그 사람은 열 때 만든다(지금과 같다).
// 한 번에 몇 명씩, 마감 안에서만. 못 한 사람은 다음 실행(5분 뒤)이 잇거나 열 때 만든다.

/** 이 날 이후 접속한 사람만(오늘·어제·그제). 그보다 오래 안 온 사람은 '3일 이상 접속 안 함' */
const ACTIVE_DAYS = 2;
/** 브리핑을 만든 지 이 시간 안의 사람만 본다(오래된 줄을 매번 다시 보지 않게) */
const RECENT_MS = 3 * 3600_000;
/** 한 실행에서 만드는 최대 인원·동시에 만드는 수 */
const MAX_PER_RUN = 12;
const PARALLEL = 3;
/**
 * 한 사람 만드는 데 드는 시간(여유 포함). 마감까지 이보다 적게 남으면 그만둔다.
 * 형식 21(2026-12-04)부터 흐름 3~4개와 탭 내용까지 받아 AI 시간 제한이 40초라 그만큼 남아 있을 때만 시작한다
 */
const PER_USER_MS = 40_000;

// 알림을 끈 사람(muted)도 넣는다(2026-12-06 사용자 '관심사를 분석하고 있어요가 Free는 너무 느려': 알림 끈 Free는 미리 만들기에서 빠져
// 열 때마다 그 자리에서 만들었다(AI만 9~19초). Free는 대부분 알림을 꺼 둔다). 최근 2일 안에 온 사람만이라는 조건은 그대로
// 알림 시각 전에 미리 본 사람(seen)도 넣는다(2026-12-08 알림 시각 고르기: 보내기 전엔 ready라 들어 있었다)
const BUILT = ['ready', 'sending', 'sent', 'no_device', 'muted', 'seen', 'weekend'];

/**
 * 한 사람의 그 브리핑 오늘의 흐름을 읽거나(이미 있으면) 만든다. 만들 수 없는 상황이면 'skipped'(프로필이 없음, 지금 보여 줄 브리핑이
 * 그 브리핑이 아님, 소식이 2개 미만), 만들다 실패했으면 null. 미리 만들기와 알림 문구(pushInsightFor)가 같이 쓴다
 */
export async function insightFor(userId: string, slot: 'am' | 'pm'): Promise<BriefingInsight | 'skipped' | null> {
  const profile = await loadProfile(userId, { provider: 'google', email: null, avatarUrl: null, demo: false });
  if (!profile) return 'skipped';
  const data = await getTodayData(profile);
  // 지금 보여 줄 브리핑이 그 줄의 브리핑일 때만(오전 줄인데 이미 퇴근길 시간이면 열 때 만든다). 오늘 피드가 없어 지난 브리핑을 보여 주는 중이면 건너뛴다
  if (data.carried || data.slot !== slot || data.items.length < 2) return 'skipped';
  const ctx = await getUserContext(profile.id).catch(() => ({}));
  return briefingInsight(profile, data, ctx);
}

/**
 * 알림 문구에 쓸 흐름(2026-11-19 사용자: 알림도 뉴스 제목이 아니라 그 사람이 관심 가질 내용으로). 배송이 알림 직전에 부른다.
 * 흐름이 없거나 만들지 못하면 null → 첫 소식 제목으로 보낸다. 이때 만든 흐름은 저장되니 앱을 열면 같은 글이 맨 위에 보인다(미리 만들기도 건너뛴다)
 */
export async function pushInsightFor(userId: string, slot: 'am' | 'pm'): Promise<PushInsight | null> {
  const made = await insightFor(userId, slot);
  if (!made || made === 'skipped') return null;
  // 알림은 핵심 이슈만(형식 17, 2026-11-27 사용자): 제목은 알림 한 줄(push), 없으면 첫 흐름(핵심 이슈)의 핵심 사실. 본문은 같은 사건의 사실 한 줄(pushNote)
  const fact = made.flows[0]?.fact;
  const second = made.flows[1];
  return {
    headline: made.headline,
    about: made.lead?.about ?? '',
    ...(made.push ? { hook: made.push } : {}),
    ...(made.pushNote ? { note: made.pushNote } : {}),
    ...(fact ? { fact } : {}),
    // 오늘 1분 긴급 브리핑이 같은 국내 장 급변을 알렸으면 퇴근길 알림이 대신 쓴다(pipeline lib/push-copy sameDayShock)
    ...(second?.title ? { next: { title: second.title, ...(second.fact ? { fact: second.fact } : {}) } } : {}),
    // 아침 알림 제목이 밤사이 결과면 그 결과를 다룬 이슈를 연다(pipeline lib/result-news leadNight)
    flows: made.flows.map((f) => ({ title: f.title ?? '', ...(f.fact ? { fact: f.fact } : {}) })),
    // 퇴근길 알림 둘째 줄 '아침 예상 하락 63%, 맞음'(pipeline lib/push-copy morningCheck)
    ...(shownCheck(made.close?.check) ? { check: made.close!.check! } : {}),
  };
}

export async function prewarmInsights(deadline: number): Promise<{ candidates: number; made: number; skipped: number; failed: number }> {
  const out = { candidates: 0, made: 0, skipped: 0, failed: 0 };
  const date = kstDate();
  const { data: jobs, error } = await db
    .from('delivery_jobs')
    .select('user_id,slot')
    .eq('date', date)
    .in('status', BUILT)
    .gte('built_at', new Date(Date.now() - RECENT_MS).toISOString());
  if (error || !jobs?.length) return out;
  const rows = jobs as { user_id: string; slot: 'am' | 'pm' | null }[];
  const ids = [...new Set(rows.map((r) => r.user_id))];

  // 이미 새 형식으로 만든 사람, 최근 3일 이상 안 온 사람은 뺀다
  const [{ data: made }, { data: visits }] = await Promise.all([
    db.from('briefing_insights').select('user_id,slot,data->v').eq('date', date).in('user_id', ids),
    db.from('visits').select('user_id').in('user_id', ids).gte('date', addDays(date, -ACTIVE_DAYS)),
  ]);
  // 그날 그 브리핑의 인사이트가 이미 있으면(형식과 상관없이) 건너뛴다. 인사이트 분석은 하루 두 번(briefing-insight.ts)
  const fresh = new Set(((made ?? []) as { user_id: string; slot: string; v: number | null }[]).map((m) => `${m.user_id}|${m.slot}`));
  const active = new Set(((visits ?? []) as { user_id: string }[]).map((v) => v.user_id));
  const todo = rows.filter((r) => active.has(r.user_id) && !fresh.has(`${r.user_id}|${r.slot ?? 'am'}`)).slice(0, MAX_PER_RUN);
  out.candidates = todo.length;
  if (!todo.length) return out;

  let next = 0;
  const worker = async () => {
    while (next < todo.length && deadline - Date.now() > PER_USER_MS) {
      const job = todo[next++]!;
      try {
        const made = await insightFor(job.user_id, job.slot ?? 'am');
        if (made === 'skipped') out.skipped++;
        else if (made) out.made++;
        else out.failed++;
      } catch (e) {
        out.failed++;
        console.error('[insight-prewarm] 실패', job.user_id.slice(0, 8), String((e as Error)?.message ?? e).slice(0, 200));
      }
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  console.log('[insight-prewarm]', JSON.stringify(out));
  return out;
}

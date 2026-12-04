import { isKoreaMarketShock } from '@maengo/core/feed';
import { kstDate } from '@maengo/core/kst';
import { db, selectAll } from './lib/db';
import { parseFeed } from './lib/feed';
import { fetchText } from './lib/http';
import { mapLimit } from './lib/limit';
import { breakingTitle, marketOpen, nextOpen } from './lib/breaking-time';
import { pushToUser } from './lib/push';

// 장중 급변 알림(Premium, 켠 사람만. 2026-12-04 사용자 '장중 속보알림은 따로 설정에 두자. 켜는 사람만 받을 수 있게' → '프리미엄 기능으로 하자').
// 브리핑 알림은 하루 두 번 고정이라 12-04 코스피 -4.8%·매도 사이드카(14:15)가 17:10에야, 그것도 피드에 든 일부에게만 갔다.
// 평일 장중(09:00~15:40 KST) 10분마다 통신사 최신 RSS 제목에서 국내 장중 급변(core/feed isKoreaMarketShock)을 찾아 하루 한 번까지 보낸다.
// AI를 부르지 않고 통신사 제목 그대로(숫자를 지어낼 일이 없다). 장이 아닌 때는 다음 평일 09:00까지 돌지 않는다(크론은 할 일 있을 때만 부른다).
// 표: profiles.breaking_push, breaking_alerts(하루 한 줄), 작업 줄 scheduler_tasks 'breaking'(마이그레이션 20261204220000)

/** 통신사 최신 RSS(결과 알림 report-result LIVE_FEEDS와 같은 곳) */
const FEEDS: { url: string; outlet: string }[] = [
  { url: 'https://www.yna.co.kr/rss/news.xml', outlet: '연합뉴스' },
  { url: 'https://www.yna.co.kr/rss/economy.xml', outlet: '연합뉴스' },
  { url: 'https://www.newsis.com/RSS/economy.xml', outlet: '뉴시스' },
];
/** 이보다 오래된 기사는 보지 않는다(10분마다 보니 놓치지 않고, 늦은 소식을 '지금'처럼 보내지 않게) */
const FRESH_MS = 40 * 60_000;
/** 알림 유효 시간: 2시간 안에 못 전하면 버린다(장 끝난 뒤 '지금'처럼 오지 않게) */
const TTL_S = 2 * 3600;

type Found = { title: string; url: string; outlet: string; at: Date };

async function findShock(now: Date): Promise<Found | null> {
  const lists = await mapLimit(FEEDS, 3, async (f) => {
    try {
      return parseFeed(await fetchText(f.url, { timeoutMs: 10_000, attempts: 2 }), 'ko').map((e) => ({ e, outlet: f.outlet }));
    } catch (err) {
      console.warn(`[breaking] RSS 실패 ${f.url}: ${String((err as Error).message ?? err).slice(0, 80)}`);
      return [];
    }
  });
  const hits = lists
    .flat()
    .filter(({ e }) => e.publishedAt && now.getTime() - e.publishedAt.getTime() <= FRESH_MS && isKoreaMarketShock(e.title))
    .sort((a, b) => a.e.publishedAt!.getTime() - b.e.publishedAt!.getTime());
  const first = hits[0];
  return first ? { title: breakingTitle(first.e.title), url: first.e.url, outlet: first.outlet, at: first.e.publishedAt! } : null;
}

/** Premium(체험 포함, 기한 안)이고 알림과 장중 급변 알림을 켠 회원 */
async function recipients(now: Date): Promise<string[]> {
  const rows = await selectAll<{ id: string; premium_until: string | null }>((f, t) =>
    db.from('profiles').select('id,premium_until').eq('plan', 'plus').eq('push_enabled', true).eq('breaking_push', true).order('id').range(f, t),
  );
  return rows.filter((r) => !r.premium_until || Date.parse(r.premium_until) > now.getTime()).map((r) => r.id);
}

/** 'M시 M분'(KST, 오후) */
const timeLabel = (at: Date) => {
  const d = new Date(at.getTime() + 9 * 3600_000);
  const h = d.getUTCHours();
  const m = d.getUTCMinutes();
  return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}시${m ? ` ${m}분` : ''}`;
};

/**
 * 서버 스케줄러 작업 breaking(장중 10분마다). 장이 아니거나 오늘 이미 보냈으면 다음 장 시작까지 쉰다(nextRunAt).
 * 급변 기사를 찾으면 오늘 줄(breaking_alerts)을 먼저 잡고(두 실행이 겹쳐도 한 번만) 켠 사람에게 보낸다
 */
export async function runBreaking(now = new Date()): Promise<{ stats: Record<string, unknown>; nextRunAt?: Date }> {
  const stats: Record<string, unknown> = { open: marketOpen(now) };
  if (!marketOpen(now)) return { stats, nextRunAt: nextOpen(now) };
  const date = kstDate(now);
  const { data: sentToday, error } = await db.from('breaking_alerts').select('date').eq('date', date).maybeSingle();
  if (error) throw new Error(`breaking_alerts: ${error.message}`);
  if (sentToday) return { stats: { ...stats, already: true }, nextRunAt: nextOpen(now) };
  const found = await findShock(now);
  if (!found) return { stats: { ...stats, found: false } };
  // 오늘 줄을 먼저 잡는다(이미 있으면 다른 실행이 보냈다)
  const { data: claimed, error: claimError } = await db
    .from('breaking_alerts')
    .upsert({ date, title: found.title, url: found.url, outlet: found.outlet }, { onConflict: 'date', ignoreDuplicates: true })
    .select('date');
  if (claimError) throw new Error(`breaking_alerts 잡기: ${claimError.message}`);
  if (!claimed?.length) return { stats: { ...stats, already: true }, nextRunAt: nextOpen(now) };
  // 잡은 뒤 보내다 실패하면(대상 읽기 실패·하나도 못 보냄) 오늘 줄을 놓아 다음 실행(10분 뒤)이 다시 하게 한다(2026-12-04 리뷰: 그날 알림이 영영 없었다)
  const release = async (why: string) => {
    const { error: delError } = await db.from('breaking_alerts').delete().eq('date', date);
    console.warn(`[breaking] ${date} 보내기 실패(${why}) → 다음 실행이 다시${delError ? `, 놓기도 실패: ${delError.message}` : ''}`);
  };
  let users: string[];
  try {
    users = await recipients(now);
  } catch (e) {
    await release(String((e as Error)?.message ?? e).slice(0, 120));
    throw e;
  }
  let sent = 0;
  await mapLimit(users, 5, async (id) => {
    const r = await pushToUser(id, {
      title: found.title,
      body: `${found.outlet} · ${timeLabel(found.at)}`,
      path: '/today?from=breaking',
      ttlSeconds: TTL_S,
      collapse: `breaking-${date}`,
    }).catch(() => null);
    if (r?.status === 'sent') sent++;
  });
  if (users.length && !sent) {
    await release('한 명도 못 보냄');
    return { stats: { ...stats, found: found.title, sent, users: users.length } };
  }
  const { error: sentError } = await db.from('breaking_alerts').update({ sent }).eq('date', date);
  if (sentError) console.warn(`[breaking] 보낸 수 기록 실패: ${sentError.message}`);
  console.log(`[breaking] ${date} ${found.title} (알림 ${sent}/${users.length})`);
  return { stats: { ...stats, found: found.title, sent, users: users.length }, nextRunAt: nextOpen(now) };
}

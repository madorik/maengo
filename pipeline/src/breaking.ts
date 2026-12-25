import { OPENAI_MODELS } from '@maengo/core/ai';
import { isKoreaMarketShock } from '@maengo/core/feed';
import { addDays, kstDate } from '@maengo/core/kst';
import { bigMove, recentAbsMoves, type DailyBar } from '@maengo/core/market-call';
import { openaiChatJson } from '@maengo/core/openai';
import {
  cleanUrgentBody,
  composeUrgent,
  HALT_FIRED,
  pickUrgentWhy,
  URGENT_NAME,
  URGENT_SCHEMA,
  URGENT_SYSTEM,
  URGENT_TOP_LEVEL,
  URGENT_VERSION,
  urgentLevel,
  urgentPrompt,
  urgentTimeLabel,
  type UrgentAnchor,
  type UrgentArticle,
} from '@maengo/core/urgent';
import { db, selectAll } from './lib/db';
import { env } from './lib/env';
import { extractArticle } from './lib/extract';
import { parseFeed } from './lib/feed';
import { fetchText } from './lib/http';
import { mapLimit } from './lib/limit';
import { afterClose, backgroundFits, breakingTitle, marketOpen, nextOpen, notUrgentTitle } from './lib/breaking-time';
import { pushToUser, rememberNotification } from './lib/push';
import { recordOpenAiUsage } from './lib/usage';

// 장중 급변 알림(처음엔 Premium, 켠 사람만. 2026-12-04 사용자 '장중 속보알림은 따로 설정에 두자. 켜는 사람만 받을 수 있게' → '프리미엄 기능으로 하자').
// 브리핑 알림은 하루 두 번 고정이라 12-04 코스피 -4.8%·매도 사이드카(14:15)가 17:10에야, 그것도 피드에 든 일부에게만 갔다.
// 평일 장중(09:00~15:40 KST) 10분마다 통신사 최신 RSS 제목에서 국내 장중 급변(core/feed isKoreaMarketShock)을 찾아 보낸다.
// 같은 날 두 번째부터는 더 센 단계로 번졌을 때만(2026-12-25 사용자 '번지면 한 번 더 보내게': 지수 급변 → 사이드카 → 서킷브레이커 1·2·3단계, core/urgent.ts urgentLevel).
// 2026-12-17부터 제목 뒤쪽 코스닥('…코스닥 3%대↑')도 잡고, 시세 줄·마감 기사·15:30 뒤 기사는 보내지 않는다(lib/breaking-time notUrgentTitle·afterClose).
// AI를 부르지 않고 통신사 제목 그대로(숫자를 지어낼 일이 없다). 장이 아닌 때는 다음 평일 09:00까지 돌지 않는다(크론은 할 일 있을 때만 부른다).
// 표: breaking_alerts(하루 한 줄, 번지면 그 줄을 새 원고·단계로 바꾼다, level 칸은 마이그레이션 20261225190000), 작업 줄 scheduler_tasks 'breaking'(마이그레이션 20261204220000). profiles.breaking_push는 2026-12-12부터 쓰지 않는다(아래)
// 2026-12-09 1분 긴급 브리핑(사용자 '1번 1분 긴급 브리핑, 2번 종 알림에만 추가(옆엔 프리미엄 아이콘), 3번 띄워', core/urgent.ts):
// 급변을 찾으면 통신사 기사 셋까지 읽어 루나가 앵커 원고를 쓰고(breaking_alerts.anchor, 마이그레이션 20261209180000), 웹이 음성을 여·남 목소리로 만든 뒤(onUrgentSaved)
// 켠 Premium에게 알림을 보낸다. 그 밖의 회원(Free, 안 켠 Premium)은 알림 없이 종(받은 알림 목록)에만 남긴다. 원고를 못 쓰면 예전처럼 제목 알림만(종도 켠 사람만).
// 2026-12-12 사용자 '푸시알림은 Free도 받게 하자. 그런데 이유는 프리미엄만 보게하고 프리미엄으로 유도하는 버튼 보여주자' → '장중급변알림 설정 제거해 그냥 알림 켠 옵션으로 대응하자':
// 따로 켜는 설정을 없애고 앱 알림을 켠 회원 모두(Free·Premium)에게 보낸다. 원인 문장은 Premium만(core/urgent.ts urgentFreePart, 화면은 Free에게 Premium 권유). 알림을 끈 회원은 종에만.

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

/** 원고 재료로 같이 읽는 국내 증시 기사(급변 기사 말고): 이 안에 나온 것만, 둘까지 */
const RELATED_MS = 90 * 60_000;
const RELATED_MAX = 2;
const ARTICLE_CHARS = 2_500;
const KR_MARKET = /(코스피|코스닥|국내 증시|유가증권시장|사이드카|서킷\s?브레이커)/;
/**
 * 원인 재료([배경], 2026-12-11): 급변 전에 맹고가 모은 해외 시장 소식. 아침 급변은 대개 밤사이 미국 증시가 까닭인데
 * 통신사 개장 기사는 '美 증시 급락에'까지만 써서 원고의 왜가 거기서 멈췄다(그날 맹고엔 이미 '뉴욕증시, 추가 긴축·AI 투자 불안에 일제히 급락'이 있었다).
 * 제목은 넷까지(같은 묶음은 하나), 본문은 가장 최근 것 하나만 읽는다.
 * 2026-12-12부터 급변 기사가 오전 10시 전일 때만 넘긴다(lib/breaking-time backgroundFits): 오후 급락에 밤사이 소식이 원인처럼 붙지 않게
 */
const BACKGROUND_MS = 14 * 3600_000;
const BACKGROUND_MAX = 4;
const BACKGROUND_CHARS = 1_500;
/** PostgREST imatch(대소문자 무시 정규식)로 DB에서 거른다 */
const OVERSEAS = '(뉴욕\\s?증시|미\\s?증시|미국\\s?증시|美\\s?증시|나스닥|다우|S&P|월가|연준|FOMC|국제유가|닛케이|중국\\s?증시|홍콩\\s?증시)';
/** 그날 줄(원고 포함)을 두는 기간: 소식 보관과 같은 14일 */
const KEEP_DAYS = 14;

/** 급변 기사(가장 센 단계 중 가장 먼저 나온 것, accept가 있으면 그것을 넘는 것만: 오늘 보낸 것보다 센 단계)와, 같이 읽을 최근 국내 증시 기사(related, 최신부터) */
async function findShock(now: Date, accept?: (title: string) => boolean): Promise<(Found & { related: Found[] }) | null> {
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
    .filter(({ e }) => e.publishedAt && now.getTime() - e.publishedAt.getTime() <= FRESH_MS && isKoreaMarketShock(e.title) && !notUrgentTitle(e.title) && !afterClose(e.publishedAt) && (!accept || accept(breakingTitle(e.title))))
    .sort((a, b) => a.e.publishedAt!.getTime() - b.e.publishedAt!.getTime());
  // 한 번에 여러 단계가 보이면 가장 센 것부터(지수 급변과 사이드카가 같이 보이면 사이드카로 한 번, 10분 뒤 또 보내지 않게)
  const top = Math.max(0, ...hits.map(({ e }) => urgentLevel(breakingTitle(e.title))));
  const first = hits.find(({ e }) => urgentLevel(breakingTitle(e.title)) === top);
  if (!first) return null;
  const seen = new Set([first.e.url]);
  const related = lists
    .flat()
    .filter(({ e }) => e.publishedAt && now.getTime() - e.publishedAt.getTime() <= RELATED_MS && KR_MARKET.test(e.title))
    .sort((a, b) => b.e.publishedAt!.getTime() - a.e.publishedAt!.getTime())
    .filter(({ e }) => (seen.has(e.url) ? false : (seen.add(e.url), true)))
    .slice(0, RELATED_MAX)
    .map(({ e, outlet }) => ({ title: breakingTitle(e.title), url: e.url, outlet, at: e.publishedAt! }));
  return { title: breakingTitle(first.e.title), url: first.e.url, outlet: first.outlet, at: first.e.publishedAt!, related };
}

const num = (s: unknown) => Number(String(s ?? '').replaceAll(',', '').replace('+', ''));

/** 네이버 증권 지수 지금 등락(%)과 최근 일별 시세. 못 받으면 null */
async function indexNow(code: 'KOSPI' | 'KOSDAQ'): Promise<{ pct: number; bars: DailyBar[] } | null> {
  try {
    const [basic, daily] = await Promise.all([
      fetchText(`https://m.stock.naver.com/api/index/${code}/basic`, { timeoutMs: 5_000, attempts: 2 }).then((t) => JSON.parse(t) as { fluctuationsRatio?: string; compareToPreviousPrice?: { name?: string } }),
      fetchText(`https://m.stock.naver.com/api/index/${code}/price?pageSize=22&page=1`, { timeoutMs: 5_000, attempts: 2 }).then((t) => JSON.parse(t) as { localTradedAt?: string; openPrice?: string; closePrice?: string }[]),
    ]);
    const raw = num(basic.fluctuationsRatio);
    if (!Number.isFinite(raw)) return null;
    const pct = basic.compareToPreviousPrice?.name === 'FALLING' ? -Math.abs(raw) : raw;
    // 오늘 줄(장중 값)은 빼고 지난 거래일만
    const today = kstDate();
    const bars = (Array.isArray(daily) ? daily : [])
      .map((r) => ({ day: String(r.localTradedAt ?? '').slice(0, 10), open: num(r.openPrice), close: num(r.closePrice) }))
      .filter((b) => b.day && b.day < today && b.close > 0 && b.open > 0);
    return { pct, bars };
  } catch (e) {
    console.warn(`[breaking] 지수 숫자 받기 실패 ${code}: ${String((e as Error)?.message ?? e).slice(0, 80)}`);
    return null;
  }
}

/**
 * 기사 제목의 급변을 실제 지수로 확인한다(2026-12-25 사용자 '모두 다 해', 보고서 제안 4): 고정 3% 대신 최근 20거래일 평균 등락폭의 1.5배(적어도 3%, core/market-call bigMove).
 * 2026년 하반기엔 코스피가 3% 넘게 움직인 날이 세 거래일에 한 번꼴이라 고정 기준이면 알림이 너무 잦다. 사이드카·서킷브레이커 발동은 그대로 보낸다.
 * 숫자를 못 받으면 예전처럼 제목만으로 보낸다
 */
async function confirmMove(title: string): Promise<{ ok: boolean; note: string }> {
  if (HALT_FIRED.test(title)) return { ok: true, note: 'halt' };
  const codes: ('KOSPI' | 'KOSDAQ')[] = /코스닥/.test(title) ? (/코스피/.test(title) ? ['KOSPI', 'KOSDAQ'] : ['KOSDAQ']) : ['KOSPI'];
  const got = await Promise.all(codes.map(indexNow));
  if (got.every((g) => !g)) return { ok: true, note: 'no_data' };
  const notes: string[] = [];
  for (const [k, g] of got.entries()) {
    if (!g) continue;
    const recent = recentAbsMoves(g.bars, 20);
    notes.push(`${codes[k]} ${g.pct}% (최근 평균 ${(recent.reduce((a, b) => a + b, 0) / Math.max(1, recent.length)).toFixed(2)}%)`);
    if (bigMove(g.pct, recent)) return { ok: true, note: notes.join(', ') };
  }
  return { ok: false, note: notes.join(', ') };
}

/** 급변 전 14시간 안에 맹고가 모은 해외 시장 소식(원인 재료). 국내 증시 기사는 [기사]가 다루니 뺀다. 오전 10시 뒤 급변이거나 못 읽으면 빈 목록(원고는 [기사]만으로) */
async function background(found: Found): Promise<UrgentArticle[]> {
  if (!backgroundFits(found.at)) return [];
  const { data, error } = await db
    .from('items')
    .select('title,canonical_url,published_at,cluster_id,sources(name)')
    .gte('published_at', new Date(found.at.getTime() - BACKGROUND_MS).toISOString())
    .lte('published_at', found.at.toISOString())
    .filter('title', 'imatch', OVERSEAS)
    .order('published_at', { ascending: false })
    .limit(40);
  if (error) {
    console.warn(`[breaking] 배경 소식 읽기 실패: ${error.message.slice(0, 120)}`);
    return [];
  }
  type Row = { title: string; canonical_url: string; published_at: string | null; cluster_id: number | null; sources: { name: string } | { name: string }[] | null };
  const seen = new Set<string>();
  const picked = ((data ?? []) as Row[])
    .filter((r) => r.published_at && !KR_MARKET.test(r.title))
    .filter((r) => {
      const key = r.cluster_id ? `c${r.cluster_id}` : breakingTitle(r.title);
      return seen.has(key) ? false : (seen.add(key), true);
    })
    .slice(0, BACKGROUND_MAX);
  const first = picked[0];
  const body = first ? await extractArticle(first.canonical_url, BACKGROUND_CHARS).catch(() => '') : '';
  return picked.map((r, i) => {
    const src = Array.isArray(r.sources) ? r.sources[0] : r.sources;
    return { title: breakingTitle(r.title), outlet: src?.name ?? '뉴스', at: r.published_at!, body: i === 0 ? body : '' };
  });
}

/**
 * 1분 긴급 브리핑 원고(core/urgent.ts): 급변 기사와 최근 국내 증시 기사, 그 전의 해외 시장 소식([배경])을 읽어 루나가 본문을 쓰고, 첫·끝 문장과 사이드카 풀이를 붙인다.
 * 원인 문장(why)은 화면 원고 시트가 형광펜을 긋는다. 못 쓰면 null(키 없음·기사를 못 읽음·검사에서 너무 많이 빠짐)
 */
async function writeUrgent(found: Found, others: Found[]): Promise<UrgentAnchor | null> {
  if (!env.openaiKey) return null;
  const [docs, bg] = await Promise.all([
    mapLimit([found, ...others], 3, async (f) => ({ f, body: await extractArticle(f.url, ARTICLE_CHARS).catch(() => '') })),
    background(found).catch(() => []),
  ]);
  const articles: UrgentArticle[] = docs.map(({ f, body }) => ({ title: f.title, outlet: f.outlet, at: f.at.toISOString(), body }));
  if (!articles[0]?.body) return null;
  const source = urgentPrompt(articles, bg);
  const raw = await openaiChatJson<unknown>({
    apiKey: env.openaiKey,
    model: OPENAI_MODELS.anchor,
    kind: 'urgent',
    system: URGENT_SYSTEM,
    user: source,
    schema: URGENT_SCHEMA,
    name: 'urgent_script',
    timeoutMs: 60_000,
    effort: 'medium',
    onUsage: (u) => void recordOpenAiUsage(u),
  });
  const body = cleanUrgentBody(raw, source);
  if (!body) return null;
  const time = urgentTimeLabel(found.at);
  const why = pickUrgentWhy(raw, body);
  return {
    v: URGENT_VERSION,
    paragraphs: composeUrgent(body, time, `${found.title} ${articles[0].body}`),
    time,
    at: new Date().toISOString(),
    ...(why ? { why } : {}),
  };
}

/** 종에만 남길 회원(알림을 받는 사람 빼고 모두: 앱 알림을 끈 회원) */
async function everyone(): Promise<string[]> {
  return (await selectAll<{ id: string }>((f, t) => db.from('profiles').select('id').order('id').range(f, t))).map((r) => r.id);
}

/** 앱 알림을 켠 회원 모두(Free·Premium, 2026-12-12부터. 그 전엔 장중 급변 알림을 켠 Premium만) */
async function recipients(): Promise<string[]> {
  return (await selectAll<{ id: string }>((f, t) => db.from('profiles').select('id').eq('push_enabled', true).order('id').range(f, t))).map((r) => r.id);
}

/** 1분 긴급 브리핑 음성을 만들 때 기다리는 최대 시간(그 뒤엔 알림부터 보내고, 누른 사람은 그 자리에서 만든 음성을 듣는다) */
const AUDIO_WAIT_MS = 150_000;

/** 원고를 저장한 뒤 웹이 할 일(음성 미리 만들기, app/api/cron/scheduler). 파이프라인은 웹 코드를 가져오지 않는다 */
export type OnUrgentSaved = (date: string, anchor: UrgentAnchor) => Promise<void>;

/** 오늘 줄(breaking_alerts). level 칸은 마이그레이션 20261225190000 뒤에만 있다 */
type SentRow = { date: string; title: string; url: string; outlet: string | null; anchor: UrgentAnchor | null; level?: number | null };

/** 칸이 없다는 오류(마이그레이션 전): 그 칸 없이 다시 한다 */
const missingColumn = (e: { message?: string; code?: string } | null, col: string) => !!e && (e.code === '42703' || e.code === 'PGRST204' || new RegExp(`\\b${col}\\b`).test(e.message ?? ''));

/**
 * 서버 스케줄러 작업 breaking(장중 10분마다). 장이 아니면 다음 장 시작까지 쉰다(nextRunAt).
 * 급변 기사를 찾으면 오늘 줄(breaking_alerts)을 먼저 잡고(두 실행이 겹쳐도 한 번만) 켠 사람에게 보낸다.
 * 2026-12-25부터 이미 보낸 날에도 계속 보다가, 그보다 센 단계로 번지면(지수 급변 → 사이드카 → 서킷브레이커 1·2·3단계, core/urgent.ts urgentLevel) 한 번 더 보낸다.
 * 가장 센 단계(서킷브레이커 3단계)를 보냈으면 다음 장까지 쉰다
 */
export async function runBreaking(now = new Date(), deadline = now.getTime() + 280_000, onUrgentSaved?: OnUrgentSaved): Promise<{ stats: Record<string, unknown>; nextRunAt?: Date }> {
  const stats: Record<string, unknown> = { open: marketOpen(now) };
  if (!marketOpen(now)) return { stats, nextRunAt: nextOpen(now) };
  const date = kstDate(now);
  const { data: sentToday, error } = await db.from('breaking_alerts').select('*').eq('date', date).maybeSingle();
  if (error) throw new Error(`breaking_alerts: ${error.message}`);
  const prev = (sentToday as SentRow | null) ?? null;
  // 오늘 이미 보낸 가장 센 단계(칸이 없으면 그 제목으로 어림)
  const prevLevel = prev ? Number(prev.level) || urgentLevel(prev.title) : 0;
  if (prev) stats.sentLevel = prevLevel;
  if (prevLevel >= URGENT_TOP_LEVEL) return { stats: { ...stats, already: true }, nextRunAt: nextOpen(now) };
  const found = await findShock(now, prev ? (title) => urgentLevel(title) > prevLevel : undefined);
  if (!found) return { stats: { ...stats, found: false } };
  const level = urgentLevel(found.title);
  stats.level = level;
  // 제목의 급변을 실제 지수로 확인(평소 변동성의 1.5배)
  const move = await confirmMove(found.title);
  stats.move = move.note;
  if (!move.ok) {
    console.info(`[breaking] 평소 변동성 안이라 보내지 않음: ${found.title} / ${move.note}`);
    return { stats: { ...stats, found: true, small: true } };
  }
  // 오늘 줄을 먼저 잡는다(이미 있으면 다른 실행이 보냈다). 번짐이면 단계만 먼저 올리고, 새 원고가 생기면 제목·원고를 바꾼다(그 사이엔 앞 원고가 그대로 보인다)
  if (!prev) {
    const row: Record<string, unknown> = { date, title: found.title, url: found.url, outlet: found.outlet };
    const claim = (withLevel: boolean) =>
      db
        .from('breaking_alerts')
        .upsert(withLevel ? { ...row, level } : row, { onConflict: 'date', ignoreDuplicates: true })
        .select('date');
    let { data: claimed, error: claimError } = await claim(true);
    if (missingColumn(claimError, 'level')) ({ data: claimed, error: claimError } = await claim(false));
    if (claimError) throw new Error(`breaking_alerts 잡기: ${claimError.message}`);
    if (!claimed?.length) return { stats: { ...stats, already: true } };
    // 14일 지난 줄(원고 포함)을 지운다
    const { error: pruneError } = await db.from('breaking_alerts').delete().lt('date', addDays(date, -KEEP_DAYS));
    if (pruneError) console.warn(`[breaking] 지난 줄 지우기 실패: ${pruneError.message}`);
  } else {
    const { data: claimed, error: claimError } = await db.from('breaking_alerts').update({ level }).eq('date', date).eq('level', prevLevel).select('date');
    if (claimError) {
      console.warn(`[breaking] 번짐 알림 잡기 실패(마이그레이션 20261225190000 전?): ${claimError.message}`);
      return { stats: { ...stats, found: found.title, escalate: false } };
    }
    if (!claimed?.length) return { stats: { ...stats, already: true } };
    console.info(`[breaking] ${date} 단계 ${prevLevel} → ${level}로 번짐: ${found.title}`);
  }
  // 1분 긴급 브리핑: 원고 → 저장 → 음성(기다리는 데 한도) → 알림. 어디서 막혀도 알림은 보낸다
  const anchor = await writeUrgent(found, found.related).catch((e) => {
    console.warn(`[breaking] 원고 실패: ${String((e as Error)?.message ?? e).slice(0, 120)}`);
    return null;
  });
  let saved = false;
  if (anchor) {
    const patch = prev ? { anchor, title: found.title, url: found.url, outlet: found.outlet } : { anchor };
    const { error: saveError } = await db.from('breaking_alerts').update(patch).eq('date', date);
    if (saveError) console.warn(`[breaking] 원고 저장 실패(마이그레이션 20261209180000 전?): ${saveError.message}`);
    saved = !saveError;
  }
  if (saved && anchor && onUrgentSaved) {
    const wait = Math.max(0, Math.min(AUDIO_WAIT_MS, deadline - Date.now() - 40_000));
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([
      onUrgentSaved(date, anchor).catch((e) => console.warn(`[breaking] 음성 미리 만들기 실패: ${String((e as Error)?.message ?? e).slice(0, 120)}`)),
      new Promise<void>((r) => (timer = setTimeout(r, wait))),
    ]).finally(() => clearTimeout(timer));
  }
  stats.urgent = saved;
  // 잡은 뒤 보내다 실패하면(대상 읽기 실패·하나도 못 보냄) 오늘 줄을 놓아 다음 실행(10분 뒤)이 다시 하게 한다(2026-12-04 리뷰: 그날 알림이 영영 없었다).
  // 번짐이면 줄을 지우지 않고 앞 단계·앞 원고로 되돌린다
  const release = async (why: string) => {
    const { error: undoError } = prev
      ? await db
          .from('breaking_alerts')
          .update({ level: prevLevel, ...(saved ? { title: prev.title, url: prev.url, outlet: prev.outlet, anchor: prev.anchor } : {}) })
          .eq('date', date)
      : await db.from('breaking_alerts').delete().eq('date', date);
    console.warn(`[breaking] ${date} 보내기 실패(${why}) → 다음 실행이 다시${undoError ? `, 놓기도 실패: ${undoError.message}` : ''}`);
  };
  let users: string[];
  try {
    users = await recipients();
  } catch (e) {
    await release(String((e as Error)?.message ?? e).slice(0, 120));
    throw e;
  }
  let sent = 0;
  // 번짐 알림은 주소에 단계(n)를 붙인다: 종에 따로 남고(once), 오늘 화면 토스트가 한 번 더 뜬다(apps/web/components/app/UrgentToast.tsx)
  const urgentPath = `/today?from=breaking&urgent=${date}${prev ? `&n=${level}` : ''}`;
  const msg = {
    title: found.title,
    body: saved ? `${URGENT_NAME} · ${found.outlet} ${urgentTimeLabel(found.at)}` : `${found.outlet} · ${urgentTimeLabel(found.at)}`,
    // 원고가 있으면 오늘 화면의 1분 긴급 브리핑 토스트로(urgent=날짜: 종에서 다른 날 눌러도 그날 것, apps/web/components/app/UrgentToast.tsx)
    path: saved ? urgentPath : '/today?from=breaking',
  };
  // 번짐 알림은 앞 알림을 덮지 않고 새로 뜬다
  const collapse = prev ? `breaking-${date}-${level}` : `breaking-${date}`;
  await mapLimit(users, 5, async (id) => {
    const r = await pushToUser(id, { ...msg, ttlSeconds: TTL_S, collapse }).catch(() => null);
    if (r?.status === 'sent') sent++;
  });
  if (users.length && !sent) {
    await release('한 명도 못 보냄');
    return { stats: { ...stats, found: found.title, sent, users: users.length } };
  }
  // 알림을 받지 않는 회원(앱 알림을 끔)은 종에만(원고가 있을 때만: 누르면 들을 게 있어야 한다). Free는 목록에서 Premium 왕관이 붙는다(components/app/NotificationItem.tsx)
  let inboxed = 0;
  if (saved) {
    const pushed = new Set(users);
    const rest = await everyone()
      .then((ids) => ids.filter((id) => !pushed.has(id)))
      .catch((e) => {
        console.warn(`[breaking] 종에 남길 회원 읽기 실패: ${String((e as Error)?.message ?? e).slice(0, 120)}`);
        return [] as string[];
      });
    await mapLimit(rest, 10, async (id) => {
      await rememberNotification(id, msg, { once: urgentPath });
      inboxed++;
    });
  }
  stats.inboxed = inboxed;
  const { error: sentError } = await db.from('breaking_alerts').update({ sent }).eq('date', date);
  if (sentError) console.warn(`[breaking] 보낸 수 기록 실패: ${sentError.message}`);
  console.log(`[breaking] ${date} ${found.title} (단계 ${level}, 알림 ${sent}/${users.length})`);
  // 더 센 단계가 남았으면 10분 뒤에도 본다
  return { stats: { ...stats, found: found.title, sent, users: users.length }, ...(level >= URGENT_TOP_LEVEL ? { nextRunAt: nextOpen(now) } : {}) };
}

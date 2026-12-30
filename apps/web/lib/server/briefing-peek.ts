import 'server-only';
import { PEEK_FALLBACK, peekOf, peekRange, type BriefingPeek } from '../briefing-peek';
import { plainInsight, type BriefingInsight } from './briefing-insight';
import { db } from './db';

// 앱 받기 화면의 휴대폰에 보이는 출근길 브리핑. 이미 만들어 둔 공통 이슈 분석을 읽기만 한다(누구나 여는 주소라 AI를 부르지 않는다).

/** 읽은 것을 다시 쓰는 시간. 짧게 둬 아침 브리핑이 열리면 곧 새것이 보인다 */
const TTL_MS = 60_000;
let memo: { at: number; job: Promise<BriefingPeek> } | null = null;

async function read(): Promise<BriefingPeek> {
  const { from, to } = peekRange();
  // 공통 브리핑(ids 끝 '|common')의 비율 있는 출근길 가운데 가장 가까운 날. 모두 같은 글이라 회원 이름·사정이 들어 있지 않다
  const { data, error } = await db
    .from('briefing_insights')
    .select('date,data')
    .eq('slot', 'am')
    .gte('date', from)
    .lte('date', to)
    .like('ids', '%|common')
    .not('data->preview->odds', 'is', null)
    .order('date', { ascending: false })
    .order('created_at', { ascending: true })
    .limit(1);
  if (error) throw new Error(`briefing_insights: ${error.message}`);
  const row = (data as { date: string; data: BriefingInsight }[] | null)?.[0];
  return (row && peekOf(row.date, plainInsight(row.data))) || PEEK_FALLBACK;
}

/** 마지막 거래일 출근길 브리핑. 못 읽으면 예(PEEK_FALLBACK) */
export function latestPeek(): Promise<BriefingPeek> {
  if (memo && Date.now() - memo.at < TTL_MS) return memo.job;
  const job = read().catch((e) => {
    console.warn('[get-app] 브리핑 읽기 실패', String((e as Error)?.message ?? e).slice(0, 160));
    memo = null;
    return PEEK_FALLBACK;
  });
  memo = { at: Date.now(), job };
  return job;
}

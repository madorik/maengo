import 'server-only';
import { kstDate } from '@maengo/core/kst';
import { askNowText } from '../ask-now';
import { insightMarkets, ratesNow } from './markets';

/** 답이 늦어지지 않게 이만큼만 기다린다. 못 받으면 날짜·일정만 준다(다음 질문 땐 받아 둔 값이 쓰인다) */
const WAIT_MS = 1_200;
const soon = <T>(job: Promise<T>, empty: T): Promise<T> => Promise.race([job.catch(() => empty), new Promise<T>((done) => setTimeout(() => done(empty), WAIT_MS))]);

/** 맹고 AI에게 줄 오늘 날짜·최근 마감 숫자·기준금리·앞으로 일정(lib/ask-now.ts) */
export async function askNow(now: Date = new Date()): Promise<string> {
  const today = kstDate(now);
  const [markets, rates] = await Promise.all([soon(insightMarkets(['kospi', 'kosdaq', 'usdkrw', 'base'], today), []), soon(ratesNow(today), {})]);
  return askNowText(now, markets, rates);
}

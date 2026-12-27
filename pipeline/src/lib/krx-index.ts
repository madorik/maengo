import { parseIndexRows, sectorSpots, type SectorSpot } from '@maengo/core/event-record';
import { addDays } from '@maengo/core/kst';
import { dayMoves, type DayMove } from '@maengo/core/market-days';
import { env } from './env';

// 거래소 업종 지수(공공데이터포털 금융위원회 지수시세정보, 무료). 2026-12-27 '결과에 따라'의 근거로 쓴다: 반도체 지난 3년 일별 등락과 업종마다 지금 위치(한 달·석 달 등락).
// 그날 값은 다음 거래일 오후에 올라와서 월요일 새벽엔 목요일 값이 마지막일 수 있다. 며칠 값인지 함께 돌려준다

const URL_BASE = 'https://apis.data.go.kr/1160100/GetMarketIndexInfoService_V3/getStockMarketIndex_V3';
const ymd = (d: string) => d.replaceAll('-', '');

async function rows(q: Record<string, string>, ms: number) {
  const query = new URLSearchParams({ serviceKey: env.dataGoKey, resultType: 'json', pageNo: '1', ...q });
  try {
    const res = await fetch(`${URL_BASE}?${query}`, { signal: AbortSignal.timeout(ms) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return parseIndexRows(await res.json());
  } catch (e) {
    // 주소에 키가 들어 있어 가리고 남긴다
    throw new Error(String((e as Error)?.message ?? e).replaceAll(env.dataGoKey, '***').slice(0, 100));
  }
}

const SEMI = 'KRX 반도체';
export interface KrxContext {
  semi: DayMove[];
  spots: SectorSpot[];
  /** 업종 위치가 며칠 마감 기준인지 */
  asOf?: string;
}

/** start(그 주 월요일) 앞까지의 반도체 일별 등락과 업종 위치. 키가 없으면 빈 값, 업종 위치만 못 받으면 그것만 비운다 */
export async function krxContext(start: string): Promise<KrxContext> {
  if (!env.dataGoKey) return { semi: [], spots: [] };
  const list = (await rows({ idxNm: SEMI, beginBasDt: ymd(addDays(start, -1130)), endBasDt: ymd(start), numOfRows: '900' }, 10_000)).filter((r) => r.name === SEMI && r.date < start);
  const semi = dayMoves(list.map((r) => ({ date: r.date, value: r.close })));
  const [now, m1, m3] = [list.at(-1), list.at(-21), list.at(-61)];
  if (!now || !m1 || !m3) return { semi, spots: [] };
  const day = (d: string) => rows({ basDt: ymd(d), numOfRows: '400' }, 8_000);
  try {
    const [a, b, c] = await Promise.all([day(now.date), day(m1.date), day(m3.date)]);
    return { semi, spots: sectorSpots(a, b, c), asOf: now.date };
  } catch (e) {
    console.warn('[krx-index] 업종 위치 받기 실패', String((e as Error)?.message ?? e));
    return { semi, spots: [] };
  }
}

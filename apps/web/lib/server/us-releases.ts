import 'server-only';
import { fetchUsReleases, withKnownReleases } from '@maengo/core/calendar';

// 미국 지표 발표 날짜(2026-11-28 '정리한 할 일 다 해' — 내일로 이어지는 확인거리). 확인거리에 '11월 고용보고서'처럼 날짜 없이 미국 지표가 나오면
// 세인트루이스 연준 FRED의 발표 일정에서 날짜를 찾아 붙인다(받기는 @maengo/core/calendar fetchUsReleases, 고르기는 usReleaseFor — 발표 번호로).
// 키(FRED_API_KEY, fred.stlouisfed.org에서 무료 발급)가 없으면 아무것도 하지 않는다.
// 2026-11-29 키를 받아 실제 응답으로 확인: 60일 치 935건, 0.3초 안팎(처음 한 번은 6초를 넘겨 빈 채로 갔다 — 실패는 캐시하지 않아 다음에 다시 부른다).
// 날짜는 미국 날짜다(대부분 미국 동부 8:30, 한국 시각 같은 날 밤 10:30).

const CACHE_MS = 6 * 60 * 60 * 1000;
/**
 * 서버 여러 대가 같이 쓰는 Next 데이터 캐시(6시간, 지나면 묵은 것을 바로 주고 뒤에서 새로 받는다).
 * 2026-12-04 사용자 '리포트 뜨는 속도가 너무 느려': 위 메모리 캐시는 서버가 새로 뜰 때마다 비어 리포트가 FRED를 기다렸다(그날 한 번 12.5초, 끊는 6초까지 기다림)
 */
const SHARED = { next: { revalidate: 21_600 } } as RequestInit;
type Release = { id: number; date: string };
let cache: { at: number; base: string; value: Promise<Release[]> } | null = null;

/** 앞으로 60일 발표 일정(발표 번호·날짜). 키가 없거나 실패하면 적어 둔 공식 날짜만(core US_2027) */
export async function usReleaseDates(base: string): Promise<Release[]> {
  const apiKey = process.env.FRED_API_KEY?.trim();
  if (!apiKey) return withKnownReleases([], base, 60);
  if (cache && cache.base === base && Date.now() - cache.at < CACHE_MS) return cache.value;
  const value = fetchUsReleases(apiKey, base, 60, 6_000, SHARED).catch((e: unknown) => {
    console.warn('[fred] 발표 일정 받기 실패', String((e as Error)?.message ?? e).slice(0, 120));
    cache = null;
    return withKnownReleases([], base, 60);
  });
  cache = { at: Date.now(), base, value };
  return value;
}

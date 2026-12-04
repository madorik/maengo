import Link from "next/link";
import { SHOW_INTEREST_PICKERS } from "@/lib/interest-ui";
import { SLOT_LABEL } from "@maengo/core/sections";
import type { Upcoming } from "@/lib/briefing-clock";

// 오늘 소식이 아직 없을 때 남색 카드(MakeToday)에 들어가는 조각(2026-11-26 시안 '오늘 소식 오기 전').
// 남색 카드는 다크에서도 같은 남색이라 글자·선 색은 흰색 계열로 직접 적는다(토큰은 다크에서 뒤집힌다).
// 지금 → 출근길 → 퇴근길 하루 시간표는 2026-12-04 사용자 '출근, 지금, 퇴근 시간대 제거'로 뺐다.

/** 브리핑 이름: '출근길', 내일 오는 것은 '내일 출근길' */
export const briefingName = (b: Upcoming) => `${b.tomorrow ? "내일 " : ""}${SLOT_LABEL[b.slot]}`;

/** 칩은 이만큼까지 보이고 나머지는 '외 n개' */
const CHIPS_MAX = 5;

/**
 * 구분선 아래 '오늘은 이 관심사에서 소식 n개를 골라요'(n은 플랜의 브리핑당 소식 수) + 내 관심사 칩 + '바꾸기'(관심사 화면).
 * 관심사가 많으면 몇 개만 보이고 '외 n개'. 관심사가 하나도 없으면 고르러 가는 링크만
 */
export function PickedInterests({ interests, count }: { interests: string[]; count: number }) {
  const shown = interests.slice(0, CHIPS_MAX);
  const rest = interests.length - shown.length;
  return (
    <>
      <p className="mt-[18px] border-t border-white/12 pt-4 text-[14px] font-bold">
        {interests.length > 0 ? `오늘은 이 관심사에서 소식 ${count}개를 골라요` : SHOW_INTEREST_PICKERS ? `관심사를 고르면 소식 ${count}개를 골라 드려요` : `소식 ${count}개를 골라 드려요`}
      </p>
      <ul aria-label="내 관심사" className="mt-2.5 flex flex-wrap items-center gap-1.5">
        {shown.map((name) => (
          <li key={name} className="inline-flex h-[34px] items-center rounded-full bg-white/12 px-[13px] text-[14px] font-bold text-white">
            {name}
          </li>
        ))}
        {rest > 0 && <li className="inline-flex h-[34px] items-center px-1 text-[13.5px] font-bold text-white/72">{`외 ${rest}개`}</li>}
        {/* 관심사 칸을 감추는 동안(lib/interest-ui.ts, 2026-11-29 경제·부동산만) 바꾸러 갈 곳이 없어 링크도 감춘다 */}
        {SHOW_INTEREST_PICKERS && (
          <li>
            <Link
              href="/keywords"
              aria-label={interests.length > 0 ? "관심사 바꾸기" : "관심사 고르기"}
              className="inline-flex h-[34px] items-center px-1.5 text-[13.5px] font-bold text-mango underline underline-offset-[3px]"
            >
              {interests.length > 0 ? "바꾸기" : "고르기"}
            </Link>
          </li>
        )}
      </ul>
    </>
  );
}

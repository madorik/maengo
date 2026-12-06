import Link from "next/link";
import { SHOW_INTEREST_PICKERS } from "@/lib/interest-ui";
import { slotName } from "@maengo/core/sections";
import { addDays, kstDate } from "@maengo/core/kst";
import type { Upcoming } from "@/lib/briefing-clock";

// 오늘 소식이 아직 없을 때 남색 카드(MakeToday)에 들어가는 조각(2026-11-26 시안 '오늘 소식 오기 전').
// 남색 카드는 다크에서도 같은 남색이라 글자·선 색은 흰색 계열로 직접 적는다(토큰은 다크에서 뒤집힌다).
// 지금 → 출근길 → 퇴근길 하루 시간표는 2026-12-04 사용자 '출근, 지금, 퇴근 시간대 제거'로 뺐다.

/** 브리핑 이름: '출근길', 내일 오는 것은 '내일 출근길'. 주말이면 '오전'·'오후'(2026-12-06) */
export const briefingName = (b: Upcoming) => `${b.tomorrow ? "내일 " : ""}${slotName(b.slot, b.tomorrow ? addDays(kstDate(), 1) : kstDate())}`;

/** 칩은 이만큼까지 보이고 나머지는 '외 n개' */
const CHIPS_MAX = 5;

/**
 * 구분선 아래 한 줄: '경제 · 부동산 · 국내 주식에서 소식 n개'(n은 플랜의 브리핑당 소식 수). 관심사가 많으면 몇 개만 쓰고 '외 n개'.
 * 2026-12-04 점검: 눌러도 안 되는 관심사 알약이 버튼처럼 보였고 위에 설명 문장이 따로 있었다 → 글 한 줄로. 관심사 칸을 다시 열면(SHOW_INTEREST_PICKERS) '바꾸기' 링크
 */
export function PickedInterests({ interests, count }: { interests: string[]; count: number }) {
  const shown = interests.slice(0, CHIPS_MAX);
  const rest = interests.length - shown.length;
  // 이름 속 가운뎃점('세금·정책')과 섞이지 않게 쉼표로 잇는다(2026-12-04 리뷰)
  const from = shown.length ? `${shown.join(", ")}${rest > 0 ? ` 외 ${rest}개` : ""}에서 ` : "";
  return (
    <p className="mt-[18px] border-t border-white/12 pt-4 text-[14px] font-bold text-white">
      {`${from}소식 ${count}개`}
      {SHOW_INTEREST_PICKERS && (
        <Link
          href="/keywords"
          aria-label={interests.length > 0 ? "관심사 바꾸기" : "관심사 고르기"}
          className="ml-2 text-[13.5px] font-bold text-mango underline underline-offset-[3px]"
        >
          {interests.length > 0 ? "바꾸기" : "고르기"}
        </Link>
      )}
    </p>
  );
}

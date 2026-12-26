import { PremiumBadge } from "@/components/ui/PremiumBadge";
import { Spinner } from "@/components/ui/Spinner";

// 리포트로 옮길 때 바로 보이는 자리(2026-12-04 사용자 '리포트 뜨는 속도가 너무 느려' → '어쩔 수 없이 느린 거면 로딩 중이라는 거라도 보여 줘').
// 예전엔 모든 탭이 같은 뼈대(사진 칸 + 카드 셋)라 리포트 화면과 모양이 달라 멈춘 듯 보였다. 다 불러온 화면과 같은 자리에 같은 모양:
// 제목(왕관 + 이번 주 리포트) → 남색 '이번 주 한 줄' 자리에 도는 고리와 '리포트를 불러오고 있어요' → 탭 줄 → 본문 줄
export default function Loading() {
  return (
    <div className="mx-auto max-w-[640px] px-5 pb-6 pt-3.5 lg:pb-10 lg:pt-10" aria-busy="true">
      <header className="flex min-h-11 items-center gap-2">
        <h1 className="flex shrink-0 items-center gap-1.5 text-[24px] font-extrabold tracking-[-0.05em]">
          <PremiumBadge className="[&_svg]:size-[22px]" />
          이번 주 경제 일정
        </h1>
      </header>
      <section className="mt-3 rounded-3xl bg-[#1F2340] px-5 pb-5 pt-[18px] text-white">
        <p className="text-[13px] font-extrabold text-[#FFC23D]">이번 주 한 줄</p>
        <p role="status" className="mt-3 flex items-center gap-2.5 text-[18px] font-extrabold tracking-[-0.04em]">
          <Spinner className="size-[18px] text-[#FFC23D]" />
          일정을 불러오고 있어요
        </p>
        {/* 한 주 달력 자리(요일 일곱 칸) */}
        <div aria-hidden="true" className="-mx-1.5 mt-5 grid grid-cols-7">
          {["월", "화", "수", "목", "금", "토", "일"].map((d) => (
            <span key={d} className="flex flex-col items-center">
              <span className="text-[12px] font-bold text-white/50">{d}</span>
              <span className="mt-1.5 block size-[30px] rounded-full bg-white/10 motion-safe:animate-pulse" />
            </span>
          ))}
        </div>
      </section>
      <div aria-hidden="true">
        <div className="mt-1.5 flex h-[46px] items-center gap-5 border-b border-line">
          {[52, 64, 76, 64].map((w, k) => (
            <span key={k} className="sk h-4 shrink-0 rounded-md" style={{ width: w }} />
          ))}
        </div>
        <div className="sk mt-6 h-5 w-2/5 rounded-md" />
        <div className="sk mt-3.5 h-4 w-full rounded-md" />
        <div className="sk mt-2.5 h-4 w-11/12 rounded-md" />
        <div className="sk mt-2.5 h-4 w-3/5 rounded-md" />
        <ul className="mt-6">
          {[0, 1, 2].map((k) => (
            <li key={k} className="flex items-center gap-3 border-t border-line py-4">
              <span className="sk h-4 w-12 shrink-0 rounded-md" />
              <span className="sk h-4 flex-1 rounded-md" />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

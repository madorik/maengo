import Link from "next/link";
import { Fragment } from "react";
import { IconChevronRight } from "@/components/icons";
import { keepNumbers } from "@/lib/insight-card";
import type { MarketClose as Close } from "@/lib/server/briefing-insight";
import { CheckText, HitMark } from "./MarketPreview";
import { QuoteGrid } from "./QuoteGrid";
import { DayWord } from "./SameDay";

/**
 * 퇴근길 '오늘 장 마감'(2026-12-25 사용자 '모두 다 해', 보고서 제안 2): 국내 장이 열린 날 퇴근길에만, 큰 제목 아래·오늘의 이슈 분석 위에 따로 둔다.
 * 숫자 칸(네이버 증권 마감 값 그대로) → 세 줄: 누가 사고팔았나(투자자별 순매수, 서버) · 무엇이(가장 많이 꼽힌 이유, AI) · 어디가(업종 등락, 서버).
 * 아침 예상 줄(check)은 그날 아침 화면에 보인 비율만 넘어온다(오늘 화면이 거른다). 다음 날 아침 '어제 예상' 줄(MarketPreview.tsx)과 같은 글·같은 맞음·빗나감이다.
 * 맨 아래는 증시 메뉴의 그날 코스피 분석으로 가는 줄(2027-01-02).
 * 출근길 국내 증시 예상(MarketPreview)과 같은 모양: 상자·칩·작은 흐름선 없음, 칸은 3열(남는 칸은 마지막 칸을 넓힌다)
 */
export function MarketClose({ close, date }: { close: Close; /** 어느 날 것인지. 아침 브리핑 전엔 어제 퇴근길이 보인다(2026-12-29) */ date: string }) {
  const { quotes, basis, who, why, alt, where, check } = close;
  const rows = [
    { label: "누가", text: who },
    { label: "무엇이", text: why, sub: alt },
    { label: "어디가", text: where },
  ].filter((r) => r.text);
  return (
    <section aria-labelledby="close-title" className="mt-6 px-1.5">
      <div className="flex items-baseline justify-between gap-3 pb-2">
        <h2 id="close-title" className="text-[19px] font-black tracking-[-0.035em]">
          <DayWord date={date} /> 장 마감
        </h2>
        <p className="shrink-0 text-[12.5px] font-semibold text-sub">{basis}</p>
      </div>
      <QuoteGrid quotes={quotes} label="마감 숫자" />
      {rows.length > 0 && (
        <dl className={`${quotes.length ? "mt-4" : ""} border-b border-line`}>
          {rows.map((r) => (
            <div key={r.label} className="grid grid-cols-[64px_minmax(0,1fr)] items-baseline gap-2.5 border-t border-line py-2.5">
              <dt className="text-[13px] font-extrabold text-sub">{r.label}</dt>
              <dd className="break-keep text-[15px] font-semibold leading-[1.5] text-ink/85 tabular-nums">
                <Parts text={r.text} />
                {r.sub && <span className="mt-0.5 block text-[13.5px] font-medium text-sub">{keepNumbers(r.sub)}</span>}
              </dd>
            </div>
          ))}
          {check && (
            <div className="grid grid-cols-[64px_minmax(0,1fr)] items-baseline gap-2.5 border-t border-line py-2.5">
              <dt className="text-[13px] font-extrabold text-sub">아침 예상</dt>
              <dd className="flex items-baseline gap-2.5 break-keep text-[15px] font-semibold leading-[1.5] text-ink/85">
                <span className="min-w-0 flex-1">
                  <CheckText check={check} />
                </span>
                <HitMark check={check} />
              </dd>
            </div>
          )}
        </dl>
      )}
      {/* 증시 메뉴의 그날 분석과 기사로(2027-01-02부터 Free도 다 본다). 아직 정리 전이면 코스피 화면으로 넘어간다 */}
      <Link href={`/market/kospi/${date}`} className={`flex min-h-12 items-center border-b border-line text-[15px] font-bold text-ink no-underline hover:text-mango-deep ${rows.length ? "" : "mt-4 border-t"}`}>
        <span className="flex-1">코스피, 왜 그랬는지 분석 보기</span>
        <IconChevronRight className="size-[18px] text-sub" />
      </Link>
    </section>
  );
}

/** '외국인 −3,987억 원 · 기관 …'은 마디째 줄을 넘긴다(가운뎃점이 줄 첫머리에 오지 않게). 마디가 하나면 그대로 */
function Parts({ text }: { text: string }) {
  const parts = text.split(" · ");
  if (parts.length < 2) return <>{keepNumbers(text)}</>;
  return parts.map((part, k) => (
    <Fragment key={k}>
      <span className="whitespace-nowrap">
        {keepNumbers(part)}
        {k < parts.length - 1 ? " ·" : ""}
      </span>
      {k < parts.length - 1 ? " " : ""}
    </Fragment>
  ));
}

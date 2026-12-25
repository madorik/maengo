import { Fragment } from "react";
import { IconCheck, IconClose } from "@/components/icons";
import { keepNumbers } from "@/lib/insight-card";
import { DIR_TEXT } from "@/lib/issue-view";
import { pctText } from "@/lib/market-tape";
import type { MarketClose as Close } from "@/lib/server/briefing-insight";
import { checkLine } from "@maengo/core/market-call";

/**
 * 퇴근길 '오늘 장 마감'(2026-12-25 사용자 '모두 다 해', 보고서 제안 2): 국내 장이 열린 날 퇴근길에만, 큰 제목 아래·오늘의 이슈 분석 위에 따로 둔다.
 * 숫자 칸(네이버 증권 마감 값 그대로) → 세 줄: 누가 사고팔았나(투자자별 순매수, 서버) · 무엇이(가장 많이 꼽힌 이유, AI) · 어디가(업종 등락, 서버).
 * 아침 예상 점검(check)은 오늘의 증시 예상을 공개한 뒤에만 넘어온다(오늘 화면이 거른다). 맞음·빗나감은 상자 없이 체크·엑스 아이콘으로.
 * 오늘의 증시 예상(MarketPreview)과 같은 모양: 상자·칩·작은 흐름선 없음, 칸은 3열(남는 칸은 마지막 칸을 넓힌다)
 */
export function MarketClose({ close }: { close: Close }) {
  const { quotes, basis, who, why, alt, where, check } = close;
  const rest = quotes.length % 3;
  const rows = [
    { label: "누가", text: who },
    { label: "무엇이", text: why, sub: alt },
    { label: "어디가", text: where },
  ].filter((r) => r.text);
  return (
    <section aria-labelledby="close-title" className="mt-6 px-1.5">
      <div className="flex items-baseline justify-between gap-3 pb-2">
        <h2 id="close-title" className="text-[19px] font-black tracking-[-0.035em]">
          오늘 장 마감
        </h2>
        <p className="shrink-0 text-[12.5px] font-semibold text-sub">{basis}</p>
      </div>
      {quotes.length > 0 && (
        <ul aria-label="마감 숫자" className="grid grid-cols-3 gap-x-3 gap-y-4 border-t border-line pt-4">
          {quotes.map((q, k) => {
            const last = k === quotes.length - 1;
            const span = last && rest === 1 ? "col-span-3" : last && rest === 2 ? "col-span-2" : "";
            const dir = q.pct > 0 ? "up" : q.pct < 0 ? "down" : "flat";
            return (
              <li key={q.name} className={`min-w-0 ${span}`}>
                <span className="block truncate text-[13px] font-semibold tracking-[-0.02em] text-sub">{q.name}</span>
                <span className="mt-0.5 block whitespace-nowrap text-[16px] font-extrabold tracking-[-0.02em] text-ink tabular-nums">{q.value}</span>
                <span className={`block text-[14px] font-bold tabular-nums ${DIR_TEXT[dir]}`}>{pctText(q.pct)}</span>
              </li>
            );
          })}
        </ul>
      )}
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
              <dt className="text-[13px] font-extrabold text-mango-deep">아침 예상</dt>
              <dd className="flex items-baseline gap-1.5 break-keep text-[15px] font-semibold leading-[1.5] text-ink/85 tabular-nums">
                {check.hit ? <IconCheck className="size-4 shrink-0 translate-y-0.5 text-mango-deep" /> : <IconClose className="size-4 shrink-0 translate-y-0.5 text-sub" />}
                <span>{keepNumbers(checkLine(check))}</span>
              </dd>
            </div>
          )}
        </dl>
      )}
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

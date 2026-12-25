import type { MarketPreview as Preview } from "@/lib/server/briefing-insight";
import { keepNumbers } from "@/lib/insight-card";
import { DIR_TEXT } from "@/lib/issue-view";
import { pctText } from "@/lib/market-tape";

/**
 * 오늘의 증시 예상(2026-12-25 사용자 '그 메인 텍스트에 예상을 넣지 말고, 밑에 따로 넣어. 오늘의 증시 예상이라는 항목으로'): 국내 장이 열리는 날 출근길에만,
 * 큰 제목(그날 핵심 소식) 아래·오늘의 이슈 분석 위에 따로 둔다. 차례는 판단 한마디(망고 형광펜, 이슈 시트 핵심 한 줄과 같은 모양) → 까닭 한 줄 →
 * 밤사이 숫자 칸(AI가 아니라 네이버 증권 숫자판 그대로, 값은 검정·등락은 오르면 빨강·내리면 파랑) → 근거·반대 신호 줄(이슈 시트와 같은 모양).
 * 상자·칩·작은 흐름선은 쓰지 않는다(사용자 취향). 칸은 3열, 남는 칸이 생기면 마지막 칸을 넓힌다(빈 칸 금지)
 */
export function MarketPreview({ preview }: { preview: Preview }) {
  const { call, claim, reasons, counter, quotes, basis } = preview;
  const rest = quotes.length % 3;
  return (
    <section aria-labelledby="preview-title" className="mt-6 px-1.5">
      <div className="flex items-baseline justify-between gap-3 pb-2">
        <h2 id="preview-title" className="text-[19px] font-black tracking-[-0.035em]">
          오늘의 증시 예상
        </h2>
        <p className="shrink-0 text-[12.5px] font-semibold text-sub">{basis}</p>
      </div>
      <div className="border-t border-line pt-4">
        <p className="break-keep text-[22px] font-black leading-[1.3] tracking-[-0.035em] text-ink">
          <span className="insight-mark">{call}</span>
        </p>
        <p className="mt-2 break-keep text-[15px] font-medium leading-[1.5] text-ink/80 tabular-nums">{keepNumbers(claim)}</p>
      </div>
      {quotes.length > 0 && (
        <ul aria-label="밤사이 숫자" className="mt-4 grid grid-cols-3 gap-x-3 gap-y-4 border-t border-line pt-4">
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
      {(reasons.length > 0 || counter) && (
        <dl className="mt-4 border-b border-line">
          {reasons.map((r, k) => (
            <div key={r} className="grid grid-cols-[64px_minmax(0,1fr)] items-baseline gap-2.5 border-t border-line py-2.5">
              <dt className="text-[13px] font-extrabold text-sub">근거 {k + 1}</dt>
              <dd className="break-keep text-[15px] font-semibold leading-[1.5] text-ink/85 tabular-nums">{keepNumbers(r)}</dd>
            </div>
          ))}
          {counter && (
            <div className="grid grid-cols-[64px_minmax(0,1fr)] items-baseline gap-2.5 border-t border-line py-2.5">
              <dt className="text-[13px] font-extrabold text-mango-deep">반대 신호</dt>
              <dd className="break-keep text-[15px] font-semibold leading-[1.5] text-ink/85 tabular-nums">{keepNumbers(counter)}</dd>
            </div>
          )}
        </dl>
      )}
    </section>
  );
}

import type { MarketPreview as Preview } from "@/lib/server/briefing-insight";
import { keepNumbers } from "@/lib/insight-card";
import { QuoteGrid } from "./QuoteGrid";

/**
 * 오늘의 증시 예상(2026-12-25 사용자 '그 메인 텍스트에 예상을 넣지 말고, 밑에 따로 넣어. 오늘의 증시 예상이라는 항목으로'): 국내 장이 열리는 날 출근길에만,
 * 큰 제목(그날 핵심 소식) 아래·오늘의 이슈 분석 위에 따로 둔다. 차례는 판단 한마디(망고 형광펜, 이슈 시트 핵심 한 줄과 같은 모양) → 까닭 한 줄 →
 * 밤사이 숫자 칸(QuoteGrid, AI가 아니라 네이버 증권 숫자판 그대로) → 근거·반대 신호 줄(이슈 시트와 같은 모양).
 * 예상을 숨긴 동안(core/market-call PREVIEW_PUBLIC)은 숫자 칸만 MarketOvernight로 보인다(2026-12-26)
 */
export function MarketPreview({ preview }: { preview: Preview }) {
  const { call, claim, reasons, counter, quotes, basis } = preview;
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
      <QuoteGrid quotes={quotes} label="밤사이 숫자" className="mt-4" />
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

/**
 * 밤사이 미국 증시 숫자 칸만(2026-12-26 사용자 '모두 다 해', 점검 제안 1): 오늘의 증시 예상을 숨긴 동안에도 출근길에 밤사이 숫자는 보인다.
 * 판단·근거는 없이 숫자와 기준 줄, 칸 아래 작은 줄(1년 새 최고 등)만. 제목은 서버가 고른다(밤사이면 '밤사이 미국 증시', 주말·연휴 뒤 첫 아침이면 '지난 미국 장 마감')
 */
export function MarketOvernight({ overnight }: { overnight: { title: string; quotes: Preview["quotes"]; basis: string } }) {
  const { title, quotes, basis } = overnight;
  return (
    <section aria-labelledby="overnight-title" className="mt-6 px-1.5">
      <div className="flex items-baseline justify-between gap-3 pb-2">
        <h2 id="overnight-title" className="text-[19px] font-black tracking-[-0.035em]">
          {title}
        </h2>
        <p className="shrink-0 text-[12.5px] font-semibold text-sub">{basis}</p>
      </div>
      <QuoteGrid quotes={quotes} label="밤사이 숫자" />
    </section>
  );
}

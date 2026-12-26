import { DIR_TEXT } from "@/lib/issue-view";
import { pctText, type TapeQuote } from "@/lib/market-tape";

/**
 * 밤사이·마감 숫자 칸(오늘의 증시 예상·밤사이 미국 증시·오늘 장 마감이 같이 쓴다). 네이버 증권 숫자판 그대로, 값은 검정·등락은 오르면 빨강·내리면 파랑.
 * 칸은 3열, 남는 칸이 생기면 마지막 칸을 넓힌다(빈 칸 금지). 상자·칩·작은 흐름선은 쓰지 않는다(사용자 취향).
 * 값이 빈 칸(한국 ETF)은 등락을 값 자리에 크게, 그 아래 '뉴욕 상장'(2026-12-26: 달러 값은 뜻이 없다).
 * 눈에 띌 때만 서버가 계산한 작은 줄(1년 새 최고·평소 폭의 몇 배·사흘째)을 형광펜으로(신호는 형광펜 색으로만, 2026-11-29 사용자)
 */
export function QuoteGrid({ quotes, label, className = "" }: { quotes: readonly TapeQuote[]; label: string; className?: string }) {
  if (!quotes.length) return null;
  const rest = quotes.length % 3;
  return (
    <ul aria-label={label} className={`grid grid-cols-3 gap-x-3 gap-y-4 border-t border-line pt-4 ${className}`}>
      {quotes.map((q, k) => {
        const last = k === quotes.length - 1;
        const span = last && rest === 1 ? "col-span-3" : last && rest === 2 ? "col-span-2" : "";
        const dir = q.pct > 0 ? "up" : q.pct < 0 ? "down" : "flat";
        return (
          <li key={q.name} className={`min-w-0 ${span}`}>
            <span className="block truncate text-[13px] font-semibold tracking-[-0.02em] text-sub">{q.name}</span>
            {q.value ? (
              <>
                <span className="mt-0.5 block whitespace-nowrap text-[16px] font-extrabold tracking-[-0.02em] text-ink tabular-nums">{q.value}</span>
                <span className={`block text-[14px] font-bold tabular-nums ${DIR_TEXT[dir]}`}>{pctText(q.pct)}</span>
              </>
            ) : (
              <>
                <span className={`mt-0.5 block whitespace-nowrap text-[16px] font-extrabold tracking-[-0.02em] tabular-nums ${DIR_TEXT[dir]}`}>{pctText(q.pct)}</span>
                <span className="block text-[13px] font-semibold text-sub">뉴욕 상장</span>
              </>
            )}
            {q.note && (
              <span className="mt-1 block truncate text-[12.5px] font-bold tracking-[-0.02em] text-ink/80">
                <span className="outcome-mark">{q.note}</span>
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

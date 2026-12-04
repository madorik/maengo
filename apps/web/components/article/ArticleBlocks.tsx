import { kstDate } from "@maengo/core/kst";
import { Signed } from "@/components/ui/Signed";
import { figureText, keepNumbers } from "@/lib/insight-card";
import { DIR_TEXT, dDay, figureParts, railDate } from "@/lib/issue-view";
import type { ArticleInsight } from "@/lib/server/article-insight";

// 글 화면(기사 G, 2026-12-05) 본문 조각들: 숫자로 보면 · 요약 · 나에게 주는 영향 · 이어서 볼 일정.
// 박스·회색 면 없이 얇은 선으로만 나눈다(맹고 톤앤매너). 숫자는 오르면 빨강·내리면 파랑(부호·숫자·단위 모두)

/** 숫자로 보면: 이 소식이 든 이슈의 큰 숫자와 둘째 숫자. 왼쪽 이름·읽는 법, 오른쪽 숫자 기둥 */
export function ArticleFigures({ insight }: { insight: ArticleInsight }) {
  const rows = [
    insight.figure ? { name: insight.title, read: insight.figure.note, value: insight.figure.value, cap: insight.figure.label } : null,
    insight.number ? { name: insight.number.label, read: insight.number.note, value: insight.number.value, cap: "" } : null,
  ].filter((r): r is NonNullable<typeof r> => !!r);
  if (!rows.length) return null;
  return (
    <section aria-label="숫자로 보면" className="mt-5 border-t border-line">
      {rows.map((r) => {
        const p = figureParts(figureText(r.value));
        return (
          <div key={`${r.name}:${r.value}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 border-b border-line py-[15px]">
            <span className="min-w-0">
              <span className="block break-keep text-[16.5px] font-extrabold leading-[1.35] tracking-[-0.035em]">{keepNumbers(r.name)}</span>
              {r.read && <span className="mt-[3px] block break-keep text-[14px] font-medium leading-[1.5] text-ink/72 tabular-nums">{keepNumbers(r.read)}</span>}
            </span>
            <span className="max-w-[11rem] text-right tabular-nums">
              <span className={`block whitespace-nowrap text-[20px] font-extrabold leading-[1.2] tracking-[-0.035em] ${DIR_TEXT[p.dir]}`}>
                <Signed text={p.num} tone="inherit" />
                {p.unit && <small className="ml-px text-[13px]">{p.unit}</small>}
              </span>
              {r.cap && <span className="mt-0.5 block truncate text-[12px] font-bold text-sub">{keepNumbers(r.cap)}</span>}
            </span>
          </div>
        );
      })}
    </section>
  );
}

/** 요약 문장 나누기(소수점 '2.4%'는 뒤에 띄어쓰기가 없어 나뉘지 않는다) */
const sentences = (s: string) =>
  s
    .split(/(?<=[.!?])\s+/)
    .map((x) => x.trim())
    .filter(Boolean);

/**
 * 요약: 문장이 둘 이상이면 번호 줄('n줄 요약', 셋까지), 하나면 왼쪽 망고 세로 줄의 '핵심 요약'(2026-12-04 사용자: 박스·회색 금지).
 * 지금 요약(short)은 1~2문장이라 대개 2줄까지다. 늘 3줄로 보이려면 요약 단계에서 세 줄을 따로 만들어야 한다
 */
export function ArticleSummary({ short }: { short: string }) {
  const lines = sentences(short).slice(0, 3);
  if (lines.length < 2) {
    return (
      <section aria-labelledby="summary-title" className="mt-6 flex gap-3.5">
        <span aria-hidden="true" className="w-[3px] shrink-0 self-stretch rounded-full bg-[#FFC23D]" />
        <div className="min-w-0 py-0.5">
          <h2 id="summary-title" className="text-[14px] font-extrabold text-mango-deep">
            핵심 요약
          </h2>
          <p className="mt-1.5 text-[17px] font-bold leading-[1.65]">{short}</p>
        </div>
      </section>
    );
  }
  return (
    <section aria-labelledby="summary-title" className="mt-6">
      <h2 id="summary-title" className="text-[14px] font-extrabold text-mango-deep">
        {lines.length}줄 요약
      </h2>
      <ol className="mt-1.5 border-t border-line">
        {lines.map((l, k) => (
          <li key={l} className="grid grid-cols-[24px_minmax(0,1fr)] gap-x-2.5 border-b border-line py-3">
            <span aria-hidden="true" className="font-round text-[18px] font-black leading-[1.4] text-mango-deep">
              {k + 1}
            </span>
            <span className="break-keep text-[16px] font-bold leading-[1.55] tracking-[-0.02em] tabular-nums">{keepNumbers(l)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

const TONE: Record<ArticleInsight["impacts"][number]["tone"], { label: string; face: string; icon: React.ReactNode }> = {
  minus: {
    label: "부담 요인",
    face: "bg-minus-tint text-minus",
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 4L2.5 20h19z" />
        <path d="M12 10v4M12 17v.5" />
      </svg>
    ),
  },
  plus: {
    label: "긍정 요인",
    face: "bg-plus-tint text-plus",
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      </svg>
    ),
  },
  watch: {
    label: "지켜볼 변수",
    face: "bg-watch-tint text-watch",
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
        <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z" />
        <circle cx="12" cy="12" r="2.5" />
      </svg>
    ),
  },
};

/** 나에게 주는 영향: 부담·긍정·지켜볼 세 판단(화살표 대신 경고 삼각형·체크·눈, 2026-11-13 사용자) */
export function ArticleImpacts({ list }: { list: ArticleInsight["impacts"] }) {
  if (!list.length) return null;
  return (
    <section aria-labelledby="impact-title" className="mt-8">
      <h2 id="impact-title" className="text-[17px] font-extrabold tracking-[-0.035em]">
        나에게 주는 영향
      </h2>
      <ul className="mt-2 border-t border-line">
        {list.map((x) => {
          const t = TONE[x.tone];
          return (
            <li key={`${x.tone}:${x.text}`} className="flex items-start gap-3 border-b border-line py-3.5">
              <span className={`flex size-7 shrink-0 items-center justify-center rounded-full ${t.face}`}>{t.icon}</span>
              <span className="min-w-0">
                <b className="block text-[15px] font-extrabold tracking-[-0.03em]">{t.label}</b>
                <span className="mt-0.5 block break-keep text-[14px] font-medium leading-[1.5] text-ink/80 tabular-nums">{keepNumbers(x.text)}</span>
                {x.sub && <span className="mt-0.5 block break-keep text-[13px] font-medium leading-[1.5] text-sub tabular-nums">{keepNumbers(x.sub)}</span>}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** 이어서 볼 일정: 이 이슈의 확인거리를 D-day 줄로(오늘이면 망고 D-day). 결과 알림 종은 오늘 화면 이번 주 일정에서 켠다 */
export function ArticleWatch({ list }: { list: ArticleInsight["watch"] }) {
  if (!list.length) return null;
  const today = kstDate();
  return (
    <section aria-labelledby="watch-title" className="mt-8">
      <h2 id="watch-title" className="text-[15px] font-extrabold tracking-[-0.03em]">
        이어서 볼 일정
      </h2>
      <ul className="mt-2.5 border-t border-line">
        {list.map((w) => (
          <li key={w.text} className="grid grid-cols-[58px_minmax(0,1fr)] items-center gap-x-2 border-b border-line py-3">
            <span>
              <span className={`block text-[15px] font-extrabold leading-[1.3] tracking-[-0.03em] tabular-nums ${w.date === today ? "text-mango-deep" : ""}`}>
                {w.date ? dDay(w.date, today) : "예정"}
              </span>
              {w.date && <span className="block text-[12px] font-semibold text-sub">{railDate(w.date, today)}</span>}
            </span>
            <span className="break-keep text-[14.5px] font-extrabold leading-[1.4] tracking-[-0.03em] tabular-nums">{keepNumbers(w.text)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

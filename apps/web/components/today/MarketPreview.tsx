import { Fragment } from "react";
import type { MarketPreview as Preview } from "@/lib/server/briefing-insight";
import { oddsHit, oddsTop, type MarketOdds, type OddsCheck } from "@maengo/core/market-call";
import { CheckMark } from "@/components/today/issue/parts";
import { keepNumbers } from "@/lib/insight-card";
import { DIR_TEXT } from "@/lib/issue-view";
import { pctText } from "@/lib/market-tape";
import { QuoteGrid } from "./QuoteGrid";

// 출근길 국내 증시 세 칸(2026-12-29 사용자 '다듬은 판으로 만들어줘'): 국내 증시 예상(상승·하락 비율 막대) → 밤사이 미국 증시 → 오늘 움직일 포인트.
// 큰 제목에는 예상을 넣지 않는다(2026-12-25 사용자 '그 메인 텍스트에 예상을 넣지 말고, 밑에 따로 넣어'). 뉴욕과 견주는 막대는 거절되어 숫자 칸 그대로(2026-12-29).
// 비율 막대는 옅은 색에 작게(2026-12-29 '오늘꺼는 너무 진하고 커'). 상자·칩·표·작은 흐름선 없이 가는 선과 여백으로만, 신호는 형광펜 색으로

function Head({ id, title, aside }: { id: string; title: string; aside?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 pb-2">
      <h2 id={id} className="text-[19px] font-black tracking-[-0.035em]">
        {title}
      </h2>
      {aside && <p className="shrink-0 text-[12.5px] font-semibold text-sub">{aside}</p>}
    </div>
  );
}

/** 등락 하나: 부호와 숫자 모두 오르면 빨강·내리면 파랑 */
export function Pct({ n }: { n: number }) {
  return <span className={`whitespace-nowrap font-extrabold tabular-nums ${DIR_TEXT[n > 0 ? "up" : n < 0 ? "down" : "flat"]}`}>{pctText(n)}</span>;
}

/**
 * 비율 막대: 몫만큼 나눈 옅은 띠 하나와 그 안 양 끝의 글자(2026-12-29 시안 '고친 판'). 글자는 띠 위에 따로 얹어 한쪽이 16%까지 좁아져도 잘리지 않는다.
 * 옅은 바탕에서 작은 글자가 읽히게 시장 색보다 한 단계 진하게(대비 4.5:1 이상)
 */
function OddsBar({ odds }: { odds: MarketOdds }) {
  return (
    <div className="relative h-[30px] text-[13.5px] font-extrabold tracking-[-0.02em] tabular-nums">
      <div aria-hidden className="flex h-full gap-[2px] overflow-hidden rounded-[10px]">
        <span className="bg-[#ffd9db] dark:bg-[#4a2327]" style={{ flex: `${odds.up} 0 0` }} />
        <span className="bg-[#d6e3ff] dark:bg-[#1f3059]" style={{ flex: `${odds.down} 0 0` }} />
      </div>
      <p className="absolute inset-0 flex items-center justify-between px-3">
        <span className="text-[#c2202b] dark:text-rise">상승 {odds.up}%</span>
        <span className="text-[#1d56d8] dark:text-fall">하락 {odds.down}%</span>
      </p>
    </div>
  );
}

/** 지난 비율과 실제 종가 한 줄: '하락 65%, 실제는 +0.97%', 기울지 않은 날은 '거의 반반, 실제는 −2.05%'. 맞음·빗나감은 HitMark로 따로 */
export function CheckText({ check }: { check: OddsCheck }) {
  return (
    <>
      {oddsTop(check.odds)},{" "}
      <span className="whitespace-nowrap">
        실제는 <Pct n={check.close} />
      </span>
    </>
  );
}

/** 기운 쪽대로 끝났으면 맞음(망고), 아니면 빗나감(회색). 거의 반반이라고 한 날과 종가가 그대로인 날은 없다 */
export function HitMark({ check }: { check: OddsCheck }) {
  const hit = oddsHit(check);
  if (hit === null) return null;
  return (
    <span className="shrink-0 whitespace-nowrap text-[13.5px] font-extrabold text-ink">
      <span className="outcome-mark" data-signal={hit ? undefined : "neutral"}>
        {hit ? "맞음" : "빗나감"}
      </span>
    </span>
  );
}

/** 이유 한 줄: 등락(+0.84%·−1.37%)은 시장 색으로. 좁은 화면에서 넘치면 쉼표에서 줄을 바꾼다('로 엇갈려'만 다음 줄로 떨어지지 않게) */
function Moves({ text }: { text: string }) {
  return text.split(/(?<=,)\s+/).map((phrase, k) => (
    <Fragment key={k}>
      {k > 0 && " "}
      <span className="inline-block">
        {phrase.split(/([+−]\d[\d.]*%)/).map((part, i) =>
          i % 2 ? (
            <span key={i} className={`font-extrabold tabular-nums ${DIR_TEXT[part.startsWith("+") ? "up" : "down"]}`}>
              {part}
            </span>
          ) : (
            part
          ),
        )}
      </span>
    </Fragment>
  ));
}

/**
 * 국내 증시 예상(2026-12-29 사용자 '어제 예상밑에 오늘 예상으로 한줄 그래프로 보여주도록 하자, 보합빼고 상승, 하락 비율로 보여주고 퍼센트랑 간단한 이유 두줄 정도 써주자'):
 * 직전 거래일 비율과 실제 종가 한 줄 → 오늘 코스피가 오르고·내리고 끝날 비율 막대 → 이유 두 줄(좁은 화면에선 세 줄까지, '4줄은 너무 길어').
 * 비율과 이유는 서버 계산(core/market-call closeOdds, lib/market-preview reasonOf). 앞서 보인 비율이 없으면 첫 줄은 없다
 */
export function MarketToday({ preview, odds }: { preview: Preview; odds: MarketOdds }) {
  const { why = [], last } = preview;
  return (
    <section aria-labelledby="preview-title" className="mt-6 px-1.5">
      <Head id="preview-title" title="국내 증시 예상" aside="코스피 마감 기준" />
      <div className="border-t border-line">
        {last && (
          <p className="flex items-baseline gap-2.5 border-b border-line py-[13px] text-[14.5px] font-semibold tracking-[-0.02em]">
            <span className="shrink-0 font-extrabold text-sub">{last.label} 예상</span>
            <span className="min-w-0 flex-1 break-keep">
              <CheckText check={last.check} />
            </span>
            <HitMark check={last.check} />
          </p>
        )}
        <h3 className="mb-2 mt-4 text-[14.5px] font-extrabold tracking-[-0.02em]">오늘 예상</h3>
        <OddsBar odds={odds} />
        {why.length > 0 && (
          <p className="mt-3 break-keep text-[15.5px] max-[340px]:text-[14.5px] font-semibold leading-[1.55] tracking-[-0.025em] text-ink/90">
            {why.map((line, i) => (
              <span key={i} className="block text-pretty">
                <Moves text={line} />
                {i < why.length - 1 && " "}
              </span>
            ))}
          </p>
        )}
      </div>
    </section>
  );
}

/**
 * 오늘 움직일 포인트: 줄마다 무엇이·국내 어디에 닿는지·근거 숫자(서버가 붙인 뉴욕 마감 값)와 상승·하락 요인(형광펜 색).
 * 맨 아래는 개장 뒤 볼 것 한 줄(망고 체크)과 전 거래일 외국인 순매수. 포인트가 하나도 없으면 볼 것만
 */
export function MarketPoints({ preview }: { preview: Preview }) {
  const { points = [], watch } = preview;
  if (!points.length && !watch) return null;
  return (
    <section aria-labelledby="points-title" className="mt-7 px-1.5">
      <Head id="points-title" title="오늘 움직일 포인트" />
      <ul className={points.length ? "border-b border-line" : "border-t border-line"}>
        {points.map((p) => (
          <li key={p.name} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-t border-line py-3.5">
            <span>
              <span className="block break-keep text-[16.5px] font-extrabold leading-[1.4] tracking-[-0.03em]">{p.name}</span>
              <span className="mt-0.5 block text-balance break-keep text-[14.5px] font-medium leading-[1.5] tracking-[-0.02em] text-ink/80">
                {p.reach}
                {p.quote && (
                  <>
                    ,{" "}
                    <span className="whitespace-nowrap">
                      {p.quote.name} <Pct n={p.quote.pct} />
                    </span>
                  </>
                )}
              </span>
            </span>
            <span className="whitespace-nowrap text-[13.5px] font-extrabold">
              <span className="outcome-mark" data-signal={p.side}>
                {p.side === "up" ? "상승 요인" : "하락 요인"}
              </span>
            </span>
          </li>
        ))}
      </ul>
      {watch && (
        <div className="mt-4 flex gap-2.5">
          <CheckMark />
          <p className="min-w-0 flex-1">
            <span className="block text-balance break-keep text-[16px] font-extrabold leading-[1.4] tracking-[-0.03em]">{watch.text}</span>
            {watch.note && <span className="mt-[3px] block break-keep text-[14.5px] font-medium leading-[1.5] tracking-[-0.02em] text-ink/80 tabular-nums">{keepNumbers(watch.note)}</span>}
          </p>
        </div>
      )}
    </section>
  );
}

/**
 * 밤사이 미국 증시 숫자 칸(2026-12-26 사용자 '모두 다 해', 점검 제안 1): 판단 없이 숫자와 기준 줄, 칸 아래 작은 줄(1년 새 최고 등)만. 예상이 없는 날에도 보인다.
 * 제목은 서버가 고른다(밤사이면 '밤사이 미국 증시', 주말·연휴 뒤 첫 아침이면 '지난 미국 장 마감')
 */
export function MarketOvernight({ overnight }: { overnight: { title: string; quotes: Preview["quotes"]; basis: string } }) {
  const { title, quotes, basis } = overnight;
  return (
    <section aria-labelledby="overnight-title" className="mt-[26px] px-1.5">
      <Head id="overnight-title" title={title} aside={basis} />
      <QuoteGrid quotes={quotes} label="밤사이 숫자" />
    </section>
  );
}

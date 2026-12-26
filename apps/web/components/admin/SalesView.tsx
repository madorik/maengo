/** @jsxRuntime automatic */
// 관리자 매출 탭 보기(2026-12-03 개편, 시안 '매출', 사용자 '돈 말고 매출'). 숫자는 admin_sales(껍데기 SalesTab.tsx).
// 매출·구독·체험·취소 예약 숫자, 체험이 취소 예약되기까지(타임라인), 매출(없으면 안내), 핫부스터, API 비용.
// 비용은 기록 비용(google:tts 뺌) + Google TTS 무료 100만 자를 넘은 만큼(넘은 만큼은 달 단위라 이번 달 항목에만 넣는다).

import { BOOST_HOURS } from "@maengo/core/plans";
import type { AdminRange } from "../../lib/admin-range";
import {
  type AdminSales,
  KRW_PER_USD,
  STORE_FEE,
  TTS_FREE_CHARS,
  bars,
  cancelReasonLabel,
  costKinds,
  costKrw,
  dayKo,
  durationLabel,
  medianCancelMinutes,
  niceMax,
  num,
  pct,
  periodLabels,
  toKrw,
  trialTimeline,
  won,
} from "../../lib/admin-stats";
import { BarChart, Block, Figure, Figures, Foot, Mark, RowBar } from "./view-parts";

const BOOST_REASON: Record<string, string> = { listen: "듣기", report: "일정", premium_visit: "결제 페이지", trial_ended: "체험 끝난 뒤", revisit: "다시 옴", urgent: "긴급 브리핑", market: "증시", anchor: "퇴근길 듣기" };

/** 타임라인에 그리는 체험 줄 수. 체험이 수백 건이면 화면이 1MB 가까이 커져서(합성 데이터 500건에 950KB) 최근 것만 그리고, 가운데 값·이유는 전체로 센다 */
const TRIAL_ROWS = 20;

export function SalesView({ data, range, today, trend, nowIso }: { data: AdminSales; range: AdminRange; today: string; trend: AdminRange; nowIso: string }) {
  const label = periodLabels(range, today);
  const { cur, prev, now } = data;
  const sales = toKrw(cur);
  const shownTrials = data.trials.slice(0, TRIAL_ROWS);
  const timeline = trialTimeline(shownTrials, nowIso);
  const reasons = Object.entries(data.cancelReasons).sort((a, b) => b[1] - a[1]);
  const medianMin = medianCancelMinutes(data.trials);
  const daily = data.cost.daily.map((d) => ({ date: d.date, v: Math.round(d.usd * KRW_PER_USD) }));
  const costMax = niceMax(Math.max(0, ...daily.map((d) => d.v)));
  const kinds = costKinds(data.cost.monthByKind, data.cost.ttsMonthChars);
  const kindsTotal = kinds.reduce((n, k) => n + k.krw, 0);
  const kindMax = Math.max(1, ...kinds.map((k) => k.krw));
  const month = `${Number(range.to.slice(5, 7))}월`;
  const boost = data.boosters;
  const boostMax = Math.max(1, boost.made);
  const byReason = Object.entries(boost.byReason)
    .map(([k, n]) => `${BOOST_REASON[k] ?? k} ${num(n)}명`)
    .join(", ");
  const nothingPaid = cur.krw === 0 && cur.usd === 0 && cur.payers === 0;

  return (
    <>
      <Block id="sales-sum" title={label.days === 1 ? label.cur : `${label.cur} 동안`} first>
        <Figures>
          <Figure label="매출" value={won(sales)}>
            {cur.payers ? `결제한 사람 ${num(cur.payers)}명` : "실제 결제 없음"}
            {cur.unpriced ? `, 금액 모름 ${num(cur.unpriced)}건` : ""}
          </Figure>
          <Figure label="유료 구독자(지금)" value={`${num(now.paying)}명`}>
            월 구독 매출 {won(toKrw(now.mrr))}
          </Figure>
          <Figure label="체험 중(지금)" value={`${num(now.trialing)}명`}>
            체험 기간 안인 사람
          </Figure>
          <Figure label="취소 예약(지금)" value={now.cancelPending > 0 ? <Mark signal="red">{num(now.cancelPending)}명</Mark> : `${num(now.cancelPending)}명`}>
            체험·구독 기간 끝에 결제 안 됨
          </Figure>
          <Figure label="비용(API)" value={won(costKrw(cur.costUsd))}>
            {label.prev} {won(costKrw(prev.costUsd))}
          </Figure>
        </Figures>
      </Block>

      <Block
        id="tl-title"
        title="체험이 취소 예약되기까지"
        desc={
          <>
            <span className="md:hidden">체험을 시작하고 취소 예약까지 걸린 시간</span>
            <span className="hidden md:inline">진한 선은 구독을 유지한 시간, 빨간 점이 취소 예약, 옅은 선은 남은 체험 기간</span>
          </>
        }
      >
        {timeline.rows.length === 0 ? (
          <p className="border-y border-line py-6 text-[14px] font-semibold text-sub">최근 90일 안에 시작한 체험이 없어요</p>
        ) : (
          <>
          {/* 휴대폰은 타임라인을 좌우로 밀지 않게 체험마다 세 줄 목록으로(2026-12-03 사용자 '좌우 스크롤'). PC는 타임라인 */}
          <ul className="md:hidden">
            {timeline.rows.map((r, i) => (
              <li key={`${shownTrials[i]!.start}-${i}`} className="border-t border-line py-3">
                <p className="text-[12.5px] font-bold text-sub">
                  {r.row.day} 시작 · {r.row.store}
                </p>
                <p className="mt-0.5 text-[15px] font-bold">
                  {r.row.gap && (
                    <>
                      <Mark signal={r.row.bad ? "red" : undefined}>
                        <span className="font-extrabold">{r.row.gap}</span>
                      </Mark>{" "}
                    </>
                  )}
                  {r.row.what}
                </p>
                <p className="mt-0.5 text-[12.5px] font-semibold text-sub">{r.row.after}</p>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto md:block">
            <div className="min-w-[720px]">
              <div className="grid grid-cols-[150px_minmax(0,1fr)] gap-4">
                <span />
                <div aria-hidden="true" className="relative h-[18px] text-[11.5px] font-semibold text-sub">
                  {timeline.ticks.map((t) => (
                    <span key={t.date} className="absolute" style={{ left: `${t.left}%` }}>
                      {dayKo(t.date)}
                    </span>
                  ))}
                  <span className="absolute -top-0.5 -translate-x-1/2 bg-paper px-1 font-extrabold text-ink" style={{ left: `${timeline.today}%` }}>
                    오늘
                  </span>
                </div>
              </div>
              {timeline.rows.map((r, i) => (
                <div key={`${shownTrials[i]!.start}-${i}`} className="grid grid-cols-[150px_minmax(0,1fr)] items-center gap-4 border-t border-line py-3.5">
                  <div>
                    <p className="text-[14px] font-extrabold">{r.row.day} 시작</p>
                    <p className="mt-0.5 text-[12px] font-semibold text-sub">{r.row.store}</p>
                  </div>
                  <div className="relative h-12" role="img" aria-label={`${r.row.day} ${r.row.store} 체험, ${r.row.gap ?? ""} ${r.row.what}. ${r.row.after}`}>
                    {timeline.ticks.map((t) => (
                      <span key={t.date} aria-hidden="true" className="absolute inset-y-0 border-l border-line" style={{ left: `${t.left}%` }} />
                    ))}
                    <span aria-hidden="true" className="absolute -inset-y-3.5 border-l border-ink" style={{ left: `${timeline.today}%` }} />
                    <span aria-hidden="true" className="absolute top-[9px] h-2 rounded-full bg-line" style={{ left: `${r.left}%`, width: `${Math.max(0.5, r.width)}%` }} />
                    <span aria-hidden="true" className="absolute top-[9px] h-2 rounded-full bg-ink" style={{ left: `${r.left}%`, width: `${Math.max(0.3, r.kept)}%` }} />
                    {r.cancel !== null && (
                      <span aria-hidden="true" className="absolute top-[5px] -ml-2 size-4 rounded-full border-2 border-paper bg-watch" style={{ left: `${r.cancel}%` }} />
                    )}
                    <span className="absolute top-[26px] whitespace-nowrap text-[13px] font-bold" style={{ left: `${Math.min(r.left, 60)}%` }}>
                      {r.row.gap && (
                        <>
                          <Mark signal={r.row.bad ? "red" : undefined}>
                            <span className="font-extrabold">{r.row.gap}</span>
                          </Mark>{" "}
                        </>
                      )}
                      {r.row.what}, {r.row.after}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
          </>
        )}
        <div className="flex flex-wrap gap-x-10 gap-y-3 text-[14px] font-bold">
          <p>
            취소 이유({label.cur})
            <span className="ml-2.5 font-semibold text-sub">{reasons.length ? reasons.map(([k, n]) => `${cancelReasonLabel(k)} ${num(n)}건`).join(", ") : "없음"}</span>
          </p>
          <p>
            체험 시작에서 취소 예약까지
            <span className="ml-2.5 font-semibold text-sub">{medianMin === null ? "취소 예약 없음" : `가운데 값 ${durationLabel(medianMin)}`}</span>
          </p>
        </div>
        <Foot>
          결제 웹훅(스토어 → RevenueCat) 기록으로 그려요. 운영자·시험 계정의 체험은 뺐어요. 취소를 되돌리면 &lsquo;취소했다가 되돌림&rsquo;으로 보여요.
          {data.trials.length > TRIAL_ROWS ? ` 최근 ${TRIAL_ROWS}건만 그려요(90일 동안 ${num(data.trials.length)}건).` : ""}
        </Foot>
      </Block>

      <div className="flex flex-wrap gap-x-14 gap-y-10 border-t border-line pt-8">
        <div className="min-w-0 flex-[1_1_420px]">
          <Block id="rev-title" title="매출" first>
            {nothingPaid ? (
              <div className="border-y border-line py-7">
                <p className="text-[16px] font-extrabold">{now.paying === 0 ? "아직 실제 결제가 없어요" : `${label.cur}엔 실제 결제가 없어요`}</p>
                <p className="mt-1.5 text-[13.5px] font-semibold leading-relaxed text-sub">첫 결제가 들어오면 매출, 결제한 사람, 갱신과 환불이 여기 나와요.</p>
              </div>
            ) : (
              <div>
                <RowBar label="원화 결제" share={null} value={won(cur.krw)} />
                <RowBar label="그 밖 통화" note={`$${cur.usd.toFixed(2)}, ${num(KRW_PER_USD)}원으로 셈`} share={null} value={won(cur.usd * KRW_PER_USD)} />
                <RowBar label="결제한 사람" share={null} value={`${num(cur.payers)}명`} />
                <RowBar label="구독 결제" note="갱신 포함, 체험 빼고" share={null} value={`${num(cur.subscriptions)}건`} />
                <RowBar label="환불" share={null} value={`${num(cur.refunds)}건`} />
                <RowBar label={`정산 예상`} note={`수수료 ${Math.round(STORE_FEE * 100)}% 뺌`} share={null} value={won(sales * (1 - STORE_FEE))} />
                <p className="mt-2 text-[12.5px] font-semibold text-sub">
                  {label.prev} 매출 {won(toKrw(prev))}
                </p>
              </div>
            )}
            <Foot>매출은 환불을 뺀 실제 스토어 결제, 수수료 전. 정산 예상은 수수료 15%를 뺀 값. 달러는 {num(KRW_PER_USD)}원으로 셈.</Foot>
          </Block>
        </div>
        <div className="min-w-0 flex-[1_1_420px]">
          <Block id="boost-title" title="핫부스터" desc={`${label.cur} 동안 생긴 것. iOS는 심사가 끝난 버전부터 떠요`} first>
            <div>
              <RowBar label="띄울 까닭이 생김" note={byReason || "없음"} share={boost.made / boostMax} value={`${num(boost.made)}명`} />
              <RowBar label="화면에 뜸" note={`${BOOST_HOURS}시간 67% 할인`} share={boost.shown / boostMax} value={`${num(boost.shown)}명`} />
              <RowBar label="결제" note={boost.shown ? `뜬 사람의 ${pct(boost.paid / boost.shown)}` : undefined} share={boost.paid / boostMax} value={`${num(boost.paid)}명`} />
            </div>
          </Block>
        </div>
      </div>

      <Block id="cost-title" title="비용(API)">
        <div className="flex flex-wrap gap-x-14 gap-y-8">
          <div className="min-w-0 flex-[1_1_420px]">
            <BarChart
              title="날마다"
              sum={`${label.cur} ${won(costKrw(cur.costUsd))}`}
              top={won(costMax)}
              unit="원"
              bars={bars(daily, costMax, { from: range.from, to: range.to })}
              aria={`날마다 API 비용, ${dayKo(trend.from)}부터 ${dayKo(trend.to)}까지`}
              note="Google 음성은 매달 100만 자까지 무료라 날마다 비용에서 빼고, 넘은 만큼은 아래 이번 달 항목에 넣어요."
            />
          </div>
          <div className="min-w-0 flex-[1_1_360px]">
            <h3 className="text-[15px] font-extrabold">{month} 항목별</h3>
            <p className="mt-1 text-[13px] font-semibold text-sub">합계 {won(kindsTotal)}</p>
            <div className="mt-3">
              {kinds.length === 0 && <p className="border-y border-line py-6 text-[14px] font-semibold text-sub">이번 달 비용이 없어요</p>}
              {kinds.map((k) => (
                <RowBar key={k.name} label={k.name} note={k.note ?? undefined} share={k.krw / kindMax} value={won(k.krw)} labelWidth="10rem" />
              ))}
            </div>
            <p className="mt-2.5 text-[12.5px] font-semibold leading-relaxed text-sub">
              Google 음성(Chirp)은 {month} {num(data.cost.ttsMonthChars)}자로 무료 {num(TTS_FREE_CHARS)}자의 {pct(data.cost.ttsMonthChars / TTS_FREE_CHARS)}예요.
            </p>
          </div>
        </div>
      </Block>
    </>
  );
}

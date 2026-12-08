/** @jsxRuntime automatic */
// 관리자 한눈에 탭 보기(2026-12-03 개편, 시안 '한눈에'). 숫자는 admin_overview(껍데기 OverviewTab.tsx가 부른다).
// 맨 위 남색 판 하나에 가장 먼저 보는 숫자(가입 다음 날 다시 들은 사람), 그 아래 기간 숫자 6개, 재방문율·리텐션·결제 전환율(RatesBlock, 2026-12-08), 방문 → 다시 듣기 단계, 체험·취소 예약, 30일 흐름.
// 남색 판은 리포트 VerdictFrame처럼 다크 모드에서도 같은 남색. 점으로 사람을 그리면 사람이 늘 때 못 쓰므로 비율 막대로(2026-12-03 사용자).

import Link from "next/link";
import type { AdminRange } from "../../lib/admin-range";
import {
  type AdminOverview,
  type AdminRates,
  WATCH_HIGH,
  WATCH_LOW,
  avgLabel,
  bars,
  clipMax,
  costKrw,
  dayKo,
  deltaLabel,
  flowSteps,
  niceMax,
  num,
  pct,
  periodLabels,
  ratio,
  revisitSeries,
  toKrw,
  trialRow,
  won,
} from "../../lib/admin-stats";
import { RatesBlock } from "./RatesBlock";
import { BarChart, Block, Delta, Figure, Figures, Foot, Mark, RowBar, WatchMeter } from "./view-parts";

export function OverviewView({
  data,
  rates = null,
  range,
  today,
  trend,
  watchLabel,
  salesHref,
  membersHref,
  nowIso,
}: {
  data: AdminOverview;
  /** 재방문율·리텐션·결제 전환율(admin_rates). 못 읽었으면 null(그 구역만 안내) */
  rates?: AdminRates | null;
  range: AdminRange;
  today: string;
  /** 추이 그래프 기간(trendRange) */
  trend: AdminRange;
  watchLabel: string;
  salesHref: string;
  membersHref: string;
  /** 체험 상태를 가를 지금 시각(테스트에서 고정) */
  nowIso: string;
}) {
  const { watch, cur, prev, now, flow } = data;
  const label = periodLabels(range, today);
  const watchShare = ratio(watch.listened, watch.n);
  const visitors = (cur.guests ?? 0) + cur.members;
  const cost = costKrw(cur.costUsd);
  const steps = flowSteps(flow);
  const trials = data.trials.map((t) => trialRow(t, nowIso));
  const trendSel = { from: range.from, to: range.to };
  const guestSeries = data.daily.map((d) => ({ date: d.date, v: d.guests }));
  const guestClip = clipMax(guestSeries.map((d) => d.v));
  const signupMax = niceMax(Math.max(0, ...data.daily.map((d) => d.signups)));
  const activeMax = niceMax(Math.max(0, ...data.daily.map((d) => d.active)));
  const revisit = rates ? revisitSeries(rates.revisit.daily) : [];
  const revisitMax = niceMax(Math.max(0, ...revisit.map((d) => d.v ?? 0)));
  const revisitCur = rates ? ratio(rates.revisit.cur.back, rates.revisit.cur.base) : null;
  const firstGuest = data.daily.find((d) => d.guests !== null)?.date ?? null;
  const counting = data.daily.length > 0 && firstGuest !== data.daily[0]!.date;

  return (
    <>
      <section aria-labelledby="watch-title" className="flex flex-wrap gap-x-12 gap-y-7 rounded-3xl bg-[#1F2340] px-5 py-6 text-white sm:px-8 sm:py-7 [--color-focus:#FFC23D]">
        <div className="min-w-0 flex-[1_1_420px]">
          <p className="text-[13px] font-extrabold text-mango">{watchLabel}</p>
          <h2 id="watch-title" className="mt-2 text-[20px] font-extrabold leading-[1.4] tracking-[-0.045em] sm:text-[23px]">
            가입 다음 날 다시 들은 사람
          </h2>
          {watch.n > 0 ? (
            <>
              <p className="mt-3.5 flex items-baseline gap-3.5">
                <span className="text-[46px] font-extrabold leading-none tracking-[-0.04em] sm:text-[56px]">
                  {num(watch.listened)}
                  <span className="text-[22px] font-bold text-white/70 sm:text-[28px]"> / {num(watch.n)}명</span>
                </span>
                <span className="text-[24px] font-extrabold text-mango sm:text-[28px]">{pct(watchShare)}</span>
              </p>
              <p className="mt-1.5 text-[13px] font-semibold text-white/70">다음 날 다시 온 사람은 {num(watch.returned)}명(들은 사람 포함)</p>
            </>
          ) : (
            <p className="mt-3.5 text-[16px] font-bold text-white/80">다음 날이 지난 가입자가 아직 없어요</p>
          )}
          <div className="relative mt-6 h-10">
            <WatchMeter share={watchShare} low={WATCH_LOW} high={WATCH_HIGH} aria={`${pct(watchShare)}, 기준선 20%와 30%`} />
            <span aria-hidden="true" className="absolute top-6 -translate-x-1/2 text-[12px] font-bold text-white/80" style={{ left: `${WATCH_LOW * 100}%` }}>
              20%
            </span>
            <span aria-hidden="true" className="absolute top-6 -translate-x-[40%] text-[12px] font-bold text-white/80" style={{ left: `${WATCH_HIGH * 100}%` }}>
              30%
            </span>
            <span aria-hidden="true" className="absolute right-0 top-6 text-[12px] font-bold text-white/50">
              100%
            </span>
          </div>
          <p className="mt-1.5 text-[12.5px] font-semibold text-white/80">30% 넘으면 유료 검증, 20% 밑이면 다시 보기</p>
        </div>
        <div className="flex min-w-0 flex-[1_1_360px] flex-col gap-3 pt-1">
          {watch.days.length === 0 && <p className="text-[13px] font-semibold text-white/70">가입한 날별 줄은 다음 날이 지난 가입자가 생기면 보여요</p>}
          {watch.days.map((d) => {
            const share = ratio(d.listened, d.n);
            return (
              <div key={d.date} className="grid grid-cols-[64px_minmax(0,1fr)_76px] items-center gap-2.5 sm:grid-cols-[92px_minmax(0,1fr)_128px] sm:gap-3.5">
                <span className="text-[12.5px] font-bold text-white/80 sm:text-[13px]">
                  {dayKo(d.date)}
                  <span className="hidden sm:inline"> 가입</span>
                </span>
                <WatchMeter small share={share} low={WATCH_LOW} high={WATCH_HIGH} aria={`${dayKo(d.date)} 가입 ${d.n}명 중 ${d.listened}명(${pct(share)})이 다음 날 들음`} />
                <span className="text-right leading-tight sm:whitespace-nowrap">
                  <span className="block text-[14px] font-extrabold sm:inline sm:text-[15px]">{pct(share)}</span>
                  <span className="block text-[11.5px] font-semibold text-white/70 sm:ml-1.5 sm:inline sm:text-[12px]">
                    {num(d.n)}명 중 {num(d.listened)}
                  </span>
                </span>
              </div>
            );
          })}
          <p className="mt-1.5 text-[12.5px] font-semibold leading-relaxed text-white/70">
            가입한 날별로 최근 7일까지 보여 줘요(전체는{" "}
            <Link href={membersHref} className="underline underline-offset-2">
              회원 탭
            </Link>
            ).{watch.pending > 0 ? ` 어제·오늘 가입한 ${num(watch.pending)}명은 다음 날이 지나면 들어가요.` : ""}
          </p>
        </div>
      </section>

      <Block id="fig-title" title={label.days === 1 ? label.cur : `${label.cur} 동안`} first>
        <Figures>
          <Figure label="방문자" value={`${num(visitors)}명`}>
            로그인 전 {cur.guests === null ? "세기 전" : `${num(cur.guests)}명`}
            <br />
            회원 {num(cur.members)}명
          </Figure>
          <Figure label="새로 가입" value={`${num(cur.signups)}명`}>
            <Delta d={deltaLabel(cur.signups, prev.signups)} />
            <br />
            {label.prev} {num(prev.signups)}명
          </Figure>
          <Figure label="하루 평균 활동" value={`${avgLabel(cur.dauAvg)}명`}>
            {label.days === 1 ? `활동한 회원 ${num(cur.active)}명` : `${label.days}일 동안 ${num(cur.active)}명`}
            <br />
            {label.prev} {num(prev.active)}명
          </Figure>
          <Figure label="체험 시작" value={`${num(cur.trials)}명`}>
            지금 체험 중 {num(now.trialing)}명
          </Figure>
          <Figure label="취소 예약" value={cur.cancels > 0 ? <Mark signal="red">{num(cur.cancels)}명</Mark> : `${num(cur.cancels)}명`}>
            지금 걸려 있는 것 {num(now.cancelPending)}명
          </Figure>
          <Figure label="매출" value={won(toKrw(cur))}>
            비용(API) {won(cost)}
          </Figure>
        </Figures>
      </Block>

      {/* 재방문율·리텐션·결제 전환율(2026-12-08). 예전 '앞 기간에도 온 회원' 칸은 재방문율의 '몇 명 중 몇 명'으로 옮겼다 */}
      <RatesBlock rates={rates} prevLabel={label.prev} />

      <div className="flex flex-wrap gap-x-14 gap-y-10 border-t border-line pt-8">
        <div className="min-w-0 flex-[1_1_420px]">
          <Block id="flow-title" title="방문에서 다시 듣기까지" desc="막대는 앞 단계에서 남은 비율. 어디서 가장 많이 빠지는지 봐요" first>
            <div>
              {steps.map((s) => (
                <RowBar key={s.label} label={s.label} note={s.note} share={s.share} value={s.n === null ? "—" : num(s.n)} labelWidth="8.5rem" />
              ))}
            </div>
          </Block>
        </div>
        <div className="min-w-0 flex-[1_1_420px]">
          <Block
            id="trial-title"
            title="체험과 취소 예약"
            desc={trials.length ? `최근 실제 스토어 체험 ${num(trials.length)}건` : undefined}
            first
            aside={
              <Link href={salesHref} className="inline-flex min-h-11 items-center text-[14px] font-bold underline-offset-2 hover:underline">
                매출 탭에서 보기
              </Link>
            }
          >
            {trials.length === 0 ? (
              <p className="border-y border-line py-6 text-[14px] font-semibold text-sub">아직 실제 체험이 없어요</p>
            ) : (
              <div>
                {trials.map((t, i) => (
                  <div key={`${data.trials[i]!.start}-${i}`} className="grid grid-cols-[92px_minmax(0,1fr)] gap-3.5 border-b border-line py-3">
                    <div>
                      <p className="text-[14px] font-extrabold">{t.day}</p>
                      <p className="mt-0.5 text-[12px] font-semibold text-sub">{t.store}</p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[15px] font-bold">
                        체험 시작{" "}
                        {t.gap && (
                          <>
                            <Mark signal={t.bad ? "red" : undefined}>
                              <span className="font-extrabold">{t.gap}</span>
                            </Mark>{" "}
                          </>
                        )}
                        {t.what}
                      </p>
                      <p className="mt-0.5 text-[12.5px] font-semibold text-sub">{t.after}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Block>
        </div>
      </div>

      <Block id="trend-title" title={`${dayKo(trend.from)} ~ ${dayKo(trend.to)} 흐름`} desc="진한 막대가 고른 기간, 옅은 막대는 그 앞">
        {/* 그래프 넷이라 넓으면 두 칸씩(셋+하나로 빈 반쪽이 남지 않게) */}
        <div className="grid gap-8 md:grid-cols-2">
          <BarChart
            title="로그인 전 방문자"
            sum={cur.guests === null ? "세기 전" : `고른 기간 ${num(cur.guests)}명`}
            top={num(guestClip.max)}
            bars={bars(guestSeries, guestClip.max, trendSel)}
            aria={`로그인 전 방문자, ${dayKo(trend.from)}부터 ${dayKo(trend.to)}까지`}
            note={
              guestClip.clipped || counting
                ? `${guestClip.clipped ? "튄 날(사람이 아닌 방문)은 잘라 그리고 값만 적어요. " : ""}${counting && firstGuest ? `${dayKo(firstGuest)}부터 셉니다.` : ""}`
                : undefined
            }
          />
          <BarChart
            title="새로 가입"
            sum={`고른 기간 ${num(cur.signups)}명`}
            top={num(signupMax)}
            bars={bars(
              data.daily.map((d) => ({ date: d.date, v: d.signups })),
              signupMax,
              trendSel,
            )}
            aria={`새로 가입, ${dayKo(trend.from)}부터 ${dayKo(trend.to)}까지`}
          />
          <BarChart
            title="하루 활동 회원"
            sum={`하루 평균 ${avgLabel(cur.dauAvg)}명`}
            top={num(activeMax)}
            bars={bars(
              data.daily.map((d) => ({ date: d.date, v: d.active })),
              activeMax,
              trendSel,
            )}
            aria={`하루 활동 회원, ${dayKo(trend.from)}부터 ${dayKo(trend.to)}까지`}
          />
          {rates && (
            <BarChart
              title="재방문율"
              sum={`고른 기간 ${pct(revisitCur)}`}
              top={`${revisitMax}%`}
              unit="%"
              empty="전날 온 회원 없음"
              bars={bars(revisit, revisitMax, trendSel)}
              aria={`날마다 재방문율(전날 온 회원 중 그날도 온 비율), ${dayKo(trend.from)}부터 ${dayKo(trend.to)}까지`}
              note="날마다 전날 온 회원 중 그날도 온 비율. 오늘 칸은 하루가 끝나기 전이라 낮게 나와요"
            />
          )}
        </div>
      </Block>

      <div className="border-t border-line pt-4">
        <Foot>
          운영자·시험 계정은 모든 숫자에서 빼요. 방문자 = 로그인 전 순방문자(날마다 센 값의 합) + 앱을 연 회원. 활동 = 앱을 열었거나 읽었거나 들은 것. 매출은 환불을 뺀 실제 스토어 결제(수수료 전), 비용은 쓴 만큼 드는 API만(Google 음성 무료 한도 안은 빼고).
        </Foot>
      </div>
    </>
  );
}

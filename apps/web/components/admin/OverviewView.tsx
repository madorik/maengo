/** @jsxRuntime automatic */
// 관리자 한눈에 탭 보기(2026-12-03 개편, 시안 '한눈에'). 숫자는 admin_overview(껍데기 OverviewTab.tsx가 부른다).
// 맨 위 남색 판 하나에 전체 가입자 중 들은 사람(admin_heard, 2026-12-29 사용자 '가입 다음날 다시들은 사람 통계는 의미 없어보인다. 그냥 전체 가입자중에 들은 사람 수를'), 그 아래 기간 숫자 6개, 재방문율·리텐션·결제 전환율(RatesBlock, 2026-12-08), 방문 → 듣기 단계, 체험·취소 예약, 30일 흐름.
// 남색 판은 리포트 VerdictFrame처럼 다크 모드에서도 같은 남색. 점으로 사람을 그리면 사람이 늘 때 못 쓰므로 비율 막대로(2026-12-03 사용자).

import Link from "next/link";
import type { AdminRange } from "../../lib/admin-range";
import {
  type AdminHeard,
  type AdminOverview,
  type AdminRates,
  HEARD_FROM,
  avgLabel,
  bars,
  clipMax,
  costKrw,
  dayKo,
  deltaLabel,
  flowSteps,
  heardWeeks,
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
import { BarChart, Block, Delta, Figure, Figures, Foot, Mark, RowBar, ShareMeter } from "./view-parts";

export function OverviewView({
  data,
  heard = null,
  rates = null,
  range,
  today,
  trend,
  salesHref,
  nowIso,
}: {
  data: AdminOverview;
  /** 전체 가입자 중 들은 사람(admin_heard). 못 읽었으면 null(그 자리만 안내) */
  heard?: AdminHeard | null;
  /** 재방문율·리텐션·결제 전환율(admin_rates). 못 읽었으면 null(그 구역만 안내) */
  rates?: AdminRates | null;
  range: AdminRange;
  today: string;
  /** 추이 그래프 기간(trendRange) */
  trend: AdminRange;
  salesHref: string;
  /** 체험 상태를 가를 지금 시각(테스트에서 고정) */
  nowIso: string;
}) {
  const { cur, prev, now, flow } = data;
  const label = periodLabels(range, today);
  const heardShare = heard ? ratio(heard.listened, heard.n) : null;
  const weeks = heard ? heardWeeks(heard) : [];
  const visitors = (cur.guests ?? 0) + cur.members;
  const cost = costKrw(cur.costUsd);
  const steps = flowSteps(flow, heard?.period ?? null);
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
      <section aria-labelledby="heard-title" className="flex flex-wrap gap-x-12 gap-y-7 rounded-3xl bg-[#1F2340] px-5 py-6 text-white sm:px-8 sm:py-7 [--color-focus:#FFC23D]">
        <div className="min-w-0 flex-[1_1_420px]">
          <h2 id="heard-title" className="text-[20px] font-extrabold leading-[1.4] tracking-[-0.045em] sm:text-[23px]">
            전체 가입자 중 들은 사람
          </h2>
          {!heard ? (
            <p className="mt-3.5 text-[16px] font-bold text-white/80">숫자를 읽지 못했어요. admin_heard가 운영에 들어갔는지 봐 주세요</p>
          ) : heard.n === 0 ? (
            <p className="mt-3.5 text-[16px] font-bold text-white/80">아직 가입자가 없어요</p>
          ) : (
            <>
              <p className="mt-3.5 flex items-baseline gap-3.5">
                <span className="text-[46px] font-extrabold leading-none tracking-[-0.04em] sm:text-[56px]">
                  {num(heard.listened)}
                  <span className="text-[22px] font-bold text-white/70 sm:text-[28px]"> / {num(heard.n)}명</span>
                </span>
                <span className="text-[24px] font-extrabold text-mango sm:text-[28px]">{pct(heardShare)}</span>
              </p>
              <div className="mt-6">
                <ShareMeter share={heardShare} aria={`전체 가입자 ${num(heard.n)}명 중 ${num(heard.listened)}명, ${pct(heardShare)}`} />
              </div>
              <p className="mt-3 text-[13px] font-semibold leading-relaxed text-white/70">
                소식이나 앵커 브리핑을 한 번이라도 들은 회원. {dayKo(HEARD_FROM)} 전에만 듣고 떠난 회원은 기록이 지워져 빠져 있어요
              </p>
            </>
          )}
        </div>
        <div className="flex min-w-0 flex-[1_1_360px] flex-col gap-3 pt-1">
          {weeks.length > 0 && <p className="text-[13px] font-bold text-white/80">가입한 주별</p>}
          {weeks.map((w) => {
            const share = ratio(w.listened, w.n);
            return (
              <div key={w.week} className="grid grid-cols-[84px_minmax(0,1fr)_76px] items-center gap-2.5 sm:grid-cols-[92px_minmax(0,1fr)_128px] sm:gap-3.5">
                <span className="text-[12.5px] font-bold text-white/80 sm:text-[13px]">{dayKo(w.week)} 주</span>
                <ShareMeter small share={share} aria={`${dayKo(w.week)} 주 가입 ${num(w.n)}명 중 ${num(w.listened)}명이 들음, ${pct(share)}`} />
                <span className="text-right leading-tight sm:whitespace-nowrap">
                  <span className="block text-[14px] font-extrabold sm:inline sm:text-[15px]">{pct(share)}</span>
                  <span className="block text-[11.5px] font-semibold text-white/70 sm:ml-1.5 sm:inline sm:text-[12px]">
                    {num(w.n)}명 중 {num(w.listened)}
                  </span>
                </span>
              </div>
            );
          })}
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
          <Block id="flow-title" title="방문에서 듣기까지" desc="막대는 앞 단계에서 남은 비율. 어디서 가장 많이 빠지는지 봐요" first>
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

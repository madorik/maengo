/** @jsxRuntime automatic */
// 관리자 한눈에 탭 '재방문율·리텐션·결제 전환율'(2026-12-08 사용자 'admin 페이지에 재방문율, 리텐션, 결제 전환율도 보여주자').
// 숫자는 admin_rates(껍데기 OverviewTab.tsx가 admin_overview와 함께 부른다). 상자 없이 얇은 선, 흐름은 이름·값 붙은 꺾은선으로만(점 셋 이상일 때).
// 테스트(lib/__tests__/admin-views.test.ts)가 node에서 그리므로 상대 경로.

import type { ReactNode } from "react";
import { type AdminRates, type RetentionPoint, dayKo, num, pct, ppDelta, ratio, retentionPoints } from "../../lib/admin-stats";
import { Block, Delta, Foot } from "./view-parts";

export function RatesBlock({ rates }: { rates: AdminRates | null }) {
  if (!rates) {
    return (
      <Block id="rate-title" title="재방문율·리텐션·결제 전환율">
        <p className="border-y border-line py-6 text-[14px] font-semibold text-sub">숫자를 읽지 못했어요. DB 함수 admin_rates가 운영에 들어갔는지 확인해 주세요</p>
      </Block>
    );
  }
  const { revisit, retention, conversion: c } = rates;
  const curRate = ratio(revisit.cur.back, revisit.cur.base);
  const prevRate = ratio(revisit.prev.back, revisit.prev.base);
  const delta = ppDelta(curRate, prevRate);
  const payRate = ratio(c.payers, c.members);
  const trialRate = ratio(c.trialPaid, c.trialsEnded);
  const trialing = c.trials - c.trialsEnded;
  const points = retentionPoints(retention);

  return (
    <Block id="rate-title" title="재방문율·리텐션·결제 전환율">
      <div className="flex flex-wrap gap-x-14 gap-y-9">
        <Rate label="재방문율, 어제까지 7일" value={pct(curRate)}>
          {revisit.cur.base > 0 ? `앞 7일에 온 ${num(revisit.cur.base)}명 중 ${num(revisit.cur.back)}명이 다시 왔어요` : "앞 7일에 온 회원이 없어요"}
          {delta && (
            <>
              <br />
              <Delta d={delta} />, 한 주 전에는 {pct(prevRate)}
            </>
          )}
        </Rate>

        <section aria-labelledby="ret-curve-title" className="min-w-0 flex-[2_1_380px]">
          <h3 id="ret-curve-title" className="text-[13px] font-bold text-sub">
            리텐션
          </h3>
          <p className="mt-1 text-[12.5px] font-semibold text-sub">
            {retention.n > 0 ? `${dayKo(retention.from)} 주부터 가입한 ${num(retention.n)}명이 다시 온 비율` : "최근 8주에 가입한 회원이 없어요"}
          </p>
          <RetentionCurve points={points} />
        </section>

        <Rate label="결제 전환율" value={pct(payRate)}>
          가입한 {num(c.members)}명 중 {num(c.payers)}명이 결제했어요
          <dl className="mt-3 border-t border-line">
            <Line
              name="체험 → 결제"
              note={c.trialsEnded > 0 ? `체험이 끝난 ${num(c.trialsEnded)}명 중 ${num(c.trialPaid)}명${trialing > 0 ? `, 체험 중 ${num(trialing)}명` : ""}` : trialing > 0 ? `체험 중 ${num(trialing)}명, 끝난 체험 없음` : "아직 체험한 회원이 없어요"}
              value={pct(trialRate)}
            />
            <Line name="체험 없이 바로 결제" note="체험을 거치지 않은 첫 결제" value={`${num(c.payersNoTrial)}명`} />
          </dl>
        </Rate>
      </div>
      <Foot>
        재방문율은 위에서 고른 기간과 상관없이 어제까지 7일이에요. 그 앞 7일에 온 회원 중 이 7일에도 온 비율. 리텐션은 다음 날, 7~13일 사이, 30~36일 사이에 하루라도 앱을 열었거나
        읽었거나 들은 비율로, 그 기간이 다 지난 사람만 세요(회원 탭 표를 합친 값). 결제 전환율은 기간과 상관없이 지금까지, 실제 스토어 결제만(체험·환불 뺌).
      </Foot>
    </Block>
  );
}

/** 비율 한 칸: 이름, 큰 값, 아래 설명 */
function Rate({ label, value, children }: { label: string; value: string; children: ReactNode }) {
  return (
    <div className="min-w-0 flex-[1_1_220px]">
      <p className="text-[13px] font-bold text-sub">{label}</p>
      <p className="mt-1.5 text-[30px] font-extrabold leading-tight tracking-[-0.03em]">{value}</p>
      <div className="mt-1 text-[12.5px] font-semibold leading-normal text-sub">{children}</div>
    </div>
  );
}

function Line({ name, note, value }: { name: string; note: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-line py-2.5">
      <dt className="min-w-0">
        <span className="block text-[13.5px] font-extrabold text-ink">{name}</span>
        <span className="block text-[12px] font-semibold text-sub">{note}</span>
      </dt>
      <dd className="shrink-0 text-[17px] font-extrabold text-ink">{value}</dd>
    </div>
  );
}

/** 가입한 날(100%)부터 다시 온 비율이 줄어드는 꺾은선. 점마다 값, 아래에 이름과 몇 명 중 몇 명. 셀 사람이 없는 점은 '아직' */
function RetentionCurve({ points }: { points: RetentionPoint[] }) {
  const drawn = points.map((p, i) => ({ ...p, i })).filter((p): p is RetentionPoint & { i: number; share: number } => p.share !== null);
  const x = (i: number) => 12.5 + i * 25;
  const y = (share: number) => (1 - Math.min(1, share)) * 100;
  const aria = `리텐션: ${points.map((p) => `${p.label} ${p.share === null ? "아직" : pct(p.share)}`).join(", ")}`;
  return (
    <figure className="mt-4">
      <div role="img" aria-label={aria} className="relative mt-10 h-[120px] border-b border-line-dark">
        <div aria-hidden="true" className="absolute inset-x-0 top-0 border-t border-line" />
        {/* 점 둘이면 선을 긋지 않는다(두 점 직선 금지, 2026-12-05) */}
        {drawn.length >= 3 && (
          <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible text-ink">
            <polyline points={drawn.map((p) => `${x(p.i)},${y(p.share)}`).join(" ")} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
        )}
        {drawn.map((p) => (
          <span key={p.label} aria-hidden="true" className="absolute" style={{ left: `${x(p.i)}%`, top: `${y(p.share)}%` }}>
            <span className="absolute left-0 top-0 block size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink ring-[3px] ring-paper" />
            {/* 선이 왼쪽 위에서 내려오므로 둘째 점부터는 값을 오른쪽으로 비켜 둔다(가운데 두면 가파른 선이 글자를 지난다) */}
            <span className={`absolute bottom-2.5 left-0 whitespace-nowrap text-[15px] font-extrabold tabular-nums ${p.i === 0 ? "-translate-x-1/2" : "-translate-x-[15%]"}`}>{pct(p.share)}</span>
          </span>
        ))}
      </div>
      <div aria-hidden="true" className="mt-2 grid grid-cols-4 text-center">
        {points.map((p, i) => (
          <div key={p.label} className="min-w-0">
            <p className="whitespace-nowrap text-[11.5px] font-extrabold tracking-[-0.04em] sm:text-[12.5px] sm:tracking-normal">{p.label}</p>
            <p className="mt-0.5 text-[11.5px] font-semibold text-sub">{p.share === null ? "아직" : i === 0 ? `${num(p.base)}명` : `${num(p.base)}명 중 ${num(p.n)}`}</p>
          </div>
        ))}
      </div>
    </figure>
  );
}

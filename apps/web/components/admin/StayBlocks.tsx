/** @jsxRuntime automatic */
// 관리자 한눈에 탭 '누가 남고 언제 떠나나'(2026-12-29 사용자 '유의미한 통계 보여줄 수 있는거 있어?' → 시안 3개 → '1안으로해.').
// 숫자는 admin_stay(껍데기 OverviewTab.tsx가 부른다). 셋 다 고른 기간과 상관없이 지금 기준이라 각자 언제 것인지 적는다.
//   FirstDay: 남색 판 오른쪽. 첫날 들은 사람과 안 들은 사람이 7~13일 사이에 다시 온 비율. 원인이라 단정하지 않는 한 줄은 판 아래(OverviewView)
//   WeeklyBlock: 7일씩 여섯 번 온 회원. 새 가입이 준 것과 있던 회원이 준 것을 가른다
//   LeaveBlock: 가입하고 마지막으로 온 날로 셋으로 나눈 막대
// 테스트(lib/__tests__/admin-views.test.ts)가 node에서 그리므로 상대 경로.

import { type AdminStay, dayKo, deltaLabel, leaveParts, num, pct, ratio, stayWeeks } from "../../lib/admin-stats";
import { Block, Delta, Mark, ShareMeter } from "./view-parts";

const NO_STAY = "숫자를 읽지 못했어요. DB 함수 admin_stay가 운영에 들어갔는지 확인해 주세요";

export function FirstDay({ first }: { first: AdminStay["first"] | null }) {
  const n = first ? first.heard.n + first.quiet.n : 0;
  return (
    <section aria-labelledby="first-title" className="min-w-0 flex-[1_1_360px]">
      <h2 id="first-title" className="text-[18px] font-extrabold leading-[1.4] tracking-[-0.035em]">
        첫날 들은 사람이 더 남나
      </h2>
      <p className="mt-0.5 text-[13px] font-semibold leading-normal text-white/70">가입하고 7~13일 사이에 다시 온 비율</p>
      {!first ? (
        <p className="mt-4 text-[14px] font-bold text-white/80">{NO_STAY}</p>
      ) : n === 0 ? (
        <p className="mt-4 text-[14px] font-bold text-white/80">가입하고 2주가 지난 회원이 아직 없어요</p>
      ) : (
        <div className="mt-4 flex flex-col gap-5">
          <FirstRow name="첫날 들은 사람" {...first.heard} hot />
          <FirstRow name="첫날 안 들은 사람" {...first.quiet} />
        </div>
      )}
    </section>
  );
}

function FirstRow({ name, n, back, hot = false }: { name: string; n: number; back: number; hot?: boolean }) {
  const share = ratio(back, n);
  return (
    <div>
      <p className="flex items-baseline justify-between gap-4">
        <span className={`text-[14px] font-bold ${hot ? "" : "text-white/85"}`}>{name}</span>
        <span className="whitespace-nowrap">
          <span className="mr-2.5 text-[13px] font-semibold text-white/70">{n > 0 ? `${num(n)}명 중 ${num(back)}명` : "아직 없음"}</span>
          <span className={`text-[26px] font-extrabold leading-none tracking-[-0.03em] sm:text-[28px] ${hot ? "text-mango" : ""}`}>{pct(share)}</span>
        </span>
      </p>
      <div className="mt-2">
        <ShareMeter share={share} dim={!hot} aria={`${name} ${num(n)}명 중 ${num(back)}명이 다시 옴, ${pct(share)}`} />
      </div>
    </div>
  );
}

/** 가장 높은 막대의 높이. 숫자는 칸이 이만큼은 돼야 안에 적는다 */
const TALL = 168;
const FITS = 17;
const COLS = "grid grid-cols-[44px_repeat(6,minmax(0,1fr))] sm:grid-cols-[62px_repeat(6,minmax(0,1fr))]";

export function WeeklyBlock({ weeks }: { weeks: AdminStay["weeks"] | null }) {
  const cols = weeks ? stayWeeks(weeks, TALL) : [];
  const cur = cols.at(-1);
  const prev = cols.at(-2);
  return (
    <Block id="week-title" title="매주 온 회원" desc="어제부터 거꾸로 7일씩, 하루라도 온 회원" first>
      {!cur || !prev ? (
        <p className="border-y border-line py-6 text-[14px] font-semibold text-sub">{NO_STAY}</p>
      ) : (
        <>
          <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-[30px] font-extrabold leading-tight tracking-[-0.03em]">{num(cur.total)}명</span>
            <span className="text-[13px] font-semibold text-sub">
              <Delta d={deltaLabel(cur.total, prev.total)} />, 한 주 전 {num(prev.total)}명
            </span>
          </p>
          <div aria-hidden="true" className="flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px] font-bold">
            <span className="inline-flex items-center gap-1.5">
              <span className="block size-2.5 rounded-[3px] bg-ink" />
              이미 가입한 회원
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="block size-2.5 rounded-[3px] bg-line-dark" />그 7일에 새로 가입
            </span>
          </div>
          <div role="img" aria-label={`매주 온 회원: ${cols.map((c) => `${dayKo(c.to)}까지 ${num(c.total)}명(이미 가입 ${num(c.old)}, 새 가입 ${num(c.new)}, 3일 이상 온 단골 ${num(c.core)})`).join(", ")}`}>
            <div className={`${COLS} items-end border-b border-line-dark`}>
              <span />
              {cols.map((c) => (
                <div key={c.to} className="flex min-w-0 flex-col items-center text-[12px] font-bold leading-none">
                  <span className="pb-1.5 text-[15px] font-extrabold">{num(c.total)}</span>
                  <span className="flex w-[84%] max-w-10 flex-col gap-0.5 overflow-hidden rounded-t-[4px]">
                    {c.newH > 0 && (
                      <span className="flex items-center justify-center bg-line-dark text-ink" style={{ height: c.newH }}>
                        {c.newH >= FITS && num(c.new)}
                      </span>
                    )}
                    {c.oldH > 0 && (
                      <span className="flex items-center justify-center bg-ink text-paper" style={{ height: c.oldH }}>
                        {c.oldH >= FITS && num(c.old)}
                      </span>
                    )}
                  </span>
                </div>
              ))}
            </div>
            <div className={`${COLS} mt-2 text-center text-[11px] font-semibold tracking-[-0.03em] text-sub sm:text-[12px] sm:tracking-normal`}>
              <span />
              {cols.map((c) => (
                <span key={c.to} className={`whitespace-nowrap ${c === cur ? "font-extrabold text-ink" : ""}`}>
                  {c.label}
                </span>
              ))}
            </div>
            <div className={`${COLS} mt-2.5 items-center border-t border-line pt-2.5 text-center`}>
              <span className="whitespace-nowrap text-left text-[11px] font-bold leading-[1.35] tracking-[-0.03em] text-sub sm:text-[12px] sm:tracking-normal">
                3일 이상
                <br />온 단골
              </span>
              {cols.map((c) => (
                <span key={c.to} className="text-[16px] font-extrabold">
                  {num(c.core)}
                </span>
              ))}
            </div>
          </div>
        </>
      )}
    </Block>
  );
}

/** 떠난 두 덩어리는 회색, 남은 덩어리만 망고. 옅은 회색(line-dark)은 다크에서 어두워져 글자색이 따라 바뀌고, 나머지 둘은 늘 남색 글자 */
const LEAVE_COLOR = { day0: "bg-faint text-[#1F2340]", week: "bg-line-dark text-ink", stay: "bg-mango text-[#1F2340]" } as const;

export function LeaveBlock({ leave }: { leave: AdminStay["leave"] | null }) {
  const parts = leave ? leaveParts(leave) : [];
  return (
    <Block id="leave-title" title="가입하고 언제 떠나나" desc={leave && leave.n > 0 ? `${dayKo(leave.from)}부터 ${dayKo(leave.to)}까지 가입한 ${num(leave.n)}명` : undefined} first>
      {!leave ? (
        <p className="border-y border-line py-6 text-[14px] font-semibold text-sub">{NO_STAY}</p>
      ) : leave.n === 0 ? (
        <p className="border-y border-line py-6 text-[14px] font-semibold text-sub">가입하고 2주가 지난 회원이 아직 없어요</p>
      ) : (
        <div>
          <div aria-hidden="true" className="flex h-[60px] gap-[3px] overflow-hidden rounded-[14px]">
            {parts
              .filter((p) => p.n > 0)
              .map((p) => (
                <span key={p.id} className={`flex min-w-[58px] items-center rounded-[4px] pl-2.5 text-[20px] font-extrabold tracking-[-0.03em] sm:pl-3.5 sm:text-[22px] ${LEAVE_COLOR[p.id]}`} style={{ flex: `${p.n} 1 0` }}>
                  {pct(p.share)}
                </span>
              ))}
          </div>
          <dl className="mt-2">
            {parts.map((p) => (
              <div key={p.id} className="flex items-center gap-3 border-b border-line py-3.5 md:py-6">
                <span aria-hidden="true" className={`block size-3 shrink-0 rounded-[4px] ${LEAVE_COLOR[p.id]}`} />
                <dt className="min-w-0 flex-1">
                  <span className="block text-[15px] font-extrabold">{p.label}</span>
                  <span className="mt-0.5 block text-[12.5px] font-semibold text-sub">{p.note}</span>
                </dt>
                <dd className="whitespace-nowrap text-[20px] font-extrabold tracking-[-0.03em]">
                  {p.most ? <Mark signal="red">{num(p.n)}명</Mark> : `${num(p.n)}명`}
                  <span className="sr-only">, {pct(p.share)}</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </Block>
  );
}

/** @jsxRuntime automatic */
// 관리자 회원 탭 보기(2026-12-03 개편, 시안 '회원'). 숫자는 admin_members(껍데기 MembersTab.tsx).
// 방문자(로그인 전은 날마다 새 사람으로 센다), 가입, 가입한 주별 재방문, 회원 상태, 지난 14일 동안 온 날 수.

import type { TierId } from "@maengo/core/abilities";
import type { ReactNode } from "react";
import type { AdminRange } from "../../lib/admin-range";
import {
  type AdminMembers,
  MEMBER_STATES,
  WATCH_HIGH,
  bars,
  clipMax,
  dayKo,
  deltaLabel,
  niceMax,
  num,
  pct,
  periodLabels,
  platformSplit,
  ratio,
  tierCounts,
  tierRule,
} from "../../lib/admin-stats";
import { BarChart, Block, Delta, Figure, Figures, Foot, Mark, RowBar, SplitBar } from "./view-parts";

/** 재방문 칸: 'n / base' + 비율. 모수가 없으면 '아직', 셀 수 없으면 '기록 지워짐'. 30% 넘으면 망고 형광펜 */
/** 재방문 칸 값: 기록 지워짐 · 아직 · 'n / base'와 비율(30% 넘으면 형광펜). 표(PC)와 쌓은 목록(휴대폰)이 같이 쓴다 */
function CellValue({ n, base }: { n: number | null; base: number }) {
  if (n === null) return <span className="font-semibold text-sub">기록 지워짐</span>;
  if (base === 0) return <span className="font-semibold text-sub">아직</span>;
  const r = ratio(n, base);
  const text = `${num(n)} / ${num(base)}`;
  return (
    <span className="font-bold tabular-nums">
      {r !== null && r >= WATCH_HIGH ? <Mark>{text}</Mark> : text}
      <small className="ml-1.5 text-[12px] font-semibold text-sub">{pct(r)}</small>
    </span>
  );
}

function Cell({ n, base }: { n: number | null; base: number }) {
  return (
    <td className="whitespace-nowrap border-t border-line py-2.5 pr-3 text-[14px]">
      <CellValue n={n} base={base} />
    </td>
  );
}

export function MembersView({
  data,
  range,
  today,
  trend,
  tierIcon,
}: {
  data: AdminMembers;
  range: AdminRange;
  today: string;
  trend: AdminRange;
  /** 등급 아이콘(앱의 TierBadge). 껍데기가 넘긴다(클라이언트 컴포넌트라 테스트에선 없이 그린다) */
  tierIcon?: (id: TierId) => ReactNode;
}) {
  const tiers = tierCounts(data.abilities ?? [], data.abilityNone ?? 0);
  const tierMax = Math.max(1, ...tiers.tiers.map((t) => t.n));
  const greens = tiers.tiers[0]?.n ?? 0;
  const label = periodLabels(range, today);
  const sel = { from: range.from, to: range.to };
  const guestSeries = data.daily.map((d) => ({ date: d.date, v: d.guests }));
  const guestClip = clipMax(guestSeries.map((d) => d.v));
  const memberMax = niceMax(Math.max(0, ...data.daily.map((d) => d.members)));
  const guestSum = data.guestPlatforms.web + data.guestPlatforms.ios + data.guestPlatforms.android;
  const memberSum = data.memberPlatforms.web + data.memberPlatforms.ios + data.memberPlatforms.android;
  const guestParts = platformSplit(data.guestPlatforms);
  const memberParts = platformSplit(data.memberPlatforms);
  const providerTotal = data.providers.google + data.providers.apple + data.providers.other;
  const stateMax = Math.max(1, ...MEMBER_STATES.map((s) => data.states[s.key]));
  const dayMax = niceMax(Math.max(0, ...data.activeDays));
  const never = data.activeDays[0] ?? 0;
  const often = data.activeDays.slice(5).reduce((n, v) => n + v, 0);
  const firstGuest = data.daily.find((d) => d.guests !== null)?.date ?? null;
  const counting = data.daily.length > 0 && firstGuest !== data.daily[0]!.date;
  const span = `${dayKo(trend.from)}부터 ${dayKo(trend.to)}까지`;

  return (
    <>
      <Block id="visit-title" title="방문자" desc="로그인 전은 날마다 새 사람으로 세요(개인정보 때문에 같은 사람을 이어 보지 않아요). 회원은 사람마다 셉니다" first>
        <div className="grid gap-9 lg:grid-cols-2">
          <div className="min-w-0">
            <BarChart
              title="로그인 전 방문자"
              sum={`${label.cur} ${num(guestSum)}명`}
              top={num(guestClip.max)}
              bars={bars(guestSeries, guestClip.max, sel)}
              aria={`로그인 전 방문자, ${span}`}
            />
            <p className="mb-2 mt-4 text-[13px] font-bold text-sub">{label.cur} 어디서 왔나</p>
            <SplitBar parts={guestParts} aria={guestParts.map((p) => `${p.label} ${p.n}명`).join(", ")} />
            <p className="mt-3 text-[12.5px] font-semibold leading-relaxed text-sub">
              {guestClip.clipped ? "튄 날(사람이 아닌 방문)은 잘라 그리고 값만 적어요. " : ""}
              {counting && firstGuest ? `${dayKo(firstGuest)}부터 셉니다. ` : ""}앱은 설치하고 로그인 화면을 연 사람이에요.
            </p>
          </div>
          <div className="min-w-0">
            <BarChart
              title="회원 방문자"
              sum={`${label.cur} ${num(memberSum)}명`}
              top={num(memberMax)}
              bars={bars(
                data.daily.map((d) => ({ date: d.date, v: d.members })),
                memberMax,
                sel,
              )}
              aria={`회원 방문자, ${span}`}
            />
            <p className="mb-2 mt-4 text-[13px] font-bold text-sub">{label.cur} 어디서 왔나</p>
            <SplitBar parts={memberParts} aria={memberParts.map((p) => `${p.label} ${p.n}명`).join(", ")} />
            <p className="mt-3 text-[12.5px] font-semibold leading-relaxed text-sub">한 사람이 iOS와 Android를 다 쓰면 양쪽에 세요.</p>
          </div>
        </div>
      </Block>

      <Block id="signup-title" title="가입">
        <Figures>
          <Figure label={`새로 가입(${label.cur})`} value={`${num(data.signups)}명`}>
            <Delta d={deltaLabel(data.signups, data.prevSignups)} /> {label.prev} {num(data.prevSignups)}명
          </Figure>
          <Figure label="전체 회원" value={`${num(data.total)}명`}>
            {dayKo(range.to)} 끝 기준
          </Figure>
          <Figure label="알림 켠 회원" value={`${num(data.pushOn)}명`}>
            지금, 전체의 {pct(ratio(data.pushOn, data.total))}
          </Figure>
          <Figure
            label="가입 수단"
            value={
              <>
                구글 {num(data.providers.google)}
                <span className="text-[18px] text-sub"> / 애플 {num(data.providers.apple)}</span>
              </>
            }
          >
            전체 {num(providerTotal)}명{data.providers.other ? `, 그 밖 ${num(data.providers.other)}명` : ""}
          </Figure>
        </Figures>
      </Block>

      <Block
        id="ret-title"
        title="재방문(가입한 주별)"
        desc={
          <>
            그날이 다 지난 사람만 셉니다. <Mark>밑줄</Mark>은 30% 넘은 칸
          </>
        }
      >
        {data.cohorts.length === 0 ? (
          <p className="border-y border-line py-6 text-[14px] font-semibold text-sub">아직 가입한 회원이 없어요</p>
        ) : (
          <>
          {/* 휴대폰은 표를 좌우로 밀지 않게 가입 주마다 네 칸을 두 줄로 쌓는다(2026-12-03 사용자 '좌우 스크롤'). PC는 표 */}
          <ul className="md:hidden">
            {data.cohorts.map((c) => (
              <li key={c.week} className="border-t border-line py-3">
                <p className="text-[14px] font-extrabold">
                  {dayKo(c.week)} 주<span className="ml-2 font-bold text-sub">{num(c.n)}명 가입</span>
                </p>
                <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-[14px]">
                  {(
                    [
                      ["다음 날 다시 옴", c.d1, c.d1Base],
                      ["다음 날 들음", c.d1Listen, c.d1Base],
                      ["7일 뒤 다시 옴", c.d7, c.d7Base],
                      ["30일 뒤 다시 옴", c.d30, c.d30Base],
                    ] as const
                  ).map(([name, n, base]) => (
                    <div key={name}>
                      <dt className="text-[12px] font-semibold text-sub">{name}</dt>
                      <dd>
                        <CellValue n={n} base={base} />
                      </dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[640px] border-collapse text-left">
              <thead>
                <tr className="text-[12.5px] font-bold text-sub">
                  <th scope="col" className="whitespace-nowrap pb-2.5 pr-3 font-bold">
                    가입한 주
                  </th>
                  <th scope="col" className="whitespace-nowrap pb-2.5 pr-3 font-bold">
                    가입
                  </th>
                  <th scope="col" className="whitespace-nowrap pb-2.5 pr-3 font-bold">
                    다음 날 다시 옴
                  </th>
                  <th scope="col" className="whitespace-nowrap pb-2.5 pr-3 font-bold">
                    다음 날 들음
                  </th>
                  <th scope="col" className="whitespace-nowrap pb-2.5 pr-3 font-bold">
                    7일 뒤 다시 옴
                  </th>
                  <th scope="col" className="whitespace-nowrap pb-2.5 pr-3 font-bold">
                    30일 뒤 다시 옴
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.cohorts.map((c) => (
                  <tr key={c.week}>
                    <td className="whitespace-nowrap border-t border-line py-2.5 pr-3 text-[14px] font-bold">{dayKo(c.week)} 주</td>
                    <td className="whitespace-nowrap border-t border-line py-2.5 pr-3 text-[14px] font-bold tabular-nums">{num(c.n)}명</td>
                    <Cell n={c.d1} base={c.d1Base} />
                    <Cell n={c.d1Listen} base={c.d1Base} />
                    <Cell n={c.d7} base={c.d7Base} />
                    <Cell n={c.d30} base={c.d30Base} />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
        <Foot>
          &lsquo;기록 지워짐&rsquo;은 들음 기록이 14일 뒤 지워져서 못 센 칸이에요. 2026년 12월 개편부터 날마다 숫자를 따로 남겨서 앞으로는 지워지지 않아요. 다시 옴 = 앱을 열었거나
          읽었거나 들은 것.
        </Foot>
      </Block>

      <div className="flex flex-wrap gap-x-14 gap-y-10 border-t border-line pt-8">
        <div className="min-w-0 flex-[1_1_420px]">
          <Block id="state-title" title={`회원 ${num(data.total)}명은 지금`} desc={`${dayKo(range.to)}까지 활동으로 나눠요`} first>
            <div>
              {MEMBER_STATES.map((s) => (
                <RowBar key={s.key} label={s.label} note={s.rule} share={data.states[s.key] / stateMax} value={num(data.states[s.key])} />
              ))}
            </div>
          </Block>
        </div>
        <div className="min-w-0 flex-[1_1_420px]">
          <Block id="days-title" title="지난 14일 동안 온 날 수" desc="몇 명이 며칠 왔는지" first>
            <div>
              <div role="img" aria-label={data.activeDays.map((v, i) => `${i}일 ${v}명`).join(", ")} className="flex h-[150px] items-end gap-1 border-b border-line-dark pt-5">
                {data.activeDays.map((v, i) => (
                  <div key={i} title={`${i}일 온 회원 ${v}명`} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
                    {v > 0 && <span className="text-[11.5px] font-extrabold">{num(v)}</span>}
                    {v > 0 && <div className="w-full max-w-[22px] rounded-t-[4px] bg-ink" style={{ height: Math.max(3, Math.round((v / dayMax) * 110)) }} />}
                  </div>
                ))}
              </div>
              <div aria-hidden="true" className="mt-1.5 flex gap-1 text-[11px] font-semibold text-sub">
                {data.activeDays.map((_, i) => (
                  <span key={i} className="flex-1 text-center">
                    {i}
                  </span>
                ))}
              </div>
            </div>
            <Foot>
              {num(never)}명은 14일 동안 한 번도 안 왔고, 5일 이상 온 사람은 {num(often)}명이에요.
            </Foot>
          </Block>
        </div>
      </div>

      {/* 등급별 회원(2026-12-03 사용자 '등급도 볼 수 있게 하자, 현재 등급별 인원 수'). 기간과 상관없는 지금 값, 0명인 등급도 줄로(어디까지 올라왔는지 보이게) */}
      <div className="flex flex-wrap gap-x-14 gap-y-6 border-t border-line pt-8">
        <div className="min-w-0 flex-[1_1_420px]">
          <Block id="tier-title" title="등급별 회원(지금)" first>
            <div>
              {tiers.tiers.map((t) => (
                <RowBar
                  key={t.id}
                  label={
                    <span className="flex items-center gap-2">
                      {tierIcon?.(t.id)}
                      {t.label}
                    </span>
                  }
                  note={t.id === "green" ? `${tierRule(t.id)}, 그중 아직 아무것도 안 한 새싹 ${num(tiers.sprouts)}명` : tierRule(t.id)}
                  share={t.n / tierMax}
                  value={`${num(t.n)}명`}
                  labelWidth="13rem"
                />
              ))}
            </div>
          </Block>
        </div>
        <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-2.5 sm:pt-10">
          <p className="text-[14px] font-bold leading-relaxed">
            그린 맹고 {num(greens)}명 중 {num(tiers.sprouts)}명은 아직 아무것도 안 한 새싹이에요.
          </p>
          <Foot>
            앱과 같은 규칙(능력치 점수와 최근 14일 도장 찍은 날)으로 세요. 점수는 그 사람이 앱에서 무언가 할 때 정산돼요. 한동안 안 온 회원은 깎일 점수가 아직 덜 빠진 등급일 수 있어요.
          </Foot>
        </div>
      </div>
    </>
  );
}

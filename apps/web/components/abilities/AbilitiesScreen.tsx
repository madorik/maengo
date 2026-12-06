import Link from "next/link";
import { ABILITY, TIERS, abilityType, lowest, nextTier, nextTierLine, ranked, shownDelta, shownScore, tierOf, type AbilityId, type Tier, type TierId } from "@maengo/core/abilities";
import { Crown, IconCheck } from "@/components/icons";
import type { AbilitiesView } from "@/lib/server/abilities";
import { AbilityHexagon } from "./AbilityHexagon";
import { ListenNowButton } from "./ListenNowButton";
import { TierBadge } from "./TierBadge";
import { TierTile } from "./TierTile";

/** 가장 낮은 능력을 올리는 법: 한 줄과 버튼 하나. 듣기는 그 자리에서 바로 튼다 */
const TIP: Record<AbilityId, { text: (premium: boolean) => string; action: "listen" | { href: string; label: string } }> = {
  listen: { text: () => "브리핑을 들으면 청취력이 올라요", action: "listen" },
  endure: { text: () => "매일 출석체크하면 지구력이 올라요", action: "listen" },
  read: { text: () => "소식을 열어 보면 독해력이 올라요", action: { href: "/today", label: "소식 보기" } },
  analyze: { text: (premium) => (premium ? "이슈 분석을 보면 분석력이 올라요" : "맹고 AI에게 물으면 분석력이 올라요"), action: { href: "/today", label: "소식 보기" } },
  insight: { text: () => "여러 주제를 보면 통찰력이 올라요", action: { href: "/today", label: "소식 보기" } },
  foresee: { text: () => "결과를 맞히면 예지력이 올라요", action: { href: "/report", label: "맞히러 가기" } },
};

const ACTION = "btn inline-flex h-11 shrink-0 items-center justify-center px-4 text-[15px] no-underline";

/**
 * 내 경제 능력치 화면 몸통(2026-12-02 사용자, 같은 날 '설명이 너무 많아'로 글을 줄였다). 데이터는 app/(app)/(main)/abilities/page.tsx가 읽어 준다.
 * 제목 → 등급과 유형 → 다음 등급까지 → 육각형 → 능력별 점수(깎였을 때만 까닭 한 줄) → 올리는 법 한 줄과 버튼 → 접어 둔 점수 매기는 법.
 * 아무것도 안 한 사람은 '자라나는 새싹'
 */
export function AbilitiesScreen({ v }: { v: AbilitiesView }) {
  const tier = tierOf(v.scores, v.stampDays, v.gold);
  const next = nextTier(v.scores, v.stampDays, v.gold);
  const low = lowest(v.scores);
  const tip = TIP[low];
  const deltas = Object.fromEntries(ranked(v.scores).map((id) => [id, shownDelta(v.changes[id].delta)])) as Record<AbilityId, number>;
  const hexLabel = `능력치: ${ranked(v.scores)
    .map((id) => `${ABILITY[id].label} ${shownScore(v.scores[id])}${deltas[id] > 0 ? `(이번 주 +${deltas[id]})` : deltas[id] < 0 ? `(이번 주 −${-deltas[id]})` : ""}`)
    .join(", ")}`;

  return (
    <div className="mx-auto max-w-[640px] px-5 py-8 lg:py-12">
      {/* 시즌(분기 초기화)은 없앴다(2026-12-03 사용자 '시즌제로 하지 말자') */}
      <h1 className="text-[28px] font-black tracking-[-0.03em]">내 경제 능력치</h1>

      <section aria-label="등급과 유형" className="mt-5 flex items-center gap-3.5">
        {/* 2026-12-03 사용자 '등급 아이콘이 좀 작은 것 같아', 같은 날 테두리 시안 ② 흰 둥근 네모(카드) */}
        <TierTile tier={tier.id} />
        {/* 등급이 위, 유형 이름이 아래(2026-12-03 사용자: 한 번 바꿨다가 '등급 텍스트는 다시 위로') */}
        <div className="min-w-0">
          <p className="text-[14px] font-extrabold">{tier.label}</p>
          <p className="mt-0.5 text-[26px] font-black leading-[1.25] tracking-[-0.045em]">
            <span className="outcome-mark">{abilityType(v.scores, v.started)}</span>
          </p>
        </div>
      </section>
      {/* 다음 등급까지 경험치 막대(2026-12-03 사용자 '라이트 맹고까지 가는 단계를 프로그레스바로, 경험치 퍼센트처럼') */}
      {next && (
        <div className="mt-4">
          <div className="flex items-center justify-between gap-3 text-[13.5px] font-bold">
            <span className="flex items-center gap-1.5 text-sub">
              <TierBadge tier={next.tier.id} className="size-6" />
              {next.tier.label}까지
            </span>
            <span className="tabular-nums text-ink">{Math.floor(next.progress * 100)}%</span>
          </div>
          <div
            role="progressbar"
            aria-label={`${next.tier.label}까지`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.floor(next.progress * 100)}
            className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-snow"
          >
            <div className="h-full rounded-full bg-mango transition-[width] duration-700" style={{ width: `${Math.max(2, Math.floor(next.progress * 100))}%` }} />
          </div>
          <p className="mt-1.5 text-[12.5px] font-semibold text-sub">{nextTierLine(next)}</p>
        </div>
      )}

      {/* 등급 순서는 접어 두고 궁금한 사람만 펼쳐 본다(능력치 D, 2026-12-05 사용자 '숨겼다가 궁금해할 만한 사람들이 볼 수 있게') */}
      <TierLadder current={tier.id} />

      <section aria-label="능력치 그래프" className="mt-4 flex flex-col items-center">
        <AbilityHexagon scores={v.scores} last={v.last} label={hexLabel} goal={next && !next.days ? next.min : undefined} deltas={v.started ? deltas : undefined} />
        {(v.last || (next && !next.days)) && (
          <div className="mt-1 flex flex-wrap justify-center gap-x-4 gap-y-1 text-[12.5px] font-bold text-sub">
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className="h-2.5 w-3.5 rounded-[3px] border-2 border-mango-dark bg-mango/30" />
              이번 주
            </span>
            {v.last && (
              <span className="flex items-center gap-1.5">
                <span aria-hidden="true" className="w-4 border-t-2 border-dashed border-faint" />
                지난주
              </span>
            )}
            {next && !next.days && (
              <span className="flex items-center gap-1.5">
                <span aria-hidden="true" className="w-4 border-t-2 border-dotted border-mango-deep" />
                다음 등급
              </span>
            )}
          </div>
        )}
      </section>

      {v.started ? (
        <>
          {/* 능력별 점수 표는 육각형과 겹쳐서 뺐다(2026-12-03 사용자 '능력치 테이블은 없어도 돼, 너무 중복'). 이번 주 바뀐 점수는 육각형 이름 옆에.
              능력치 D(2026-12-05): 출퇴근 도장 한 주 줄과, 이번 주 점수가 바뀐 능력만 까닭과 함께 */}
          <WeekStamps week={v.week} today={v.today} />
          <WeekChanges changes={v.changes} />

          <section aria-label="올리는 법" className="mt-6 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[15px] font-bold">{tip.text(v.premium)}</p>
              {low === "analyze" && !v.premium && (
                <p className="mt-0.5 flex items-center gap-1 text-[12.5px] font-semibold text-sub">
                  <Crown className="size-3.5" />
                  Premium은 이슈 분석으로도
                </p>
              )}
            </div>
            {tip.action === "listen" ? (
              <ListenNowButton className={ACTION} />
            ) : (
              <Link href={tip.action.href} className={ACTION}>
                {tip.action.label}
              </Link>
            )}
          </section>
        </>
      ) : (
        <section aria-label="자라는 법" className="mt-6">
          <p className="text-[15px] font-bold">첫 브리핑을 들으면 자라기 시작해요</p>
          <ListenNowButton className="btn mt-3 flex h-[54px] w-full items-center justify-center text-[17px]" />
        </section>
      )}

      {/* 테두리 상자 없이 위 줄로만 나눈다(2026-12-04 사용자 '박스 싫다') */}
      <details className="mt-6 border-t border-line pt-1">
        <summary className="min-h-11 cursor-pointer content-center text-[14.5px] font-extrabold">점수 매기는 법</summary>
        <ul className="list-disc space-y-1 pb-3 pl-5 text-[13.5px] font-medium leading-[1.6] text-ink/85">
          <li>30점에서 시작, 100점 만점. 80점부터는 절반만 올라요</li>
          <li>지구력: 출석 +2, 출석 없는 날 −2(주말도)</li>
          <li>청취력: 소식 5개마다 +1</li>
          <li>독해력: 연 소식 +1</li>
          <li>분석력: 맹고 AI 질문 +2{v.premium ? ", 이슈 분석·딥리서치 +3" : ""}</li>
          <li>통찰력: 한 주에 주제 3가지면 +2, 5가지면 +6</li>
          <li>예지력: 맞히면 +6, 틀리면 −6</li>
          <li>한 주 동안 아예 하지 않은 능력은 월요일에 깎여요</li>
          <li>점수가 높을수록 월요일마다 조금씩 줄어요(90점이면 −5). 꾸준히 하면 지켜요</li>
          <li>등급: 라이트(3일 듣기) · 리치(세 능력 50) · 프라임(다섯 능력 65) · 골드(모두 75, 예지력 80)</li>
          <li>골드는 한 번 오르면 모두 70, 예지력 75 밑으로 내려갈 때까지 지켜요</li>
        </ul>
      </details>
    </div>
  );
}

/** 등급 조건 한 줄(core TIERS의 need로): 라이트 3일 듣기 · 리치 세 능력 50점 · 프라임 다섯 능력 65점 · 골드 모두 75점(예지력 80점) */
const COUNT_WORD: Record<number, string> = { 1: "한", 2: "두", 3: "세", 4: "네", 5: "다섯", 6: "모두" };
function needLine(t: Tier): string {
  const need: { count: number; min: number; foresee?: number; days?: number } = t.need;
  if (!need.count) return "";
  const short = t.label.replace(" 맹고", "");
  if (need.days) return `${short} ${need.days}일 듣기`;
  const who = need.count >= 6 ? "모두" : `${COUNT_WORD[need.count] ?? need.count} 능력`;
  return `${short} ${who} ${need.min}점${need.foresee ? `(예지력 ${need.foresee}점)` : ""}`;
}

/**
 * 맹고 등급 순서(그린 → 라이트 → 리치 → 프라임 → 골드). 평소엔 '맹고 등급 순서 보기' 한 줄만, 누르면 다섯 등급 아이콘과 조건이 펼쳐진다.
 * 지난 등급은 남색 선으로 이어지고 지금 등급은 망고 테두리, 아직인 등급은 흐리게. 자바스크립트 없이 details로 접고 편다
 */
function TierLadder({ current }: { current: TierId }) {
  const at = TIERS.findIndex((t) => t.id === current);
  return (
    <details className="group mt-1">
      <summary className="inline-flex min-h-10 cursor-pointer list-none items-center gap-1 text-[13.5px] font-bold text-sub [&::-webkit-details-marker]:hidden">
        <span className="group-open:hidden">맹고 등급 순서 보기</span>
        <span className="hidden group-open:inline">등급 순서 접기</span>
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </summary>
      <div className="pb-1.5 pt-1">
        <ol aria-label="맹고 등급 순서" className="relative grid grid-cols-5">
          <span aria-hidden="true" className="absolute inset-x-[10%] top-[19px] h-0.5 bg-line" />
          <span aria-hidden="true" className="absolute left-[10%] top-[19px] h-0.5 bg-ink" style={{ width: `${at * 20}%` }} />
          {TIERS.map((t, k) => (
            <li
              key={t.id}
              aria-current={k === at ? "step" : undefined}
              className={`relative z-[1] flex flex-col items-center gap-1.5 text-[12px] ${k === at ? "font-extrabold text-ink" : "font-bold text-sub"} ${k > at ? "opacity-40" : ""}`}
            >
              <span className={`grid size-10 place-items-center rounded-[10px] bg-[#1B1F3B] ${k === at ? "shadow-[0_0_0_3px_#FFC23D]" : ""}`}>
                <TierBadge tier={t.id} className="size-[86%]" />
              </span>
              {t.label.replace(" 맹고", "")}
              {k < at && <span className="sr-only">(지남)</span>}
            </li>
          ))}
        </ol>
        <p className="mt-3 break-keep text-[12.5px] font-semibold leading-[1.55] text-sub">
          {TIERS.map(needLine).filter(Boolean).join(" · ")}
        </p>
      </div>
    </details>
  );
}

const DAY_NAME = ["월", "화", "수", "목", "금", "토", "일"];

/** 출석체크 한 주(월~일, 2026-12-06 '출퇴근 도장'에서 이름만 바꿈): 찍은 날 망고 동그라미 + 남색 체크, 빠진 날 점선 −(주말도, 2026-12-05 사용자 '출퇴근은 토일 포함해 매일'), 오늘·앞날은 빈 동그라미 */
function WeekStamps({ week, today }: { week: { date: string; stamped: boolean }[]; today: string }) {
  if (week.length !== 7) return null;
  const days = week.filter((d) => d.stamped).length;
  return (
    <section aria-labelledby="stamp-title" data-tour="stamps" className="mt-6">
      <h2 id="stamp-title" className="flex items-baseline justify-between text-[17px] font-extrabold tracking-[-0.035em]">
        출석체크
        <span className="text-[13px] font-bold text-sub tabular-nums">
          이번 주 <b className="text-ink">{days}</b>일
        </span>
      </h2>
      <ol className="mt-3 grid grid-cols-7">
        {week.map((d, k) => {
          const isToday = d.date === today;
          const missed = !d.stamped && d.date < today;
          return (
            <li key={d.date} className={`flex flex-col items-center gap-1 text-[12px] ${isToday ? "font-extrabold text-mango-deep" : "font-bold text-sub"}`}>
              {d.stamped ? (
                <span className="grid size-9 place-items-center rounded-full bg-[#FFC23D] text-[#1F2340]">
                  <IconCheck className="size-[18px] [stroke-width:3]" />
                </span>
              ) : missed ? (
                <span aria-hidden="true" className="grid size-9 place-items-center rounded-full border-[1.5px] border-dashed border-line-dark text-[15px] font-extrabold text-faint">
                  −
                </span>
              ) : (
                <span aria-hidden="true" className="size-9 rounded-full border-[1.5px] border-line" />
              )}
              {isToday ? "오늘" : DAY_NAME[k]}
              <span className="sr-only">{d.stamped ? "출석" : missed ? "빠짐" : "아직"}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** 이번 주 바뀐 것: 점수가 바뀐 능력만, 많이 바뀐 차례로 까닭 한 줄과 함께(오르면 빨강, 내리면 파랑) */
function WeekChanges({ changes }: { changes: Record<AbilityId, { delta: number; why: string }> }) {
  const list = (Object.keys(changes) as AbilityId[])
    .map((id) => ({ id, delta: shownDelta(changes[id].delta), why: changes[id].why }))
    .filter((x) => x.delta !== 0)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  if (!list.length) return null;
  return (
    <section aria-labelledby="change-title" className="mt-6">
      <h2 id="change-title" className="text-[17px] font-extrabold tracking-[-0.035em]">
        이번 주 바뀐 것
      </h2>
      <ul className="mt-1.5 border-t border-line">
        {list.map((x) => (
          <li key={x.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 border-b border-line py-3">
            <span className="min-w-0">
              <b className="block text-[15px] font-extrabold">{ABILITY[x.id].label}</b>
              {x.why && <span className="mt-0.5 block break-keep text-[13.5px] font-medium leading-[1.5] text-ink/72 tabular-nums">{x.why}</span>}
            </span>
            <b className={`text-[20px] font-extrabold tabular-nums ${x.delta > 0 ? "text-rise" : "text-fall"}`}>
              {x.delta > 0 ? `+${x.delta}` : `−${-x.delta}`}
            </b>
          </li>
        ))}
      </ul>
    </section>
  );
}

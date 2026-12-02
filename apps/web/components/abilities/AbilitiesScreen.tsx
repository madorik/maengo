import Link from "next/link";
import { ABILITY, abilityType, abilityTypeLine, lowest, nextTier, nextTierLine, ranked, shownDelta, shownScore, TIERS, tierOf, type AbilityId } from "@maengo/core/abilities";
import { Crown } from "@/components/icons";
import type { AbilitiesView } from "@/lib/server/abilities";
import { AbilityHexagon } from "./AbilityHexagon";
import { TierBadge } from "./TierBadge";

/** 가장 낮은 능력을 올리는 법(시안 '올리는 법') */
const TIP: Record<AbilityId, { text: (premium: boolean) => string; href: string; cta: string }> = {
  listen: { text: () => "청취력이 가장 낮아요. 브리핑을 들으면 소식 5개마다 1점씩 올라요.", href: "/today", cta: "브리핑 듣기" },
  read: { text: () => "독해력이 가장 낮아요. 소식을 열어 읽으면 하나에 1점씩 올라요.", href: "/today", cta: "오늘 소식 보기" },
  analyze: {
    text: (premium) =>
      premium ? "분석력이 가장 낮아요. 이슈 분석·딥리서치를 자세히 보거나 맹고 AI에게 물어보면 올라요." : "분석력이 가장 낮아요. 소식을 보다가 맹고 AI에게 물어보면 한 번에 2점씩 올라요.",
    href: "/today",
    cta: "오늘 소식 보기",
  },
  insight: { text: () => "통찰력이 가장 낮아요. 한 주에 다섯 가지 넘는 주제를 보면 월요일에 5점 올라요.", href: "/today", cta: "오늘 소식 보기" },
  foresee: { text: () => "예지력이 가장 낮아요. 이번 주 리포트에서 결과를 맞히면 6점씩 올라요.", href: "/report", cta: "이번 주 리포트 보기" },
  endure: { text: () => "지구력이 가장 낮아요. 출퇴근길에 브리핑을 들으면 도장과 함께 2점씩 올라요.", href: "/today", cta: "브리핑 듣기" },
};

/**
 * 내 경제 능력치 화면 몸통(2026-12-02 사용자, 시안 캔버스 '맹고 성취·보상 시안'). 데이터는 app/(app)/(main)/abilities/page.tsx가 읽어 준다.
 * 등급(능력치에 따라, 다음 등급 조건) → 유형 이름과 풀이 → 육각형(이번 주·지난주·다음 등급 선) → 능력별 점수와 이번 주 바뀐 점수 → 가장 낮은 능력 올리는 법 → 점수 매기는 법.
 * 아무것도 안 한 사람은 '자라나는 새싹'(모두 30, 깎이지 않음)
 */
export function AbilitiesScreen({ v }: { v: AbilitiesView }) {
  const tier = tierOf(v.scores, v.stampDays);
  const next = nextTier(v.scores, v.stampDays);
  const type = abilityType(v.scores, v.started);
  const low = lowest(v.scores);
  const tip = TIP[low];
  const hexLabel = `능력치: ${ranked(v.scores)
    .map((id) => `${ABILITY[id].label} ${shownScore(v.scores[id])}`)
    .join(", ")}`;

  return (
    <div className="mx-auto max-w-[640px] px-5 py-8 lg:py-12">
      <h1 className="text-[28px] font-black tracking-[-0.03em]">내 경제 능력치</h1>
      {/* 시즌: 분기마다 새로(2026-12-02 사용자 '시즌제로 운영하자') */}
      <p className="mt-1 text-[14px] font-bold text-sub">
        {v.season.label}, {v.season.endLabel}까지 {v.season.daysLeft}일 남았어요
      </p>
      {v.lastSeason && (
        <p className="mt-1.5 flex items-center gap-1.5 text-[13.5px] font-semibold text-sub">
          <TierBadge tier={v.lastSeason.tier} className="size-5" />
          {v.lastSeason.label} 기록: {TIERS.find((t) => t.id === v.lastSeason!.tier)!.label}
        </p>
      )}

      <section aria-label="지금 단계와 유형" className="mt-5">
        <div className="flex items-center gap-3">
          <TierBadge tier={tier.id} className="size-12" />
          <div className="min-w-0">
            <p className="text-[14px] font-extrabold text-sub">
              <span className="text-ink">{tier.label}</span> 등급, {tier.line}
            </p>
            <p className="mt-0.5 text-[28px] font-black leading-[1.25] tracking-[-0.045em]">
              <span className="outcome-mark">{type}</span>
            </p>
          </div>
        </div>
        <p className="mt-3 text-[15px] font-medium leading-[1.6] text-ink/80">{abilityTypeLine(v.scores, v.started)}</p>
        {next && (
          <p className="mt-1 text-[14px] font-bold text-sub">
            다음 등급 {next.tier.label}: {nextTierLine(next)}
          </p>
        )}
      </section>

      <section aria-label="능력치 그래프" className="mt-5 flex flex-col items-center">
        <AbilityHexagon scores={v.scores} last={v.last} label={hexLabel} goal={next && !next.days ? next.min : undefined} />
        {(v.last || next) && (
          <div className="mt-1 flex flex-wrap justify-center gap-x-[18px] gap-y-1 text-[13px] font-bold text-sub">
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className="h-2.5 w-3.5 rounded-[3px] border-2 border-mango-dark bg-mango/40" />
              이번 주
            </span>
            {v.last && (
              <span className="flex items-center gap-1.5">
                <span aria-hidden="true" className="w-4 border-t-2 border-dashed border-ink/55" />
                지난주
              </span>
            )}
            {next && !next.days && (
              <span className="flex items-center gap-1.5">
                <span aria-hidden="true" className="w-4 border-t-2 border-dotted border-mango-deep" />
                {next.tier.label} 선({next.min}점)
              </span>
            )}
          </div>
        )}
      </section>

      {v.started ? (
        <>
          <section aria-label="능력별 점수" className="mt-6">
            <p className="mb-1.5 text-[13px] font-bold text-sub">100점 만점, 오른쪽은 이번 주에 바뀐 점수</p>
            <ul className="border-t border-line">
              {ranked(v.scores).map((id) => {
                const d = shownDelta(v.changes[id].delta);
                return (
                  <li key={id} className="flex items-center gap-3 border-b border-line py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-[16px] font-extrabold">{ABILITY[id].label}</p>
                      <p className="mt-0.5 text-[13px] font-semibold text-sub">{v.changes[id].why}</p>
                    </div>
                    <p className="text-[18px] font-black tabular-nums">{shownScore(v.scores[id])}</p>
                    <p className={`w-11 text-right text-[13.5px] font-extrabold tabular-nums ${d > 0 ? "text-mango-deep" : d < 0 ? "text-ink" : "text-sub"}`}>
                      {d > 0 ? `+${d}` : d < 0 ? `−${-d}` : "0"}
                    </p>
                  </li>
                );
              })}
            </ul>
          </section>

          <section aria-label="올리는 법" className="mt-5">
            <p className="text-[15px] font-bold leading-[1.6]">{tip.text(v.premium)}</p>
            {low === "analyze" && !v.premium && (
              <p className="mt-1.5 flex items-start gap-1.5 text-[13.5px] font-semibold leading-[1.55] text-sub">
                <Crown className="mt-0.5 size-4" />
                Premium은 이슈 분석·딥리서치·이번 주 일정을 자세히 봐도 올라요
              </p>
            )}
            <Link href={tip.href} className="mt-1 inline-flex min-h-11 items-center text-[15px] font-extrabold text-mango-deep no-underline">
              {tip.cta}
            </Link>
          </section>
        </>
      ) : (
        <section aria-label="자라는 법" className="mt-6 border-t border-line pt-5">
          <p className="text-[17px] font-extrabold tracking-[-0.03em]">첫 브리핑부터 자라요</p>
          <p className="mt-1.5 text-[15px] font-medium leading-[1.65] text-ink/80">브리핑을 틀면 첫 도장이 찍히고 지구력이 2점 올라요. 그때부터 나만의 유형이 붙어요.</p>
          <Link href="/today" className="btn mt-5 flex h-[54px] w-full items-center justify-center text-[17px]">
            브리핑 듣기
          </Link>
        </section>
      )}

      <details className="mt-6 rounded-2xl border border-line px-4 py-3">
        <summary className="min-h-11 cursor-pointer content-center text-[15px] font-extrabold">점수는 이렇게 매겨요</summary>
        <ul className="mt-2 list-disc space-y-1.5 pb-2 pl-5 text-[14px] font-medium leading-[1.6] text-ink/85">
          <li>100점 만점이고 30점에서 시작해요. 10점 밑으로는 내려가지 않아요.</li>
          <li>시즌 1은 2027년 3월 31일까지예요. 그 뒤로는 분기마다(4·7·10·1월 1일) 새 시즌이 시작돼 모두 30점, 그린 맹고로 돌아가고, 지난 시즌 등급은 기록으로 남아요.</li>
          <li>70점을 넘으면 오르는 점수가 절반이 돼요. 한 능력이 한 주에 오를 수 있는 건 10점까지예요(예지력 빼고).</li>
          <li>지구력: 출근·퇴근 도장 하나에 2점. 도장 없는 평일은 다음 날 3점 깎여요.</li>
          <li>청취력: 들은 소식 5개마다 1점. 한 주에 15개보다 적으면 월요일에 깎여요.</li>
          <li>독해력: 연 소식 하나에 1점. 한 주에 3개보다 적으면 월요일에 깎여요.</li>
          <li>
            분석력: 맹고 AI 질문 하나에 2점(하루 2개까지).
            {v.premium ? " 이슈 분석·딥리서치를 자세히 보면 하루 한 번씩 3점." : " Premium은 이슈 분석·딥리서치로도 올라요."} 한 주에 한 번도 안 하면 월요일에 깎여요.
          </li>
          <li>통찰력: 월요일에 지난주 본 주제가 5가지 넘으면 5점 오르고, 2가지 이하면 깎여요.</li>
          <li>예지력: 이번 주 일정 결과를 맞히면 6점, 틀리면 6점 깎여요.</li>
          <li>등급은 몇 가지 능력이 몇 점을 넘었는지로 정해져요. 라이트 맹고는 이틀 들으면 되고(또는 한 가지가 40점), 리치 맹고는 세 가지가 50점, 프라임 맹고는 다섯 가지가 60점, 골드 맹고는 여섯 가지 모두 75점에 예지력 80점을 넘으면 돼요. 점수가 내려가면 등급도 내려가요.</li>
        </ul>
      </details>
    </div>
  );
}

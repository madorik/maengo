import Link from "next/link";
import { ABILITY, abilityType, lowest, nextTier, nextTierLine, ranked, shownDelta, shownScore, TIERS, tierOf, type AbilityId } from "@maengo/core/abilities";
import { Crown } from "@/components/icons";
import type { AbilitiesView } from "@/lib/server/abilities";
import { AbilityHexagon } from "./AbilityHexagon";
import { ListenNowButton } from "./ListenNowButton";
import { TierBadge } from "./TierBadge";
import { TierTile } from "./TierTile";

/** 가장 낮은 능력을 올리는 법: 한 줄과 버튼 하나. 듣기는 그 자리에서 바로 튼다 */
const TIP: Record<AbilityId, { text: (premium: boolean) => string; action: "listen" | { href: string; label: string } }> = {
  listen: { text: () => "브리핑을 들으면 청취력이 올라요", action: "listen" },
  endure: { text: () => "출퇴근길에 들으면 지구력이 올라요", action: "listen" },
  read: { text: () => "소식을 열어 보면 독해력이 올라요", action: { href: "/today", label: "소식 보기" } },
  analyze: { text: (premium) => (premium ? "이슈 분석을 보면 분석력이 올라요" : "맹고 AI에게 물으면 분석력이 올라요"), action: { href: "/today", label: "소식 보기" } },
  insight: { text: () => "여러 주제를 보면 통찰력이 올라요", action: { href: "/today", label: "소식 보기" } },
  foresee: { text: () => "결과를 맞히면 예지력이 올라요", action: { href: "/report", label: "맞히러 가기" } },
};

const ACTION = "btn inline-flex h-11 shrink-0 items-center justify-center px-4 text-[15px] no-underline";

/**
 * 내 경제 능력치 화면 몸통(2026-12-02 사용자, 같은 날 '설명이 너무 많아'로 글을 줄였다). 데이터는 app/(app)/(main)/abilities/page.tsx가 읽어 준다.
 * 시즌 → 등급과 유형 → 다음 등급까지 → 육각형 → 능력별 점수(깎였을 때만 까닭 한 줄) → 올리는 법 한 줄과 버튼 → 접어 둔 점수 매기는 법.
 * 아무것도 안 한 사람은 '자라나는 새싹'
 */
export function AbilitiesScreen({ v }: { v: AbilitiesView }) {
  const tier = tierOf(v.scores, v.stampDays);
  const next = nextTier(v.scores, v.stampDays);
  const low = lowest(v.scores);
  const tip = TIP[low];
  const deltas = Object.fromEntries(ranked(v.scores).map((id) => [id, shownDelta(v.changes[id].delta)])) as Record<AbilityId, number>;
  const hexLabel = `능력치: ${ranked(v.scores)
    .map((id) => `${ABILITY[id].label} ${shownScore(v.scores[id])}${deltas[id] > 0 ? `(이번 주 +${deltas[id]})` : deltas[id] < 0 ? `(이번 주 −${-deltas[id]})` : ""}`)
    .join(", ")}`;

  return (
    <div className="mx-auto max-w-[640px] px-5 py-8 lg:py-12">
      <div className="flex items-baseline justify-between gap-3">
        <h1 className="text-[28px] font-black tracking-[-0.03em]">내 경제 능력치</h1>
        <p className="shrink-0 text-[13.5px] font-bold text-sub">
          {/* 2026-12-03 사용자 '시즌 며칠 남았는지는 제거해' */}
          {v.season.label}
        </p>
      </div>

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
      {v.lastSeason && (
        <p className="mt-1 flex items-center gap-1.5 text-[13px] font-semibold text-sub">
          <TierBadge tier={v.lastSeason.tier} className="size-5" />
          {v.lastSeason.label} {TIERS.find((t) => t.id === v.lastSeason!.tier)!.label}
        </p>
      )}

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
          {/* 능력별 점수 표는 육각형과 겹쳐서 뺐다(2026-12-03 사용자 '능력치 테이블은 없어도 돼, 너무 중복'). 이번 주 바뀐 점수는 육각형 이름 옆에 */}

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

      <details className="mt-6 rounded-2xl border border-line px-4 py-2">
        <summary className="min-h-11 cursor-pointer content-center text-[14.5px] font-extrabold">점수 매기는 법</summary>
        <ul className="list-disc space-y-1 pb-3 pl-5 text-[13.5px] font-medium leading-[1.6] text-ink/85">
          <li>30점에서 시작, 100점 만점. 70점부터는 절반만 올라요</li>
          <li>지구력: 도장 +2, 도장 없는 평일 −3</li>
          <li>청취력: 소식 5개마다 +1</li>
          <li>독해력: 연 소식 +1</li>
          <li>분석력: 맹고 AI 질문 +2{v.premium ? ", 이슈 분석·딥리서치 +3" : ""}</li>
          <li>통찰력: 한 주에 주제 5가지면 +5</li>
          <li>예지력: 맞히면 +6, 틀리면 −6</li>
          <li>한 주 동안 하지 않은 능력은 월요일에 깎여요</li>
          <li>등급: 라이트(이틀 듣기) · 리치(세 능력 50) · 프라임(다섯 능력 60) · 골드(모두 75, 예지력 80)</li>
          <li>{v.season.label}은 {v.season.endLabel}까지, 시즌마다 30점에서 새로 시작해요</li>
        </ul>
      </details>
    </div>
  );
}

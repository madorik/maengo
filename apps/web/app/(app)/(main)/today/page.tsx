import type { Metadata } from "next";
import { after } from "next/server";
import { Suspense, cache } from "react";
import { BillingBanner } from "@/components/premium/BillingBanner";
import { ReportBanner } from "@/components/report/ReportBanner";
import { InsightFallback, InsightFlows, InsightHead } from "@/components/today/BriefingInsight";
import { EmptyToday } from "@/components/today/EmptyToday";
import { FollowResultSheet } from "@/components/today/FollowResultSheet";
import { TodayList } from "@/components/today/TodayList";
import { AnchorListen, AnchorListenLocked } from "@/components/today/AnchorListen";
import { BreakingOffer } from "@/components/today/BreakingOffer";
import { breakingPushOf } from "@/lib/server/profile";
import { anchorScript, storedAnchorLead } from "@/lib/server/anchor";
import { briefingInsight, insightForScreen } from "@/lib/server/briefing-insight";
import { weekRailEvents } from "@/lib/server/report";
import { getTodayData } from "@/lib/server/feed";
import { pickHead } from "@/lib/head-match";
import { todayEmptyData } from "@/lib/server/today-empty";
import { getUserContext } from "@/lib/server/user-context";
import { personalOn } from "@/lib/context";
import { billingNoticeOf } from "@/lib/billing/notice";
import { subscriptionView } from "@/lib/server/billing";
import { requireProfile } from "@/lib/server/session";

export const metadata: Metadata = { title: "오늘 소식" };

// 오늘 목록은 (app) 레이아웃이 읽은 오늘 피드(TodayProvider)로 그린다. 결제 안내 띠와 리포트 알림(Premium, 2026-11-10. 11-11부터 아래쪽 알림이라 자리를 먹지 않는다),
// 오늘의 인사이트(2026-11-11, 처음 열 때 만드는 데 몇 초)는 따로 읽어 기다리지 않고(Suspense) 끼워 넣는다.
// 인사이트는 머리 제목(head: 제목 + 근거 사실)과 오늘의 흐름(flows: 사진·핵심 요약·영향 카드) 두 자리에 나뉘어 들어가서
// 자리마다 Suspense를 두고, 한 번만 만들도록 loadInsight를 같이 쓴다.
// 오늘 소식이 아직 없으면 empty 자리(남색 카드와 어제 못 본 소식·다시 듣기·이번 주 일정)가 대신 그려진다
export default function TodayPage() {
  return (
    <TodayList
      notice={
        <>
          <Suspense fallback={null}>
            <TodayBillingBanner />
          </Suspense>
          <Suspense fallback={null}>
            <ReportBanner />
          </Suspense>
          {/* 확인거리 결과 알림을 눌러 왔으면(?follow=) 그 결과 시트(2026-12-01) */}
          <FollowResultSheet />
        </>
      }
      head={
        <Suspense fallback={<InsightHead headline={null} />}>
          <TodayHead />
        </Suspense>
      }
      flows={
        <Suspense fallback={<InsightFallback />}>
          <TodayFlows />
        </Suspense>
      }
      empty={
        <Suspense fallback={<EmptyToday data={null} />}>
          <TodayEmpty />
        </Suspense>
      }
    />
  );
}

/** 오늘의 인사이트(받은 소식을 엮은 한 장, Free·Premium). 같은 요청 안에서 머리와 흐름이 같이 쓰니 한 번만 만든다(react cache) */
const loadInsight = cache(async () => {
  const profile = await requireProfile();
  // 로컬 확인용: 개발 서버에서만 DEV_INSIGHT_DELAY_MS만큼 늦춰 'OO님의 맞춤 인사이트를 위해 오늘 소식을 분석하고 있어요'를 본다(2026-11-12)
  const wait = process.env.NODE_ENV !== "production" ? Number(process.env.DEV_INSIGHT_DELAY_MS ?? 0) : 0;
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  const [data, ctx] = await Promise.all([getTodayData(profile), getUserContext(profile.id).catch(() => ({}))]);
  const insight = await briefingInsight(profile, data, ctx).catch((e: unknown) => {
    console.error("[today] 오늘의 흐름 실패", String((e as Error)?.message ?? e).slice(0, 200));
    return null;
  });
  // 소식이 둘 이상인데 못 만들었으면 '만들지 못했어요'를 보인다(2026-11-13 사용자: 분석 중이 뜨다 말없이 사라지면 왜인지 알려 줘야 한다)
  return { insight, items: data.items, failed: !insight && data.items.length >= 2, personalOff: !personalOn(ctx), date: data.date, slot: data.slot ?? ("am" as const) };
});

/**
 * 오늘 화면 머리(머리 B, 2026-12-04): 인사이트 한 줄이 제목, 그 아래 제목이 짚은 이슈의 근거 그래프(없으면 사진)와 근거 사실 한 줄.
 * 제목이 짚은 흐름과 머리 사진은 제목 글에 맞춰 다시 고른다(lib/head-match.ts, 2026-12-04 사용자 '타이틀에 안 맞는 이미지가 나온다'):
 * 저장된 흐름 번호가 첫 흐름으로 남아 다른 사건의 그래프·사진이 깔리던 것을 이미 만든 인사이트까지 바로잡는다. 흐름을 바꾸면 근거 줄도 그 흐름의 핵심 사실로.
 * 못 만들면(키 없음·실패·소식이 하나뿐) '출근길 브리핑' 제목만
 */
async function TodayHead() {
  const { insight, items, failed } = await loadInsight();
  if (!insight) return <InsightHead headline={null} failed={failed} />;
  const pick = pickHead(insight.headline, insight.lead, insight.flows, items, (i) => !!(i.photo?.url ?? i.thumbnail));
  const flow = insight.flows[pick.flow] ?? insight.flows[0] ?? null;
  const was = insight.lead?.flow ?? 0;
  // 근거 줄이 원래 흐름의 핵심 사실(제목 근거를 못 받아 채운 것)이었으면 바꾼 흐름의 핵심 사실로
  const fact = insight.lead && pick.flow !== was && insight.lead.fact === insight.flows[was]?.fact ? (flow?.fact ?? insight.lead.fact) : insight.lead?.fact;
  const lead = insight.lead ? { ...insight.lead, flow: pick.flow, fact: fact ?? "" } : null;
  return <InsightHead headline={insight.headline} lead={lead} flow={flow} photoId={pick.photoId} failed={failed} />;
}

/**
 * 오늘의 이슈 분석 숫자판(칸 2×2·전세·미국 주식으로 보면·이번 주 일정). 인사이트가 없으면 이 자리는 비운다.
 * 이번 주 일정은 이번 주 리포트 일정(모두에게 같다)을 같이 읽는다(못 읽으면 이슈 확인거리만). 내 맞춤 정보 질문은 여기서 대놓고 묻지 않는다(2026-11-11 사용자)
 */
async function TodayFlows() {
  const profile = await requireProfile();
  // 장중 급변 알림 권하기(Premium·알림 켬·아직 안 켬, components/today/BreakingOffer.tsx)
  const offerBreaking = profile.limits.audio && profile.pushEnabled ? breakingPushOf(profile.id).then((on) => on === false) : Promise.resolve(false);
  const loaded = loadInsight();
  // 앵커 브리핑 칸의 첫 문장(시안 B): 저장된 원고에서만(없으면 이슈 이름 한 줄)
  const lead = loaded.then(({ date, slot }) => storedAnchorLead(profile.id, date, slot)).catch(() => null);
  const [{ insight, personalOff, date, slot }, week, showBreaking, anchorLead] = await Promise.all([
    loaded,
    weekRailEvents(profile).catch((e: unknown) => {
      console.error("[today] 이번 주 일정 읽기 실패", String((e as Error)?.message ?? e).slice(0, 200));
      return [];
    }),
    offerBreaking.catch(() => false),
    lead,
  ]);
  // 앵커 브리핑(2026-12-05): 이슈 분석 위에. Premium은 끝까지, Free는 앞부분 미리 듣기 뒤 Premium 안내(components/today/AnchorListen.tsx)
  if (!insight) return null;
  const topics = insight.flows.map((f) => f.title).filter(Boolean).slice(0, 2);
  // 원고가 아직 없으면 화면을 보낸 뒤 만들어 둔다(다음에 열면 첫 문장이 보이고, 누르면 바로 시작. 루나 두 번 약 $0.002)
  if (!anchorLead) after(() => anchorScript(profile, date, slot).then(() => undefined).catch(() => undefined));
  return (
    <>
      {profile.limits.audio ? (
        <AnchorListen date={date} slot={slot} lead={anchorLead} topics={topics} />
      ) : (
        <AnchorListenLocked date={date} slot={slot} lead={anchorLead} topics={topics} />
      )}
      {showBreaking && <BreakingOffer />}
      <InsightFlows insight={insightForScreen(insight)} week={week} personalOff={personalOff} />
    </>
  );
}

/**
 * 오늘 소식이 아직 없을 때 남색 카드와 '기다리는 동안' 칸들(2026-11-26 시안). 보여 줄 소식이 있으면 아무것도 읽지 않는다(todayEmptyData가 null).
 * 알림 시각·관심사·못 본 소식·직전 브리핑·주간 리포트 일정은 이미 있는 조회로 읽고, 읽는 동안은 카드만 먼저 그린다(Suspense 대체)
 */
async function TodayEmpty() {
  const profile = await requireProfile();
  const data = await todayEmptyData(profile);
  return <EmptyToday data={data} />;
}

/** 무료 체험이 이틀 안에 끝나거나 갱신 결제가 실패했으면 맨 위에 결제 안내 띠. 구독을 못 읽으면 띠 없이(오늘 목록은 그대로) */
async function TodayBillingBanner() {
  const profile = await requireProfile();
  const sub = await subscriptionView(profile.id).catch((e: unknown) => {
    console.error("[today] 구독 읽기 실패", String((e as Error)?.message ?? e).slice(0, 200));
    return null;
  });
  const notice = billingNoticeOf(sub);
  return notice && <BillingBanner notice={notice} uid={profile.id} className="mb-4" />;
}

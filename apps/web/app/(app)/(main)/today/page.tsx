import type { Metadata } from "next";
import { after } from "next/server";
import { Suspense, cache } from "react";
import { BillingBanner } from "@/components/premium/BillingBanner";
import { ReportBanner } from "@/components/report/ReportBanner";
import { InsightFallback, InsightFlows, InsightHead } from "@/components/today/BriefingInsight";
import { EmptyToday } from "@/components/today/EmptyToday";
import { FollowResultSheet } from "@/components/today/FollowResultSheet";
import { MarketClose } from "@/components/today/MarketClose";
import { SameDay } from "@/components/today/SameDay";
import { JustOutRow } from "@/components/today/JustOutRow";
import { MarketOvernight, MarketPoints, MarketToday } from "@/components/today/MarketPreview";
import { TodayAgenda } from "@/components/today/TodayAgenda";
import { TodayList } from "@/components/today/TodayList";
import { anchorAudioObject, anchorScript } from "@/lib/server/anchor";
import { anchorFull, firstDayOf, previewSpeech } from "@maengo/core/briefing-script";
import { PREVIEW_PUBLIC, isOdds, shownCheck } from "@maengo/core/market-call";
import { briefingInsight, insightForScreen } from "@/lib/server/briefing-insight";
import { justOutResult, prebuildFirstReport, weekRailEvents } from "@/lib/server/report";
import { getTodayData } from "@/lib/server/feed";
import { pickHead } from "@/lib/head-match";
import { showJustOut, todayAgenda } from "@/lib/today-event";
import { todayEmptyData } from "@/lib/server/today-empty";
import { getUserContext } from "@/lib/server/user-context";
import { personalOn } from "@/lib/context";
import { billingNoticeOf } from "@/lib/billing/notice";
import { premiumUsage } from "@/lib/server/premium-usage";
import { TRIAL_DAYS } from "@/lib/site";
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
        </>
      }
      // 확인거리 결과 알림을 눌러 왔으면(?follow=) 그 결과 시트(2026-12-01). 머리 뒤에 둔다(닫혀 있어도 <dialog>가 있어 머리 사진이 머리말에 붙지 않았다, 2026-12-06)
      overlays={<FollowResultSheet />}
      head={
        <>
          <Suspense fallback={<InsightHead headline={null} />}>
            <TodayHead />
          </Suspense>
          {/* 머리 바로 아래 '오늘 일정'(2026-12-19 사용자 시안 C1, 2026-12-29 날짜 달력과 시장 운영 소식까지). 인사이트를 기다리지 않고 따로 읽는다. 보일 것이 없으면 그리지 않는다 */}
          <Suspense fallback={null}>
            <TodayEvent />
          </Suspense>
        </>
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
  return { insight, items: data.items, failed: !insight && data.items.length >= 2, personalOff: !personalOn(ctx), date: data.date, slot: data.slot ?? ("am" as const), carried: !!data.carried };
});

/**
 * 이번 주 리포트 일정(모두에게 같은 report_outlooks + 내 결과 알림 상태). 오늘 일정 줄과 이슈 분석의 '이번 주 일정'이 같이 쓰니 한 번만 읽는다(react cache, 2026-12-19).
 * 읽지 못하면 빈 배열(오늘 화면은 그대로)
 */
const loadWeek = cache(async () => {
  const profile = await requireProfile();
  return weekRailEvents(profile).catch((e: unknown) => {
    console.error("[today] 이번 주 일정 읽기 실패", String((e as Error)?.message ?? e).slice(0, 200));
    return [];
  });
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
  // 퇴근길 머리 안 기사 줄 후보(9안): 제목이 짚은 이야기의 소식 먼저, 모자라면 다른 이야기 차례로
  const readIds = [...new Set([...(flow?.ids ?? []), ...insight.flows.flatMap((f) => f.ids)])];
  return <InsightHead headline={insight.headline} lead={lead} flow={flow} photoId={pick.photoId} readIds={readIds} failed={failed} />;
}

/**
 * 머리 아래 '오늘 일정'(2026-12-19 사용자 시안 C1 → 2026-12-29 사용자 '오늘 있는 일정은 위에 표시해줘'): 시장 운영 소식(배당락·휴장)과 이번 주 리포트 일정 가운데 오늘(KST) 결과가 아직 안 나온 것.
 * 발표·회의 줄을 누르면 리포트의 그 일정으로(/report?d=&e=). 보일 것이 없으면 아무것도 그리지 않는다. 일정은 loadWeek를 이슈 분석과 같이 써서 더 읽지 않는다
 */
async function TodayEvent() {
  const [profile, week] = await Promise.all([requireProfile(), loadWeek()]);
  // 가입 첫날이면 이번 주 리포트를 미리 만들어 둔다(기능 안내 마지막 카드가 빈 '만들기' 칸 대신 실제 일정을 짚게, lib/server/report.ts prebuildFirstReport)
  if (firstDayOf(profile.createdAt)) {
    after(() =>
      prebuildFirstReport(profile).catch((e) => console.warn("[today] 첫 리포트 미리 만들기 실패", String((e as Error)?.message ?? e).slice(0, 160))),
    );
  }
  // 오늘 발표가 없거나 모두 나왔으면 막 나온 결과 한 줄, 그것도 없으면 사흘 안 다음 일정(2026-12-26 점검: 앱에 온 회원도 절반 넘게 리포트를 보지 않았다).
  // 오늘 발표가 남았어도 밤사이 나온 결과는 같이 보인다(2027-01-02, 아침 알림 제목이 그 결과일 수 있다)
  const now = new Date();
  const last = await justOutResult(now).catch(() => null);
  const out = showJustOut(week, last, now) ? last : null;
  const agenda = todayAgenda(week, now, !!out);
  return (
    <>
      {agenda && (
        <SameDay>
          <TodayAgenda agenda={agenda} premium={profile.plan === "plus"} />
        </SameDay>
      )}
      {out && <JustOutRow out={out} />}
    </>
  );
}

/**
 * 오늘의 이슈 분석 숫자판(칸 2×2·전세·미국 주식으로 보면·이번 주 일정). 인사이트가 없으면 이 자리는 비운다.
 * 이번 주 일정은 이번 주 리포트 일정(모두에게 같다)을 같이 읽는다(못 읽으면 이슈 확인거리만). 내 맞춤 정보 질문은 여기서 대놓고 묻지 않는다(2026-11-11 사용자)
 */
async function TodayFlows() {
  const profile = await requireProfile();
  // 장중 급변 알림 권유 줄(BreakingOffer)은 2026-12-12 설정과 함께 없앴다(1분 긴급 브리핑은 앱 알림을 켠 모두에게)
  const [{ insight, items, personalOff, date, slot, carried }, week] = await Promise.all([loadInsight(), loadWeek()]);
  if (!insight) return null;
  // 앵커 브리핑은 플레이어의 '앵커 브리핑' 탭으로 듣는다(2026-12-06, 입구는 이슈 분석 제목 옆 버튼·브리핑 알림). 화면을 보낸 뒤 원고와 음성을 미리 만들어 둔다
  // (Free는 첫머리, Premium은 전부). 같은 날 사용자 'Free 계정에서 준비하고 있어요만 나오고 음성이 안 나와': 누를 때 만들면 원고·합성에 20~30초 걸려
  // 그동안 소리가 없고, 안드로이드 앱은 그사이 재생기가 실패했다. 이미 있으면 읽기·확인만 한다(원고 루나 두 번 약 $0.002, 음성 한 번)
  // 2026-12-08부터 Premium 원고·음성은 배송 직후 미리 만들지 않고 여기서만 만든다(사용자 '미리 만들지말고 앱 실행했을때 안만들어져있으면 만들게하자'). Free는 공통 원고라 대개 이미 있다
  after(async () => {
    try {
      const script = await anchorScript(profile, date, slot);
      // Free 퇴근길은 미리 듣기 주소(api/briefing/anchor-preview)가 트는 글과 같아야 같은 파일이다(첫머리 + 끝 한 마디, 2026-12-08 전엔 첫머리만이라 듣지 않는 파일을 따로 만들었다).
      // Free 출근길은 끝까지 듣는다(2026-12-25 core/briefing-script anchorFull). 가입 24시간 안이면 퇴근길도 끝까지(firstDayOf)
      if (script) await anchorAudioObject(anchorFull(profile.limits.audio, slot, firstDayOf(profile.createdAt)) ? script : previewSpeech(script), profile.voice, profile.id);
    } catch (e) {
      console.warn("[today] 앵커 미리 만들기 실패", String((e as Error)?.message ?? e).slice(0, 160));
    }
  });
  // 머리가 짚은 이슈는 이슈 목록에서 뺀다(2026-12-19 점검 B2: 큰 제목·근거 줄·이슈 첫 줄이 같은 사실이라 첫 화면에 새 이슈가 둘뿐이었다).
  // 그 이슈는 머리(근거 줄)를 누르면 열린다. 근거 줄이 없는 머리면 열 곳이 없어 빼지 않는다. TodayHead와 같은 pickHead로 고른다(제목 글에 맞춰 다시 고른 흐름)
  const headFlow = insight.lead?.fact ? pickHead(insight.headline, insight.lead, insight.flows, items, (i) => !!(i.photo?.url ?? i.thumbnail)).flow : undefined;
  // 출근길: 국내 증시 예상(상승·하락 비율) → 밤사이 미국 증시 숫자 칸 → 오늘 움직일 포인트(2026-12-29 사용자 '다듬은 판으로 만들어줘'), 퇴근길: 오늘 장 마감.
  // 큰 제목에는 예상을 넣지 않는다(2026-12-25 사용자 '메인 텍스트에 예상을 넣지 말고, 밑에 따로 넣어'). 시장 운영 소식은 머리 아래 오늘 일정으로 옮겼다(TodayEvent).
  // 12-29 전에 저장한 예상은 아무에게도 보이지 않던 AI의 예상이라 비율이 없다(core/market-call isOdds). 그 칸도, 퇴근길 '아침 예상' 줄도 그리지 않는다
  // 어제 출근길을 보여 주는 중이면(퇴근길을 못 받은 날 다음 아침) '오늘 예상'·'밤사이 미국 증시'·'오늘 움직일 포인트'는 지난 말이라 뺀다(2026-12-29). 켜 둔 채 날이 바뀐 때는 SameDay가 뺀다
  const odds = PREVIEW_PUBLIC && !carried && isOdds(insight.preview?.odds) ? insight.preview.odds : undefined;
  const preview = odds ? insight.preview : undefined;
  const close = insight.close && (shownCheck(insight.close.check) ? insight.close : { ...insight.close, check: undefined });
  // 12-26 전 형식은 숫자 칸이 예상 안에만 있다
  const overnight = carried ? null : (insight.overnight ?? (insight.preview ? { title: "밤사이 미국 증시", quotes: insight.preview.quotes, basis: insight.preview.basis } : null));
  return (
    <>
      <SameDay>
        {preview && odds && <MarketToday preview={preview} odds={odds} />}
        {overnight && <MarketOvernight overnight={overnight} />}
        {preview && <MarketPoints preview={preview} />}
      </SameDay>
      {close && <MarketClose close={close} date={date} />}
      <InsightFlows insight={insightForScreen({ ...insight, preview: undefined })} week={week} personalOff={personalOff} headFlow={headFlow} />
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

/**
 * 무료 체험이 이틀 안에 끝나거나 갱신 결제가 실패했으면 맨 위에 결제 안내 띠. 구독을 못 읽으면 띠 없이(오늘 목록은 그대로).
 * 체험이 끝나 가면 체험 동안 받은 것(결과 알림·1분 긴급 브리핑·앵커 브리핑)을 함께 센다(2026-12-25 사용자 '함께손볼곳도 해', 못 세면 숫자 없이)
 */
async function TodayBillingBanner() {
  const profile = await requireProfile();
  const sub = await subscriptionView(profile.id).catch((e: unknown) => {
    console.error("[today] 구독 읽기 실패", String((e as Error)?.message ?? e).slice(0, 200));
    return null;
  });
  const notice = billingNoticeOf(sub);
  if (!notice) return null;
  const usage =
    notice.kind === "trial_ending" ? await premiumUsage(profile.id, new Date(Date.parse(notice.endsAt) - TRIAL_DAYS * 86_400_000).toISOString()).catch(() => null) : null;
  return <BillingBanner notice={notice} uid={profile.id} usage={usage} className="mb-4" />;
}

import { archiveLabel, type PlanLimits } from "@maengo/core/plans";
import { resultPushMessage } from "@maengo/core/result";
import type { Metadata } from "next";
import { Crown, IconCheck, IconClose, IconPlay } from "@/components/icons";
import { MangoIcon } from "@/components/MangoIcon";
import { PremiumBuy, PremiumPrice, RestorePurchases } from "@/components/premium/StoreParts";
import { PurchaseDoneHost } from "@/components/premium/PurchaseDone";
import { BackButton } from "@/components/ui/BackButton";
import { getPlans } from "@/lib/server/plans";
import { FreshOnShow } from "@/components/app/FreshOnShow";
import { PlanSync } from "@/components/app/PlanSync";
import { hadSubscription, subscriptionView } from "@/lib/server/billing";
import { requireProfile } from "@/lib/server/session";
import { activeBooster, noteBoosterSignal } from "@/lib/server/booster";
import { headers } from "next/headers";
import { appInfoOf } from "@/lib/app-client";
import { appleRedeemUrl, usableCoupon } from "@/lib/server/coupon";
import type { CouponOffer } from "@/components/premium/StoreParts";
import { PromoCodeForm } from "@/components/coupon/PromoCodeForm";

export const metadata: Metadata = { title: "맹고 Premium" };

// 결제 페이지(유튜브의 'Premium 받기'처럼 설정과 따로). 입구: 계정 메뉴, 잠긴 듣기 버튼, 리포트·딥리서치의 Premium 칸.
// 설정 > 플랜에는 내 플랜만 보여 준다. 결제는 앱 안에서만(애플·구글), 웹에서는 앱에서 살 수 있다고만 알린다.
//
// 2026-12-01 개편(사용자: '지금 pricing은 굳이 결제할 필요성을 못 느끼게 구성되어 있어'). 디자인 캔버스 '수정안 2'를 옮겼다. 위에서부터:
// ① 남색 머리: '이번 주 경제 일정, 결과까지 챙겨드려요'(사용자 문구), 결과 알림 예시, 월 가격·하루 값, 시작 버튼
// ② Premium이 있는 한 주: 월요일 리포트·딥리서치 → 전날 다시 쓰기 → 출근길 듣기 → 결과가 나오면 알림(미리 본 시나리오에 체크)
// ③ Free와 다른 점: 다른 줄만, Free는 '일부' 아니면 X, Premium은 체크(남색 기둥은 부담스럽다 → 아이콘으로만) ④ 시작 버튼 한 번 더·약관 링크·구매 복원.
// 사용자 결정(같은 날): 한눈에 보이게(설명 글 대신 그림), 똑같은 줄은 넣지 않는다, '내 돈으로'는 뺀다(실제 내 돈이 아니다). 대출 관련·이자 계산기(브리핑의 MoneyPart)도 Premium 소개·비교표에 넣지 않는다(사용자 같은 날),
// '밤에도 알림'은 귀찮게 들린다 → '결과가 나오면 알려 드려요', 자동 결제·해지 안내 문장과 '무엇이 됐는지도 함께요' 같은 덧붙임은 뺀다.
// 예시는 사람들이 흥미로워하는 주제로(사용자: 증안펀드·예산안은 어렵다, 젠슨 황 이슈로). 지어내지 않고 실제 기사 그대로:
// 2026-11-16(월) 젠슨 황 쇼크로 코스피 3.59%·코스닥 4.86% 하락, 11-17(화) 코스피 4,968.48로 5,000선 아래 마감,
// 11-18(수) 새벽 엔비디아 3분기 매출 1,158억 달러로 예상치 상회(그날 코스피 5,067.44로 5,000선 회복), FOMC 의사록 11-19(목).

/** 예시 일정(위 실제 기사). 리포트 일정 제목처럼 '무엇, 왜 중요한지' */
const EXAMPLE_EVENT = "엔비디아 실적, 젠슨 황 없이 치르는 첫 시험대";
/** 예시 결과 알림(위 실제 기사 11-18 매출 1,158억 달러): 실제 알림과 같은 함수로 만든다 */
const EXAMPLE_PUSH = resultPushMessage("엔비디아 실적", {
  headline: "엔비디아 3분기 매출 1,158억 달러, 예상보다 많이 기록",
  push: "엔비디아 매출 1,158억 달러, 예상보다 많이",
  meaning: "AI 반도체 수요가 이어진다는 쪽에 무게.",
});

type FreeCell = "part" | "none";

/**
 * Free와 다른 점: 다른 줄만(같은 줄은 넣지 않는다, 사용자 2026-12-01). Free는 '일부' 아니면 X, Premium은 체크(글자가 있으면 그 글자).
 * 위 네 줄은 이번 주 리포트(core/outlook·deep·result: Free는 첫 일정 '결과에 따라' 두 줄·딥리서치 요약까지, 결과 알림·딥리서치 듣기는 Premium만).
 * 아래 줄은 plans 표 숫자가 다를 때만(하루 듣기·목소리·브리핑마다 소식·보관 기간).
 */
/**
 * 비교표 묶음(2026-12-05 분석 뒤 사용자 '너가 얘기한 대로 진행해 봐': 많이 쓰는 듣기·리포트를 앞에, 혜택을 세 묶음으로).
 * 2026-12-25 프리미엄 강점 정리(사용자 '1,2,3번까지 해'): 결제가 나온 리포트와 알림(이번 주 승부처 한 흐름, 장중 급변 땐 왜)을 앞에, 듣기는 뒤로.
 * 듣기 제한은 결제 계기가 아니었고(Free 거의 모두 하루 한 번만 듣는다) 출근길 앵커 브리핑은 Free도 끝까지 듣는다(core/briefing-script anchorFull)
 */
type Group = "리포트" | "알림" | "듣기" | "그 밖에";

function rows(free: PlanLimits, plus: PlanLimits): { group: Group; label: string; free: FreeCell; plus?: string }[] {
  const listen = plus.audio && !free.audio;
  const all: { group: Group; label: string; free: FreeCell; plus?: string }[] = [
    // 리포트: Free는 첫 일정 '결과에 따라' 두 줄·딥리서치 요약까지, 수치·결과 기록은 흐리게(2026-12-05)
    { group: "리포트", label: "일정마다 시나리오", free: "part" },
    { group: "리포트", label: "딥리서치 전체", free: "part" },
    { group: "리포트", label: "딥리서치 듣기", free: "none" },
    { group: "리포트", label: "수치·결과 기록", free: "part" },
    // 알림: 딥리서치가 있는 주요 일정 결과는 Premium 모두에게 자동(pipeline/src/report-result.ts, 끈 사람만 뺀다).
    // 1분 긴급 브리핑은 알림이 모두에게 가고 왜 그런지는 Premium만(2026-12-12, 그 전 줄 '장중 급변 알림' Free X)
    { group: "알림", label: "주요 일정 결과 알림", free: "none", plus: "자동" },
    { group: "알림", label: "1분 긴급 브리핑", free: "part", plus: "원인까지" },
    // 듣기: 앵커 브리핑(lib/server/anchor.ts), 브리핑은 Free 하루 한 번·Premium 출퇴근 두 번(2026-12-05), 소식 하나 듣기는 Free 하루 몇 개(plans.daily_listens),
    // 목소리는 음성 듣기 플랜이 Gemini(lib/server/ai.ts ttsEngineFor)
    ...(listen
      ? [
          // Free는 출근길 앵커 브리핑을 끝까지, 퇴근길은 앞부분(2026-12-25 core/briefing-script anchorFull) → '일부', Premium은 퇴근길까지
          { group: "듣기" as Group, label: "앵커 브리핑", free: "part" as FreeCell, plus: "퇴근길까지" },
          { group: "듣기" as Group, label: "브리핑 듣기", free: "part" as FreeCell, plus: "출퇴근 두 번" },
          { group: "듣기" as Group, label: "소식 듣기", free: (free.dailyListens > 0 ? "part" : "none") as FreeCell, plus: "무제한" },
          { group: "듣기" as Group, label: "자연스러운 목소리", free: "none" as FreeCell },
        ]
      : []),
  ];
  if (plus.dailyItems > free.dailyItems) all.push({ group: "그 밖에", label: "브리핑마다 소식", free: "part", plus: `${plus.dailyItems}개` });
  const longer = plus.archiveDays == null ? free.archiveDays != null : free.archiveDays != null && plus.archiveDays > free.archiveDays;
  if (longer) all.push({ group: "그 밖에", label: "받은 소식 보관", free: "part", plus: archiveLabel(plus.archiveDays) });
  return all;
}

/** 한 주 흐름의 한 단계: 왼쪽 점과 잇는 선, 언제(망고)·무엇(제목)·그림 */
function Step({ when, title, last = false, children }: { when: string; title: string; last?: boolean; children?: React.ReactNode }) {
  return (
    <li className="flex gap-3.5">
      <div aria-hidden="true" className="flex w-3.5 shrink-0 flex-col items-center">
        <span className={`mt-1 size-3 rounded-full ${last ? "bg-mango" : "bg-ink"}`} />
        {!last && <span className="mt-1.5 w-0.5 flex-1 bg-line" />}
      </div>
      <div className={`min-w-0 flex-1 ${last ? "" : "pb-7"}`}>
        <p className="text-[13px] font-extrabold text-mango-deep">{when}</p>
        <h3 className="mt-0.5 text-[18px] font-extrabold tracking-[-0.04em]">{title}</h3>
        {children}
      </div>
    </li>
  );
}

// ?trial=1: 가입 선물 팝업의 '무료로 시작해보기'에서 왔다 → 체험 안내 팝업을 바로 띄운다
export default async function PremiumPage({ searchParams }: { searchParams: Promise<{ trial?: string }> }) {
  const [profile, sp] = await Promise.all([requireProfile(), searchParams]);
  // 핫부스터(2026-12-01): 결제 페이지에 두 번 오면 띄울 준비를 하고(팝업은 이 페이지를 나가면 앱 안에서 뜬다),
  // 팝업이 이미 떠서 시간이 남았으면 가격·결제 버튼을 할인가로(lib/server/booster.ts)
  await noteBoosterSignal(profile, "premium_visit");
  const [plans, hadSub, sub, boost] = await Promise.all([getPlans(), hadSubscription(profile.id), subscriptionView(profile.id), activeBooster(profile)]);
  const free = plans.get("free")!;
  const plus = plans.get("plus")!;
  // 할인 코드(2026-12-03, 2026-12-19 살림, lib/server/coupon.ts): 넣은 코드가 있으면 첫 달 할인 가격(한 달 무료면 0원)·쿠폰 결제 버튼. 핫부스터가 떠 있지 않을 때만(핫부스터는 계속 할인이라 더 좋다).
  // 아이폰은 App Store 오퍼 코드 주소를 붙인다
  let coupon: CouponOffer = null;
  if (!boost) {
    const c = await usableCoupon(profile, plus.priceKrw).catch(() => null);
    if (c) {
      const ios = appInfoOf((await headers()).get("user-agent"))?.platform === "ios";
      // 아이폰은 붙인 오퍼 코드의 가격(애플은 100원 단위라 50%가 ₩2,450 대신 ₩2,400일 수 있다), 안드로이드·웹은 Play 혜택과 같은 지금 가격의 비율
      const apple = ios ? await appleRedeemUrl(c) : null;
      coupon = { title: c.title, benefit: c.benefit, expiresAt: c.expiresAt, firstPriceKrw: apple?.firstPriceKrw ?? c.firstPriceKrw, priceKrw: c.priceKrw, playOfferTag: c.playOfferTag, appleUrl: apple?.url ?? null };
    }
  }

  return (
    <div className="min-h-dvh bg-paper">
      {/* 핫부스터 남은 시간·결제 페이지 방문 세기: 받아 둔 화면이 오래면 뒤에서 새로 받는다(2026-12-09 다녀온 화면 기억 5분) */}
      <FreshOnShow at={new Date().getTime()} />
      {/* 머리: 남색이 맨 위(뒤로)부터. 결과 알림 예시가 '무엇을 받는지'를 말 대신 보여 준다 */}
      <section aria-labelledby="premium-title" className="bg-[#1F2340] pt-[env(safe-area-inset-top)] text-white [--color-focus:#FFC23D]">
        <div className="mx-auto max-w-[560px] px-5 pb-8">
          <div className="-mx-2 flex h-14 items-center">
            <BackButton dark />
          </div>
          <p className="mt-2 flex items-center gap-1.5 text-[14px] font-extrabold text-mango">
            <Crown className="size-[17px]" />
            맹고 Premium
          </p>
          <h1 id="premium-title" className="mt-2.5 text-[30px] font-extrabold leading-[1.32] tracking-[-0.05em]">
            이번 주 경제 일정,
            <br />
            결과까지 챙겨드려요
          </h1>

          {/* 알림 한 장 + 뒤에 겹친 한 장(쌓인 알림처럼) */}
          <div className="relative mt-6 pb-2.5">
            <div aria-hidden="true" className="absolute inset-x-3.5 bottom-0 h-10 rounded-[18px] bg-white/18" />
            <figure aria-label="결과 알림 예시" className="relative rounded-[18px] bg-paper px-4 pb-3.5 pt-3 text-ink shadow-[0_12px_30px_rgba(0,0,0,0.28)]">
              <div className="flex items-center gap-2 text-[12.5px] font-semibold text-sub">
                <MangoIcon className="size-5" round />
                <span className="font-bold text-ink">맹고</span>
                <span className="ml-auto">지금</span>
              </div>
              {/* 결과 알림 꼴(core/result resultPushMessage, 2026-12-25): 제목은 숫자와 예상 대비가 든 알림 줄, 본문은 뜻 한 줄(알림은 평어) */}
              <p className="mt-1.5 text-[15.5px] font-extrabold">{EXAMPLE_PUSH.title}</p>
              <p className="mt-0.5 text-[14px] font-medium leading-[1.5] text-ink/82">{EXAMPLE_PUSH.body}</p>
            </figure>
          </div>

          {/* 앱은 결제 버튼과 같은 스토어 가격, 웹은 plans 표 가격 */}
          <PremiumPrice uid={profile.id} priceKrw={plus.priceKrw} listPriceKrw={plus.listPriceKrw} boost={boost} coupon={coupon} />
          <div id="premium-buy" className="mt-5 scroll-mt-20">
            <PremiumBuy uid={profile.id} plan={profile.plan} firstSub={!hadSub} sub={sub} autoTrial={sp.trial === "1"} boost={boost} coupon={coupon} dark />
            {/* 할인 코드 입력: Free이고 핫부스터·적용한 코드가 없을 때(적용하면 위 가격과 버튼이 바뀐다), 스토어 구독 중이면 다음 결제일 미루기(2026-12-19) */}
            {((profile.plan === "free" && !boost && !coupon) || (profile.plan !== "free" && (sub?.store === "app_store" || sub?.store === "play") && sub.status !== "canceled")) && <PromoCodeForm dark />}
          </div>
          <PlanSync plan={profile.plan} />
          <PurchaseDoneHost />
        </div>
      </section>

      {/* 아래 여백은 아래에 붙은 듣기 막대(81px, components/listen/ListenWidget.tsx 2026-12-19)만큼 더 둔다: 이 화면엔 아래 메뉴가 없어 막대가 맨 아래에 붙는다 */}
      <main className="mx-auto max-w-[560px] px-5 pb-[calc(128px+env(safe-area-inset-bottom))] pt-10">
        <section aria-labelledby="premium-week">
          <h2 id="premium-week" className="text-[21px] font-extrabold tracking-[-0.045em]">
            Premium이 있는 한 주
          </h2>
          <ol className="mt-5">
            {/* report_push 09:00, 딥리서치는 월요일 리포트(05:00) 뒤 report_deep이 만든다 */}
            <Step when="월요일 아침 9시" title="이번 주 일정과 딥리서치가 와요">
              <ul className="mt-2.5 rounded-[14px] border border-line">
                {[
                  { day: "11월 18일(수)", title: EXAMPLE_EVENT },
                  { day: "11월 19일(목)", title: "FOMC 의사록 공개" },
                ].map((e, i) => (
                  <li key={e.day} className={`px-3.5 py-2.5 ${i ? "border-t border-line" : ""}`}>
                    <span className="block text-[12.5px] font-bold text-sub">{e.day}</span>
                    <span className="mt-0.5 block text-[14.5px] font-bold leading-[1.45]">{e.title}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-[14px] font-medium leading-[1.6] text-ink/80">일정마다 쟁점과 양쪽 입장, 결과에 따른 시나리오까지 정리해요.</p>
            </Step>
            {/* 일정 전날 21시 뒤 report_deep이 그때까지 나온 기사로 다시 만든다(알림은 없다) */}
            <Step when="일정 전날" title="새 기사로 딥리서치를 다시 써요">
              <p className="mt-1.5 text-[14px] font-medium leading-[1.6] text-ink/80">코스피가 5,000선 아래로 내려간 그날 소식까지 넣어서요.</p>
            </Step>
            {/* 재생 막대 그림(시간은 적지 않는다) */}
            <Step when="출근길" title="2분 음성으로 들어요">
              <div aria-hidden="true" className="mt-2.5 flex items-center gap-3 rounded-2xl bg-mango px-3 py-2.5 text-[#1F2340]">
                <span className="flex size-[38px] shrink-0 items-center justify-center rounded-full bg-[#1F2340] text-mango">
                  <IconPlay className="size-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-[15.5px] font-extrabold">딥리서치 듣기</span>
                  <span className="block truncate text-[12.5px] font-semibold text-[#1F2340]/72">{EXAMPLE_EVENT}</span>
                </span>
              </div>
            </Step>
            {/* 1분 긴급 브리핑(2026-12-25 프리미엄 강점 정리 '장중 급변 땐 왜'). 예시는 실제 첫 긴급 브리핑(2026-12-11 오전 9시 2분, 연합뉴스 '코스피, 美 증시 급락에 3.95% 하락 출발'):
                Free는 무슨 일까지, Premium은 왜까지(원인 문장 형광펜, components/app/UrgentToast.tsx와 같게) */}
            <Step when="장이 크게 흔들리면" title="왜 그런지 1분 안에 들어요">
              <div className="mt-2.5 rounded-2xl border border-line px-3.5 py-3">
                <p className="text-[13px] font-bold text-sub">1분 긴급 브리핑</p>
                <p className="mt-0.5 text-[15.5px] font-extrabold">
                  코스피 <span className="text-fall">−3.95%</span>로 출발
                </p>
                <p className="mt-1 text-[14px] font-medium leading-[1.6] text-ink/80">
                  <span className="outcome-mark font-bold text-ink">미국 증시가 급락한 영향</span>이 이어진 것으로 풀이됩니다.
                </p>
              </div>
            </Step>
            {/* report_result가 한 시간마다 결과를 찾아 Premium에 알린다. 리포트의 '결과에 따라' 조건 형광펜(outcome-mark)과 같은 꼴 */}
            <Step when="결과가 나오면" title="알림으로 알려 드려요" last>
              <div className="mt-2.5 rounded-2xl border border-line px-3.5 pb-1 pt-3">
                <p className="text-[13px] font-bold leading-[1.45] text-sub">{EXAMPLE_EVENT}</p>
                <ul className="mt-1">
                  <li className="flex items-center gap-2.5 border-b border-line py-2.5">
                    <span aria-hidden="true" className="flex size-[22px] shrink-0 items-center justify-center rounded-full bg-mango text-[#1F2340]">
                      <IconCheck className="size-3.5" />
                    </span>
                    <span className="outcome-mark text-[15px] font-extrabold">예상보다 좋으면</span>
                    <span className="ml-auto shrink-0 text-[12.5px] font-extrabold text-mango-deep">이렇게 됐어요</span>
                  </li>
                  <li className="flex items-center gap-2.5 py-2.5">
                    <span aria-hidden="true" className="size-[22px] shrink-0 rounded-full border-2 border-line" />
                    <span className="text-[15px] font-semibold text-faint">예상에 못 미치면</span>
                  </li>
                </ul>
              </div>
            </Step>
          </ol>
        </section>

        <section aria-labelledby="premium-compare" className="mt-11">
          <h2 id="premium-compare" className="text-[21px] font-extrabold tracking-[-0.045em]">
            Free와 다른 점
          </h2>
          <table className="mt-3 w-full border-collapse text-left">
            <thead>
              <tr>
                <th scope="col" className="h-[52px]">
                  <span className="sr-only">항목</span>
                </th>
                <th scope="col" className="w-[78px] text-center text-[14px] font-extrabold text-faint">
                  Free
                </th>
                <th scope="col" className="w-[96px] text-center text-[14px] font-extrabold text-mango-deep">
                  <span className="inline-flex items-center gap-1">
                    <Crown className="size-[15px]" />
                    Premium
                  </span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows(free, plus).flatMap((r, i, list) => [
                ...(i === 0 || list[i - 1]!.group !== r.group
                  ? [
                      <tr key={`group-${r.group}`}>
                        <th scope="colgroup" colSpan={3} className={`pb-1 text-[13px] font-extrabold text-mango-deep ${i === 0 ? "pt-1" : "pt-5"}`}>
                          {r.group}
                        </th>
                      </tr>,
                    ]
                  : []),
                <tr key={r.label} className="border-t border-line">
                  <th scope="row" className="h-[52px] text-[15.5px] font-bold">
                    {r.label}
                  </th>
                  <td className="text-center">
                    {r.free === "part" ? (
                      <span className="text-[14px] font-bold text-faint">일부</span>
                    ) : (
                      <span className="inline-flex text-faint">
                        <IconClose className="size-[18px]" />
                        <span className="sr-only">없음</span>
                      </span>
                    )}
                  </td>
                  <td className="text-center">
                    {r.plus ? (
                      <span className="text-[14px] font-extrabold text-mango-deep">{r.plus}</span>
                    ) : (
                      <span className="inline-flex size-[26px] items-center justify-center rounded-full bg-mango text-[#1F2340]">
                        <IconCheck className="size-4" />
                        <span className="sr-only">있음</span>
                      </span>
                    )}
                  </td>
                </tr>,
              ])}
            </tbody>
          </table>
        </section>

        {/* 다 읽고 내려온 사람을 위해 한 번 더(살 수 있을 때만) */}
        <div className="mt-10">
          <PremiumBuy uid={profile.id} plan={profile.plan} firstSub={!hadSub} sub={sub} boost={boost} coupon={coupon} repeat />
        </div>
        <RestorePurchases uid={profile.id} />
      </main>
    </div>
  );
}

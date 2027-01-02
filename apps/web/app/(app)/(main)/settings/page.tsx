import type { Metadata } from "next";
import { headers } from "next/headers";
import { Crown } from "@/components/icons";
import Link from "next/link";
import { PlanSync } from "@/components/app/PlanSync";
import { DarkModeSwitch } from "@/components/settings/DarkModeSwitch";
import { DeleteAccount } from "@/components/settings/DeleteAccount";
import { ListenPrefs } from "@/components/settings/ListenPrefs";
import { LogoutRow } from "@/components/settings/LogoutRow";
import { SLOT_LABEL } from "@maengo/core/sections";
import { PushTimeRows } from "@/components/settings/PushTimeRows";
import { ProfileHead } from "@/components/settings/ProfileHead";
import { BillingBanner } from "@/components/premium/BillingBanner";
import { ManageSubscription, TrialLine } from "@/components/premium/StoreParts";
import { billingNoticeOf } from "@/lib/billing/notice";
import { subscriptionView } from "@/lib/server/billing";
import { pendingExtend } from "@/lib/server/coupon";
import { PromoCodeForm } from "@/components/coupon/PromoCodeForm";
import { PushToggle } from "@/components/settings/PushToggle";
import { PersonalInsightToggle } from "@/components/settings/PersonalInsightToggle";
import { MyContext } from "@/components/settings/MyContext";
import { personalOn } from "@/lib/context";
import { getUserContext } from "@/lib/server/user-context";
import { Section } from "@/components/settings/Section";
import { demoRebuildFeed, demoReset } from "@/app/actions";
import { receivedTotal, toProfileView } from "@/lib/server/feed";
import { BenefitTourRow } from "@/components/premium/BenefitTourRow";
import { ShareApp } from "@/components/settings/ShareApp";
import { KEYWORDS_PAGE_NAME, SHOW_INTEREST_PICKERS, SHOW_KEYWORDS_PAGE } from "@/lib/interest-ui";
import { requireProfile } from "@/lib/server/session";
import { demoToolsEnabled, isDemoAccount } from "@/lib/server/demo";
import { webPushTokens } from "@/lib/server/profile";
import { userTopics } from "@/lib/server/topics";
import { appInfoOf } from "@/lib/app-client";
import { appUrl, storeReviewUrl } from "@/lib/site";
import { AppUpdateRow } from "@/components/settings/AppUpdateRow";
import { WEB_VERSION } from "@/lib/server/web-version";
import { IconChevronRight } from "@/components/icons";
import { BusinessInfo } from "@/components/public/BusinessInfo";

export const metadata: Metadata = { title: "설정" };

/**
 * 설정 = 아래 메뉴 '설정' 칸(2026-11-26 메뉴를 아래로 내림). 모바일 ☰ 서랍과 위쪽 프로필 사진(계정 메뉴)이 없어져서 그 일을 여기서 한다:
 * 맨 위 계정 정보, 관심사 묶음의 내 관심 키워드(/keywords), 계정 묶음의 (관리자면) 관리자 화면·로그아웃
 */
export default async function SettingsPage() {
  const profile = await requireProfile();
  const demoTools = demoToolsEnabled();
  // 2026-11-12 맹고(재화)를 걷어 내서 지갑 칸·지갑 내역은 뺐다(지갑 표와 결제 기록은 남겨 둔다)
  const [webTokens, received, sub, topics] = await Promise.all([
    webPushTokens(profile.id),
    receivedTotal(profile).catch(() => null),
    subscriptionView(profile.id),
    // 관심 링크 줄의 개수 설명에만 쓴다(줄을 감추면 읽지 않는다, 2026-12-08)
    SHOW_KEYWORDS_PAGE ? userTopics(profile).catch(() => []) : [],
  ]);
  const view = toProfileView(profile);
  // 스토어 구독 중이면 할인 코드로 다음 결제일을 미룰 수 있다(2026-12-19 쿠폰 '결제일 미루기', lib/server/coupon.ts). 기다리는 쿠폰이 있으면 그 안내
  const storeSub = view.plan !== "free" && (sub?.store === "app_store" || sub?.store === "play") && sub.status !== "canceled";
  const waiting = storeSub ? await pendingExtend(profile.id).catch(() => null) : null;
  const ctx = await getUserContext(profile.id).catch(() => ({}));
  const notice = billingNoticeOf(sub);
  const pastDue = notice?.kind === "past_due" ? notice : null;
  const ua = (await headers()).get("user-agent");
  const app = appInfoOf(ua);
  const rateUrl = storeReviewUrl(app?.platform ?? null);
  // 내 관심 키워드 줄의 한 줄 설명: 고른 관심 분야, 내 키워드, 내 관심 링크 개수(없는 것은 뺀다)
  const mine = topics.filter((t) => !t.link);
  const keywordCount = mine.filter((t) => t.custom).length;
  const linkCount = topics.length - mine.length;
  // 관심사 칸을 감추면(lib/interest-ui.ts) 내 관심 링크 수만
  const interestNote = SHOW_INTEREST_PICKERS
    ? [`관심 분야 ${mine.length - keywordCount}개`, keywordCount > 0 && `내 키워드 ${keywordCount}개`, linkCount > 0 && `관심 링크 ${linkCount}개`].filter(Boolean).join(" · ")
    : linkCount > 0
      ? `관심 링크 ${linkCount}개`
      : "블로그·사이트·유튜브 채널의 새 글을 받아요";

  return (
    <div className="mx-auto max-w-[640px] px-5 py-8 lg:py-12">
      <h1 className="text-[28px] font-black tracking-[-0.03em]">설정</h1>

      <div className="mt-5">
        <ProfileHead profile={view} />
      </div>

      <div className="mt-6">
        <Section id="plan" title="플랜">
          <PlanSync plan={profile.plan} />
          {/* 내 플랜 이름, 오른쪽 끝에 Free면 Premium 알아보기(결제는 /premium), Premium이면 구독 관리(앱에서만) */}
          <div className="flex min-h-12 items-center justify-between gap-3">
            <p className="inline-flex items-center gap-1.5 text-[22px] font-black tracking-[-0.02em]">
              {view.plan !== "free" && <Crown className="size-6" />}
              {profile.limits.name}
            </p>
            {view.plan === "free" ? (
              <Link href="/premium?from=settings" className="btn min-h-11 shrink-0 px-4 text-[14px]">
                <Crown className="size-4" />
                Premium 알아보기
              </Link>
            ) : (
              <ManageSubscription uid={profile.id} />
            )}
          </div>
          {/* 무료 체험 중이면 첫 결제일(해지했으면 끝나는 날) */}
          {view.plan !== "free" && <TrialLine uid={profile.id} sub={sub} />}
          {/* 갱신 결제가 실패했으면 결제 수단 확인(오늘 화면 맨 위와 같은 띠). 체험이 곧 끝나는 건 위 줄과 구독 관리가 이미 보여 준다 */}
          <BillingBanner notice={pastDue} uid={profile.id} className="mt-3" />
          {/* 쿠폰 결제일 미루기(2026-12-19): 체험 중이라 기다리는 것·못 미룬 것 안내, 그리고 할인 코드 입력 */}
          {waiting && (
            <p className="mt-3 text-[14px] font-bold leading-[1.55] text-sub">
              {waiting.reason === "trial"
                ? `${waiting.title}: 체험이 끝나고 첫 결제가 되면 다음 결제일을 미뤄 드려요.`
                : waiting.reason === "retry"
                  ? `${waiting.title}: 다음 결제가 되면 그다음 결제일을 미뤄 드려요.`
                  : `${waiting.title}: 다음 결제일을 미루지 못했어요. 문의하기로 알려 주시면 바로 도와 드릴게요.`}
            </p>
          )}
          {storeSub && <PromoCodeForm />}
          {/* 결제 직후의 Premium 혜택 보기를 다시(Premium만, 2026-12-03) */}
          {view.plan !== "free" && <BenefitTourRow />}
          {/* 지금까지 받은 소식(2026-12-03 사용자: 오늘 받은 소식 n/20은 빼고 한도 없이 누적으로, 혜택으로 인지하게) */}
          {received !== null && (
            // 상자 없이 이름과 큰 숫자 한 줄(2026-12-04 사용자 '박스 싫다')
            <div className="mt-3 flex items-baseline justify-between gap-3 border-t border-line pt-3">
              <p className="text-[14px] font-extrabold text-sub">지금까지 받은 소식</p>
              <p className="font-round text-[26px] font-black leading-tight tabular-nums">
                {received.toLocaleString("ko-KR")}
                <span className="ml-0.5 text-[16px] text-sub">개</span>
              </p>
            </div>
          )}
        </Section>

        {/* 예전 서랍 메뉴에 있던 내 관심 키워드(2026-11-26 메뉴를 아래로 내림). 2026-12-08 내 관심 링크도 화면에서 빼서 보일 것이 없으면 줄째 감춘다 */}
        {SHOW_KEYWORDS_PAGE && (
          <Section id="interest" title={SHOW_INTEREST_PICKERS ? "관심사" : "관심 링크"}>
            <Link href="/keywords" className="flex min-h-12 items-center justify-between gap-3 text-ink no-underline hover:underline">
              <span className="min-w-0">
                <span className="block font-bold">{KEYWORDS_PAGE_NAME}</span>
                <span className="block truncate text-[13px] font-semibold text-sub">{interestNote}</span>
              </span>
              <IconChevronRight className="size-4 shrink-0 text-sub" />
            </Link>
          </Section>
        )}

        <Section id="listen" title="목소리">
          <ListenPrefs />
        </Section>

        <Section id="notify" title="알림" action={<PushToggle enabled={profile.pushEnabled} webTokens={webTokens} />}>
          {/* 출근길·퇴근길 알림 시각(2026-12-08 사용자: 브리핑은 모두 7:10·17:10에 열리고 알림만 고른 시각에, 알람처럼 시·분 바퀴).
              알림은 평일에만 가서(2026-12-13 사용자 '토, 일은 푸시알림 보내지마') 주말에도 출근길·퇴근길로 부른다 */}
          <PushTimeRows names={{ am: `${SLOT_LABEL.am} 브리핑`, pm: `${SLOT_LABEL.pm} 브리핑` }} pushAt={profile.pushAt} />
          <p className="mt-1 text-[13px] font-semibold text-sub">토·일·공휴일에는 알림을 보내지 않아요.</p>
          {/* 장중 급변 알림 스위치(2026-12-04 Premium, 켠 사람만)는 2026-12-12 없앴다(사용자 '장중급변알림 설정 제거해 그냥 알림 켠 옵션으로 대응하자'): 1분 긴급 브리핑은 위 '알림'을 켠 모두에게 간다 */}
        </Section>

        {/* 맞춤 인사이트(2026-11-11): 끄면 내 맞춤 정보·최근 본 소식을 오늘의 흐름에 쓰지 않는다(개인정보 처리방침 5조 국외 이전 거부 방법) */}
        <Section id="personal" title="맞춤 인사이트" action={<PersonalInsightToggle on={personalOn(ctx)} />}>
          <p className="mt-1 text-[14px] leading-relaxed text-sub">
            내 맞춤 정보와 최근 본 소식으로 오늘의 이슈 분석과 맞춤 체크를 짚어 드려요. 끄면 소식 요약만으로 만들어요.
          </p>
          {/* 내 맞춤 정보: 소식을 보다 알려 준 답을 보고 바꾸거나 지운다(개인정보 처리방침 3조). 2026-11-11 사용자: 내 관심 키워드엔 보이지 말 것 → 여기 접어 둔다 */}
          <details id="my-context" className="group mt-3 border-t border-line">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between text-[15px] font-semibold [&::-webkit-details-marker]:hidden">
              내 맞춤 정보
              <IconChevronRight className="size-4 text-faint transition-transform group-open:rotate-90 motion-reduce:transition-none" />
            </summary>
            <div className="pb-1 pt-1">
              <MyContext ctx={ctx} />
            </div>
          </details>
        </Section>

        <Section id="display" title="화면">
          <DarkModeSwitch />
        </Section>

        <Section id="account" title="계정">
          <p className="flex flex-wrap gap-x-5 gap-y-1 text-[15px] font-bold">
            <Link href="/terms" className="text-sub no-underline hover:text-ink hover:underline">
              이용약관
            </Link>
            <Link href="/privacy" className="text-sub no-underline hover:text-ink hover:underline">
              개인정보 처리방침
            </Link>
          </p>
          <div className="mt-2 divide-y-2 divide-line border-t-2 border-line">
            {/* 관리자(lib/server/admin.ts isAdmin, AccountMenu와 같은 조건): 보이면 들어갈 수 있다 */}
            {view.admin && (
              <Link href="/admin" className="flex min-h-12 items-center justify-between gap-3 font-bold text-ink no-underline hover:underline">
                관리자
                <IconChevronRight className="size-4 text-sub" />
              </Link>
            )}
            <LogoutRow />
          </div>
          <DeleteAccount demo={isDemoAccount(profile.id)} />
        </Section>

        <Section id="about" title="앱 정보">
          <div className="divide-y-2 divide-line">
            {/* 앱 공유하기(2026-11-29): 기기 공유 창으로 소개 한 줄과 앱 받기 주소(기기별 스토어). 공유 창이 없으면 복사 */}
            <ShareApp url={appUrl("/go/app?from=share")} />
            {/* 문의하기 양식(/contact). 회원 번호·플랜·최근 결제·앱 버전은 서버가 붙인다 */}
            <Link href="/contact" className="flex min-h-12 items-center justify-between gap-3 font-bold text-ink no-underline hover:underline">
              문의하기
              <IconChevronRight className="size-4 text-sub" />
            </Link>
            {/* 스토어 리뷰 쓰기(2026-11-06). 대가 없이 부탁만 한다(애플·구글 정책). Play는 출시 뒤 PLAY_STORE_URL을 채우면 안드로이드 앱에도 나온다 */}
            {rateUrl && (
              <a href={rateUrl} target="_blank" rel="noopener" className="flex min-h-12 items-center justify-between gap-3 font-bold text-ink no-underline hover:underline">
                맹고 평가하기
                <IconChevronRight className="size-4 text-sub" />
              </a>
            )}
            {/* 버전과 최신으로 업데이트하기(2026-12-03 사용자). 앱이면 진짜 앱 버전을 앱에 묻고 스토어 최신 버전과 견준다 */}
            <AppUpdateRow platform={app?.platform ?? null} uaVersion={app?.version ?? null} webVersion={WEB_VERSION} />
            {/* 사업자 정보(전자상거래법 표시). 평소엔 접어 둔다 */}
            <details className="group">
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 font-bold text-ink [&::-webkit-details-marker]:hidden">
                사업자 정보
                <IconChevronRight className="size-4 text-sub transition-transform group-open:rotate-90" />
              </summary>
              <BusinessInfo className="flex flex-col gap-0.5 pb-4 text-[13px] font-semibold leading-relaxed text-sub" />
            </details>
          </div>
        </Section>

        {demoTools && (
          <Section id="demo" title="데모 도구">
            <p className="text-sub">이미 요약된 소식으로 오늘 피드를 다시 골라요. AI를 새로 부르지 않아요.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <form action={demoRebuildFeed}>
                <button type="submit" className="btn btn-ghost min-h-11 px-4 text-[14px]">
                  오늘 피드 다시 고르기
                </button>
              </form>
              <form action={demoReset}>
                <button type="submit" className="btn btn-ghost min-h-11 px-4 text-[14px]">
                  처음 상태로 되돌리기
                </button>
              </form>
            </div>
            <p className="mt-2 text-[13px] text-sub">
              다시 고르면 지난 피드에 나온 소식, 읽거나 들은 소식, 싫어요를 누른 소식을 빼고 골라요.
              처음 상태로 되돌리면 읽음·피드백을 지우고 관심사 가중치를 1로 돌려요.
            </p>
          </Section>
        )}
      </div>
    </div>
  );
}

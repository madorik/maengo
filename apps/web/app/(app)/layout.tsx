import { createHash } from "node:crypto";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { after } from "next/server";
import { AnalyticsSession } from "@/components/AnalyticsSession";
import { AppAdAttribution } from "@/components/app/AppAdAttribution";
import { AppPushSync } from "@/components/app/AppPushSync";
import { AppPushOffer } from "@/components/app/AppPushOffer";
import { WebAppNudges } from "@/components/app-install/WebAppNudges";
import { AppWidgetSync } from "@/components/app/AppWidgetSync";
import { ListenAppNudge } from "@/components/app-install/ListenAppNudge";
import { PcListenGate } from "@/components/app-install/PcListenGate";
import { ContextToastHost } from "@/components/context/ContextAsk";
import { ItemAudioHost } from "@/components/app/ItemAudioHost";
import { ListenWidget } from "@/components/listen/ListenWidget";
import { TourHost } from "@/components/today/FeatureTour";
import { UpdateNews } from "@/components/app/UpdateNews";
import { UrgentToast } from "@/components/app/UrgentToast";
import { PremiumTour } from "@/components/premium/PremiumTour";
import { AnchorProvider } from "@/components/providers/AnchorProvider";
import { PlayerProvider } from "@/components/providers/PlayerProvider";
import { ProfileProvider } from "@/components/providers/ProfileProvider";
import { BoosterPopup } from "@/components/premium/BoosterPopup";
import { TodayProvider } from "@/components/providers/TodayProvider";
import { ToastProvider } from "@/components/ui/Toast";
import { appInfoOf, isAppUserAgent } from "@/lib/app-client";
import { isPcBrowser } from "@/lib/app-install";
import { isInternalAccount } from "@/lib/server/admin";
import { getTodayData, toProfileView } from "@/lib/server/feed";
import { requireOnboarded } from "@/lib/server/session";
import { updateNewsFor } from "@/lib/server/update-news";
import { recordVisit, usedApp } from "@/lib/server/visits";

// 로그인해야 보이는 화면은 사람마다 내용이 달라서 검색에 노출하지 않는다.
export const metadata: Metadata = { robots: { index: false, follow: false } };

// 로그인한 화면 전체를 감싼다. 플레이어(<audio>)와 아래 메뉴 위의 듣기 막대(플레이어 위젯)가 여기 있어서 어느 화면으로 옮겨도 재생과 플레이어가 이어진다.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireOnboarded();
  const ua = (await headers()).get("user-agent");
  // DAU·MAU용 접속 기록(웹·iOS·Android). 화면을 늦추지 않게 응답을 보낸 뒤에 쓴다. after 안에서는 headers()를 못 읽어 먼저 읽는다
  const platform = appInfoOf(ua)?.platform ?? "web";
  if (!profile.demo) after(() => recordVisit(profile.id, platform));
  const inApp = isAppUserAgent(ua);
  // 운영 배포의 PC 브라우저는 듣기를 누르면 앱 받기로(2026-12-26, components/app-install/PcListenGate.tsx). 관리자도 같다
  const pcListenGate = process.env.VERCEL_ENV === "production" && isPcBrowser(ua);
  // 앱을 연 적 있는 회원은 웹에서 앱 받기 안내를 보지 않는다(lib/app-install.ts). 오늘 데이터와 같이 읽는다
  const [today, usesApp, updateNews] = await Promise.all([getTodayData(profile), inApp ? true : usedApp(profile.id), updateNewsFor(profile)]);
  const view = { ...toProfileView(profile), usesApp };
  // 앱(User-Agent에 MaengoApp/)은 플레이어를 열면 화면을 꽉 채운다(2026-10-19 사용자 결정, inApp). 서버에서 정해야 첫 그림이 서버 HTML과 같다
  return (
    <ProfileProvider profile={view}>
      {/* key를 주지 않는다: 피드가 바뀌어도 플레이어를 새로 만들지 않게(TodayProvider가 안에서 합친다) */}
      <TodayProvider initial={today}>
        {/* 되돌리기 알림(빼기·비우기 뒤)은 화면 하나에 하나만 뜬다 */}
        <ToastProvider>
          <PlayerProvider profile={view}>
          {/* 앵커 브리핑 짝 플레이어: 오늘 플레이어가 '앵커 브리핑 / 오늘 소식' 두 쪽을 듣는다(2026-12-06) */}
          <AnchorProvider>
            {children}
            {/* 기존 회원에게 한 번 '업데이트 소식'(2026-12-26). 앱을 열 때 묻는 것들이 보고 쉬게 그보다 앞에 둔다 */}
            <UpdateNews due={updateNews} />
            <ListenWidget inApp={inApp} />
            {/* 기사에서 못 보고 넘어간 내 맞춤 정보 질문을 다음 화면 아래쪽에 한 번(2026-11-11) */}
            <ContextToastHost />
            {/* 휴대폰 웹에서 화면이 꺼져 브리핑 듣기가 멈췄을 때 앱을 한 번 권한다 */}
            {!inApp && <ListenAppNudge />}
            {pcListenGate && <PcListenGate />}
            {/* 웹 회원에게 다음 날 돌아왔을 때·브리핑을 다 들었을 때 앱을 한 번 권한다(모든 권유 합쳐 하루 한 번, 2026-11-11) */}
            {!inApp && <WebAppNudges pushEnabled={profile.pushEnabled} />}
            {/* 앱에서 알림을 안 켠 회원에게 오늘 화면에서 한 번 묻는다(1.3.1 안드로이드는 권한 버그로 못 켰다, 2026-11-11).
                알림을 켠 계정이어도 이 휴대폰이 등록되지 않았으면 다시 켜기를 묻는다(2026-12-04) */}
            {inApp && <AppPushOffer pushOn={profile.pushEnabled} />}
            {/* 글 하나 듣기의 잠금 화면 버튼·속도·목소리(화면을 옮겨도 이어지는 소리, lib/player/item-audio.ts) */}
            <ItemAudioHost />
            {/* 1분 긴급 브리핑: 장중 급변이 있던 날 오늘 화면 아래쪽에 토스트로 한 번, 바로 듣기(2026-12-09, components/app/UrgentToast.tsx) */}
            <UrgentToast />
            {/* 핫부스터: 구독한 적 없는 Free에게 뜬 까닭에 맞춘 '2시간 동안 67% 할인' 팝업 한 번(2026-12-01, lib/server/booster.ts) */}
            {profile.plan === "free" && <BoosterPopup />}
            {/* 처음 온 회원의 기능 안내: 오늘 → 소식 → 설정으로 화면을 옮겨 가며 이어진다(오늘 화면이 시작한다) */}
            <TourHost pushOn={profile.pushEnabled} />
            {/* Premium 혜택 보기 안내 카드(결제 직후 고마워요 → 리포트 → 이슈 분석 → 브리핑 듣기, lib/premium-tour.ts) */}
            <PremiumTour />
          </AnchorProvider>
          </PlayerProvider>
        </ToastProvider>
        <AppPushSync enabled={profile.pushEnabled} />
        <AppWidgetSync />
        {/* Apple 검색 광고로 설치한 사람이 체험·결제했는지 RevenueCat에서 보이게(iOS 앱만) */}
        <AppAdAttribution />
        {/* 분석용 사용자 ID는 회원 id의 해시만 보낸다(이메일·이름은 보내지 않는다) */}
        <AnalyticsSession uid={createHash("sha256").update(`maengo:${profile.id}`).digest("hex").slice(0, 24)} plan={profile.plan} internal={isInternalAccount(profile)} />
      </TodayProvider>
    </ProfileProvider>
  );
}

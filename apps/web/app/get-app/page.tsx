import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { BriefingPeek } from "@/components/app-install/BriefingPeek";
import { IconExternal } from "@/components/icons";
import { MangoIcon } from "@/components/MangoIcon";
import { ProviderMark } from "@/components/ui/ProviderMark";
import { withBase } from "@/lib/base-path";
import { mobileOsOf, storeHref } from "@/lib/app-install";
import { getAppHeadline } from "@/lib/briefing-peek";
import { latestPeek } from "@/lib/server/briefing-peek";
import { currentProfile } from "@/lib/server/session";
import { pageMetadata, PLAY_STORE_URL } from "@/lib/site";

// 앱 받기(2026-11-12 사용자 '앱에서 알림 받는 게 메인이어야 해, PC 웹에서 접속하면 다 앱 다운로드로 돌리자').
// PC 브라우저로 로그인·오늘·보관함 같은 앱 화면을 열면 proxy.ts가 여기로 보낸다(관리자는 예외).
// 휴대폰 카메라로 QR을 찍으면 /go/app?from=qr_get → 그 휴대폰의 스토어. 소개·1분 요약·공유 글·약관은 PC에서도 그대로 읽는다
// 스토어 버튼도 앱 받기(/go/app?to=…)를 거쳐 센다(2026-12-09, lib/channels.ts)
// 2026-11-23: PC에서도 웹으로 가입하고, 가입을 마치면 여기로 온다(?from=signup, 둘러보기에서 체험을 누르고 왔으면 ?from=trial, app/actions.ts).
// 그때는 '가입했어요'로 맞이하고, 앱에서 같은 계정으로 로그인하면 그대로 이어진다고 알린다.
// 2026-12-10 가입 흐름 점검: 휴대폰으로 열어도(소개·글의 링크, 스토어로 가는 길) '휴대폰 카메라로 찍어 주세요' QR이 떴다 → 휴대폰이면 QR 대신 그 휴대폰 스토어 버튼 하나.
// 2026-12-29: 가입 페이지(/join)에서 '네, 알려주세요'로 가입하고 오면 ?from=alert. 받기로 한 알림이 앱에서 온다고 이어 말하고, 휴대폰이면 '오늘 브리핑 먼저 보기'도 둔다
// 관심 분야를 고르지 않게 된(11-29) 뒤에도 남아 있던 '관심 분야 소식과 맞춤 인사이트'·'고른 관심 분야가 이어져요'도 뺐다
// 2026-12-30 사용자 'get app 디자인도 개편하자 시안만들어줘' → 시안 3개 → '3안으로 하자'('앱 화면 먼저'), '상승 하락률이랑 밤사이 미국 증시 오늘 움직일 포인트 이런것도 보여지게해야해. 중요해':
// 설명 목록 세 줄을 빼고 그날 출근길 브리핑이 담긴 휴대폰(components/app-install/BriefingPeek.tsx)을 크게. 받을 때 할 일은 '같은 계정으로 로그인' 한 줄만.
// PC에서는 12-10~12-29에 Google Play 단추가 6번, QR이 1번 쓰여 'Google Play에서 설치'를 큰 단추로(플레이 웹에서 휴대폰에 바로 설치할 수 있다)

// 내용이 짧고 사이트맵에도 없는 안내 페이지라 색인하지 않는다(robots.txt로 막지 않고 noindex, 링크는 따라가게, 2026-12-01 SEO 점검)
export const metadata: Metadata = pageMetadata({
  title: "맹고 앱 받기",
  description: "맹고는 앱에서 출근길·퇴근길 알림으로 AI 앵커 경제 브리핑을 받아요. 휴대폰 카메라로 QR을 찍어 앱을 받아 주세요.",
  path: "/get-app",
  noindex: true,
});

type Props = { searchParams: Promise<{ from?: string }> };

const PROVIDER = { google: "Google", apple: "Apple" } as const;

export default async function GetAppPage({ searchParams }: Props) {
  const [{ from }, head, peek, profile] = await Promise.all([searchParams, headers(), latestPeek(), currentProfile().catch(() => null)]);
  const alert = from === "alert";
  const trial = from === "trial";
  const joined = alert || from === "signup" || trial;
  // 휴대폰이면 그 휴대폰 스토어 버튼 하나(안드로이드인데 Play 주소가 없으면 PC처럼)
  const os = mobileOsOf(head.get("user-agent"));
  const phone = os === "ios" || (os === "android" && !!PLAY_STORE_URL) ? os : null;
  const spot = alert ? "join" : "get";
  const [first, second] = getAppHeadline(joined, peek.date);
  const member = joined || !!profile;
  // 앱에서 다른 계정으로 들어가면 새 회원이 된다. 어느 계정으로 가입했는지 그대로 말한다
  const account = member && (
    <p className="flex items-center justify-center gap-2 break-keep text-[14.5px] font-semibold tracking-[-0.02em] text-sub lg:justify-start lg:text-[16px]">
      {profile && <ProviderMark provider={profile.provider} className="size-[18px] shrink-0" />}
      <span>
        앱에서 {profile ? `같은 ${PROVIDER[profile.provider]} 계정` : "같은 계정"}으로 로그인{trial ? "하면 무료 체험을 시작해요" : "하세요"}
      </span>
    </p>
  );

  return (
    <main className="min-h-dvh overflow-x-clip bg-paper lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-12 lg:px-14 xl:mx-auto xl:max-w-[1440px]">
      <div className="px-6 pt-3 lg:flex lg:min-h-dvh lg:flex-col lg:px-0 lg:py-10">
        <div className="flex items-center justify-between gap-4">
          <Link href="/" aria-label="맹고 소개 보기" className="inline-flex min-h-11 items-center gap-2 text-[20px] font-extrabold tracking-[-0.035em] text-ink no-underline lg:text-[23px]">
            <MangoIcon className="size-7 lg:size-[34px]" />
            맹고
          </Link>
          {/* 아래 막대에 두면 휴대폰 첫 화면에서 상승·하락 비율이 가린다 */}
          {phone && member && (
            <Link href="/today" className="inline-flex min-h-11 items-center text-[14.5px] font-bold tracking-[-0.02em] text-sub underline underline-offset-[5px]">
              웹에서 먼저 보기
            </Link>
          )}
        </div>
        <div className="lg:my-auto lg:py-8">
          <h1 className="mt-1.5 break-keep text-[clamp(25px,8vw,31px)] font-black leading-[1.4] tracking-[-0.055em] lg:mt-0 lg:text-[36px] lg:leading-[1.38] lg:tracking-[-0.06em] xl:text-[45px]">
            {first}
            <br />
            <span className="insight-mark whitespace-nowrap">{second}</span>
          </h1>
          {!phone && (
            <div className="mt-8 flex flex-wrap items-center gap-x-7 gap-y-6 lg:mt-10">
              {/* eslint-disable-next-line @next/next/no-img-element -- 작은 SVG QR(public/qr/app-get.svg) */}
              <img src={withBase("/qr/app-get.svg")} width={204} height={204} alt="맹고 앱 받기 QR 코드" className="keep-light shrink-0 rounded-xl bg-white dark:p-2 lg:size-[180px] xl:size-[204px]" />
              <div className="flex w-[226px] flex-col items-start">
                <p className="text-[19px] font-extrabold leading-[1.42] tracking-[-0.04em] xl:text-[21px]">
                  휴대폰 카메라로
                  <br />
                  찍어 주세요
                </p>
                {PLAY_STORE_URL && (
                  <a href={storeHref(spot, "android")} target="_blank" rel="noopener" className="btn mt-5 min-h-[54px] w-full px-5 text-[17px] font-extrabold tracking-[-0.025em] no-underline">
                    Google Play에서 설치
                  </a>
                )}
                <a href={storeHref(spot, "ios")} target="_blank" rel="noopener" className="mt-1 flex min-h-11 items-center text-[15px] font-bold tracking-[-0.02em] text-sub underline underline-offset-[5px]">
                  App Store에서 보기
                </a>
              </div>
            </div>
          )}
          {!phone && account && <div className="mt-7 flex justify-start lg:mt-8">{account}</div>}
        </div>
      </div>

      <div className="mt-5 pb-8 lg:mt-0 lg:py-8">
        <BriefingPeek peek={peek} />
      </div>

      {phone && (
        // 내려 읽어도 받기 단추가 늘 아래에 있다
        <div className="sticky bottom-0 z-10 bg-paper px-5 pb-[max(10px,env(safe-area-inset-bottom))] pt-1.5 before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-8 before:bg-linear-to-t before:from-paper before:to-transparent">
          <a href={storeHref(spot, phone)} target="_blank" rel="noopener" className="btn mx-auto min-h-[58px] w-full max-w-[420px] gap-1.5 px-6 text-[18px] font-extrabold tracking-[-0.025em] no-underline">
            {phone === "ios" ? "App Store에서 받기" : "Google Play에서 받기"}
            <IconExternal className="size-4" />
          </a>
          {account && <div className="pb-1 pt-2.5">{account}</div>}
        </div>
      )}
    </main>
  );
}

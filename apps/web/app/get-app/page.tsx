import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { IconExternal } from "@/components/icons";
import { MangoIcon } from "@/components/MangoIcon";
import { withBase } from "@/lib/base-path";
import { mobileOsOf, storeHref } from "@/lib/app-install";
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

// 내용이 짧고 사이트맵에도 없는 안내 페이지라 색인하지 않는다(robots.txt로 막지 않고 noindex, 링크는 따라가게, 2026-12-01 SEO 점검)
export const metadata: Metadata = pageMetadata({
  title: "맹고 앱 받기",
  description: "맹고는 앱에서 출근길·퇴근길 알림으로 AI 앵커 경제 브리핑을 받아요. 휴대폰 카메라로 QR을 찍어 앱을 받아 주세요.",
  path: "/get-app",
  noindex: true,
});

const ALERT_POINTS = ["지난밤 미국 증시와 주요 이슈를 알려 드려요", "알림을 누르면 AI 앵커가 바로 브리핑해요", "화면을 꺼도 이어서 들어요"];
const POINTS = ["AI 앵커가 오늘 경제 핵심을 브리핑해요", "출근길·퇴근길에 알림으로 브리핑이 와요", "화면을 꺼도 이어서 들어요"];

type Props = { searchParams: Promise<{ from?: string }> };

export default async function GetAppPage({ searchParams }: Props) {
  const { from } = await searchParams;
  const alert = from === "alert";
  const joined = alert || from === "signup" || from === "trial";
  // 휴대폰이면 그 휴대폰 스토어 버튼 하나(안드로이드인데 Play 주소가 없으면 PC처럼)
  const os = mobileOsOf((await headers()).get("user-agent"));
  const phone = os === "ios" || (os === "android" && !!PLAY_STORE_URL) ? os : null;
  return (
    <main className="flex min-h-dvh items-center justify-center bg-paper px-5 py-12">
      <div className="w-full max-w-[720px]">
        <div className="flex flex-col items-center gap-10 md:flex-row md:items-center md:gap-14">
          <div className="flex-1 text-center md:text-left">
            {/* 제목 위 맹고 캐릭터 자리에 새 앱 아이콘 (2026-11-26 사용자: 캐릭터 자리에 새 앱 아이콘) */}
            <MangoIcon className="mx-auto size-16 md:mx-0" />
            <h1 className="mt-4 text-[30px] font-bold leading-[1.25] tracking-[-0.04em] md:text-[38px]">
              {joined ? "가입했어요!" : "맹고는"}
              <br />
              {alert ? "알림은 앱으로 보내 드려요" : joined ? "이제 앱에서 받아요" : "앱에서 받아요"}
            </h1>
            <ul className="mt-5 flex flex-col gap-2 text-[16px] font-semibold text-ink">
              {(alert ? ALERT_POINTS : POINTS).map((p) => (
                <li key={p} className="flex items-start justify-center gap-2 md:justify-start">
                  <span aria-hidden="true" className="mt-[9px] size-1.5 shrink-0 rounded-full bg-mango-deep" />
                  {p}
                </li>
              ))}
            </ul>
            <p className="mt-5 text-[14px] font-medium leading-relaxed text-sub">
              {joined
                ? "앱에서 방금 가입한 계정(구글·애플)으로 로그인하면 그대로 이어져요."
                : "이미 가입했다면 앱에서 같은 계정(구글·애플)으로 로그인하면 그대로 이어져요."}
              {from === "trial" && " Premium 무료 체험도 앱에서 바로 시작해요."}
            </p>
          </div>

          {phone ? (
            <div className="flex w-full max-w-[360px] shrink-0 flex-col items-center">
              <a href={storeHref(alert ? "join" : "get", phone)} target="_blank" rel="noopener" className="btn btn-ink min-h-14 w-full gap-1.5 px-6 text-[17px] no-underline">
                {phone === "ios" ? "App Store에서 받기" : "Google Play에서 받기"}
                <IconExternal className="size-4" />
              </a>
              {alert ? (
                <Link href="/today" className="mt-2 flex min-h-11 items-center px-2 text-[15px] font-bold text-sub underline underline-offset-[5px]">
                  오늘 브리핑 먼저 보기
                </Link>
              ) : (
                <p className="mt-3 text-[13px] font-medium text-sub">무료로 시작해요</p>
              )}
            </div>
          ) : (
            <div className="flex shrink-0 flex-col items-center">
              <div className="rounded-[28px] bg-snow p-5">
                {/* eslint-disable-next-line @next/next/no-img-element -- 작은 SVG QR(public/qr/app-get.svg) */}
                <img src={withBase("/qr/app-get.svg")} width={200} height={200} alt="맹고 앱 받기 QR 코드" className="keep-light rounded-xl bg-white p-2" />
              </div>
              <p className="mt-3 text-[14px] font-bold">휴대폰 카메라로 찍어 주세요</p>
              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <a href={storeHref(alert ? "join" : "get", "ios")} target="_blank" rel="noopener" className="btn btn-ink min-h-12 gap-1.5 px-5 text-[15px] no-underline">
                  App Store
                  <IconExternal className="size-3.5" />
                </a>
                {PLAY_STORE_URL && (
                  <a href={storeHref(alert ? "join" : "get", "android")} target="_blank" rel="noopener" className="btn btn-ghost min-h-12 gap-1.5 px-5 text-[15px] no-underline">
                    Google Play
                    <IconExternal className="size-3.5" />
                  </a>
                )}
              </div>
            </div>
          )}
        </div>
        <p className="mt-12 text-center text-[13px] font-medium text-sub">
          <Link href="/" className="underline underline-offset-4">
            맹고 소개 보기
          </Link>
        </p>
      </div>
    </main>
  );
}

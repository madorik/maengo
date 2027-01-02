import type { Metadata } from "next";
import { headers } from "next/headers";
import { isInAppBrowser, mobileOsOf } from "@/lib/app-install";
import { youtubeInterestsEnabled } from "@/lib/server/youtube-interests";
import { LoginView, type LoginLook } from "./LoginView";

export const metadata: Metadata = { title: "로그인", robots: { index: false, follow: true } };

type Props = { searchParams: Promise<{ error?: string; deleted?: string }> };

/** 처음 사진은 열 때마다 여자·남자 앵커 중 하나(2026-12-06 사용자 'A, B 사진 랜덤으로'). 서버에서 고르니 화면 그리기가 어긋나지 않는다 */
const LOOKS: LoginLook[] = ["female", "male"];
const pickLook = () => LOOKS[Math.floor(Math.random() * LOOKS.length)]!;

// 로그인: 앵커 사진, 로고와 대표 문장, 앵커 브리핑 들어 보기, 버튼, 맨 아래 약관 동의(소개는 / 페이지가 한다). 화면은 LoginView
export default async function LoginPage({ searchParams }: Props) {
  const [{ error, deleted }, head] = await Promise.all([searchParams, headers()]);
  const ua = head.get("user-agent");
  return (
    <LoginView
      initial={pickLook()}
      error={Boolean(error)}
      deleted={Boolean(deleted)}
      youtube={youtubeInterestsEnabled()}
      os={mobileOsOf(ua)}
      inApp={isInAppBrowser(ua)}
    />
  );
}

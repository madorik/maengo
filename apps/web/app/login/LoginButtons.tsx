"use client";

import { useState, useSyncExternalStore } from "react";
import { useFormStatus } from "react-dom";
import { ProviderMark } from "@/components/ui/ProviderMark";
import { track } from "@/lib/analytics";
import { isAppUserAgent } from "@/lib/app-client";

type Provider = "google" | "apple";
/** 버튼이 놓이는 바탕: light는 바탕색 위(검정 버튼), dark는 어두운 사진 위(흰 버튼) */
export type LoginTone = "light" | "dark";
const noSubscribe = () => () => {};

/**
 * 구글·애플 로그인 버튼. 브라우저는 서버 액션(signIn)으로 넘어가고,
 * 앱은 구글이 웹뷰 로그인을 막아서 시스템 브라우저로 로그인한 뒤 돌아온다(lib/native/auth.ts).
 * 로컬 개발용 데모 계정 버튼은 2026-12-06 사용자 '데모 로그인은 빼'로 없앴다.
 * anchor는 로그인 화면에 나온 앵커 사진(여자·남자, 2026-12-06 둘 중 무작위)으로, 로그인 시작 기록에 kind로 같이 남겨(GA4에 이미 넘어가는 값) 어느 쪽이 더 누르게 하는지 본다
 * 가입 페이지(app/join, 2026-12-29)도 이 버튼을 쓴다: where로 자리를 남긴다. 두 화면 모두 다른 앱 안 브라우저의 iPhone은 Apple을 위에(appleFirst),
 * 안드로이드는 구글을 Chrome으로 열어 로그인한다(intercept가 true면 이 버튼은 폼을 보내지 않는다)
 */
export function LoginButtons({
  youtube = false,
  tone = "light",
  anchor,
  where,
  appleFirst = false,
  intercept,
  onStart,
}: {
  /** 구글 로그인 때 유튜브 구독으로 관심사 찾기(YOUTUBE_INTERESTS=1) */
  youtube?: boolean;
  tone?: LoginTone;
  anchor?: "female" | "male";
  /** 로그인 화면이 아닌 자리의 이름(GA4 where) */
  where?: string;
  /** Apple 버튼을 위에(세로로 놓는 flex 안에서) */
  appleFirst?: boolean;
  /** 다른 길로 로그인을 시작했으면 true(폼을 보내지 않는다) */
  intercept?: (provider: Provider) => boolean;
  /** 로그인을 누른 순간(로그인 화면의 앵커 샘플 소리를 멈춘다) */
  onStart?: () => void;
}) {
  const { pending, data } = useFormStatus();
  const inApp = useSyncExternalStore(noSubscribe, () => isAppUserAgent(navigator.userAgent), () => false);
  const [appBusy, setAppBusy] = useState<Provider | null>(null);
  const [appError, setAppError] = useState(false);
  const busy = (p: string) => (pending && data?.get("provider") === p) || appBusy === p;
  const dark = tone === "dark";
  // 어두운 사진 위에서는 흰 버튼(남색 글자)
  const btnClass = dark ? "btn btn-login w-full [--btn-face:#FFFFFF] [--btn-text:#1F2340]" : "btn btn-ink btn-login w-full";

  const appLogin = async (provider: Provider) => {
    setAppBusy(provider);
    setAppError(false);
    const { appSignIn } = await import("@/lib/native/auth");
    const result = await appSignIn(provider);
    // 성공하면 화면이 /auth/callback으로 넘어간다. 닫았거나 실패하면 버튼을 되살린다
    if (result === "ok") return;
    setAppBusy(null);
    setAppError(result === "error");
  };
  // 앱이면 폼을 보내지 않고 앱 로그인을 연다
  const appProps = (provider: Provider) =>
    inApp
      ? { type: "button" as const, onClick: () => (onStart?.(), track("login_start", { provider, kind: anchor, where }), void appLogin(provider)) }
      : {
          type: "submit" as const,
          onClick: (e: React.MouseEvent) => {
            onStart?.();
            track("login_start", { provider, kind: anchor, where });
            if (intercept?.(provider)) e.preventDefault();
          },
        };

  return (
    <>
      {appError && (
        <p role="alert" className={`text-center text-[14px] font-bold ${dark ? "text-[#FF9AA0]" : "text-cherry"}`}>
          로그인을 마치지 못했어요. 다시 눌러 주세요.
        </p>
      )}
      <button
        {...appProps("google")}
        name="provider"
        value="google"
        disabled={pending || appBusy !== null}
        // Apple 버튼과 같은 색(라이트는 검정, 다크는 밝은 바탕). 흰 바탕 버튼은 화면에 묻혀 잘 안 보였다(2026-10-29).
        // 구글 브랜드 가이드의 어두운 버튼(#131314 + 컬러 G)·밝은 버튼과 같은 꼴이다
        className={btnClass}
      >
        <ProviderMark provider="google" />
        {busy("google") ? "들어가는 중" : "Google로 계속하기"}
      </button>
      {youtube && <p className={`-mt-1 text-center text-[13px] font-medium ${dark ? "text-white/70" : "text-sub"}`}>유튜브 구독으로 관심사를 바로 찾아 드려요</p>}
      <button
        {...appProps("apple")}
        name="provider"
        value="apple"
        disabled={pending || appBusy !== null}
        className={appleFirst ? `${btnClass} order-first` : btnClass}
      >
        <ProviderMark provider="apple" />
        {busy("apple") ? "들어가는 중" : "Apple로 계속하기"}
      </button>
    </>
  );
}

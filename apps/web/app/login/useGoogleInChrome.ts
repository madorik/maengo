import { useEffect, useRef, type RefObject } from "react";
import { chromeIntentHref, type MobileOs } from "@/lib/app-install";

/** Chrome으로 넘어온 주소의 표시: 열리면 구글 로그인을 바로 이어 간다 */
const GO = "go";
/** Chrome이 안 열리면 이만큼 뒤 이 브라우저에서 그대로 로그인한다 */
const CHROME_WAIT_MS = 1800;

/**
 * 안드로이드의 네이버·카카오톡·스레드 안 브라우저: 구글이 로그인을 막을 수 있어(disallowed_useragent) 같은 화면을 Chrome으로 열어 이어 간다.
 * 가입 페이지(/join, 2026-12-29)에만 있어서, 소개 페이지나 공유 글에서 로그인 화면(/login)으로 온 사람은 구글 버튼을 눌러도 못 들어올 수 있었다(2027-01-02 점검) → 두 화면이 같이 쓴다.
 * 돌려준 함수를 LoginButtons의 intercept에 준다(true면 폼을 보내지 않는다). before는 로그인을 보내기 바로 앞에 할 일
 */
export function useGoogleInChrome({ form, os, inApp, before }: { form: RefObject<HTMLFormElement | null>; os: MobileOs | null; inApp: boolean; before?: () => void }) {
  const submit = useRef(() => {});
  useEffect(() => {
    submit.current = () => {
      before?.();
      form.current?.requestSubmit(form.current.querySelector<HTMLButtonElement>('button[value="google"]'));
    };
  });

  // Chrome으로 넘어왔으면 구글 로그인을 이어 간다. 뒤로 돌아왔을 때 되풀이하지 않게 표시를 먼저 지운다
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get(GO) !== "google") return;
    url.searchParams.delete(GO);
    window.history.replaceState(window.history.state, "", url.pathname + url.search);
    submit.current();
  }, []);

  return (provider: "google" | "apple"): boolean => {
    if (provider !== "google" || os !== "android" || !inApp) return false;
    const url = new URL(window.location.href);
    url.searchParams.set(GO, "google");
    url.searchParams.delete("error");
    url.hash = "";
    window.location.href = chromeIntentHref(url.href);
    window.setTimeout(() => {
      if (document.visibilityState === "visible") submit.current();
    }, CHROME_WAIT_MS);
    return true;
  };
}

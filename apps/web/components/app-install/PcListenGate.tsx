"use client";

import { useEffect } from "react";
import { track } from "@/lib/analytics";
import { installHref } from "@/lib/app-install";

/** GA4 app_install_click·운영 DB app_link_clicks의 자리 이름 */
const WHERE = "pc_listen";

/**
 * PC 웹에서 듣기를 누르면 앱 받기로(2026-12-26 사용자 'pc 에서 브리핑 듣기 같은걸 하면 앱 다운로드 페이지로 이동시켜줘').
 * PC 브라우저는 앱 화면 대부분이 앱 받기로 넘어가지만(proxy.ts), 관리자와 proxy를 거치지 않는 결제 페이지(/premium)에선 듣기 막대가 보였다.
 * 듣기 입구가 앵커 브리핑·오늘 소식·글 하나·딥리서치·1분 긴급 브리핑·목소리 미리 듣기로 여럿이라, 소리를 트는 곳(HTMLMediaElement.play) 하나에서 막는다.
 * 페이지를 한 번이라도 누른 뒤의 재생이면 앱 받기(/go/app → PC는 /get-app)로 가고, 누르기 전 저절로 트는 것은 브라우저 자동 재생 막힘처럼 거절만 한다.
 * 앱 화면 틀((app)/layout.tsx)에서 운영 배포의 PC 브라우저에만 붙는다(로컬·미리보기 배포에선 그대로 들린다). 소개·로그인 화면의 앵커 샘플은 이 틀 밖이라 그대로 들린다
 */
export function PcListenGate() {
  useEffect(() => {
    const proto = HTMLMediaElement.prototype;
    const original = proto.play;
    let leaving = false;
    proto.play = function () {
      const touched = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive ?? true;
      if (!touched) return Promise.reject(new DOMException("PC 웹에서는 앱에서 들어요", "NotAllowedError"));
      if (!leaving) {
        leaving = true;
        track("app_install_click", { where: WHERE });
        window.location.assign(new URL(installHref(WHERE), window.location.origin).href);
      }
      // 페이지가 넘어갈 때까지 오류 표시가 뜨지 않게 끝나지 않는 약속을 돌려준다
      return new Promise<void>(() => {});
    };
    return () => {
      proto.play = original;
    };
  }, []);
  return null;
}

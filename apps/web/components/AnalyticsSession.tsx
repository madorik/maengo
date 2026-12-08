"use client";

import { useEffect } from "react";
import { markInternalDevice, platformOf, screenOf, track } from "@/lib/analytics";
import { stripBase } from "@/lib/base-path";
import { requestPlayerExpand } from "@/lib/float-dock";
import { setProgram } from "@/lib/player/program";
import { isPushFrom, sendPushOpen } from "@/lib/push-open";

/**
 * 로그인한 화면에서 한 번: GA4 사용자 ID(회원 id의 해시, 서버가 만든다)·플랜·플랫폼을 알리고,
 * 알림을 눌러 들어왔으면(?from=push) push_open을, 홈 화면 위젯을 눌러 들어왔으면(?from=widget) widget_open을 남긴다. (app) 레이아웃에 있다.
 * 주소로 세는 건 페이지를 새로 열 때(웹 알림)뿐이고, 앱은 화면을 다시 불러오지 않고 옮기며 lib/native/shell.ts가 센다
 */
export function AnalyticsSession({ uid, plan, internal = false }: { uid: string; plan: string; internal?: boolean }) {
  useEffect(() => {
    // 웹 알림으로 연 페이지도 접어 둔 플레이어를 막대로 펼친다(2026-11-26 사용자, lib/float-dock.ts). 내부 계정도 같게
    // 출퇴근 알림으로 들어오면 플레이어는 앵커 브리핑 쪽으로(2026-12-06 사용자 '브리핑 도착 알림 받고 들어온 사람은 앵커 브리핑으로', lib/player/program.ts)
    if (new URLSearchParams(location.search).get("from") === "push") {
      setProgram("anchor");
      requestPlayerExpand();
    }
    // 알림을 눌러 연 페이지는 DB에도 남긴다(관리자 통계, 2026-12-03, lib/push-open.ts). 내부 계정도 보내고 집계에서 뺀다(internal_users)
    if (isPushFrom(new URLSearchParams(location.search).get("from"))) sendPushOpen(stripBase(location.pathname) + location.search);
    // 관리자·회사·데모 계정이면 이 기기를 내부 기기로 표시하고 보내지 않는다(다음부터는 GTM도 안 싣는다, components/Analytics.tsx)
    if (internal) return markInternalDevice();
    track("identify", { user_id: uid, plan, platform: platformOf(navigator.userAgent) });
    const from = new URLSearchParams(location.search).get("from");
    if (from === "push") track("push_open");
    if (from === "widget") track("widget_open");
  }, [uid, plan, internal]);

  // 결제 페이지(/premium)로 가는 링크를 누르면 어디서 갔는지 남긴다(2026-12-08). 링크에 ?from=이 있으면 그것, 없으면 지금 화면 이름(today·report…).
  // 잠금·권유 링크마다 from을 붙여 두었다(components 곳곳). 결제 페이지 안에서 누른 것은 세지 않는다
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href]");
      if (!(a instanceof HTMLAnchorElement)) return;
      const to = new URL(a.href, location.href);
      const here = stripBase(location.pathname);
      if (to.origin !== location.origin || stripBase(to.pathname) !== "/premium" || here.startsWith("/premium")) return;
      track("upsell_click", { where: to.searchParams.get("from") ?? screenOf(here) });
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  return null;
}

"use client";

import { useSyncExternalStore } from "react";
import { AppQr } from "@/components/app-install/AppQr";
import { useProfile } from "@/components/providers/ProfileProvider";
import { isAppUserAgent } from "@/lib/app-client";
import { ALERT_YES } from "@/lib/alert-ask";
import { isMobileWeb, SAME_ACCOUNT } from "@/lib/app-install";
import { AppOpenLink } from "@/components/app-install/AppOpenLink";

// 리포트 맨 아래(2026-11-11 사용자: 알림을 계속 보내야 해서 앱으로): 웹에서 리포트를 끝까지 본 회원에게 다음 리포트는 앱 알림으로.
// 휴대폰 웹은 '알림 받기'(스토어로), PC는 휴대폰으로 찍을 QR. 앱 안·앱을 연 적 있는 회원에겐 안 보인다. 늘 있는 자리라 하루 한 번 셈에 넣지 않는다
// 2026-11-25 6안: 테두리 상자 대신 회색 둥근 면, 알림 받기는 검정이 아니라 주황 알약(주 행동).
// 2026-12-04 사용자 '박스랑 회색 안좋아해': 회색 면 없이 위 선 하나로 나눈다
// 2026-12-19 점검: 권유는 묻고 답하기로('…알려 드릴까요?' + '네, 알려주세요', 12-02·12-28 사용자 결정)

const noSubscribe = () => () => {};

export function ReportAppHint() {
  const { usesApp } = useProfile();
  const where = useSyncExternalStore(noSubscribe, () => (isAppUserAgent(navigator.userAgent) ? "app" : isMobileWeb() ? "mobile" : "pc"), () => "app");
  if (usesApp || where === "app") return null;
  return (
    <section aria-label="다음 일정 알림" className="flex items-center gap-3 border-t border-line pt-4">
      {where === "pc" && <AppQr spot="side" size={72} />}
      <div className="min-w-0 flex-1">
        <p className="text-[16px] font-extrabold leading-snug tracking-[-0.03em]">다음 주 경제 일정, 월요일 아침에 알려 드릴까요?</p>
        <p className="mt-1 text-[13px] font-medium leading-snug text-sub">{where === "pc" ? "휴대폰 카메라로 찍으면 맹고 앱을 받아요" : SAME_ACCOUNT}</p>
      </div>
      {where === "mobile" && (
        <AppOpenLink where="report_end" className="btn min-h-11 shrink-0 px-4 text-[14px]">
          {ALERT_YES}
        </AppOpenLink>
      )}
    </section>
  );
}

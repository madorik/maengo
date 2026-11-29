"use client";

import { useState } from "react";
import { IconShare } from "@/components/icons";
import { track } from "@/lib/analytics";
import { canShareToApps, copyText, shareToApps } from "@/lib/native/share";

/**
 * 설정 > 앱 정보 > 앱 공유하기(2026-11-29 사용자: '설정에 앱 공유하기 기능도 추가해줘').
 * 누르면 기기 공유 창(앱은 네이티브, 웹은 navigator.share. 카카오톡·문자 등)으로 소개 한 줄과 앱 받기 주소를 보낸다. 공유 창이 없으면 같은 글을 복사한다.
 * 주소는 기기를 보고 App Store·Google Play로 보내는 /go/app?from=share(PC면 앱 받기 화면, 출처 'share'가 로그·Play 획득 보고서에 남는다).
 * 소개 글은 앱 이름 없이(받는 사람은 이름을 모른다, 2026-11-24 사용자 '그냥 뉴스 핵심 요약 앱이고 맞춤 인사이트 주는 앱이라고만'), 2026-11-29부터 '경제 핵심 요약 앱'(경제·부동산만 다루게 되어)
 */
const SHARE_TITLE = "경제 핵심 요약 앱";
const SHARE_LINE = "출퇴근길에 경제·부동산 뉴스 핵심만 요약해 들려주고, 그 소식이 나한테 어떤 영향인지까지 짚어 주는 앱이에요.";

export function ShareApp({ url }: { url: string }) {
  const [note, setNote] = useState("");
  const share = async () => {
    setNote("");
    const text = `${SHARE_LINE}\n${url}`;
    if (canShareToApps()) {
      const r = await shareToApps({ title: SHARE_TITLE, text });
      if (r === "shared") track("share", { action: "app", place: "settings" });
      if (r !== "failed") return;
    }
    if (await copyText(text)) {
      track("share", { action: "app_copy", place: "settings" });
      setNote("소개 글과 링크를 복사했어요. 원하는 곳에 붙여 넣어 주세요.");
    } else setNote("공유하지 못했어요. 잠시 뒤 다시 눌러 주세요.");
  };
  return (
    <div>
      <button type="button" onClick={share} className="flex min-h-12 w-full items-center justify-between gap-3 text-left font-bold text-ink hover:underline">
        앱 공유하기
        <IconShare className="size-4 text-sub" />
      </button>
      <p aria-live="polite" className="pb-3 text-[13px] font-semibold text-sub empty:hidden">
        {note}
      </p>
    </div>
  );
}

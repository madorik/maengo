"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { BRIEFING_TIMES, notifyTimeLabel } from "@maengo/core/kst";
import { setPushEnabled } from "@/app/actions";
import { BrandMango } from "@/components/abilities/MyTier";
import { IconClose } from "@/components/icons";
import { useToday } from "@/components/providers/TodayProvider";
import { useTourSeen } from "@/components/today/FeatureTour";
import { Spinner } from "@/components/ui/Spinner";
import { track } from "@/lib/analytics";
import { nextOfferRecord, OFFER_KEY, offerKind, type OfferKind, type OfferRecord, parseOfferRecord } from "@/lib/push-offer";
import { registerThisBrowser } from "@/lib/web-push";

// 앱에서 알림을 안 켠 회원에게 오늘 화면 위 띠로 묻는다(2026-11-11).
// 1.3.1 안드로이드는 R8이 알림 권한 선언을 지워 온보딩에서 알림을 켜지 못했다(안드로이드 기기 등록 0건). 1.3.2로 업데이트하면 여기서 다시 켤 수 있다.
// 권한을 물을 수 있을 때만(이미 거절했거나 1.3.1이면 안 띄운다). 설정 > 알림에서는 언제든 켠다.
// 2026-12-02: 처음 온 회원은 띠가 기능 안내(화면을 덮는 창)·가입 축하 팝업 밑에 깔려 누를 수 없었는데, 뜨는 순간 '물었음'으로 남아 다시 뜨지 않았다
// (11-29 온보딩을 없앤 뒤 여기가 유일한 권유. 12-01 체험 회원도 알림이 꺼져 있었다). 그래서
//   - 가입 7일 안 회원은 기능 안내를 본 뒤에, 그리고 위에 뜬 창(<dialog>)이 없을 때만 띄운다
//   - 가려지지 않고 3초 보였거나 답했을 때만 물은 것으로 남긴다(그 전에 앱을 닫으면 다음에 다시 뜬다)
//   - 사용자 '앱을 종료했다가 다시 들어왔을 때도 가끔씩 알림 켜서 출퇴근 시간에 브리핑 받으시겠어요? 라고 물어보자':
//     마지막으로 물은 지 3일이 지났으면 앱을 다시 열거나 다시 앞으로 올 때 그 문구로 다시 묻는다(✕를 눌렀어도, 모두 다섯 번까지. lib/push-offer.ts)

/** 이 기기 기록. 저장소를 못 쓰면 undefined(매번 뜨지 않게 띄우지 않는다) */
const readRecord = (): OfferRecord | null | undefined => {
  try {
    return parseOfferRecord(localStorage.getItem(OFFER_KEY));
  } catch {
    return undefined;
  }
};
const markAsked = () => {
  try {
    localStorage.setItem(OFFER_KEY, JSON.stringify(nextOfferRecord(readRecord() ?? null, Date.now())));
  } catch {}
};
/** 위에 뜬 창(기능 안내·가입 축하·결제 안내 등 <dialog>)이 있는지. 있으면 띠가 그 밑에 깔려 누를 수 없다 */
const dialogOpen = () => document.querySelector("dialog[open]") !== null;
/** 가려지지 않고 이만큼 보였으면 물은 것으로 남긴다 */
const SEEN_MS = 3000;

/**
 * pushOn: 계정은 알림을 켰는지. 켰으면 이 휴대폰이 등록되지 않았을 때만 '이 휴대폰에서 알림이 꺼져 있어요'로 묻는다(2026-12-04 점검:
 * 알림을 켠 19명 중 2명이 기기가 없어 한 건도 못 받았는데 설정 화면은 켜짐으로 보였다)
 */
export function AppPushOffer({ pushOn = false }: { pushOn?: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const { data } = useToday();
  const tourSeen = useTourSeen();
  // 가입 7일 안 회원은 기능 안내가 끝난 뒤에(이어서 뜨는 가입 축하 팝업은 아래에서 창이 닫히길 기다린다)
  const waitTour = !!data.signupGift && !tourSeen;
  const [kind, setKind] = useState<OfferKind | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  /** 앱이 다시 앞으로 온 횟수(홈 화면에서 돌아오면 다시 따진다) */
  const [wake, setWake] = useState(0);
  /** 이번에 띄운 띠를 이미 '물었음'으로 남겼는지 */
  const counted = useRef(false);
  const countOnce = () => {
    if (counted.current) return;
    counted.current = true;
    markAsked();
  };

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") setWake((n) => n + 1);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  // 띄울 때를 기다린다: 오늘 화면에서 자리 잡은 뒤(1.5초), 위에 뜬 창이 없을 때(있으면 1초마다 다시 본다)
  useEffect(() => {
    if (kind || pathname !== "/today" || waitTour) return;
    const rec = readRecord();
    if (rec === undefined) return;
    const next = offerKind(rec, Date.now());
    if (!next) return;
    let alive = true;
    let t = 0;
    const check = async () => {
      if (!alive) return;
      if (dialogOpen()) {
        t = window.setTimeout(check, 1000);
        return;
      }
      const ok = await import("@/lib/native/push")
        .then(async (m) => (!pushOn || !m.thisDeviceRegistered()) && (await m.canAskPush()))
        .catch(() => false);
      if (!alive || !ok) return;
      if (dialogOpen()) {
        t = window.setTimeout(check, 1000);
        return;
      }
      counted.current = false;
      setKind(next);
    };
    t = window.setTimeout(check, 1500);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, [kind, pathname, waitTour, wake, pushOn]);

  // 가려지지 않고(앱이 앞에 있고 위에 뜬 창 없음) 3초 보였으면 물은 것으로 남긴다
  useEffect(() => {
    if (!kind) return;
    let seen = 0;
    const id = window.setInterval(() => {
      if (document.visibilityState !== "visible" || dialogOpen()) return;
      seen += 500;
      if (seen < SEEN_MS) return;
      window.clearInterval(id);
      if (!counted.current) {
        counted.current = true;
        markAsked();
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [kind]);

  const close = () => {
    countOnce();
    setKind(null);
    setError(null);
  };

  const turnOn = () =>
    start(async () => {
      countOnce();
      setError(null);
      const r = await registerThisBrowser();
      if (!r.ok) {
        setError(r.reason === "denied" ? "휴대폰 설정 > 앱 > 맹고 > 알림에서 허용해 주세요." : "알림을 켜지 못했어요. 설정 > 알림에서 다시 켜 주세요.");
        return;
      }
      const res = await setPushEnabled(true);
      track("notify_toggle", { on: res.enabled, where: pushOn ? "today_offer_device" : kind === "again" ? "today_offer_again" : "today_offer" });
      if (res.enabled) {
        setKind(null);
        router.refresh();
      } else setError(res.error ?? "알림을 켜지 못했어요.");
    });

  if (!kind) return null;
  // 문구(2026-12-02 사용자): '알림 받기'처럼 시키는 말은 거부감이 들어 묻고 답하는 말로. 처음·다시 묻기 모두 같은 문구.
  // 시각은 '5시 / 10분'처럼 중간에서 끊기지 않게 하나씩 묶는다
  return (
    <div role="status" className="fixed inset-x-3 top-[calc(env(safe-area-inset-top)+10px)] z-50 mx-auto max-w-[440px]">
      <div className="tile p-3 shadow-[0_8px_28px_rgb(31_35_64/0.18)]">
        <div className="flex items-center gap-3">
          <BrandMango className="size-10 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-bold leading-snug text-balance">{pushOn ? "이 휴대폰에서 알림이 꺼져 있어요. 다시 켜 드릴까요?" : "핵심 요약 브리핑 나오면 알려 드릴까요?"}</p>
            <p className="mt-0.5 text-[12px] font-medium text-sub">
              <span className="whitespace-nowrap">{notifyTimeLabel(BRIEFING_TIMES.am)}</span>·<wbr />
              <span className="whitespace-nowrap">{notifyTimeLabel(BRIEFING_TIMES.pm)}에 나와요</span>
            </p>
          </div>
          <button type="button" disabled={busy} onClick={turnOn} className="btn btn-ink min-h-9 shrink-0 px-3.5 text-[14px]">
            {busy && <Spinner />}
            {pushOn ? "네, 켤게요" : "네, 받을게요"}
          </button>
          <button type="button" aria-label="닫기" onClick={close} className="-ml-1 flex size-8 shrink-0 items-center justify-center rounded-full text-sub">
            <IconClose className="size-4" />
          </button>
        </div>
        <p aria-live="polite" className="mt-2 text-[13px] font-bold text-cherry empty:hidden">
          {error}
        </p>
      </div>
    </div>
  );
}

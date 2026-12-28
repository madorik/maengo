"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { kstDate, nextPushDay } from "@maengo/core/kst";
import { slotName } from "@maengo/core/sections";
import { setPushEnabled } from "@/app/actions";
import { BrandMango } from "@/components/BrandMango";
import { IconClose } from "@/components/icons";
import { useAnchor } from "@/components/providers/AnchorProvider";
import { listenOfferPhase } from "@/components/listen/ListenOffer";
import { usePlayer } from "@/components/providers/PlayerProvider";
import { useToday } from "@/components/providers/TodayProvider";
import { useTourSeen } from "@/components/today/FeatureTour";
import { Spinner } from "@/components/ui/Spinner";
import { track } from "@/lib/analytics";
import { listenAskDue, nextOfferRecord, OFFER_KEY, offerKind, type OfferKind, type OfferRecord, parseOfferRecord, recentlyAsked } from "@/lib/push-offer";
import { updateNewsQuiet } from "@/lib/update-news-state";
import { registerThisBrowser } from "@/lib/web-push";

// 앱에서 알림을 안 켠 회원에게 오늘 화면 위 띠로 묻는다(2026-11-11).
// 1.3.1 안드로이드는 R8이 알림 권한 선언을 지워 온보딩에서 알림을 켜지 못했다(안드로이드 기기 등록 0건). 1.3.2로 업데이트하면 여기서 다시 켤 수 있다.
// 권한을 물을 수 있을 때만(1.3.1이면 안 띄운다. 이미 거절했으면 1.4.4부터는 띄우고 누르면 맹고 알림 설정 화면을 연다, 2026-12-07). 설정 > 알림에서는 언제든 켠다.
// 2026-12-02: 처음 온 회원은 띠가 기능 안내(화면을 덮는 창)·가입 축하 팝업 밑에 깔려 누를 수 없었는데, 뜨는 순간 '물었음'으로 남아 다시 뜨지 않았다
// (11-29 온보딩을 없앤 뒤 여기가 유일한 권유. 12-01 체험 회원도 알림이 꺼져 있었다). 그래서
//   - 가입 7일 안 회원은 기능 안내를 본 뒤에, 그리고 위에 뜬 창(<dialog>)이 없을 때만 띄운다
//   - 가려지지 않고 3초 보였거나 답했을 때만 물은 것으로 남긴다(그 전에 앱을 닫으면 다음에 다시 뜬다)
//   - 사용자 '앱을 종료했다가 다시 들어왔을 때도 가끔씩 알림 켜서 출퇴근 시간에 브리핑 받으시겠어요? 라고 물어보자':
//     마지막으로 물은 지 3일이 지났으면 앱을 다시 열거나 다시 앞으로 올 때 그 문구로 다시 묻는다(✕를 눌렀어도, 모두 다섯 번까지. lib/push-offer.ts)
//     가입 3일 안이면 다음 날 바로 다시 묻는다(2026-12-12 사용자 '응 다음 날 다시 묻게 바꾸고 커밋푸시해')
// 2026-12-07 들은 직후에도 한 번(사용자 '위에 고칠것 전부 다 고쳐' — 서비스 핵심 점검 2번): 11-26~12-06 가입 31명 중 알림 켠 11명은 6명이 다음 날 다시 들었고
// 끈 20명은 0명이었다. 11-29 온보딩을 없애며 '시작하기를 누를 때 알림 묻기'가 빠진 뒤 켜는 비율이 8명 중 6명 → 23명 중 5명으로 줄었다.
// 그래서 듣고 난 순간(오늘 소식 둘을 끝까지 들었거나·오늘 소식을 다 들었거나·앵커 브리핑을 끝까지 들었을 때) '내일 출근길에도 알려 드릴까요?'를 이 기기에서 한 번 묻는다(화면 상관없이)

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
/**
 * 위에 뜬 창(기능 안내·가입 축하·결제 안내 등 <dialog>)이 있는지. 있으면 띠가 그 밑에 깔려 누를 수 없다.
 * 같은 자리(위)에 뜨는 1분 긴급 브리핑 알림(components/app/UrgentToast.tsx)이 떠 있어도 닫힐 때까지 기다린다(2026-12-09)
 */
// 앱을 열 때 듣기 권유(components/listen/ListenOffer.tsx)가 떠 있어도 기다린다: 한 순간에 하나만 묻는다(2026-12-12)
// 2026-12-19 브리핑·리포트 점검: 리포트 알림·맞춤 질문(아래쪽 알림, data-bottom-toast)과 기능 안내(data-feature-tour)도 기다린다.
const dialogOpen = () => document.querySelector("dialog[open], [data-urgent-toast], [data-listen-offer], [data-bottom-toast], [data-feature-tour]") !== null;
/** 가려지지 않고 이만큼 보였으면 물은 것으로 남긴다 */
const SEEN_MS = 3000;
/**
 * 이 띠를 띄울 참이거나 떠 있는지. 리포트 알림(components/report/ReportToast.tsx)이 그동안 기다린다(2026-12-19 온보딩 점검 2번:
 * 둘째 날 듣기 권유를 닫으면 리포트 알림이 먼저 떠 10초 동안 이 띠를 막았다. 다시 오게 하는 건 알림이라 알림 묻기가 먼저다)
 */
let pending = false;
let shown = false;
const pendingListeners = new Set<() => void>();
const notifyPending = () => pendingListeners.forEach((l) => l());
const setPending = (v: boolean) => {
  if (pending === v) return;
  pending = v;
  notifyPending();
};
const setShown = (v: boolean) => {
  if (shown === v) return;
  shown = v;
  notifyPending();
};
const subscribePending = (l: () => void) => {
  pendingListeners.add(l);
  return () => {
    pendingListeners.delete(l);
  };
};
export const usePushOfferAhead = () => useSyncExternalStore(subscribePending, () => pending || shown, () => false);

/** 들은(읽은) 직후 묻기를 아직 하지 않을 때인지(lib/push-offer.ts listenAskDue: 7일에 한 번, 네 번까지) */
const LISTEN_ASK_KEY = "maengo_push_after_listen";
const listenAsked = () => {
  try {
    return !listenAskDue(localStorage.getItem(LISTEN_ASK_KEY), Date.now());
  } catch {
    return true;
  }
};
/** 이번에 앱을 연 뒤 오늘 소식을 이만큼 끝까지 들었으면 '들은 직후'로 본다 */
const LISTEN_MOMENT_ITEMS = 2;
/** 듣지 않고 읽는 사람: 이번에 연 뒤 소식을 이만큼 열어 읽었으면 같은 순간으로 본다(2026-12-26 점검: 12-19 뒤 가입 6명 중 3명은 첫날 듣지 않아 첫날 알림을 묻는 자리가 없었고 다시 오지 않았다) */
const READ_MOMENT_ITEMS = 2;

/**
 * pushOn: 계정은 알림을 켰는지. 켰으면 이 휴대폰이 등록되지 않았을 때만 '이 휴대폰으로 알려 드릴까요?'로 묻는다(2026-12-04 점검:
 * 알림을 켠 19명 중 2명이 기기가 없어 한 건도 못 받았는데 설정 화면은 켜짐으로 보였다)
 */
export function AppPushOffer({ pushOn = false }: { pushOn?: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const { data, listened, read } = useToday();
  const { status: playerStatus } = usePlayer();
  const anchor = useAnchor();
  const tourSeen = useTourSeen();
  // 가입 7일 안 회원은 기능 안내가 끝난 뒤에(이어서 뜨는 가입 축하 팝업은 아래에서 창이 닫히길 기다린다)
  const waitTour = !!data.signupGift && !tourSeen;
  // 가입 시각(가입 7일 안만 안다): 가입 3일 안이면 다음 날 다시 묻는다(lib/push-offer.ts EARLY_MS)
  const signedUpAt = data.signupGift ? Date.parse(data.signupGift.at) : null;
  // 'listen': 들은 직후 묻기(2026-12-07)
  const [kind, setKind] = useState<OfferKind | "listen" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  /** 앱이 다시 앞으로 온 횟수(홈 화면에서 돌아오면 다시 따진다) */
  const [wake, setWake] = useState(0);
  /** 이번에 띄운 띠를 이미 '물었음'으로 남겼는지 */
  const counted = useRef(false);
  /** GA4 push_offer의 kind(2026-12-17 개선 점검): 처음·다시·들은 직후·이 휴대폰만 빠짐 */
  const offerTag = kind === "listen" ? "listen" : pushOn ? "device" : (kind ?? "first");
  const countOnce = () => {
    if (counted.current) return;
    counted.current = true;
    markAsked();
    if (kind === "listen") markListenAsked();
    // 3초가 차기 전에 답해도 본 것이다
    track("push_offer", { action: "show", kind: offerTag });
  };
  const markListenAsked = () => {
    try {
      localStorage.setItem(LISTEN_ASK_KEY, JSON.stringify(nextOfferRecord(parseOfferRecord(localStorage.getItem(LISTEN_ASK_KEY)), Date.now())));
    } catch {}
  };

  // 들은 직후: 이번에 연 뒤 오늘 소식을 둘 끝까지 들었거나, 오늘 소식을 다 들었거나(듣는 중 → 끝), 앵커 브리핑을 끝까지 들었을 때.
  // 2026-12-12 듣기·읽기 점검(사용자 '모두 진행해' 1번): Free 앵커 미리 듣기(첫머리 20~30초)를 다 들은 순간도 센다. Free 플레이어는 기본이 앵커라
  // Free가 가장 자주 겪는 '다 들은 순간'인데 빠져 있었다(알림을 끈 37/62명, 알림을 누르고 온 날은 15번 중 13번 듣거나 읽음)
  const listenedAtMount = useRef(listened.size);
  const readAtMount = useRef(read.size);
  const prevPlayer = useRef(playerStatus);
  const [listenMoment, setListenMoment] = useState(false);
  useEffect(() => {
    const was = prevPlayer.current;
    prevPlayer.current = playerStatus;
    if (listenMoment) return;
    const finishedToday = was === "playing" && playerStatus === "done";
    const finishedAnchor = anchor.status === "done";
    if (finishedToday || finishedAnchor || listened.size - listenedAtMount.current >= LISTEN_MOMENT_ITEMS) setListenMoment(true);
    // 읽는 사람은 글을 닫고 오늘 화면으로 돌아왔을 때(읽는 도중에 띠가 글을 가리지 않게)
    else if (pathname === "/today" && read.size - readAtMount.current >= READ_MOMENT_ITEMS) setListenMoment(true);
  }, [playerStatus, anchor.status, listened, listenMoment, read, pathname]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") setWake((n) => n + 1);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  // 들은 직후 묻기: 화면 상관없이, 위에 뜬 창이 없을 때(있으면 1초마다 다시 본다). 기능 안내 전(가입 7일 안)이면 안내의 알림 묻기에 맡긴다
  useEffect(() => {
    // 앱을 열 때 묻는 횟수(OFFER_MAX)를 다 썼어도 계속 듣는 사람에겐 묻는다: 상한은 listenAskDue가 따로 본다(2026-12-26)
    // 방금(30분 안) 물었으면 넘긴다(2026-12-25: 기능 안내에서 들은 뒤 물었는데 안내가 끝나자마자 이 띠가 또 물었다)
    if (!listenMoment || kind || waitTour || listenAsked() || recentlyAsked(readRecord(), Date.now())) return;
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
      if (!alive) return;
      // 이미 켰거나 물을 수 없는 기기면 이번엔 묻지 않는다(횟수에 세지 않는다)
      if (!ok) return;
      if (dialogOpen()) {
        t = window.setTimeout(check, 1000);
        return;
      }
      counted.current = false;
      setKind("listen");
    };
    t = window.setTimeout(check, 800);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 들은 순간에 한 번
  }, [listenMoment, waitTour, pushOn]);

  // 띄울 때를 기다린다: 오늘 화면에서 자리 잡은 뒤(1.5초), 위에 뜬 창이 없을 때(있으면 1초마다 다시 본다).
  // 앱을 열 때 듣기 권유가 띄울 참이어도 기다린다(2026-12-19 온보딩 점검 2번: 둘 다 1.5초를 기다려 이 띠가 먼저 떴고, 듣기 권유는 띠가 닫힐 때까지 막혔다.
  // 12-12 결정 '듣기 권유 먼저'와 거꾸로였다). 듣기 권유가 닫히거나 들은 뒤에 뜬다
  // '업데이트 소식' 팝업을 막 닫았을 때도 쉰다(2026-12-26). 들은 직후 묻기는 그대로
  const waiting = () => dialogOpen() || listenOfferPhase() === "waiting" || updateNewsQuiet();
  useEffect(() => {
    if (kind || pathname !== "/today" || waitTour) return;
    const rec = readRecord();
    if (rec === undefined) return;
    const next = offerKind(rec, Date.now(), signedUpAt);
    if (!next) return;
    let alive = true;
    let t = 0;
    setPending(true);
    const check = async () => {
      if (!alive) return;
      if (waiting()) {
        t = window.setTimeout(check, 1000);
        return;
      }
      const ok = await import("@/lib/native/push")
        .then(async (m) => (!pushOn || !m.thisDeviceRegistered()) && (await m.canAskPush()))
        .catch(() => false);
      if (!alive) return;
      if (!ok) return setPending(false);
      if (waiting()) {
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
      setPending(false);
    };
  }, [kind, pathname, waitTour, wake, pushOn, signedUpAt]);
  useEffect(() => {
    setShown(kind !== null);
    return () => setShown(false);
  }, [kind]);

  // 가려지지 않고(앱이 앞에 있고 위에 뜬 창 없음) 3초 보였으면 물은 것으로 남긴다
  useEffect(() => {
    if (!kind) return;
    let seen = 0;
    const id = window.setInterval(() => {
      if (document.visibilityState !== "visible" || dialogOpen()) return;
      seen += 500;
      if (seen < SEEN_MS) return;
      window.clearInterval(id);
      countOnce();
    }, 500);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 띠가 바뀔 때만
  }, [kind]);

  const close = () => {
    countOnce();
    track("push_offer", { action: "dismiss", kind: offerTag });
    setKind(null);
    setError(null);
  };

  const turnOn = () =>
    start(async () => {
      countOnce();
      track("push_offer", { action: "accept", kind: offerTag });
      setError(null);
      const r = await registerThisBrowser();
      if (!r.ok) {
        track("push_offer", r.reason === "denied" ? { action: "denied", kind: offerTag } : { action: "fail", kind: offerTag, reason: r.reason });
        setError(r.reason === "denied" ? "휴대폰 설정 > 앱 > 맹고 > 알림에서 허용해 주세요." : "알림을 켜지 못했어요. 설정 > 알림에서 다시 켜 주세요.");
        return;
      }
      const res = await setPushEnabled(true);
      // via settings: 전에 거절한 휴대폰이라 맹고 알림 설정 화면을 열어 허용받았다(앱 1.4.4부터)
      track("notify_toggle", {
        on: res.enabled,
        where: kind === "listen" ? "after_listen" : pushOn ? "today_offer_device" : kind === "again" ? "today_offer_again" : "today_offer",
        ...(r.settings ? { via: "settings" } : {}),
      });
      track("push_offer", res.enabled ? { action: "on", kind: offerTag, ...(r.settings ? { via: "settings" } : {}) } : { action: "fail", kind: offerTag, reason: "save" });
      if (res.enabled) {
        setKind(null);
        router.refresh();
      } else setError(res.error ?? "알림을 켜지 못했어요.");
    });

  if (!kind) return null;
  // 들은 직후 묻기 문구: 웹의 같은 자리(WebAppNudges after_listen)와 같은 '내일 출근길에도 알려 드릴까요?'(토·일엔 알림이 없어 금·토에는 '월요일 출근길에도…', 2026-12-13)
  const next = nextPushDay(kstDate());
  const listenTitle = `${next.label} ${slotName(data.slot, next.date)}에도 알려 드릴까요?`;
  // 문구(2026-12-02 사용자): '알림 받기'처럼 시키는 말은 거부감이 들어 묻고 답하는 말로. 처음·다시 묻기 모두 같은 문구.
  // 이 휴대폰만 빠진 회원도 '꺼져 있어요' 같은 상태 알림 대신 받고 싶게 묻는다(2026-12-09 사용자 '알림을 유도하는 문장으로 바꿔')
  // 시각은 '5시 / 10분'처럼 중간에서 끊기지 않게 하나씩 묶는다
  return (
    <div role="status" data-push-offer="" className="fixed inset-x-3 top-[calc(env(safe-area-inset-top)+10px)] z-50 mx-auto max-w-[440px]">
      <div className="tile p-3 shadow-[0_8px_28px_rgb(31_35_64/0.18)]">
        <div className="flex items-center gap-3">
          {/* 350px 아래에서는 표시를 뺀다: 320px에서 제목이 네 줄이 되고 아래 글이 '네, 받을게요' 단추 밑으로 들어갔다(2026-12-28) */}
          <span className="hidden shrink-0 min-[350px]:flex">
            <BrandMango className="size-10 shrink-0" />
          </span>
          <div className="min-w-0 flex-1">
            {/* 2026-12-10 '핵심 요약 브리핑 나오면…'에서 옛 이름(11-29~12-07 '오늘 경제 핵심 요약')을 뺐다. 기능 안내의 '브리핑이 오면 알려 드릴까요?'와 같은 말 */}
            <p className="text-[14px] font-bold leading-snug text-balance">{kind === "listen" ? listenTitle : pushOn ? "브리핑이 나오면 이 휴대폰으로 알려 드릴까요?" : "브리핑이 나오면 알려 드릴까요?"}</p>
            <p className="mt-0.5 break-keep text-[12px] font-medium text-sub">
              {/* 2026-12-28: 시각 대신 받으면 무엇이 좋은지(기능 안내의 알림 묻기와 같은 말, 사용자 '큰 이득이 된다는 점을 좀 부곽해봐'). 퇴근길에도 뜨는 띠라 '장이 열리기 전'은 쓰지 않는다 */}
              <span className="whitespace-nowrap">앱을 열지 않아도</span> <span className="whitespace-nowrap">핵심을 먼저 알 수 있어요</span>
            </p>
          </div>
          {/* 누르는 곳은 높이·너비 44px 넘게(2026-12-19 점검: '네, 받을게요' 95×36·✕ 32×32). ✕는 보이는 자리는 그대로 두고 누르는 곳만 띠 안쪽 여백으로 넓힌다 */}
          <button type="button" disabled={busy} onClick={turnOn} className="btn btn-ink min-h-11 shrink-0 px-3.5 text-[14px]">
            {busy && <Spinner />}
            네, 받을게요
          </button>
          <button type="button" aria-label="닫기" onClick={close} className="-my-1 -ml-2.5 -mr-1.5 flex size-11 shrink-0 items-center justify-center rounded-full text-sub">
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

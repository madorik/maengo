"use client";

import { kstDate } from "@maengo/core/kst";
import { BOOST_HOURS, type BoostReason, discountPct } from "@maengo/core/plans";
import { slotName } from "@maengo/core/sections";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { IconClose } from "@/components/icons";
import { useProfile } from "@/components/providers/ProfileProvider";
import { listenOfferPhase } from "@/components/listen/ListenOffer";
import { useToday } from "@/components/providers/TodayProvider";
import { signupGiftSeenBefore } from "@/components/today/SignupGift";
import { track } from "@/lib/analytics";
import { withBase } from "@/lib/base-path";
import { BOOSTER_CHECK_EVENT, type BoosterCheckDetail } from "@/lib/booster-check";
import { updateNewsQuiet } from "@/lib/update-news-state";
import { useCountdown } from "./useCountdown";
import { loadOnce, useInApp } from "./useStore";

// 핫부스터 팝업(2026-12-01 사용자가 캔버스 시안 F1을 고름: 남색 카드, 큰 망고색 67%). 아래에서 올라온다(처음엔 위에서 내려왔다, 사용자 '아래에서 위로 나오게 하자').
// 띄울 까닭(결제 페이지 두 번·리포트 두 번·증시의 가려진 날 두 번·긴급 브리핑 앞부분 끝·퇴근길 앵커 미리 듣기 끝 두 번, 무료 체험만 하고 끝난 뒤 다시 옴)이 생기면 서버가 줄을 넣고(lib/server/booster.ts), 화면을 옮길 때마다 묻는다.
// 앱 안에서, 스토어가 핫부스터 상품을 팔 때만 띄운다(웹에선 결제가 안 되고, iOS는 애플 승인 전엔 상품을 안 준다. 심사 환경·TestFlight는 준다 — 사용자 '심사가 통과해야 뜨게').
// 띄울 수 있다고 확인한 뒤에만 서버에 3시간 타이머(core/plans BOOST_HOURS)를 건다(POST).
// ✕·바깥 누르기·Esc·뒤로 가기·아래로 밀기로 닫는다. 한 번 닫으면 이 앱 실행 동안은 다시 안 띄운다(시간 안에 앱을 다시 열면 한 번 더).
// 결제 페이지는 그 자리에 가격·타이머가 있어 띄우지 않는다. 모두에게 뜨는 게 아니라서 '오픈 기념'이라 하지 않고, 뜬 까닭에 맞춘 문장을 쓴다.
// 다른 날 다시 온 사람(까닭 revisit, 2026-12-09)은 오늘 화면에서, 화면이 그려지고 잠시 뒤에 띄운다(열자마자 뜨면 어리둥절). 앱을 열 때 듣기 권유가 있으면 그 뒤에(2026-12-12). 위에 다른 창이 떠 있거나
// 가입 선물(7일 무료 체험 권유)을 아직 안 봤거나 오늘 봤으면 미룬다(체험 권유와 할인 권유가 한꺼번에 나오지 않게). 타이머는 띄울 때 걸리므로 미뤄도 줄어들지 않는다.
// 스토어를 못 불러왔거나 핫부스터 상품이 없어 못 띄우면 GA4에 남긴다(action skip, 2026-12-09 안 뜬 까닭을 짚으려고).

/** nowPriceKrw: 지금 Premium 가격(정가 → 지금 → 핫부스터 계단의 가운데). renew: 첫 달만 할인이면 다음 달부터 매달 가격(스토어 값, 2026-12-08), 계속 할인이면 null */
type Booster = { expiresAt: string; priceKrw: number; listPriceKrw: number | null; nowPriceKrw?: number | null; reason: BoostReason; renew?: string | null };
/** GET은 아직 타이머를 걸지 않았으면 expiresAt이 null */
type Offer = Omit<Booster, "expiresAt"> & { expiresAt: string | null };

/** 다시 온 사람 권유를 오늘 화면이 그려지고 이만큼(ms) 뒤에 띄운다. 듣기 권유가 먼저 떴으면 그게 닫히고 이만큼 뒤 */
const REVISIT_DELAY_MS = 2500;
/** 듣기 권유가 닫혔는지 다시 보는 간격(ms) */
const LISTEN_OFFER_POLL_MS = 500;
const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
/**
 * 다른 창·띠가 떠 있는지(2026-12-19 브리핑·리포트 점검: 재방문 말고 다른 까닭은 아무것도 보지 않아 가입 축하 팝업·알림 묻기 띠 위에 겹쳤다).
 * <dialog>(가입 축하·이슈 시트·큰 플레이어), 긴급 브리핑·알림 묻기·듣기 권유 띠, 아래쪽 알림(리포트·맞춤 질문), 기능 안내
 */
const overlayOpen = () =>
  document.querySelector("dialog[open], [data-urgent-toast], [data-push-offer], [data-listen-offer], [data-bottom-toast], [data-feature-tour]") !== null;
/** 다른 창이 닫히길 이만큼까지 기다린다. 넘으면 이번엔 띄우지 않는다(타이머도 걸지 않아 다음 화면에서 다시 묻는다) */
const OVERLAY_WAIT_MS = 20_000;
/** 못 띄운 까닭(skip)을 이번 앱 실행에서 남겼는지 */
let skipNoted = false;

/** 뜬 까닭별 문장(2026-12-01 사용자가 정함): 두 줄 제목, 그 아래 큰 '67% 할인'으로 이어지는 말 */
const LEAD: Record<BoostReason, { title: readonly [string, string]; sub: string }> = {
  listen: { title: ["출퇴근길마다", "맹고를 켜 주셨죠"], sub: `고마운 마음에 ${BOOST_HOURS}시간 동안` },
  premium_visit: { title: ["결제할까?", "몇 번이나 고민하셨죠"], sub: `그래서 ${BOOST_HOURS}시간 동안만` },
  report: { title: ["이번 주 일정,", "어떻게 될지 궁금하셨죠?"], sub: `결과 알림까지 받는 Premium을 ${BOOST_HOURS}시간 동안` },
  // 무료 체험만 하고 결제 없이 끝난 뒤 다시 온 사람(2026-12-07)
  trial_ended: { title: ["체험이 끝나도", "다시 와 주셨네요"], sub: `반가운 마음에 ${BOOST_HOURS}시간 동안` },
  // 가입한 날 뒤 다른 날 앱을 다시 연 사람(2026-12-09 사용자가 1번을 고름)
  revisit: { title: ["오늘도", "맹고를 열어 주셨네요"], sub: `반가운 마음에 ${BOOST_HOURS}시간 동안` },
  // 1분 긴급 브리핑 미리 듣기를 끝까지 들은 Free(2026-12-09 사용자 '3번 띄워')
  urgent: { title: ["시장이 흔들릴 때,", "끝까지 듣고 싶으셨죠"], sub: `1분 긴급 브리핑까지 듣는 Premium을 ${BOOST_HOURS}시간 동안` },
  // 증시에서 가려진 지난 날 분석을 두 번째 연 Free(2026-12-26 사용자 '증시 메뉴에도 넣어')
  market: { title: ["그날 왜 움직였는지,", "궁금하셨죠?"], sub: `급등락 분석까지 보는 Premium을 ${BOOST_HOURS}시간 동안` },
  // 퇴근길 앵커 미리 듣기가 끊기는 자리에 두 번째 온 Free(2026-12-26 사용자 '퇴근길 자리도 넣고'). 주말엔 '오후 브리핑도,'(leadOf)
  anchor: { title: ["퇴근길 브리핑도,", "끝까지 듣고 싶으셨죠?"], sub: `출퇴근길 모두 끝까지 듣는 Premium을 ${BOOST_HOURS}시간 동안` },
};

/** 주말엔 브리핑을 오전·오후라 부른다(core/sections slotName) */
const leadOf = (reason: BoostReason) =>
  reason === "anchor" ? { ...LEAD.anchor, title: [`${slotName("pm", kstDate())} 브리핑도,`, LEAD.anchor.title[1]] as const } : LEAD[reason];

/** 화면이 핫부스터 까닭을 막 남겼을 때 팝업이 다시 묻게 한다(화면을 옮기지 않아도. 1분 긴급 브리핑 미리 듣기 끝, 2026-12-09). lib/booster-check.ts */
export { BOOSTER_CHECK_EVENT };

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
const seenKey = (b: Booster) => `maengo_booster_seen_${b.expiresAt}`;
/** 아래로 이만큼(px) 밀거나 빠르게 튕기면 닫는다 */
const SWIPE_CLOSE = 56;
/** 화면 아래로 다 내려간 자리 */
const AWAY = "translateY(calc(100% + 40px))";

export function BoosterPopup() {
  const pathname = usePathname();
  const { id: uid } = useProfile();
  const { data: today } = useToday();
  const inApp = useInApp();
  // 가입 선물(가입 7일 안에만 있다)의 받은 시각. 오늘 데이터가 새로 와도 효과가 다시 돌지 않게 값으로만 본다
  // 가입 축하 팝업이 뜨는 사람만 그 팝업을 본 뒤로 미룬다(안 뜨는 사람은 기다릴 게 없다, 2026-12-12)
  const giftAt = today.signupGift?.offer ? today.signupGift.at : null;
  const [booster, setBooster] = useState<Booster | null>(null);
  const [open, setOpen] = useState(false);
  const left = useCountdown(booster?.expiresAt);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLDivElement>(null);
  const closing = useRef(false);
  const drag = useRef<{ y0: number; t0: number; dy: number; moving: boolean } | null>(null);
  const swallowClick = useRef(false);
  /** 다시 물을 때마다 하나씩 는다(BOOSTER_CHECK_EVENT) */
  const [asked, setAsked] = useState(0);
  /** 떴는지 알려 달라고 한 곳들(lib/booster-check.ts checkBooster). 다음 물음이 끝나면 답한다 */
  const waiting = useRef<((opened: boolean) => void)[]>([]);
  useEffect(() => {
    const again = (e: Event) => {
      const detail = (e as CustomEvent<BoosterCheckDetail | null>).detail;
      if (detail?.done) {
        detail.taken = true;
        waiting.current.push(detail.done);
      }
      setAsked((n) => n + 1);
    };
    window.addEventListener(BOOSTER_CHECK_EVENT, again);
    return () => window.removeEventListener(BOOSTER_CHECK_EVENT, again);
  }, []);

  useEffect(() => {
    // 이번 물음을 기다리는 곳들. 끝나면 떴는지 알려 준다(줄은 늘 같은 배열이라 붙잡아 둔다)
    const queue = waiting.current;
    const waiters = queue.splice(0);
    let answered = false;
    const answer = (opened: boolean) => {
      if (answered) return;
      answered = true;
      for (const done of waiters) done(opened);
    };
    // '업데이트 소식' 팝업을 띄울 참이거나 막 닫았으면 쉰다(2026-12-26). 타이머를 걸기 전이라 잃는 것이 없다
    if (!inApp || pathname.startsWith("/premium") || updateNewsQuiet()) return answer(false);
    let live = true;
    const ask = async (method: "GET" | "POST") => {
      const r = await fetch(withBase("/api/booster"), { method, cache: "no-store" });
      return r.ok ? ((await r.json()) as { booster: Offer | null }).booster : null;
    };
    void (async (): Promise<boolean> => {
      const offer = await ask("GET");
      if (!live || !offer?.listPriceKrw) return false;
      if (offer.reason === "revisit" && !offer.expiresAt) {
        if (pathname !== "/today" || (giftAt && !signupGiftSeenBefore({ at: giftAt }))) return false;
        await sleep(REVISIT_DELAY_MS);
        // 앱을 열 때 묻는 '앵커가 읽어 드릴까요?'(components/listen/ListenOffer.tsx)가 먼저다(2026-12-12 사용자 '듣기 권유 먼저 띄우고 핫부스터는 그 뒤에').
        // 권유가 떠 있거나 띄울 참이면 닫힐 때까지 기다리고, 닫힌 뒤 잠시 있다 띄운다. '네, 들을게요'로 듣는 중이면 지금은 띄우지 않는다
        // (다 들은 순간 플레이어가 다시 묻는다 lib/booster-check.ts, 아니면 듣기를 멈춘 뒤 화면을 옮길 때)
        let waited = false;
        while (live && listenOfferPhase() === "waiting") {
          waited = true;
          await sleep(LISTEN_OFFER_POLL_MS);
        }
        if (waited) await sleep(REVISIT_DELAY_MS);
        // 들을게요를 누른 바로 그때는 소리가 나기 전이라 기다린 뒤에 본다
        if (!live || listenOfferPhase() === "listening" || document.querySelector("dialog[open]")) return false;
      }
      // 어느 까닭이든 다른 창·띠가 닫힌 뒤에 띄운다: 한 순간에 하나만(2026-12-19). 닫히고 잠시 둔 뒤 다시 보고, 그사이 듣기를 시작했으면 띄우지 않는다
      if (overlayOpen()) {
        const until = Date.now() + OVERLAY_WAIT_MS;
        while (live && overlayOpen() && Date.now() < until) await sleep(LISTEN_OFFER_POLL_MS);
        if (!live || overlayOpen()) return false;
        await sleep(REVISIT_DELAY_MS);
        if (!live || overlayOpen() || listenOfferPhase() === "listening") return false;
      }
      // 스토어가 할인 상품을 파는지 먼저 본다(못 사는 가격을 보여 주지도, 타이머를 흘려보내지도 않게)
      const store = await loadOnce(uid).catch(() => null);
      if (!live) return false;
      if (!store?.boost) {
        // 화면을 옮길 때마다 묻기라 이번 앱 실행에서 한 번만 남긴다
        if (!offer.expiresAt && !skipNoted) {
          skipNoted = true;
          track("booster", { action: "skip", reason: offer.reason, kind: store ? "no_product" : "store_error" });
        }
        return false;
      }
      // 첫 달만 할인(2026-12-08): 스토어가 이 사람에게 첫 달 가격을 주면 다음 달부터 매달 가격을 함께 적는다. 스토어에 첫 달 할인이 없으면(바꾸기 전) 예전처럼 계속 할인.
      // 첫 달 할인을 못 받는데(이미 쓴 계정, iOS 자격 조회 실패) 스토어 매달 가격이 핫부스터 가격보다 비싸면 띄우지 않는다
      // (2026-12-12 결제 점검: 팝업은 '월 ₩1,900, 해지할 때까지'인데 결제 창은 ₩3,800이 됐다). 타이머도 시작하지 않는다
      const p = store.boost.pkg.product;
      const monthly = p.currencyCode === "KRW" ? p.price : null;
      if (!store.boost.first && (monthly === null || monthly > offer.priceKrw)) {
        if (!offer.expiresAt && !skipNoted) {
          skipNoted = true;
          track("booster", { action: "skip", reason: offer.reason, kind: "no_intro" });
        }
        return false;
      }
      // 스토어를 부르는 사이 다른 창이 열렸으면 이번엔 물러선다(타이머를 걸기 전이라 잃는 것이 없다, 2026-12-26)
      if (overlayOpen()) return false;
      const b = offer.expiresAt ? offer : await ask("POST");
      if (!live || !b?.expiresAt || !b.listPriceKrw) return false;
      const renew = store.boost.first ? (p.currencyCode === "KRW" ? won(p.price) : p.priceString) : null;
      const shown = { ...b, expiresAt: b.expiresAt, renew };
      setBooster(shown);
      let seen = false;
      try {
        seen = sessionStorage.getItem(seenKey(shown)) === "1";
        sessionStorage.setItem(seenKey(shown), "1");
      } catch {}
      if (!seen) setOpen(true);
      return !seen;
    })()
      .catch(() => false)
      .then((opened) => {
        if (live) answer(opened);
      });
    return () => {
      live = false;
      // 끝나기 전에 다시 묻게 됐으면(화면을 옮김·또 물음) 기다리던 곳은 다음 물음의 답을 받는다
      if (!answered) {
        answered = true;
        queue.unshift(...waiters);
      }
    };
  }, [pathname, inApp, uid, giftAt, asked]);

  // 열기: 아래에서 올라오고, 거의 다 올라왔을 때 67%가 한 번 찍힌다(동작 줄이기면 흐려지기만)
  useEffect(() => {
    const d = dialogRef.current;
    const panel = panelRef.current;
    const scrim = scrimRef.current;
    if (!open || !d || !panel || !scrim || d.open) return;
    closing.current = false;
    d.showModal();
    // 뜬 까닭별로 띄움 → 결제 페이지로(click)·닫음(close)을 센다(2026-12-08)
    if (booster) track("booster", { action: "show", reason: booster.reason });
    // 첫 포커스는 카드에(브라우저가 ✕에 주면 열자마자 포커스 테두리가 보인다). 화면 읽기는 카드 제목부터 읽는다
    panel.focus({ preventScroll: true });
    // 카드가 화면보다 길면(가로 화면 등) 안쪽 스크롤에 손짓을 맡긴다
    panel.style.touchAction = panel.scrollHeight > panel.clientHeight ? "auto" : "none";
    scrim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: "ease-out" });
    if (reducedMotion()) {
      panel.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
      return;
    }
    panel.animate([{ transform: AWAY, easing: "cubic-bezier(.2,.9,.3,1)" }, { transform: "translateY(-6px)", offset: 0.7, easing: "ease-in-out" }, { transform: "none" }], { duration: 520 });
    heroRef.current?.animate([{ opacity: 0, transform: "scale(1.3)" }, { opacity: 1, transform: "scale(.97)", offset: 0.6 }, { opacity: 1, transform: "none" }], {
      duration: 520,
      delay: 420,
      easing: "cubic-bezier(.2,.9,.3,1.1)",
      fill: "backwards",
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  /** 아래로 내려가며 닫는다. from: 손가락으로 밀어 둔 자리(px) */
  const dismiss = (from = 0) => {
    const d = dialogRef.current;
    const panel = panelRef.current;
    const scrim = scrimRef.current;
    if (!d?.open || closing.current) return;
    closing.current = true;
    track("booster", { action: "close", reason: booster?.reason });
    const done = () => d.close();
    if (!panel || !scrim) return done();
    scrim.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: "forwards" });
    const out = reducedMotion()
      ? panel.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: "forwards" })
      : panel.animate([{ transform: `translateY(${from}px)` }, { transform: AWAY }], { duration: 260, easing: "cubic-bezier(.4,0,1,1)", fill: "forwards" });
    out.finished.then(done, done);
  };

  // 닫히면(우리가 닫았든 브라우저가 바로 닫았든) 움직임 흔적을 지운다
  const onClosed = () => {
    for (const el of [panelRef.current, scrimRef.current, heroRef.current]) {
      el?.getAnimations().forEach((a) => a.cancel());
      if (el) el.style.transform = "";
    }
    closing.current = false;
    drag.current = null;
    setOpen(false);
  };

  if (!booster || left === null || !booster.listPriceKrw) return null;
  const lead = leadOf(booster.reason) ?? LEAD.listen;
  // 할인율은 정가 대비(₩5,900 → ₩1,900이면 67%, core/plans BOOST_PRICE_KRW)
  const pct = discountPct({ priceKrw: booster.priceKrw, listPriceKrw: booster.listPriceKrw });
  const perDay = Math.round(booster.priceKrw / 30);
  const now = booster.nowPriceKrw && booster.nowPriceKrw > booster.priceKrw && booster.nowPriceKrw < booster.listPriceKrw ? booster.nowPriceKrw : null;
  const renew = booster.renew ?? null;
  const cta = `${renew ? "첫 달" : "월"} ${won(booster.priceKrw)}으로 지금 시작`;
  const ctaClass =
    "mt-4 flex min-h-[58px] w-full items-center justify-center rounded-2xl bg-[#FFC23D] text-[17.5px] font-extrabold tracking-[-0.03em] text-[#1F2340] no-underline active:scale-[0.98] focus-visible:outline-white";
  const [hhmm, ss] = left ? [left.slice(0, 5), left.slice(6)] : ["00:00", "00"];

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="booster-title"
      onCancel={(e) => {
        // Esc·안드로이드 뒤로 가기(lib/native/shell.ts requestClose): 바로 닫지 않고 내려가며 닫는다
        e.preventDefault();
        dismiss();
      }}
      onClose={onClosed}
      className="sheet fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-clip bg-transparent p-0 text-white backdrop:bg-transparent"
    >
      <div ref={scrimRef} aria-hidden onClick={() => dismiss()} className="absolute inset-0 bg-[rgb(17_19_38/0.55)]" />
      <section
        ref={panelRef}
        tabIndex={-1}
        aria-labelledby="booster-title"
        onTouchStart={(e) => {
          if (closing.current || e.touches.length > 1 || panelRef.current?.style.touchAction === "auto") return;
          drag.current = { y0: e.touches[0]!.clientY, t0: e.timeStamp, dy: 0, moving: false };
        }}
        onTouchMove={(e) => {
          const g = drag.current;
          const panel = panelRef.current;
          if (!g || !panel) return;
          const dy = e.touches[0]!.clientY - g.y0;
          if (!g.moving && Math.abs(dy) < 8) return;
          g.moving = true;
          g.dy = dy;
          // 아래로는 손가락을 따라가고, 위로는 조금만(고무줄)
          panel.style.transform = `translateY(${dy > 0 ? dy : dy * 0.25}px)`;
        }}
        onTouchEnd={(e) => {
          const g = drag.current;
          const panel = panelRef.current;
          drag.current = null;
          if (!g?.moving || !panel) return;
          swallowClick.current = true;
          window.setTimeout(() => (swallowClick.current = false), 120);
          const flick = g.dy > 24 && e.timeStamp - g.t0 < 250;
          if (g.dy >= SWIPE_CLOSE || flick) return dismiss(g.dy);
          const from = panel.style.transform;
          panel.style.transform = "";
          panel.animate([{ transform: from }, { transform: "none" }], { duration: 240, easing: "cubic-bezier(.2,.9,.3,1.1)" });
        }}
        onClickCapture={(e) => {
          // 밀다가 뗀 자리의 버튼이 눌리지 않게
          if (!swallowClick.current) return;
          swallowClick.current = false;
          e.preventDefault();
          e.stopPropagation();
        }}
        className="absolute inset-x-2.5 bottom-[calc(env(safe-area-inset-bottom)+12px)] mx-auto outline-none max-h-[calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom)-24px)] max-w-[480px] overflow-y-auto overscroll-contain rounded-[28px] bg-[#1F2340] px-[22px] pb-5 pt-[26px] tracking-[-0.02em] text-white shadow-[0_22px_48px_rgb(0_0_0/0.45)] ring-1 ring-white/10 [word-break:keep-all]"
      >
        <button
          type="button"
          onClick={() => dismiss()}
          aria-label="닫기"
          className="absolute right-2.5 top-3 flex size-11 items-center justify-center rounded-xl text-white/55 hover:text-white focus-visible:outline-white"
        >
          <IconClose className="size-5 [stroke-width:2.2]" />
        </button>

        <h2 id="booster-title" className="pr-11 text-[min(24px,6.2vw)] font-extrabold leading-[1.34] tracking-[-0.05em]">
          {lead.title[0]}
          <br />
          {lead.title[1]}
        </h2>
        <p className="mt-2.5 text-[15.5px] font-semibold leading-normal text-balance text-white/66">{lead.sub}</p>

        <div ref={heroRef} className="mt-1 flex origin-bottom-left items-end gap-2.5">
          <p aria-hidden className="text-[min(144px,37vw)] font-black leading-[0.9] tracking-[-0.07em] text-[#FFC23D]">
            {pct}
            <span className="text-[0.486em] tracking-[-0.04em]">%</span>
          </p>
          <p aria-hidden className="mb-3 text-[30px] font-black tracking-[-0.05em]">
            할인
          </p>
          <span className="sr-only">{pct}% 할인</span>
        </div>

        {/*
          가격 계단(2026-12-03 사용자 '5,800원 → 3,800원 → 1,900원까지 할인되고 있다는 느낌'): 정가 → 지금 Premium → 할인가.
          카드가 올라온 뒤 정가에 줄이 그어지고, 지금 가격이 나와 줄이 그어지고, 마지막에 할인가가 떨어진다(globals.css .price-step).
          지금 가격이 정가와 같거나 없으면 두 칸(정가 → 할인가)
        */}
        <p className="sr-only">
          정가 월 {won(booster.listPriceKrw)}
          {now ? `, 지금 월 ${won(now)}` : ""}에서 {BOOST_HOURS}시간 동안 {renew ? `첫 달 ${won(booster.priceKrw)}, 다음 달부터 월 ${renew}` : `월 ${won(booster.priceKrw)}`}
        </p>
        <div aria-hidden className="mt-[18px] flex flex-wrap items-start gap-x-2 gap-y-1">
          <PriceStep label="정가" delay={450}>
            <del className="price-strike text-[15px] font-bold text-white/42">{won(booster.listPriceKrw)}</del>
          </PriceStep>
          <StepArrow delay={700} />
          {now && (
            <>
              <PriceStep label="지금" delay={800}>
                <del className="price-strike text-[19px] font-extrabold text-white/62">{won(now)}</del>
              </PriceStep>
              <StepArrow delay={1050} />
            </>
          )}
          {/* 첫 달만 할인이면(2026-12-08) 이름을 '첫 달'로, 가격은 '월' 없이(타이머가 남은 시간을 보여 준다) */}
          <PriceStep label={renew ? "첫 달" : `${BOOST_HOURS}시간만`} delay={now ? 1150 : 800} last>
            <span className="text-[min(30px,7.8vw)] font-extrabold leading-none tracking-[-0.04em]">
              {renew ? "" : "월 "}
              {won(booster.priceKrw)}
            </span>
          </PriceStep>
        </div>
        <p className="mt-1 text-[14px] font-semibold text-white/66">{renew ? `다음 달부터 월 ${renew}` : `하루 약 ${perDay}원꼴, 해지할 때까지 계속`}</p>

        <p role="timer" className="mt-5 flex items-baseline justify-between gap-2.5 border-t border-white/12 pt-3.5">
          <span className="whitespace-nowrap text-[14.5px] font-extrabold text-[#FF8A1F]">이 가격이 닫히기까지</span>
          {/* 좁은 폰(320px)에서도 한 줄에 들어가게 화면 폭에 맞춰 줄인다 */}
          <span className={`text-[min(34px,8.6vw)] font-extrabold tracking-[-0.03em] tabular-nums ${left ? "" : "invisible"}`}>
            {hhmm}:<span className="text-[#FF8A1F]">{ss}</span>
          </span>
        </p>
        {/* 앱 안에서만 뜨므로 결제 페이지로 바로 간다(거기 할인 결제 버튼이 있다) */}
        <Link
          href="/premium?from=booster"
          onClick={() => {
            track("booster", { action: "click", reason: booster.reason });
            dialogRef.current?.close();
          }}
          className={ctaClass}
        >
          {cta}
        </Link>
        <p className="mt-3 text-center text-[13px] font-medium text-white/50">체험 기간 없이 바로 결제돼요</p>
      </section>
    </dialog>
  );
}

/** 가격 계단 한 칸: 위에 작은 이름, 아래 가격. delay(ms) 뒤에 나타난다 */
function PriceStep({ label, delay, last = false, children }: { label: string; delay: number; last?: boolean; children: React.ReactNode }) {
  return (
    <span className={`price-step flex flex-col ${last ? "price-step-last" : ""}`} style={{ "--d": `${delay}ms` } as React.CSSProperties}>
      <span className={`mb-1 text-[12px] font-bold ${last ? "text-[#FFC23D]" : "text-white/60"}`}>{label}</span>
      {/* 이름은 위에 한 줄로 맞추고, 가격은 가장 큰 할인가 높이 안에서 아래로 맞춘다 */}
      <span className="flex h-[min(30px,7.8vw)] items-end">{children}</span>
    </span>
  );
}

function StepArrow({ delay }: { delay: number }) {
  return (
    <svg viewBox="0 0 12 12" className="price-step mt-[calc(11.5px*1.5+4px+min(30px,7.8vw)-17px)] size-3 shrink-0 text-white/35" style={{ "--d": `${delay}ms` } as React.CSSProperties} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 2.5L7.5 6 4 9.5" />
    </svg>
  );
}

function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

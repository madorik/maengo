"use client";

import Image from "next/image";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import anchorFemale from "@/app/login/anchor-female.webp";
import anchorMale from "@/app/login/anchor-male.webp";
import { IconPlay } from "@/components/icons";
import { useAnchor } from "@/components/providers/AnchorProvider";
import { usePlayer } from "@/components/providers/PlayerProvider";
import { useToday } from "@/components/providers/TodayProvider";
import { track } from "@/lib/analytics";
import { withBase } from "@/lib/base-path";
import { requestPlayerOpen } from "@/lib/float-dock";
import { LISTEN_OFFER_DELAY_MS, LISTEN_OFFER_IDLE_MS, LISTEN_OFFER_KEY, LISTEN_OFFER_SEEN_MS, listenOfferKind, type ListenOfferKind } from "@/lib/listen-offer";
import { briefingKey } from "@/lib/player/program";
import { slotName } from "@maengo/core/sections";

/**
 * 앱을 열었을 때 플레이어 막대가 묻는다(2026-12-12 사용자 '로그인 했을 때 아무것도 안뜨고 그냥 브리핑만 보이니까 어색해' → 시안 C안 '진행해').
 * 막대 자리가 잠깐 커지며 고른 목소리의 앵커 얼굴과 '출근길 브리핑, 앵커가 읽어 드릴까요?' + 괜찮아요 / 네, 들을게요.
 * 듣기 입구(막대)가 직접 묻게 해서, 닫힌 뒤에도 다음엔 여기를 누르면 된다는 게 남는다. 언제 띄울지는 lib/listen-offer.ts.
 * 다른 창(<dialog>)·긴급 브리핑·알림 권유 띠·아래쪽 알림(도장·리포트·맞춤 정보 질문, data-bottom-toast)이 떠 있으면 닫힐 때까지 기다리고,
 * 떠 있는 동안은 리포트·맞춤 정보 질문 알림과 알림 권유 띠가 기다린다(useListenOfferOpen). 한 순간에 하나만 묻는다.
 * 다시 온 사람 핫부스터도 이 권유가 닫힐 때까지 기다린다(listenOfferPhase, 2026-12-12 사용자 '듣기 권유 먼저 띄우고 핫부스터는 그 뒤에')
 */

/** 다른 권유가 떠 있는지(있으면 이 권유는 기다린다) */
const busy = () => document.querySelector("dialog[open], [data-urgent-toast], [data-push-offer], [data-bottom-toast]") !== null;

// 떠 있는지(리포트·맞춤 정보 질문 알림이 같은 아래쪽에 겹치지 않게 기다린다)
let offerOpen = false;
const listeners = new Set<() => void>();
const setOfferOpen = (v: boolean) => {
  if (offerOpen === v) return;
  offerOpen = v;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
/** 듣기 권유가 떠 있는지 */
export const useListenOfferOpen = () => useSyncExternalStore(subscribe, () => offerOpen, () => false);

/**
 * 이번 브리핑 듣기 권유가 어디까지 왔는지(핫부스터가 순서를 맞춘다, components/premium/BoosterPopup.tsx).
 * waiting 띄울 참이거나 떠 있음 · listening '네, 들을게요'로 듣는 중 · accepted 들을게요 뒤 소리가 멈춤(다 들음·멈춤) · declined 괜찮아요·저절로 닫힘 · none 띄울 일 없음
 */
export type ListenOfferPhase = "none" | "waiting" | "listening" | "accepted" | "declined";
let phase: ListenOfferPhase = "none";
export const listenOfferPhase = (): ListenOfferPhase => phase;

/** 이 기기에서 마지막으로 물은 브리핑. 저장소를 못 쓰면 undefined(매번 뜨지 않게 띄우지 않는다) */
const readAsked = (): string | null | undefined => {
  try {
    return localStorage.getItem(LISTEN_OFFER_KEY);
  } catch {
    return undefined;
  }
};
const noSubscribe = () => () => {};
const markAsked = (briefing: string) => {
  try {
    localStorage.setItem(LISTEN_OFFER_KEY, briefing);
  } catch {}
};

export interface ListenOffer {
  kind: ListenOfferKind | null;
  accept: () => void;
  dismiss: () => void;
  /** 손을 댔다(저절로 닫히지 않게) */
  touch: () => void;
}

/**
 * docked: 플레이어 막대가 떠 있는지. tourAhead: 기능 안내 전. fromPush: 알림을 눌러 들어왔는지. pickedToday: 이 브리핑에서 오늘 소식 쪽을 골랐는지
 * (ListenWidget이 넘긴다)
 */
export function useListenOffer({ docked, tourAhead, fromPush, pickedToday }: { docked: boolean; tourAhead: boolean; fromPush: boolean; pickedToday: boolean }): ListenOffer {
  const pathname = usePathname();
  const { data, listened } = useToday();
  const p = usePlayer();
  const a = useAnchor();
  const slot = data.slot ?? "am";
  const briefing = briefingKey(data.date, slot);
  // 서버 그림에서는 모른다(undefined): 그린 뒤에 읽는다
  const stored = useSyncExternalStore(noSubscribe, readAsked, () => undefined);
  const [heard, setHeard] = useState<{ briefing: string; heard: boolean } | null>(null);
  /** 띄운 브리핑(기다림이 끝나 화면에 나왔다)과 닫은 브리핑 */
  const [shown, setShown] = useState<string | null>(null);
  const [closed, setClosed] = useState<string | null>(null);
  /** 어떻게 닫았는지(들을게요면 핫부스터가 다 들은 뒤로 미룬다) */
  const [accepted, setAccepted] = useState(false);
  const [touched, setTouched] = useState(false);

  const input = {
    onToday: pathname === "/today",
    docked,
    lastAsked: stored === undefined ? briefing : stored,
    shown: shown === briefing,
    briefing,
    fromPush,
    tourAhead,
    anchor: a.status,
    anchorPosMs: a.posMs,
    todayPlaying: p.status === "playing",
    pickedToday,
    listenedItem: data.items.some((i) => listened.has(i.clusterId)),
    heard: heard?.briefing === briefing ? heard.heard : null,
    freeUsedElsewhere: a.preview && !a.todayFree,
  };
  const kind = closed === briefing ? null : listenOfferKind(input);
  const sounding = a.status === "playing" || a.status === "loading" || p.status === "playing";
  // 떠 있다가 답 없이 거둬졌으면(오늘 화면을 떠남·다른 데서 듣기 시작) 닫은 것으로: 돌아와도 다시 뜨지 않게.
  // 듣기 시작해서 거둬졌으면 들을게요와 같게(핫부스터는 다 들은 뒤로)
  if (shown === briefing && closed !== briefing && !kind) {
    setClosed(briefing);
    setAccepted(sounding);
  }
  // 서버에 '들음'을 물을지: 들음만 모르는 채로 나머지가 모두 맞을 때 한 번
  const needHeard = closed !== briefing && input.heard === null && listenOfferKind({ ...input, heard: false }) === "new";

  useEffect(() => {
    if (!needHeard) return;
    let alive = true;
    fetch(withBase(`/api/anchor/heard?d=${data.date}&slot=${slot}`), { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ heard?: boolean }>) : null))
      // 못 읽으면 묻지 않는다(이미 들은 사람에게 묻느니 안 묻는다)
      .then((j) => alive && setHeard({ briefing, heard: j?.heard ?? true }))
      .catch(() => alive && setHeard({ briefing, heard: true }));
    return () => {
      alive = false;
    };
  }, [needHeard, data.date, slot, briefing]);

  // 화면이 그려지고 잠시 뒤, 다른 권유가 없을 때 띄운다(있으면 1초마다 다시 본다)
  useEffect(() => {
    if (!kind || shown === briefing) return;
    let t = window.setTimeout(function check() {
      if (busy()) {
        t = window.setTimeout(check, 1000);
        return;
      }
      setTouched(false);
      setShown(briefing);
    }, LISTEN_OFFER_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [kind, shown, briefing]);

  const visible = !!kind && shown === briefing;
  useEffect(() => {
    setOfferOpen(visible);
  }, [visible]);
  const now: ListenOfferPhase = closed === briefing ? (accepted ? (sounding ? "listening" : "accepted") : "declined") : kind || needHeard ? "waiting" : "none";
  useEffect(() => {
    phase = now;
  }, [now]);
  useEffect(
    () => () => {
      setOfferOpen(false);
      phase = "none";
    },
    [],
  );

  // 가려지지 않고 3초 보였으면 물은 것으로 남긴다(그 전에 앱을 닫으면 다음에 다시 뜬다)
  useEffect(() => {
    if (!visible || !kind) return;
    const t = window.setTimeout(() => {
      markAsked(briefing);
      track("listen_offer", { action: "show", kind, slot });
    }, LISTEN_OFFER_SEEN_MS);
    return () => window.clearTimeout(t);
  }, [visible, kind, briefing, slot]);

  const close = (action: "accept" | "dismiss" | "idle") => {
    markAsked(briefing);
    setClosed(briefing);
    setAccepted(action === "accept");
    track("listen_offer", { action, kind: kind ?? undefined, slot });
  };

  // 손대지 않으면 막대로 돌아간다
  useEffect(() => {
    if (!visible || touched) return;
    const t = window.setTimeout(() => close("idle"), LISTEN_OFFER_IDLE_MS);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, touched]);

  return {
    kind: visible ? kind : null,
    accept: () => {
      close("accept");
      // 탭 안에서 바로 재생(iOS 자동 재생 정책). 듣다 멈춘 자리면 거기부터. 플레이어 창(앱은 꽉 찬 시트)을 앵커 쪽으로 연다
      a.start("open_offer");
      requestPlayerOpen();
    },
    dismiss: () => close("dismiss"),
    touch: () => setTouched(true),
  };
}

// 듣기 버튼 동그라미 속 얼굴(소개 첫 화면·로그인 화면과 같은 값: 두 얼굴 높이·크기를 남자에 맞춤)
const FACES = {
  f: { src: anchorFemale, alt: "여자 앵커", at: "58% 32%", zoom: 2.5 },
  m: { src: anchorMale, alt: "남자 앵커", at: "52% 30%", zoom: 2.1 },
} as const;

/** 막대 자리에서 커지는 권유. 고른 목소리의 앵커 얼굴(망고 테두리), 두 줄 질문, 괜찮아요 / 네, 들을게요 */
export function ListenOfferCard({ offer }: { offer: ListenOffer }) {
  const { data } = useToday();
  const p = usePlayer();
  const a = useAnchor();
  if (!offer.kind) return null;
  const face = FACES[p.voice === "m" ? "m" : "f"];
  const name = `${slotName(data.slot ?? "am", data.date)} 브리핑`;
  const resume = offer.kind === "resume";
  const pct = resume && a.durMs ? Math.min(100, Math.round((a.posMs / a.durMs) * 100)) : 0;
  return (
    <section
      data-listen-offer=""
      aria-label={`${name} 듣기 권유`}
      onPointerDown={offer.touch}
      onFocus={offer.touch}
      className="rise tile pointer-events-auto flex w-[min(366px,calc(100vw-24px))] flex-col gap-3.5 rounded-[28px] px-4 pb-3.5 pt-4 shadow-[0_14px_36px_rgb(31_35_64/0.2)]"
    >
      <div className="flex items-center gap-3">
        <span className="relative size-[52px] shrink-0 overflow-hidden rounded-full bg-[#151833] shadow-[0_0_0_2.5px_var(--color-paper),0_0_0_4.5px_var(--color-mango)]">
          <Image src={face.src} alt="" fill sizes="120px" className="object-cover" style={{ objectPosition: face.at, transformOrigin: face.at, scale: face.zoom }} />
        </span>
        {/* 질문은 뜻 덩어리 사이에서 두 줄로(사용자 '오늘 / 밤'처럼 갈리지 않게). 시간은 적지 않는다 */}
        <p className="min-w-0 break-keep text-[17px] font-extrabold leading-[1.38] tracking-[-0.03em]">
          {name},
          <br />
          {resume ? "이어서 들으시겠어요?" : "앵커가 읽어 드릴까요?"}
        </p>
      </div>
      {resume && pct > 0 && (
        <div aria-hidden="true" className="mx-0.5 -mt-0.5 h-1 overflow-hidden rounded-full bg-line">
          <div className="h-full rounded-full bg-mango" style={{ width: `${pct}%` }} />
        </div>
      )}
      <div className="flex gap-2">
        <button type="button" onClick={offer.dismiss} className="h-[50px] shrink-0 rounded-full bg-snow px-5 text-[15px] font-bold text-ink active:scale-[0.97]">
          괜찮아요
        </button>
        <button type="button" onClick={offer.accept} className="btn h-[50px] min-h-0 flex-1 px-4 text-[16px] font-extrabold">
          <IconPlay className="size-[18px]" />
          {resume ? "네, 이어 들을게요" : "네, 들을게요"}
        </button>
      </div>
    </section>
  );
}

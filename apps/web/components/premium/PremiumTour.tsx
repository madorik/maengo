"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { setPushEnabled } from "@/app/actions";
import { usePlayer } from "@/components/providers/PlayerProvider";
import { track } from "@/lib/analytics";
import {
  endTour,
  markUnlock,
  setPlayerMorph,
  setTourState,
  subscribeTour,
  TOUR_CLOSE_INSIGHT_EVENT,
  TOUR_FOLLOW_EVENT,
  tourState,
  UNLOCK_MS,
  type TourStep,
} from "@/lib/premium-tour";
import { registerThisBrowser } from "@/lib/web-push";

// Premium 혜택 보기의 안내 카드(남색, 'Premium 혜택 n/3 · 다음'). (app) 레이아웃에 두어 화면을 옮겨도 이어진다(lib/premium-tour.ts).
// 그 단계의 화면에 들어서면 풀리는 움직임을 한 번 보여 주고(data-unlock), 움직임이 끝날 때 카드를 올린다.
//   1 /report: 가려져 있던 이번 주 일정이 열렸다 → 다음
//   2 /today: (이슈 분석 상세가 열린 채) 결과 나오면 바로 알려 드릴까요? → 네, 받을게요(휴대폰 알림 허용 + 확인거리 결과 알림 켜기) → 다음
//   3 /today: 새 목소리로 브리핑을 들어 볼까요? → 들어 보기(재생 + 플레이어 맹고가 금빛으로) → 다 봤어요
// 카드는 시트가 열려 있으면 시트 안 바닥(Toast와 같이), 3단계는 아래 플레이어가 보이게 화면 위쪽.
// 끝까지 봐야 끝난다(2026-12-03 사용자 '✕ 없어, 혜택 다 끝까지 봐야 끝나게'): 그만 보기 버튼이 없고 '다 봤어요'로만 끝난다.
// 도중에 다른 화면으로 가면 어디서든 '아직 혜택 보기가 남았어요 · 이어 보기' 카드로 그 단계 화면에 돌려보낸다.

const PAGE: Record<TourStep, string> = { 1: "/report", 2: "/today", 3: "/today" };

/** 그릴 곳: 맨 위에 열린 <dialog>(이슈 분석 시트), 없으면 body */
function topLayer(): HTMLElement {
  const open = document.querySelectorAll<HTMLDialogElement>("dialog[open]");
  return open.length ? open[open.length - 1]! : document.body;
}

function useLayer(): HTMLElement | null {
  const subscribe = useCallback((cb: () => void) => {
    const mo = new MutationObserver(cb);
    mo.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["open"], childList: true });
    return () => mo.disconnect();
  }, []);
  return useSyncExternalStore(subscribe, topLayer, () => null);
}

export function PremiumTour() {
  const t = useSyncExternalStore(subscribeTour, tourState, () => null);
  const path = usePathname();
  const router = useRouter();
  const player = usePlayer();
  const layer = useLayer();
  /** 카드를 올린 단계(움직임이 끝난 뒤 타이머가 정한다) */
  const [readyFor, setReadyFor] = useState<TourStep | null>(null);
  const [busy, setBusy] = useState(false);
  /** 1단계인데 이번 주 리포트가 아직 없어(만들기 전) 풀릴 곳이 없다 */
  const [noReport, setNoReport] = useState(false);
  const step = t?.step ?? null;
  const here = !!step && path === PAGE[step];
  const shown = !!step && readyFor === step;

  // 그 단계의 화면에 들어설 때: 처음이면 풀리는 움직임(data-unlock)을 보여 주고 끝날 때 카드를 올린다. 다시 오면 카드만
  useEffect(() => {
    if (!step || !here) return;
    const cur = tourState();
    if (!cur) return;
    const timers: number[] = [];
    track("premium_tour", { step });
    // 마지막 '들어 보기'가 바로 나오게, 1단계부터 오늘 브리핑 첫 소식들의 새 목소리 음성을 미리 만들어 둔다(이미 만들었거나 만드는 중이면 건너뛴다).
    // Premium 회원이 적어 새 목소리(Gemini) 음성은 대개 아직 없다. 없으면 누른 순간 소식당 수십 초를 기다려야 했다
    player.warmToday(2);
    if ((step === 1 || step === 2) && !cur.played.includes(step)) {
      markUnlock(step);
      setTourState({ ...cur, played: [...cur.played, step] });
      // 1: 혜택 보기로 오면 가려졌던 일정(아직 지나지 않은 첫 일정)으로 내려 준다. 이번 주 리포트가 아직 없으면 풀 곳이 없으니 바로 카드만
      if (step === 1)
        timers.push(
          window.setTimeout(() => {
            const target = document.querySelector("[data-unlock-event]");
            if (target) return target.scrollIntoView({ block: "start" });
            markUnlock(null);
            setNoReport(true);
            setReadyFor(1);
          }, 300),
        );
      timers.push(window.setTimeout(() => setReadyFor(step), UNLOCK_MS[step]));
      timers.push(
        window.setTimeout(() => {
          if (document.documentElement.dataset.unlock === String(step)) markUnlock(null);
        }, UNLOCK_MS[step] + 2500),
      );
    } else {
      timers.push(window.setTimeout(() => setReadyFor(step), 0));
    }
    // 2: 오늘 브리핑에 이슈 분석이 없으면(열 이슈가 없으면) 건너뛴다. 있으면 InsightFlows가 열고 insightOpened를 남긴다
    if (step === 2) {
      timers.push(
        window.setTimeout(() => {
          const now = tourState();
          if (now?.step === 2 && !now.insightOpened) setTourState({ ...now, step: 3 });
        }, 1500),
      );
    }
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      if (document.documentElement.dataset.unlock === String(step)) markUnlock(null);
    };
    // player는 렌더마다 새 객체라 넣지 않는다(단계·화면이 바뀔 때만)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, here]);

  if (!t || !step || !layer) return null;
  // 그 단계 화면에선 풀리는 움직임이 끝난 뒤에 카드를 올린다. 결제 페이지에선 띄우지 않는다(고마워요 → 리포트로 넘어가는 사이에 비치지 않게)
  if (here ? !shown : path.startsWith("/premium")) return null;
  const cur = t;

  const next = () => {
    if (step === 1) {
      // 화면을 옮기기 전에 붙여야 이슈 분석 상세가 처음부터 잠긴 종으로 그려진다
      if (!cur.played.includes(2)) markUnlock(2);
      setTourState({ ...cur, step: 2 });
      router.push("/today");
    } else if (step === 2) {
      window.dispatchEvent(new Event(TOUR_CLOSE_INSIGHT_EVENT));
      setTourState({ ...cur, step: 3 });
    }
  };

  // 2단계 '네, 받을게요': 휴대폰 알림을 허용받고(이미 켜져 있으면 그대로), 열린 이슈의 확인거리 결과 알림을 모두 켠다
  const follow = async () => {
    setBusy(true);
    try {
      const r = await registerThisBrowser();
      if (r.ok) await setPushEnabled(true);
    } catch {}
    window.dispatchEvent(new Event(TOUR_FOLLOW_EVENT));
    setTourState({ ...cur, followed: true });
    setBusy(false);
  };

  // 3단계 '들어 보기': 새 목소리로 오늘 브리핑을 틀고, 떠 있는 플레이어의 맹고가 금빛으로 바뀐다(PlayerMango)
  const listen = () => {
    setPlayerMorph(true);
    player.playToday();
    setTourState({ ...cur, listened: true });
  };

  const done = () => {
    track("premium_tour", { step: "done" });
    endTour();
  };

  const card = !here
    ? { text: "아직 혜택 보기가 남았어요", label: "이어 보기", act: () => router.push(PAGE[step]) }
    : step === 1
      ? { text: noReport ? "이번 주 리포트를 전부 볼 수 있어요" : "가려져 있던 이번 주 일정이 모두 열렸어요", label: "다음", act: next }
      : step === 2
        ? cur.followed
          ? { text: "결과 기사가 나오는 그때 알려 드려요", label: "다음", act: next }
          : { text: "결과 나오면 바로 알려 드릴까요?", label: "네, 받을게요", act: () => void follow() }
        : cur.listened
          ? { text: "이제 Premium 목소리로 들려 드려요", label: "다 봤어요", act: done }
          : { text: "새 목소리로 브리핑을 들어 볼까요?", label: "들어 보기", act: listen };

  const inSheet = layer.tagName === "DIALOG";
  // 자리: 시트 안이면 시트 바닥, 3단계는 위(아래 플레이어가 보이게), 그 밖은 아래 메뉴·플레이어 버튼 위
  const place = inSheet
    ? "bottom-[max(16px,calc(env(safe-area-inset-bottom)+12px))]"
    : here && step === 3
      ? "top-[calc(env(safe-area-inset-top)+12px)]"
      : "bottom-[calc(max(var(--tabbar-h,0px),env(safe-area-inset-bottom)+4px)+88px)] lg:bottom-[100px]";

  return createPortal(
    <div role="status" className={`rise fixed inset-x-3 z-[60] mx-auto max-w-[480px] ${place}`}>
      <div className="flex items-center gap-3 rounded-[20px] bg-[#1F2340] py-3 pl-[18px] pr-3 text-white shadow-[0_14px_32px_rgb(31_35_64/0.32)] [--color-focus:#FFC23D]">
        <div className="min-w-0 flex-1">
          <p className="text-[12.5px] font-extrabold text-mango">{`Premium 혜택 ${step}/3`}</p>
          <p className="mt-0.5 break-keep text-[15px] font-bold leading-[1.45] tracking-[-0.02em]">{card.text}</p>
        </div>
        <button type="button" onClick={card.act} disabled={busy} className="btn min-h-11 shrink-0 px-4 text-[15px]">
          {card.label}
        </button>
      </div>
    </div>,
    layer,
  );
}

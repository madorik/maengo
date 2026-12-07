"use client";

import { useCallback, useEffect, useRef } from "react";
import { engineOf, waitSpeechLeftMs, waitUrl } from "@/lib/voice-samples";
import { waitTipAt, waitTips } from "./labels";
import { advanceWaitTip, peekWaitTip } from "./wait-tip";

// 앵커 브리핑·딥리서치 듣기의 기다림 안내 음성(2026-12-07 사용자 '앵커 브리핑, 딥리서치도 바로 나오는거 아니던데?? 특히 프리가 오래걸려. 안내 문구 들려주자').
// 오늘 소식 플레이어(PlayerProvider startWait·holdForWait)와 같은 안내 파일(public/voice-samples/wait-tip*.mp3)·문구·꿀팁 차례를 쓴다.
// - 누르는 탭 안에서 소리 없이 걸어 두고(iOS는 탭 밖에서 처음 트는 소리를 막는다) DELAY_MS 뒤에도 기다리는 중이면 처음부터 소리를 켠다
// - 음성이 열렸을 때 안내가 말하는 중이면 그 말을 끝낸 뒤 튼다(2026-12-01 사용자: 생성 중이라는 음성이 다 재생된 이후에 플레이되도록)

/**
 * 이만큼 지나도 소리가 안 나면 안내를 켠다. 미리 만들어 둔 음성(Premium 앵커 브리핑)은 1~2초 안에 열려 안내가 끼어들지 않게
 * (2026-12-07 사용자 '프리미엄은 1~2초 정도 기다리는듯해'. 오늘 소식은 WAIT_DELAY_MS 0.8초)
 */
export const WAIT_VOICE_DELAY_MS = 2500;

export interface WaitVoice {
  /** 기다리기 시작(탭 안에서 부른다) */
  start: () => void;
  /** 안내를 끈다(멈춤·실패·다른 소리로 넘어감) */
  stop: () => void;
  /**
   * 본 소리가 나기 시작했을 때('playing'). 안내가 말하는 중이면 본 소리를 멈춰 두고 그 말이 끝나면 다시 튼다(true).
   * 아니면 안내를 끄고 false
   */
  ready: (main: HTMLAudioElement) => boolean;
  /** 안내가 하던 말을 끝내려고 본 소리를 멈춰 둔 동안 true(그 멈춤을 사용자의 멈춤으로 보지 않게) */
  holding: () => boolean;
}

/** premium: 듣는 사람의 플랜(안내 파일이 다르다). skipPremiumTip: 딥리서치를 기다릴 때 '딥리서치도 귀로' 꿀팁을 건너뛴다 */
export function useWaitVoice(premium: boolean, { skipPremiumTip = false }: { skipPremiumTip?: boolean } = {}): WaitVoice {
  const ref = useRef<HTMLAudioElement | null>(null);
  const onRef = useRef(false);
  const holdRef = useRef(false);
  const startedRef = useRef(0);
  const tipRef = useRef(0);
  const timerRef = useRef<number | undefined>(undefined);
  const holdTimerRef = useRef<number | undefined>(undefined);

  const stop = useCallback(() => {
    onRef.current = false;
    holdRef.current = false;
    window.clearTimeout(timerRef.current);
    window.clearTimeout(holdTimerRef.current);
    const w = ref.current;
    if (w && !w.paused) w.pause();
    // 꿀팁 단계까지 기다렸으면 다음 번호로(오늘 소식 플레이어와 같은 차례, lib/player/wait-tip.ts)
    if (startedRef.current && Date.now() - startedRef.current >= WAIT_VOICE_DELAY_MS + waitTipAt(premium)) advanceWaitTip(premium);
    startedRef.current = 0;
  }, [premium]);

  const start = useCallback(() => {
    const w = (ref.current ??= new Audio());
    let tip = peekWaitTip(premium);
    if (skipPremiumTip && waitTips(premium)[tip]?.premiumOnly) {
      advanceWaitTip(premium);
      tip = peekWaitTip(premium);
    }
    tipRef.current = tip;
    const url = waitUrl(engineOf(premium), tip);
    if (w.getAttribute("src") !== url) {
      w.src = url;
      w.load();
    }
    onRef.current = true;
    holdRef.current = false;
    startedRef.current = Date.now();
    window.clearTimeout(timerRef.current);
    window.clearTimeout(holdTimerRef.current);
    w.muted = true;
    w.currentTime = 0;
    w.play().catch(() => {});
    timerRef.current = window.setTimeout(() => {
      if (!onRef.current) return;
      w.currentTime = 0;
      w.muted = false;
    }, WAIT_VOICE_DELAY_MS);
  }, [premium, skipPremiumTip]);

  const ready = useCallback(
    (main: HTMLAudioElement) => {
      const w = ref.current;
      if (holdRef.current) return true;
      if (!onRef.current || !w || w.paused || w.muted) {
        if (onRef.current) stop();
        return false;
      }
      const left = waitSpeechLeftMs(engineOf(premium), tipRef.current, w.currentTime * 1000);
      if (left <= 0) {
        stop();
        return false;
      }
      holdRef.current = true;
      main.pause();
      holdTimerRef.current = window.setTimeout(() => {
        stop();
        main.play().catch(() => {});
      }, left);
      return true;
    },
    [premium, stop],
  );

  const holding = useCallback(() => holdRef.current, []);

  // 화면을 떠나면 끈다
  useEffect(() => () => stop(), [stop]);

  return { start, stop, ready, holding };
}

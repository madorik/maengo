"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { slotName } from "@maengo/core/sections";
import { withBase } from "@/lib/base-path";
import { requestPlayerExpand, requestPlayerOpen } from "@/lib/float-dock";
import { hideMedia, showMedia } from "@/lib/native/media";
import { paraAt, paraStarts } from "@/lib/player/anchor-time";
import { setProgram } from "@/lib/player/program";
import { usePlayer } from "./PlayerProvider";
import { useProfile } from "./ProfileProvider";
import { useToday } from "./TodayProvider";

// 앵커 브리핑 짝 플레이어(2026-12-06 사용자 '오늘 플레이어를 브리핑이랑 오늘 소식 둘 다 가능하게, ux 관점에서 잘, 브리핑 도착 알림 받고 들어온 사람은 앵커 브리핑으로').
// 오늘 플레이어(components/listen/ListenWidget.tsx)의 막대·창이 '앵커 브리핑' 쪽을 고르면 이걸 보여 주고 조작한다(lib/player/program.ts).
// 오늘 소식(PlayerProvider)과는 <audio>를 따로 쓰고, 한쪽이 재생하면 다른 쪽은 멈춘다(소리가 겹치지 않게). 잠금 화면·이어폰 버튼은 공용 자리(lib/native/media.ts)를 'anchor'로 받는다.
// - 원고: GET /api/briefing/anchor-script(Premium 전부, Free 첫머리만). 음성: Premium /api/briefing/anchor-audio, Free /api/briefing/anchor-preview(첫머리 20~30초)
// - 누르는 순간 파일 주소를 걸고 play()를 부른다(iOS 자동 재생 정책). 미리 못 만든 음성은 서버가 만든 뒤 그대로 시작된다(수십 초, 그동안 '준비하고 있어요')
// - Premium이 끝까지 들으면 '다 들으면 오늘 소식 이어 듣기'(기본 켬)대로 오늘 소식으로 넘어가 이어 튼다. Free는 앞부분이 끝나면 창이 Premium·오늘 소식을 묻는다
// - 이슈 분석 제목 옆 '앵커 브리핑' 버튼(components/today/AnchorButton.tsx)은 start: 앵커 쪽으로 바꾸고 플레이어를 막대로 펼친 뒤 재생

export type AnchorStatus = "idle" | "loading" | "playing" | "paused" | "done" | "error";

export interface AnchorScript {
  paragraphs: string[];
  /** 그 브리핑 이슈 이름 앞 둘('…부터 …까지') */
  topics: string[];
  /** Free: 가린 문단 수(첫머리 뒤) */
  hidden: number;
}

export interface AnchorApi {
  /** Free: 첫머리만 듣는다 */
  preview: boolean;
  status: AnchorStatus;
  posMs: number;
  durMs: number;
  script: AnchorScript | null;
  scriptState: "idle" | "loading" | "ready" | "none" | "error";
  /** 문단마다 시작 시각 어림(ms)과 지금 문단 */
  starts: number[];
  cur: number;
  /** 그 브리핑 이름('출근길'·'퇴근길')과 날짜 */
  slotLabel: string;
  date: string;
  autoContinue: boolean;
  setAutoContinue: (on: boolean) => void;
  loadScript: () => void;
  toggle: () => void;
  play: () => void;
  pause: () => void;
  seekTo: (ms: number) => void;
  skipBy: (deltaMs: number) => void;
  goPara: (i: number) => void;
  /** 이슈 분석 제목 옆 버튼: 앵커 쪽으로 바꾸고 플레이어를 펼쳐 재생. 탭 안에서 부른다 */
  start: () => void;
  /** 오늘 소식으로 넘어가 튼다(Free '오늘 소식 듣기', Premium 끝난 뒤). 탭 안에서 부르면 iOS 웹도 바로 소리가 난다 */
  continueToday: () => void;
}

const AnchorContext = createContext<AnchorApi | null>(null);
const CONTINUE_KEY = "maengo_anchor_continue";
/** 앵커 소리가 이만큼(초) 나면 '들음'으로 남긴다(잘못 눌렀다 바로 끈 것은 빼려고) */
const HEARD_SEC = 10;
/** 음성을 기다리다 실패하면 다시 거는 간격. 서버는 그동안 계속 만들고 저장해 두어 다시 걸면 바로 열린다(안드로이드 앱이 오래 기다리다 실패했다, 2026-12-06) */
const RETRY_MS = [2000, 5000];

export function AnchorProvider({ children }: { children: React.ReactNode }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const player = usePlayer();
  const preview = !useProfile().audio;
  const { data } = useToday();
  const date = data.date;
  const slot = data.slot ?? "am";
  const key = `${date}:${slot}`;
  const [status, setStatus] = useState<AnchorStatus>("idle");
  const [posMs, setPosMs] = useState(0);
  const [durMs, setDurMs] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; state: AnchorApi["scriptState"]; script: AnchorScript | null }>({ key: "", state: "idle", script: null });
  const [autoContinue, setAutoContinueState] = useState(() => {
    try {
      return localStorage.getItem(CONTINUE_KEY) !== "0";
    } catch {
      return true;
    }
  });
  /** 지금 걸어 둔 파일의 브리핑·목소리·플랜(바뀌면 다음 재생 때 다시 건다) */
  const srcKeyRef = useRef("");
  /** 지금 걸어 둔 파일 주소(다시 걸 때 같은 주소에 몇 번째인지 붙인다)와 다시 건 횟수 */
  const srcUrlRef = useRef("");
  const retryRef = useRef(0);
  const retryTimerRef = useRef<number | undefined>(undefined);
  /** 다시 걸 예정인 동안 true(그사이 거절된 play()가 '오류'로 바꾸지 않게) */
  const retryingRef = useRef(false);
  const playerRef = useRef(player);
  const continueRef = useRef(autoContinue);
  const loadScriptRef = useRef<() => void>(() => {});
  /** 지금 브리핑(날짜·때)과, '들음'을 이미 남긴 브리핑(같은 브리핑은 한 번만) */
  const whereRef = useRef({ date, slot, key });
  const heardRef = useRef("");
  useEffect(() => {
    playerRef.current = player;
    continueRef.current = autoContinue;
    whereRef.current = { date, slot, key };
  });

  // 브리핑이 바뀌면(출근길 → 퇴근길) 처음부터
  const [shownKey, setShownKey] = useState(key);
  if (shownKey !== key) {
    setShownKey(key);
    setStatus("idle");
    setPosMs(0);
    setDurMs(0);
  }
  useEffect(() => {
    const a = audioRef.current;
    if (!a || srcKeyRef.current === "" || srcKeyRef.current.startsWith(`${key}:`)) return;
    a.pause();
    a.removeAttribute("src");
    a.load();
    srcKeyRef.current = "";
  }, [key]);

  const script = loaded.key === key ? loaded.script : null;
  const scriptState = loaded.key === key ? loaded.state : "idle";

  const loadScript = useCallback(() => {
    if (loaded.key === key && (loaded.state === "loading" || loaded.state === "ready" || loaded.state === "none")) return;
    setLoaded({ key, state: "loading", script: null });
    fetch(withBase(`/api/briefing/anchor-script?d=${date}&slot=${slot}`))
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const j = (await res.json()) as { paragraphs: string[] | null; topics: string[]; hidden: number };
        setLoaded(j.paragraphs?.length ? { key, state: "ready", script: { paragraphs: j.paragraphs, topics: j.topics ?? [], hidden: j.hidden ?? 0 } } : { key, state: "none", script: null });
      })
      .catch(() => setLoaded({ key, state: "error", script: null }));
  }, [loaded.key, loaded.state, key, date, slot]);

  useEffect(() => {
    loadScriptRef.current = loadScript;
  });

  const play = useCallback(() => {
    const a = audioRef.current;
    if (!a) return;
    const srcKey = `${key}:${player.voice}:${preview ? "p" : "f"}`;
    if (srcKeyRef.current !== srcKey || status === "error") {
      srcUrlRef.current = withBase(`/api/briefing/${preview ? "anchor-preview" : "anchor-audio"}?d=${date}&slot=${slot}&voice=${player.voice}`);
      a.src = srcUrlRef.current;
      srcKeyRef.current = srcKey;
      retryRef.current = 0;
    }
    if (status === "done") a.currentTime = 0;
    if (player.status === "playing") player.pause();
    setStatus("loading");
    // 재생이 거절되면(소리를 못 여는 등) 오류로. 다른 재생으로 끊긴 것(AbortError)은 이벤트가 정한다
    a.play().catch((e: unknown) => (e as Error)?.name !== "AbortError" && !retryingRef.current && setStatus("error"));
    // 원고는 원고가 이미 있을 때만 바로 받고, 없으면 소리가 열린 뒤에 받는다(음성 요청과 원고 요청이 원고를 두 번 쓰지 않게)
    if (loaded.key === key || a.readyState > 0) loadScript();
  }, [key, date, slot, preview, player, status, loadScript, loaded.key]);

  const pause = useCallback(() => audioRef.current?.pause(), []);
  const toggle = useCallback(() => (status === "playing" || status === "loading" ? pause() : play()), [status, pause, play]);

  const seekTo = useCallback((ms: number) => {
    const a = audioRef.current;
    if (!a || !a.getAttribute("src")) return;
    a.currentTime = Math.max(0, ms / 1000);
    setPosMs(Math.max(0, ms));
  }, []);
  const skipBy = useCallback((d: number) => seekTo((audioRef.current?.currentTime ?? 0) * 1000 + d), [seekTo]);

  const starts = useMemo(() => paraStarts(script?.paragraphs ?? [], durMs), [script, durMs]);
  const cur = durMs ? paraAt(starts, posMs) : 0;
  const goPara = useCallback(
    (i: number) => {
      const at = starts[Math.max(0, Math.min(i, starts.length - 1))] ?? 0;
      if (status === "idle" || status === "done" || status === "error") {
        play();
        // 파일이 열린 뒤 옮긴다(길이를 알아야 문단 자리를 안다)
        const a = audioRef.current;
        if (a && at > 0) a.addEventListener("loadedmetadata", () => (a.currentTime = at / 1000), { once: true });
        return;
      }
      seekTo(at);
      if (status === "paused") play();
    },
    [starts, status, play, seekTo],
  );

  const continueToday = useCallback(() => {
    audioRef.current?.pause();
    setProgram("today");
    playerRef.current.playToday();
  }, []);

  const start = useCallback(() => {
    setProgram("anchor");
    requestPlayerExpand();
    if (status !== "playing" && status !== "loading") play();
  }, [status, play]);

  const setAutoContinue = useCallback((on: boolean) => {
    setAutoContinueState(on);
    try {
      localStorage.setItem(CONTINUE_KEY, on ? "1" : "0");
    } catch {}
  }, []);

  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    const on = (type: string, fn: () => void) => {
      a.addEventListener(type, fn);
      return () => a.removeEventListener(type, fn);
    };
    const offs = [
      on("playing", () => {
        retryRef.current = 0;
        setStatus("playing");
      }),
      // 다시 걸 예정이면 멈춤으로 바꾸지 않는다(계속 '준비하고 있어요')
      on("pause", () => !retryingRef.current && setStatus((s) => (s === "error" || s === "done" ? s : "paused"))),
      on("waiting", () => setStatus("loading")),
      on("timeupdate", () => {
        setPosMs(a.currentTime * 1000);
        // 소리가 실제로 HEARD_SEC 넘게 나면 '앵커 들음'을 남긴다(관리자 '가입 다음 날 다시 들은 사람'에 같이 센다, app/api/anchor/heard)
        const w = whereRef.current;
        if (a.currentTime >= HEARD_SEC && heardRef.current !== w.key) {
          heardRef.current = w.key;
          fetch(withBase("/api/anchor/heard"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ date: w.date, slot: w.slot }), keepalive: true }).catch(() => {
            heardRef.current = "";
          });
        }
      }),
      on("loadedmetadata", () => {
        setDurMs(Number.isFinite(a.duration) ? a.duration * 1000 : 0);
        loadScriptRef.current();
      }),
      on("durationchange", () => setDurMs(Number.isFinite(a.duration) ? a.duration * 1000 : 0)),
      on("ended", () => {
        setStatus("done");
        setPosMs(0);
        a.currentTime = 0;
        // Premium이 끝까지 들었으면 오늘 소식으로 이어 간다(창의 '다 들으면 오늘 소식 이어 듣기'). Free는 창이 묻는다
        if (!a.src.includes("anchor-preview")) {
          if (continueRef.current) {
            setProgram("today");
            playerRef.current.playToday();
          }
          return;
        }
        // Free 앞부분이 끝나면 창을 열어 'Premium으로 끝까지 / 오늘 소식은 무료로'를 묻는다(막대만으로는 안 보인다)
        requestPlayerOpen();
      }),
      on("error", () => {
        // 기다리다 실패했으면 잠시 뒤 같은 음성을 다시 건다(두 번까지). 그래도 안 되면 '다시 눌러 주세요'
        const n = retryRef.current;
        if (n < RETRY_MS.length && srcUrlRef.current) {
          retryRef.current = n + 1;
          retryingRef.current = true;
          setStatus("loading");
          retryTimerRef.current = window.setTimeout(() => {
            retryingRef.current = false;
            a.src = `${srcUrlRef.current}&retry=${n + 1}`;
            a.play().catch((e: unknown) => (e as Error)?.name !== "AbortError" && !retryingRef.current && setStatus("error"));
          }, RETRY_MS[n]);
          return;
        }
        setStatus("error");
      }),
    ];
    return () => {
      offs.forEach((off) => off());
      window.clearTimeout(retryTimerRef.current);
    };
  }, []);

  // 오늘 소식을 틀면 앵커 브리핑은 멈춘다
  useEffect(() => {
    if (player.status === "playing") audioRef.current?.pause();
  }, [player.status]);

  // 잠금 화면·이어폰 버튼(듣는 동안만 'anchor'가 받는다)
  const slotLabel = slotName(slot, date);
  const active = status === "playing" || status === "paused";
  useEffect(() => {
    if (!active) return hideMedia("anchor");
    const a = audioRef.current;
    showMedia(
      "anchor",
      { title: "앵커 브리핑", album: `${slotLabel} 브리핑`, playing: status === "playing", position: a?.currentTime ?? 0, duration: durMs / 1000, rate: 1 },
      (action, seekTime) => {
        const el = audioRef.current;
        if (!el) return;
        if (action === "play") void el.play().catch(() => {});
        else if (action === "pause") el.pause();
        else if (action === "seekbackward") el.currentTime = Math.max(0, el.currentTime - 15);
        else if (action === "seekforward") el.currentTime = el.currentTime + 15;
        else if (action === "seekto" && seekTime !== undefined) el.currentTime = seekTime;
      },
    );
  }, [active, status, slotLabel, durMs]);
  useEffect(() => () => hideMedia("anchor"), []);

  const api = useMemo<AnchorApi>(
    () => ({ preview, status, posMs, durMs, script, scriptState, starts, cur, slotLabel, date, autoContinue, setAutoContinue, loadScript, toggle, play, pause, seekTo, skipBy, goPara, start, continueToday }),
    [preview, status, posMs, durMs, script, scriptState, starts, cur, slotLabel, date, autoContinue, setAutoContinue, loadScript, toggle, play, pause, seekTo, skipBy, goPara, start, continueToday],
  );

  return (
    <AnchorContext.Provider value={api}>
      {children}
      <audio ref={audioRef} preload="none" />
    </AnchorContext.Provider>
  );
}

export function useAnchor(): AnchorApi {
  const ctx = useContext(AnchorContext);
  if (!ctx) throw new Error("useAnchor는 AnchorProvider 안에서만 쓸 수 있어요");
  return ctx;
}

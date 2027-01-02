"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { anchorFull, PREVIEW_TAIL } from "@maengo/core/briefing-script";
import { slotName } from "@maengo/core/sections";
import { track } from "@/lib/analytics";
import { withBase } from "@/lib/base-path";
import { checkBooster } from "@/lib/booster-check";
import { requestPlayerExpand, requestPlayerOpen } from "@/lib/float-dock";
import { anchorArtwork, hideMedia, showMedia } from "@/lib/native/media";
import { listenStep, paraAt, paraStarts } from "@/lib/player/anchor-time";
import { onOtherPlaying, SOUND, tellPlaying } from "@/lib/player/sounds";
import { briefingKey, setProgram } from "@/lib/player/program";
import { useWaitVoice } from "@/lib/player/use-wait-voice";
import { whenVisible } from "@/lib/when-visible";
import { usePlayer } from "./PlayerProvider";
import { useProfile } from "./ProfileProvider";
import { useToday } from "./TodayProvider";

// 앵커 브리핑 짝 플레이어(2026-12-06 사용자 '오늘 플레이어를 브리핑이랑 오늘 소식 둘 다 가능하게, ux 관점에서 잘, 브리핑 도착 알림 받고 들어온 사람은 앵커 브리핑으로').
// 오늘 플레이어(components/listen/ListenWidget.tsx)의 막대·창이 '앵커 브리핑' 쪽을 고르면 이걸 보여 주고 조작한다(lib/player/program.ts).
// 오늘 소식(PlayerProvider)과는 <audio>를 따로 쓰고, 한쪽이 재생하면 다른 쪽은 멈춘다(소리가 겹치지 않게). 잠금 화면·이어폰 버튼은 공용 자리(lib/native/media.ts)를 'anchor'로 받는다.
// - 원고: GET /api/briefing/anchor-script(Premium 전부, Free 첫머리만). 음성: Premium /api/briefing/anchor-audio, Free /api/briefing/anchor-preview(첫머리 20~30초)
//   2026-12-25부터 Free도 출근길(주말 오전)은 Premium처럼 전부(core/briefing-script anchorFull), 첫머리는 퇴근길만
// - 누르는 순간 파일 주소를 걸고 play()를 부른다(iOS 자동 재생 정책). 미리 못 만든 음성은 서버가 만든 뒤 그대로 시작된다(수십 초, 그동안 '준비하고 있어요')
// - Premium이 끝까지 들으면 '다 들으면 오늘 소식 이어 듣기'(기본 켬)대로 오늘 소식으로 넘어가 순서대로 이어 튼다.
//   Free는 앞부분(끝에 앵커가 '끝까지는 프리미엄에서…' 한 마디)이 끝나면 오늘 소식을 무료로 들을 수 있을 때 저절로 이어 간다(2026-12-07 사용자 '위에 고칠것 전부 다 고쳐' — 서비스 핵심 점검 3번:
//   알림을 누르고 들어온 Free가 20초 뒤 소리가 끊겨 화면을 끈 채로는 거기서 끝났다). 그날 무료 브리핑을 이미 다른 때 들었으면 전처럼 창이 Premium을 묻는다
//   화면을 끈 채로도 이어지게(2026-12-07 사용자 '앵커 브리핑 다 들으면 자동으로 오늘 소식 순서대로 재생되게'): 듣는 동안 첫 소식 음성을 미리 만들어 두고,
//   넘어가는 사이 잠금 화면·안드로이드 알림(포그라운드 서비스)을 내리지 않는다
// - 아래 고정 막대(components/listen/ListenWidget.tsx)의 앵커 재생 버튼은 start('bar'): 앵커 쪽으로 바꾸고 막대를 펼친 뒤 재생(2026-12-19 시안 A2 '막대가 유일한 입구': 이슈 분석 제목 옆 '앵커 브리핑' 버튼은 없앴다)
// - 음성을 기다리는 동안 오늘 소식과 같은 안내 음성을 들려준다(lib/player/use-wait-voice.ts, 2026-12-07 사용자 '특히 프리가 오래걸려. 안내 문구 들려주자').
//   미리 만든 음성(1~2초)은 안내 없이 바로 나온다
// - 오늘 소식으로 저절로 넘어갈 때는 사이에 앵커가 '다음은 오늘 소식입니다.'라고 한다(2026-12-08 사용자, api/briefing/bridge). 앞뒤 쉼은 파일 안에 있다.
//   같은 <audio>로 이어 틀어 화면을 끈 채로도 끊기지 않게 하고, 그 말이 끝나면 오늘 소식을 듣다 만 자리부터 튼다(playToday). 말을 못 받으면 말 없이 넘어간다

export type AnchorStatus = "idle" | "loading" | "playing" | "paused" | "done" | "error";

export interface AnchorScript {
  paragraphs: string[];
  /** 그 브리핑 이슈 이름 앞 둘('…부터 …까지') */
  topics: string[];
  /** Free: 가린 문단 수(첫머리 뒤) */
  hidden: number;
  /** 문단마다 그 이야기의 기사(둘까지, 없으면 빈 배열, 2026-12-12 듣기에서 기사로 가는 다리) */
  links: ScriptLink[][];
}

export interface ScriptLink {
  token: string;
  title: string;
}

export interface AnchorApi {
  /** Free: 첫머리만 듣는다 */
  preview: boolean;
  /** 오늘 소식을 무료로 끝까지 들을 수 있는지(Premium이거나 Free의 오늘 무료 브리핑, lib/listen-free.ts) */
  todayFree: boolean;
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
  /**
   * 아래 막대의 재생 버튼·앱을 열 때 듣기 권유·기능 안내: 앵커 쪽으로 바꾸고 플레이어를 펼쳐 재생. 탭 안에서 부른다.
   * from: 어디서 눌렀는지(GA4 listen_start의 where, 2026-12-12)
   */
  start: (from?: string) => void;
  /** 오늘 소식으로 넘어가 튼다(Free '오늘 소식 듣기', Premium 끝난 뒤). 탭 안에서 부르면 iOS 웹도 바로 소리가 난다 */
  continueToday: () => void;
}

const AnchorContext = createContext<AnchorApi | null>(null);
const CONTINUE_KEY = "maengo_anchor_continue";
/** 앵커 소리가 이만큼(초) 나면 '들음'으로 남긴다(잘못 눌렀다 바로 끈 것은 빼려고) */
const HEARD_SEC = 10;
/** 음성을 기다리다 실패하면 다시 거는 간격. 서버는 그동안 계속 만들고 저장해 두어 다시 걸면 바로 열린다(안드로이드 앱이 오래 기다리다 실패했다, 2026-12-06) */
const RETRY_MS = [2000, 5000];
/** 다 듣고 오늘 소식으로 넘길 때, 오늘 소식이 이 안에 잠금 화면 자리를 가져가지 못했으면(재생이 막힘 등) 앵커 자리를 내린다 */
const HANDOFF_MS = 10_000;
/** 미리 듣기가 끝났을 때 핫부스터를 이만큼만 기다리고, 못 뜨면 창을 열어 묻는다(핫부스터는 그 창을 닫을 때 다시 묻는다, ListenWidget close) */
const BOOSTER_WAIT_MS = 3000;

/** '앵커 들음'과 어디까지 들었는지 남긴다(app/api/anchor/heard). 화면을 닫아도 가게 keepalive. 서버 오류는 다시 보내지 않는다(전처럼 연결이 끊겼을 때만) */
function postHeard(w: { date: string; slot: string }, pct: number, preview: boolean): Promise<unknown> {
  return fetch(withBase("/api/anchor/heard"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ date: w.date, slot: w.slot, pct, preview }),
    keepalive: true,
  });
}

export function AnchorProvider({ children }: { children: React.ReactNode }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const player = usePlayer();
  const { audio: premium, firstDay } = useProfile();
  const { data, briefingFree } = useToday();
  const firstToday = data.items[0]?.clusterId;
  const todayFree = firstToday != null && briefingFree(firstToday);
  const [status, setStatus] = useState<AnchorStatus>("idle");
  const [posMs, setPosMs] = useState(0);
  const [durMs, setDurMs] = useState(0);
  // 브리핑이 바뀌면(출근길 → 퇴근길) 새 브리핑을 처음부터. 소리가 나는 동안은 끊지 않고 다 듣거나 멈춘 뒤에 바꾼다
  // (2027-01-02: 7시 5분에 어제 퇴근길을 듣던 사람은 출근길이 도착하는 순간 말 중간에 소리가 끊겼다. 오늘 소식 플레이어는 전부터 미뤘다)
  const liveDate = data.date;
  const liveSlot = data.slot ?? "am";
  const liveKey = briefingKey(liveDate, liveSlot);
  const [shown, setShown] = useState({ date: liveDate, slot: liveSlot, key: liveKey });
  if (shown.key !== liveKey && status !== "playing" && status !== "loading") {
    setShown({ date: liveDate, slot: liveSlot, key: liveKey });
    setStatus("idle");
    setPosMs(0);
    setDurMs(0);
  }
  const { date, slot, key } = shown;
  // Free는 퇴근길(주말 오후)만 첫머리, 출근길은 끝까지(2026-12-25 core/briefing-script anchorFull). 가입 24시간 안이면 퇴근길도 끝까지(firstDayOf, 서버가 화면을 그릴 때 정한다)
  const preview = !anchorFull(premium, slot, !!firstDay);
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
  /**
   * 파일이 열리면 옮겨 갈 자리(그 파일 srcKey에서만): 끊긴 자리(초) 또는 고른 문단. 전엔 망이 끊겼다 이어지면 2분 30초를 듣던 사람도 처음부터 다시 들었고,
   * 다 들은 뒤 문단을 누르면 거기가 아니라 처음부터 나왔다(2027-01-02)
   */
  const resumeRef = useRef<{ key: string; sec?: number; para?: number } | null>(null);
  const playerRef = useRef(player);
  const continueRef = useRef(autoContinue);
  const todayFreeRef = useRef(todayFree);
  const premiumRef = useRef(premium);
  const loadScriptRef = useRef<() => void>(() => {});
  const playRef = useRef<() => void>(() => {});
  const pauseRef = useRef<() => void>(() => {});
  /** 지금 브리핑(날짜·때)과, '들음'을 이미 남긴 브리핑(같은 브리핑은 한 번만) */
  const whereRef = useRef({ date, slot, key });
  /** 듣는 동안 새 브리핑이 도착해 기다리는 중인지(다 들으면 오늘 소식으로 넘어가지 않고 새 브리핑을 보여 준다) */
  const newerRef = useRef(false);
  const startsRef = useRef<(ms: number) => number[]>(() => []);
  const heardRef = useRef("");
  /** 그 브리핑에서 어디까지 들었다고 남겼는지(25·50·75·100, 2026-12-12 듣기·읽기 점검) */
  const pctRef = useRef({ key: "", pct: 0 });
  /** 이어 들을 오늘 소식 첫 소식 음성을 미리 만들라고 한 브리핑(같은 브리핑은 한 번만) */
  const warmedRef = useRef("");
  /** 다음 재생을 어디서 눌렀는지(start의 from). 처음 틀 때 listen_start에 where로 붙이고 비운다 */
  const fromRef = useRef<string | undefined>(undefined);
  /** 다 듣고 오늘 소식으로 넘기는 중(잠금 화면·알림 자리를 내리지 않고 오늘 플레이어가 가져가게) */
  const handoffRef = useRef(false);
  /** 넘어가는 말('다음은 오늘 소식입니다.')을 트는 중. 그동안 앵커의 위치·길이·상태를 건드리지 않는다 */
  const bridgingRef = useRef(false);
  const wait = useWaitVoice(!preview);
  const waitRef = useRef(wait);
  useEffect(() => {
    waitRef.current = wait;
    playerRef.current = player;
    continueRef.current = autoContinue;
    todayFreeRef.current = todayFree;
    premiumRef.current = premium;
    whereRef.current = { date, slot, key };
    newerRef.current = key !== liveKey;
  });

  useEffect(() => {
    const a = audioRef.current;
    if (!a || srcKeyRef.current === "" || srcKeyRef.current.startsWith(`${key}:`)) return;
    bridgingRef.current = false;
    waitRef.current.stop();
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
        const j = (await res.json()) as { paragraphs: string[] | null; topics: string[]; hidden: number; links?: ScriptLink[][] };
        const ps = j.paragraphs;
        // links는 2026-12-12부터(그 전 서버는 없다)
        const links = ps?.map((_, i) => (Array.isArray(j.links?.[i]) ? j.links[i]! : []));
        setLoaded(ps?.length ? { key, state: "ready", script: { paragraphs: ps, topics: j.topics ?? [], hidden: j.hidden ?? 0, links: links ?? [] } } : { key, state: "none", script: null });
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
    // 넘어가는 말을 트던 중이면 그만두고 앵커 파일을 다시 건다(srcKeyRef는 넘어갈 때 비워 둔다)
    bridgingRef.current = false;
    if (srcKeyRef.current !== srcKey || status === "error") {
      srcUrlRef.current = withBase(`/api/briefing/${preview ? "anchor-preview" : "anchor-audio"}?d=${date}&slot=${slot}&voice=${player.voice}`);
      a.src = srcUrlRef.current;
      srcKeyRef.current = srcKey;
      retryRef.current = 0;
    }
    if (resumeRef.current?.key !== srcKey) resumeRef.current = null;
    if (status === "done") a.currentTime = 0;
    // 처음(또는 다 들은 뒤 다시) 틀 때만 센다. 멈췄다 다시 누른 것은 빼고(오늘 플레이어와 같게), Free 앞부분은 anchor_preview
    const where = fromRef.current;
    fromRef.current = undefined;
    if (status === "idle" || status === "done") track("listen_start", { mode: preview ? "anchor_preview" : "anchor", slot, ...(where ? { where } : {}) });
    if (player.status === "playing" || player.preparing || player.starting) player.pause();
    setStatus("loading");
    // 아직 열리지 않은 음성(서버가 만드는 중일 수 있다)이면 기다림 안내를 걸어 둔다(탭 안에서)
    if (a.readyState < 2) wait.start();
    // 재생이 거절되면(소리를 못 여는 등) 오류로. 다른 재생으로 끊긴 것(AbortError)은 이벤트가 정한다
    a.play().catch((e: unknown) => {
      if ((e as Error)?.name === "AbortError" || retryingRef.current) return;
      wait.stop();
      setStatus("error");
    });
    // 원고는 원고가 이미 있을 때만 바로 받고, 없으면 소리가 열린 뒤에 받는다(음성 요청과 원고 요청이 원고를 두 번 쓰지 않게)
    if (loaded.key === key || a.readyState > 0) loadScript();
  }, [key, date, slot, preview, player, status, loadScript, loaded.key, wait]);

  const pause = useCallback(() => {
    waitRef.current.stop();
    // 끊겨서 다시 걸기를 기다리던 중이면 그만둔다(몇 초 뒤 저절로 나오지 않게). 다음에 누르면 파일을 다시 걸고 끊긴 자리부터
    if (retryingRef.current) {
      window.clearTimeout(retryTimerRef.current);
      retryingRef.current = false;
      srcKeyRef.current = "";
    }
    audioRef.current?.pause();
    // 기다림 안내가 말하는 중이거나 다시 걸기를 기다리는 중이면 소리가 이미 멈춰 있어 pause 이벤트가 오지 않는다. 상태를 직접 바꾼다
    // (2027-01-02: 안내가 말하는 중에 멈추면 '준비하고 있어요'에 갇혀 다시 눌러도 나오지 않았다)
    setStatus((s) => (s === "playing" || s === "loading" ? "paused" : s));
  }, []);
  const toggle = useCallback(() => (status === "playing" || status === "loading" ? pause() : play()), [status, pause, play]);
  useEffect(() => {
    playRef.current = play;
    pauseRef.current = pause;
  });

  const seekTo = useCallback((ms: number) => {
    const a = audioRef.current;
    if (!a || !a.getAttribute("src")) return;
    a.currentTime = Math.max(0, ms / 1000);
    setPosMs(Math.max(0, ms));
  }, []);
  const skipBy = useCallback((d: number) => seekTo((audioRef.current?.currentTime ?? 0) * 1000 + d), [seekTo]);

  // Free 미리 듣기 음성은 끝에 앵커 한 마디(PREVIEW_TAIL)가 더 있다(화면 원고엔 없다)
  const startsAt = useCallback(
    (ms: number) => {
      const ps = script?.paragraphs ?? [];
      return paraStarts(preview && ps.length ? [...ps, PREVIEW_TAIL] : ps, ms).slice(0, ps.length);
    },
    [script, preview],
  );
  const starts = useMemo(() => startsAt(durMs), [startsAt, durMs]);
  useEffect(() => {
    startsRef.current = startsAt;
  }, [startsAt]);
  const cur = durMs ? paraAt(starts, posMs) : 0;
  const goPara = useCallback(
    (i: number) => {
      const para = Math.max(0, Math.min(i, starts.length - 1));
      const at = starts[para] ?? 0;
      if (status === "idle" || status === "done" || status === "error") {
        play();
        const a = audioRef.current;
        if (!a) return;
        // 이미 열린 파일(다 들은 뒤)이면 바로, 아니면 파일이 열린 뒤 옮긴다(길이를 알아야 문단 자리를 안다)
        if (a.readyState >= 1) seekTo(at);
        else resumeRef.current = { key: srcKeyRef.current, para };
        return;
      }
      seekTo(at);
      if (status === "paused") play();
    },
    [starts, status, play, seekTo],
  );

  const continueToday = useCallback(() => {
    bridgingRef.current = false;
    waitRef.current.stop();
    audioRef.current?.pause();
    // 이 브리핑에서만 오늘 소식 쪽(다음 브리핑엔 다시 앵커부터, lib/player/program.ts)
    setProgram("today", { briefing: whereRef.current.key });
    playerRef.current.playToday();
  }, []);

  const start = useCallback((from?: string) => {
    fromRef.current = typeof from === "string" ? from : undefined;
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
    // 넘어가는 말을 트는 동안은 앵커의 상태·위치·길이를 그대로 둔다(앵커는 '다 들음')
    const quiet = (fn: () => void) => () => {
      if (!bridgingRef.current) fn();
    };
    /** 오늘 소식으로 넘어가 듣다 만 자리부터 튼다(잠금 화면 자리는 오늘 플레이어가 가져간다) */
    const toToday = () => {
      bridgingRef.current = false;
      handoffRef.current = true;
      setProgram("today", { briefing: whereRef.current.key });
      playerRef.current.playToday();
    };
    /** 같은 <audio>로 '다음은 오늘 소식입니다.'를 튼 뒤 오늘 소식으로(ended). 못 틀면 말 없이 넘어간다 */
    const bridgeThenToday = () => {
      handoffRef.current = true;
      bridgingRef.current = true;
      // 앵커 탭에서 다시 누르면 앵커 파일을 다시 건다
      srcKeyRef.current = "";
      a.src = withBase(`/api/briefing/bridge?voice=${playerRef.current.voice}`);
      a.play().catch(() => {
        if (bridgingRef.current) toToday();
      });
    };
    const offs = [
      // 글 하나 듣기·딥리서치·긴급 브리핑이 소리를 내고 있으면 멈추게 한다
      on(
        "play",
        quiet(() => tellPlaying(SOUND.anchor)),
      ),
      // 다른 쪽(오늘 소식 포함)이 소리를 내기 시작하면 멈춘다. 다 들은 뒤 오늘 소식으로 이어 간 때는 이미 '다 들음'이라 그대로다
      onOtherPlaying(SOUND.anchor, () => pauseRef.current()),
      on("playing", () => {
        if (bridgingRef.current) return;
        retryRef.current = 0;
        // 기다림 안내가 말하는 중이면 그 말을 끝낸 뒤 튼다(그동안 '준비하고 있어요' 그대로)
        if (waitRef.current.ready(a)) return;
        setStatus("playing");
      }),
      // 다시 걸 예정이면 멈춤으로 바꾸지 않는다(계속 '준비하고 있어요').
      // 끝까지 들어 멈춘 거면 ended가 정한다(끝나기 직전 '멈춤'이 잠금 화면에 가면 안드로이드 포그라운드 서비스가 내려가 오늘 소식으로 못 넘어간다. 오늘 플레이어와 같게)
      on(
        "pause",
        quiet(() => {
          // 안내가 하던 말을 끝내려고 멈춘 것은 멈춤이 아니다(곧 다시 튼다)
          if (waitRef.current.holding()) return;
          waitRef.current.stop();
          if (!retryingRef.current && !a.ended) setStatus((s) => (s === "error" || s === "done" ? s : "paused"));
        }),
      ),
      on(
        "waiting",
        quiet(() => setStatus("loading")),
      ),
      on("timeupdate", () => {
        if (bridgingRef.current) return;
        setPosMs(a.currentTime * 1000);
        // 소리가 실제로 HEARD_SEC 넘게 나면 '앵커 들음'을 남긴다(관리자 '전체 가입자 중 들은 사람'에 같이 센다, app/api/anchor/heard).
        // 그 뒤로는 25·50·75%를 넘을 때마다 어디까지 들었는지 다시 남긴다(끝까지는 ended, 2026-12-12 듣기·읽기 점검 '모두 진행해' 2번)
        const w = whereRef.current;
        const step = listenStep(a.currentTime, a.duration);
        if (a.currentTime >= HEARD_SEC && heardRef.current !== w.key) {
          heardRef.current = w.key;
          pctRef.current = { key: w.key, pct: step };
          postHeard(w, step, a.src.includes("anchor-preview")).catch(() => {
            heardRef.current = "";
          });
          // 별점 부탁 기준(서로 다른 날 2번 이상 듣거나 읽은 사람)에 오늘을 센다(lib/native/review.ts, 2026-12-12)
          void import("@/lib/native/review").then((m) => m.countReviewDay());
        } else if (heardRef.current === w.key && pctRef.current.key === w.key && step > pctRef.current.pct) {
          pctRef.current = { key: w.key, pct: step };
          postHeard(w, step, a.src.includes("anchor-preview")).catch(() => {});
        }
        // 다 들으면 오늘 소식으로 넘어갈 거면 그 첫 소식 음성을 지금 미리 만들어 둔다. 넘어가는 순간 음성을 만드느라 소리가 끊기면
        // 화면을 끈 채로는 앱이 잠들어 오늘 소식이 안 나온다(오늘 플레이어가 다음 소식을 미리 만드는 것과 같은 까닭). 잘못 눌러 바로 끈 것은 빼려고 HEARD_SEC 뒤에
        // Free 미리 듣기(20~30초)는 짧아서 3초 뒤에, 오늘 소식을 무료로 이어 들을 수 있을 때만(2026-12-07)
        const isPreview = a.src.includes("anchor-preview");
        if (a.currentTime >= (isPreview ? 3 : HEARD_SEC) && warmedRef.current !== w.key && (isPreview ? todayFreeRef.current : continueRef.current && (premiumRef.current || todayFreeRef.current))) {
          warmedRef.current = w.key;
          playerRef.current.warmToday(1);
        }
      }),
      on(
        "loadedmetadata",
        quiet(() => {
          const ms = Number.isFinite(a.duration) ? a.duration * 1000 : 0;
          setDurMs(ms);
          // 끊긴 자리나 고른 문단으로(소리가 나기 전에)
          const to = resumeRef.current;
          resumeRef.current = null;
          if (to && to.key === srcKeyRef.current) {
            const sec = to.sec ?? (startsRef.current(ms)[to.para ?? 0] ?? 0) / 1000;
            if (sec > 0) {
              a.currentTime = ms ? Math.min(sec, Math.max(0, ms / 1000 - 1)) : sec;
              setPosMs(a.currentTime * 1000);
            }
          }
          loadScriptRef.current();
        }),
      ),
      on(
        "durationchange",
        quiet(() => setDurMs(Number.isFinite(a.duration) ? a.duration * 1000 : 0)),
      ),
      on("ended", () => {
        // 넘어가는 말이 끝났다: 오늘 소식으로
        if (bridgingRef.current) return toToday();
        track("listen_complete", { mode: a.src.includes("anchor-preview") ? "anchor_preview" : "anchor", slot: whereRef.current.slot });
        // 끝까지 들었다(들음을 남긴 브리핑만)
        const w = whereRef.current;
        let noted: Promise<unknown> = Promise.resolve();
        if (heardRef.current === w.key && pctRef.current.key === w.key && pctRef.current.pct < 100) {
          pctRef.current = { key: w.key, pct: 100 };
          noted = postHeard(w, 100, a.src.includes("anchor-preview")).catch(() => {});
        }
        setStatus("done");
        setPosMs(0);
        a.currentTime = 0;
        // 듣는 동안 새 브리핑이 왔으면 여기서 그친다(화면이 새 브리핑으로 바뀐다). 오늘 소식으로 넘어가면 새 앵커 브리핑을 건너뛰게 된다
        if (newerRef.current) return;
        // 끝까지 들었으면 오늘 소식으로 이어 간다(창의 '다 들으면 오늘 소식 이어 듣기'). Free 출근길(2026-12-25부터 끝까지)은 오늘 소식을 무료로 들을 수 있을 때만.
        // Free 퇴근길 앞부분은 아래에서 창이 묻는다
        if (!a.src.includes("anchor-preview")) {
          // 끝까지 들었다: 별점이 잘 나올 순간(lib/native/review.ts, 2026-12-12). 오늘 소식으로 이어 가면 그 끝에서 묻는다(소리 중간에 창을 띄우지 않게)
          if (continueRef.current && (premiumRef.current || todayFreeRef.current)) return bridgeThenToday();
          void import("@/lib/native/review").then((m) => m.askReviewAt("listened"));
          return;
        }
        // Free 앞부분이 끝나면 오늘 소식을 무료로 들을 수 있을 때 그대로 이어 간다(앵커가 끝에 '끝까지는 프리미엄에서…'라고 말한다).
        // 앵커 탭으로 돌아오면 'Premium으로 끝까지'를 묻는 칸이 남아 있다
        if (todayFreeRef.current) return bridgeThenToday();
        // 오늘 무료 브리핑을 이미 다른 때 들었으면 창을 열어 Premium을 묻는다(막대만으로는 안 보인다).
        // 두 번째부터는 핫부스터가 그 자리에서 묻는다(2026-12-26, 까닭 anchor는 위 '들음'을 받은 서버가 남긴다). 떴으면 창은 열지 않는다(한 순간에 하나만).
        // 오늘 소식으로 이어 간 사람에겐 소리 중간에 띄우지 않고, 다 듣거나 화면을 옮길 때 뜬다(PlayerProvider finish·BoosterPopup)
        void noted.then(() =>
          whenVisible(() => {
            void checkBooster(BOOSTER_WAIT_MS).then((opened) => {
              if (!opened) requestPlayerOpen();
            });
          }),
        );
      }),
      on("error", () => {
        // 넘어가는 말을 못 받았으면 말 없이 오늘 소식으로
        if (bridgingRef.current) return toToday();
        // 기다리다 실패했으면 잠시 뒤 같은 음성을 다시 건다(두 번까지). 그래도 안 되면 '다시 눌러 주세요'
        const n = retryRef.current;
        // 듣던 자리를 적어 두고, 다시 열리면 거기부터(다시 걸다 또 실패하면 처음 적은 자리 그대로)
        if (a.currentTime > 0) resumeRef.current = { key: srcKeyRef.current, sec: a.currentTime };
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
        waitRef.current.stop();
        setStatus("error");
      }),
    ];
    return () => {
      offs.forEach((off) => off());
      window.clearTimeout(retryTimerRef.current);
    };
  }, []);

  // 잠금 화면·이어폰 버튼(듣는 동안만 'anchor'가 받는다). 음성을 받는 중(loading: 처음 열 때·듣다 끊겨 다시 받을 때)도 듣는 중으로 둔다:
  // 그사이 내리면 안드로이드 앱의 포그라운드 서비스가 내려가고, 화면을 끈 채로는 다시 못 띄워 앱이 얼어 소리가 멈춘다
  const slotLabel = slotName(slot, date);
  const active = status === "playing" || status === "paused" || status === "loading";
  useEffect(() => {
    if (!active) {
      if (!handoffRef.current) return hideMedia("anchor");
      // 다 듣고 오늘 소식으로 넘어가는 중: 오늘 플레이어가 곧 자리를 가져간다(showMedia가 주인을 바꾸면 아래 hideMedia는 아무 일 없다).
      // 오늘 소식이 시작하지 못했으면 잠시 뒤 앵커 자리를 내린다
      const t = window.setTimeout(() => {
        handoffRef.current = false;
        hideMedia("anchor");
      }, HANDOFF_MS);
      return () => window.clearTimeout(t);
    }
    handoffRef.current = false;
    const a = audioRef.current;
    showMedia(
      "anchor",
      // 잠금 화면 바탕은 고른 목소리의 앵커 사진(2026-12-07 시안 '나')
      { title: "앵커 브리핑", album: `${slotLabel} 브리핑`, playing: status !== "paused", position: a?.currentTime ?? 0, duration: durMs / 1000, rate: 1, ...anchorArtwork(player.voice) },
      (action, seekTime) => {
        const el = audioRef.current;
        if (!el) return;
        // 넘어가는 말('다음은 오늘 소식입니다.')을 트는 중엔 그 소리를, 아니면 화면 버튼과 같은 길로(다시 걸기·기다림 안내까지 같이 멈추고 이어진다)
        if (action === "play") void (bridgingRef.current ? el.play().catch(() => {}) : playRef.current());
        else if (action === "pause") void (bridgingRef.current ? el.pause() : pauseRef.current());
        else if (action === "seekbackward") el.currentTime = Math.max(0, el.currentTime - 15);
        else if (action === "seekforward") el.currentTime = el.currentTime + 15;
        else if (action === "seekto" && seekTime !== undefined) el.currentTime = seekTime;
      },
    );
  }, [active, status, slotLabel, durMs, player.voice]);
  useEffect(() => () => hideMedia("anchor"), []);

  const api = useMemo<AnchorApi>(
    () => ({ preview, todayFree, status, posMs, durMs, script, scriptState, starts, cur, slotLabel, date, autoContinue, setAutoContinue, loadScript, toggle, play, pause, seekTo, skipBy, goPara, start, continueToday }),
    [preview, todayFree, status, posMs, durMs, script, scriptState, starts, cur, slotLabel, date, autoContinue, setAutoContinue, loadScript, toggle, play, pause, seekTo, skipBy, goPara, start, continueToday],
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

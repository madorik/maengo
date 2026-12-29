"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { signIn } from "../actions";
import { LoginButtons } from "../login/LoginButtons";
import anchorFemale from "../login/anchor-female.webp";
import anchorMale from "../login/anchor-male.webp";
import { AppOpenLink } from "@/components/app-install/AppOpenLink";
import { IconPause, IconPlay } from "@/components/icons";
import subway from "@/components/landing/moment-subway.webp";
import { MangoIcon } from "@/components/MangoIcon";
import { Sheet } from "@/components/ui/Sheet";
import { Spinner } from "@/components/ui/Spinner";
import { ALERT_YES } from "@/lib/alert-ask";
import { track } from "@/lib/analytics";
import { chromeIntentHref, type MobileOs } from "@/lib/app-install";
import { withBase } from "@/lib/base-path";
import { captionAt, type Caption } from "@/lib/join-alert";
import { AFTER_LOGIN_COOKIE } from "@/lib/session-cookie";

/** 듣기 동그라미 속 얼굴(로그인 화면 LOOKS와 같은 값) */
const FACE = {
  f: { src: anchorFemale, position: "58% 32%", zoom: 2.5 },
  m: { src: anchorMale, position: "52% 30%", zoom: 2.1 },
} as const;
/** 안드로이드 앱 안 브라우저에서 Chrome으로 넘어온 주소의 표시: 열리면 구글 로그인을 바로 이어 간다 */
const GO = "go";
/** Chrome이 안 열리면 이만큼 뒤 이 브라우저에서 그대로 로그인한다 */
const CHROME_WAIT_MS = 1800;

type Props = {
  date: string;
  dateLabel: string;
  clock: string;
  headline: [string, string];
  alert: { title: string; body: string };
  captions: Caption[];
  voice: "f" | "m" | null;
  os: MobileOs | null;
  inApp: boolean;
};

/**
 * 가입 페이지 화면(app/join/page.tsx, 2026-12-29 3안 '오늘 아침에 온 알림').
 * 휴대폰: 사진 전체 화면 위에 시계·알림·큰 글·단추. 알림을 누르면 그 자리에서 펼쳐져 앵커 브리핑이 나오고, 단추(또는 다 들은 뒤)는 아래 시트에서 로그인.
 * PC: 왼쪽 글과 로그인 버튼, 오른쪽 사진 위에 시계와 알림
 */
export function JoinView({ date, dateLabel, clock, headline, alert, captions, voice, os, inApp }: Props) {
  const audio = useRef<HTMLAudioElement>(null);
  const sheetForm = useRef<HTMLFormElement>(null);
  const [open, setOpen] = useState(false);
  const [ask, setAsk] = useState(false);
  const [state, setState] = useState<"idle" | "loading" | "playing" | "paused" | "failed">("idle");
  const [posMs, setPosMs] = useState(0);
  const [durMs, setDurMs] = useState(0);
  const canOpen = captions.length > 0;

  // Chrome으로 넘어왔으면 구글 로그인을 이어 간다. 뒤로 돌아왔을 때 되풀이하지 않게 표시를 먼저 지운다
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get(GO) !== "google") return;
    url.searchParams.delete(GO);
    window.history.replaceState(window.history.state, "", url.pathname + url.search);
    submitGoogle();
  }, []);

  function submitGoogle() {
    rememberAlert();
    const form = sheetForm.current;
    form?.requestSubmit(form.querySelector<HTMLButtonElement>('button[value="google"]'));
  }

  function toggle() {
    if (!canOpen) return askLogin();
    setOpen(true);
    const a = audio.current;
    if (!voice || !a) {
      if (!open) track("listen_start", { mode: "alert_text", where: "join" });
      return;
    }
    if (!a.paused) return a.pause();
    if (state === "idle" || state === "failed") {
      a.src = withBase(`/api/join/audio?d=${date}`);
      track("listen_start", { mode: "alert", where: "join", voice });
    }
    setState("loading");
    a.play().catch(() => setState((s) => (s === "loading" ? "failed" : s)));
  }

  function askLogin() {
    audio.current?.pause();
    track("push_offer", { action: "accept", where: "join" });
    setAsk(true);
  }

  // 안드로이드의 네이버·카카오톡 안 브라우저: 구글이 로그인을 막을 수 있어 Chrome으로 열어 이어 간다
  function googleInChrome(provider: "google" | "apple"): boolean {
    if (provider !== "google" || os !== "android" || !inApp) return false;
    const url = new URL(window.location.href);
    url.searchParams.set(GO, "google");
    url.hash = "";
    window.location.href = chromeIntentHref(url.href);
    window.setTimeout(() => {
      if (document.visibilityState === "visible") submitGoogle();
    }, CHROME_WAIT_MS);
    return true;
  }

  const card = (className: string) => (
    <AlertCard
      className={className}
      alert={alert}
      title={`${dateLabel.split(" ").slice(0, 2).join(" ")} 앵커 브리핑`}
      open={open && canOpen}
      voice={voice}
      state={state}
      line={state === "failed" ? "소리를 불러오지 못했어요. 한 번 더 눌러 주세요." : (captions[captionAt(captions, posMs, durMs)]?.text ?? "")}
      rest={voice ? [] : captions.slice(1, 4).map((c) => c.text)}
      progress={durMs ? Math.min(1, posMs / durMs) : 0}
      onPress={toggle}
    />
  );
  const time = (
    <p className="text-center text-white [text-shadow:0_1px_14px_rgb(10_12_28/0.45)]">
      <span className="block text-[17px] font-bold tracking-[-0.02em] md:text-[21px]">{dateLabel}</span>
      <span className="block text-[clamp(60px,10.5dvh,92px)] leading-[1.1] font-bold tracking-[-0.045em] tabular-nums md:text-[clamp(84px,14dvh,116px)]">{clock}</span>
    </p>
  );

  return (
    <div className="relative min-h-dvh overflow-hidden bg-[#0E1022] text-white md:flex">
      {/* 사진: 휴대폰은 뒤 전체, PC는 오른쪽 */}
      {/* 짧은 화면(네이버 앱 안 브라우저는 위아래 줄이 있어 664px쯤)에서는 사진을 위로 줄여 펼친 알림이 얼굴을 가리지 않게 */}
      <div className="absolute inset-0 max-md:[@media(max-height:780px)]:bottom-[18dvh] md:relative md:inset-auto md:order-2 md:min-h-dvh md:min-w-0 md:flex-[1.25]">
        <Image src={subway} alt="아침 지하철에서 눈을 감고 이어폰으로 듣는 사람" fill preload sizes="(min-width: 768px) 56vw, 134dvh" className="object-cover object-[54%_50%]" />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(14_16_34/0.66)_0%,rgb(14_16_34/0.12)_32%,rgb(14_16_34/0.12)_42%,rgb(14_16_34/0.9)_74%,#0E1022_100%)] md:bg-[linear-gradient(90deg,#0E1022_0%,rgb(14_16_34/0)_26%),linear-gradient(180deg,rgb(14_16_34/0.6)_0%,rgb(14_16_34/0)_36%,rgb(14_16_34/0)_56%,rgb(14_16_34/0.72)_100%)]" />
        <div className="absolute inset-x-0 top-14 hidden md:block">{time}</div>
        <div className="absolute inset-x-5 bottom-14 hidden justify-center md:flex">{card("w-full max-w-[420px]")}</div>
      </div>

      <main className="relative flex min-h-dvh flex-col px-5 pt-[max(18px,env(safe-area-inset-top))] pb-[max(12px,env(safe-area-inset-bottom))] md:order-1 md:min-w-[480px] md:flex-1 md:px-0 md:py-10 md:pl-[max(40px,5vw)]">
        <Link href="/" aria-label="맹고 소개 보기" className="flex w-fit items-center gap-2 text-white no-underline">
          <MangoIcon className="size-7 md:size-[34px]" />
          <span className="text-[19px] font-black tracking-[-0.04em] md:text-[23px]">맹고</span>
        </Link>
        <div className="mt-3 md:hidden">{time}</div>

        <div className="mt-auto pt-6 md:my-auto md:pt-0">
          {card("md:hidden")}
          <h1 className="mx-1 mt-5 text-[clamp(22px,6.9vw,27px)] leading-[1.36] font-black tracking-[-0.045em] md:mx-0 md:mt-0 md:text-[clamp(34px,3.5vw,45px)] md:tracking-[-0.055em]">
            {headline.map((l) => (
              <span key={l} className="block whitespace-nowrap">
                {l}
              </span>
            ))}
          </h1>

          <div className="mt-4 flex flex-col md:hidden">
            <button type="button" onClick={askLogin} className="btn min-h-[60px] w-full text-[18px]">
              {ALERT_YES}
            </button>
            <div className="mt-1.5 flex justify-center">
              {open || !canOpen ? (
                <AppOpenLink where="join" path="/today" className={TEXT_BUTTON}>
                  앱에서 받기
                </AppOpenLink>
              ) : (
                <button type="button" onClick={toggle} className={TEXT_BUTTON}>
                  {voice ? "눌러서 들어 보기" : "눌러서 읽어 보기"}
                </button>
              )}
            </div>
          </div>

          <div className="mt-9 hidden max-w-[420px] md:block">
            <form action={signIn} className="flex flex-col gap-3">
              <LoginButtons tone="dark" where="join" onStart={() => (audio.current?.pause(), rememberAlert())} />
            </form>
            <Terms className="text-white/72" />
          </div>
        </div>
      </main>

      <Sheet title="어떤 계정으로 받으시겠어요?" open={ask} onClose={() => setAsk(false)}>
        <form ref={sheetForm} action={signIn} className="flex flex-col gap-2.5 pt-2">
          <LoginButtons where="join" appleFirst={os === "ios" && inApp} intercept={googleInChrome} onStart={rememberAlert} />
        </form>
        <Terms className="text-sub" />
      </Sheet>

      {/* 화면 두 곳(휴대폰·PC)의 알림이 소리 하나를 같이 쓴다 */}
      <audio
        ref={audio}
        preload="none"
        onPlaying={() => setState("playing")}
        onWaiting={() => setState("loading")}
        onPause={() => setState((s) => (s === "failed" ? s : "paused"))}
        onError={() => setState("failed")}
        onTimeUpdate={(e) => setPosMs(e.currentTarget.currentTime * 1000)}
        onDurationChange={(e) => setDurMs(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration * 1000 : 0)}
        onEnded={() => {
          setState("paused");
          track("listen_complete", { mode: "alert", where: "join" });
          // 다 들었으면 이어서 묻는다(PC는 로그인 버튼이 이미 옆에 있다)
          if (os) setAsk(true);
        }}
      />
    </div>
  );
}

const TEXT_BUTTON = "flex min-h-11 items-center px-2 text-[15px] font-bold tracking-[-0.02em] text-white/88 underline underline-offset-[5px]";

/** 로그인이 끝나면 앱 받기로 이어 가게 표시를 남긴다(lib/server/sign-in.ts landingPath) */
function rememberAlert() {
  document.cookie = `${AFTER_LOGIN_COOKIE}=alert; path=/; max-age=900; samesite=lax${location.protocol === "https:" ? "; secure" : ""}`;
}

function Terms({ className }: { className: string }) {
  return (
    <p className={`mt-3.5 text-center text-[12.5px] leading-[1.5] font-medium ${className}`}>
      무료로 시작해요
      <br />
      계속하면{" "}
      <Link href="/terms" className="font-bold text-inherit underline">
        이용약관
      </Link>
      과{" "}
      <Link href="/privacy" className="font-bold text-inherit underline">
        개인정보 처리방침
      </Link>
      에 동의하게 돼요.
    </p>
  );
}

/** 잠금 화면의 알림 한 장. 누르면 그 자리에서 앵커 브리핑으로 펼쳐진다 */
function AlertCard({
  className,
  alert,
  title,
  open,
  voice,
  state,
  line,
  rest,
  progress,
  onPress,
}: {
  className: string;
  alert: { title: string; body: string };
  title: string;
  open: boolean;
  voice: "f" | "m" | null;
  state: string;
  line: string;
  rest: string[];
  progress: number;
  onPress: () => void;
}) {
  if (!open) {
    return (
      <button type="button" onClick={onPress} className={`keep-light join-alert flex w-full items-center gap-3 rounded-[22px] bg-white/94 px-4 py-3.5 text-left ${className}`}>
        <MangoIcon className="size-[38px] shrink-0" />
        <span className="min-w-0 flex-1">
          <strong className="block text-[15.5px] leading-[1.4] font-extrabold tracking-[-0.03em]">{alert.title}</strong>
          {alert.body && <span className="block text-[14.5px] leading-[1.4] font-medium tracking-[-0.02em] text-[#41465F]">{alert.body}</span>}
        </span>
      </button>
    );
  }
  const face = FACE[voice ?? "f"];
  return (
    <section aria-label={title} className={`keep-light rounded-[22px] bg-white/97 px-[18px] pt-3.5 pb-[18px] ${className}`}>
      <div className="flex items-center gap-3">
        <span className="relative size-11 shrink-0 overflow-hidden rounded-full bg-[#151833]">
          <Image src={face.src} alt="" fill sizes="120px" className="object-cover" style={{ objectPosition: face.position, transformOrigin: face.position, scale: face.zoom }} />
        </span>
        <span className="min-w-0 flex-1">
          <strong className="block text-[15.5px] leading-[1.35] font-extrabold tracking-[-0.03em] whitespace-nowrap max-[359px]:text-[13.5px]">{title}</strong>
          <span className="block text-[12px] leading-[1.35] font-semibold text-sub">AI 가상 앵커</span>
        </span>
        {voice && (
          <button
            type="button"
            onClick={onPress}
            aria-label={state === "playing" ? "멈추기" : "이어 듣기"}
            className="flex size-11 shrink-0 items-center justify-center rounded-full bg-mango text-[#1F2340]"
          >
            {state === "loading" ? <Spinner className="size-[18px]" /> : state === "playing" ? <IconPause className="size-[22px]" /> : <IconPlay className="size-[22px]" />}
          </button>
        )}
      </div>
      {/* 소리와 함께 바뀌는 자막이라 화면 읽기 프로그램이 문장마다 읽지 않게 둔다(소리로 이미 나온다) */}
      <p className="mt-2.5 min-h-[50px] text-[16px] leading-[1.56] font-semibold tracking-[-0.025em]">{[line, ...rest].join(" ")}</p>
      {voice && (
        <div aria-hidden="true" className="mt-3 h-[3px] overflow-hidden rounded-full bg-line">
          <div className="h-full rounded-full bg-mango" style={{ width: `${progress * 100}%` }} />
        </div>
      )}
    </section>
  );
}

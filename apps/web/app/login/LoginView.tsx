"use client";

import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { useRef, useState } from "react";
import { signIn } from "../actions";
import { MangoIcon } from "@/components/MangoIcon";
import { IconPause, IconPlay } from "@/components/icons";
import { track } from "@/lib/analytics";
import type { MobileOs } from "@/lib/app-install";
import { withBase } from "@/lib/base-path";
import { LoginButtons, type LoginTone } from "./LoginButtons";
import { useGoogleInChrome } from "./useGoogleInChrome";
import anchorFemale from "./anchor-female.webp";
import anchorMale from "./anchor-male.webp";

export type LoginLook = "female" | "male";

/**
 * 로그인 첫 화면 사진(2026-12-06 사용자 '앱의 정체성이 드러나게' → 실사 AI 앵커 시안 A·B를 고르고 'A, B 사진 랜덤으로').
 * 경제 뉴스 스튜디오에서 브리핑하는 AI 가상 앵커(gemini-3-pro-image로 만든 사람, 실제 인물 아님).
 * A(여자)는 사진이 아래로 바탕색에 스며들고 글·버튼이 바탕 위에, B(남자)는 사진 아래가 어두운 바탕으로 스며들며 흰 글·흰 버튼.
 * face·zoom은 듣기 버튼 동그라미 속 얼굴(소개 첫 화면 AnchorOnAir와 같은 값: 두 얼굴 높이·크기를 남자에 맞춤)
 */
const LOOKS: Record<LoginLook, { label: string; voice: "f" | "m"; src: StaticImageData; tone: LoginTone; position: string; face: string; zoom: number }> = {
  female: { label: "여자 앵커", voice: "f", src: anchorFemale, tone: "light", position: "50% 30%", face: "58% 32%", zoom: 2.5 },
  male: { label: "남자 앵커", voice: "m", src: anchorMale, tone: "dark", position: "50% 45%", face: "52% 30%", zoom: 2.1 },
};
const ORDER: LoginLook[] = ["female", "male"];

/**
 * 로그인 화면. 처음 사진은 서버가 둘 중 하나를 고른다(page.tsx).
 * 앵커 브리핑 들어 보기(2026-12-12 사용자 '로그인 페이지에도 남성/여성 앵커 브리핑 들어보기 버튼 추가해주자. 맹고 소개페이지에도 있던거'):
 * 소개 첫 화면과 같은 샘플 음성(public/anchor-samples)을 틀고, 누른 앵커로 사진과 화면(밝은·어두운)이 바뀐다.
 * 같은 버튼을 다시 누르면 멈춤·이어 듣기. 로그인을 누르면 멈춘다(앱은 로그인 창이 따로 떠서 소리가 뒤에서 이어졌다)
 */
export function LoginView({
  initial,
  error,
  deleted,
  youtube,
  os,
  inApp,
}: {
  initial: LoginLook;
  error: boolean;
  deleted: boolean;
  youtube: boolean;
  os: MobileOs | null;
  /** 네이버·카카오톡처럼 다른 앱 안에서 열린 브라우저인지 */
  inApp: boolean;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const googleInChrome = useGoogleInChrome({ form, os, inApp });
  const [look, setLook] = useState<LoginLook>(initial);
  const [started, setStarted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const current = LOOKS[look];
  const dark = current.tone === "dark";

  function press(next: LoginLook) {
    const a = audio.current;
    if (!a) return;
    if (started && next === look) {
      if (a.paused) void a.play().catch(() => setPlaying(false));
      else a.pause();
      return;
    }
    setLook(next);
    setStarted(true);
    a.src = withBase(`/anchor-samples/anchor-${LOOKS[next].voice}.mp3`);
    void a.play().catch(() => setPlaying(false));
    track("listen_start", { mode: "sample", where: "login", voice: LOOKS[next].voice });
  }

  return (
    // 사진은 상태 표시줄 아래부터(앱에서 상태 표시줄 글자가 사진에 묻히지 않게, 그 칸은 바탕색)
    <div className={`min-h-dvh transition-colors duration-300 ${dark ? "bg-[#0E1018]" : "bg-paper"}`}>
      <div className="h-[env(safe-area-inset-top)] bg-paper" />
      <div className="mx-auto flex min-h-[calc(100dvh-env(safe-area-inset-top))] max-w-[440px] flex-col">
        {/* 듣기 버튼 줄(약 72px)만큼 사진을 줄여 버튼·약관 자리가 전과 같다(아래 기준으로 놓인다).
            남자 앵커도 여자처럼 사진 틀 안에 상체·손까지(2026-12-06 사용자 '여자 아나운서처럼 상체랑 손까지 보이게') */}
        <div className="relative h-[calc(54dvh-72px)] max-h-[468px] min-h-[240px] shrink-0 overflow-hidden">
          {ORDER.map((id) => (
            <Image
              key={id}
              src={LOOKS[id].src}
              alt={id === look ? `경제 뉴스 스튜디오에서 브리핑하는 AI 가상 ${LOOKS[id].label}` : ""}
              priority={id === initial}
              fill
              sizes="(max-width: 440px) 100vw, 440px"
              className={`object-cover transition-opacity duration-300 ${id === look ? "opacity-100" : "opacity-0"}`}
              style={{ objectPosition: LOOKS[id].position }}
            />
          ))}
          <div
            className={`absolute inset-0 transition-[background] duration-300 ${
              dark ? "bg-[linear-gradient(180deg,transparent_55%,#0E1018_100%)]" : "bg-[linear-gradient(180deg,transparent_55%,var(--color-paper)_100%)]"
            }`}
          />
          {/* AI로 만든 사람 사진이라 사진 구석에 작게 밝혀 둔다 */}
          <span className="absolute top-3 right-4 text-[11px] font-semibold text-white/75 [text-shadow:0_1px_2px_rgb(0_0_0/0.4)]">AI 가상 앵커</span>
        </div>
        <div className="relative -mt-10 flex flex-1 flex-col justify-end px-6 pb-[max(20px,env(safe-area-inset-bottom))]">
          <Link href="/" aria-label="맹고 소개 보기" className={`flex w-fit items-center gap-2 no-underline ${dark ? "text-white" : "text-ink"}`}>
            <MangoIcon className="size-7" />
            <span className="text-[20px] font-black tracking-[-0.04em]">맹고</span>
          </Link>
          {/* 대표 문장 '오늘의 경제 뉴스, 앵커가 브리핑해요'(2026-12-06 사용자: 앵커 사진과 함께 '오늘의 경제 뉴스 / 앵커 브리핑 느낌으로' 후보 중 1번).
              11-29~12-06엔 스토어 제목과 같은 '오늘 경제 핵심 요약, 출퇴근길 듣기', 11-12~11-29엔 '내 관심 분야 소식, 오늘 뉴스(경제) 핵심 요약' */}
          <h1 className={`mt-3 text-[26px] leading-[1.3] font-extrabold tracking-[-0.03em] ${dark ? "text-white" : "text-ink"}`}>
            오늘의 경제 뉴스
            <br />
            앵커가 브리핑해요
          </h1>

          {/* 바로 위 제목 '앵커가 브리핑해요'가 이름표 구실을 해서 '앵커 브리핑 들어 보기' 줄은 따로 두지 않는다. 재생 버튼에 시간은 적지 않는다(사용자 취향) */}
          <div className="mt-4 flex gap-2.5">
            {ORDER.map((id) => {
              const on = started && look === id;
              const live = on && playing;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => press(id)}
                  aria-pressed={on}
                  aria-label={`${LOOKS[id].label} 브리핑 ${live ? "멈추기" : "들어 보기"}`}
                  className={`flex min-h-[52px] items-center gap-2.5 rounded-full py-1.5 pr-4 pl-1.5 text-[15px] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mango ${
                    on ? "bg-mango text-[#1F2340]" : dark ? "bg-white/12 text-white hover:bg-white/18" : "bg-ink/[0.06] text-ink hover:bg-ink/10"
                  }`}
                >
                  <span className="relative size-10 shrink-0 overflow-hidden rounded-full bg-[#151833]">
                    <Image
                      src={LOOKS[id].src}
                      alt=""
                      fill
                      sizes="120px"
                      className="object-cover"
                      style={{ objectPosition: LOOKS[id].face, transformOrigin: LOOKS[id].face, scale: LOOKS[id].zoom }}
                    />
                  </span>
                  {LOOKS[id].label}
                  {live ? <IconPause className="size-4" /> : <IconPlay className="size-4" />}
                </button>
              );
            })}
          </div>
          <audio ref={audio} preload="none" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} />

          <form ref={form} action={signIn} className="mt-6 flex flex-col gap-3">
            {deleted && (
              <p role="status" className={`text-center text-[14px] font-bold ${dark ? "text-[#7EE2A8]" : "text-leaf"}`}>
                계정을 삭제했어요. 그동안 맹고를 써 주셔서 고마워요.
              </p>
            )}
            {error && (
              <p role="alert" className={`text-center text-[14px] font-bold ${dark ? "text-[#FF9AA0]" : "text-cherry"}`}>
                로그인을 마치지 못했어요. 다시 눌러 주세요.
              </p>
            )}
            {/* 다른 앱 안 브라우저의 iPhone은 구글이 막힐 수 있어 Apple을 위에 둔다(가입 페이지와 같다) */}
            <div className="flex flex-col gap-3">
              <LoginButtons youtube={youtube} tone={current.tone} anchor={look} appleFirst={os === "ios" && inApp} intercept={googleInChrome} onStart={() => audio.current?.pause()} />
            </div>
          </form>
          {/* 로그인 없이 둘러보기(app/try, 2026-11-07)는 2026-11-29 사용자 '로그인 없이 둘러보기 제거해'로 없앴다.
              약관 동의 문구는 맨 아래(2026-12-03 사용자 '계속하면 이용약관에 동의해요 문구는 하단으로') */}
          {/* 2026-12-06 사용자 '버튼이랑 맹고 텍스트를 위로' → '버튼 위치 동일하게, 남자 것에 맞추고 살짝 더 내려': 두 화면 모두 아래 기준으로
              약관 문구 위 같은 간격에 로고·문장·버튼을 둔다(사진과 상관없이 버튼 자리가 같다).
              높이 700px 아래 휴대폰(iPhone SE 667px)은 13dvh면 약관 줄이 30px쯤 화면 밖으로 밀려 간격을 8dvh로 줄인다 */}
          <p className={`mt-[13dvh] [@media(max-height:700px)]:mt-[8dvh] text-center text-[13px] font-medium leading-relaxed ${dark ? "text-white/70" : "text-sub"}`}>
            계속하면{" "}
            <Link href="/terms" className={`font-bold underline ${dark ? "text-white/80" : "text-sub"}`}>
              이용약관
            </Link>
            과{" "}
            <Link href="/privacy" className={`font-bold underline ${dark ? "text-white/80" : "text-sub"}`}>
              개인정보 처리방침
            </Link>
            에 동의하게 돼요.
          </p>
        </div>
      </div>
    </div>
  );
}

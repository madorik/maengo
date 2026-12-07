"use client";

import Image from "next/image";
import { useMemo, useRef, useState } from "react";
import anchorFemale from "@/app/login/anchor-female.webp";
import anchorMale from "@/app/login/anchor-male.webp";
import { IconPause, IconPlay } from "@/components/icons";
import { withBase } from "@/lib/base-path";
import { LANDING_ANCHOR_SCRIPT, LANDING_ANCHOR_TITLE } from "@/lib/landing-anchor";
import { paraAt, paraStarts } from "@/lib/player/anchor-time";

/**
 * 소개 첫 화면의 앵커 방송(2026-12-07 사용자 '브리핑 여자, 남자꺼 하나씩 뽑아서 듣기 기능으로', '서비스의 정체성과 장점을 명확하게').
 * 큰 사진은 AI 가상 앵커(로그인 화면과 같은 사진, 실제 인물 아님), 사진 아래쪽에 방송 자막처럼 지금 읽는 문장(lib/landing-anchor.ts 원고).
 * '여자 앵커'·'남자 앵커'를 누르면 사진이 그 앵커로 바뀌고 샘플 음성(public/anchor-samples, scripts/landing-anchor-samples.ts)이 처음부터 나온다.
 * 같은 버튼을 다시 누르면 멈춤·이어 듣기. 자막 시각은 앱 플레이어처럼 글자 수로 어림한다(lib/player/anchor-time.ts, 몇 초 어긋날 수 있다).
 * 재생 버튼에 시간은 적지 않는다(사용자 취향). 사진 칸과 버튼 칸은 소개 첫 화면 격자의 다른 칸에 들어가서 둘을 나눠 그린다(휴대폰: 제목 → 사진 → 버튼)
 */
const ANCHORS = {
  // face·zoom은 듣기 버튼 동그라미 속 얼굴. 여자 사진은 얼굴이 더 작아(눈~턱이 사진 높이의 8%, 남자는 10%) 더 키우고 기준점을 내려
  // 두 버튼의 얼굴 높이·크기를 남자에 맞춘다(2026-12-07 사용자 '여자 앵커랑 남자앵커 높이가 다르다. 남자처럼 맞춰줘')
  f: { label: "여자 앵커", photo: anchorFemale, position: "50% 28%", face: "58% 32%", zoom: 2.5 },
  m: { label: "남자 앵커", photo: anchorMale, position: "50% 34%", face: "52% 30%", zoom: 2.1 },
} as const;
type Voice = keyof typeof ANCHORS;

/** 자막은 문장 하나씩(문단 하나는 휴대폰에서 다섯 줄이 넘는다) */
const SENTENCES = LANDING_ANCHOR_SCRIPT.flatMap((p) => p.split(/(?<=다\.)\s+/));

export function AnchorOnAir({ photoClassName = "", controlsClassName = "", children }: { photoClassName?: string; controlsClassName?: string; children?: React.ReactNode }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [voice, setVoice] = useState<Voice>("f");
  const [started, setStarted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [posMs, setPosMs] = useState(0);
  const [durMs, setDurMs] = useState(0);
  const starts = useMemo(() => paraStarts(SENTENCES, durMs), [durMs]);
  const line = started ? SENTENCES[paraAt(starts, posMs)] : SENTENCES[0];
  const anchor = ANCHORS[voice];

  function press(v: Voice) {
    const a = audio.current;
    if (!a) return;
    if (started && v === voice) {
      if (a.paused) void a.play().catch(() => setPlaying(false));
      else a.pause();
      return;
    }
    setVoice(v);
    setStarted(true);
    setPosMs(0);
    setDurMs(0);
    a.src = withBase(`/anchor-samples/anchor-${v}.mp3`);
    void a.play().catch(() => setPlaying(false));
  }

  return (
    <>
      <figure className={`relative m-0 aspect-[4/5] overflow-hidden rounded-[28px] bg-[#151833] ${photoClassName}`}>
        <Image
          key={voice}
          src={anchor.photo}
          alt={`경제 뉴스 스튜디오에서 브리핑하는 AI 가상 ${anchor.label}`}
          priority
          fill
          sizes="(min-width: 768px) 470px, 100vw"
          className="object-cover"
          style={{ objectPosition: anchor.position }}
        />
        <span className="absolute top-3.5 right-4 text-[11.5px] font-semibold text-white/80 [text-shadow:0_1px_2px_rgb(0_0_0/0.45)]">AI 가상 앵커</span>
        {/* 자막: 화면 읽기 프로그램이 문장마다 읽지 않게 aria-live는 두지 않는다(소리로 이미 나온다) */}
        <figcaption className="absolute inset-x-0 bottom-0 bg-[linear-gradient(180deg,rgb(21_24_51/0)_0%,rgb(21_24_51/0.86)_34%,rgb(21_24_51/0.94)_100%)] px-5 pt-16 pb-6 md:px-7 md:pb-7">
          <p className="text-[13px] font-bold text-mango md:text-[14px]">{LANDING_ANCHOR_TITLE}</p>
          <p className="mt-1.5 min-h-[4.5em] text-[16.5px] leading-[1.5] font-semibold tracking-[-0.02em] text-white md:text-[18.5px]">{line}</p>
        </figcaption>
        <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[3px] bg-white/12">
          <div className="h-full bg-mango" style={{ width: `${started && durMs ? Math.min(100, (posMs / durMs) * 100) : 0}%` }} />
        </div>
      </figure>

      <div className={controlsClassName}>
        <p className="text-[15px] font-bold text-white/72">앵커 브리핑 들어 보기</p>
        <div className="mt-3 flex flex-wrap gap-2.5">
          {(Object.keys(ANCHORS) as Voice[]).map((v) => {
            const on = started && voice === v;
            const live = on && playing;
            return (
              <button
                key={v}
                type="button"
                onClick={() => press(v)}
                aria-pressed={on}
                aria-label={`${ANCHORS[v].label} 브리핑 ${live ? "멈추기" : "듣기"}`}
                className={`flex min-h-14 items-center gap-3 rounded-full py-1.5 pr-5 pl-1.5 text-[16px] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mango ${
                  on ? "bg-mango text-[#1F2340]" : "bg-white/10 text-white hover:bg-white/16"
                }`}
              >
                <span className="relative size-11 shrink-0 overflow-hidden rounded-full bg-[#151833]">
                  <Image src={ANCHORS[v].photo} alt="" fill sizes="120px" className="object-cover" style={{ objectPosition: ANCHORS[v].face, transformOrigin: ANCHORS[v].face, scale: ANCHORS[v].zoom }} />
                </span>
                {ANCHORS[v].label}
                {live ? <IconPause className="size-4" /> : <IconPlay className="size-4" />}
              </button>
            );
          })}
        </div>
        <audio
          ref={audio}
          preload="none"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onTimeUpdate={(e) => setPosMs(e.currentTarget.currentTime * 1000)}
          onDurationChange={(e) => setDurMs(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration * 1000 : 0)}
        />
        {children}
      </div>
    </>
  );
}

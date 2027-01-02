"use client";

import { VOICES } from "@maengo/core/audio";
import type { Voice } from "@maengo/core/types";
import { useEffect, useRef, useState } from "react";
import { IconPause, IconPlay } from "@/components/icons";
import { usePlayer } from "@/components/providers/PlayerProvider";
import { useProfile } from "@/components/providers/ProfileProvider";
import { SOUND, tellPlaying } from "@/lib/player/sounds";
import { engineOf, sampleUrl } from "@/lib/voice-samples";

/**
 * 설정 > 목소리: 여성·남성. 말투는 아나운서 하나다. 고르면 바로 저장되고(profiles.voice),
 * 오늘 전체 듣기와 글 하나 듣기가 모두 이 목소리로 시작한다. 듣는 중에 듣기 창에서 바꾼 것도 같은 값이다.
 * 목소리 버튼마다 재생 버튼이 겹쳐 있어 고르기 전에 들어 볼 수 있다. 미리 만들어 둔 짧은 인사(public/voice-samples)라 Free도 들을 수 있다.
 * 미리 듣기는 이 사람이 실제로 듣게 될 음성 엔진의 것(Free는 기본 음성, Premium은 Gemini)
 */
export function ListenPrefs() {
  const p = usePlayer();
  const engine = engineOf(useProfile().audio);
  // 샘플은 audio 하나로 튼다(다른 목소리를 누르면 듣던 것은 멈춘다)
  const ref = useRef<HTMLAudioElement>(null);
  const current = useRef<Voice | null>(null);
  const [playing, setPlaying] = useState<Voice | null>(null);
  const [failed, setFailed] = useState<Voice | null>(null);

  // 화면에서 빠진 audio도 계속 소리를 내므로 직접 멈춘다
  useEffect(() => {
    const a = ref.current;
    return () => a?.pause();
  }, []);

  const preview = (v: Voice) => {
    const a = ref.current;
    if (!a) return;
    if (playing === v) return a.pause();
    p.pause(); // 오늘 브리핑이 돌고 있었다면 멈춘다
    tellPlaying(SOUND.sample); // 앵커 브리핑·글 듣기도(2027-01-02, 미리 듣기와 겹쳐 났다)
    const src = sampleUrl(p.persona, v, engine);
    if (current.current !== v || failed === v) {
      a.src = src;
      a.load();
    }
    current.current = v;
    setFailed(null);
    a.currentTime = 0;
    a.play().catch(() => {});
  };

  return (
    <>
      <audio
        ref={ref}
        preload="none"
        onPlay={() => setPlaying(current.current)}
        onPause={() => setPlaying(null)}
        onEnded={() => setPlaying(null)}
        onError={() => {
          setPlaying(null);
          setFailed(current.current);
        }}
      />
      <div className="grid grid-cols-2 gap-2">
        {VOICES.map((v) => {
          const on = v.id === p.voice;
          const label = `${v.label} 목소리`;
          const now = playing === v.id;
          return (
            // 버튼 안에 버튼을 넣을 수 없어서, 고르기 버튼 오른쪽에 재생 버튼을 겹쳐 둔다
            <div key={v.id} className="relative">
              <button
                type="button"
                aria-pressed={on}
                onClick={() => p.setVoice(v.id)}
                className={`tile min-h-14 w-full pl-4 pr-14 text-left text-[15px] font-extrabold ${on ? "border-sky bg-snow text-sky-dark" : "hover:bg-snow"}`}
              >
                {label}
              </button>
              <button
                type="button"
                onClick={() => preview(v.id)}
                aria-label={failed === v.id ? `${label} 미리 듣기 다시 시도` : `${label} ${now ? "미리 듣기 멈추기" : "미리 듣기"}`}
                className={`absolute top-1/2 right-2 grid size-11 -translate-y-1/2 place-items-center rounded-full border-2 transition-colors ${now ? "border-sky bg-sky text-white" : "border-line bg-paper text-ink hover:bg-snow"}`}
              >
                {now ? <IconPause className="size-4" /> : <IconPlay className="size-4" />}
              </button>
            </div>
          );
        })}
      </div>
      {failed && (
        <p role="alert" className="mt-1 px-1 text-[13px] font-bold text-cherry">
          {`${VOICES.find((v) => v.id === failed)?.label ?? ""} 목소리 샘플을 불러오지 못했어요`}
        </p>
      )}
    </>
  );
}

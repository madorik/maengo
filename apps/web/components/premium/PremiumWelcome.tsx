"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, type CSSProperties } from "react";
import { useMyTier } from "@/components/abilities/MyTier";
import { track } from "@/lib/analytics";
import { startTour } from "@/lib/premium-tour";
import { FromMango, GoldMangoSvg } from "./GoldMangoArt";
import s from "./PremiumWelcome.module.css";

// Premium 고마워요(결제·체험 직후, 2026-12-03 사용자 캔버스 '고마워요(C안, 등급 이름 뺌)').
// 남색 전체 화면에서 지금 맹고(내 등급, 없으면 앱 아이콘)가 떨리다 번쩍이며 금빛 맹고로 바뀌고, 햇살·폭죽·색종이와 함께 '고마워요!'.
// 버튼은 'Premium 혜택 보기' 하나(사용자: 브리핑 듣기 버튼은 빼고 혜택 보기만, 플레이어 맹고가 바뀌는 움직임은 혜택 보기 마지막 '브리핑 듣기'에서).
// 혜택 보기는 실제 화면(이번 주 리포트 → 오늘 이슈 분석 → 브리핑 듣기)을 차례로 돈다(lib/premium-tour.ts, PremiumTour).
// 닫는 길은 없다(2026-12-03 사용자 '혜택 보기 무조건 가게 해, ✕ 없어, 혜택 다 끝까지 봐야 끝나게'): ✕를 두지 않고, Esc·안드로이드 뒤로 가기에도 닫히지 않는다.

/** 폭죽 다섯 송이: 자리(%), 색, 터지는 때(초). 꼬리는 .45초 먼저 올라간다 */
const BURSTS: { x: number; y: number; c: "fwGold" | "fwMango" | "fwCoral"; t: number }[] = [
  { x: 18, y: 12, c: "fwGold", t: 1 },
  { x: 82, y: 10, c: "fwMango", t: 1.1 },
  { x: 50, y: 5, c: "fwCoral", t: 1.45 },
  { x: 10, y: 40, c: "fwMango", t: 1.6 },
  { x: 90, y: 38, c: "fwGold", t: 1.7 },
];
const TAIL: Record<(typeof BURSTS)[number]["c"], string> = { fwGold: "#FFE98F", fwMango: "#FFC23D", fwCoral: "#FF9F2E" };

/** 색종이: 가로 자리(%), 크기, 색, 둥근지, 떨어지기 시작하는 때·걸리는 때(초) */
const PIECES: [number, number, number, string, boolean, number, number][] = [
  [4, 7, 13, "#34B36A", false, 0.9, 2.6],
  [11, 8, 8, "#FFD94F", true, 1.05, 3],
  [17, 6, 12, "#FF6F61", false, 0.95, 2.4],
  [23, 7, 7, "#1A8FE0", true, 1.2, 2.9],
  [29, 6, 13, "#FFC23D", false, 1, 2.7],
  [35, 8, 8, "#FFFFFF", false, 1.3, 3.1],
  [41, 6, 12, "#34B36A", false, 1.1, 2.5],
  [47, 7, 7, "#FF9F2E", true, 0.9, 2.8],
  [53, 6, 13, "#1A8FE0", false, 1.25, 2.6],
  [59, 8, 8, "#FFD94F", true, 1, 3],
  [65, 6, 12, "#FF6F61", false, 1.15, 2.7],
  [71, 7, 13, "#FFC23D", false, 0.95, 2.5],
  [77, 7, 7, "#34B36A", true, 1.35, 2.9],
  [83, 6, 12, "#FFFFFF", false, 1.05, 2.6],
  [89, 8, 8, "#FF6F61", true, 1.2, 3],
  [95, 6, 13, "#FFD94F", false, 0.9, 2.7],
];

export function PremiumWelcome({ trialEnds, onDone }: { trialEnds: string | null; onDone: () => void }) {
  const router = useRouter();
  const tier = useMyTier();
  const ref = useRef<HTMLDialogElement>(null);
  const leaving = useRef(false);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    track("premium_welcome", { kind: trialEnds ? "trial" : "paid" });
  }, [trialEnds]);

  const goTour = () => {
    if (leaving.current) return;
    leaving.current = true;
    // 화면을 옮기기 전에 풀리는 표시를 붙여야 리포트가 처음부터 잠긴 모습으로 그려진다
    startTour();
    track("premium_tour", { step: 1, where: "welcome" });
    ref.current?.close();
    onDone();
    router.push("/report");
  };

  // 장면 다시 보기(가운데 맹고를 누르면)
  const replay = () => {
    ref.current?.getAnimations({ subtree: true }).forEach((a) => {
      a.cancel();
      a.play();
    });
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby="premium-welcome-title"
      className={s.dialog}
      // Esc·뒤로 가기(requestClose)는 막는다. 뒤로 가기가 창을 바로 닫는 웹뷰(requestClose 없음)면 다시 띄운다
      onCancel={(e) => e.preventDefault()}
      onClose={() => {
        if (!leaving.current) ref.current?.showModal();
      }}
    >
      <div className={s.scene}>
        <div aria-hidden="true" className={s.sky}>
          {BURSTS.map((b) => (
            <span key={`${b.x}-${b.y}`}>
              <span className={s.launch} style={{ left: `${b.x}%`, top: `${b.y}%`, background: `linear-gradient(${TAIL[b.c]}, transparent)`, animationDelay: `${b.t - 0.45}s` }} />
              <span className={s.burstAt} style={{ left: `calc(${b.x}% - 3px)`, top: `calc(${b.y}% - 3px)` }}>
                <span className={`${s.burst} ${s[b.c]}`} style={{ animationDelay: `${b.t}s` }} />
              </span>
            </span>
          ))}
        </div>

        <div className={s.center}>
          {/* 가운데 맹고: 지금 맹고 → 금빛 맹고(이름은 붙이지 않는다). 누르면 장면을 다시 */}
          <div className={s.hero} onClick={replay}>
            <span aria-hidden="true" className={s.glow} />
            <span aria-hidden="true" className={s.rays} />
            <span aria-hidden="true" className={s.flash} />
            <span aria-hidden="true" className={s.wave} />
            <div className={s.shake}>
              <FromMango tier={tier} className={`${s.from} size-[168px]`} />
              <GoldMangoSvg className={`${s.gold} size-[168px]`} at={0.9} bar={s.bar} leaf={s.leaf} spk={s.spk} label="Premium 맹고" />
            </div>
          </div>
          <div className={s.text}>
            <h1 id="premium-welcome-title" className="m-0">
              <span className={s.lead}>Premium을 시작해 주셔서</span>
              <span className={s.big}>
                <span className={s.mark}>고마워요!</span>
              </span>
            </h1>
            {trialEnds && <p className={s.trial}>{`${trialEnds}까지 무료예요.`}</p>}
          </div>
        </div>

        <div className={s.actions}>
          <button type="button" autoFocus onClick={goTour} className="btn min-h-14 w-full text-[17px]">
            Premium 혜택 보기
          </button>
        </div>

        <div aria-hidden="true" className={s.confetti}>
          {PIECES.map(([x, w, h, c, round, t, dur]) => (
            <span
              key={`${x}-${t}`}
              className={s.piece}
              style={{ left: `${x}%`, width: w, height: h, background: c, borderRadius: round ? "9999px" : 2, animationDelay: `${t}s`, animationDuration: `${dur}s` } as CSSProperties}
            />
          ))}
        </div>
      </div>
    </dialog>
  );
}

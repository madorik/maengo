// 오른 점수를 화면 아래에서 올려 보이기(2026-12-03 사용자 '점수 오를 때마다 밑에서 위로 가운데까지 올라오는 애니메이션').
// 서버가 돌려준 gains를 이 이벤트로 보내면 (app) 레이아웃의 ScoreRiseHost(components/abilities/ScoreRise.tsx)가 띄운다.
export const GAINS_EVENT = "maengo:gains";
/** 내 등급이 바뀌었을 때(도장 화면이 보낸다, 듣기 화면의 내 등급 맹고 아이콘이 바뀐다) */
export const TIER_EVENT = "maengo:tier";

export type GainShow = { gains: { ability: string; delta: number }[]; clap?: boolean };

export function showGains(gains: GainShow["gains"] | undefined | null, opts: { clap?: boolean } = {}) {
  if (typeof window === "undefined" || !gains?.length) return;
  window.dispatchEvent(new CustomEvent<GainShow>(GAINS_EVENT, { detail: { gains, ...opts } }));
}

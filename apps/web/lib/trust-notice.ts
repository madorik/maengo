import { trustScore, type Trust } from "@maengo/core/trust";
import type { AdminAlert } from "./admin-ops";
import type { ScriptReview } from "./script-review";

// 내부 신뢰 점수를 관리자 종 한 줄로(2026-12-27, @maengo/core/trust). 회원에게는 보이지 않는다

const DONE: Record<string, string> = { fixed: "고침", dropped: "뺌", kept: "그대로 둠" };

type Counted = Pick<Trust, "total" | "confirmed">;
const add = (list: readonly (Counted | undefined)[]): Counted => list.reduce<Counted>((a, x) => ({ total: a.total + (x?.total ?? 0), confirmed: a.confirmed + (x?.confirmed ?? 0) }), { total: 0, confirmed: 0 });

/** cells는 이슈 글, script는 앵커 원고, past는 최근 이레의 원고 기록(오늘 것까지). 둘 다 아직 없으면 null */
export function trustNotice(cells: Trust | undefined, script: Trust | undefined, past: readonly (Pick<ScriptReview, "trust" | "cells"> | null)[], what: string): AdminAlert | null {
  const parts = [
    ["이슈 글", cells],
    ["앵커 원고", script],
  ] as const;
  const said = parts.flatMap(([name, t]) => (!t ? [] : t.total ? [`${name} ${trustScore(t)}점`] : [`${name} 못 잼`]));
  if (!said.length) return null;
  const open = parts.flatMap(([name, t]) => (t?.open ?? []).map((o) => `${name} '${o.text}' ${o.why}(${DONE[o.action ?? "kept"]})`));
  const failed = parts.flatMap(([name, t]) => (t?.error ? [`${name}: ${t.error}`] : []));
  const week = trustScore(add(past.flatMap((r) => [r?.trust, r?.cells])));
  const counts = add([cells, script]);
  const detail = [
    counts.total ? `${counts.total}문장 중 ${counts.confirmed}문장의 근거를 소식에서 확인했어요.` : "",
    open.length ? `확인 안 된 것: ${open.join(" / ")}.` : "",
    failed.length ? `${failed.join(", ")}.` : "",
    week === null ? "" : `최근 이레 평균 ${week}점.`,
  ];
  return { title: `${what} 신뢰 점수: ${said.join(", ")}`, detail: detail.filter(Boolean).join(" ") };
}

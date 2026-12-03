"use client";

import { useEffect } from "react";
import { withBase } from "@/lib/base-path";
import { showGains, type GainShow } from "@/lib/gains";

/** 화면이 열리면 경제 능력치에 한 번 남긴다(app/api/abilities). 지금은 딥리서치만 */
export function AbilityPing({ kind }: { kind: "deep" }) {
  useEffect(() => {
    fetch(withBase("/api/abilities"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind }) })
      .then((r) => (r.ok ? (r.json() as Promise<{ gains?: GainShow["gains"] }>) : null))
      .then((j) => showGains(j?.gains))
      .catch(() => {});
  }, [kind]);
  return null;
}

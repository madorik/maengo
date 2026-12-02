"use client";

import { useEffect } from "react";
import { withBase } from "@/lib/base-path";

/** 화면이 열리면 경제 능력치에 한 번 남긴다(app/api/abilities). 지금은 딥리서치만 */
export function AbilityPing({ kind }: { kind: "deep" }) {
  useEffect(() => {
    fetch(withBase("/api/abilities"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind }) }).catch(() => {});
  }, [kind]);
  return null;
}

"use client";

import { useEffect, useRef, useState } from "react";
import { resultTimeLabel, type OutlookResult } from "@maengo/core/result";
import { IconExternal, IconFlag } from "@/components/icons";
import { Sheet } from "@/components/ui/Sheet";
import { withBase } from "@/lib/base-path";

// 확인거리 결과 알림을 눌렀을 때(2026-12-01 사용자 '실제로 그 뉴스 기사가 수집되면 알림 보내야 해'). 알림 주소는 /today?follow=<신청 번호>&from=result
// (pipeline/src/report-result.ts runWatchFollows). 그 결과(한 문장)와 확인한 기사(원문 링크)를 시트로 보여 주고 주소에서 표시를 지운다.

type Found = { text: string; result: Pick<OutlookResult, "at" | "headline" | "sources"> };

export function FollowResultSheet() {
  const [found, setFound] = useState<Found | null>(null);
  // 표시는 한 번만 읽는다(효과가 다시 돌아도, 개발 모드 두 번 실행)
  const id = useRef<number | null | undefined>(undefined);
  useEffect(() => {
    if (id.current === undefined) {
      const url = new URL(window.location.href);
      const n = Number(url.searchParams.get("follow"));
      id.current = Number.isSafeInteger(n) && n > 0 ? n : null;
      if (url.searchParams.has("follow")) {
        url.searchParams.delete("follow");
        window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
      }
    }
    if (!id.current) return;
    const want = id.current;
    let live = true;
    void fetch(withBase(`/api/result-follow?id=${want}`))
      .then((r) => (r.ok ? (r.json() as Promise<Found>) : null))
      .then((f) => {
        if (live && f) setFound(f);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return (
    <Sheet title="결과가 나왔어요" open={!!found} onClose={() => setFound(null)}>
      {found && (
        <div className="pb-2">
          <p className="flex items-start gap-2 text-[14px] font-semibold leading-[1.55] text-sub">
            <IconFlag className="mt-[3px] size-[14px] shrink-0" />
            <span className="min-w-0">{found.text}</span>
          </p>
          <section aria-label="결과" className="mt-3 rounded-[18px] bg-snow px-4 pb-3.5 pt-3">
            <p className="text-[12.5px] font-bold text-sub">{`결과 · ${resultTimeLabel(found.result.at)}`}</p>
            <p className="mt-1 text-[17px] font-extrabold leading-[1.5] tracking-[-0.03em] text-pretty">{found.result.headline}</p>
          </section>
          {found.result.sources.length > 0 && (
            <ul aria-label="확인한 기사" className="mt-4">
              {found.result.sources.map((s) => (
                <li key={s.url} className="border-t border-line first:border-t-0">
                  <a href={s.url} target="_blank" rel="noopener noreferrer" className="flex min-h-12 items-center gap-2 py-2.5 no-underline">
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-bold text-sub">{s.outlet}</span>
                      <span className="mt-0.5 block truncate text-[15px] font-bold text-ink">{s.title}</span>
                    </span>
                    <IconExternal className="size-4 shrink-0 text-faint" />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Sheet>
  );
}

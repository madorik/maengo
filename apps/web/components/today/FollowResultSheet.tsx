"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { resultTimeLabel, type OutlookResult } from "@maengo/core/result";
import { IconExternal, IconFlag } from "@/components/icons";
import { Sheet } from "@/components/ui/Sheet";
import { withBase } from "@/lib/base-path";

// 확인거리 결과 알림을 눌렀을 때(2026-12-01 사용자 '실제로 그 뉴스 기사가 수집되면 알림 보내야 해'). 알림 주소는 /today?follow=<신청 번호>&from=result
// (pipeline/src/report-result.ts runWatchFollows). 그 결과(한 문장)와 확인한 기사(원문 링크)를 시트로 보여 주고 주소에서 표시를 지운다.

type Found = { text: string; result: Pick<OutlookResult, "at" | "headline" | "sources"> };

/** useSearchParams 때문에 Suspense로 감싼다(components/NavProgress.tsx와 같은 까닭) */
export function FollowResultSheet() {
  return (
    <Suspense fallback={null}>
      <FollowResultHost />
    </Suspense>
  );
}

function FollowResultHost() {
  const [found, setFound] = useState<Found | null>(null);
  // 주소가 바뀔 때마다 본다(2026-12-19 점검: 처음 한 번만 읽어서, 앱이 이미 오늘 화면에 있을 때 결과 알림을 누르면
  // 주소만 바뀌고(lib/native/shell.ts go → router.push) 시트가 뜨지 않았다). 같은 표시는 한 번만 받는다(개발 모드 두 번 실행)
  const follow = useSearchParams().get("follow");
  const asked = useRef<string | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (follow === null) return;
    // 주소에서 표시를 지운다(그러면 follow가 null이 되어 이 효과가 다시 돌지만, 받는 중인 것은 버리지 않는다)
    const url = new URL(window.location.href);
    url.searchParams.delete("follow");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    const n = Number(follow);
    if (!Number.isSafeInteger(n) || n <= 0 || asked.current === follow) return;
    asked.current = follow;
    void fetch(withBase(`/api/result-follow?id=${n}`))
      .then((r) => (r.ok ? (r.json() as Promise<Found>) : null))
      .then((f) => {
        if (mounted.current && f) setFound(f);
      })
      .catch(() => {});
  }, [follow]);
  return (
    // 2026-12-02 사용자 '알림 받고 들어가면 밑에서 나오는 팝업, 가독성이 너무 안 좋아': 회색 글·회색 상자 안에 묻혀 있던 결과를 가장 크게,
    // 오늘 화면 큰 제목과 같은 망고 형광펜(insight-mark)으로. 무엇을 확인하던 건지는 그 위에 진하게, 확인한 기사는 제목 두 줄까지
    <Sheet title="결과가 나왔어요" open={!!found} onClose={() => setFound(null)}>
      {found && (
        <div className="pb-3">
          <section aria-label="확인하던 것">
            <p className="flex items-center gap-1.5 text-[13px] font-bold text-sub">
              <IconFlag className="size-[14px] shrink-0" />
              확인하던 것
            </p>
            <p className="mt-1 text-[16px] font-semibold leading-[1.55] tracking-[-0.02em] text-ink/85 text-pretty">{found.text}</p>
          </section>
          <section aria-label="결과" className="mt-5 border-t border-line pt-5">
            <p className="text-[13px] font-bold text-mango-deep">{resultTimeLabel(found.result.at)} 결과</p>
            <p className="mt-2 text-[22px] font-extrabold leading-[1.5] tracking-[-0.035em] text-ink text-pretty">
              <span className="insight-mark">{found.result.headline}</span>
            </p>
          </section>
          {found.result.sources.length > 0 && (
            <section aria-label="확인한 기사" className="mt-7">
              <p className="text-[13px] font-bold text-sub">확인한 기사</p>
              <ul className="mt-1.5">
                {found.result.sources.map((s) => (
                  <li key={s.url} className="border-t border-line first:border-t-0">
                    <a href={s.url} target="_blank" rel="noopener noreferrer" className="flex min-h-12 items-start gap-3 py-3 no-underline">
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 text-[15.5px] font-semibold leading-[1.5] tracking-[-0.02em] text-ink">{s.title}</span>
                        <span className="mt-1 block text-[13px] font-medium text-sub">{s.outlet}</span>
                      </span>
                      <IconExternal className="mt-1 size-4 shrink-0 text-sub" />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </Sheet>
  );
}

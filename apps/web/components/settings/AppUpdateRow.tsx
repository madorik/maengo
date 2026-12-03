"use client";

import { useEffect, useState } from "react";
import { IconChevronRight } from "@/components/icons";
import { isNewerVersion } from "@/lib/app-client";
import { withBase } from "@/lib/base-path";
import { storeAppUrl } from "@/lib/site";

/**
 * 설정 > 앱 정보의 버전과 '최신으로 업데이트하기'(2026-12-03 사용자). 앱에서만 업데이트 줄이 나온다.
 * 지금 버전은 앱이 알려 주는 진짜 버전(@capacitor/app getInfo). User-Agent의 버전(apps/mobile/package.json)은 1.4.0까지 앱 버전과 달랐다(1.3.2).
 * 최신 버전은 /api/app-version(iOS는 App Store 조회, 안드로이드는 손으로 올리는 값). 누르면 스토어 앱의 맹고 페이지가 열린다
 */
export function AppUpdateRow({ platform, uaVersion, webVersion }: { platform: "ios" | "android" | null; uaVersion: string | null; webVersion: string }) {
  const [version, setVersion] = useState(uaVersion);
  const [latest, setLatest] = useState<string | null>(null);

  useEffect(() => {
    if (!platform) return;
    let live = true;
    void (async () => {
      try {
        const { Capacitor } = await import("@capacitor/core");
        if (Capacitor.isNativePlatform()) {
          const { App } = await import("@capacitor/app");
          const info = await App.getInfo();
          if (live && info.version) setVersion(info.version);
        }
      } catch {}
      try {
        const r = await fetch(withBase(`/api/app-version?platform=${platform}`));
        const j = (await r.json()) as { latest: string | null };
        if (live) setLatest(j.latest);
      } catch {}
    })();
    return () => {
      live = false;
    };
  }, [platform]);

  const newer = isNewerVersion(latest, version);
  return (
    <>
      <p className="flex min-h-12 items-center justify-between gap-3 font-bold">
        버전
        <span className="font-round text-[15px] text-sub tabular-nums">{platform && version ? `앱 ${version} · 웹 ${webVersion}` : `웹 ${webVersion}`}</span>
      </p>
      {platform && (
        <a href={storeAppUrl(platform)} target="_blank" rel="noopener" className="flex min-h-12 items-center justify-between gap-3 font-bold text-ink no-underline hover:underline">
          최신으로 업데이트하기
          <span className="flex items-center gap-1.5">
            {latest && (
              <span className={`text-[13.5px] font-bold ${newer ? "text-mango-deep" : "text-sub"}`}>
                {newer ? `${latest} 나왔어요` : "최신 버전이에요"}
              </span>
            )}
            <IconChevronRight className="size-4 text-sub" />
          </span>
        </a>
      )}
    </>
  );
}

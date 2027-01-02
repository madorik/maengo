"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAnchor } from "@/components/providers/AnchorProvider";
import { usePlayer } from "@/components/providers/PlayerProvider";
import { useProfile } from "@/components/providers/ProfileProvider";
import { useToday } from "@/components/providers/TodayProvider";
import { track } from "@/lib/analytics";
import { withBase } from "@/lib/base-path";
import { useTourPhase } from "@/lib/feature-tour-state";
import { tourState as premiumTourState } from "@/lib/premium-tour";
import { updateNewsItems, type UpdateNewsKind } from "@/lib/update-news";
import { markUpdateNewsSeen, setUpdateNewsPhase, updateNewsSeenHere } from "@/lib/update-news-state";

/**
 * '업데이트 소식' 팝업: 개편 전에 가입한 회원에게 사람마다 한 번(누구에게·언제부터는 lib/update-news.ts, 봤는지는 lib/server/update-news.ts).
 * 2026-12-26 사용자 '그냥 담백하게 업데이트 소식만', '디자인도 심플하게': 흰 바탕에 글만, 메뉴 셋을 가는 줄로 나눈다. 그림·넘기기·구독 권유 없음.
 * 버튼은 확인(닫기)과 증시 분석(같은 날 사용자 '증시 분석 읽어보기 이건 냅둬'). 2027-01-02부터 분석이 Free에게도 열려 누구나 바로 그 글로.
 * 같은 날 판이 둘이 됐다: 개편 전체(full)와, 그걸 이미 본 Free에게 증시·일정이 열린 것만(open)
 * 오늘 화면에서, 다른 창·띠가 없고 소리가 나지 않을 때 뜬다. 떠 있는 동안과 닫은 뒤 얼마간은 앱을 열 때 묻는 것들이 쉰다(lib/update-news-state.ts).
 * 가입 직후 기능 안내를 아직 안 봤거나 막 끝낸 회원, Premium 혜택 보기 중인 회원은 다음에 열 때
 */

/** 오늘 화면이 그려지고 이만큼 뒤에(열자마자 뜨면 어리둥절) */
const DELAY_MS = 900;
const RETRY_MS = 1000;
/** 다른 창·띠가 떠 있는지(있으면 닫힐 때까지 기다린다) */
const busy = () =>
  document.querySelector("dialog[open], [data-urgent-toast], [data-push-offer], [data-listen-offer], [data-bottom-toast], [data-feature-tour]") !== null || premiumTourState() !== null;
/** 로컬 확인용: 개발 서버에서만 /today?update_news=1(전체 판)·update_news=open(짧은 판)이면 조건과 상관없이 띄운다(기록도 남기지 않는다) */
const forced = (): UpdateNewsKind | null => {
  const v = process.env.NODE_ENV === "production" ? null : new URLSearchParams(window.location.search).get("update_news");
  return v === null ? null : v === "open" ? "open" : "full";
};

export function UpdateNews({ due }: { due: UpdateNewsKind | null }) {
  const pathname = usePathname();
  const premium = useProfile().plan === "plus";
  const [kind, setKind] = useState<UpdateNewsKind>(due ?? "full");
  const { data } = useToday();
  const tour = useTourPhase();
  const player = usePlayer();
  const anchor = useAnchor();
  const ref = useRef<HTMLDialogElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const shown = useRef(false);
  /** 증시로 가는 버튼을 눌러 닫혔는지(GA4 update_news의 action) */
  const opened = useRef(false);
  const sounding = player.status === "playing" || anchor.status === "playing" || anchor.status === "loading";
  const soundingRef = useRef(sounding);
  useEffect(() => {
    soundingRef.current = sounding;
  }, [sounding]);
  const tourFirst = !!data.signupGift && tour !== "seen";

  useEffect(() => {
    if (shown.current) return;
    const test = forced();
    const show = test ?? due;
    if (!show || (!test && (tourFirst || updateNewsSeenHere(show)))) return setUpdateNewsPhase("none");
    setUpdateNewsPhase("waiting");
    if (pathname !== "/today") return;
    let t = window.setTimeout(function check() {
      const d = ref.current;
      if (!d) return;
      if (busy() || soundingRef.current || document.visibilityState !== "visible") {
        t = window.setTimeout(check, RETRY_MS);
        return;
      }
      shown.current = true;
      setKind(show);
      d.showModal();
      track("update_news", { action: "show" });
      // 첫 포커스는 글에(버튼에 주면 열자마자 테두리가 보인다). 화면 읽기는 제목부터 읽는다
      panelRef.current?.focus({ preventScroll: true });
      setUpdateNewsPhase("open");
      if (test) return;
      markUpdateNewsSeen(show);
      void fetch(withBase(`/api/update-news?kind=${show}`), { method: "POST", keepalive: true }).catch(() => {});
    }, DELAY_MS);
    return () => window.clearTimeout(t);
  }, [due, tourFirst, pathname]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="update-news-title"
      onClose={() => {
        setUpdateNewsPhase("done");
        track("update_news", { action: opened.current ? "open" : "close" });
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) ref.current?.close();
      }}
      className="sheet m-auto max-h-none w-[min(345px,calc(100vw-32px))] max-w-none bg-transparent p-0"
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="flex max-h-[calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom)-32px)] flex-col rounded-[24px] bg-paper text-ink outline-none"
      >
        <h2 id="update-news-title" className="flex items-center gap-1.5 px-6 pb-4 pt-6 text-[23px] font-black leading-tight tracking-[-0.045em]">
          업데이트 소식
          {/* eslint-disable-next-line @next/next/no-img-element -- 27KB 고정 그림 하나, 크기 바꾸기가 필요 없다 */}
          <img src={withBase("/emoji/party-popper.png")} alt="" width={28} height={28} loading="lazy" className="size-7" />
        </h2>
        <dl className="min-h-0 overflow-y-auto overscroll-contain px-6">
          {updateNewsItems(kind, premium).map((item) => (
            <div key={item.menu} className="border-t border-line py-4">
              <dt className="flex items-baseline gap-2 text-[16px] font-extrabold tracking-[-0.035em]">
                <span className="shrink-0">{item.menu}</span>
                <span className="font-semibold">{item.title}</span>
              </dt>
              <dd className="mt-2">
                <ul className="space-y-1">
                  {item.lines.map((line) => (
                    <li key={line} className="relative text-balance break-keep pl-3 text-[14.5px] font-medium leading-[1.5] tracking-[-0.025em] text-sub before:absolute before:left-0 before:top-[0.68em] before:size-[3px] before:rounded-full before:bg-current">
                      {line}
                    </li>
                  ))}
                </ul>
              </dd>
            </div>
          ))}
        </dl>
        <div className="flex gap-2 px-6 pb-6 pt-2">
          <button type="button" onClick={() => ref.current?.close()} className="min-h-[52px] shrink-0 rounded-full bg-snow px-5 text-[15.5px] font-bold text-ink active:scale-[0.97]">
            확인
          </button>
          <Link
            href="/market/kospi"
            onClick={() => {
              opened.current = true;
              ref.current?.close();
            }}
            className="btn min-h-[52px] min-w-0 flex-1 px-3 text-[16px] no-underline">
            증시 분석 읽어 보기
          </Link>
        </div>
      </div>
    </dialog>
  );
}

"use client";

import { IconNext, IconPause, IconPlay, IconPrev } from "@/components/icons";
import { useAnchor } from "@/components/providers/AnchorProvider";
import { Spinner } from "@/components/ui/Spinner";
import { dayWord } from "@/lib/briefing-when";
import { Switch } from "./controls";
import { JustHeard, ParaLink } from "./JustHeard";
import { SeekBar, SKIP_MS, SkipButton } from "./SeekBar";

/**
 * 플레이어 창의 '앵커 브리핑' 쪽(2026-12-06 시안 ②·④, 사용자 '오늘 플레이어를 브리핑이랑 오늘 소식 둘 다 가능하게').
 * 위: 맹고 소리 막대 + 지금 상태, 제목('서울 아파트값부터 미국 11월 고용까지'), 재생 막대, ⏮(이전 이슈) −15 ▶ +15 ⏭(다음 이슈).
 * 아래: 원고. 지금 읽는 문단에 망고 세로 줄(글자 수로 어림한 자리, lib/player/anchor-time.ts), 문단을 누르면 거기부터.
 * 문단 아래엔 그 이야기의 기사 한 줄, 끝까지 들으면 위에 '방금 들은 소식'(2026-12-12 듣기에서 기사로 가는 다리, lib/script-links.ts).
 * 누구나 원고 전부를 보고 끝까지 듣는다(Free 퇴근길은 2027-01-02부터, 그 전엔 첫머리만 들려주고 Premium을 물었다).
 * '다 들으면 오늘 소식 이어 듣기'는 이어 들을 수 있을 때만(Free가 그날 무료 몫을 다른 브리핑에서 썼으면 넘어가지 않는다)
 */
export function AnchorPanel({ big }: { big: boolean }) {
  const a = useAnchor();
  const on = a.status === "playing" || a.status === "loading";
  const paras = a.script?.paragraphs ?? [];
  // 아침 브리핑 전이면 '어제 소식'(2026-12-29)
  const news = `${a.date ? dayWord(a.date) : "오늘"} 소식`;
  const [t0, t1] = a.script?.topics ?? [];
  const title = t0 && t1 ? `${t0}부터 ${t1}까지` : t0 ? `${t0} 소식` : `${a.slotLabel} 앵커 브리핑`;
  const state =
    a.status === "loading"
      ? "앵커 브리핑을 준비하고 있어요"
      : a.status === "error"
        ? "음성을 열지 못했어요. 다시 눌러 주세요"
        : a.status === "playing"
          ? "앵커가 이어서 전해요"
          : a.status === "paused"
            ? "멈춤"
            : a.status === "done"
              ? "다 들었어요"
              : "오늘 핵심을 앵커가 이어서 전해요";
  // 끝까지 들었으면 원고에 짝지은 기사를 위에 모아 둔다(2026-12-12 듣기에서 기사로 가는 다리)
  const links = a.script?.links ?? [];
  const heard = a.status === "done" ? links.flat() : [];

  return (
    <>
      <div className={big ? "px-5 pb-4 pt-3" : "px-4 pb-3 pt-3"}>
        <p className="flex items-center gap-2 text-[13.5px] font-bold text-sub" aria-live="polite">
          <BarsMark />
          {state}
        </p>
        <p className={`mt-1.5 line-clamp-2 break-keep font-extrabold leading-snug tracking-[-0.035em] ${big ? "min-h-[56px] text-[20px]" : "min-h-[44px] text-[16px]"}`}>{title}</p>
        <SeekBar valueMs={a.posMs} totalMs={a.durMs} onSeek={a.seekTo} disabled={!a.durMs} label="앵커 브리핑 재생 위치" className={big ? "mt-2 h-4" : "mt-1 h-3"} />
        <div className={`flex items-center justify-center gap-1 min-[360px]:gap-2 ${big ? "mt-4" : "mt-2"}`}>
          <button type="button" aria-label="이전 이슈" onClick={() => a.goPara(a.cur - 1)} disabled={!paras.length || a.cur <= 0 || !a.durMs} className="btn btn-ghost size-11 min-h-0 shrink-0 rounded-full p-0 min-[360px]:size-12">
            <IconPrev />
          </button>
          <SkipButton dir={-1} onClick={() => a.skipBy(-SKIP_MS)} disabled={!a.durMs} className="size-11 min-[360px]:size-12" />
          <button
            type="button"
            aria-label={on ? "앵커 브리핑 일시정지" : "앵커 브리핑 재생"}
            aria-busy={a.status === "loading" || undefined}
            onClick={a.toggle}
            className={`btn btn-sky mx-1 min-h-0 shrink-0 rounded-full p-0 ${big ? "size-16 min-[360px]:size-20" : "size-14 min-[360px]:size-16"}`}
          >
            {a.status === "loading" ? <Spinner className={big ? "size-8" : "size-6"} /> : on ? <IconPause className={big ? "size-8" : "size-6"} /> : <IconPlay className={big ? "size-9" : "size-7"} />}
          </button>
          <SkipButton dir={1} onClick={() => a.skipBy(SKIP_MS)} disabled={!a.durMs} className="size-11 min-[360px]:size-12" />
          <button type="button" aria-label="다음 이슈" onClick={() => a.goPara(a.cur + 1)} disabled={!paras.length || a.cur >= paras.length - 1 || !a.durMs} className="btn btn-ghost size-11 min-h-0 shrink-0 rounded-full p-0 min-[360px]:size-12">
            <IconNext />
          </button>
        </div>
      </div>
      {heard.length > 0 && <JustHeard items={heard} where="just_heard" className="border-t border-line px-5 pb-2 pt-3" />}
      <div className="flex items-center justify-between gap-3 border-t border-line px-5 py-2.5">
        <h3 className="text-[14px] font-extrabold">원고</h3>
        {a.todayFree && (
          <div className="min-w-0">
            <Switch label={`다 들으면 ${news} 이어 듣기`} checked={a.autoContinue} onChange={a.setAutoContinue} />
          </div>
        )}
      </div>
      {/* data-no-sheet-drag: 앱의 꽉 찬 시트에서 원고를 내려도 시트가 내려오지 않게 */}
      <div data-no-sheet-drag className={`min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 ${big ? "pb-[max(16px,env(safe-area-inset-bottom))]" : "pb-4"}`}>
        {a.scriptState === "loading" || a.scriptState === "idle" ? (
          <p className="py-3 text-[14px] font-semibold text-sub">원고를 준비하고 있어요</p>
        ) : a.scriptState !== "ready" ? (
          <p className="py-3 text-[14px] font-semibold text-sub">{a.scriptState === "none" ? "이 브리핑은 앵커 원고가 없어요" : "원고를 불러오지 못했어요"}</p>
        ) : (
          <ol className="flex flex-col gap-3.5 pt-1">
            {paras.map((p, i) => {
              const now = !!a.durMs && i === a.cur && (a.status === "playing" || a.status === "paused" || a.status === "loading");
              return (
                <li key={i}>
                  <button
                    type="button"
                    onClick={() => a.goPara(i)}
                    aria-current={now || undefined}
                    className={`block w-full break-keep text-left text-[15px] leading-[1.65] tracking-[-0.02em] ${
                      now ? "-ml-4 border-l-[3px] border-mango pl-[13px] font-bold text-ink" : i < a.cur && a.durMs ? "font-semibold text-sub" : "font-semibold text-faint"
                    }`}
                  >
                    {p}
                  </button>
                  {links[i]?.map((l) => <ParaLink key={l.token} link={l} where="anchor_script" />)}
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </>
  );
}

/** 맹고 소리 막대(앱 아이콘과 같은 막대, 남색 동그라미) */
export function BarsMark({ className = "size-[22px]" }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={`shrink-0 ${className}`}>
      <circle cx="12" cy="12" r="12" fill="#1F2340" />
      {[
        [6.2, 13.4, 4.2],
        [9.1, 10.2, 7.4],
        [12, 8.6, 9],
        [14.9, 9.8, 7.8],
        [17.8, 13.2, 4.4],
      ].map(([x, y, h]) => (
        <rect key={x} x={x! - 0.95} y={y} width="1.9" height={h} rx="0.95" fill="#FFC23D" />
      ))}
    </svg>
  );
}

"use client";

import { dayPartOf, notifyTimeLabel, PUSH_TIME_RANGE, PUSH_TIME_STEP_MIN } from "@maengo/core/kst";
import { useState, useTransition } from "react";
import { savePushTime } from "@/app/actions";
import { track } from "@/lib/analytics";
import { TOUR_PUSH_TIME_EVENT } from "@/lib/premium-tour";
import { IconChevronRight } from "@/components/icons";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { TIME_WHEEL_ROW, TimeWheel } from "./TimeWheel";

type Slot = "am" | "pm";

const MINUTES = Array.from({ length: 60 / PUSH_TIME_STEP_MIN }, (_, i) => i * PUSH_TIME_STEP_MIN);
const clock = (hhmm: string) => {
  const [h = 0, m = 0] = hhmm.split(":").map(Number);
  return h * 60 + m;
};
const hhmm = (t: number) => `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
/** 그 slot에서 고를 수 있는 시(24시간) */
const hoursOf = (slot: Slot) => {
  const r = PUSH_TIME_RANGE[slot];
  const out: number[] = [];
  for (let h = Math.floor(clock(r.from) / 60); h <= Math.floor(clock(r.to) / 60); h++) out.push(h);
  return out;
};
const inRange = (slot: Slot, t: number) => t >= clock(PUSH_TIME_RANGE[slot].from) && t <= clock(PUSH_TIME_RANGE[slot].to);
const clamp = (slot: Slot, t: number) => Math.min(clock(PUSH_TIME_RANGE[slot].to), Math.max(clock(PUSH_TIME_RANGE[slot].from), t));

/**
 * 설정 > 알림의 출근길·퇴근길(주말엔 오전·오후) 알림 시각 줄(2026-12-08 사용자: '오전/오후 브리핑 알림 받는 시간 정하기', 시안 캔버스 4b5eCGjzRFSkxpsAfnbrTL).
 * 브리핑은 모두 07:10·17:10에 열리고 알림만 고른 시각에 간다. 줄을 누르면 아래에서 시트가 올라오고 알람처럼 시·분 바퀴를 돌려 맞춘다(10분 단위).
 * 바퀴만 돌려서는 바뀌지 않고 '저장'을 눌러야 바뀐다. 범위 밖(07:00 등)은 흐리게, 거기서 멈추면 가장 가까운 끝으로 굴러간다.
 * 저장하면 '오늘부터/내일부터 아침 8시 40분에 알려 드릴게요'(오늘 그 알림이 이미 갔거나 시각이 지났으면 내일부터)
 * 2026-12-09 범위를 아침 12시·밤 12시(24:00)까지 넓혀, 바퀴 왼쪽 글자를 오전·오후 대신 고른 시의 때 이름(아침·낮·오후·저녁·밤)으로 바꿨다
 * (오전·오후로는 낮 12시가 '오전 12', 자정이 '오후 12'로 읽혔다). Premium 혜택 보기 3단계가 이 줄을 쓴다(저장하면 TOUR_PUSH_TIME_EVENT)
 */
export function PushTimeRows({ names, pushAt }: { names: Record<Slot, string>; pushAt: Record<Slot, string> }) {
  const [saved, setSaved] = useState(pushAt);
  const [open, setOpen] = useState<Slot | null>(null);
  // 시트를 닫는 동안에도 제목·바퀴가 그대로 보이게 마지막으로 연 slot을 남긴다
  const [shown, setShown] = useState<Slot>("am");
  const [draft, setDraft] = useState(clock(pushAt.am));
  const [pending, start] = useTransition();
  const toast = useToast();

  const openSheet = (slot: Slot) => {
    setShown(slot);
    setDraft(clock(saved[slot]));
    setOpen(slot);
  };

  const hours = hoursOf(shown);
  const h = Math.floor(draft / 60);
  const m = draft % 60;
  const hourIndex = Math.max(0, hours.indexOf(h));
  const minuteIndex = Math.max(0, MINUTES.indexOf(m));

  // 바퀴가 멈췄을 때: 고를 수 없는 시각이면 범위 끝으로(바퀴도 그리로 굴러간다)
  const pick = (hour: number, minute: number) => setDraft(clamp(shown, hour * 60 + minute));

  const save = () => {
    const slot = shown;
    const value = hhmm(clamp(slot, draft));
    if (value === saved[slot]) {
      setOpen(null);
      return;
    }
    start(async () => {
      const r = await savePushTime(slot, value);
      if (r.error) {
        toast.showError(r.error);
        return;
      }
      setSaved((s) => ({ ...s, [slot]: r.at }));
      track("push_time", { slot, time: r.at });
      window.dispatchEvent(new Event(TOUR_PUSH_TIME_EVENT));
      setOpen(null);
      toast.showInfo(`${r.fromToday ? "오늘부터" : "내일부터"} ${notifyTimeLabel(r.at)}에 알려 드릴게요`);
    });
  };

  return (
    <>
      <div className="mt-1" data-push-time>
        {(["am", "pm"] as const).map((slot) => (
          <button
            key={slot}
            type="button"
            onClick={() => openSheet(slot)}
            aria-label={`${names[slot]} 알림 시각, ${notifyTimeLabel(saved[slot])}`}
            className="flex min-h-14 w-full items-center justify-between gap-3 border-t border-line text-left first:border-t-0"
          >
            <span className="text-[15px] font-semibold">{names[slot]}</span>
            <span className="flex items-center gap-1.5">
              <span className="text-[15px] font-extrabold tabular-nums">{notifyTimeLabel(saved[slot])}</span>
              <IconChevronRight className="size-4 text-sub" />
            </span>
          </button>
        ))}
      </div>

      <Sheet title={`${names[shown]} 알림`} open={open !== null} onClose={() => setOpen(null)}>
        <div className="relative" style={{ height: TIME_WHEEL_ROW * 5 }}>
          {/* 고른 줄: 위아래 가는 선 둘(회색 면은 쓰지 않는다) */}
          <div aria-hidden className="pointer-events-none absolute inset-x-0 border-y-[1.5px] border-line" style={{ top: TIME_WHEEL_ROW * 2, height: TIME_WHEEL_ROW }} />
          <div
            className="absolute inset-0 flex justify-center"
            style={{ maskImage: "linear-gradient(180deg, transparent 0, #000 30%, #000 70%, transparent 100%)", WebkitMaskImage: "linear-gradient(180deg, transparent 0, #000 30%, #000 70%, transparent 100%)" }}
          >
            <div className="flex w-[72px] items-center justify-center text-[20px] font-extrabold">{dayPartOf(h)}</div>
            <div className="w-24">
              {/* 시트를 열 때마다 새로 그려 처음 자리를 다시 잡는다 */}
              <TimeWheel
                key={`${shown}-${open}-h`}
                label="시"
                items={hours.map((x) => String(x <= 12 ? x : x - 12))}
                index={hourIndex}
                onChange={(i) => pick(hours[i]!, m)}
              />
            </div>
            <div aria-hidden className="font-round flex w-6 items-center justify-center pb-1.5 text-[38px] font-black">
              :
            </div>
            <div className="w-24">
              <TimeWheel
                key={`${shown}-${open}-m`}
                label="분"
                loop
                items={MINUTES.map((x) => String(x).padStart(2, "0"))}
                index={minuteIndex}
                disabled={(i) => !inRange(shown, h * 60 + MINUTES[i]!)}
                onChange={(i) => pick(h, MINUTES[i]!)}
              />
            </div>
          </div>
        </div>
        <div className="mt-4 flex gap-2.5">
          <button type="button" onClick={() => setOpen(null)} className="h-14 flex-1 rounded-2xl text-[17px] font-extrabold">
            취소
          </button>
          <button type="button" onClick={save} disabled={pending} className="btn h-14 flex-[2] rounded-2xl text-[17px] font-black disabled:opacity-60">
            저장
          </button>
        </div>
      </Sheet>
    </>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { ReportPeriod } from "@maengo/core/report";
import { noteReportVisit, reportSeen } from "@/app/actions";
import { announceUnread } from "@/components/app/NotificationBell";
import { BOOSTER_CHECK_EVENT } from "@/components/premium/BoosterPopup";
import { IconCheck } from "@/components/icons";
import { Spinner } from "@/components/ui/Spinner";
import { track } from "@/lib/analytics";
import { withBase } from "@/lib/base-path";

/** Free가 리포트 화면에 들어왔다(핫부스터 신호, app/actions.ts noteReportVisit). 미리 받기로 그려진 것은 세지 않게 화면에 뜬 뒤 부른다 */
export function ReportVisit() {
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    // 센 뒤 팝업이 다시 묻게 한다(이번에 띄울 차례가 됐으면 바로 뜬다)
    void noteReportVisit()
      .then(() => window.dispatchEvent(new Event(BOOSTER_CHECK_EVENT)))
      .catch(() => {});
  }, []);
  return null;
}

/** 리포트를 열었다: 오늘 화면 안내 카드를 거두고 report_open을 남긴다(리포트마다 한 번). 종의 그 리포트 알림도 읽음으로 */
export function ReportSeen({ period, start }: { period: ReportPeriod; start: string }) {
  useEffect(() => {
    track("report_open", { kind: period });
    void reportSeen(period, start).then(announceUnread, () => {});
  }, [period, start]);
  return null;
}

const MAKE_ERRORS: Record<string, string> = {
  blocked: "지금은 요청이 많아 만들 수 없어요. 조금 뒤에 다시 눌러 주세요.",
  not_due: "아직 정리할 일정이 없어요.",
  premium: "Premium에서 받을 수 있어요.",
};

/** 만드는 차례 한 줄: 하는 중의 말과 끝난 뒤의 말 */
import type { Step } from "@/lib/report-steps";

// 만들 때 짚는 단계(MAKE_STEPS 등)는 lib/report-steps.ts에 둔다: 이 파일은 'use client'라 서버 페이지가 여기서 읽으면 배열이 아니라
// 참조 객체가 되어 [...MAKE_STEPS]에서 서버 오류가 났다(2026-12-04 리뷰, 오늘 DIR_TEXT 버그와 같은 원인)


/** 한 줄을 보여 주는 시간(만드는 중). 다 만들어지면 남은 줄은 빠르게(FINISH_MS) 지나간다 */
const STEP_MS = 1400;
const FINISH_MS = 260;

/**
 * 리포트를 지금 만든다(api/report). 다 되면 그 리포트로 옮긴다.
 * steps를 주면 누른 뒤 버튼 자리에 만드는 차례를 한 줄씩 보인다(지난 줄은 체크, 지금 줄은 돌아가는 표시). 서버는 차례를 알려 주지 않아 시간으로 넘기고,
 * 마지막 줄은 답이 올 때까지 머문다. 답이 먼저 오면 남은 줄을 빠르게 지나 모두 체크한 뒤 옮긴다(이미 만들어 둔 정리를 쓰면 1초 안에 끝난다)
 */
export function MakeReport({ period, label, steps }: { period: ReportPeriod; label: string; steps?: readonly Step[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  /** 지금 줄(steps.length면 모두 끝) */
  const [at, setAt] = useState(0);
  /** 서버 답이 왔다(남은 줄을 빠르게 지난다) */
  const [done, setDone] = useState(false);
  const target = useRef<string>("/report");
  const [, startTransition] = useTransition();
  const go = () =>
    startTransition(() => {
      router.replace(target.current);
      router.refresh();
    });

  // 만드는 동안: 한 줄씩 넘기되 마지막 줄에서 기다린다
  useEffect(() => {
    if (!busy || done || !steps?.length) return;
    const t = window.setInterval(() => setAt((a) => Math.min(a + 1, steps.length - 1)), STEP_MS);
    return () => window.clearInterval(t);
  }, [busy, done, steps]);
  // 답이 온 뒤: 남은 줄을 빠르게 체크하고 옮긴다
  useEffect(() => {
    if (!done || !steps?.length) return;
    const t = window.setTimeout(() => (at < steps.length ? setAt(at + 1) : go()), at < steps.length ? FINISH_MS : 450);
    return () => window.clearTimeout(t);
    // go는 렌더마다 새로 만들어지지만 target·router만 쓴다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done, at, steps]);

  const make = async () => {
    setBusy(true);
    setDone(false);
    setAt(0);
    setError("");
    track("report_make", { kind: period });
    try {
      const res = await fetch(withBase("/api/report"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ period }) });
      const out = (await res.json().catch(() => ({}))) as { status?: string; start?: string; error?: string };
      if (!res.ok) {
        setError(MAKE_ERRORS[out.error ?? ""] ?? "만들지 못했어요. 다시 눌러 주세요.");
        setBusy(false);
        return;
      }
      target.current = out.start ? `/report?d=${out.start}` : "/report";
      if (steps?.length) setDone(true);
      else go();
    } catch {
      setError("만들지 못했어요. 다시 눌러 주세요.");
      setBusy(false);
    }
  };

  if (busy && steps?.length) {
    const shown = steps.slice(0, Math.min(at + 1, steps.length));
    return (
      <div className="rounded-[18px] bg-snow px-4 py-4">
        <ol aria-label="이번 주 경제 일정을 만드는 차례" className="flex flex-col gap-3">
          {shown.map(([doing, done], k) => {
            const finished = k < at;
            return (
              <li key={doing} className={`make-step flex items-start gap-3 text-[15px] leading-[1.45] ${finished ? "font-medium text-ink/72" : "font-bold text-ink"}`}>
                <span aria-hidden="true" className="mt-px flex size-5 shrink-0 items-center justify-center">
                  {finished ? (
                    <span className="flex size-5 items-center justify-center rounded-full bg-mango text-[#17181C]">
                      <IconCheck className="size-3.5" />
                    </span>
                  ) : (
                    <Spinner className="size-4" />
                  )}
                </span>
                <span className="min-w-0 flex-1 text-pretty">{finished ? done : doing}</span>
              </li>
            );
          })}
        </ol>
        <p aria-live="polite" className="sr-only">
          {at < steps.length ? steps[at]![0] : "다 만들었어요"}
        </p>
      </div>
    );
  }

  return (
    <div>
      <button type="button" onClick={make} disabled={busy} className="btn w-full">
        {busy ? (
          <>
            <Spinner className="size-5" />
            만드는 중
          </>
        ) : (
          label
        )}
      </button>
      <p aria-live="polite" className="mt-2 text-center text-[13px] font-bold text-cherry empty:hidden">
        {error}
      </p>
    </div>
  );
}

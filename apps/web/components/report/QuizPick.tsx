"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { shownDelta } from "@maengo/core/abilities";
import type { QuizPick as Pick } from "@maengo/core/quiz";
import { useToast } from "@/components/ui/Toast";
import { withBase } from "@/lib/base-path";
import { showGains } from "@/lib/gains";
import type { QuizView } from "@/lib/server/quiz";

/**
 * 결과 맞히기 O/X(2026-12-02 사용자 '질문도 O / X 형태로 간단히', 시안 캔버스 '결과 맞히기'). 이번 주 리포트 일정마다, Free·Premium 같다.
 * 일정 날 전까지 고르고 바꿀 수 있다. 결과가 나오면 맞혔는지와 예지력 점수(매긴 뒤)를 보인다.
 * 자리는 일정 제목 바로 아래(2026-12-19 사용자 시안 B2 '날짜 칸만': 예전엔 핵심 탭 맨 아래라 O/X가 두 번만 눌렸다). 위로 올라온 만큼 읽는 자리를 덜 먹게
 * 고르는 단추를 84px에서 64px로 줄였다(시안엔 고르기가 끝난 날만 그려져 있어 고르는 모습은 이쪽에서 정했다)
 */
export function QuizPick({ start, index, quiz, className = "" }: { start: string; index: number; quiz: QuizView; className?: string }) {
  const toast = useToast();
  const router = useRouter();
  const [pick, setPick] = useState<Pick | null>(quiz.pick);
  const [busy, setBusy] = useState(false);

  // 맞혔으면 결과를 처음 볼 때 한 번만 박수가 날아오르고 '+6 예지력'이 올라온다(2026-12-03 사용자). 틀렸을 때는 조용히
  const won = quiz.answer !== null && quiz.answer !== "none" && quiz.pick === quiz.answer && (quiz.delta ?? 0) > 0;
  useEffect(() => {
    if (!won) return;
    const key = `maengo_quiz_cheer:${start}:${index}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, "1");
    } catch {
      return;
    }
    const t = setTimeout(() => showGains([{ ability: "foresee", delta: shownDelta(quiz.delta!) }], { clap: true }), 400);
    return () => clearTimeout(t);
  }, [won, start, index, quiz.delta]);

  const choose = async (p: Pick) => {
    if (busy || !quiz.open || p === pick) return;
    const prev = pick;
    setPick(p);
    setBusy(true);
    try {
      const r = await fetch(withBase("/api/quiz"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ start, index, pick: p }) });
      if (!r.ok) throw new Error(String(r.status));
      // 아래 메뉴가 미리 받아 둔 리포트(고르기 전 모습)를 비우고 새로 받는다(components/app/BottomNav.tsx)
      router.refresh();
    } catch (e) {
      setPick(prev);
      toast.showError((e as Error).message === "409" ? "이 일정은 고르기가 끝났어요" : "고르지 못했어요. 잠시 뒤 다시 눌러 주세요");
    } finally {
      setBusy(false);
    }
  };

  const resolved = quiz.answer !== null;
  return (
    <section aria-label="결과 맞히기" className={className}>
      <h4 className="text-[17px] font-extrabold leading-[1.45] tracking-[-0.03em] text-balance">{quiz.q}</h4>
      {quiz.open ? (
        <>
          <div className="mt-2.5 grid grid-cols-2 gap-2.5">
            {(["o", "x"] as const).map((p) => {
              const on = pick === p;
              return (
                <button
                  key={p}
                  type="button"
                  aria-pressed={on}
                  aria-label={p === "o" ? "O, 그렇다" : "X, 아니다"}
                  disabled={busy}
                  onClick={() => void choose(p)}
                  className={`flex h-16 items-center justify-center rounded-2xl border-[1.5px] transition-[background-color,border-color,opacity] ${
                    on ? "border-mango-dark bg-mango" : "border-line-dark bg-paper"
                  } ${pick && !on ? "opacity-45" : ""}`}
                >
                  {/* O는 파랑, X는 빨강(2026-12-07 사용자 'O, X는 파랑 붉은색으로') */}
                  <svg viewBox="0 0 52 52" className={`size-9 ${p === "o" ? "text-fall" : "text-rise"}`} fill="none" aria-hidden="true">
                    {p === "o" ? <circle cx="26" cy="26" r="18" stroke="currentColor" strokeWidth="6.5" /> : <path d="M11 11l30 30M41 11L11 41" stroke="currentColor" strokeWidth="6.5" strokeLinecap="round" />}
                  </svg>
                </button>
              );
            })}
          </div>
          <p role="status" className={`mt-2 text-[13.5px] ${pick ? "font-bold text-ink" : "font-semibold text-sub"}`}>
            {pick ? `${pick === "o" ? "O" : "X"}를 골랐어요. 결과가 나오면 맞혔는지 알려 드릴게요` : "결과가 나오면 바로 매겨요. 맞히면 예지력 +6, 틀리면 −6"}
          </p>
        </>
      ) : (
        <p className="mt-0.5 text-[14px] font-semibold leading-[1.5] text-sub">
          {!pick ? (resolved ? "고르지 않고 지나간 일정이에요" : "고르기가 끝났어요. 결과를 기다리는 중이에요") : null}
          {pick && !resolved && `${pick === "o" ? "O" : "X"}를 골랐어요. 결과를 기다리는 중이에요`}
          {pick && quiz.answer === "none" && `${pick === "o" ? "O" : "X"}를 골랐어요. 결과가 어느 쪽도 아니어서 점수 없이 넘어가요`}
          {pick && (quiz.answer === "o" || quiz.answer === "x") && (
            <span className="text-ink">
              {pick === quiz.answer ? <span className="outcome-mark font-extrabold">맞혔어요!</span> : <span className="font-extrabold">아쉽게 틀렸어요.</span>}
              {` 답은 ${quiz.answer === "o" ? "O" : "X"}예요.`}
              {quiz.delta !== null && quiz.delta !== 0 && <span className={`ml-1 font-extrabold ${quiz.delta > 0 ? "text-mango-deep" : "text-ink"}`}>{`예지력 ${shownDelta(quiz.delta) > 0 ? "+" : "−"}${Math.abs(shownDelta(quiz.delta))}`}</span>}
            </span>
          )}
        </p>
      )}
    </section>
  );
}

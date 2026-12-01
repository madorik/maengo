"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { MONEY_EXAMPLE, moneyLines, rateMove } from "@maengo/core/money";
import type { InsightMarket } from "@maengo/core/markets";
import { Sheet } from "@/components/ui/Sheet";
import { InterestCalculator } from "./InterestCalculator";

// 이자 계산기(2026-12-01 사용자: 결제할 이유 3번으로 '내 돈으로 보면'을 만들었다가 같은 날 '사용자 실제 돈도 아니잖아' → '이자 계산기',
// 'free도 열어줘버려. 그냥 계산기인데 뭐' → Free·Premium 모두, '보통 대출이자 계산기처럼' → '계산기 열기'로 여는 창, '저장하지마' → 저장 없음).
// 이슈 분석 상세의 '숫자로 보면' 바로 아래. 금리가 움직인 날만 보인다: 예시 금액(3억 원)으로 한 달 이자가 얼마나 달라지는지 한 줄(core/money.ts, AI 없음),
// 그 아래 '계산기 열기'를 누르면 갚는 방법·빌린 금액·기간·거치 기간·금리로 계산하는 창(InterestCalculator)이 올라온다.
// 환율 줄(해외 결제)은 화면에서 뺐다(계산은 core에 남아 있다). 화면 글자에 '대출'을 쓰지 않는다(사용자). 결제 페이지에는 넣지 않는다(사용자).
// 이 칸은 이슈 상세 시트 안에 있어서, 계산기 시트는 body에 띄운다(안쪽에 두면 바깥 시트의 끌어 내리기가 같이 움직인다).

export function MoneyPart({ markets }: { markets: InsightMarket[] }) {
  const lines = useMemo(() => moneyLines(markets, { loan: MONEY_EXAMPLE.loan, fx: 0 }).filter((l) => l.kind === "loan"), [markets]);
  const move = useMemo(() => rateMove(markets), [markets]);
  /** 계산기를 연 횟수. 열 때마다 새로 그려 지난 값이 남지 않는다(0이면 아직 안 열었다) */
  const [session, setSession] = useState(0);
  const [open, setOpen] = useState(false);
  // 저장하지 않는다(사용자). 12-01 첫 배포판이 이 기기에 남긴 금액(maengo.money.v1)은 지운다
  useEffect(() => {
    try {
      localStorage.removeItem("maengo.money.v1");
    } catch {
      // 저장소를 못 쓰는 기기는 남은 것도 없다
    }
  }, []);
  if (!lines.length || !move) return null;

  return (
    <section className="mt-9">
      <h3 className="text-[17px] font-extrabold tracking-[-0.03em] text-ink">이자 계산기</h3>
      <ul className="mt-2">
        {lines.map((l) => (
          <li key={l.kind} className="border-t border-line py-3.5 first:border-t-0">
            <p className="break-keep text-[16px] font-bold leading-[1.5] tracking-[-0.02em] text-ink tabular-nums">{l.text}</p>
            <p className="mt-1 break-keep text-[13px] font-medium leading-[1.55] text-sub">{l.basis}</p>
          </li>
        ))}
      </ul>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="text-[12.5px] font-medium text-sub">3억 원 예시로 계산했어요. 실제 이자와 다를 수 있어요</p>
        <button
          type="button"
          onClick={() => {
            setSession((n) => n + 1);
            setOpen(true);
          }}
          className="min-h-11 text-[14px] font-extrabold text-mango-deep"
        >
          계산기 열기
        </button>
      </div>
      {session > 0 &&
        createPortal(
          <Sheet title="이자 계산기" open={open} onClose={() => setOpen(false)}>
            <InterestCalculator key={session} move={move} />
          </Sheet>,
          document.body,
        )}
    </section>
  );
}

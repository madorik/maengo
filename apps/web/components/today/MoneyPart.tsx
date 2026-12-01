"use client";

import Link from "next/link";
import { useId, useMemo, useState, useSyncExternalStore } from "react";
import { MONEY_EXAMPLE, MONEY_MAX, amountText, moneyLines, parseManwon } from "@maengo/core/money";
import type { InsightMarket } from "@maengo/core/markets";
import { useProfile } from "@/components/providers/ProfileProvider";
import { PremiumBadge } from "@/components/ui/PremiumBadge";

// 내 돈으로 보면(2026-12-01 사용자: 결제할 이유 3번 '내 돈으로 바꿔 알려 주기'). 이슈 분석 상세의 '숫자로 보면' 바로 아래.
// 금리 움직임은 대출 이자로, 환율 움직임은 해외 결제액으로 바꿔 보여 준다(core/money.ts, AI 없이 계산).
// Free는 예시 금액(대출 3억 원·해외 결제 한 달 100만 원)과 '내 금액으로 보기'(Premium), Premium은 원하는 사람만 내 금액을 넣는다.
// 넣은 금액은 그 기기(localStorage)에만 둔다. 서버·AI로 보내지 않아 처리방침에 새 항목이 없다. 못 읽으면 예시 금액으로 보인다.

const STORE_KEY = "maengo.money.v1";
type Amounts = { loan: number; fx: number };

/** 이 기기에 넣어 둔 금액(글 그대로). 다른 탭·이 화면에서 바꾸면 다시 읽는다 */
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  window.addEventListener("storage", fn);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", fn);
  };
}
function snapshot(): string | null {
  try {
    return localStorage.getItem(STORE_KEY);
  } catch {
    return null;
  }
}
function parseMine(raw: string | null): Amounts {
  try {
    const v = JSON.parse(raw ?? "null") as Partial<Amounts> | null;
    return { loan: Math.max(0, Number(v?.loan) || 0), fx: Math.max(0, Number(v?.fx) || 0) };
  } catch {
    return { loan: 0, fx: 0 };
  }
}

function saveMine(a: Amounts) {
  try {
    if (a.loan || a.fx) localStorage.setItem(STORE_KEY, JSON.stringify(a));
    else localStorage.removeItem(STORE_KEY);
  } catch {
    // 저장이 막힌 기기(사생활 보호 모드 등)는 예시 금액으로 보인다
  }
  listeners.forEach((fn) => fn());
}

export function MoneyPart({ markets }: { markets: InsightMarket[] }) {
  const { plan } = useProfile();
  const premium = plan === "plus";
  const raw = useSyncExternalStore(subscribe, snapshot, () => null);
  const mine = useMemo(() => parseMine(raw), [raw]);
  const [editing, setEditing] = useState(false);
  const [loanIn, setLoanIn] = useState("");
  const [fxIn, setFxIn] = useState("");
  const loanId = useId();
  const fxId = useId();

  const own = premium && (mine.loan > 0 || mine.fx > 0);
  const amounts: Amounts = { loan: own && mine.loan ? mine.loan : MONEY_EXAMPLE.loan, fx: own && mine.fx ? mine.fx : MONEY_EXAMPLE.fx };
  const lines = useMemo(() => moneyLines(markets, amounts), [markets, amounts.loan, amounts.fx]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!lines.length) return null;

  const open = () => {
    setLoanIn(mine.loan ? String(mine.loan / 10_000) : "");
    setFxIn(mine.fx ? String(mine.fx / 10_000) : "");
    setEditing(true);
  };
  const save = (next: Amounts) => {
    saveMine(next);
    setEditing(false);
  };

  return (
    <section className="mt-9">
      <h3 className="text-[17px] font-extrabold tracking-[-0.03em] text-ink">내 돈으로 보면</h3>
      <ul className="mt-2">
        {lines.map((l) => (
          <li key={l.kind} className="border-t border-line py-3.5 first:border-t-0">
            <p className="break-keep text-[16px] font-bold leading-[1.5] tracking-[-0.02em] text-ink tabular-nums">{l.text}</p>
            <p className="mt-1 break-keep text-[13px] font-medium leading-[1.55] text-sub">{l.basis}</p>
          </li>
        ))}
      </ul>

      {editing ? (
        <form
          className="mt-3 rounded-[18px] bg-snow p-4"
          onSubmit={(e) => {
            e.preventDefault();
            save({ loan: parseManwon(loanIn, MONEY_MAX.loan), fx: parseManwon(fxIn, MONEY_MAX.fx) });
          }}
        >
          <p className="text-[13px] font-semibold leading-[1.55] text-sub">넣은 금액은 이 기기에만 저장되고, 맹고 서버로 보내지 않아요.</p>
          {[
            { id: loanId, label: "대출 잔액", value: loanIn, set: setLoanIn, hint: "30000" },
            { id: fxId, label: "한 달 해외 결제", value: fxIn, set: setFxIn, hint: "100" },
          ].map((f) => (
            <div key={f.id} className="mt-3 flex items-center gap-3">
              <label htmlFor={f.id} className="w-[104px] shrink-0 text-[14.5px] font-bold">
                {f.label}
              </label>
              <span className="flex min-w-0 flex-1 items-center gap-2 rounded-[12px] border border-line-dark bg-paper px-3">
                <input
                  id={f.id}
                  inputMode="numeric"
                  autoComplete="off"
                  value={f.value}
                  onChange={(e) => f.set(e.target.value.replace(/[^\d,]/g, ""))}
                  placeholder={f.hint}
                  className="h-11 min-w-0 flex-1 bg-transparent text-right text-[16px] font-bold tabular-nums outline-none"
                />
                <span className="shrink-0 text-[14px] font-semibold text-sub">만 원</span>
              </span>
            </div>
          ))}
          <div className="mt-4 flex gap-2">
            <button type="submit" className="btn flex-1">
              저장
            </button>
            <button type="button" onClick={() => setEditing(false)} className="h-12 rounded-full px-4 text-[15px] font-bold text-sub">
              취소
            </button>
          </div>
          {own && (
            <button type="button" onClick={() => save({ loan: 0, fx: 0 })} className="mt-2 min-h-11 text-[13.5px] font-bold text-sub underline">
              넣은 금액 지우기
            </button>
          )}
        </form>
      ) : (
        <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <p className="text-[12.5px] font-medium text-sub">
            {own
              ? `${[mine.loan ? `대출 ${amountText(mine.loan)}` : "", mine.fx ? `해외 결제 ${amountText(mine.fx)}` : ""].filter(Boolean).join(", ")}로 계산했어요`
              : "예시 금액으로 계산했어요. 실제 이자는 대출마다 달라요"}
          </p>
          {premium ? (
            <button type="button" onClick={open} className="min-h-11 text-[14px] font-extrabold text-mango-deep">
              {own ? "금액 바꾸기" : "내 금액 넣기"}
            </button>
          ) : (
            <Link href="/premium" className="inline-flex min-h-11 items-center gap-1 text-[14px] font-extrabold text-mango-deep no-underline">
              <PremiumBadge />
              내 금액으로 보기
            </Link>
          )}
        </div>
      )}
    </section>
  );
}

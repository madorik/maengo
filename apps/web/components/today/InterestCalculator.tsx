"use client";

import { useId, useState } from "react";
import { bigWonText, CALC_MAX, interestCalc, MONEY_MAX, REPAY_METHODS, wonText, type InterestInput, type InterestResult, type RateMove, type RepayMethod } from "@maengo/core/money";

// 이자 계산기 창 안쪽(2026-12-01 사용자: 보통 대출이자 계산기처럼, '저장하지마. 계산하기만 딱 하고 끝내').
// 갚는 방법·빌린 금액·기간·거치 기간·금리를 넣고 '계산하기' → 한 달 갚을 돈·총 이자, 그리고 이번 소식처럼 금리가 움직이면 얼마나 달라지는지.
// 넣은 값은 어디에도 저장하지 않는다(창을 닫으면 사라진다, MoneyPart가 열 때마다 새로 그린다). 화면 글자에 '대출'은 쓰지 않는다.
// 금리는 움직인 지표가 실제로 빌린 돈에 붙는 금리(주담대·전세·신용)일 때만 그 값으로 미리 채운다(기준금리는 빌린 돈의 금리가 아니다).

const num = (s: string) => {
  const n = Number(s.replace(/[,\s]/g, ""));
  return s.trim() && Number.isFinite(n) ? n : NaN;
};

/** 왜 계산하지 못했는지 한 줄 */
function problem(i: InterestInput): string {
  if (!(i.principal > 0)) return "빌린 금액을 넣어 주세요.";
  if (!Number.isInteger(i.months) || i.months < 1 || i.months > CALC_MAX.months) return `기간은 1~${CALC_MAX.months}개월로 넣어 주세요.`;
  if (!Number.isInteger(i.grace) || i.grace < 0 || i.grace >= i.months) return "거치 기간은 기간보다 짧아야 해요.";
  return `금리는 연 0~${CALC_MAX.ratePct}%로 넣어 주세요.`;
}

/** 한 달에 내는 돈의 이름: 방법·거치 기간에 따라 */
function monthlyLabel(method: RepayMethod, grace: boolean): { label: string; subject: string } {
  if (method === "bullet") return { label: "한 달 이자", subject: "한 달 이자가" };
  const head = grace ? "그 뒤 " : "";
  return method === "principal" ? { label: `${head}첫 달 갚을 돈`, subject: `${head}첫 달 갚을 돈이` } : { label: `${head}한 달 갚을 돈`, subject: `${head}한 달 갚을 돈이` };
}

function Field({
  id,
  label,
  unit,
  value,
  onChange,
  placeholder,
  decimal = false,
  disabled = false,
}: {
  id: string;
  label: string;
  unit: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  decimal?: boolean;
  disabled?: boolean;
}) {
  return (
    <div className={disabled ? "opacity-45" : ""}>
      <label htmlFor={id} className="text-[14px] font-bold">
        {label}
      </label>
      <span className="mt-1.5 flex items-center gap-1.5 rounded-[12px] border border-line-dark bg-paper px-3 focus-within:border-ink">
        <input
          id={id}
          inputMode={decimal ? "decimal" : "numeric"}
          autoComplete="off"
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value.replace(decimal ? /[^\d.]/g : /[^\d,]/g, ""))}
          placeholder={placeholder}
          className="h-12 min-w-0 flex-1 bg-transparent text-right text-[16px] font-bold tabular-nums outline-none placeholder:font-semibold placeholder:text-faint"
        />
        <span className="shrink-0 text-[14px] font-semibold text-sub">{unit}</span>
      </span>
    </div>
  );
}

export function InterestCalculator({ move }: { move: RateMove }) {
  const id = useId();
  const [method, setMethod] = useState<RepayMethod>("level");
  const [amount, setAmount] = useState("");
  const [months, setMonths] = useState("");
  const [grace, setGrace] = useState("");
  const [rate, setRate] = useState(move.lending ? String(move.now) : "");
  const [shown, setShown] = useState<{ input: InterestInput; result: InterestResult; shifted: InterestResult | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  // 값을 바꾸면 지난 결과는 지운다(다시 '계산하기')
  const edit = (set: (v: string) => void) => (v: string) => {
    set(v);
    setShown(null);
    setError(null);
  };

  const calculate = (e: React.FormEvent) => {
    e.preventDefault();
    const input: InterestInput = {
      method,
      principal: Math.min(MONEY_MAX.loan, Math.round(num(amount)) * 10_000),
      months: num(months),
      grace: method === "bullet" || !grace.trim() ? 0 : num(grace),
      ratePct: num(rate),
    };
    const result = interestCalc(input);
    if (!result) {
      setShown(null);
      setError(problem(input));
      return;
    }
    setError(null);
    setShown({ input, result, shifted: interestCalc({ ...input, ratePct: Math.max(0, input.ratePct + move.diff) }) });
  };

  const hint = REPAY_METHODS.find((m) => m.key === method)!.hint;
  const name = shown && monthlyLabel(shown.input.method, shown.input.grace > 0);
  const delta = shown?.shifted ? shown.shifted.monthly - shown.result.monthly : 0;

  return (
    <form onSubmit={calculate} noValidate>
      <fieldset>
        <legend className="text-[14px] font-bold">갚는 방법</legend>
        <div className="mt-1.5 grid grid-cols-3 gap-1.5">
          {REPAY_METHODS.map((m) => (
            <label
              key={m.key}
              className={`flex min-h-11 cursor-pointer items-center justify-center rounded-[12px] border px-1 text-center text-[14px] font-bold has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-mango-dark ${
                method === m.key ? "border-ink bg-snow text-ink" : "border-line text-sub"
              }`}
            >
              <input
                type="radio"
                name={`${id}-method`}
                value={m.key}
                checked={method === m.key}
                onChange={() => {
                  setMethod(m.key);
                  setShown(null);
                  setError(null);
                }}
                className="sr-only"
              />
              {m.label}
            </label>
          ))}
        </div>
        <p className="mt-2 text-[13px] font-medium leading-[1.55] text-sub">{hint}</p>
      </fieldset>

      <div className="mt-4 grid grid-cols-2 gap-x-3 gap-y-3.5">
        <Field id={`${id}-amount`} label="빌린 금액" unit="만 원" value={amount} onChange={edit(setAmount)} placeholder="30,000" />
        <Field id={`${id}-months`} label="기간" unit="개월" value={months} onChange={edit(setMonths)} placeholder="360" />
        <Field id={`${id}-grace`} label="거치 기간" unit="개월" value={method === "bullet" ? "" : grace} onChange={edit(setGrace)} placeholder="0" disabled={method === "bullet"} />
        <Field id={`${id}-rate`} label="금리 (연)" unit="%" value={rate} onChange={edit(setRate)} placeholder="4.2" decimal />
      </div>

      <button type="submit" className="btn mt-5 min-h-14 w-full text-[17px]">
        계산하기
      </button>
      {error && (
        <p role="alert" className="mt-2.5 text-[14px] font-bold text-cherry">
          {error}
        </p>
      )}

      <div aria-live="polite">
        {shown && name && (
          <section aria-label="계산 결과" className="mt-5 rounded-[18px] bg-snow px-4 pb-4 pt-1.5">
            <dl>
              {shown.result.graceMonthly != null && (
                <div className="flex items-baseline justify-between gap-3 border-b border-line py-3">
                  <dt className="text-[14.5px] font-semibold text-sub">거치 기간 한 달 이자</dt>
                  <dd className="text-[16px] font-extrabold tabular-nums">{wonText(shown.result.graceMonthly)}</dd>
                </div>
              )}
              <div className="flex items-baseline justify-between gap-3 border-b border-line py-3">
                <dt className="text-[14.5px] font-semibold text-sub">{name.label}</dt>
                <dd className="text-[19px] font-extrabold tracking-[-0.02em] tabular-nums">{wonText(shown.result.monthly)}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-3 py-3">
                <dt className="text-[14.5px] font-semibold text-sub">총 이자</dt>
                <dd className="text-[16px] font-extrabold tabular-nums">{bigWonText(shown.result.totalInterest)}</dd>
              </div>
            </dl>
            {Math.round(Math.abs(delta) / 100) > 0 && (
              <p className="break-keep border-t border-line pt-3 text-[15px] font-bold leading-[1.55]">
                이번처럼 금리가 {Math.abs(move.diff).toFixed(2)}%p {move.diff > 0 ? "오르면" : "내리면"} {name.subject} {wonText(delta)} {delta > 0 ? "늘어요" : "줄어요"}
              </p>
            )}
            <p className="mt-2 text-[12.5px] font-medium text-sub">실제 이자와 다를 수 있어요</p>
          </section>
        )}
      </div>
    </form>
  );
}

"use client";

import { useEffect, useRef } from "react";
import { IconCheck } from "@/components/icons";

// 첫 구독 무료 체험 안내 팝업(2026-10-18 사용자 결정). 확인 체크박스에 체크해야 결제 창을 띄울 수 있다(동의 기록은 남기지 않는다).

const TZ = "Asia/Seoul";

/** 체험이 끝나 첫 결제가 되는 날(한국 날짜): YYYY-MM-DD와 화면용 '10월 25일 (토)' */
export function trialChargeDay(trialDays: number, now = new Date()): { iso: string; label: string } {
  const d = new Date(now.getTime() + trialDays * 86_400_000);
  return {
    iso: d.toLocaleDateString("en-CA", { timeZone: TZ }),
    label: d.toLocaleDateString("ko-KR", { timeZone: TZ, month: "long", day: "numeric", weekday: "short" }),
  };
}

/** 팝업 안내(맨 위는 '최초 1회만') */
export function trialNotice(trialDays: number, price: string, chargeLabel: string): string[] {
  return [
    "무료 체험은 최초 1회만 받을 수 있어요.",
    `오늘부터 ${trialDays}일 동안 Premium을 무료로 써요.`,
    `체험이 끝나는 ${chargeLabel}에 월 ${price}이 자동으로 결제되고, 그 뒤로 매달 같은 날 갱신돼요.`,
    "체험 중에 해지하면 결제되지 않아요. 해지는 설정 > 플랜 > 구독 관리(App Store·Google Play 구독)에서 할 수 있어요.",
    "결제된 뒤 Premium 기능을 쓰면 그 결제는 환불할 수 없어요. 쓰지 않았으면 결제한 날부터 7일 안에 환불할 수 있어요.",
  ];
}

/**
 * 쿠폰 '한 달 무료'로 시작할 때 안내(2026-12-19 쿠폰, lib/server/coupon.ts). 체험과 같이 무료 기간이 끝나면 자동 결제라 같은 팝업에 체크받는다.
 * 체험과 달리 '최초 1회만'이 아니고(쿠폰마다), 시작 날은 스토어가 정한 한 달(chargeLabel)
 */
export function couponFreeNotice(price: string, chargeLabel: string): string[] {
  return [
    "할인 코드로 한 달 동안 Premium을 무료로 써요.",
    `무료 기간이 끝나는 ${chargeLabel}에 월 ${price}이 자동으로 결제되고, 그 뒤로 매달 같은 날 갱신돼요.`,
    "무료 기간 중에 해지하면 결제되지 않아요. 해지는 설정 > 플랜 > 구독 관리(App Store·Google Play 구독)에서 할 수 있어요.",
    "결제된 뒤 Premium 기능을 쓰면 그 결제는 환불할 수 없어요. 쓰지 않았으면 결제한 날부터 7일 안에 환불할 수 있어요.",
  ];
}

/** 쿠폰 한 달 무료가 끝나 첫 결제가 되는 날(한국 날짜, 다음 달 같은 날) */
export function monthChargeDay(now = new Date()): { iso: string; label: string } {
  const k = new Date(now.getTime() + 9 * 3600_000);
  const last = new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth() + 2, 0)).getUTCDate();
  const d = new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth() + 1, Math.min(k.getUTCDate(), last), 3));
  return {
    iso: d.toISOString().slice(0, 10),
    label: d.toLocaleDateString("ko-KR", { timeZone: "UTC", month: "long", day: "numeric", weekday: "short" }),
  };
}

/** 확인 체크박스 문구 */
export const TRIAL_AGREE_TEXT = "위 내용을 확인했습니다.";

/** 체크돼 있어야 '무료로 시작'(onStart)을 누를 수 있다 */
export function TrialConsent({
  open,
  trialDays,
  lines,
  agreeText,
  checked,
  onCheck,
  onStart,
  onCancel,
  title,
  startLabel,
}: {
  open: boolean;
  trialDays: number;
  /** 쿠폰 한 달 무료처럼 체험이 아닐 때 제목·시작 버튼 글(없으면 'n일 무료 체험 안내'·'n일 무료로 시작') */
  title?: string;
  startLabel?: string;
  lines: string[];
  agreeText: string;
  checked: boolean;
  onCheck: (on: boolean) => void;
  onStart: () => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="trial-consent-title"
      onClose={onCancel}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
      className="m-auto w-[min(360px,calc(100vw-40px))] max-w-none bg-transparent p-0"
    >
      <div className="pop rounded-[28px] bg-paper px-6 pb-6 pt-6 text-ink shadow-[0_24px_60px_rgb(31_35_64/0.35)]">
        <h2 id="trial-consent-title" className="text-[20px] font-black tracking-[-0.03em]">
          {title ?? `${trialDays}일 무료 체험 안내`}
        </h2>
        <ul className="mt-4 flex flex-col gap-2.5">
          {lines.map((l, i) => (
            <li key={l} className={`flex gap-2 text-[15px] leading-relaxed ${i === 0 ? "font-black" : "font-semibold"}`}>
              <span aria-hidden="true" className="mt-[9px] size-1.5 shrink-0 rounded-full bg-mango-deep" />
              {l}
            </li>
          ))}
        </ul>
        <button
          type="button"
          role="checkbox"
          aria-checked={checked}
          onClick={() => onCheck(!checked)}
          className="tile mt-5 flex w-full items-start gap-3 p-3.5 text-left"
        >
          <span
            aria-hidden="true"
            className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md border-2 ${checked ? "border-sky bg-sky text-white" : "border-line-dark bg-paper"}`}
          >
            {checked && <IconCheck className="size-4 [stroke-width:3.5]" />}
          </span>
          <span className="text-[14px] font-bold leading-relaxed">{agreeText}</span>
        </button>
        <button type="button" onClick={onStart} disabled={!checked} className="btn mt-5 min-h-[52px] w-full text-[16px]">
          {startLabel ?? `${trialDays}일 무료로 시작`}
        </button>
        <button type="button" autoFocus onClick={onCancel} className="mt-2 min-h-11 w-full text-[15px] font-extrabold text-sub hover:underline">
          취소
        </button>
      </div>
    </dialog>
  );
}

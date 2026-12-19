"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { COUPON_BENEFITS, type CouponBenefit } from "@maengo/core/plans";
import { IconCheck } from "@/components/icons";
import { track } from "@/lib/analytics";
import { withBase } from "@/lib/base-path";
import { PROMO_CODE_NAME } from "@/lib/coupon";

type Result = { kind: "first" } | { kind: "extended"; days: number; until: string } | { kind: "pending" } | { kind: "failed"; message: string };
type Reply = { ok: true; title: string; benefit: CouponBenefit; result: Result } | { ok: false; message: string };

/** 미룬 결제일 '2월 20일' */
const monthDay = (iso: string) => new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric" }).format(new Date(iso));

/**
 * 결제 페이지의 할인 코드 입력(2026-12-03 사용자 '프로모션 할인코드만 입력하면 할인율 적용돼서 결제되면 되는거야', 2026-12-19 살림).
 * 처음엔 글자 버튼 하나, 누르면 입력 칸. 적용되면(POST /api/coupons, lib/server/coupon.ts)
 * Free는 화면을 새로 그려 가격·결제 버튼이 쿠폰 첫 달 가격으로 바뀌고, 스토어 구독 중이면 그 자리에서 다음 결제일을 미뤘다고 알린다(한 달 무료 = 한 달, 50% = 15일)
 */
export function PromoCodeForm({ dark = false }: { /** 남색 바탕 위(/premium 머리) */ dark?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(withBase("/api/coupons"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }) });
      const r = (await res.json()) as Reply;
      if (!r.ok) return setError(r.message);
      const apply = r.result.kind === "first" ? "first" : "extend";
      track("coupon_redeem", { via: "code", kind: r.benefit, action: apply });
      if (r.result.kind === "failed") return setError(r.result.message);
      if (r.result.kind === "extended") setDone(`다음 결제일을 ${r.result.days}일 미뤄 ${monthDay(r.result.until)}로 바꿨어요. 그때까지 결제되지 않아요.`);
      if (r.result.kind === "pending") setDone(`${COUPON_BENEFITS[r.benefit].extend === "month" ? "한 달" : `${COUPON_BENEFITS[r.benefit].extend}일`}을 받았어요. 체험이 끝나고 첫 결제가 되면 다음 결제일을 그만큼 미뤄 드려요.`);
      router.refresh();
    } catch {
      setError("코드를 확인하지 못했어요. 잠시 뒤 다시 해 주세요.");
    } finally {
      setBusy(false);
    }
  };

  const sub = dark ? "text-white/72" : "text-sub";
  if (done) {
    return (
      <p role="status" className={`mt-4 flex items-start gap-2 text-[14.5px] font-bold leading-[1.55] ${dark ? "text-white" : "text-ink"}`}>
        <IconCheck className={`mt-0.5 size-[18px] shrink-0 ${dark ? "text-mango" : "text-mango-deep"}`} />
        {done}
      </p>
    );
  }
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={`mt-2 min-h-11 w-full text-[14px] font-bold underline underline-offset-4 ${sub}`}>
        {PROMO_CODE_NAME}가 있어요
      </button>
    );
  }
  return (
    <form onSubmit={submit} className="mt-4">
      <label htmlFor="promo-code" className={`text-[13px] font-extrabold ${sub}`}>
        {PROMO_CODE_NAME}
      </label>
      <div className="mt-1.5 flex gap-2">
        <input
          id="promo-code"
          value={code}
          onChange={(e) => {
            setCode(e.target.value);
            setError(null);
          }}
          autoFocus
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          maxLength={40}
          className={`min-h-12 min-w-0 flex-1 rounded-xl border-2 px-3.5 text-[16px] font-bold uppercase tracking-[0.04em] focus:outline-none ${
            dark ? "border-white/20 bg-white/8 text-white focus:border-mango" : "border-line bg-paper text-ink focus:border-ink"
          }`}
        />
        <button type="submit" disabled={busy || !code.trim()} className="btn min-h-12 shrink-0 px-5 text-[15px]">
          {busy ? "확인 중" : "적용"}
        </button>
      </div>
      <p role="alert" className={`mt-2 text-[14px] font-bold empty:hidden ${dark ? "text-[#FF9AA2]" : "text-cherry"}`}>
        {error}
      </p>
    </form>
  );
}

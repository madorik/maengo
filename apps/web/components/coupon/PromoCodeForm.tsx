"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { track } from "@/lib/analytics";
import { withBase } from "@/lib/base-path";
import { PROMO_CODE_NAME } from "@/lib/coupon";

/**
 * 결제 페이지의 할인 코드 입력(2026-12-03 사용자 '프로모션 할인코드만 입력하면 할인율 적용돼서 결제되면 되는거야').
 * 처음엔 글자 버튼 하나, 누르면 입력 칸. 적용되면(POST /api/coupons) 화면을 새로 그려 가격·결제 버튼이 할인으로 바뀐다(lib/server/coupon.ts)
 */
export function PromoCodeForm({ dark = false }: { /** 남색 바탕 위(/premium 머리) */ dark?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(withBase("/api/coupons"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }) });
      const r = (await res.json()) as { ok: true; title: string } | { ok: false; message: string };
      if (r.ok) {
        track("coupon_redeem", { via: "code" });
        router.refresh();
      } else setError(r.message);
    } catch {
      setError("코드를 확인하지 못했어요. 잠시 뒤 다시 해 주세요.");
    } finally {
      setBusy(false);
    }
  };

  const sub = dark ? "text-white/72" : "text-sub";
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

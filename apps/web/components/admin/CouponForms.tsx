"use client";

import { COUPON_BENEFITS } from "@maengo/core/plans";
import { useActionState } from "react";
import { type AdminResult, createCodesAction, createPromoAction, grantCouponAction } from "@/app/admin/coupon-actions";

// 관리자 > 쿠폰 탭의 입력 폼(결과 문장·만든 코드를 보여 주려고 클라이언트)

const input = "min-h-11 rounded-xl border-2 border-line bg-paper px-3 text-[14px] font-semibold focus:border-ink focus:outline-none";
const label = "flex flex-col gap-1 text-[12px] font-extrabold text-sub";

function ResultText({ state }: { state: AdminResult }) {
  if (!state) return null;
  return (
    <p role="status" className={`text-[13px] font-bold ${state.ok ? "text-mango-deep" : "text-cherry"}`}>
      {state.text}
    </p>
  );
}

export function NewPromoForm() {
  const [state, action, pending] = useActionState(createPromoAction, null);
  return (
    <form action={action} className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <label className={label}>
          이름(영문, 주소용)
          <input name="id" required placeholder="threads-dec" className={input} />
        </label>
        <label className={label}>
          혜택
          <select name="benefit" defaultValue="first_month_half" className={input}>
            {Object.entries(COUPON_BENEFITS).map(([id, b]) => (
              <option key={id} value={id}>
                {b.label}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          이름(회원에게도 보임)
          <input name="title" required defaultValue="첫 달 50% 할인" className={input} />
        </label>
        <label className={label}>
          코드를 넣은 뒤 쓸 수 있는 날
          <input name="days" type="number" min={1} max={365} defaultValue={7} className={input} />
        </label>
        <label className={label}>
          발급 마감(비우면 끄기 전까지)
          <input name="ends" type="date" className={input} />
        </label>
        <label className={label}>
          최대 발급 수(비우면 제한 없음)
          <input name="max" type="number" min={1} className={input} />
        </label>
      </div>
      <p className="text-[12px] font-semibold text-faint">
        처음 구독하는 사람은 첫 결제에 할인(스토어에 만든 할인), 이미 구독 중인 사람은 다음 결제일을 미뤄요(첫 달 50%는 15일, 한 달 무료는 한 달). 만든 뒤 아래 ‘할인 코드 만들기’에서
        코드를 만들어요.
      </p>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className="btn min-h-11 px-5 text-[14px]">
          {pending ? "만드는 중" : "프로모션 만들기"}
        </button>
        <ResultText state={state} />
      </div>
    </form>
  );
}

export function CodeForm({ promos }: { promos: { id: string; title: string }[] }) {
  const [state, action, pending] = useActionState(createCodesAction, null);
  return (
    <form action={action} className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <label className={label}>
          프로모션
          <select name="promo" required className={input}>
            {promos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.id} · {p.title}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          같이 쓰는 할인 코드(예: THREADS50)
          <input name="shared" placeholder="비우면 한 장짜리 묶음" className={`${input} uppercase`} />
        </label>
        <label className={label}>
          한 장짜리 개수 · 앞말
          <span className="flex gap-1.5">
            <input name="count" type="number" min={1} max={500} defaultValue={10} className={`${input} w-20`} />
            <input name="prefix" placeholder="EVENT" className={`${input} min-w-0 flex-1 uppercase`} />
          </span>
        </label>
        <label className={label}>
          메모(어디에 썼는지)
          <input name="note" className={input} />
        </label>
      </div>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending || !promos.length} className="btn min-h-11 px-5 text-[14px]">
          {pending ? "만드는 중" : "코드 만들기"}
        </button>
        <ResultText state={state} />
      </div>
      {state?.codes && state.codes.length > 0 && (
        <textarea readOnly rows={Math.min(8, state.codes.length)} value={state.codes.join("\n")} aria-label="만든 코드" className={`${input} py-2 font-mono`} />
      )}
    </form>
  );
}

export function GrantForm({ promos }: { promos: { id: string; title: string }[] }) {
  const [state, action, pending] = useActionState(grantCouponAction, null);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <label className={`${label} min-w-[280px] flex-1`}>
        회원 번호(UUID 전체)
        <input name="member" required className={input} />
      </label>
      <label className={label}>
        프로모션
        <select name="promo" required className={input}>
          {promos.map((p) => (
            <option key={p.id} value={p.id}>
              {p.id}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" disabled={pending || !promos.length} className="btn min-h-11 px-5 text-[14px]">
        {pending ? "주는 중" : "쿠폰 주기"}
      </button>
      <ResultText state={state} />
    </form>
  );
}

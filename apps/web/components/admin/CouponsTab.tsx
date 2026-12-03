import { revokeCouponAction, togglePromoAction } from "@/app/admin/coupon-actions";
import { appleCodeStock, adminPromos, recentCoupons } from "@/lib/server/coupon-admin";
import { CodeForm, GrantForm, NewPromoForm } from "./CouponForms";
import { Card, Note, Section } from "./parts";

// 관리자 > 쿠폰 탭(2026-12-03). 위에서부터 프로모션(발급·사용 수, 할인 코드, 켜고 끄기), 할인 코드 만들기, 최근 붙은 쿠폰(거두기),
// 직접 주기, 새 프로모션, App Store 오퍼 코드 남은 수. lib/server/coupon-admin.ts

const kst = (iso: string) => new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric" }) : "끄기 전까지");

export async function CouponsTab() {
  const [promos, coupons, stock] = await Promise.all([adminPromos(), recentCoupons(), appleCodeStock()]);
  const options = promos.filter((p) => p.active).map((p) => ({ id: p.id, title: p.title }));

  return (
    <>
      <Section id="coupon-promos" title="프로모션">
        {promos.length === 0 && <p className="text-[14px] font-semibold text-sub">아직 없어요. 아래에서 만들어 주세요.</p>}
        <div className="grid gap-3 md:grid-cols-2">
          {promos.map((p) => (
            <Card key={p.id} title={`${p.title} (${p.id})`}>
              <p className="text-[14px] font-semibold text-sub">
                코드를 넣은 뒤 {p.couponDays}일 · 발급 {day(p.startsAt)}~{day(p.endsAt)}
                {p.maxCoupons ? ` · 최대 ${p.maxCoupons}장` : ""}
              </p>
              <p className="mt-2 font-round text-[26px] font-black tabular-nums">
                {p.issued}
                <span className="text-[14px] text-sub"> 장 발급 · </span>
                {p.used}
                <span className="text-[14px] text-sub"> 장 사용</span>
              </p>
              {p.codes.length > 0 && (
                <details className="mt-2 text-[13px] font-semibold">
                  <summary className="cursor-pointer text-sub">코드 {p.codes.length}개</summary>
                  <ul className="mt-1 max-h-48 overflow-auto font-mono">
                    {p.codes.map((c) => (
                      <li key={c.code}>
                        {c.code} <span className="text-faint">{c.maxUses ? `${c.uses}/${c.maxUses}` : `${c.uses}명`}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              <form action={togglePromoAction} className="mt-3">
                <input type="hidden" name="id" value={p.id} />
                <input type="hidden" name="active" value={p.active ? "0" : "1"} />
                <button type="submit" className="btn btn-ghost min-h-10 px-4 text-[13px]">
                  {p.active ? "끄기" : "다시 켜기"}
                </button>
              </form>
            </Card>
          ))}
        </div>
      </Section>

      <Section id="coupon-codes" title="할인 코드 만들기">
        <div className="tile p-4">
          <CodeForm promos={options} />
        </div>
      </Section>

      <Section id="coupon-recent" title="최근 붙은 쿠폰">
        <div className="tile overflow-x-auto p-0">
          <table className="w-full min-w-[560px] border-collapse text-left text-[13px]">
            <thead className="text-sub">
              <tr className="border-b-2 border-line">
                <th className="p-2.5 font-extrabold">시각</th>
                <th className="p-2.5 font-extrabold">회원</th>
                <th className="p-2.5 font-extrabold">프로모션</th>
                <th className="p-2.5 font-extrabold">코드</th>
                <th className="p-2.5 font-extrabold">상태</th>
                <th className="p-2.5 font-extrabold" />
              </tr>
            </thead>
            <tbody>
              {coupons.map((c) => (
                <tr key={c.id} className="border-b border-line">
                  <td className="whitespace-nowrap p-2.5 font-semibold tabular-nums">{kst(c.issuedAt)}</td>
                  <td className="p-2.5 font-mono">{c.member}</td>
                  <td className="p-2.5 font-semibold">{c.promoId}</td>
                  <td className="p-2.5 font-mono">{c.source === "admin" ? "직접 줌" : c.code}</td>
                  <td className={`p-2.5 font-extrabold ${c.state === "사용함" ? "text-mango-deep" : c.state === "쓸 수 있음" ? "" : "text-faint"}`}>{c.state}</td>
                  <td className="p-2.5">
                    {c.state === "쓸 수 있음" && (
                      <form action={revokeCouponAction}>
                        <input type="hidden" name="coupon" value={c.id} />
                        <button type="submit" className="font-bold text-cherry underline">
                          거두기
                        </button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
              {coupons.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-4 font-semibold text-sub">
                    아직 없어요.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <Note>최근 60건. 사용함은 Premium 구독이 결제된 회원이에요(체험은 빼고). 거두기는 아직 쓰지 않은 쿠폰만 돼요.</Note>
      </Section>

      <Section id="coupon-grant" title="직접 주기">
        <div className="tile p-4">
          <GrantForm promos={options} />
        </div>
      </Section>

      <Section id="coupon-new" title="새 프로모션">
        <div className="tile p-4">
          <NewPromoForm />
        </div>
      </Section>

      <Section id="coupon-apple" title="App Store 오퍼 코드">
        <Card title="아이폰 쿠폰 결제에 붙이는 코드">
          {stock.length === 0 ? (
            <p className="text-[14px] font-semibold text-cherry">DB에 코드가 없어요. 아이폰은 쿠폰 결제 버튼이 안 보여요(apps/web/scripts/apple-offer-codes.ts로 넣기).</p>
          ) : (
            stock.map((s) => (
              <p key={s.benefit} className="text-[14px] font-semibold">
                {s.benefit}: 남은 {s.free}개 · 붙인 {s.assigned}개 · 가장 이른 만료 {s.firstExpiry ?? "-"}
              </p>
            ))
          )}
          <Note>쿠폰이 있는 아이폰 회원이 결제 페이지를 열 때 하나씩 붙어요. 모자라면 asc-coupon.mjs --more로 더 만들고 다시 넣어요.</Note>
        </Card>
      </Section>
    </>
  );
}

// App Store 오퍼 코드(일회용)를 DB apple_offer_codes에 넣는다(쿠폰, 2026-12-03·2026-12-19, lib/server/coupon.ts appleRedeemUrl).
// 코드는 apps/mobile/scripts/store/asc-coupon.mjs --values 로 꺼낸 파일(한 줄에 '코드<TAB>만료일 YYYY-MM-DD<TAB>묶음 열쇠'). 코드 값은 저장소에 넣지 않는다.
// 묶음 열쇠(core/plans APPLE_COUPON_KRW): first_month_half·first_month_half_2027·first_month_free. 셋째 칸이 없는 옛 파일은 둘째 인자(기본 first_month_half)
// 실행(apps/web에서): node --conditions=react-server --env-file=.env.local --import tsx scripts/apple-offer-codes.ts <코드 파일> [열쇠]
// 이미 있는 코드는 건너뛴다(여러 번 돌려도 된다). 넣을 DB는 env 파일의 Supabase(운영이면 운영 키가 든 파일로)
import { readFileSync } from "node:fs";
import { APPLE_COUPON_KRW } from "@maengo/core/plans";
import { db } from "../lib/server/db";

const file = process.argv[2];
const fallback = process.argv[3] ?? "first_month_half";
if (!file) throw new Error("코드 파일 경로를 주세요");

const rows = readFileSync(file, "utf8")
  .split(/\r?\n/)
  .map((l) => l.trim().split(/[\t,]/))
  .filter(([code, day]) => code && /^[A-Z0-9]{6,32}$/i.test(code) && /^\d{4}-\d{2}-\d{2}$/.test(day ?? ""))
  .map(([code, day, key]) => ({ code: code!.toUpperCase(), benefit: key?.trim() || fallback, expires_on: day! }));
if (!rows.length) throw new Error("넣을 코드가 없어요(한 줄에 '코드<TAB>만료일<TAB>열쇠')");
const unknown = [...new Set(rows.map((r) => r.benefit))].filter((k) => !(k in APPLE_COUPON_KRW));
if (unknown.length) throw new Error(`모르는 열쇠: ${unknown.join(", ")}`);

let added = 0;
for (let i = 0; i < rows.length; i += 500) {
  const { data, error } = await db.from("apple_offer_codes").upsert(rows.slice(i, i + 500), { onConflict: "code", ignoreDuplicates: true }).select("code");
  if (error) throw new Error(error.message);
  added += data?.length ?? 0;
}
console.log(`읽은 코드 ${rows.length}개, 새로 넣음 ${added}개`);
for (const key of Object.keys(APPLE_COUPON_KRW)) {
  const { count } = await db.from("apple_offer_codes").select("code", { count: "exact", head: true }).eq("benefit", key).is("coupon_id", null);
  console.log(`  ${key}: 붙이지 않은 코드 ${count ?? "?"}개`);
}

import { kstDate } from "@maengo/core/kst";
import { NextResponse, type NextRequest } from "next/server";
import { appInfoOf } from "@/lib/app-client";
import { cleanName, SOURCE_COOKIE } from "@/lib/channels";
import { db } from "@/lib/server/db";
import { BOT_UA, clientIp, dailyVisitor } from "@/lib/server/guest";
import { SIGNED_IN_HINT } from "@/lib/session-cookie";

// 로그인 안 한 방문자 세기(관리자 요약 탭의 가입 전환율 분모, 2026-11-08). components/GuestVisit.tsx가 하루 한 번 부른다.
// 한 사람 = 기기가 그날만 쓰는 무작위 값(저장소가 막혔으면 IP·User-Agent)을 날짜·비밀값과 함께 바꾼 값(guest_visits.visitor, lib/server/guest.ts).
// 원래 값(IP 포함)은 남기지 않고, 날이 바뀌면 같은 사람도 다른 값이 된다.
// 2026-12-09: 어느 채널에서 왔는지(guest_visits.source)도 남긴다. 주소의 utm_source나 출처 쿠키(lib/channels.ts), 없으면 비운다.
// 로그인한 사람(로그인 힌트·Supabase 쿠키)과 검색 로봇은 세지 않는다. 다른 사이트에서 부른 요청도 버린다. 답은 늘 204.
// 운영 배포(VERCEL_ENV=production)에서만 센다: 로컬·미리보기도 운영 DB를 보므로 시험 방문이 섞이지 않게.

const skip = () => new NextResponse(null, { status: 204 });

export async function POST(request: NextRequest) {
  if (process.env.VERCEL_ENV !== "production") return skip();
  const ua = request.headers.get("user-agent") ?? "";
  if (!ua || BOT_UA.test(ua)) return skip();
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return skip();
  if (request.cookies.has(SIGNED_IN_HINT) || request.cookies.getAll().some((c) => c.name.startsWith("sb-"))) return skip();

  const body = (await request.json().catch(() => null)) as { id?: unknown; source?: unknown } | null;
  const id = typeof body?.id === "string" && /^[0-9a-f-]{36}$/i.test(body.id) ? body.id : null;
  const source = cleanName(typeof body?.source === "string" ? body.source : null) ?? cleanName(request.cookies.get(SOURCE_COOKIE)?.value);
  const date = kstDate();
  const visitor = dailyVisitor("visit", date, id ? `id:${id}` : `ip:${clientIp(request)}:${ua}`);
  const { error } = await db
    .from("guest_visits")
    .upsert({ date, visitor, platform: appInfoOf(ua)?.platform ?? "web", source }, { onConflict: "date,visitor", ignoreDuplicates: true });
  if (error) console.error("guest_visits", error.message);
  return skip();
}

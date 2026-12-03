import { NextResponse, type NextRequest } from "next/server";
import { noteDeepView } from "@/lib/server/abilities";
import { currentProfile } from "@/lib/server/session";

// 화면을 열었을 때 경제 능력치에 남기기(2026-12-02). 지금은 딥리서치(Premium 분석력, 하루 한 번)만.
// 미리 불러오기로 화면이 그려져도 세지 않게 서버 화면이 아니라 열린 화면(components/abilities/AbilityPing.tsx)이 보낸다.

/** POST { kind: 'deep' } */
export async function POST(request: NextRequest) {
  const profile = await currentProfile();
  if (!profile) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { kind?: unknown } | null;
  if (body?.kind !== "deep") return NextResponse.json({ error: "bad_request" }, { status: 400 });
  const gains = await noteDeepView(profile);
  return NextResponse.json({ ok: true, ...(gains.length ? { gains } : {}) });
}

import { NextResponse, type NextRequest } from "next/server";
import { isQuizPick } from "@maengo/core/quiz";
import { pickQuiz } from "@/lib/server/quiz";
import { currentProfile } from "@/lib/server/session";

// 결과 맞히기 O/X 고르기(2026-12-02 사용자). 일정 날 전까지 바꿀 수 있다(lib/server/quiz.ts).

/** POST { start: 'YYYY-MM-DD', index: 일정 차례, pick: 'o'|'x' } */
export async function POST(request: NextRequest) {
  const profile = await currentProfile();
  if (!profile) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { start?: unknown; index?: unknown; pick?: unknown } | null;
  const start = typeof body?.start === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.start) ? body.start : null;
  const index = Number(body?.index);
  if (!start || !Number.isInteger(index) || index < 0 || index > 9 || !isQuizPick(body?.pick)) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  try {
    const r = await pickQuiz(profile, start, index, body.pick);
    if (r === "not_found") return NextResponse.json({ error: "not_found" }, { status: 404 });
    if (r === "closed") return NextResponse.json({ error: "closed" }, { status: 409 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[quiz] 고르기 실패", (e as Error).message);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}

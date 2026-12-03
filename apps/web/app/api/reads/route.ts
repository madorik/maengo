import { NextResponse, type NextRequest } from "next/server";
import { isInUserFeed, markRead } from "@/lib/server/feed";
import { currentProfile } from "@/lib/server/session";

/** POST { clusterId, read?: true, listened?: true } → { ok, stamp?: 출퇴근 도장, gains?: 오른 점수 } */
export async function POST(request: NextRequest) {
  const profile = await currentProfile();
  if (!profile) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null);
  const clusterId = Number(body?.clusterId);
  if (!Number.isInteger(clusterId)) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  if (!(await isInUserFeed(profile, clusterId))) return NextResponse.json({ error: "not_in_feed" }, { status: 404 });
  const { stamp, gains } = await markRead(profile, clusterId, { read: body.read === true, listened: body.listened === true });
  // 그날 그 때 처음 들은 소식이면 출퇴근 도장, 아니면 오른 점수만(화면이 아래에서 올려 보인다)
  return NextResponse.json({ ok: true, ...(stamp ? { stamp } : {}), ...(gains.length ? { gains } : {}) });
}

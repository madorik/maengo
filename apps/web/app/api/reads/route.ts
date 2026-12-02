import { NextResponse, type NextRequest } from "next/server";
import { isInUserFeed, markRead } from "@/lib/server/feed";
import { currentProfile } from "@/lib/server/session";

/** POST { clusterId, read?: true, listened?: true } → { ok, stamp?: 출퇴근 도장 } */
export async function POST(request: NextRequest) {
  const profile = await currentProfile();
  if (!profile) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null);
  const clusterId = Number(body?.clusterId);
  if (!Number.isInteger(clusterId)) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  if (!(await isInUserFeed(profile, clusterId))) return NextResponse.json({ error: "not_in_feed" }, { status: 404 });
  const stamp = await markRead(profile, clusterId, { read: body.read === true, listened: body.listened === true });
  // 그날 그 때 처음 들은 소식이면 출퇴근 도장(화면이 잠깐 보인다)
  return NextResponse.json(stamp ? { ok: true, stamp } : { ok: true });
}

/**
 * 알림 시각 전에 그 브리핑을 이미 본 배송 줄 고르기(2026-12-08 사용자 '알림 보내기 전에 미리 들어와서 오전/오후 브리핑 읽거나 들었으면 알림 안보내도돼').
 * 본 것 = 그날 그때(am·pm) 앵커 브리핑을 10초 넘게 들음(anchor_listens) 또는 그때 받은 소식을 브리핑을 만든 뒤에 읽거나 들음(reads). 앱만 연 건 치지 않는다.
 * DB를 읽는 건 deliveries.ts가 하고, 여기는 읽어 온 줄로 정하기만 한다(테스트하려고 나눔).
 */

export type SeenJob = { user_id: string; date: string; slot?: 'am' | 'pm' | null; built_at?: string | null; notify_at?: string | null };
export type SeenListen = { user_id: string; date: string; slot: string };
export type SeenFeed = { user_id: string; date: string; slot: string | null; cluster_id: number };
export type SeenRead = { user_id: string; cluster_id: number; read_at: string | null; listened_at: string | null };

export const seenKey = (userId: string, date: string, slot: string | null | undefined) => `${userId}|${date}|${slot ?? 'am'}`;

/** 알림 시각이 만든 시각보다 1분 넘게 뒤인 줄만 볼 틈이 있었다(고르지 않아 07:10·17:10에 만들고 바로 보내는 사람은 거른다) */
export const hadTimeToSee = (j: SeenJob) => !!j.built_at && !!j.notify_at && Date.parse(j.notify_at) - Date.parse(j.built_at) > 60_000;

export function seenJobKeys(jobs: SeenJob[], listens: SeenListen[], feeds: SeenFeed[], reads: SeenRead[]): Set<string> {
  const heard = new Set(listens.map((r) => seenKey(r.user_id, r.date, r.slot)));
  // 같은 소식이 아침·오후 브리핑에 다 있으면 둘 다에 친다(만든 시각 뒤에 읽었는지로 가려진다)
  const where = new Map<string, string[]>(); // `${user}|${cluster}` → 그 소식이 든 브리핑 줄들
  for (const f of feeds) {
    const k = `${f.user_id}|${f.cluster_id}`;
    where.set(k, [...(where.get(k) ?? []), seenKey(f.user_id, f.date, f.slot)]);
  }
  const touched = new Map<string, number>(); // 브리핑 줄 → 그 브리핑 소식을 마지막으로 읽거나 들은 때(ms)
  for (const r of reads) {
    const at = Math.max(r.read_at ? Date.parse(r.read_at) : 0, r.listened_at ? Date.parse(r.listened_at) : 0);
    if (!at) continue;
    for (const key of where.get(`${r.user_id}|${r.cluster_id}`) ?? []) touched.set(key, Math.max(touched.get(key) ?? 0, at));
  }
  const out = new Set<string>();
  for (const j of jobs) {
    if (!hadTimeToSee(j)) continue;
    const key = seenKey(j.user_id, j.date, j.slot);
    if (heard.has(key) || (touched.get(key) ?? 0) >= Date.parse(j.built_at!)) out.add(key);
  }
  return out;
}

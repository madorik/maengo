import 'server-only';
import { cache } from 'react';
import { db } from './db';

/**
 * 같은 소식이라 다른 묶음으로 합쳐진 소식(pipeline/src/jobs/dedupe.ts, clusters.skip_reason '중복 #K')이면 남긴 묶음 번호, 아니면 null.
 * 합치기는 배송 뒤에도 돌아, 아침에 공유한 주소나 열어 둔 글 주소가 낮에 없는 페이지가 됐다(2027-01-02 점검)
 */
export const mergedInto = cache(async (clusterId: number): Promise<number | null> => {
  let id = clusterId;
  // 남긴 묶음이 또 합쳐졌을 수 있어 몇 번 따라간다
  for (let i = 0; i < 4; i++) {
    const { data, error } = await db.from('clusters').select('skip_reason').eq('id', id).maybeSingle();
    if (error) return null;
    const m = /^중복 #(\d+)/.exec((data as { skip_reason: string | null } | null)?.skip_reason ?? '');
    if (!m) break;
    id = Number(m[1]);
  }
  return id === clusterId ? null : id;
});

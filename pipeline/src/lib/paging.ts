// DB 없이 시험할 수 있는 쪽 넘김(lib/db.ts가 다시 내보낸다).

type Page = PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>;

/**
 * id 차례로 끝까지 받는다. OFFSET으로 쪽을 넘기면 뒤쪽 쪽일수록 앞 행을 다시 세어 느려진다(2026-11-29 운영 점검: 7일 치 묶음·글을 벡터째
 * OFFSET으로 읽는 쿼리가 한 쪽 1.3~1.8초, DB 시간의 약 20%). 마지막으로 받은 id 다음부터 pageSize개씩 받는다.
 * query는 (afterId, limit) → .gt('id', afterId).order('id').limit(limit)를 붙인 빌더. 행에 id가 있어야 한다.
 * start는 첫 쪽의 afterId: 찾는 줄이 모두 그 뒤에 있으면 앞쪽 오래된 줄을 훑지 않게 넘긴다(2026-12-11, lib/audience.ts loadCandidates)
 */
export async function selectAfterId<T extends { id: number }>(query: (afterId: number, limit: number) => Page, pageSize = 1000, start = 0): Promise<T[]> {
  const out: T[] = [];
  let after = start;
  for (;;) {
    const { data, error } = await query(after, pageSize);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < pageSize) return out;
    after = rows[rows.length - 1]!.id;
  }
}

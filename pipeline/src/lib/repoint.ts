// 합쳐진 묶음을 공통 브리핑 목록에서 남긴 묶음으로 바꾼다(jobs/dedupe.ts). DB 없이 시험할 수 있게 따로 둔다(__tests__/repoint.test.ts)

/** briefing_common.items 한 줄: c 묶음, t 토픽, k·b·w는 바뀐 소식·놓친 소식 표시(core/feed/develop.ts storedCarry) */
export type StoredItem = { c: number; t: string; k?: string; b?: string; w?: string };

/** dup을 keep으로 바꾼 목록. 둘이 한 목록에 같이 있으면 앞자리 하나만 남긴다(표시는 있는 쪽 것). dup이 없으면 null */
export function repointItems(items: readonly StoredItem[], dup: number, keep: number): StoredItem[] | null {
  if (!items.some((x) => x.c === dup)) return null;
  const marked = items.find((x) => (x.c === dup || x.c === keep) && x.k);
  let put = false;
  return items.flatMap((x) => {
    if (x.c !== dup && x.c !== keep) return [x];
    if (put) return [];
    put = true;
    return [{ ...x, ...(marked ?? {}), c: keep, t: x.t }];
  });
}

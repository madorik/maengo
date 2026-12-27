const bigrams = (s: string) => {
  const t = s.replace(/[\s,.·'"()]/g, '');
  return new Set(Array.from({ length: Math.max(0, t.length - 1) }, (_, i) => t.slice(i, i + 2)));
};

/** 두 글이 얼마나 같은 말인지: 짧은 쪽 두 글자 묶음 가운데 다른 쪽에도 있는 몫 */
export function overlap(a: string, b: string): number {
  const [x, y] = [bigrams(a), bigrams(b)];
  const small = x.size <= y.size ? x : y;
  const big = small === x ? y : x;
  return small.size ? [...small].filter((g) => big.has(g)).length / small.size : 0;
}

/** 이만큼 겹치면 같은 줄이다 */
export const SAME_LINE = 0.9;

/**
 * 고친 글이 나란히 놓인 다른 줄과 같은 줄인지. 재검토가 한 번에 여러 줄을 고칠 땐 '지금까지 고친 글'과 견줘야 한다(2026-12-27 일요일 오후:
 * 근거 둘을 같은 문장으로 고쳤는데 둘 다 고치기 전 글하고만 견줘 '근거 1'과 '근거 2'가 똑같이 나갔다)
 */
export const repeatsLine = (text: string, others: readonly (string | null | undefined)[]): boolean => !!text && others.some((o) => !!o && overlap(text, o) >= SAME_LINE);

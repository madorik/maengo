// 이슈 카드(같은 날 같은 소식은 같은 분석, lib/server/briefing-insight.ts withCards)를 흐름에 나누는 일과, 같은 이슈가 두 번 나가지 않게 하는 마지막 확인.
// 2026-12-27 서비스 점검: 기사 하나에서 이슈 둘이 나온 날('S&P 500 한 주 1.8% 반등'·'근원 PCE 물가 3.4%') 브리핑을 다시 만들면, 그 기사 번호로 저장된 카드 하나가
// 두 이슈에 똑같이 덮여 같은 이슈가 두 번 보였다(12-14~24 저장된 브리핑 887개 가운데 39건, 모두 이 까닭). AI를 부르지 않는 계산만.

const pairsOf = (t: string) => {
  const s = t.replace(/[\s.,…·'"“”‘’%()-]/g, "");
  return new Set(Array.from({ length: Math.max(0, s.length - 1) }, (_, i) => s.slice(i, i + 2)));
};
const alike = (a: string, b: string) => {
  const [x, y] = [pairsOf(a), pairsOf(b)];
  return x.size && y.size ? [...x].filter((p) => y.has(p)).length / Math.min(x.size, y.size) : 0;
};

/** 흐름마다 쓸 카드(차례 그대로, 없으면 undefined). 카드 하나는 이슈 하나에만: 같은 기사에서 나온 이슈가 둘이면 제목이 가장 비슷한 쪽이 받고 나머지는 자기 글을 쓴다 */
export function assignCards<C extends { title?: unknown }>(flows: readonly { title: string; ids: readonly number[] }[], cards: ReadonlyMap<number, C>): (C | undefined)[] {
  const best = new Map<number, { at: number; score: number }>();
  flows.forEach((f, at) => {
    const card = f.ids[0] === undefined ? undefined : cards.get(f.ids[0]);
    if (!card) return;
    const score = alike(f.title, String(card.title ?? ""));
    const old = best.get(f.ids[0]!);
    if (!old || score > old.score) best.set(f.ids[0]!, { at, score });
  });
  return flows.map((f, at) => (f.ids[0] !== undefined && best.get(f.ids[0])?.at === at ? cards.get(f.ids[0]) : undefined));
}

interface Issues {
  flows: { title: string; claim?: string }[];
  lead?: { flow?: number };
}

/** 제목이나 핵심 한 줄이 같은 이슈가 둘이면 뒤의 것을 뺀다(까닭이 무엇이든 같은 이슈가 두 번 나가지 않게). 큰 제목이 짚은 이슈 차례도 맞춘다 */
export function dropSameIssues<T extends Issues>(insight: T): T {
  const flat = (t?: string) => (t ?? "").replace(/[\s.]/g, "");
  const first = insight.flows.map((f, i) => insight.flows.findIndex((g, k) => k <= i && (flat(g.title) === flat(f.title) || (!!flat(f.claim) && flat(g.claim) === flat(f.claim)))));
  if (first.every((at, i) => at === i)) return insight;
  const kept = first.flatMap((at, i) => (at === i ? [i] : []));
  const flows = kept.map((i) => insight.flows[i]!);
  const lead = insight.lead?.flow === undefined ? insight.lead : { ...insight.lead, flow: Math.max(0, kept.indexOf(first[insight.lead.flow] ?? 0)) };
  return { ...insight, flows, ...(lead ? { lead } : {}) };
}

// 앵커 원고 문단마다 그 이야기의 기사(2026-12-12 듣기·읽기 점검 → 사용자 '모두 진행해' 3번 '듣기에서 기사로 가는 다리').
// 원고(core/briefing-script)는 루나가 이슈 차례로 이어 쓴 글이라 문단과 소식의 짝이 남지 않는다. 그래서 문단 글과 소식(제목·요약)이
// 얼마나 겹치는지로 짝을 짓는다: 두 글자 조각(바이그램)을 소식 여럿에 흔한 조각일수록 가볍게(IDF) 세어, 그 소식 글이 문단에 얼마나 들어 있는지.
// - 첫 문단(인사와 오늘의 핵심)·마지막 문단(맺음말)은 짝을 짓지 않는다
// - 문단 하나에 둘까지('이 밖에' 문단은 소식 둘을 한 문장씩 전한다). 겹침이 적거나 다음 소식과 비슷하게 겹치면 비운다(틀린 기사로 보내지 않게)
// - 앞 문단에서 이미 짝지은 기사는 다시 달지 않는다
// - 둘째 문단에 짝이 없으면 첫 문단과 이어서 한 번 더 본다(첫 문장이 큰 소식을 바로 말하는 원고, 2026-12-26)
// 12-10~12-12 운영 공통 원고 다섯 개로 맞췄다: 짝지은 18개 모두 맞음, 못 단 문단은 다음 소식과 비슷하게 겹친 서울 전셋값 하나와 소식 이름이 원고에서 빠진 문단

export interface ScriptLinkItem {
  clusterId: number;
  title: string;
  short: string;
}

/** 이만큼은 겹쳐야 짝(소식 글의 무게 중 문단에 든 몫) */
export const LINK_MIN = 0.2;
/** 짝은 짝이 아닌 소식 중 가장 많이 겹친 것보다 이 배수 넘게 겹쳐야 한다 */
export const LINK_RATIO = 2;
/** 문단 하나에 다는 기사 수 */
export const LINK_MAX = 2;

/** 글자(한글·영문·숫자)만 남긴 두 글자 조각 */
function bigrams(text: string): Set<string> {
  const s = text.toLowerCase().replace(/[^0-9a-z가-힣]+/g, "");
  const out = new Set<string>();
  for (let i = 0; i + 1 < s.length; i++) out.add(s.slice(i, i + 2));
  return out;
}

/** 문단마다 짝지은 소식 번호(없으면 빈 배열). paragraphs와 같은 길이 */
export function scriptLinks(paragraphs: readonly string[], items: readonly ScriptLinkItem[]): number[][] {
  const out: number[][] = paragraphs.map(() => []);
  if (paragraphs.length < 3 || !items.length) return out;
  // 제목 조각은 두 번 센다(요약보다 그 소식을 더 잘 가리킨다)
  const docs = items.map((it) => ({ id: it.clusterId, title: bigrams(it.title), all: bigrams(`${it.title} ${it.short}`) }));
  const df = new Map<string, number>();
  for (const d of docs) for (const g of d.all) df.set(g, (df.get(g) ?? 0) + 1);
  const n = docs.length;
  const weight = (d: (typeof docs)[number], g: string) => Math.log((n + 1) / (df.get(g) ?? 1)) * (d.title.has(g) ? 2 : 1);
  const totals = docs.map((d) => [...d.all].reduce((t, g) => t + weight(d, g), 0));
  const used = new Set<number>();
  /** 문단 p에 글 text로 짝을 짓는다. 하나라도 달았으면 참 */
  const match = (p: number, text: string): boolean => {
    const pg = bigrams(text);
    const scored = docs
      .map((d, k) => ({ id: d.id, s: totals[k] ? [...d.all].reduce((t, g) => t + (pg.has(g) ? weight(d, g) : 0), 0) / totals[k]! : 0 }))
      .sort((a, b) => b.s - a.s);
    const top = scored.filter((x) => x.s >= LINK_MIN).slice(0, LINK_MAX);
    // 짝이 아닌 소식 중 가장 많이 겹친 것보다 넉넉히 앞서야 한다(약한 쪽부터 덜어 본다)
    while (top.length && top[top.length - 1]!.s < LINK_RATIO * (scored[top.length]?.s ?? 0)) top.pop();
    // 원고에서 먼저 말한 소식부터(그 소식에만 있는 제목 조각이 문단에 처음 나오는 자리)
    const flat = text.toLowerCase().replace(/[^0-9a-z가-힣]+/g, "");
    const at = (id: number) => {
      const d = docs.find((x) => x.id === id)!;
      const hits = [...d.title].filter((g) => df.get(g) === 1 && pg.has(g)).map((g) => flat.indexOf(g));
      return hits.length ? Math.min(...hits) : flat.length;
    };
    for (const x of top.sort((a, b) => at(a.id) - at(b.id))) {
      if (used.has(x.id)) continue;
      used.add(x.id);
      out[p]!.push(x.id);
    }
    return out[p]!.length > 0;
  };
  for (let p = 1; p < paragraphs.length - 1; p++) {
    // 첫 문단이 가장 큰 일을 바로 말하고(2026-12-26) 둘째 문단이 이름 없이 까닭만 잇는 원고: 둘째 문단만으로 짝이 없으면 두 문단을 이어 본다
    if (!match(p, paragraphs[p]!) && p === 1) match(p, `${paragraphs[0]} ${paragraphs[1]}`);
  }
  return out;
}

// 오늘 화면 머리(큰 제목)에 맞는 흐름·사진 고르기(2026-12-04 사용자 '브리핑 메인 핵심 타이틀에 안 맞는 이미지가 나온다',
// '비트코인 보안 우려가 회복세를 되돌렸다고 하는데, 이미지는 부동산 정비사업 공사비 뉴스야').
// 예전엔 제목이 짚은 흐름을 모르면 첫 흐름으로 두고(briefing-insight.ts leadOf), 그 흐름의 첫 사진 소식을 머리에 깔아서 제목과 다른 사건의 사진이 나왔다.
// 이제 제목 글과 흐름·소식 글이 겹치는 정도(낱말 안의 두 글자 조각)로 고르고, 겹치는 소식이 없으면 사진을 쓰지 않는다(맞지 않는 사진보다 사진 없는 머리가 낫다).
// 서버(오늘 화면 머리)와 화면이 같이 쓴다. 이미 만들어 둔 인사이트도 보여 줄 때 고르므로 바로 고쳐진다.

/** 어디에나 붙는 말끝·꾸밈말 조각. 이것만 겹쳐서는 같은 사건이라 볼 수 없다 */
const COMMON = new Set([
  '해요', '어요', '아요', '워요', '져요', '여요', '했어', '있어', '없어', '돼요', '에서', '으로', '하는', '하고', '했다', '한다', '이다', '니다', '습니', '합니', '됩니',
  '되는', '된다', '지만', '에도', '부터', '까지', '보다', '하며', '하면', '했지', '하시', '시는', '신경', '쓰는', '오늘', '이번', '지난', '올해', '최근', '관련', '대한', '위해',
]);

/** 글 → 두 글자 조각 모음. 띄어쓰기·문장부호로 나눈 낱말 안에서만 자르고, 숫자가 든 조각(날짜·금액)과 흔한 말끝은 뺀다 */
export function grams(text: string): Set<string> {
  const out = new Set<string>();
  for (const word of text.toLowerCase().split(/[^0-9a-z가-힣]+/)) {
    for (let i = 0; i + 1 < word.length; i++) {
      const g = word.slice(i, i + 2);
      if (!/\d/.test(g) && !COMMON.has(g)) out.add(g);
    }
  }
  return out;
}

/** 글의 낱말마다 조각 모음(조각이 없는 낱말은 뺀다) */
function wordGrams(text: string): Set<string>[] {
  return text
    .toLowerCase()
    .split(/[^0-9a-z가-힣]+/)
    .map((w) => grams(w))
    .filter((g) => g.size > 0);
}

/** 낱말 하나가 other에 걸리는지(조각이 하나라도 있으면) */
const hits = (word: Set<string>, other: Set<string>) => [...word].some((g) => other.has(g));

/** 글의 낱말 중 other에 걸리는 낱말 수(리포트 머리 사진도 쓴다, lib/report-view.ts headCandidates) */
export function wordsIn(text: string, other: Set<string>): number {
  return wordGrams(text).filter((w) => hits(w, other)).length;
}

/** 두 모음에 같이 있는 조각 수 */
function shared(a: Set<string>, b: Set<string>): number {
  let n = 0;
  for (const g of a) if (b.has(g)) n++;
  return n;
}

/** 머리 제목에서 맞춤 꼬리표('하시는 국내·미국 주식,' 같은 회원 사정 이름)를 뺀 사건 쪽 글. 꼬리표 말은 사건과 상관없이 여러 소식에 걸린다 */
export function headText(headline: string, about = ''): string {
  return about ? headline.split(about).join(' ') : headline;
}

/** 흐름을 바꿀 만큼 확실하다고 보는 겹침(머리 제목 낱말 중 그 흐름에만 있는 낱말 하나가 1, 두 흐름에 있으면 0.5씩). 낱말 둘은 맞아야 한다('하락세' 하나로는 안 된다) */
const SURE = 2;
/** 흐름이 확실하지 않을 때 사진 소식이 제목과 이만큼은 겹쳐야 쓴다(조각 수) */
const MIN_SHARED = 2;
/** 고른 흐름에 사진 소식이 없을 때 다른 소식 사진을 쓰려면: 그 소식 제목에 머리 제목 낱말이 이만큼(서로 다른 낱말) 들어 있어야 한다('하락세' 하나로는 안 된다) */
const STRONG_WORDS = 2;

interface FlowLike {
  title: string;
  ids: number[];
  fact?: string;
  effect?: string;
  text?: string;
}

interface ItemLike {
  clusterId: number;
  title: string;
  short?: string;
}

/** 머리 제목의 흐름과 사진: flow는 제목이 짚은 흐름 번호, photoId는 머리에 깔 사진 소식(없으면 사진 없이) */
export interface HeadPick {
  flow: number;
  photoId: number | null;
}

/**
 * 머리 제목에 맞는 흐름과 사진을 고른다.
 * 흐름: 흐름 제목·핵심 사실·의미·설명과 그 흐름 소식 제목에 제목 글(맞춤 꼬리표는 뺀다)의 낱말이 몇 개 걸리는지 본다. 여러 흐름에 같이 걸리는 낱말은 덜 쳐서
 * (1/그 낱말이 걸린 흐름 수) 어디에나 있는 말로 고르지 않는다. 지금 흐름(lead.flow)보다 더 걸리고 SURE 이상이면 그 흐름으로 바꾼다(같으면 그대로).
 * 사진: 고른 흐름의 소식 중 사진이 있는 것만(다른 흐름 소식의 사진은 쓰지 않는다). 제목·요약이 머리 제목과 가장 많이 겹치는 것, 같으면 흐름 차례.
 * 흐름이 제목과 확실히 겹치지 않으면(SURE 미만) 사진 소식도 제목과 MIN_SHARED 이상 겹쳐야 쓴다.
 * 그 흐름에 쓸 사진이 없으면 브리핑의 다른 소식 중 제목에 머리 제목 낱말이 STRONG_WORDS개 이상 든 것만. 그것도 없으면 사진 없이 둔다
 */
export function pickHead<T extends ItemLike>(
  headline: string,
  lead: { about?: string; flow?: number } | null | undefined,
  flows: readonly FlowLike[],
  items: readonly T[],
  hasPhoto: (item: T) => boolean,
): HeadPick {
  const head = headText(headline, lead?.about ?? '');
  const want = grams(head);
  const byId = new Map(items.map((i) => [i.clusterId, i] as const));
  const flowGrams = flows.map((f) => grams([f.title, f.fact, f.effect, f.text, ...f.ids.map((id) => byId.get(id)?.title ?? '')].filter(Boolean).join(' ')));
  const words = wordGrams(head);
  const scores = flowGrams.map((g) => {
    let sum = 0;
    for (const w of words) if (hits(w, g)) sum += 1 / flowGrams.filter((o) => hits(w, o)).length;
    return sum;
  });
  const current = lead?.flow !== undefined && lead.flow >= 0 && lead.flow < flows.length ? lead.flow : 0;
  let best = current;
  scores.forEach((s, k) => {
    if (s > scores[best]!) best = k;
  });
  const sure = (scores[best] ?? 0) >= SURE;
  const flow = sure ? best : current;

  const overlap = (item: T) => ({ inTitle: shared(want, grams(item.title)), all: shared(want, grams(`${item.title} ${item.short ?? ''}`)) });
  let photo: { id: number; score: number } | null = null;
  const mine = new Set(flows[flow]?.ids ?? []);
  for (const id of mine) {
    const item = byId.get(id);
    if (!item || !hasPhoto(item)) continue;
    const { inTitle, all } = overlap(item);
    if (!sure && (inTitle < 1 || all < MIN_SHARED)) continue;
    const score = inTitle * 2 + all;
    if (!photo || score > photo.score) photo = { id, score };
  }
  if (!photo) {
    for (const item of items) {
      if (mine.has(item.clusterId) || !hasPhoto(item)) continue;
      if (wordsIn(head, grams(item.title)) < STRONG_WORDS) continue;
      const { inTitle, all } = overlap(item);
      const score = inTitle * 2 + all;
      if (!photo || score > photo.score) photo = { id: item.clusterId, score };
    }
  }
  return { flow, photoId: photo?.id ?? null };
}

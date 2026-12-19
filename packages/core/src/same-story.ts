// 같은 일정·같은 결과인지 글만 보고 가리기(AI·벡터 없이). 이번 주 일정 줄, 확인거리 결과 줄, 결과 알림이 같이 쓴다.
// 2026-12-10 사용자 '유사도가 엄청 높은(이번 금리결정) 결정 알림을 여러개 걸어놨더라도 하나만 보내지게', '이번 주 일정에도 기준금리 관련된게 거의 중복':
// 그날 아침 한 사람에게 같은 연준 금리 결정이 '미국 FOMC'(리포트 일정)·'다음 주 미 연준 금리 결정'·'12월 9일 연준 기준금리 발표'·
// '12월 9일 연준의 올해 마지막 기준금리 결정'(이슈 분석 확인거리) 넷으로 와 결과 알림이 네 번 울렸고, 이번 주 일정에도 줄이 겹쳤다.
// 이름이 달라도(FOMC·연준·연방준비제도) 같은 개념으로 묶고, 개념 둘이 겹치거나 개념 하나와 알맹이 낱말 하나가 겹치거나 알맹이 낱말 둘이 겹치면 같다고 본다.
// 기관이 서로 다르면(연준과 한은) 다른 일정이다.

/** 이름이 달라도 같은 것을 가리키는 개념. 기관(INSTITUTIONS)은 서로 다르면 다른 일정으로 본다 */
const CONCEPTS: readonly [string, RegExp][] = [
  ['fed', /FOMC|연준|연방준비|연방공개시장|\bFed\b|파월/i],
  ['bok', /한국은행|한은|금통위|금융통화위원회/],
  ['ecb', /ECB|유럽중앙은행/i],
  ['boj', /BOJ|일본은행|일본\s?중앙은행/i],
  ['rate', /금리|FOMC|금통위|금융통화위원회/i],
  ['cpi', /CPI|소비자\s?물가/i],
  ['ppi', /PPI|생산자\s?물가/i],
  ['pce', /PCE|개인소비지출/i],
  ['jobs', /고용|비농업|실업률|NFP/i],
  ['gdp', /GDP|성장률/i],
];
const INSTITUTIONS = new Set(['fed', 'bok', 'ecb', 'boj']);

/** 어느 일정에나 붙는 말(겹쳐도 같은 일정이라는 근거가 못 된다) */
const STOP = new Set([
  '미국', '한국', '국내', '해외', '글로벌', '정부', '발표', '결정', '결과', '예정', '확인', '이번', '다음', '지난', '올해', '내년', '최근', '마지막',
  '회의', '지표', '여부', '시작', '전망', '가능성', '시장', '예상', '예상대로', '흐름', '선택', '나왔어요', '뒤', '앞', '주', '이번주', '다음주',
]);
/** 낱말 끝 조사 */
const PARTICLE = /(?:에서|으로|까지|부터|의|은|는|이|가|을|를|에|와|과|도|로|만)$/;
/** 날짜·때 낱말('12월'·'9일'·'3분기'·'오전') */
const DATE_WORD = /^(?:\d{1,4}(?:년|월|일|주|분기|시)|오전|오후|새벽|밤)$/;

/** 글에 든 개념 */
function conceptsOf(text: string): Set<string> {
  return new Set(CONCEPTS.filter(([, re]) => re.test(text)).map(([k]) => k));
}

/** 알맹이 낱말: 조사·날짜·흔한 말을 뺀 두 글자 이상. 개념을 가리키는 낱말은 개념으로 세니 뺀다 */
function wordsOf(text: string): Set<string> {
  const out = new Set<string>();
  for (const raw of text.split(/[^\p{L}\p{N}.%~]+/u)) {
    let w = raw.replace(/^[.~]+|[.~]+$/g, '');
    if (w.length >= 3) w = w.replace(PARTICLE, '');
    if (w.length < 2 || STOP.has(w) || DATE_WORD.test(w) || CONCEPTS.some(([, re]) => re.test(w))) continue;
    out.add(w.toLowerCase());
  }
  return out;
}

const shared = <T>(a: Set<T>, b: Set<T>) => [...a].filter((x) => b.has(x)).length;

/** 두 글이 같은 일정(또는 같은 결과)을 말하는지 */
export function sameStory(a: string, b: string): boolean {
  if (!a.trim() || !b.trim()) return false;
  const ca = conceptsOf(a);
  const cb = conceptsOf(b);
  const ia = [...ca].filter((k) => INSTITUTIONS.has(k));
  const ib = [...cb].filter((k) => INSTITUTIONS.has(k));
  if (ia.length && ib.length && !ia.some((k) => ib.includes(k))) return false;
  const concepts = shared(ca, cb);
  const words = shared(wordsOf(a), wordsOf(b));
  return concepts >= 2 || (concepts >= 1 && words >= 1) || words >= 2;
}

/**
 * 결과 알림 제목('{무엇}, 결과 나왔다'·'{무엇}, 예상보다 높게 나왔다', 2026-12-19 전은 '…나왔어요', core/result resultPushTitle)에서 무엇 부분.
 * 한마디('예상보다 높게 나왔어요')는 일정마다 같은 말이라 같은 결과인지 볼 때 뺀다. 길어 줄인 이름 끝의 '…'도 뗀다
 */
export function resultTitleName(title: string): string {
  return title.replace(/,\s*[^,]*$/, '').replace(/…$/, '').trim();
}

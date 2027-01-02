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
 * 결과 알림 제목('{무엇}, 결과 나왔다'·'{무엇}, 예상보다 높게 나왔다', 2026-12-19 전은 '…나왔어요', core/result resultPushTitle)에서 무엇 부분. 2026-12-25부터는 '미국 생산자물가 0.1% 하락, 예상대로'처럼 결과가 든 제목도 온다.
 * 한마디('예상보다 높게 나왔어요')는 일정마다 같은 말이라 같은 결과인지 볼 때 뺀다. 길어 줄인 이름 끝의 '…'도 뗀다
 */
export function resultTitleName(title: string): string {
  return title.replace(/,\s*[^,]*$/, '').replace(/…$/, '').trim();
}

const COUNTRIES: readonly [string, RegExp][] = [
  ['us', /미국|美|뉴욕|FOMC|연준|연방준비|\bFed\b/i],
  ['kr', /한국|국내|한은|금통위|금융통화위원회/],
  ['jp', /일본|BOJ|日/i],
  ['cn', /중국|中/],
  ['eu', /유럽|유로존|ECB/i],
];
const countriesOf = (text: string) => new Set(COUNTRIES.filter(([, re]) => re.test(text)).map(([k]) => k));

/** 같은 나라면 이름이 달라도 같은 발표인 지표. 고용은 따로 나오는 발표(ADP·구인)가 있어 OTHER_JOBS가 없을 때만 */
const INDICATORS = ['cpi', 'ppi', 'pce', 'gdp', 'jobs'];
const OTHER_JOBS = /ADP|민간|실업수당|구인|JOLTS/i;
/** 결과 알림 제목에 늘 붙는 말(겹쳐도 같은 결과라는 근거가 못 된다) */
const CALL_WORDS = /예상(?:대로|보다|과 달리|과 다르게)|(?:높게|낮게)|결과|나왔다/g;
/** 무엇의 결과인지만: 날짜와 견준 때를 빼고 첫 쉼표나 숫자 앞까지('한국 수출 전년 대비 103.5% 증가' → '한국 수출'). 1~10일 수출은 빈 글이 된다 */
const subjectOf = (s: string) =>
  s
    .replace(/(?:전월|전년|전기|전분기|전주)(?:\s?동(?:월|기))?\s?대비/g, ' ')
    .replace(/(?<![~∼\d-])\d+\s*(?:년|월|분기|일)\s*/g, ' ')
    .split(/[,，…\d]/)[0]!;
const keysOf = (s: string) => new Set([...conceptsOf(s), ...wordsOf(s)]);
/** 기업 실적: 나라 이름이 없고, 제목엔 '실적' 대신 영업이익·매출이 온다('삼성전자 4분기 잠정실적' → '삼성전자, 4분기 영업이익 20조 원…') */
const EARNINGS = /실적|영업이익|순이익|매출|어닝/;
const quarterOf = (s: string) => /(\d)\s?분기/.exec(s)?.[1];
/** 누구의 실적인지: 실적 말이 아닌 첫 낱말 */
const whoseOf = (s: string) => [...wordsOf(s)].find((w) => !EARNINGS.test(w));
/** 두 글이 같은 회사의 같은 분기 실적인지(2027-01-02 재검토: 결과가 든 제목은 일정 이름과 겹치는 낱말이 회사 이름뿐이라 같은 결과를 두 번 보낼 수 있었다) */
function sameEarnings(a: string, b: string): boolean {
  if (!EARNINGS.test(a) || !EARNINGS.test(b)) return false;
  const [qa, qb] = [quarterOf(a), quarterOf(b)];
  if (qa && qb && qa !== qb) return false;
  const who = whoseOf(a);
  return !!who && who === whoseOf(b);
}

/** 두 글에 같은 개념(FOMC와 연준, 금통위와 한은)이 하나라도 있는지 */
export const sharesConcept = (a: string, b: string): boolean => shared(conceptsOf(a), conceptsOf(b)) > 0;

/**
 * 이미 보낸 결과 알림 제목이 이 일정(확인거리)의 결과인지. **결과 알림 제목에만** 쓴다(뉴스 제목과 견줄 땐 sameStory).
 * 제목에 결과가 들면(2026-12-25, 2027-01-02 core/result resultTitle) 이름이 짧게 남아 sameStory만으로는 못 가린다: '한국 수출 전년 대비 103.5% 증가'와 '한국 12월 수출'은
 * 겹치는 낱말이 하나뿐이다. 그래서 나라와 지표가 같거나, 무엇의 결과인지가 꼭 같으면 같은 결과로 본다.
 * 느슨하면 다른 결과를 빠뜨린다(2027-01-02 검토: 'FOMC 금리 동결' 뒤 '미국 국채 금리'를, '1~10일 수출' 뒤 '12월 수출'을 같다고 봤다). 나라가 서로 다르면 다른 결과다
 */
export function toldResult(title: string, name: string): boolean {
  const [ct, cn] = [countriesOf(title), countriesOf(name)];
  if (ct.size && cn.size && !shared(ct, cn)) return false;
  if (sameStory(resultTitleName(title), name) || sameStory(title.replace(CALL_WORDS, ' '), name)) return true;
  if (sameEarnings(title, name)) return true;
  if (!shared(ct, cn)) return false;
  const [pt, pn] = [conceptsOf(title), conceptsOf(name)];
  const jobs = !OTHER_JOBS.test(title) && !OTHER_JOBS.test(name);
  if (wordsOf(name).size <= 1 && INDICATORS.some((k) => pt.has(k) && pn.has(k) && (k !== 'jobs' || jobs))) return true;
  const [a, b] = [keysOf(subjectOf(title)), keysOf(subjectOf(name))];
  return a.size > 0 && a.size === b.size && shared(a, b) === a.size;
}

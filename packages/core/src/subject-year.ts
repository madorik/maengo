// 무엇의 해인지 어긋난 글 고치기(2026-12-27 일요일 오후 브리핑). 소식은 '2029년 경제전망은 기존 계획보다 앞당겨 2027년 8월에 공개해요'인데
// 이슈 시트는 '2027년 경제전망 8월 공개 계획'·'2027년 경제전망 공개 | 2027년 8월'이었다. 두 해가 다 소식에 있는 숫자라 숫자 거르기를 넘고, AI 재검토도 놓쳤다.
// 그래서 해 바로 뒤에 붙은 말을 본다: 소식이 그 말에 늘 다른 해 하나만 붙였을 때만 소식의 해로 바꾼다. 순수 함수

/** 해 바로 뒤에 오지만 '무엇'이 아닌 말(때·견줌·이어 주는 말) */
const NOT_SUBJECT = /^(?:말|초|초반|중반|후반|연초|연말|상반기|하반기|연간|한\s?해|이후|이전|까지|부터|만에|만의|들어|기준|대비|같은|전체|당시|현재|내내|동안|사이|봄|여름|가을|겨울|들어서|새해|처음|모두|각각|약|최대|최고|최저|최소|평균|누적|에서|에는|에도|보다|이면|이래|연속|가량|안팎|이상|이하|및)/;
const JOSA = /(?:에서는|에서도|에서|으로는|으로|에는|에도|까지|부터|보다|은|는|이|가|을|를|의|에|도|로|와|과)$/;
/** 올해·내년처럼 해를 돌려 말한 것. 그 말의 해를 알 수 없으니 고치지 않는다 */
const RELATIVE = '올해|올|내년|지난해|작년|재작년|내후년|이듬해|이번|다음|금년';
const YEAR = /(?<!\d)(20\d\d)년\s([가-힣A-Za-z][가-힣A-Za-z·]*)/g;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** 낱말에서 조사를 뗀다. 떼고 한 글자만 남으면('물가'의 '가') 그대로 */
const nounOf = (w: string) => (w.length > 2 ? w.replace(JOSA, '') : w);

/** 소식이 그 말에 붙인 해. 하나로 정해지고 글의 해가 아닐 때만 돌려준다 */
function sourceYear(noun: string, year: string, source: string): string | null {
  const n = escape(noun);
  // 두 해가 다 소식에 있는데 붙은 곳만 바뀐 것을 고친다. 소식에 아예 없는 해는 여기서 짐작하지 않는다(숫자 거르기가 본다. '지난 2020년 대선'을 2028년으로 바꾼 일)
  if (!source.includes(`${year}년`)) return null;
  // 소식이 글의 해를 그 말 가까이 썼거나 '내년 경제전망'처럼 돌려 말했으면 건드리지 않는다
  if (new RegExp(`${year}년[^.,!?\\n]{0,24}${n}|(?:${RELATIVE})[^.,!?\\n]{0,12}${n}`).test(source)) return null;
  const years = new Set([...source.matchAll(new RegExp(`(?<!\\d)(20\\d\\d)년\\s?${n}`, 'g'))].map((m) => m[1]!));
  return years.size === 1 ? [...years][0]! : null;
}

/** 해가 엉뚱한 말에 붙었으면 소식의 해로 바꾼다. 같은 글의 해 없는 '8월'이 원래 그 해의 것이면('2027년 8월에 공개') 거기에 해를 옮겨 단다 */
export function withSubjectYear(text: string, source: string): string {
  let out = text;
  for (const m of [...text.matchAll(YEAR)].reverse()) {
    const [whole, year, word] = m as unknown as [string, string, string];
    const noun = nounOf(word);
    if (noun.length < 2 || NOT_SUBJECT.test(word)) continue;
    const right = sourceYear(noun, year, source);
    if (!right) continue;
    const tail = out.slice(m.index + whole.length).replace(/(?<!\d년\s?)(?<!\d)(\d{1,2})월(?!\s?\d{1,2}일?\s?~)/, (month: string, n: string) => (new RegExp(`(?<!\\d)${year}년\\s?${n}월`).test(source) ? `${year}년 ${month}` : month));
    out = `${out.slice(0, m.index)}${right}년 ${word}${tail}`;
  }
  return out;
}

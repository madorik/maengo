import { expectNote, shownPrev } from './expect';
import { lastText, type EventLast } from './event-facts';

// 글이 '시장 예상'이라고 말한 숫자가 정말 예상인지(2027-01-02 사용자 '버그 많네'). 1월 1일 퇴근길 알림·화면이 88명에게 '시장 예상 100.2% 웃돈 103.5% 증가'로 나갔는데
// 100.2%는 11월에 나온 값(직전)이고 시장 예상은 없었다. 일정 제목 '한국 12월 수출, 100.2% 웃돌면 반도체 기대'를 결과 자료로 그대로 넘겨 AI가 예상으로 읽었다.
// 그래서 ① 결과·일정 자료에는 이름과 '직전 …, 시장 예상 없음'을 적고(eventBasis) ② 다 쓴 글도 여기서 견준다: 예상이라고 한 숫자가 자료에서 예상·전망이라는 말 곁에 없으면
// 자료에 '직전'으로 적힌 숫자면 '직전'으로 바꾸고, 아니면 그 줄을 뺀다. AI를 부르지 않는다. 쓰는 곳: 브리핑(lib/briefing-review)·앵커 원고(lib/script-review)

const NONE = '시장 예상 없음';

/** AI에게 주는 글에서 일정·결과 뒤에 붙는 기준: '시장 예상 2.8%, 직전 2.7%', 예상이 없으면 '시장 예상 없음, 직전 11월 전년 대비 100.2% 증가' */
export function eventBasis(
  e: { title?: string; expect?: string; expectPrev?: string; last?: readonly EventLast[] },
  r?: { expected?: string; expectedPrev?: string },
): string {
  const expect = r ? r.expected : e.expect;
  if (expect) return expectNote(expect, r ? shownPrev(e, r) : e.expectPrev);
  // 의사록 옆의 값은 지난번 값이 아니라 '지금 금리'다
  return e.last?.length ? `${NONE}, ${/^지금/.test(e.last[0]!.name ?? '') ? '' : '직전 '}${e.last.map(lastText).join(', ')}` : NONE;
}

const UNIT = '(?:%|만|억|조|천|명|원|달러|건|포인트|p\\b|배럴|[~∼]\\s?\\d)';
const NUM = '\\d+(?:\\.\\d+)?';
/** '시장 예상 100.2%', '예상치인 2.8%', '전망치(0.3%)', '예상 전년 대비 2.8%' */
const SAYS = new RegExp(`(?:시장\\s?)?(?:예상치?|전망치|컨센서스)(?:인|은|는)?[\\s(]*(?:근원\\s)?(?:전[년월주분기]+\\s?(?:동기|동월)?\\s?대비\\s)?[+\\-−]?(${NUM})\\s?${UNIT}`, 'g');
/**
 * 예상·전망이라는 말. '예상을 웃돈 103.5%'처럼 나온 값과 견준 말은 그 숫자가 예상이라는 뜻이 아니다.
 * 나온 값이 예상과 같다는 말('2.8%로 시장 예상에 부합'·'예상대로 2.8%'·'예상과 같은 2.8%')이면 그 숫자가 곧 예상이라 근거로 본다(2027-01-02 재검토: 맞는 문장을 지웠다)
 */
const COMPARED = '(?!치?(?:을|를)?\\s?(?:크게\\s|소폭\\s)?(?:웃|상회|넘|뛰어|밑|하회|못\\s?미|보다|밖|[과와]\\s(?!같|일치|동일|비슷)|에\\s?(?:못|미치지|크게\\s?못)))';
const EXPECTED = `(?:예상|전망|컨센서스|추정|추산|관측|예측|점쳤|점친|내다봤|내다본|기대치)${COMPARED}`;
const BEFORE = new RegExp(`${EXPECTED}[^\\d]{0,24}$`);
const AFTER = new RegExp(`^[^\\d]{0,22}?${EXPECTED}`);

const plain = (t: string) => t.replace(/(\d),(?=\d{3})/g, '$1');
/** 숫자 앞뒤에서 같은 문장만 */
const sentenceHead = (t: string) => t.split(/[.。!?](?=\s|$)|\n/)[0]!;
const sentenceTail = (t: string) => t.split(/[.。!?](?=\s|$)|\n/).at(-1)!;

/** 이 숫자를 찾는 꼴. 값이 같으면 같은 숫자다('2%' = '2.0%') */
const numPattern = (num: string): string => {
  const [whole, frac = ''] = num.split('.');
  const kept = frac.replace(/0+$/, '');
  return `(?<![\\d.])${whole}${kept ? `\\.${kept}0*` : '(?:\\.0+)?'}(?!\\d|\\.\\d)`;
};

/** 자료가 이 숫자를 예상·전망으로 말하는지 */
export function expectBacked(num: string, source: string): boolean {
  const src = plain(source).replaceAll(NONE, ' ');
  for (const m of src.matchAll(new RegExp(numPattern(num), 'g'))) {
    const before = sentenceTail(src.slice(Math.max(0, m.index - 40), m.index));
    const end = m.index + m[0].length;
    const after = sentenceHead(src.slice(end, end + 32));
    if (BEFORE.test(before) || AFTER.test(after)) return true;
  }
  return false;
}

/** 자료에 직전 값으로 적힌 숫자인지('직전 11월 전년 대비 100.2% 증가', '직전 2.7%') */
function isPrev(num: string, source: string): boolean {
  return new RegExp(`직전[^.。\\n)]{0,24}?${numPattern(num)}`).test(plain(source));
}

/**
 * 예상이 아닌 숫자를 시장 예상이라고 한 글을 고친다. 잘못이 없으면 null, 고쳤으면 그 글, 고칠 수 없으면 빈 글(그 줄을 뺀다).
 * '시장 예상 100.2% 웃돈 103.5% 증가' → '직전 100.2% 웃돈 103.5% 증가'
 */
export function fixExpectClaim(text: string, source: string): { text: string; problem: string } | null {
  const t = plain(text);
  const wrong = [...t.matchAll(SAYS)].filter((m) => !expectBacked(m[1]!, source));
  if (!wrong.length) return null;
  const problem = `시장 예상이 아닌 숫자(${wrong.map((m) => m[1]).join(', ')})를 예상이라고 함`;
  if (!wrong.every((m) => isPrev(m[1]!, source))) return { text: '', problem };
  let fixed = text;
  for (const m of wrong) {
    const said = m[0].replace(/^((?:시장\s?)?(?:예상치?|전망치|컨센서스)(?:인|은|는)?)[\s\S]*$/, '$1');
    fixed = fixed.replace(said, '직전');
  }
  return { text: fixExpectClaim(fixed, source) ? '' : fixed, problem };
}

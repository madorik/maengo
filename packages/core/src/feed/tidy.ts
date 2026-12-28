// 소식 요약 다듬기(2026-12-04 품질 점검, 사용자 '전체 다해'): 요약 모델이 짧은 속보를 분량에 맞추려고 제도 풀이('사이드카는 ~하는 제도예요')와
// 막연한 끝맺음('이목이 쏠리고 있어요'·'확인이 필요해요')으로 채웠고, 오늘의 이슈 분석이 그 문장을 근거로 옮겨 썼다.
// 지시(PROMPT_VERSION 10)로 줄이되, 모델이 지키지 않아도 저장 전에 그런 문장을 뺀다. 문장을 다 빼면 원래대로 둔다(빈 요약을 만들지 않는다).
// 같은 날 이어서(데이터 점검): 지시는 '~요'인데 문장 15%가 '~습니다'·'~했답니다'(화면·음성 모두 말투가 섞였다) → 흔한 꼴은 해요체로 바꾸고,
// 원문에 없는 기간 숫자('약 96주 만에', 원문은 95주)를 쓴 문장은 뺀다.

import { tidyAmount } from '../util/amount';

/** 제도·용어를 풀이하는 문장 */
// '조치예요'는 정책 사실 문장('가계대출을 연 2%로 묶는 조치예요')이 많아 뺐다(2026-12-04 리뷰)
const DEFINITION = /(?:제도|장치|용어|절차)(?:이에요|예요)\.?$|(?:위해|위한)\s?(?:운용|마련|도입)(?:돼요|됐어요|되고 있어요)\.?$|(?:위해|위한)\s(?:마련된|도입된)\s(?:제도|장치)/;

/** 무엇이 달라지는지 없이 끝나는 막연한 문장 */
const VAGUE = /(?:이목이 쏠리고 있어요|이목이 쏠려요|이목이 집중되고 있어요|관심이 쏠리고 있어요|관심이 쏠려요|귀추가 주목돼요|주목돼요|주목됩니다|주목받고 있어요|주목받을 전망이에요|지켜봐야 해요|지켜볼 필요가 있어요|관심이 모아지고 있어요|관심이 모아져요|확인이 필요해요|확인할 필요가 있어요|어떻게 이어질지[^.]*|어떤 흐름을 보일지[^.]*|얼마나 진정될지[^.]*)\.?$/;
/** 숫자 없이 '~가 될 전망이에요'로만 끝나는 문장(숫자·날짜가 있는 전망은 살린다) */
const VAGUE_OUTLOOK = /(?:중요한 과제|주요 변수|관전 포인트|핵심 변수)가 될 전망이에요\.?$/;

const sentences = (text: string) => text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);

/** 문장 하나가 빼야 할 문장인지(풀이·막연한 끝맺음) */
// 막연한 끝맺음은 숫자가 든 문장이면 남긴다('코스피가 4.8% 급락해 이목이 쏠리고 있어요'에서 4.8%가 사라졌다, 2026-12-04 리뷰)
export const fillerSentence = (s: string) => DEFINITION.test(s) || ((VAGUE.test(s) || VAGUE_OUTLOOK.test(s)) && !/\d/.test(s));

// ---- 기사를 가리키는 말 ----

/** 우리가 읽은 기사에 없었다는 말만 하는 문장('이 기사에는 시행 시점에 관한 내용은 나오지 않아요'). 읽는 사람에게 소식이 아니다 */
const ABOUT_ARTICLE = /(?:^|\s)(?:이\s|제공된\s)?(?:기사|원문|본문)(?:에는|에서는?|에)\s?.*(?:나오지 않|확인되지 않|담기지 않|언급되지 않|포함되지 않|제시되지 않|나와 있지 않|표기돼|없어요|없었어요)/;
export const aboutArticle = (s: string) => ABOUT_ARTICLE.test(s);
/**
 * '기사에 따르면' 같은 말을 뗀다(2026-12-28 점검: 두 주치 요약 471개 중 39개). 출처는 글 화면에 따로 보이고, 앵커 원고와 이슈 글이 이 말을 옮겨 읽는다.
 * 어느 매체인지 적은 '더인포메이션 보도에 따르면'과 확인 안 된 일에 붙는 '보도에 따르면'은 뜻이 있어 그대로 둔다
 */
export function plainSource(s: string): string {
  // '개정안은 행안위를 통과했으며, 이 기사에는 …나오지 않아요'는 앞마디만 남긴다
  const half = aboutArticle(s) ? /^(.*?)(으며|이며),\s[^,]*(?:기사|원문|본문)(?:에는|에)\s/.exec(s) ?? /^(.*?)(으며|이며),\s[^,]*\s기사에\s/.exec(s) : null;
  if (half) {
    const last = finalOf(half[1]!.slice(-1));
    if (half[2] === '으며' && last === SSANG_SIOT) return `${half[1]}어요.`;
    if (half[2] === '이며' && last >= 0) return `${half[1]}${last > 0 ? '이에요' : '예요'}.`;
  }
  return s
    .replace(/^((?:다만|또|또한|한편|반면|이어|특히),?\s)?(?:이\s|해당\s)?기사에\s(?:따르면|의하면),?\s/, '$1')
    .replace(/^((?:다만|또|또한|한편|반면),?\s)?(?:이\s)?기사에\s인용된\s/, '$1')
    .replace(/(분석|전망|평가|의견|지적|설명|관측|우려|진단)(?:이|가|은|는)\s(?:이\s)?기사에\s(?:담겼어요|실렸어요|나왔어요)/g, (_m, w: string) => `${w}${/[석견적명측단]$/.test(w) ? '이' : w === '전망' ? '이' : '가'} 나왔어요`)
    .replace(/^(?:이\s)?기사(?:에서는?|는)\s(.*)(분석|전망|의견|지적|설명|관측|진단)을\s(?:전했어요|소개했어요|실었어요|담았어요)/, '$1$2이 나왔어요')
    .replace(/^(?:이\s)?기사(?:에서는?|는)\s(.*)(평가|우려)를\s(?:전했어요|소개했어요|실었어요|담았어요)/, '$1$2가 나왔어요')
    .replace(/(다고|라고)\s(?:이\s)?기사(?:에서|는|가)\s전했어요/g, '$1 전해졌어요');
}

// ---- 말투: 합쇼체 → 해요체 ----

/** 문장 끝 합쇼체 꼴 → 해요체. 틀리기 쉬운 불규칙(ㅂ·ㄷ·르·기)은 넣지 않는다(그대로 둔다) */
const POLITE: [RegExp, string][] = [
  [/했답니다$/, '했대요'],
  [/한답니다$/, '한대요'],
  [/된답니다$/, '된대요'],
  [/있답니다$/, '있대요'],
  // '~이다' 동사(보이다·줄이다…)는 '입니다'(이에요·예요)보다 먼저. 낱말 전체일 때만('규모입니다'가 '규모여요'가 됐다, 2026-12-04 리뷰)
  [/(?<![가-힣])(보|줄|높|늘|쌓|모|붙|먹|섞|녹)입니다$/, '$1여요'],
  [/(없|않|같|많|좋|높|낮|작|적|남|받|맞|찾|읽|먹|겪|늦|넓|좁)습니다$/, '$1어요'],
  [/합니다$/, '해요'],
  [/됩니다$/, '돼요'],
  [/봅니다$/, '봐요'],
  [/줍니다$/, '줘요'],
  [/옵니다$/, '와요'],
  [/갑니다$/, '가요'],
  [/납니다$/, '나요'],
  [/집니다$/, '져요'],
  [/칩니다$/, '쳐요'],
  [/냅니다$/, '내요'],
  [/섭니다$/, '서요'],
  [/듭니다$/, '들어요'],
  [/립니다$/, '려요'],
];
/** '~어요' 꼴 다듬기: 어간 끝 모음이 ㅏ·ㅗ면 '아요'('같어요' → '같아요') */
const BRIGHT = /(않|같|많|좋|높|낮|작|남|받|맞|찾|좁)어요$/;

/** 받침 번호(없으면 0). 한글 글자가 아니면 -1 */
const finalOf = (ch: string) => {
  const c = ch.charCodeAt(0);
  return c >= 0xac00 && c <= 0xd7a3 ? (c - 0xac00) % 28 : -1;
};
/** 받침 ㅆ(과거·있다·겠): '했습니다'·'올랐습니다'·'있습니다'·'겠습니다' → '~어요' */
const SSANG_SIOT = 20;

/** 문장 하나의 끝 말투를 해요체로. 모르는 꼴은 그대로 */
export function haeyo(sentence: string): string {
  const m = /^([^]*?)([.!?]?)$/.exec(sentence.trim());
  if (!m) return sentence;
  const body = m[1]!;
  const end = m[2] || '.';
  const ss = /(.)습니다$/.exec(body);
  if (ss && finalOf(ss[1]!) === SSANG_SIOT) return `${body.replace(/습니다$/, '어요')}${end}`;
  for (const [re, to] of POLITE.slice(0, 5)) if (re.test(body)) return `${body.replace(re, to)}${end}`;
  // '~입니다'(이다): 앞 글자에 받침이 있으면 '이에요', 없으면 '예요'. 앞이 한글이 아니면(숫자·%) 그대로
  const ip = /(.)입니다$/.exec(body);
  if (ip) {
    const f = finalOf(ip[1]!);
    return f < 0 ? sentence : `${body.replace(/입니다$/, f > 0 ? '이에요' : '예요')}${end}`;
  }
  for (const [re, to] of POLITE.slice(5)) if (re.test(body)) return `${body.replace(re, to).replace(BRIGHT, '$1아요')}${end}`;
  return sentence;
}

// ---- 원문에 없는 기간 숫자 ----

/** 'N주 만에'·'N개월 연속'·'N거래일째' 같은 기간 숫자 */
const PERIOD = /(\d[\d,.]*)\s?(주|개월|달|년|일|거래일|분기)\s?(?:만에|만의|연속|째)/g;

/** 같은 기간 말(달=개월) */
const PERIOD_UNIT: Record<string, string> = { 달: '(?:달|개월)', 개월: '(?:달|개월)' };

/**
 * 문장 속 기간 숫자가 원문(sourceText)에 없으면 true. 원문이 없으면 보지 않는다.
 * 숫자 앞 경계를 본다('5주'가 원문 '95주'에 걸리지 않게), 쉼표는 빼고 견준다('1,000일'), 달·개월은 같게(2026-12-04 리뷰)
 */
export function unsourcedPeriod(sentence: string, sourceText: string): boolean {
  if (!sourceText) return false;
  const src = sourceText.replace(/\s+/g, '').replace(/(?<=\d),(?=\d)/g, '');
  for (const m of sentence.matchAll(PERIOD)) {
    const n = m[1]!.replace(/,/g, '');
    const unit = PERIOD_UNIT[m[2]!] ?? m[2]!;
    if (!new RegExp(`(?<![\\d.])${n.replace('.', '\\.')}${unit}`).test(src)) return true;
  }
  return false;
}

/** 글 한 덩어리에서 빼야 할 문장을 빼고 말투를 맞춘다. 다 빠지면 원래 글(말투만 맞춘) */
function tidyText(text: string, sourceText: string): string {
  const all = sentences(text).map(haeyo).map(plainSource);
  const kept = all.filter((s) => !fillerSentence(s) && !aboutArticle(s) && !unsourcedPeriod(s, sourceText));
  return (kept.length ? kept : all).join(' ');
}

/**
 * 짧은 요약·본문 문단에서 풀이·막연한 문장과 원문에 없는 기간 숫자 문장을 빼고, 말투를 해요체로 맞춘다.
 * 문단이 통째로 비면 그 문단을 빼고(문단이 하나도 안 남으면 원래 본문에 말투만), 짧은 요약은 비지 않게(다 빠지면 원래에 말투만).
 * sourceText(원문 제목·본문)를 주면 기간 숫자를 원문과 견준다
 */
export function tidySummary(s: { short: string; body: string[] }, sourceText = ''): { short: string; body: string[] } {
  const body = s.body.map((p) => sentences(p).map(haeyo).map(plainSource).filter((x) => !fillerSentence(x) && !aboutArticle(x) && !unsourcedPeriod(x, sourceText)).join(' ')).filter(Boolean);
  const out = { short: tidyText(s.short, sourceText), body: body.length ? body : s.body.map((p) => sentences(p).map(haeyo).map(plainSource).join(' ')) };
  return { short: spaceAmount(out.short), body: out.body.map(spaceAmount) };
}

/** 금액 띄어쓰기를 하나로(core/util/amount.ts). 요약의 제목·한 줄·본문 모두 */
export const spaceAmount = tidyAmount;

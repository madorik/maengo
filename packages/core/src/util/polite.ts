// 일정 설명 글을 합쇼체('~입니다')로(2026-12-27 사용자 '일정 설명해주는 부분은 입니다 체로 바꾸는게 좋겠는데?').
// 제목·알림·수치 이름은 개조식(core/util/josa briefText) 그대로 두고, 이어 읽는 설명(소개·결과에 따라·결과의 뜻·관심사·딥리서치 글)만 이 말투다.
// 새 글은 지시문이 합쇼체로 쓴다. 이 파일은 ① 개조식·해요체로 저장된 글과 ② 지시를 어긴 문장을 고치는 그물이다.
// 틀림없이 바꿀 수 있는 끝만 바꾸고 모르면 null(이상하게 바꾸느니 그대로 두고 재검토가 짚게 한다). 순수 함수.

import { hapsyo } from '../ai/hapsyo';
import { josa } from './josa';

const BASE = 0xac00;
const tailOf = (c: string | undefined): number => {
  const n = c ? c.charCodeAt(0) - BASE : -1;
  return n >= 0 && n < 11172 ? n % 28 : -1;
};
/** 받침을 ㅂ으로: '한' → '합', '됨' → '됩', '크' → '큽' */
const pieup = (c: string): string => String.fromCharCode(c.charCodeAt(0) - tailOf(c) + 17);
const T = { NONE: 0, NIEUN: 4, RIEUL: 8, MIEUM: 16, PIEUP: 17 } as const;

/** 'now' 앞으로·지금 일(결과에 따라), 'past' 지난 일(지난 기록). 없으면 때가 갈리는 끝('100% 증가')은 바꾸지 않는다 */
export type Tense = 'now' | 'past';

/** 뒤에 '이 있습니다'가 붙는 이름씨 */
const EXISTS = /(?:가능성|여지|부담|우려|위험|압력|기대|기대감|조짐|견해차|시각)$/;
/** 뒤에 '입니다'가 붙는 이름씨(무엇인지·어떤 때인지) */
const IS = /(?:상황|상태|구조|모습|흐름|업종|결과|전망|예정|계획|방침|수준|정도|단계|국면|분위기|신호|이유|까닭|때문|변수|관건|쟁점|핵심|날|때|적|곳|번|배|명|원|%p?|개월|년|월|일|주|종목|기업|회사|숫자|지표|발표|여부|자리|편|쪽|중|뿐|상한|하한|최고|최저|최대|최소|일정|회의|논의|사항|기준|근거|배경|구도|단서|요인)$/;
/** 하다가 붙는 이름씨 */
const DO = /(?:상승|하락|증가|감소|반등|급등|급락|지속|후퇴|유지|기록|차지|상회|하회|돌파|주도|좌우|추월|동결|인상|인하|합의|처리|발표|공개|결정|전환|진입|마감|출발|둔화|회복)$/;
/** 되다가 붙는 이름씨 */
const BECOME = /(?:확대|축소|완화|강화|약화|악화|위축|개선|제한|분산|집중|경감|해소|부각|재확인|반영|심화|가중|자극|예상)$/;
/** 조사 없이 붙은 임자말('부담 확대' → '부담이 확대됩니다') */
const SUBJECT = /(?:부담|기대|기대감|우려|압력|수요|실적|눈높이|매물|가능성|심리|매수세|매도세|물가|금리|환율|증가율|상승률|폭|매출|이익|비용|이자|수출|수입|생산|소비|투자)$/;
/** ㅁ으로 끝나지만 이름씨인 말 */
const NOUN_M = /(?:흐름|움직임|조짐|그림|모임|책임|게임|걸음|웃음|믿음|다음|처음|마음|얼음|포함|결함|위임|취임|선임|알림|올림|느낌|조림|싸움|도움|부담감)$/;
/** 임자말·부림말 조사로 끝난 낱말 */
const MARKED = /(?:[을를도]|에|에서|에게|으로|로|까지|보다|처럼|만큼)$/;

/** ㅁ 이름꼴('있음'·'엇갈림'·'커짐')을 합쇼체로. 이름씨면 null */
function fromNominal(s: string): string | null {
  if (NOUN_M.test(s)) return null;
  const last = s.at(-1)!;
  const head = s.slice(0, -1);
  // '어려움' → '어렵습니다'(ㅂ 불규칙). '배움'·'키움'은 아니다
  const irregular = /^(.*)(어려|쉬|가벼|무거|가까|뜨거|차가|반가|까다로|새로|스러|이로|해로)움$/.exec(s);
  if (irregular) return `${irregular[1]}${irregular[2]!.slice(0, -1)}${pieup(irregular[2]!.at(-1)!)}습니다`;
  // 받침 뒤 '음': 있음·없음·높음·올랐음
  if (last === '음') return tailOf(head.at(-1)) > 0 ? `${head}습니다` : null;
  if (last === '듦') return `${head}듭니다`;
  if (/(?:[함됨짐림임큼옴줌섬킴침힘]|(?:이어|늘어|줄어|올라|내려|들어|넘어|나아|돌아|살아)[감남]|채움|키움|바뀜|낮춤|멈춤|맞춤|나타남|벗어남|드러남|늘어남)$/.test(s) && /[가-힣]{2}$/.test(s)) return `${head}${pieup(last)}니다`;
  return null;
}

/** 평어('했다'·'된다'·'크다')를 합쇼체로 */
function fromPlain(s: string): string | null {
  const stem = s.slice(0, -1);
  const last = stem.at(-1);
  const tail = tailOf(last);
  if (tail < 0) return /[%\d]이$/.test(stem) ? `${stem.slice(0, -1)}입니다` : null;
  if (last === '이') return `${stem.slice(0, -1)}입니다`;
  if (last === '는') return tailOf(stem.at(-2)) > 0 ? `${stem.slice(0, -1)}습니다` : null;
  if (tail === T.NIEUN || tail === T.NONE || tail === T.RIEUL) return `${stem.slice(0, -1)}${pieup(last!)}니다`;
  return `${stem}습니다`;
}

/** 문장 하나(끝 마침표는 있어도 된다)를 합쇼체로. 모르는 끝이면 null */
export function politeEnd(sentence: string, tense?: Tense): string | null {
  const s = sentence.trim().replace(/[.!。]+$/, '');
  if (!s) return null;
  if (/니다$/.test(s)) return s;
  if (/요$/.test(s) && !/(?:필요|수요|중요|주요|소요|동요|개요)$/.test(s)) {
    const to = hapsyo(s);
    return to === s ? null : to;
  }
  if (/[가-힣%\d]다$/.test(s)) return fromPlain(s);
  if (tailOf(s.at(-1)) === T.MIEUM) {
    const v = fromNominal(s);
    if (v) return v;
  }
  if (/필요$/.test(s)) return `${s}합니다`;
  if (/(?:에|으로|로) 무게$/.test(s)) return `${s}가 실립니다`;
  if (EXISTS.test(s)) return `${josa(s, '이', '가')} 있습니다`;
  const verb = DO.test(s) ? ['합니다', '했습니다'] : BECOME.test(s) ? ['됩니다', '됐습니다'] : null;
  if (verb && !/^\S+$/.test(s)) {
    const words = s.split(' ');
    const before = words.at(-2)!;
    // '연율 4.3% 증가'는 나온 값인지 예상인지 끝만 보고 알 수 없다
    if (!tense || (tense === 'now' && /[\d%명원]$/.test(before))) return null;
    if (/[을를]$/.test(before)) return `${s}${tense === 'now' ? '합니다' : '했습니다'}`;
    if (SUBJECT.test(before) && !MARKED.test(before)) words[words.length - 2] = josa(before, '이', '가');
    return `${words.join(' ')}${verb[tense === 'now' ? 0 : 1]}`;
  }
  return IS.test(s) ? `${s}입니다` : null;
}

const sentences = (s: string) => s.trim().split(/(?<=[.!?。])\s+/).filter(Boolean);

/** 모든 문장이 합쇼체로 끝나는지 */
export const isPolite = (text: string): boolean => sentences(text).every((s) => /니다[.!]?$/.test(s));

/** 글을 문장마다 합쇼체로(문장마다 마침표). 한 문장이라도 바꿀 수 없으면 받은 글 그대로(두 말투가 섞이지 않게, isPolite로 가려낸다) */
export function politeText(text: string, tense?: Tense): string {
  const out = sentences(text).map((x) => politeEnd(x, tense));
  return out.length && out.every((x) => x !== null) ? out.map((x) => `${x}.`).join(' ') : text;
}

/** 화면에 보일 글: '51.8%를'이 % 뒤에서 줄이 갈려 '를 차지했습니다'가 다음 줄 맨 앞에 오지 않게 붙인다(폭 없는 붙임 글자, 2026-12-27 캡처) */
export const tiePercent = (s: string): string => s.replace(/%(?=[가-힣])/g, '%\u2060');

/** 형광펜·굵은 구절이 있는 글. 구절이 문장 끝까지 걸쳐 있어 달라졌으면 구절도 같은 꼴로, 그래도 못 찾으면 구절을 뗀다 */
export function politeMarked(text: string, mark: string | undefined, tense?: Tense): { text: string; mark?: string } {
  return withMark(politeText(text, tense), mark, tense);
}

function withMark(t: string, mark: string | undefined, tense?: Tense): { text: string; mark?: string } {
  if (!mark) return { text: t };
  const m = [mark, politeEnd(mark, tense)].find((x) => x && t.includes(x));
  return { text: t, ...(m ? { mark: m } : {}) };
}

const CALLS: readonly [RegExp, string][] = [
  [/오릅니다/g, '오를 수 있습니다'],
  [/내립니다/g, '내릴 수 있습니다'],
  [/떨어집니다/g, '떨어질 수 있습니다'],
  [/밀립니다/g, '밀릴 수 있습니다'],
  [/눌립니다/g, '눌릴 수 있습니다'],
  [/뜁니다/g, '뛸 수 있습니다'],
  [/(상승|하락|반등|급등|급락|강세|약세)(?:합니다|입니다)/g, '$1할 수 있습니다'],
];
/**
 * '결과에 따라' 글: 아직 일어나지 않은 일이라 오른다·내린다로 끝맺은 문장은 '~ㄹ 수 있습니다'로(사용자 2026-11-29 '오른다·안 오른다를 표시하기보다 그럴 가능성이').
 * 개조식은 '여지'·'가능성'으로 끝나 단정이 드물었는데 합쇼체는 서술어로 끝나 '반도체주가 먼저 오릅니다'가 되기 쉽다
 */
export function politeThen(text: string): string {
  return CALLS.reduce((t, [re, to]) => t.replace(re, to), politeText(text, 'now')).replace(/(강세|약세)할 수/g, '$1를 보일 수');
}

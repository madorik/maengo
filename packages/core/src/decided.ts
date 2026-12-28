import { josa } from './util/josa';

// 이미 정해진 일을 '기대'로 쓴 글 바로잡기(2026-12-28 첫 평일 점검 → 사용자 '작은 문제 셋도 고쳐').
// 연합뉴스는 '전날 발표된 미·중 무역휴전 6개월 연장에 따른 낙관론'이라고 썼는데 소식 요약이 '미·중 무역휴전 연장 기대와 기술주 매수세가'로 줄였고,
// 이슈 줄과 앵커 원고가 그것을 그대로 옮겼다. 낱말이 다 자료에 있어 숫자·근거 확인을 넘는다. 순수 함수
//
// 거꾸로 틀리면 더 나쁘다: 아직인 일('FDA 승인 신청을 마쳤다')을 된 일로 고치면 우리가 거짓을 만든다(같은 날 따로 읽힌 검토에서 열 가지가 나왔다).
// 그래서 자료에 '됐다'는 끝이 또렷이 있고, 그 일이 아직이라는 말은 하나도 없을 때만 고친다. 모르면 그대로 둔다

/** 되고 나면 '기대'일 수 없는 결정. 인상·인하는 '추가 인하 기대'처럼 다음 것을 말할 때가 많아 넣지 않는다 */
const DECISIONS = '서명|연장|합의|타결|체결|통과|가결|발효|승인|해제|종전';
/**
 * '무역휴전 연장 기대와'·'무역휴전 6개월 연장 기대감에'. '기대가 커졌다'·'기대를 키웠다'는 기대가 주인공이라 빼면 말이 안 돼 건드리지 않는다.
 * '기대에 못 미친'·'기대에 부응'·'기대와 달리'·'기대로 끝난'도 기대가 있어야 말이 된다
 */
const HOPE = new RegExp(
  `([가-힣A-Za-z·]{2,})(\\s(?:\\d+\\s?(?:개월|년|주|일)\\s?)?)(${DECISIONS})\\s?기대감?(?:(와|과)(?!\\s?(?:달리|다르|다른|어긋|반대|거리|우려|불안|실망))|(로)(?!만|\\s?(?:끝|그치|그쳐|그친|남))|(에)(?!서|\\s?(?:못|비해|비하|미치|미달|부응|찬|부풀|들뜬|들떠|어긋|반하|반해|그치|그쳐|머물|불과|차\\s|기댄|기대)))`,
  'g',
);

const loose = (w: string) => [...w].map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s?');

/** 결정 말 바로 뒤가 이러면 된 일이다: '연장했다'·'연장된 데'·'합의하고'·'승인을 받았다' */
const DONE =
  /^\s?(?:(?:을|를|이|가)\s?)?(?:했(?!을|으면)|하였|됐(?!을|으면)|되었(?!을|으면)|(?:한|된)\s(?!것(?:은|이)\s?아니|바\s?없|적\s?없|적이\s?없|건\s?아니)|(?:한|된)데|하고\s|되고\s|하며|되며|하면서|되면서|하자\s|되자\s|돼\s|받(?:았|은\s|아\s|고\s))|^에\s?(?:도달했|도달한\s|이르렀|이른\s|성공(?:했|한\s))/;
/** 이름씨로 이어지는 꼴('연장 발표에'·'연장에 따른'·'타결 소식'). '발표할 예정'·'소식을 기다린다'·'확정 전까지'처럼 아직일 수 있어 같은 문장에 아직이라는 말이 없을 때만 센다 */
const DONE_NOUN = /^\s?(?:(?:을|를|이|가)\s?)?(?:확정|완료|마무리|발표|소식|이후|직후|덕분|덕에|여파|효과|영향)|^에\s?(?:따(?:른|라)|힘입|이어)|^으?로\s?인(?:한|해)/;
const WAITING = /기다|기대|준비|\s전(?:까지|에|\s)|촉각|주목/;
/** 하기로 정하면 된 것인 결정('6개월 연장하기로 했다'·'연장에 합의했다'). 서명·통과·체결은 하기로 해도 아직이다 */
const AGREED = /^\s?하기로\s?(?:했|한\s|합의했|결정했|확정했)|^에?\s?합의(?:했|한\s)/;
const BY_AGREEMENT = new Set(['연장', '합의', '타결', '해제', '승인', '종전']);
/** 같은 마디에 이런 말이 이어지면 아직이다. 모르는 꼴도 된 일로 세지 않는다 */
const NOT_YET =
  /신청|심사|절차|시도|목표|위해|위한|요청|요구|촉구|필요|해야|돼야|되어야|할\s|될|하려|하기\s?전|되기\s?전|못|않|아니|아닌|없|안\s|미뤄|미루|여부|가능|전망|예정|예상|예고|검토|추진|논의|협상|협의|우려|하면|되면|한다면|된다면|미지수|불투명|아직|앞두|앞둔|임박|방침|계획|시한|근접|난항|무산|불발|결렬|거부|보류|철회|실패/;

/** 자료가 그 일의 그 결정을 이미 된 일로 말하는지. 아직이라는 말이 하나라도 있으면 아니다. '기대'는 우리 요약이 잘못 줄인 것일 수 있어 세지 않는다 */
function decided(topic: string, act: string, source: string): boolean {
  let done = false;
  for (const m of source.matchAll(new RegExp(`${loose(topic)}([^.!?\\n]{0,30}?)${act}`, 'g'))) {
    const at = m.index + m[0].length;
    const head = source.slice(Math.max(0, at - act.length - 2), at - act.length);
    // 그 문장 안에서만 본다
    const tail = (source.slice(at, at + 20).split(/[.!?\n…]/)[0] ?? '') + ' ';
    if (/^\s?기대/.test(tail)) continue;
    // '미합의'·'불승인'
    if (/(?:^|[^가-힣A-Za-z])(?:미|불)$/.test(head)) return false;
    if (DONE.test(tail) || (DONE_NOUN.test(tail) && !NOT_YET.test(tail) && !WAITING.test(tail)) || (BY_AGREEMENT.has(act) && AGREED.test(tail))) done = true;
    else if (NOT_YET.test(tail)) return false;
  }
  return done;
}

/** 받침이 없거나 ㄹ이면 '로'('타결로'·'체결로'), 아니면 '으로'('연장으로') */
const euro = (word: string): string => {
  const c = word.charCodeAt(word.length - 1) - 0xac00;
  const jong = c >= 0 && c < 11172 ? c % 28 : 0;
  return word + (jong === 0 || jong === 8 ? '로' : '으로');
};

/** '무역휴전 연장 기대와 …' → '무역휴전 연장과 …'(자료에서 이미 연장된 때만) */
export function withDecided(text: string, source: string): string {
  return text.replace(HOPE, (whole, topic: string, gap: string, act: string, and?: string, by?: string) => {
    if (!decided(topic, act, source)) return whole;
    const said = `${topic}${gap}${act}`;
    return and ? josa(said, '과', '와') : by ? euro(said) : `${said}에`;
  });
}

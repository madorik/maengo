// 듣기 원고 말투를 앵커 브리핑처럼 합쇼체('~습니다')로(2026-12-07 사용자 '뉴스 읽어주는것도 지금 브리핑 말투처럼 다 바꿔').
// 요약은 화면에서 읽는 글이라 해요체('~어요') 그대로 두고(core/ai/prompts.ts 문체), 소식 듣기 대본(templateScript)의 줄만 바꾼다.
// 문장 끝 서술어 하나만 본다. 모르는 꼴('~는데요'·'~죠'·'~세요'·물음 '~나요?')은 그대로 둔다(잘못 바꿔 읽는 것보다 해요체가 섞이는 편이 낫다).
// 요약 단계의 반대 방향 변환은 core/feed/tidy.ts haeyo.

const BASE = 0xac00;
const isHangul = (c: string | undefined) => !!c && c.charCodeAt(0) >= BASE && c.charCodeAt(0) <= 0xd7a3;
const parts = (c: string) => {
  const n = c.charCodeAt(0) - BASE;
  return { lead: Math.floor(n / 588), vowel: Math.floor((n % 588) / 28), tail: n % 28 };
};
const make = (lead: number, vowel: number, tail: number) => String.fromCharCode(BASE + (lead * 21 + vowel) * 28 + tail);

// 모음·받침 번호(유니코드 한글 음절 순서)
const V = { A: 0, AE: 1, EO: 4, E: 5, YEO: 6, YE: 7, O: 8, WA: 9, WAE: 10, U: 13, WO: 14, EU: 18, I: 20 } as const;
const T = { NONE: 0, RIEUL: 8, PIEUP: 17, SSANG_SIOT: 20 } as const;

/** 받침을 ㅂ으로(받침 없는 글자에만): '하' → '합' */
const withPieup = (c: string, vowel?: number) => {
  const p = parts(c);
  return make(p.lead, vowel ?? p.vowel, T.PIEUP);
};
/** 받침을 뺀 글자: '올' → '오' */
const noTail = (c: string) => {
  const p = parts(c);
  return make(p.lead, p.vowel, T.NONE);
};

/** ㅂ 불규칙 형용사('어려워요' → '어렵습니다')의 '워' 앞 말. '~스러워'·'~로워'·'~다워'는 따로 본다 */
const PIEUP_IRREGULAR = ['어려', '쉬', '가까', '무거', '가벼', '뜨거', '차가', '반가', '즐거', '부러', '더', '추', '매', '고마', '미', '두려', '귀여', '아까', '그리', '서러', '안타까'];
/** ㅅ 불규칙('이어요' → '잇습니다') */
const SIOT_IRREGULAR: Record<string, string> = { 이어: '잇', 나아: '낫', 지어: '짓', 부어: '붓', 그어: '긋', 저어: '젓' };
/** 따로 외우는 꼴(앞말 + 바꾼 끝). 위에서부터 먼저 맞는 것 */
const WHOLE: [RegExp, string][] = [
  [/아니에요$|아니예요$/, '아닙니다'],
  [/^거예요$/, '것입니다'], // '할 거예요'. '근거예요'는 이다
  [/^늘어요$/, '늘어납니다'], // '늡니다'·'줍니다'(주다와 같은 소리)는 귀로 듣기 어렵다
  [/^줄어요$/, '줄어듭니다'],
  [/그래요$/, '그렇습니다'],
  [/어때요$/, '어떻습니다'],
  [/도와요$/, '돕습니다'],
  [/놔요$/, '놓습니다'],
  [/아파요$/, '아픕니다'],
  [/들러요$/, '들릅니다'],
  [/펴요$/, '폅니다'],
];

/**
 * 해요체 서술어 한 어절('올랐어요')을 합쇼체('올랐습니다')로. 모르는 꼴이면 null
 */
export function hapsyoWord(word: string): string | null {
  if (!word.endsWith('요') || word.length < 2) return null;
  for (const [re, to] of WHOLE) if (re.test(word)) return word.replace(re, to);
  const stem = word.slice(0, -1);
  const s = stem.at(-1)!;
  const before = stem.slice(0, -1);
  if (!isHangul(s)) return null;
  // 이다: '~이에요'·'~예요' → '~입니다'
  if (stem.endsWith('이에') || stem.endsWith('이예')) return `${stem.slice(0, -2)}입니다`;
  if (s === '예') return `${before}입니다`;
  const { vowel, tail } = parts(s);
  if (tail !== T.NONE) return null; // '~는데요'·'~거든요'처럼 받침 있는 글자 뒤 '요'는 해요체 활용이 아니다
  const p = before.at(-1);

  // 줄이지 않은 '~어요'·'~아요': 앞 글자를 본다
  if (s === '어' || s === '아') {
    if (!isHangul(p)) return null;
    const pre = before.slice(0, -1);
    const siot = SIOT_IRREGULAR[`${p}${s}`];
    if (siot) return `${pre}${siot}습니다`; // '이어요' → '잇습니다', '쏟아부어요' → '쏟아붓습니다'
    const pt = parts(p!).tail;
    if (pt === T.RIEUL) return `${pre}${withPieup(noTail(p!))}니다`; // ㄹ 줄기: '늘어요' → '늡니다', '만들어요' → '만듭니다'
    if (pt !== T.NONE) return `${before}습니다`; // '있어요'·'했어요'·'받아요'·'않아요'
    return `${pre}${withPieup(p!)}니다`; // '되어요' → '됩니다', '바뀌어요' → '바뀝니다'
  }

  // 르 불규칙: '올라요' → '오릅니다', '따라요' → '따릅니다'
  if (s === '라' || s === '러') {
    if (!isHangul(p)) return null;
    const pre = before.slice(0, -1);
    return parts(p!).tail === T.RIEUL ? `${pre}${noTail(p!)}릅니다` : parts(p!).tail === T.NONE ? `${before}릅니다` : null;
  }

  switch (vowel) {
    case V.AE: // '해요' → '합니다', '내요' → '냅니다'. 그 밖의 ㅐ('대요' 전해 들은 말 등)는 모름
      return s === '해' ? `${before}합니다` : s === '내' ? `${before}냅니다` : null;
    case V.WAE: // '돼요' → '됩니다'
      return s === '돼' ? `${before}됩니다` : null;
    case V.WA: // '와요' → '옵니다', '봐요' → '봅니다'
      return `${before}${withPieup(s, V.O)}니다`;
    case V.WO: {
      // ㅂ 불규칙 형용사: '어려워요' → '어렵습니다', '자연스러워요' → '자연스럽습니다'
      if (s === '워' && isHangul(p) && (/(스러|로|다)$/.test(before) || PIEUP_IRREGULAR.some((w) => before.endsWith(w)))) {
        return `${before.slice(0, -1)}${make(parts(p!).lead, parts(p!).vowel, T.PIEUP)}습니다`;
      }
      return `${before}${withPieup(s, V.U)}니다`; // '바꿔요' → '바꿉니다', '키워요' → '키웁니다'
    }
    case V.YEO: // '져요' → '집니다', '보여요' → '보입니다', '알려요' → '알립니다'
      return `${before}${withPieup(s, V.I)}니다`;
    case V.A: // '가요' → '갑니다', '나요' → '납니다', '바빠요' → '바쁩니다'. '~까요'(물음)는 모름
      if (s === '빠') return `${before}쁩니다`;
      return '가나사자차타싸짜파따'.includes(s) ? `${before}${withPieup(s)}니다` : null;
    case V.EO: // '서요' → '섭니다', '커요' → '큽니다'(으 탈락)
      if (s === '써' || s === '커' || s === '꺼' || s === '떠' || s === '터' || s === '뻐') return `${before}${withPieup(s, V.EU)}니다`;
      return s === '서' || s === '너' ? `${before}${withPieup(s)}니다` : null;
    default:
      return null; // '~세요'·'~죠'·'~지요'·'~고요'·'~네요'
  }
}

/** 문장 하나의 끝 말투를 합쇼체로. 물음('~나요?')·모르는 꼴은 그대로 */
export function hapsyo(sentence: string): string {
  const m = /^([^]*?)(\S+?)([.!]*)(["'”’)\]]*)$/.exec(sentence.trimEnd());
  if (!m) return sentence;
  const [, head, word, mark, close] = m;
  const to = hapsyoWord(word!);
  return to ? `${head}${to}${mark}${close}` : sentence;
}

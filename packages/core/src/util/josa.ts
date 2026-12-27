// 받침에 따라 조사를 고른다. '보안을', '쿠버네티스를', 'PostgreSQL을'(엘), 'React를'(티).

// 영문 글자를 한국어로 읽었을 때 받침이 있는 것: L(엘) M(엠) N(엔) R(알)
const LATIN_BATCHIM = new Set(['l', 'm', 'n', 'r']);
// 숫자: 0(영) 1(일) 3(삼) 6(육) 7(칠) 8(팔)
const DIGIT_BATCHIM = new Set(['0', '1', '3', '6', '7', '8']);

export function hasBatchim(word: string): boolean {
  const ch = word.trim().slice(-1);
  if (!ch) return false;
  const code = ch.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 !== 0;
  if (/[a-z]/i.test(ch)) return LATIN_BATCHIM.has(ch.toLowerCase());
  return DIGIT_BATCHIM.has(ch);
}

/** josa('보안', '을', '를') → '보안을' */
export function josa(word: string, withBatchim: string, without: string): string {
  return word + (hasBatchim(word) ? withBatchim : without);
}

// ---- 존댓말 끝을 평어로(2026-12-19 사용자 '존댓말은 빼고 기사 제목처럼': 알림 제목·본문) ----

const HANGUL = 0xac00;
const jong = (ch: string): number => {
  const c = ch.charCodeAt(0) - HANGUL;
  return c >= 0 && c < 11172 ? c % 28 : -1;
};

/** '-하다' 가운데 그림씨 — '필요한다'가 아니라 '필요하다' */
const HADA_ADJ = /(?:필요|가능|중요|부족|확실|뚜렷|팽팽|비슷|충분|유리|불리|불가피|여전|제한적|미미|취약|견조|활발|안정적|분명|특별|당연|적절|치열|저조|부진|우세|민감|동일|무난|막중|유력|유효|심각|시급|(?:^|\s)(?:강|약|심|급|과|덜|흔|귀|둔)) ?$/;
/** '-이다' 움직씨 줄기(보이다·움직이다): '~입니다'로 끝나도 이름씨+이다가 아니다 */
const I_STEM = /(?:(?:^|[\s가-힣])(?:보|높|줄|모|쌓|섞|붙|녹|먹)|움직)$/;

/**
 * 해요체·합쇼체로 끝난 한 문장을 평어로. 틀림없이 바꿀 수 있는 끝만 바꾼다:
 * 받침 뒤 '-어요/-아요/-습니다'(했어요 → 했다, 있어요 → 있다, 높아요 → 높다), '-이에요/-입니다'(→ 이다), 받침 없는 말 뒤 '-예요'(1위예요 → 1위다),
 * '-져요'(커져요 → 커진다), '-려요'(내려요 → 내린다), '-돼요'(→ 된다).
 * 합쇼체 움직씨 '-ㅂ니다'(커집니다 → 커진다, 줄어듭니다 → 줄어든다, 보입니다 → 보인다, 큽니다 → 크다, 2026-12-27 일정 설명 글이 합쇼체가 된 뒤).
 * 그 밖의 해요체(해요·봐요·가요, '-워요'는 어려워요·배워요가 갈려 못 바꾼다)·물음은 바꾸지 못해 null. 존댓말 끝이 아니면 그대로
 */
export function plainEnd(sentence: string): string | null {
  const s = sentence.trim();
  const verb = /^(.*)([가-힣])니다([.!]?)$/u.exec(s);
  if (verb && verb[2] !== '습' && (verb[2] !== '입' || I_STEM.test(verb[1]!)) && jong(verb[2]!) === 17) {
    const base = verb[2]!.charCodeAt(0) - 17;
    const all = `${verb[1]}${verb[2]}`;
    // ㄹ이 빠진 그림씨(힘들다·길다·멀다)
    if (/(?:힘듭|[^기\s]깁|(?:^|\s)깁|멉|둥급)$/.test(all)) return `${verb[1]}${String.fromCharCode(base + 8)}다${verb[3]}`;
    // 그림씨(크다·아니다·다르다·필요하다)는 'ㄴ다'가 아니다
    const adj = /(?:[큽닙쁩픕쌉셉]|다릅|빠릅|이릅)$/.test(all) || (verb[2] === '합' && HADA_ADJ.test(verb[1]!));
    return `${verb[1]}${adj ? String.fromCharCode(base) : String.fromCharCode(base + 4)}다${verb[3]}`;
  }
  const m = /^(.*?)(습니다|입니다|이에요|예요|어요|아요|져요|려요|돼요)([.!]?)$/u.exec(s);
  if (!m) return /(?:요|니다)[.!?]?$|[?？]$/.test(s) ? null : s;
  const head = m[1] ?? '';
  const end = m[2] ?? '';
  const dot = m[3] ?? '';
  const last = head.at(-1) ?? '';
  const j = last ? jong(last) : -1;
  let out: string | null = null;
  // ㄹ 받침 뒤 '-어요'는 그림씨(길어요 → 길다)와 움직씨(늘어요 → 는다)가 갈려 못 바꾼다
  if (end === '어요' || end === '아요' || end === '습니다') out = j > 0 && !(j === 8 && end !== '습니다') ? `${head}다` : null;
  else if (end === '이에요' || end === '입니다') out = head ? `${head}이다` : null;
  else if (end === '예요') out = j === 0 ? `${head}다` : null;
  else if (end === '져요') out = `${head}진다`;
  else if (end === '려요') out = `${head}린다`;
  else if (end === '돼요') out = `${head}된다`;
  return out === null ? null : `${out}${dot}`;
}

/** 여러 문장 글을 문장마다 plainEnd로. 못 바꾸는 문장이 나오면 그 앞 문장까지만(첫 문장부터 못 바꾸면 빈 글). 끝 마침표는 뗀다 */
export function plainText(text: string): string {
  const out: string[] = [];
  for (const sentence of text.trim().split(/(?<=[.!?])\s+/)) {
    if (!sentence) continue;
    const plain = plainEnd(sentence);
    if (plain === null) break;
    out.push(plain);
  }
  return out.join(' ').replace(/[.]$/, '');
}

/** 하다·되다를 떼면 명사가 아닌 말(비슷하다 → '비슷') */
const NOT_NOUN = /(?:비슷|뚜렷|넉넉|꾸준|팽팽|탄탄|든든|잠잠|조용|깨끗|느긋|빠듯|만만|못|안|잘|더|덜|많이|크게|작게|높게|낮게|적게)$/;
/** '가'로 끝나는 이름씨(조사 '가'가 아니다): 국제유가·주가·증가… */
const GA_NOUN = /(?:유|주|종|호|단|원|평|증|추|국|매|고|저|물)가$/;

/** 낱말 하나의 조사를 뗀다. topic: 마디 첫 낱말(은·는·에서는도 뗀다), nextDigit: 다음 낱말이 숫자로 시작('월세는 9.61%') */
function bare(w: string, topic: boolean, nextDigit: boolean, beforeHead: boolean): string {
  if (topic) {
    const loc = /^(.{2,}?)(에서|으로|로|에)는$/.exec(w);
    if (loc) return `${loc[1]}${loc[2]}`;
  }
  const stem = w.slice(0, -1);
  const last = stem.at(-1) ?? '';
  const j = last ? jong(last) : -1;
  const end = w.at(-1);
  // 한 글자 줄기는 움직씨 꾸밈꼴일 수 있다('오를 가능성'·'집을 산 뒤')
  if (end === '을' && stem.length >= 2 && j > 0) return stem;
  if (end === '를' && ((stem.length >= 2 && j === 0) || (j < 0 && /[\d%A-Za-z]$/.test(stem)))) return stem;
  // 임자 자리(이·가)는 마디 첫 낱말과 끝 명사 바로 앞만('매입이 제한' → '매입 제한'). 가운데서 떼면 '전월세 상승률 매매가격 상승률 상회'처럼 이름씨가 붙어 헷갈린다
  if (!topic && !beforeHead) return w;
  if (end === '이' && stem.length >= 2 && j > 0) return stem;
  if (end === '가' && stem.length >= 2 && j === 0 && !GA_NOUN.test(w)) return stem;
  if (topic && end === '은' && stem.length >= 2 && j > 0) return stem;
  if (topic && end === '는' && nextDigit && ((stem.length >= 2 && j === 0) || (j < 0 && /[A-Za-z]$/.test(stem)))) return stem;
  return w;
}

/**
 * 개조식으로 줄일 때 조사를 뗀다: 마디 첫 낱말(맨 앞·쉼표 뒤)의 은·는·이·가, 끝 명사 앞 세 낱말의 을·를, 끝 명사 바로 앞의 이·가.
 * '매매가격은 상승세를 유지' → '매매가격 상승세 유지', '일본은행이 기준금리를 1.5%로 인상' → '일본은행 기준금리 1.5%로 인상'
 */
function dropParticle(head: string): string {
  const words = head.split(' ');
  if (words.length < 2) return head;
  const tail = words.length - 1;
  return words
    .map((w, i) => {
      if (i === tail || /[,，]$/.test(w)) return w;
      const topic = i === 0 || /[,，]$/.test(words[i - 1]!);
      if (!topic && i < tail - 3) return w;
      return bare(w, topic, /^\d/.test(words[i + 1] ?? ''), i === tail - 1);
    })
    .join(' ');
}

/** 흔한 오르내림 동사 → 한자어 이름씨('올랐어요' → '상승') */
const VERB_NOUN: Record<string, string> = {
  올랐: '상승', 내렸: '하락', 떨어졌: '하락', 늘었: '증가', 늘어났: '증가', 줄었: '감소', 줄어들었: '감소', 커졌: '확대', 작아졌: '축소',
  높아졌: '상승', 낮아졌: '하락', 넘었: '돌파', 웃돌았: '상회', 밑돌았: '하회', 이어졌: '지속', 멈췄: '중단', 뛰었: '급등', 돌아섰: '전환', 꺾였: '꺾임',
  이끌었: '주도', 나왔: '나옴', 남았: '남음', 많았: '많음', 적었: '적음', 컸: '큼', 높았: '높음', 낮았: '낮음', 있었: '있음', 없었: '없음', 밀렸: '밀림', 꼽혔: '꼽힘',
};
/** 이음 꼴로 끝난 줄('…매매가격 상승률을 웃돌아') */
const VERB_LINK: Record<string, string> = { 올라: '상승', 내려: '하락', 떨어져: '하락', 늘어: '증가', 줄어: '감소', 커져: '확대', 웃돌아: '상회', 밑돌아: '하회', 넘어: '돌파', 이어져: '지속' };
const LINK_END = new RegExp(`^(.*?\\S)\\s(${Object.keys(VERB_LINK).join('|')})$`, 'u');
const VERB_END = new RegExp(`^(.*?\\s)(${Object.keys(VERB_NOUN).sort((x, y) => y.length - x.length).join('|')})(?:어요|습니다|다)$`, 'u');

/**
 * 개조식으로(2026-12-19 사용자 '매매가격 상승세 유지. 뭐 이런 문체로'): 문장 끝을 떼어 명사로 끝낸다.
 * '상승했어요' → '상승', '제한돼요' → '제한', '논의하고 있어요' → '논의 중', '발표할 예정이에요' → '발표 예정', '올랐어요' → '상승',
 * '1위예요' → '1위', '많아요' → '많음', '비슷해요' → '비슷함'. 머리말 바로 앞 낱말의 조사도 뗀다('상승세를 유지했다' → '상승세 유지').
 * 바꿀 수 없는 끝이면 null
 */
export function briefEnd(sentence: string): string | null {
  const s = sentence.trim().replace(/[.!]$/, '');
  const noun = (head: string, tail = ''): string | null => {
    const word = head.split(/\s/).at(-1) ?? '';
    return NOT_NOUN.test(word) || word.length < 2 ? null : `${dropParticle(head)}${tail}`;
  };
  const ing = /^(.*?[가-힣]{2,})(?:하고|되고) 있(?:어요|습니다|다)$/u.exec(s);
  if (ing) return noun(ing[1]!, ' 중');
  const plan = /^(.*?[가-힣]{2,})(?:할|될) (예정|전망|계획|방침)(?:이에요|입니다|이다)$/u.exec(s);
  if (plan) return noun(plan[1]!, ` ${plan[2]}`);
  const m = /^(.*?[가-힣]{2,})(?:했어요|했습니다|했다|해요|합니다|한다|됐어요|됐습니다|됐다|되었다|돼요|됩니다|된다)$/u.exec(s);
  if (m) {
    const n = noun(m[1]!);
    if (n) return n;
    if (/해요|합니다|하다$/.test(s) && NOT_NOUN.test(m[1]!) && /[가-힣]{2}$/.test(m[1]!)) return `${m[1]}함`;
    return null;
  }
  const v = VERB_END.exec(s);
  if (v && v[1]!.trim()) return dropParticle(`${v[1]!.trimEnd()} ${VERB_NOUN[v[2]!]}`);
  const l = LINK_END.exec(s);
  if (l) return dropParticle(`${l[1]} ${VERB_LINK[l[2]!]}`);
  const must = /^(.*?[가-힣]{2,})해야 (?:해요|합니다|한다)$/u.exec(s);
  if (must) return noun(must[1]!, ' 필요');
  // 확인할 것의 까닭('…반영되는지 봐요') → '…반영되는지 확인', 의견('…그칠 것으로 봐요') → '…그칠 것으로 전망'
  const see = /^(.*?지) (?:봐요|봅니다|본다|살펴요|살펴봐요|살펴봅니다|살핀다)$/u.exec(s);
  if (see) return `${see[1]} 확인`;
  const view = /^(.*?)(것으로|다고|라고) (?:봐요|봅니다|본다|보고 있어요|보고 있습니다|보고 있다)$/u.exec(s);
  if (view) return view[2] === '것으로' ? `${view[1]}것으로 전망` : `${view[1]}${view[2] === '다고' ? '다는' : '라는'} 시각`;
  const nope = /^(.*?)아니(?:에요|예요|ㅂ니다|다)$/u.exec(s.replace(/아닙니다$/, '아니ㅂ니다'));
  if (nope) return `${nope[1]}아님`;
  const not = /^(.*?[가-힣]{2,})하지 않았(?:어요|습니다|다)$/u.exec(s);
  if (not) return noun(not[1]!, ' 안 함');
  const was = /^(.*?[가-힣\d%A-Za-z])(?:이었|였)(?:어요|습니다|다)$/u.exec(s);
  if (was && !/(?:것|수|때문)$/.test(was[1]!)) return was[1]!;
  const cop = /^(.*?[가-힣\d%])(?:이에요|예요|입니다|이다)$/u.exec(s);
  if (cop && !/(?:것|수|때문)$/.test(cop[1]!) && !(s.endsWith('입니다') && I_STEM.test(cop[1]!))) return cop[1]!;
  // 지금 일 움직씨의 이름꼴: 커져요 → 커짐, 실려요 → 실림, 이어가요 → 이어감, 나와요 → 나옴, 힘을 줘요 → 힘 줌
  const now = /^(.*[가-힣])(?:(져요|집니다|진다)|(려요|립니다|린다)|(가요|갑니다|간다)|(와요|옵니다|온다)|(줘요|줍니다|준다))$/u.exec(s);
  if (now) {
    const n = now[2] ? '짐' : now[3] ? '림' : now[4] ? '감' : now[5] ? '옴' : '줌';
    return dropParticle(`${now[1]}${n}`);
  }
  // '-이다' 움직씨(모여요 → 모임, 보여요 → 보임, 높여요 → 높임)
  const yeo = /^(.*?(?:^|[\s])(?:[가-힣]*)(?:모|보|줄|높|늘|쌓|붙|섞|녹|낮|쏠|먹|움직))(?:여요|입니다|인다)$/u.exec(s);
  if (yeo) return dropParticle(`${yeo[1]}임`);
  // '-지 않았어요' → '-지 않음'
  const notYet = /^(.*?지) 않았(?:어요|습니다|다)$/u.exec(s);
  if (notYet) return `${notYet[1]} 않음`;
  // 받침 있는 그림씨·있다·없다(많아요 → 많음, 있어요 → 있음). 지난 일(ㅆ)·ㄹ 받침(늘어요)은 못 바꾼다
  const adj = /^(.*[가-힣])(어요|아요|습니다)$/u.exec(s);
  if (adj) {
    if (/(?:^|[\s가-힣])있$/.test(adj[1]!) && !/었$/.test(adj[1]!)) return `${adj[1]}음`;
    const j = jong(adj[1]!.at(-1)!);
    if (j > 0 && j !== 20 && j !== 8) return `${adj[1]}음`;
  }
  // 그 밖의 합쇼체 움직씨·그림씨(줄어듭니다 → 줄어듦, 오릅니다 → 오름, 큽니다 → 큼, 움직입니다 → 움직임). ㄹ이 빠졌는지 모르는 끝(팝니다·압니다)은 못 바꾼다
  const verb = /^(.*)([가-힣])니다$/u.exec(s);
  if (verb && jong(verb[2]!) === 17 && !/[합됩습팝압놉겁깁멉급]/.test(verb[2]!) && (verb[2] !== '입' || I_STEM.test(verb[1]!))) {
    return dropParticle(`${verb[1]}${verb[2] === '듭' ? '듦' : String.fromCharCode(verb[2]!.charCodeAt(0) - 1)}`);
  }
  return null;
}

/**
 * 정보 줄을 개조식으로(화면에 보낼 때, 지시문을 바꾸기 전에 저장한 글): 문장마다 briefEnd, 안 되면 plainEnd('~다'), 그것도 안 되면 그대로.
 * 한 줄(para 아님)은 여러 문장을 쉼표로 잇고 끝 마침표를 뗀다. 문단(para: 리포트 소개·갈래·결과의 뜻 같은 두세 줄)은 줄마다 마침표로 나눈다
 */
export function briefText(text: string, para = false): string {
  const parts = text.trim().split(/(?<=[.!?])\s+/).filter(Boolean);
  const out = parts
    .map((x, i) => {
      const b = briefEnd(x);
      if (b !== null) return para ? `${b}.` : i < parts.length - 1 ? `${b},` : b;
      return plainEnd(x) ?? x;
    })
    .join(' ');
  return para ? out : out.replace(/(?<=[가-힣])\.$/, '');
}

/**
 * 형광펜 구절이 있는 글을 개조식으로: 구절도 같은 꼴로 바꾸고, 바꾼 글에서 구절을 못 찾으면 글·구절을 그대로 둔다(형광펜이 사라지지 않게)
 */
export function briefMarked(text: string, mark: string | undefined, para = false): { text: string; mark?: string } {
  const t = briefText(text, para);
  if (!mark) return { text: t };
  const m = briefText(mark);
  if (t.includes(m)) return { text: t, mark: m };
  if (t.includes(mark)) return { text: t, mark };
  return { text, mark };
}

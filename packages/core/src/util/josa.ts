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

/**
 * 해요체·합쇼체로 끝난 한 문장을 평어로. 틀림없이 바꿀 수 있는 끝만 바꾼다:
 * 받침 뒤 '-어요/-아요/-습니다'(했어요 → 했다, 있어요 → 있다, 높아요 → 높다), '-이에요/-입니다'(→ 이다), 받침 없는 말 뒤 '-예요'(1위예요 → 1위다),
 * '-져요'(커져요 → 커진다), '-려요'(내려요 → 내린다), '-돼요'(→ 된다).
 * 그 밖의 해요체(해요·봐요·가요, '-워요'는 어려워요·배워요가 갈려 못 바꾼다)·물음은 바꾸지 못해 null. 존댓말 끝이 아니면 그대로
 */
export function plainEnd(sentence: string): string | null {
  const s = sentence.trim();
  const m = /^(.*?)(습니다|입니다|이에요|예요|어요|아요|져요|려요|돼요)([.!]?)$/u.exec(s);
  if (!m) return /(?:요|니다)[.!?]?$|[?？]$/.test(s) ? null : s;
  const head = m[1] ?? '';
  const end = m[2] ?? '';
  const dot = m[3] ?? '';
  const last = head.at(-1) ?? '';
  const j = last ? jong(last) : -1;
  let out: string | null = null;
  if (end === '어요' || end === '아요' || end === '습니다') out = j > 0 ? `${head}다` : null;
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

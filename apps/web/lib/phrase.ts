// 큰 제목 줄바꿈을 뜻 덩어리(구) 사이에서만(2026-12-10 사용자: '연준 0.25%p 인상, 오늘 / 밤 미국 물가가 남은 관문'을 보고
// '연준 .. 인상, 오늘 밤 / 미국 물가가 남은 관문 이런식으로 해야해'). 두 줄 길이를 고르게 맞추면(text-balance) '오늘 밤'처럼 붙은 말이 갈라졌다.
// 제목을 덩어리로 나눠 덩어리 안에서는 줄을 바꾸지 않고(components/ui/Phrases.tsx), 덩어리 사이 가운데 두 줄 길이가 고른 곳에서 끊는다(text-balance).
//
// 덩어리 가르기(사전 없이 끝 글자로): 낱말 뒤에서 끊어도 되는 곳은
// - 쉼표·말줄임표로 끝날 때('인상,' '붕괴…')
// - 때를 나타내는 말이 끝날 때('오늘 밤' 뒤, '내년' 뒤). '오늘'+'밤'처럼 때 말끼리는 붙인다
// - 조사·어미로 끝날 때('물가가' '만에' '최대인데' '업종엔'). '관문은'처럼 세 글자 넘는 말 끝의 은·는은 주제 조사로 보고, 뒤가 때 말일 때만 끊는다
// 그 밖(이름·숫자·꾸미는 말: '미국' '0.25%p' '남은' '내릴')은 뒤 낱말에 붙인다

const TIME_HEAD = /^(오늘|내일|어제|모레|이번|다음|지난|올해|내년|작년|이달|새해|연말|연초|주말|당분간)$/;
const TIME_TAIL = /^(밤|아침|새벽|저녁|오전|오후|낮|주|주말|달|해|분기|중|말|초)$/;
/** 끊어도 되는 끝(조사·어미) */
const END = /(이|가|을|를|에|에서|에선|엔|로|으로|와|과|도|만|까지|부터|보다|처럼|에게|한테|께|이나|며|고|서|면|데|지만|요|다|죠|니|게|지)$/;

const bare = (w: string) => w.replace(/[,，…·.]+$/, "");

/** 이 낱말 뒤에서 줄을 바꿔도 되는지(next: 다음 낱말) */
function breakAfter(word: string, next: string): boolean {
  if (/[,，…]$/.test(word)) return true;
  const w = bare(word);
  const n = bare(next);
  if (TIME_HEAD.test(w)) return !TIME_TAIL.test(n);
  if (TIME_TAIL.test(w)) return true;
  // 숫자 뒤 만·억·조('5만 달러')는 조사가 아니라 수
  if (/\d[만억조천]$/.test(w)) return false;
  // 은·는: 두 글자면 꾸미는 말('남은' '높은' '오는'), 더 길면 주제 조사('관문은' '소비는'). 주제는 뒤 서술과 붙이고('소비는 뒷걸음'),
  // 뒤가 때 말일 때만 끊는다('남은 관문은 / 오늘 밤')
  if (/[은는]$/.test(w)) return w.length > 2 && TIME_HEAD.test(n);
  return END.test(w);
}

/** 덩어리 하나와 그 앞 구분(띄어쓰기 ' ', 말줄임표 뒤처럼 붙어 있으면 '') */
export interface Phrase {
  sep: "" | " ";
  text: string;
}

/** 제목을 뜻 덩어리로. 띄어쓰기는 덩어리 안팎 그대로 */
export function phrases(text: string): Phrase[] {
  // 낱말(띄어쓰기로)과 '…' 뒤(붙어 있어도 끊어도 된다)
  const words: { sep: "" | " "; w: string }[] = [];
  for (const [i, word] of text.trim().split(/\s+/).entries()) {
    if (!word) continue;
    word.split(/(?<=…)(?=.)/u).forEach((part, j) => words.push({ sep: i === 0 && j === 0 ? "" : j === 0 ? " " : "", w: part }));
  }
  const out: Phrase[] = [];
  words.forEach(({ sep, w }, i) => {
    const prev = words[i - 1];
    if (!prev || breakAfter(prev.w, w)) out.push({ sep, text: w });
    else out[out.length - 1]!.text += `${sep}${w}`;
  });
  return out;
}

/** 덩어리 폭 어림(한글 한 자 = 1): 한 줄에 다 못 들어갈 만큼 길면 덩어리 안에서도 줄을 바꾸게 둔다 */
export function phraseWidth(text: string): number {
  let n = 0;
  for (const ch of text) n += /\s/.test(ch) ? 0.3 : /[ㄱ-힣一-鿿]/.test(ch) ? 1 : 0.55;
  return n;
}

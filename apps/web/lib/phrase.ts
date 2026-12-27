// 큰 제목 줄바꿈을 뜻 덩어리(구) 사이에서만(2026-12-10 사용자: '연준 0.25%p 인상, 오늘 / 밤 미국 물가가 남은 관문'을 보고
// '연준 .. 인상, 오늘 밤 / 미국 물가가 남은 관문 이런식으로 해야해'). 두 줄 길이를 고르게 맞추면(text-balance) '오늘 밤'처럼 붙은 말이 갈라졌다.
// 제목을 덩어리로 나눠 덩어리 안에서는 줄을 바꾸지 않고(components/ui/Phrases.tsx), 덩어리 사이 가운데 두 줄 길이가 고른 곳에서 끊는다(text-balance).
//
// 덩어리 가르기(사전 없이 끝 글자로): 낱말 뒤에서 끊어도 되는 곳은
// - 쉼표·말줄임표로 끝날 때('인상,' '붕괴…')
// - 때를 나타내는 말이 끝날 때('오늘 밤' 뒤, '내년' 뒤). '오늘'+'밤'처럼 때 말끼리는 붙인다
// - 조사·어미로 끝날 때('물가가' '만에' '최대인데' '업종엔'). '관문은'처럼 세 글자 넘는 말 끝의 은·는은 주제 조사로 보고, 뒤가 때 말일 때만 끊는다
// 그 밖(이름·숫자·꾸미는 말: '미국' '0.25%p' '남은' '내릴')은 뒤 낱말에 붙인다
// 마디 끝의 짧은 서술 낱말('축소,' '약화' '찬바람')은 앞 낱말과 붙인다(2026-12-25 사용자: '국민연금 운용폭 ±4%p로 / 축소, / 국내 증시 수급 완충 약화'를 보고
// '줄바꿈도 잘 맞춰봐'): '±4%p로' 뒤에서 끊을 수 있어 '축소,'만 한 줄에 남았다. 붙여서 덩어리가 한 줄보다 길어지면 그 안에서 한 번 더 고르게 나눈다(segments)

const TIME_HEAD = /^(오늘|내일|어제|모레|이번|다음|지난|올해|내년|작년|이달|새해|연말|연초|주말|당분간)$/;
const TIME_TAIL = /^(밤|아침|새벽|저녁|오전|오후|낮|주|주말|달|해|분기|중|말|초)$/;
/** 끊어도 되는 끝(조사·어미) */
const END = /(이|가|을|를|에|에서|에선|엔|로|으로|와|과|도|만|까지|부터|보다|처럼|에게|한테|께|이나|며|고|서|면|데|지만|요|다|죠|니|게|지)$/;

/** 앞 낱말에 기대는 한 글자 말('우려 속' '급락 뒤'): 줄 첫머리에 혼자 오지 않게(2026-12-27 '반도체 규제 우려 / 속 새해 증시') */
const LEAN = /^(속|뒤|앞|후|전|중|내|외|간)$/;

/** 두 글자면 조사가 아니라 이름의 끝으로 보는 글자 */
const NOUN2_END = /[도가고서지게며데니과만요다면]$/;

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
  // 두 글자 낱말 끝의 도·가·요·지·과…는 조사보다 이름(철도·유가·수요·유지·효과)일 때가 많다(2026-12-25 '철도 / 지하화 792만㎡ 계획,')
  if (/^[ㄱ-힣]{2}$/.test(w) && NOUN2_END.test(w)) return false;
  return END.test(w);
}

/** 마디 끝(쉼표·말줄임표로 끝나거나 제목 끝)의 짧은 서술 낱말(한글 세 자 안쪽): 혼자 한 줄에 남지 않게 앞 낱말에 붙인다 */
function shortTail(word: string, last: boolean): boolean {
  if (!last && !/[,，…]$/.test(word)) return false;
  return /^[ㄱ-힣]{1,3}$/.test(bare(word));
}

/**
 * 덩어리가 짧은 조사 낱말 하나뿐인지(한글 세 자 안쪽, 조사로 끝남, 때 말 아님): 그러면 뒤 낱말과 붙인다. 2026-12-26 '돌파 뒤 후퇴, 해킹에 / 상승폭 반납'처럼
 * 마디 첫머리의 '해킹에'가 줄 끝에 혼자 남아 앞 마디에 붙은 말처럼 읽혔다(사용자 '문맥이 어색하잖아')
 */
function loneShort(text: string): boolean {
  if (text.includes(" ") || /[,，…]$/.test(text)) return false;
  const w = bare(text);
  return /^[ㄱ-힣]{1,3}$/.test(w) && !TIME_HEAD.test(w) && !TIME_TAIL.test(w) && END.test(w);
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
    // 짧은 서술 낱말은 앞 낱말에 붙인다(앞이 쉼표·말줄임표로 끝났으면 그대로 끊는다)
    const tail = !!prev && sep === " " && !/[,，…]$/.test(prev.w) && shortTail(w, i === words.length - 1);
    // 앞 덩어리가 짧은 조사 낱말 하나뿐이면('해킹에') 이 낱말과 붙인다
    const lone = !!prev && sep === " " && loneShort(out[out.length - 1]!.text);
    if (!prev || (!tail && !lone && breakAfter(prev.w, w))) out.push({ sep, text: w });
    else out[out.length - 1]!.text += `${sep}${w}`;
  });
  return out;
}

/**
 * 한 줄에 다 못 들어갈 만큼 긴 덩어리(폭 max 넘게)를 띄어쓰기에서 한 번 더 나눈다: 두 쪽 폭이 가장 고른 자리, 넘으면 그 쪽을 다시.
 * 끝의 짧은 서술 낱말 앞('±4%p로 / 축소,')과 '오늘 / 밤' 사이에서는 나누지 않고, 수 낱말 뒤('13일 / 연속')·한 쪽이 너무 짧은 자리는 다른 데가 없을 때만. 나눌 곳이 없으면 통째로
 * ('국민연금 운용폭 ±4%p로 축소,' → '국민연금 운용폭' + '±4%p로 축소,')
 */
export function segments(text: string, max: number): string[] {
  if (phraseWidth(text) <= max) return [text];
  const words = text.split(" ");
  let best = -1;
  let bestCost = Infinity;
  for (let i = 1; i < words.length; i++) {
    const before = words[i - 1]!;
    const after = words[i]!;
    if (i === words.length - 1 && shortTail(after, true)) continue;
    if (TIME_HEAD.test(bare(before)) && TIME_TAIL.test(bare(after))) continue;
    if (LEAN.test(bare(after))) continue;
    const left = phraseWidth(words.slice(0, i).join(" "));
    const right = phraseWidth(words.slice(i).join(" "));
    // 고를수록(두 쪽 중 긴 쪽이 짧을수록) 좋고, 한 쪽이 너무 짧거나('저PBR / …') 수 낱말 뒤('1330곳 / 기준')면 덜 좋다(다른 데가 없을 때만)
    const cost = Math.max(left, right) + (Math.min(left, right) <= 3 ? 5 : 0) + (/^[\d±+\-−.]/.test(before) && !END.test(bare(before)) ? 2 : 0) - (LEAN.test(bare(before)) ? 2 : 0);
    if (cost < bestCost) {
      best = i;
      bestCost = cost;
    }
  }
  if (best < 0) return [text];
  return [...segments(words.slice(0, best).join(" "), max), ...segments(words.slice(best).join(" "), max)];
}

/** 덩어리 폭 어림(한글 한 자 = 1): 한 줄에 다 못 들어갈 만큼 길면 덩어리 안에서도 줄을 바꾸게 둔다 */
export function phraseWidth(text: string): number {
  let n = 0;
  for (const ch of text) n += /\s/.test(ch) ? 0.3 : /[ㄱ-힣一-鿿]/.test(ch) ? 1 : 0.55;
  return n;
}

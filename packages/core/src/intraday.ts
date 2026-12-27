// 장중 등락을 종가처럼 쓴 글 고치기(2026-12-27, 12-19 오전 예행연습). 소식은 '마이크론이 장중 10% 넘게 하락'인데 이슈 제목은 '마이크론 10% 넘게 하락'이었다.
// 장중 값은 마감까지 줄거나 뒤집히는 일이 잦다(12-22 앤트로픽 장중 −11.9%, 종가 −4.2%). 소식이 그 등락률을 늘 '장중'이라고 말할 때만 '장중'을 넣는다. 순수 함수

const UP = '상승|급등|폭등|껑충|올라|올랐|오른|오르|뛰|뛴|치솟|강세|반등';
const DOWN = '하락|급락|폭락|추락|내려|내렸|내린|내리|떨어|빠졌|빠진|밀려|밀렸|약세';
const MOVED = (dir: string) => new RegExp(`(?<![\\d.,])(\\d+(?:\\.\\d+)?)\\s?%(?!\\s?(?:p|포인트))(?:대|\\s?(?:넘게|가까이|이상|안팎|가량))?(?:까지)?\\s?(?:${dir})`, 'g');
/** 장중이거나 이미 때를 밝힌 말 */
const INTRADAY = /장중|한때|장\s?초반|개장|출발|프리마켓|시간\s?외|선물/;
const SETTLED = /마감|종가|장을?\s?마|거래를\s?마/;

const clauseAt = (s: string, at: number) => {
  const from = Math.max(...[...s.slice(0, at).matchAll(/[.!?]\s|\n|,\s|·|…/g)].map((m) => m.index + m[0].length), 0);
  const rest = s.slice(at).search(/[.!?](?:\s|$)|\n|,\s|·|…/);
  return s.slice(from, rest < 0 ? s.length : at + rest);
};

/** 소식이 장중 값이라고만 말한 등락률에 '장중'이 빠졌으면 넣는다 */
export function withIntraday(text: string, source: string): string {
  if (!text.includes('%') || !/장중|한때/.test(source)) return text;
  let out = text;
  for (const dir of [UP, DOWN]) {
    const said = [...source.matchAll(MOVED(dir))].map((m) => ({ n: Number(m[1]), clause: clauseAt(source, m.index) }));
    for (const m of [...out.matchAll(MOVED(dir))].reverse()) {
      const same = said.filter((x) => x.n === Number(m[1]));
      const here = clauseAt(out, m.index);
      if (!same.length || !same.every((x) => /장중|한때/.test(x.clause) && !SETTLED.test(x.clause)) || INTRADAY.test(here) || SETTLED.test(here)) continue;
      out = `${out.slice(0, m.index)}장중 ${out.slice(m.index)}`;
    }
  }
  return out;
}

/**
 * 그해 말 금리 전망을 '장기 금리 전망'이라 부른 것(12-14 출근길 연습 '장기 금리 전망 중앙값은 4.6%'. 소식은 '2027년 말 기준금리 전망 중앙값').
 * 장기 금리는 10년물 국채 금리로 들린다. 소식이 장기라는 말을 안 쓰고 해를 하나만 밝혔을 때 그 해로 바꾼다
 */
export function withOutlookYear(text: string, source: string): string {
  if (!/장기\s?(?:기준\s?)?금리\s?전망/.test(text) || /장기\s?(?:기준\s?)?(?:금리|전망)|중장기/.test(source)) return text;
  const years = new Set([...source.matchAll(/(20\d\d)년\s?말\s?(?:기준\s?금리|금리|정책\s?금리)/g)].map((m) => m[1]!));
  return years.size === 1 ? text.replace(/장기\s?(?:기준\s?)?금리\s?전망/g, `${[...years][0]}년 말 금리 전망`) : text;
}

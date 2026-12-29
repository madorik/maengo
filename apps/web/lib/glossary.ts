// 낯선 말 풀이 칩(2026-11-28 사용자: 정리한 할 일 다 해). 이슈 분석에 나온 경제 말 가운데 출퇴근 직장인에게 낯설 만한 것을 골라
// '증안펀드가 뭐야?' 칩으로 맹고 AI에 바로 묻는다. 칩을 고르는 데는 AI를 부르지 않고(이 목록), 누를 때만 맹고 AI가 답한다.
// '관세·환율·ETF'처럼 누구나 아는 말은 넣지 않는다

/** [화면에 보일 말, 글에서 찾는 말(없으면 화면 말 그대로)] */
const TERMS: [string, RegExp?][] = [
  ["사이드카"],
  ["서킷브레이커"],
  ["증안펀드", /증안펀드|증권시장안정펀드/],
  ["공매도"],
  ["밸류업"],
  ["자사주 소각", /자사주\s?소각/],
  ["주주환원"],
  ["반대매매"],
  ["숏커버링", /숏\s?커버링/],
  ["블록딜"],
  ["오버행"],
  ["공개매수"],
  ["배당락"],
  ["물적분할"],
  ["유상증자"],
  ["수요예측"],
  ["레버리지 ETF", /레버리지\s?ETF/],
  ["PER", /(?<![A-Za-z])PER(?![A-Za-z])/],
  ["PBR", /(?<![A-Za-z])PBR(?![A-Za-z])/],
  ["신용등급"],
  ["신용스프레드", /신용\s?스프레드/],
  ["장단기 금리차", /장단기\s?금리\s?차|금리\s?역전/],
  ["양적긴축", /양적\s?긴축/],
  ["양적완화", /양적\s?완화/],
  ["점도표"],
  ["FOMC", /(?<![A-Za-z])FOMC(?![A-Za-z])/],
  ["비농업 고용", /비농업/],
  ["CPI", /(?<![A-Za-z])CPI(?![A-Za-z])/],
  ["PCE", /(?<![A-Za-z])PCE(?![A-Za-z])/],
  ["PMI", /(?<![A-Za-z])PMI(?![A-Za-z])/],
  ["경상수지"],
  ["엔캐리 트레이드", /엔\s?캐리/],
  ["환헤지"],
  ["스테이블코인"],
  ["디레버리징"],
  ["리츠", /리츠(?!\s?칼튼)/],
  ["PF 대출", /(?<![A-Za-z])PF(?![A-Za-z])/],
  ["브릿지론"],
  ["매입확약"],
  ["DSR", /(?<![A-Za-z])DSR(?![A-Za-z])/],
  ["LTV", /(?<![A-Za-z])LTV(?![A-Za-z])/],
  ["역전세"],
  ["분양가 상한제", /분양가\s?상한제/],
  ["HBM", /(?<![A-Za-z])HBM(?![A-Za-z])/],
  ["파운드리"],
  ["가산금리"],
  ["코픽스", /코픽스|COFIX/],
  ["예대마진"],
  ["대손충당금"],
  ["FDS", /(?<![A-Za-z])FDS(?![A-Za-z])/],
  ["랜섬웨어"],
  ["제로데이"],
  ["상호관세"],
  ["무역법 301조", /301조/],
  ["세이프가드"],
];

/** 글에 나온 낯선 말, 앞에 나온 차례로 limit개까지 */
export function termsIn(text: string, limit = 2): string[] {
  return TERMS.map(([word, re]) => ({ word, at: re ? text.search(re) : text.indexOf(word) }))
    .filter((t) => t.at >= 0)
    .sort((a, b) => a.at - b.at)
    .map((t) => t.word)
    .slice(0, limit);
}

/** 영문 글자 소리에 받침이 있는지(엘·엠·엔·알) */
const LATIN_BATCHIM = new Set(["L", "M", "N", "R"]);

/** 말 끝에 받침이 있으면 '이', 없으면 '가'(한글은 받침, 영문 약자는 마지막 글자 소리, 숫자 등은 '가') */
export function subjectParticle(word: string): "이" | "가" {
  const last = word.trim().at(-1) ?? "";
  const code = last.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 ? "이" : "가";
  if (/[A-Za-z]/.test(last)) return LATIN_BATCHIM.has(last.toUpperCase()) ? "이" : "가";
  return "가";
}

/** 칩 글(흐름 추천 질문처럼 반말): '증안펀드가 뭐야?', 'DSR이 뭐야?' */
export const termQuestion = (word: string) => `${word}${subjectParticle(word)} 뭐야?`;

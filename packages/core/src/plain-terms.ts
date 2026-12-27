// 소식을 이슈 분석·원고에 넘기기 전, 요약해 저장하기 전에 어려운 표기를 누구나 읽는 말로 바꾼다(2026-12-27 평일 예행연습).
// '미 10년물 금리 주간 5.25bp 상승'이 큰 제목·알림·앵커 원고까지 그대로 갔다(소리로는 '오 점 이오 베이시스포인트'). 다른 자리의 금리는 모두 %p라 섞이기도 했다.
// 글을 만든 뒤에 바꾸면 '소식에 없는 숫자'로 걸리니 재료에서 먼저 바꾼다. 순수 함수

import { koreanDates } from './issue-watch';
import { tidyAmount } from './util/amount';

/** 'Nbp'를 '0.0N%p'로(0.01%포인트 = 1bp). 소수 둘째 자리까지, 0.5bp 미만만 셋째 자리까지. 바로 앞에 이미 %p 값이 있으면 괄호째 뺀다 */
export function plainBp(text: string): string {
  if (!/\d\s?(?:bp|베이시스)/i.test(text)) return text;
  return text
    // '25~50bp'·'+3~+5bp'는 앞 숫자도 같이 바꾼다(앞만 남아 '25~0.5%p'가 됐다, 2026-12-27 검토). '3bp(0.03%p)'는 괄호를 뺀다
    .replace(/(\d+(?:\.\d+)?)\s?([~∼～])\s?([+\-−]?)(\d+(?:\.\d+)?)\s?(?:bps?(?![a-z])|베이시스\s?포인트)/gi, (_m, a: string, mid: string, sign: string, b: string) => `${pctPoint(a).slice(0, -2)}${mid}${sign}${pctPoint(b)}`)
    .replace(/(\d\s?(?:bps?|베이시스\s?포인트))\s?\(\s?[+\-−]?0?\.\d+\s?%\s?(?:p|포인트)\s?\)/gi, '$1')
    .replace(/(%\s?(?:p|포인트))\s?\(\s?[+\-−]?\d+(?:\.\d+)?\s?(?:bps?|베이시스\s?포인트)\s?\)/gi, '$1')
    .replace(/\(\s?([+\-−]?)(\d+(?:\.\d+)?)\s?(?:bps?|베이시스\s?포인트)\s?=\s?0\.\d+%\s?(?:p|포인트)\s?\)/gi, (_m, sign: string, n: string) => `(${sign}${pctPoint(n)})`)
    .replace(/(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s?(?:bps?(?![a-z])|베이시스\s?포인트)/gi, (_m, whole: string, frac?: string) => pctPoint(`${whole.replace(/,/g, '')}${frac ?? ''}`));
}

function pctPoint(bp: string): string {
  const v = Number(bp) / 100;
  // 25bp는 '0.25%p', 100bp는 '1%p', 5.25bp는 '0.05%p'
  const digits = v < 0.005 ? 3 : 2;
  return `${Number(v.toFixed(digits))}%p`;
}

/**
 * 흐름이 끝났다는 뜻의 '연속 상승 마감'을 '연속 상승 끝'으로. '나스닥 1.08% 하락하며 뉴욕증시 나흘 연속 상승 마감'은 올라서 마감했다는 말로 읽혀
 * 12-23 출근길 연습에서 검수가 모순이라고 짚었다. 한 주어를 이어 말할 때만('하락하며·하락해' 바로 뒤, 사이에 다른 주어의 조사가 없을 때)
 */
export function streakEnd(text: string): string {
  return text
    .replace(/((?:하락|급락)(?:하며|하면서|해|으로)\s(?:[가-힣A-Za-z&]+(?<![은는이가도])\s)?\S{1,4}\s?연속\s?상승)세?\s?마감/g, '$1 끝')
    .replace(/((?:상승|급등|반등)(?:하며|하면서|해|으로)\s(?:[가-힣A-Za-z&]+(?<![은는이가도])\s)?\S{1,4}\s?연속\s?하락)세?\s?마감/g, '$1 끝');
}

/** 소식 하나를 재료로 쓰기 전에: 공식 발표 날짜는 한국 날짜로, bp는 %p로, 금액 표기는 하나로(제목만 '2조1409억 원'으로 남던 것, 2026-12-27) */
export function plainItem<T extends { title: string; short: string; body: string[] }>(item: T, base: string): T {
  const d = koreanDates(item, base);
  const f = (s: string) => streakEnd(tidyAmount(plainBp(s)));
  return { ...d, title: f(d.title), short: f(d.short), body: d.body.map(f) };
}

// 결과에 '예상보다' 한마디(2026-12-09 사용자: Premium 혜택 검토 → '너무 전문가스럽게 갈 건 아니라서, 사람들은 핵심만 알고 싶어하잖아' → ''예상보다' 한마디로 가자').
// 전문가들은 경제 일정을 '시장 예상 대비 결과'로 보지만, 화면·음성엔 예상치 표·확률 % 없이 한마디만 옮긴다. 고른 문구(같은 날):
//   ① 일정 화면(Free도): '시장 예상은 2.8%로 동결이에요'(결과가 나온 뒤엔 '…였어요') — expectLine
//   ② 결과 한 줄(Premium): '예상대로'·'예상보다 높게(많이)'·'예상보다 낮게(적게)'·'예상과 달리' — CALL_LEAD, 알림 한마디와 방향이 맞아야 한다(cleanCall)
//   ③ Premium 알림: 제목 '{일정}, 예상보다 높게 나왔어요', 본문은 뜻 한 줄 — core/result resultPushTitle·resultPushBody
//   ④ Free 종: '시장 예상은 2.8%였어요. 실제는 Premium에서 볼 수 있어요' — core/result resultFreeBody
//   ⑤ 앵커: '시장 예상보다 높게 나왔습니다' — core/briefing-script
// 시장 예상은 이번 주 리포트(outlook)·딥리서치(deep, 일정 전날 저녁에 다시 만든다)가 기사에서 뽑고, 결과 알림 AI가 결과 기사로 한 번 더 본다.
// 이 파일은 outlook·deep·result 모두가 쓰므로 그 셋을 들이지 않는다(서로 부르는 고리가 생기지 않게).

import { hasBatchim } from './util/josa';

/** 시장 예상 값의 길이('2.8%로 동결', '5만 명', '8만 8,000~9만 3,000명') */
const EXPECT_MAX = 18;
/**
 * 값이 아니라 문장이나 이름을 쓴 것('시장은 …로 봐요', '시장 예상', '…전망'), 물음·느낌표, 값을 여럿 늘어놓은 것('−0.02%, +0.23%', '2.8%·3.0%').
 * 2026-12-09 시험: 미국 CPI 딥리서치가 전체·근원 전월 대비 두 값을 늘어놓았다(사람들은 핵심 하나만)
 */
const NOT_VALUE = /예상|전망|시장|컨센서스|[?？!！。]|[요다]\.?$|,\s|[·/|]/;

/**
 * 시장 예상 값 하나를 다듬는다. 값만 2~18자, 숫자는 받은 자료에 있는 것만(numbersFine). 아니면 undefined(그 줄을 보이지 않는다)
 */
export function cleanExpect(v: unknown, numbersFine: (s: string) => boolean): string | undefined {
  const s = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().replace(/[.,]$/, '') : '';
  if (s.length < 2 || s.length > EXPECT_MAX || NOT_VALUE.test(s) || !numbersFine(s)) return undefined;
  // 만·억·조 뒤는 띄운다('8만6천 명' → '8만 6천 명', 숫자 표기 하나로 2026-12-04)
  return s.replace(/(\d)([조억만])(?=\d)/g, '$1$2 ');
}

/** 받침에 따라 '이에요/예요'(지난 일이면 '이었어요/였어요'). '%'는 '퍼센트', '%p'는 '포인트'로 읽어 받침이 없다 */
const copula = (w: string, past: boolean) => (hasBatchim(w) ? (past ? '이었어요' : '이에요') : past ? '였어요' : '예요');

/**
 * 결과가 나온 뒤 보여 줄 시장 예상: 결과가 견준 값(result.expected) 먼저, 없으면 일정에 적어 둔 값.
 * 일정에 값이 있으면 결과도 그 값을 그대로 쓴다(2026-12-09 사용자 'B', core/result cleanResult). 기사 값은 일정에 값이 없을 때만 들어와,
 * 일정 카드·딥리서치·Free 종·한마디('예상보다 높게')가 한 값으로 말한다
 */
export const shownExpect = (e: { expect?: string }, r?: { expected?: string }): string | undefined => r?.expected ?? e.expect;

/** ① '시장 예상은 2.8%로 동결이에요'. 결과가 나온 뒤(past)엔 '시장 예상은 2.8%로 동결이었어요' */
export function expectLine(expect: string, past = false): string {
  return `시장 예상은 ${expect}${copula(expect, past)}`;
}

/**
 * 숫자 칸 가운데 이 일정의 시장 예상 칸('시장 예상', '시장 예상 금리', '예상 인상폭', '컨센서스'). ① 줄이 있으면 화면에서 뺀다(같은 말을 두 번, 값이 달라 엇갈리기도).
 * 다른 일정의 예상('11월 CPI 예상', FOMC 딥리서치)이나 전망('실업률 전망')은 남긴다(2026-12-09 운영 딥리서치 칸 이름으로 확인)
 */
const EXPECT_FIGURE = /시장\s?예상|컨센서스|^예상|^전망치/;
export const isExpectFigure = (label: string): boolean => EXPECT_FIGURE.test(label.trim());

/** ② 결과 한마디의 앞머리(이 말로 시작해야 한다) */
export const CALL_LEAD = /^(예상대로|예상보다 (?:높게|많이|낮게|적게|크게|작게)|예상과 달리)(?=\s)/;

/** 결과 한 줄 안의 한마디 말(어느 것이든) */
const LEAD_IN = /예상대로|예상보다 (?:높게|많이|낮게|적게|크게|작게)|예상과 달리/g;

/** 한마디 말의 갈래: 예상대로(same), 예상보다 위(up)·아래(down), 예상과 달리(unlike) */
function leadKind(lead: string): 'same' | 'up' | 'down' | 'unlike' {
  if (lead === '예상대로') return 'same';
  if (lead === '예상과 달리') return 'unlike';
  return /높게|많이|크게/.test(lead) ? 'up' : 'down';
}

/**
 * 결과 한마디('예상대로 동결됐어요', '예상보다 높게 나왔어요')를 다듬는다. 8~18자 해요체, CALL_LEAD로 시작하고, 결과 한 줄(②)의 한마디 말과 방향이 맞을 때만.
 * 같은 말이 아니어도 된다(2026-12-09 시험: 한마디 '예상과 달리 줄었어요', 결과 한 줄 '…줄어 예상보다 낮게 나왔어요'). 다만 '예상대로'와 '예상보다·예상과 달리'는 섞이지 않고,
 * '예상보다 높게'와 '예상보다 낮게'도 섞이지 않는다. fine은 권유·자료에 없는 숫자 검사. 아니면 undefined(알림 제목은 예전처럼 '…, 결과 나왔어요')
 */
export function cleanCall(v: unknown, headline: string, fine: (s: string) => boolean = () => true): string | undefined {
  const s = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().replace(/[.。]$/, '') : '';
  const lead = CALL_LEAD.exec(s)?.[1];
  if (!lead || s.length < 8 || s.length > 18 || !/요$/.test(s) || !fine(s)) return undefined;
  const kinds = new Set([...headline.matchAll(LEAD_IN)].map((m) => leadKind(m[0])));
  if (!kinds.size) return undefined;
  const k = leadKind(lead);
  const agrees =
    k === 'same' ? kinds.size === 1 && kinds.has('same') : !kinds.has('same') && !(k === 'up' && kinds.has('down')) && !(k === 'down' && kinds.has('up'));
  return agrees ? s : undefined;
}

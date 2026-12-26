// 결과에 '예상보다' 한마디(2026-12-09 사용자: Premium 혜택 검토 → '너무 전문가스럽게 갈 건 아니라서, 사람들은 핵심만 알고 싶어하잖아' → ''예상보다' 한마디로 가자').
// 전문가들은 경제 일정을 '시장 예상 대비 결과'로 보지만, 화면·음성엔 예상치 표·확률 % 없이 한마디만 옮긴다. 고른 문구(같은 날):
//   ① 일정 화면(Free도): '시장 예상 2.8%로 동결'(2026-12-19부터 개조식, 전엔 '시장 예상은 2.8%로 동결이에요') — expectLine
//   ② 결과 한 줄(Premium): '예상대로'·'예상보다 높게(많이)'·'예상보다 낮게(적게)'·'예상과 달리' — CALL_LEAD, 알림 한마디와 방향이 맞아야 한다(cleanCall)
//   ③ Premium 알림: 제목 '{일정}, 예상보다 높게 나왔어요', 본문은 뜻 한 줄 — core/result resultPushTitle·resultPushBody
//   ④ Free 종: 2026-12-09~12-25 '시장 예상은 2.8%, 예상대로였는지는 Premium에서 확인'(읽은 사람 0이라 12-25에 뺌)
//   ⑤ 앵커: '시장 예상보다 높게 나왔습니다' — core/briefing-script
// 시장 예상은 이번 주 리포트(outlook)·딥리서치(deep, 일정 전날 저녁에 다시 만든다)가 기사에서 뽑고, 결과 알림 AI가 결과 기사로 한 번 더 본다.
// 2026-12-24 사용자 '예상치에 기준이랑 직전 값 붙이는 것도 해줘': 변화율 예상엔 비교 기준을 늘 앞에('전년 대비 2.8% 상승'), 옆에 직전 값('· 직전 2.7%').
//   직전 값은 미국 지표면 FRED로 코드가 계산하고(core/expect-prev), 아니면 AI가 기사에서 뽑은 값(숫자 검사). 기준을 모르는 예상엔 직전 값을 기준과 함께('직전 전월 대비 0.1% 상승').
// 이 파일은 outlook·deep·result 모두가 쓰므로 그 셋을 들이지 않는다(서로 부르는 고리가 생기지 않게).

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
  // '전월 대비 0.0% 증가'는 늘지도 줄지도 않은 것(2026-12-26 소매판매)
  return s.replace(/(\d)([조억만])(?=\d)/g, '$1$2 ').replace(/((?:^|\s)[−-]?0(?:\.0+)?%)\s?(?:증가|감소|상승|하락)$/, '$1');
}

/**
 * 서로 다른 지표·회사 둘 이상을 한 일정으로 묶었는지(일정 이름은 첫 쉼표 앞, '미국 GDP·PCE', '삼성전자·SK하이닉스 실적'): 시장 예상 한 값으로 견줄 수 없다.
 * 2026-12-25 점검: 'GDP·PCE' 일정의 예상이 '0.0%'로 들어가 Free 34명 종에 '시장 예상은 0.0%'가 나갔다. '한·미'·'미·중'처럼 한 글자씩 묶은 나라 이름은 한 일정이다
 */
export function combinedEvent(title: string): boolean {
  const name = title.split(/[,，]/)[0]!.replace(/(^|[^가-힣])[가-힣][·ㆍ・][가-힣](?=[^가-힣]|$)/g, '$1');
  return /[·ㆍ・]/.test(name);
}

/**
 * 결과가 나온 뒤 보여 줄 시장 예상: 결과가 견준 값(result.expected) 먼저, 없으면 일정에 적어 둔 값.
 * 일정에 값이 있으면 결과도 그 값을 그대로 쓴다(2026-12-09 사용자 'B', core/result cleanResult). 기사 값은 일정에 값이 없을 때만 들어와,
 * 일정 카드·딥리서치·Free 종·한마디('예상보다 높게')가 한 값으로 말한다
 */
export const shownExpect = (e: { title?: string; expect?: string }, r?: { expected?: string }): string | undefined =>
  // 지표 둘을 묶은 일정은 저장된 값도 보이지 않는다(2026-12-26 점검: 막기 전에 만든 12-21 주 'GDP·PCE'가 '실제 4.3%, 시장 예상 0.0%'로 나란히 보였다)
  e.title && combinedEvent(e.title) ? undefined : (r?.expected ?? e.expect);

/**
 * 보여 줄 시장 예상 옆의 직전 값: 결과가 일정과 같은 예상 값으로 견줬으면 일정의 직전 값, 결과가 기사에서 따로 찾은 예상이면 결과의 직전 값(2026-12-24)
 */
export const shownPrev = (e: { title?: string; expect?: string; expectPrev?: string }, r?: { expected?: string; expectedPrev?: string }): string | undefined =>
  e.title && combinedEvent(e.title) ? undefined : r?.expected && r.expected !== e.expect ? r.expectedPrev : e.expectPrev;

/** 직전 값의 길이('2.7%', '11만 9,000명', '3.75~4.00%', '전월 대비 0.1% 상승') */
const PREV_MAX = 16;
const NOT_PREV = /예상|전망|시장|컨센서스|직전|[?？!！。]|[요다]\.?$|,\s|[·/|]/;

/**
 * AI가 기사에서 뽑은 직전 값을 다듬는다. 숫자가 든 1~16자 값 하나, 숫자는 받은 자료에 있는 것만(numbersFine). 아니면 undefined(직전 값 없이 보인다)
 */
export function cleanPrev(v: unknown, numbersFine: (s: string) => boolean): string | undefined {
  const s = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().replace(/[.,]$/, '') : '';
  if (s.length < 1 || s.length > PREV_MAX || !/\d/.test(s) || NOT_PREV.test(s) || !numbersFine(s)) return undefined;
  return s.replace(/(\d)([조억만])(?=\d)/g, '$1$2 ');
}

/** 시장 예상 프롬프트 규칙(리포트·딥리서치·결과가 같이 쓴다): 변화율이면 비교 기준을 늘 앞에 */
export const EXPECT_BASIS_RULE =
  "값은 하나만: 여러 값(전체·근원, 전월 대비·전년 대비)이 있으면 기사가 앞세운 대표 값 하나(물가는 전년 대비 상승률). 변화율이면 무엇과 견줬는지를 늘 값 앞에 붙인다('전년 대비 2.8% 상승', '근원 전월 대비 0.2% 상승', '전월 대비 0.3% 증가'). 자료에 기준이 없어 숫자만 쓸 땐 직전 값(expectPrev)을 꼭 같이 찾아 쓴다(기준 없는 숫자 하나만 두지 않는다). 금리·실업률·일자리 수처럼 그 자체가 수준인 값은 기준 없이('2.50%로 동결', '4.4%', '5만 명').";

/** 직전 값 프롬프트 규칙 */
export const EXPECT_PREV_RULE =
  "expect와 같은 기준으로 지난번에 나온 값(금리 결정이면 지금 금리). 자료에 '전월 2.7%'·'직전치'·'지난달'·'현재 연 2.50%'처럼 나와 있을 때만, 값만 1~16자('2.7%', '0.3% 상승', '11만 9,000명', '2.50%'). expect가 빈 말이면 빈 말, 자료에 없으면 빈 말(짐작해 쓰지 않는다).";

/**
 * ① '시장 예상 2.8%로 동결'. 화면 정보 줄이라 개조식(2026-12-19 사용자 '원고랑 권유 정도만 해요체이면 되지않나'), 결과가 나온 뒤에도 같은 줄.
 * 직전 값이 있으면 뒤에 ' · 직전 2.7%'(2026-12-24)
 */
export function expectLine(expect: string, prev?: string): string {
  return `시장 예상 ${expect}${prev ? ` · 직전 ${prev}` : ''}`;
}

/** AI에게 줄 글 안의 시장 예상(브리핑 다가오는 일정·결과 줄): '시장 예상 2.8%, 직전 2.7%' */
export const expectNote = (expect: string, prev?: string): string => `시장 예상 ${expect}${prev ? `, 직전 ${prev}` : ''}`;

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
 * '예상보다 높게'와 '예상보다 낮게'도 섞이지 않는다. fine은 권유·자료에 없는 숫자 검사. 아니면 undefined(알림 제목은 '…, 결과 나왔다')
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

/** 기준금리를 정하는 일정인지(이름만) */
export const isRateDecision = (title: string): boolean => !/의사록/.test(title.split(/[,，]/)[0]!) && /FOMC|금통위|금융정책|통화정책|일본은행|한국은행.*금리|금리 결정|ECB|유럽중앙은행/.test(title.split(/[,，]/)[0]!);

/** 금리 결정의 직전 값이 따로 없으면 볼 숫자의 '현재 기준금리'로('지금 1.25%', 2026-12-26). 금리 결정이 아니거나 숫자가 없으면 없음 */
export function rateNow(title: string, figures: readonly { label: string; value: string }[] | undefined): string | undefined {
  if (!isRateDecision(title)) return undefined;
  const f = figures?.find((x) => /^(?:현재|현행|지금)\s?(?:기준|정책)?\s?금리$/.test(x.label.trim()));
  return f && /^\d+(?:\.\d+)?(?:\s?[~–-]\s?\d+(?:\.\d+)?)?%$/.test(f.value.trim()) ? f.value.trim() : undefined;
}

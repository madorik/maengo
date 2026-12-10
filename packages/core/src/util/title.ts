// 제목 말줄임표는 나쁜 소식에만(2026-12-10 사용자 '… 이거 왜케 쓰는거야' → '좋은글에 … 붙이니까 나쁜 의미같잖아' → '나쁜 소식에만 ... 붙여도 돼').
// 신문 제목 버릇대로 두 마디를 '…'로 이었더니 '비트코인 5만 달러 탈환… 코인 투자 숨통'처럼 좋은 소식도 아쉬운 뜻으로 읽혔다.
// 지시문은 나쁜 일만 '…'로, 나머지는 쉼표로 잇게 바꿨고, 그래도 AI가 좋은 일·그저 알리는 일에 쓰면 여기서 쉼표로 바꾼다.
// 끝·앞의 '…'는 언제나 뗀다. 길이를 잘라 붙이는 '…'(clip·clamp)에는 쓰지 않는다.

/** 좋은 일 말. 하나라도 있으면 나쁜 말이 같이 있어도(엇갈리는 일) 쉼표로 잇는다 */
const GOOD =
  /탈환|돌파|껑충|훨훨|숨통|훈풍|환호|불기둥|최고|최대|사상 처음|신기록|회복|반등|급등|상승|올라|올랐|오른|오르|오를|뛰었|뛰어|강세|호조|흑자|안도|청신호|순풍|날개|활짝|뚝|개선|완화|타결|해소|(?:부담|이자|비용|손실|적자)\S*\s*(?:줄|덜|감소|낮|축소)/;

/** 나쁜 일 말. 좋은 일 말 없이 이것만 있으면 '…'를 남겨도 된다 */
const BAD =
  /공포|쇼크|충격|비상|패닉|직격탄|날벼락|추락|폭락|붕괴|꽁꽁|휘청|급락|하락|떨어|내려|내렸|내린|미끄러|뒷걸음|멀어|찬바람|한파|먹구름|적신호|빨간불|경고|우려|위기|적자|손실|감소|줄어|급감|유출|파업|결렬|무산|지연|이탈|부담|악재|불안|타격|충돌|압박|긴축|약세|혼조|저항|제재|해킹|파산|부도|연체|미분양|역풍|발목|제동|암초/;

const DOTS = '(?:…|\\.{3,}|⋯)+';

/** 제목 글만 보고 나쁜 소식인지: 나쁜 말이 있고 좋은 말은 없다 */
export function badTitle(text: string): boolean {
  return BAD.test(text) && !GOOD.test(text);
}

/**
 * 제목 말줄임표 다듬기. 앞·끝의 '…'는 떼고, 가운데 '…'는 나쁜 소식이면 '탈환…숨통'처럼 붙여 남기고 아니면 '탈환, 숨통'처럼 쉼표로.
 * bad: 브리핑처럼 이 제목이 부담(minus)인지 아는 곳은 true/false로 준다(true여도 좋은 말이 있으면 쉼표). 모르면 글만 보고 가른다
 */
export function tidyEllipsis(text: string, bad?: boolean): string {
  const t = text
    .replace(new RegExp(`^\\s*${DOTS}\\s*`, 'u'), '')
    .replace(new RegExp(`\\s*${DOTS}\\s*$`, 'u'), '')
    .trim();
  if (!new RegExp(DOTS, 'u').test(t)) return t;
  const keep = !GOOD.test(t) && (bad ?? BAD.test(t));
  return t
    .replace(new RegExp(`\\s*${DOTS}\\s*`, 'gu'), keep ? '…' : ', ')
    .replace(/\s*,(?:\s*,)+\s*/g, ', ')
    .replace(/,\s*…|…\s*,/g, keep ? '…' : ', ')
    .trim();
}

/**
 * 일정 제목('[일정 이름], [걸린 것 + 파장]')은 첫 구분을 늘 쉼표로: 결과 알림·결과 찾기가 첫 쉼표 앞을 일정 이름으로 쓴다(core/result eventPushName,
 * 리포트 화면 splitTitle). 나쁜 소식이라 '…'를 남겼더라도 쉼표보다 앞에 있는 첫 '…'는 쉼표로 바꾼다('FOMC…인상 공포' → 'FOMC, 인상 공포')
 */
export function nameFirst(title: string): string {
  const dots = title.indexOf('…');
  const comma = title.search(/[,，]/);
  if (dots < 0 || (comma >= 0 && comma < dots)) return title;
  return `${title.slice(0, dots).trimEnd()}, ${title.slice(dots + 1).trimStart()}`;
}

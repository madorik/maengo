/**
 * 오늘의 이슈 분석 화면에 쓰는 글 고르기(관심 꼬리표 줄이기·숫자 글 다듬기). 2026-12-04 형식 21 숫자판으로 바꾸며 카드용(핵심 요약 두 줄·두 번째 관심)은 뺐다.
 * 화면(components/today/issue/)과 떼어 두어 시험한다(lib/__tests__/insight-card.test.ts)
 */

/** 분야 꼬리표('고른 경제 분야'·'자주 보는 경제')인지. 회원이 고른 사정·내 키워드보다 뒤로 미룬다 */
function isSectionLabel(label: string): boolean {
  return /^고른 .+ 분야$/.test(label) || /^자주 보는 /.test(label);
}

/**
 * 꼬리표를 카드의 '○○에 부담 요인' 자리에 맞게 줄인다: 앞말(신경 쓰는·관심 있는·내 키워드)은 떼고, 분야는 '경제 분야'처럼.
 * 예: '신경 쓰는 국내 주식' → '국내 주식', '고른 IT/과학 분야' → 'IT/과학 분야', '자주 보는 경제' → '경제 분야', 'IT·개발 일' → 그대로
 */
export function shortLabel(label: string): string {
  return label
    .trim()
    .replace(/^(신경 쓰는|관심 있는|내 키워드) /, "")
    .replace(/^고른 (.+) 분야$/, "$1 분야")
    .replace(/^자주 보는 (.+)$/, "$1 분야");
}

/** 카드가 짚을 관심 하나: 흐름이 닿는 관심(links) 가운데 회원이 고른 사정·내 키워드를 분야보다 먼저. 없으면 빈 문자열(성격만 보인다) */
export function whoOf(links: string[] | undefined): string {
  const list = links ?? [];
  const pick = list.find((l) => !isSectionLabel(l)) ?? list[0];
  return pick ? shortLabel(pick) : "";
}

/**
 * 금액·사람 수 띄어쓰기를 하나로(2026-12-04 사용자 '숫자표기는 통일해'): 만·억·조 뒤는 띄우고('9만 3,332명', '15.5만 원'),
 * 숫자 바로 뒤 원·명은 붙인다('2만 5,000원'). core/deep spaceAmounts와 같은 규칙
 */
export function tidyAmount(s: string): string {
  return s
    .replace(/(\d)([조억만])(?=\d)/g, "$1$2 ")
    .replace(/(\d[조억만천]*[조억만천])(원|명|달러|엔|위안|유로|가구)/g, "$1 $2")
    .replace(/(\d) (원|명)(?![가-힣])/g, "$1$2");
}

/**
 * 증감 부호는 어디서나 ▲·▼(2026-12-04 통일: 숫자판의 '+·−'와 그래프·시트·리포트의 '▲·▼'가 섞였다).
 * 범위('-1.9~2.5%')는 부호를 바꾸지 않고(▼1.9~2.5%는 '그만큼 내렸다'로 읽혔다), 0이면 부호를 뗀다(▲0.00%, 2026-12-04 리뷰)
 */
export const arrowSign = (s: string): string => {
  const t = s.trim();
  if (/[~∼]/.test(t)) return t.replace(/^-/, "−");
  if (/^[+−-]\s?0+(?:\.0+)?(?!\.?\d*[1-9])/.test(t)) return t.replace(/^[+−-]\s?/, "");
  return t.replace(/^\+\s?/, "▲").replace(/^[−-]\s?/, "▼");
};

/** 핵심 숫자를 크게 쓸 때: 증감은 ▲·▼, 금액 띄어쓰기는 하나로 */
export function figureText(value: string): string {
  return tidyAmount(arrowSign(value));
}

/**
 * 큰 제목을 뜻 단위로 꺾는다: 마지막 조사 낱말(…가·이·은·는·을·를·에·로·와·과) 뒤의 서술 덩어리('함께 남아 있어요.')가 짧으면(12자까지)
 * 줄바꿈 없는 띄어쓰기로 묶어 통째로 다음 줄에 내린다('AI주 저평가 기대와 실적 우려가 / 함께 남아 있어요.'). 못 찾으면 짧은 끝 낱말(6자까지, 마침표 포함)만 앞 낱말과 붙인다.
 * 2026-12-05 사용자 '메인 타이틀이 왜 저래, 줄바꿈 처리 잘해 봐, 비어 있잖아' → '실적 우려가 / 함께 남아 있어요'
 * (text-balance는 두 줄 길이를 맞추느라 오른쪽이 비고, 그냥 두면 '있어요.'만 외톨이로 떨어졌다)
 */
export function keepTail(s: string): string {
  const words = s.split(" ");
  for (let i = words.length - 2; i >= 1; i--) {
    if (!/[가이은는을를에로와과]$/.test(words[i]!)) continue;
    const tail = words.slice(i + 1).join(" ");
    if (tail.length <= 12) return `${words.slice(0, i + 1).join(" ")} ${words.slice(i + 1).join("\u00a0")}`;
    break;
  }
  return s.replace(/ (\S{1,6})$/, "\u00a0$1");
}

/**
 * 숫자와 단위가 줄바꿈으로 떨어지지 않게: '16조 5,600억 원'의 띄어쓰기를 줄바꿈 없는 칸으로
 * (흐름 상세의 확인된 사실, 2026-11-28: 줄 고르기에서 '5,600억 / 원'으로 갈렸다)
 * 범위는 '~' 뒤에서만 줄을 바꿀 수 있게 둔다(2026-12-05 사용자 '텍스트 겹침': 리포트 숫자 칸의 '8만 8,000~9만 3,000명'이
 * 통째로 묶여 옆 칸 '16만 5,000명' 위로 넘쳤다 → '8만 8,000~ / 9만 3,000명')
 */
export function keepNumbers(s: string): string {
  // 글 속 금액 띄어쓰기도 칸 숫자와 같게(2026-12-26 점검: 칸은 '2조 1,571억 원'인데 근거 줄은 '2조1,571억원'이었다, tidyAmount)
  return tidyAmount(s).replace(/(\d[\d,.]*[조억만천]?) (?=[\d,.]+[조억만천]?|원|달러|엔|위안|유로|명|개|건|곳|배|포인트)/g, "$1 ")
    .replace(/([~∼])(?=[\d+−-])/g, "$1\u200b");
}

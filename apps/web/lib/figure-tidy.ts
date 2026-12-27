// 이슈 숫자 칸 다듬기(2026-12-26 사용자 '더 개선할 점 찾아봐 … 데이터 가독성', 이어 '모두 다 해'). 27개 브리핑 102개 흐름을 읽어 보니
// '앤트로픽 종가 −4.2%'(등락을 종가라 부름), '전일 대비 −7.19%'(무엇의 숫자인지 없음), '시범 운영 시작 12월28일'(날짜를 큰 숫자로),
// GTX '보강 기둥 80개'와 숫자 줄 '보강 대상 8개'(같은 것을 다른 숫자로), '뉴시스 집계'(출처만 적은 줄), 의미 줄에 '…없다고 회사 설명'(남의 말 옮김)이 있었다.
// 새로 만드는 글은 지시문(lib/server/briefing-insight.ts)이 막고, 이미 저장한 14일치와 지시를 어긴 답은 화면에 보내기 전에 여기서 고친다(plainInsight)

import { tidyAmount } from "@maengo/core/amount";
import { hollowEffect } from "@maengo/core/issue-watch";
import { hasBatchim } from "@maengo/core/josa";

/** 날짜를 큰 숫자로 쓴 값: '12월28일'·'2027년2월'·'16일'·'2026.12.28'. 연도만('2029년')은 미룬 시행 연도로 쓰여 그대로 둔다 */
export function isDateValue(value: string): boolean {
  const v = value.replace(/\s+/g, "");
  return /^(?:\d{4}년)?\d{1,2}월(?:\d{1,2}일)?(?:부터|까지)?$/.test(v) || /^\d{1,2}일(?:부터|까지)?$/.test(v) || /^\d{4}[.\-/]\d{1,2}(?:[.\-/]\d{1,2})?$/.test(v);
}

/** 이 이름이면 주어가 없다('전일 대비'·'전 거래일 대비'·'한 주 등락'): 무엇의 숫자인지 알 수 없다 */
const NO_SUBJECT = /^(?:전일|전날|전 ?거래일|전주|전 ?주|지난주|한 ?주|일주일|하루|전월|전년|1년 전)(?: ?(?:대비|보다))?(?: ?(?:등락|등락률|변동|변동률|상승|하락|상승률|하락률))?$/;

/** 흐름 제목에서 주어 하나: 쉼표 앞 짧은 말('연준, 또 금리 인상' → '연준') 또는 첫머리의 시장 이름. 못 찾으면 빈 글 */
const MARKET_HEAD = /^(코스피|코스닥|나스닥|다우|S&P500|필라델피아 반도체|비트코인|이더리움|원\/달러|금값|국제유가|유가|엔비디아|테슬라|애플|삼성전자|SK하이닉스)(?=$|[\s,은는이가의])/;
export function subjectOf(title: string): string {
  const comma = /^([^,\s][^,]{0,7}),/.exec(title);
  if (comma && !/\d/.test(comma[1]!)) return comma[1]!.trim();
  return MARKET_HEAD.exec(title)?.[1] ?? "";
}

/**
 * 숫자 이름표 고치기: % 값을 '종가·마감가·마감'이라 부르면 '등락'으로('24일 종가 +2.7%' → '24일 등락'), 주어 없는 이름('전일 대비')엔 제목의 주어를 붙인다('엔비디아 전일 대비').
 * 주어를 못 찾으면 그대로
 */
export function tidyLabel(label: string, value: string, title = ""): string {
  let out = label.trim();
  if (/%p?$/.test(value.trim())) out = out.replace(/\s?(?:종가|마감가|마감)(?=$|\s)/, " 등락").trim();
  if (NO_SUBJECT.test(out)) {
    const who = subjectOf(title);
    if (who && !out.startsWith(who)) out = `${who} ${out}`;
  }
  return out;
}

/** 출처만 적은 줄('뉴시스 집계'·'복지부 추산'·'연합뉴스 보도 기준'): 숫자를 읽는 데 도움이 안 된다 */
export function sourceOnly(note: string): boolean {
  return /^[가-힣A-Za-z·&]{1,12}\s?(?:집계|추산|발표|조사|자료|보도|통계|공시|추정)(?:\s?기준)?$/.test(note.trim());
}

/** 의미 줄이 효과가 아니라 남의 말 옮김('고객 자산 피해는 없다고 회사 설명', '…하겠다는 입장') */
export function reportedSpeech(text: string): boolean {
  const t = text.trim().replace(/[.。]$/, "");
  return /(?:다|라)고\s?(?:[가-힣]{1,8}\s)?(?:설명|밝힘|밝혀|전함|해명|주장|강조|언급)$/.test(t) || /(?:다는|라는)\s(?:설명|입장|주장|해명)$/.test(t);
}

/** 세는 단위(%·원 같은 값 단위가 아니라 몇 개인지 세는 것) */
const COUNT_UNIT = /(\d[\d,.]*)\s?(개|명|곳|건|대|가구|채|척|개사|곳의)$/;
const n = (s: string) => Number(s.replaceAll(",", ""));
const words = (s: string) => new Set(s.split(/\s+/).filter((w) => /^[가-힣]{2,}$/.test(w)));

/**
 * 큰 숫자와 어긋나는 숫자 줄: 같은 것을 세는 이름(낱말 하나를 같이 씀)에 같은 세는 단위인데 값이 10배·100배 차이(GTX '보강 기둥 80개' 대 '보강 대상 8개').
 * 한 소식이 잘못 옮긴 숫자일 가능성이 커서 숫자 줄 쪽을 뺀다. 다른 것을 센 숫자(신규 확진 120명·사망 3명)는 배수가 아니면 그대로
 */
export function conflictsFigure(item: { label: string; value: string }, figure: { label: string; value: string } | undefined): boolean {
  if (!figure) return false;
  const a = COUNT_UNIT.exec(item.value.trim());
  const b = COUNT_UNIT.exec(figure.value.trim());
  if (!a || !b || a[2] !== b[2]) return false;
  const shared = [...words(item.label)].some((w) => words(figure.label).has(w));
  if (!shared) return false;
  const [x, y] = [n(a[1]!), n(b[1]!)];
  if (!x || !y || x === y) return false;
  const r = Math.max(x, y) / Math.min(x, y);
  return r === 10 || r === 100 || r === 1000;
}

type Flow = {
  title: string;
  claim?: string;
  fact?: string;
  figure?: { value: string; label: string };
  figureNote?: string;
  numbers?: { label: string; value: string; note: string }[];
  effect?: string;
  tone?: unknown;
};

const JOSA_PAIRS: Readonly<Record<string, readonly [string, string]>> = { 은: ["은", "는"], 는: ["은", "는"], 이: ["이", "가"], 가: ["이", "가"], 을: ["을", "를"], 를: ["을", "를"], 과: ["과", "와"], 와: ["과", "와"] };
/**
 * 의미 줄에 나란히 낀 '부동산'만 뺀다: '성장주·부동산에 부담' → '성장주에 부담'(2026-12-18 퇴근길 연습, 부동산은 2026-12-24부터 다루지 않는다).
 * 부동산이 그 줄의 하나뿐인 대상이면('부동산 시장에 부담') 뜻이 바뀌어 건드리지 않는다
 */
export function withoutHousingItem(text: string): string {
  // '은행·부동산 PF'·'성장주·부동산 관련주'는 부동산이 뒷말에 걸리고, '증시·부동산 모두'는 둘을 묶은 말이라 떼면 뜻이 바뀐다
  if (/부동산\s?(?:PF|관련|시장|자산|투자|업|금융|프로젝트|경기|대출)|모두|양쪽|둘\s?다/.test(text)) return text;
  return text
    .replace(/([가-힣A-Za-z]+)\s?·\s?부동산(은|는|이|가|을|를|과|와)?(?=[\s,·에의로도]|$)/g, (_, w: string, j?: string) => w + (j ? JOSA_PAIRS[j]![hasBatchim(w) ? 0 : 1] : ""))
    .replace(/(^|[\s,])부동산\s?·\s?(?=[가-힣A-Za-z])/g, "$1");
}

/**
 * 흐름 하나의 숫자 칸을 다듬는다: 날짜가 큰 숫자면 빼고(칸 아래 줄도), 이름표를 고치고, 큰 숫자와 어긋나는 숫자 줄을 빼고,
 * 출처만 적은 줄을 비우고, 남의 말을 옮긴 의미 줄을 뺀다. 바꿀 게 없으면 받은 것 그대로
 */
export function tidyFlowNumbers<T extends Flow>(f: T): T {
  let changed = false;
  const out = { ...f };
  // 옆의 큰 숫자와 같은 표기로: 줄 제목은 '5만9천여 명', 칸은 '5만 9천여 명'이었다(2026-12-27)
  const title = tidyAmount(out.title);
  if (title !== out.title) {
    out.title = title;
    changed = true;
  }
  if (out.figure) {
    if (isDateValue(out.figure.value)) {
      out.figure = undefined;
      out.figureNote = undefined;
      changed = true;
    } else {
      const label = tidyLabel(out.figure.label, out.figure.value, out.title);
      if (label !== out.figure.label) {
        out.figure = { ...out.figure, label };
        changed = true;
      }
    }
  }
  if (out.figureNote && sourceOnly(out.figureNote)) {
    out.figureNote = undefined;
    changed = true;
  }
  if (out.numbers?.length) {
    const numbers = out.numbers
      .filter((x) => !conflictsFigure(x, out.figure))
      .map((x) => ({ ...x, label: tidyLabel(x.label, x.value, out.title), note: sourceOnly(x.note) ? "" : x.note }));
    if (numbers.length !== out.numbers.length || numbers.some((x, k) => x.label !== out.numbers![k]!.label || x.note !== out.numbers![k]!.note)) {
      out.numbers = numbers;
      changed = true;
    }
  }
  const effect = out.effect && withoutHousingItem(out.effect);
  if (effect !== out.effect) {
    out.effect = effect;
    changed = true;
  }
  // 남의 말을 옮긴 줄, 이미 말한 등락을 되풀이한 줄('국내 주식 가격 반등')은 의미가 아니다(2026-12-27)
  if (out.effect && (reportedSpeech(out.effect) || hollowEffect(out.effect, [out.title, out.claim, out.fact].filter(Boolean).join(" ")))) {
    out.effect = undefined;
    out.tone = undefined;
    changed = true;
  }
  return changed ? out : f;
}

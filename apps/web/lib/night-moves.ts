import { josa } from "@maengo/core/josa";
import { moveMismatch, rightMoves } from "@maengo/core/market-call";
import { NOT_NIGHT, sentencesOf, withMoves } from "@maengo/core/briefing-script";
import { movesOf, type StockMove } from "./market-preview";
import { pctText, type TapeQuote } from "./market-tape";

// 출근길 제목·알림·이슈 줄이 간밤 마감과 반대로 말하는지(2026-12-29 사용자 '응 큰 제목도 지수랑 견줘서 고쳐줘').
// 12-29 출근길 큰 제목 '나스닥 0.38% 하락, 반도체주 약세'가 나갔는데 필라델피아 반도체 지수는 +0.84%였다(마이크론·퀄컴은 내리고 ASML은 올랐다).
// 지시문에 '섞였으면 엇갈렸다고 쓴다'가 있었지만 AI가 세 번 다 '반도체 약세'라 썼고, 그날 큰 제목은 AI 재검토가 고치면서 넣은 말이었다. 그래서 AI에 맡기지 않고 서버가 숫자로 견준다.
// 만든 직후(briefing-insight fixLevels)와 재검토 앞뒤(server/briefing-review fixByRules)에 쓴다. 고친 기록은 검수 기록(review.notes)으로 관리자 종에 남는다.
// 같은 날 '응 근거 줄이랑 앵커 원고에도 넣어줘': 시트 안 근거·반대 신호·숫자 줄(lib/briefing-review fixFlowNight)과 앵커 원고(withNight, lib/server/anchor)에도

/** 지수가 이만큼(%)은 움직여야 '약세·강세'가 틀렸다고 말한다. 종목도 같다 */
const MOVE_MIN = 0.3;
/** 지수가 이보다 크게 움직였으면 반대로 간 종목이 있어도 '엇갈려'가 아니다 */
const MIXED_MAX = 2;
/** 반도체 종목(lib/market-preview US_STOCKS의 이름표). SK하이닉스(미국)는 우리 회사라 뺀다 */
const CHIPS = ["MU", "SNDK", "NVDA", "AMD", "AVGO", "INTC", "TSM", "ASML", "AMAT", "LRCX"];

export interface NightMoves {
  /** 필라델피아 반도체 지수 등락률(%) */
  sox: number;
  /** 뉴욕 종목(이름을 찾는 식과 등락률) */
  moves: { name: RegExp; pct: number }[];
  /** 오른 반도체 종목·내린 반도체 종목이 있는지 */
  chipUp: boolean;
  chipDown: boolean;
}

/** 간밤 숫자. 반도체 지수를 못 받았으면 null(견주지 않는다) */
export function nightMoves(quotes: readonly TapeQuote[], stocks: readonly StockMove[]): NightMoves | null {
  const sox = quotes.find((q) => q.name === "필라델피아 반도체")?.pct;
  return sox === undefined ? null : nightOf({ sox, stocks });
}

/** 지수와 종목 값에서 바로(앵커 원고 재료의 night) */
export function nightOf({ sox, stocks }: { sox: number; stocks: readonly StockMove[] }): NightMoves {
  const chips = stocks.filter((s) => CHIPS.includes(s.ref));
  return { sox, moves: movesOf([], stocks.filter((s) => Math.abs(s.pct) >= MOVE_MIN)), chipUp: chips.some((s) => s.pct >= MOVE_MIN), chipDown: chips.some((s) => s.pct <= -MOVE_MIN) };
}

/** 뉴욕 장 이야기라는 표시. '미국 규제에'처럼 나라 이름만 있는 것은 국내 장 이야기일 수 있어 세지 않는다 */
const US = /뉴욕|미국\s?(?:증시|반도체|기술주|종목|$)|(?:^|\s)[미美]\s?$|월가|나스닥|다우|S&P|필라델피아|간밤|밤사이|마이크론|샌디스크|엔비디아|AMD|브로드컴|인텔|퀄컴|ASML/g;
/** 뉴욕이 아닌 곳: 국내와 다른 나라 증시('日 증시, 반도체주 약세에 일제히 하락') */
const KR = /日|일본|닛케이|도쿄|대만|중국|상하이|홍콩|항셍|유럽|국내|코스피|코스닥|한국|서울|삼성|하이닉스|국장|외국인|기관|개인/g;
const lastAt = (t: string, re: RegExp) => [...t.matchAll(re)].at(-1)?.index ?? -1;
/** 간밤 하루의 마감이 아닌 이야기(긴 기간·장중·시간 외) */
const OTHER_TIME = /시간\s?외|프리마켓|장\s?초반|장중|한때|개장|어제|주간|일주일|이틀|사흘|나흘|닷새|동안|거래일|연속|상반기|하반기|내년/;
/** 간밤 등락이 아닌 이야기인지('투자심리'는 장 이야기라 '투자'로 세지 않는다) */
const otherTale = (t: string) => OTHER_TIME.test(t) || NOT_NIGHT.test(t.replace(/투자\s?심리/g, ""));

const DOWN = "약세|하락|급락|내려|내림|밀려|추락|휘청|털썩|와르르";
const UP = "강세|상승|급등|반등|올라|오름|껑충|질주|랠리";
/** 앞에 이 말이 붙으면 반도체주 전체가 아니다('마이크론과 퀄컴 등 반도체주'·'일부 반도체주'). 회사 이름은 종목 값으로 따로 견준다 */
const OTHER_CHIP = "(?:메모리|차량용|AI|장비|등|일부|몇몇)\\s?";
/** '반도체주 (동반) 약세(세)'. 장비주·메모리 반도체·반도체 수출처럼 다른 것은 걸리지 않게 바로 뒤에 방향 말이 올 때만 */
const CHIP_TALK = new RegExp(`(?<!${OTHER_CHIP})(반도체)(주|株)?(\\s?(?:업종|종목|지수))?(이|가|은|는|도|의)?\\s?(?:동반|일제히|나란히|줄줄이|또|다시|큰\\s?폭)?\\s?(?:(${DOWN})|(${UP}))세?`);
/** 방향 말 뒤에 이것만 남으면 같이 바꾼다: '약세 번져' → '엇갈려' */
const TAIL = /^\s?(?:마감|번져|확산|지속|이어져|이어가|이어짐|심화|뚜렷|두드러져|계속)?$/;
/** 일어난 일이 아니라 앞일·조건을 말한 것 */
const NOT_FACT = /^\s?(?:기대|우려|전망|예상|가능|사이클|국면|요인|압력|때|시|할)|^(?:가|이|를|을|에서)?\s?(?:멈|그치|끊|벗어|딛|진정|둔화|[가-힣]{1,4}면(?:\s|$))/;

/** 쉼표(숫자 안은 빼고)·말줄임표로 나눈 마디. 구분 글자를 붙여 둔다 */
const clauses = (t: string) => t.match(/(?:[^,…]|,(?=\d{3}))+[,…]?\s*/g) ?? [t];
/** 마디 하나를 빼고 남은 글(6자가 안 되면 빈 글) */
const without = (parts: string[], at: number) => {
  const left = parts.filter((_, i) => i !== at).join("").replace(/[,…\s]+$/, "").trim();
  return left.length >= 6 ? left : "";
};

export interface NightFix {
  /** 바로잡은 글. 그 자리에서 못 고치면 빈 글 */
  text: string;
  /** 틀린 마디를 뺀 글(남는 것이 없으면 빈 글) */
  alt: string;
  problem: string;
}

/** 미국 반도체주를 지수와 반대로 말한 마디 */
function fixChips(text: string, n: NightMoves, context: string): NightFix | null {
  if (Math.abs(n.sox) < MOVE_MIN) return null;
  const parts = clauses(text);
  let before = `${context} , `;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]!;
    const m = CHIP_TALK.exec(part);
    const head = m ? part.slice(0, m.index) : "";
    const place = `${before}${head}`;
    before += part;
    if (!m || (m[5] ? n.sox < 0 : n.sox > 0)) continue;
    // 바로 앞에서 말하던 곳이 미국일 때만(국내 반도체주 이야기는 이 지수와 견주지 않는다)
    if (lastAt(place, US) <= lastAt(place, KR) || otherTale(part)) continue;
    const end = /[,…]?\s*$/.exec(part)![0];
    const tail = part.slice(m.index + m[0].length, part.length - end.length);
    if (NOT_FACT.test(tail)) continue;
    const problem = `미국 반도체 지수(${pctText(n.sox)})와 반대: '${m[0].trim()}'`;
    const mixed = (m[5] ? n.chipDown : n.chipUp) && Math.abs(n.sox) <= MIXED_MAX && !/지수/.test(m[3] ?? "");
    const josa = m[4] === "도" ? "는" : m[4] === "의" ? "" : (m[4] ?? "");
    const right = mixed && TAIL.test(tail) ? parts.map((p, k) => (k === i ? `${head}${m[1]}${m[3] ? `${m[2] ?? ""}${m[3]}` : "주"}${josa} 엇갈려${end}` : p)).join("").trim() : "";
    return { text: right, alt: without(parts, i), problem };
  }
  return null;
}

/**
 * 간밤 마감과 반대로 말한 곳을 바로잡는다. 틀린 곳이 없으면 null. context는 그 글이 어디 이야기인지 알려 주는 앞글(이슈 줄 제목 등).
 * - 미국 반도체주: '반도체주 약세'인데 지수가 올랐으면 '반도체주 엇갈려'(내린 종목도 있을 때). 지수가 크게 반대로 갔거나 문장 가운데라 못 바꾸면 그 마디를 뺀다
 * - 뉴욕 종목: '마이크론·퀄컴·AMD 하락'인데 AMD가 올랐으면 AMD를 뺀다
 */
export function fixNight(text: string, n: NightMoves, context = ""): NightFix | null {
  const chip = fixChips(text, n, context);
  const cur = chip ? chip.text || chip.alt : text;
  if (cur && !otherTale(cur) && moveMismatch(cur, n.moves)) {
    // 마디마다: 여럿을 나열했으면 틀린 이름만 빼고, 이름이 하나뿐이면 그 마디를 뺀다
    const parts = clauses(cur).map((p) => (moveMismatch(p, n.moves) ? rightMoves(p, n.moves) : p));
    const left = parts.filter((p) => p !== null).join("").replace(/[,…\s]+$/, "").trim();
    const problem = chip?.problem ?? "간밤 마감과 반대로 말한 뉴욕 종목이 있음";
    return parts.every((p) => p !== null) ? { text: left, alt: "", problem } : { text: "", alt: left.length >= 6 ? left : "", problem };
  }
  return chip;
}

/** 원고 말투(합쇼체 문장)의 방향 말. 앞의 것은 내린 말, 뒤의 것은 오른 말 */
const SAY = {
  past: ["(?:약세|하락세|내림세)를\\s?(?:보였|나타냈|이어\\s?갔|기록했)|하락했|급락했|내렸|떨어졌|밀렸|빠졌", "(?:강세|상승세|오름세)를\\s?(?:보였|나타냈|이어\\s?갔|기록했)|상승했|급등했|반등했|올랐|뛰었"],
  link: ["(?:(?:약세|하락세|내림세)를\\s?(?:보이|나타내|이어\\s?가)|하락하|급락하|내리|떨어지|밀리)(?=면서|며|고)", "(?:(?:강세|상승세|오름세)를\\s?(?:보이|나타내|이어\\s?가)|상승하|급등하|반등하|오르)(?=면서|며|고)"],
  then: ["(?:(?:약세|하락세|내림세)를\\s?(?:보인|나타낸|이어\\s?간)|하락한|급락한|내린|떨어진|밀린)(?=\\s?(?:가운데|반면|데))", "(?:(?:강세|상승세|오름세)를\\s?(?:보인|나타낸|이어\\s?간)|상승한|급등한|반등한|오른)(?=\\s?(?:가운데|반면|데))"],
} as const;
const SAID = { past: "엇갈렸", link: "엇갈리", then: "엇갈린" } as const;
const SAY_HEAD = `(?<!${OTHER_CHIP})반도체(?:주|株|주들)?(?:\\s?(?:업종|종목|종목들|관련주))?`;
/** 방향을 까닭으로 앞세운 말: '반도체주 약세에 나스닥이 …' */
const SAY_CAUSE = (down: boolean) => new RegExp(`${SAY_HEAD}(?:가|의)?\\s?(?:동반\\s?)?(?:${down ? "약세|하락세?|급락" : "강세|상승세?|급등|반등"})(?:의\\s?(?:영향|여파))?(?:에|로|으로|\\s?속에|\\s?영향으로|\\s?여파로)\\s`);
/** 까닭을 떼어도 문장이 이어지는 앞말 */
const SAY_OPEN = /^(?:간밤(?:에는|엔)?|밤사이|지난밤(?:에는|엔)?)?\s?(?:뉴욕\s?증시는\s?)?$/;

/** 원고 문장 하나. 맞으면 그대로, 고칠 수 없으면 null(그 문장을 뺀다). before는 같은 문단의 앞 문장들 */
function saidRight(s: string, n: NightMoves, before: string): string | null {
  if (Math.abs(n.sox) < MOVE_MIN || otherTale(s)) return s;
  const down = n.sox > 0;
  const mixed = (down ? n.chipDown : n.chipUp) && Math.abs(n.sox) <= MIXED_MAX;
  const inUs = (at: number) => {
    const place = `${before} ${s.slice(0, at)}`;
    return lastAt(place, US) > lastAt(place, KR);
  };
  for (const k of ["past", "link", "then"] as const) {
    const m = new RegExp(`(${SAY_HEAD})(이|가|은|는|도)\\s?((?:크게|소폭|대체로|일제히|동반|나란히|모두|함께|또|다시)\\s?)?(?:${SAY[k][down ? 0 : 1]})`).exec(s);
    if (!m || !inUs(m.index)) continue;
    // 뒤에서 지수를 움직인 까닭으로 이어 말하면 '엇갈리며 지수를 끌어내렸습니다'가 되어 뺀다
    const rest = s.slice(m.index + m[0].length);
    if (!mixed || /끌어|이끌|주도|견인|때문|탓/.test(rest)) return null;
    return `${s.slice(0, m.index)}${m[2] === "도" ? josa(m[1]!, "은", "는") : `${m[1]}${m[2]}`} ${SAID[k]}${rest}`;
  }
  const cause = SAY_CAUSE(down).exec(s);
  if (cause && inUs(cause.index)) {
    const head = s.slice(0, cause.index);
    return SAY_OPEN.test(head) ? `${head}${s.slice(cause.index + cause[0].length)}` : null;
  }
  return s;
}

/**
 * 앵커 원고를 간밤 마감과 견준다: 미국 반도체주를 지수와 반대로 말한 문장은 '반도체주는 엇갈렸습니다'로 바꾸거나 빼고, 뉴욕 종목을 반대로 말한 이름은 뺀다(core withMoves).
 * 국내 반도체주·올해·앞날 이야기는 그대로
 */
export function withNight(paragraphs: string[], n: NightMoves | null): string[] {
  if (!n) return paragraphs;
  const fixed = paragraphs.map((p) => {
    let before = "";
    return sentencesOf(p)
      .flatMap((s) => {
        const right = saidRight(s, n, before);
        before += ` ${s}`;
        if (right !== s) console.info("[anchor] 간밤 마감과 어긋난 문장", s.slice(0, 80), "→", right ?? "뺌");
        return right ?? [];
      })
      .join(" ");
  });
  return withMoves(fixed.filter(Boolean), n.moves);
}

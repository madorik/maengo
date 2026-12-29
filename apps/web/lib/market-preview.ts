import { addDays } from "@maengo/core/kst";
import { josa } from "@maengo/core/josa";
import { callsDirection, forecastSafe, moveMismatch, oddsSide, type OddsCheck, type OddsForecast } from "@maengo/core/market-call";
import { openingLabel } from "@maengo/core/market-days";
import { dayText, pctText, wonText, type FlowDay, type TapeQuote } from "./market-tape";

// 출근길 '국내 증시 예상'(2026-12-29 사용자 '오늘 국내 증시 흐름은 간밤 뉴욕 증시랑 비교해서 어떻게 될지, 또 오늘의 주요 증시에 영향을 주는 포인트가 무엇인지에 따라 분석해서 미리 예상해주는거야',
// 같은 날 '예상해주지말자, 퍼센트로하자' → '어제 예상밑에 오늘 예상으로 한줄 그래프로 보여주도록 하자, 보합빼고 상승, 하락 비율로 보여주고 퍼센트랑 간단한 이유 두줄 정도 써주자').
// 비율(core/market-call closeOdds)과 그 이유 두 줄(reasonOf)은 서버가 같은 계산에서 쓰고, AI는 장을 가를 업종과 포인트만 고른다.
// 이 파일은 이유를 쓰고, AI가 고른 것을 서버 숫자와 견주는 순수 함수다. 만들기는 lib/server/briefing-insight.ts previewOf, 화면은 components/today/MarketPreview.tsx

/** 오늘 움직일 포인트 하나 */
export interface PreviewPoint {
  /** '메모리주 약세' */
  name: string;
  /** 국내 어디에 닿는지: '삼성전자·SK하이닉스에 부담' */
  reach: string;
  /** 상승 요인인지 하락 요인인지 */
  side: "up" | "down";
  /** 근거 숫자(서버가 네이버 증권 마감 값에서 붙인다): 마이크론 −1.81% */
  quote?: { name: string; pct: number };
}

/** 개장 뒤 볼 것(서버가 쓴다) */
export interface PreviewWatch {
  text: string;
  note?: string;
}

/** 직전 거래일 출근길에 보인 비율과 그날 실제 종가. 맞음·빗나감은 화면에서 core/market-call oddsHit으로 */
export interface PreviewLast {
  /** 화면에 그대로 쓰는 이름: '어제'·'금요일'(lastDayName) */
  label: string;
  check: OddsCheck;
}

/**
 * 밤사이 값을 받는 뉴욕 종목: 국내 업종에 닿는 것만(반도체·전기차·빅테크·방산·바이오·정유). ref는 AI가 근거로 고르는 이름, find는 글에서 그 회사를 찾는 말.
 * 12-29 출근길은 0.63% 오른 AMD를 '반도체주 약세'에 넣었다. AI에게 종목 마감 값이 없어 기사 글로만 썼기 때문이다
 */
export const US_STOCKS: readonly { ref: string; code: string; name: string; find: RegExp }[] = [
  { ref: "SKHY", code: "SKHY.O", name: "SK하이닉스(미국)", find: /SK하이닉스\s?(?:ADR|\(미국\))/ },
  { ref: "MU", code: "MU.O", name: "마이크론", find: /마이크론/ },
  { ref: "SNDK", code: "SNDK.O", name: "샌디스크", find: /샌디스크/ },
  { ref: "NVDA", code: "NVDA.O", name: "엔비디아", find: /엔비디아/ },
  { ref: "AMD", code: "AMD.O", name: "AMD", find: /AMD/ },
  { ref: "AVGO", code: "AVGO.O", name: "브로드컴", find: /브로드컴/ },
  { ref: "INTC", code: "INTC.O", name: "인텔", find: /인텔(?!리)/ },
  { ref: "TSM", code: "TSM", name: "TSMC", find: /TSMC/ },
  { ref: "ASML", code: "ASML.O", name: "ASML", find: /ASML/ },
  { ref: "AMAT", code: "AMAT.O", name: "어플라이드머티어리얼즈", find: /어플라이드\s?머티어리얼즈/ },
  { ref: "LRCX", code: "LRCX.O", name: "램리서치", find: /램\s?리서치/ },
  { ref: "TSLA", code: "TSLA.O", name: "테슬라", find: /테슬라/ },
  { ref: "ALB", code: "ALB", name: "앨버말", find: /앨버말/ },
  { ref: "AAPL", code: "AAPL.O", name: "애플", find: /애플/ },
  { ref: "MSFT", code: "MSFT.O", name: "마이크로소프트", find: /마이크로소프트/ },
  { ref: "GOOGL", code: "GOOGL.O", name: "알파벳", find: /알파벳/ },
  { ref: "AMZN", code: "AMZN.O", name: "아마존", find: /아마존/ },
  { ref: "META", code: "META.O", name: "메타", find: /메타(?!버스)/ },
  { ref: "LMT", code: "LMT", name: "록히드마틴", find: /록히드\s?마틴/ },
  { ref: "LLY", code: "LLY", name: "일라이릴리", find: /일라이\s?릴리/ },
  { ref: "XOM", code: "XOM", name: "엑슨모빌", find: /엑슨\s?모빌/ },
];

/** 뉴욕에서 마감한 종목 하나의 등락 */
export interface StockMove {
  ref: string;
  name: string;
  pct: number;
}

/** AI에게 주는 종목 줄: '미국 주요 종목, 뉴욕 12월 28일(현지) 마감: SK하이닉스(미국)[SKHY] −2.37% · 마이크론[MU] −1.81%'. 하나도 없으면 null */
export function stockLine(stocks: readonly StockMove[], day: string): string | null {
  return stocks.length ? `미국 주요 종목, 뉴욕 ${dayText(day)}(현지) 마감: ${stocks.map((s) => `${s.name}[${s.ref}] ${pctText(s.pct)}`).join(" · ")}` : null;
}

/** 숫자 칸 이름 → 글에서 찾는 말 */
const CELL_FIND: Record<string, RegExp> = {
  "S&P 500": /S&P\s?500/,
  나스닥: /나스닥/,
  다우: /다우/,
  "필라델피아 반도체": /(?:필라델피아|미국)\s?반도체(?:\s?지수)?|반도체\s?지수/,
  "한국 ETF": /한국\s?(?:증시\s?)?ETF/,
  "원/달러": /원\/달러|환율/,
};

/** 글과 견줄 등락: 숫자 칸과 종목 */
export function movesOf(quotes: readonly TapeQuote[], stocks: readonly StockMove[]): { name: RegExp; pct: number }[] {
  return [
    ...quotes.flatMap((q) => (CELL_FIND[q.name] ? [{ name: CELL_FIND[q.name]!, pct: q.pct }] : [])),
    ...stocks.flatMap((s) => {
      const known = US_STOCKS.find((x) => x.ref === s.ref);
      return known ? [{ name: known.find, pct: s.pct }] : [];
    }),
  ];
}

/** 장을 가를 업종으로 쓸 수 있는 말(이 말로 서버가 문장을 만든다) */
export const SECTORS = ["반도체", "2차전지", "자동차", "조선", "방산", "바이오", "은행", "증권", "인터넷", "게임", "철강", "화학", "정유", "건설", "항공", "화장품", "유통", "전력", "로봇", "원전", "통신"] as const;

export interface PreviewCheck {
  /** 사고팔기를 권하는 말인지(lib/server/briefing-insight advises) */
  advises: (t: string) => boolean;
  moves: readonly { name: RegExp; pct: number }[];
}

const tidy = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").replace(/[.。]$/, "") : "").slice(0, max + 1);
/** 숫자 없는 판단 글로 써도 되는지 */
const plainOk = (t: string, max: number, c: PreviewCheck) => !!t && t.length <= max && !c.advises(t) && forecastSafe(t, true) && !moveMismatch(t, c.moves);

/** 가를 업종. 정해 둔 말이 아니면 빈 글 */
export const sectorOf = (v: unknown): string => SECTORS.find((s) => s === tidy(v, 10).replace(/주$/, "")) ?? "";

/** 이 안쪽(%)은 제자리로 본다 */
const STILL = 0.05;
/** 전날 장중 흐름은 계산값을 이만큼(%p) 밀고, 밤사이 뉴욕이 민 것의 이 몫은 되어야 이유에 쓴다(뉴욕이 크게 움직인 날 작은 전날 흐름까지 말하지 않게) */
const PRIOR_MIN = 0.15;
const PRIOR_SHARE = 0.2;
/** 코스피가 하루 이만큼(%) 움직였으면 급락·급등 */
const PLUNGE = 2;
/** 밤사이 뉴욕이 계산값을 민 몫(%p)이 이 안이면 '오름폭이 작아'라고 말한다 */
const SMALL_PUSH = 0.5;
/** 지난 반년에 오른 날이 이만큼(%) 넘거나 (100 − 이만큼) 아래면 '오른(내린) 날이 많다'고 말한다 */
const BASE_LEAN = 52;

/**
 * 오늘 비율의 이유 두 줄(개조식, 2026-12-29 사용자 '4줄은 너무 길어 둘이 합쳐서 2~3줄로 요약해줘야해'). 첫 줄은 밤사이 수치, 둘째 줄은 전 거래일 흐름과 그래서 어느 쪽인지.
 * '미국 반도체 +0.84%, 한국 ETF −1.37%로 엇갈려,' / '어제 급락 뒤 반등 여지까지 더해 거의 반반'
 * 비율을 낸 계산의 몫(core/market-call OddsParts)으로만 쓴다: 막대와 이유가 어긋나지 않게. 계산이 거꾸로 쓴 재료(올랐는데 하락 쪽으로 민 것)는 이름을 대지 않는다.
 * 국내 연휴로 뉴욕이 여러 날 열렸으면 쌓인 폭을 '쉬는 동안'으로, 뉴욕이 쉬었으면 그 사실을. last는 전 거래일 이름(lastDayName).
 * '지난 시세로는'은 '최근 반년 오른 날이 많아'로 풀어 쓴다(같은 날 '응 둘 다 고치고'). '숨 고르기'는 그대로 쓴다('숨 고르기는 다 알아들어')
 */
export function reasonOf({ odds, parts }: Pick<OddsForecast, "odds" | "parts">, quotes: readonly TapeQuote[], last: string): [string, string] {
  const { ewy, sox, prior, base, sessions } = parts;
  // 하룻밤이면 바로 아래 숫자 칸과 같은 값을 쓴다
  const shown = (cell: string, move: number) => (sessions === 1 ? (quotes.find((q) => q.name === cell)?.pct ?? move) : move);
  const names = [
    { name: "미국 반도체", pct: shown("필라델피아 반도체", sox.move), push: sox.push },
    { name: "한국 ETF", pct: shown("한국 ETF", ewy.move), push: ewy.push },
  ].filter((x) => Math.abs(x.pct) < STILL || x.push === 0 || x.pct > 0 === x.push > 0);
  const moved = names.filter((x) => Math.abs(x.pct) >= STILL);
  const ups = moved.filter((x) => x.pct > 0).length;
  const night = !moved.length ? "still" : ups === moved.length ? "up" : ups ? "mixed" : "down";

  const list = `${sessions > 1 ? "쉬는 동안 " : ""}${names.map((x) => `${x.name} ${pctText(x.pct)}`).join(", ")}`;
  const first =
    sessions === 0
      ? "간밤 뉴욕 증시 휴장으로 새 움직임 없고,"
      : !names.length
        ? "간밤 뉴욕에 뚜렷한 방향 없고,"
        : moved.length < names.length
          ? `${list}로 마감,`
          : moved.length === 1
            ? `${list} ${night === "up" ? "상승" : "하락"},`
            : `${list}${night === "mixed" ? "로 엇갈려" : night === "up" ? " 함께 상승" : " 동반 하락"},`;

  const side = oddsSide(odds);
  const end = side === "even" ? "거의 반반" : `${side === "up" ? "상승" : "하락"} 쪽이 높음`;
  const pushed = moved.reduce((t, x) => t + x.push, 0);

  // 전날 장중 흐름은 늘 되돌리는 쪽으로 민다(지난 405거래일 내내). 이어 가는 쪽으로 나온 날은 이유로 쓰지 않는다
  const felt = Math.abs(prior.push) >= Math.max(PRIOR_MIN, PRIOR_SHARE * Math.abs(pushed));
  const back = felt && prior.push > 0 !== prior.intra > 0 ? (prior.push > 0 ? "up" : "down") : null;
  const inday = back === "up" ? prior.close >= 0 : prior.close <= 0;
  const room =
    back &&
    `${last} ${inday ? "장중 " : ""}${back === "up" ? `${prior.close <= -PLUNGE ? "급락" : "하락"} 뒤 반등 여지` : `${prior.close >= PLUNGE ? "급등" : "상승"} 뒤 숨 고르기`}`;
  const by = `${room}로`;
  // 장중 흐름과 종가가 반대인 날은 말이 길어 '로'로 잇는다(폭 320에서도 한 줄)
  const added = inday ? by : `${room}까지 더해`;

  const often = base >= BASE_LEAN ? "up" : base <= 100 - BASE_LEAN ? "down" : null;
  /** 뉴욕도 전날도 까닭이 못 될 때: 지난 반년의 비율이 그쪽이면 그렇게, 아니면 까닭 없이 */
  const usual = (to: "up" | "down" | null) => (to && often === to ? `최근 반년 ${to === "up" ? "오른" : "내린"} 날이 많아 ${end}` : `국내 증시는 ${end}`);

  const second = (() => {
    if (side === "even") {
      if (room && night === "mixed") return `${added} ${end}`;
      if (room && night !== back) return `${by} ${end}`;
      if (night === "mixed") return "서로 맞서 상승·하락 거의 반반";
      if (night === "still") return usual(null);
      return Math.abs(pushed) <= SMALL_PUSH ? `${night === "up" ? "오름폭" : "내림폭"}이 작아 ${end}` : usual(night === "up" ? "down" : "up");
    }
    const nightAgainst = night !== side && night !== "mixed";
    if (room && back === side) return `${nightAgainst ? by : added} ${end}`;
    if (nightAgainst) return usual(side);
    if (room) return `${room}에도 ${end}`;
    if (night === side) return `국내 증시도 ${end}`;
    const bigger = [...moved].sort((a, b) => Math.abs(b.push) - Math.abs(a.push))[0]!;
    return bigger.push > 0 === (side === "up") ? `${bigger.name} 영향이 더 커 ${end}` : usual(side);
  })();
  return [first, second];
}

/** 화면에 두는 포인트 수 */
export const POINTS_MAX = 3;
/** 종목이 이만큼(%)은 움직여야 포인트가 된다 */
const POINT_MOVE_MIN = 0.5;
/** 원/달러는 이만큼(%, 4원쯤)은 움직여야 */
const FX_MOVE_MIN = 0.3;
/** 오른 것과 내린 것이 섞인 일은 상승 요인도 하락 요인도 아니다 */
const MIXED = /혼조|엇갈|보합|제자리/;
/** 닿는 곳 한 마디가 힘인지 부담인지. 말이 없으면 null */
const reachSide = (t: string): "up" | "down" | null =>
  /(?:부담|우려|압박|불안)[^,]{0,4}(?:완화|덜|해소|줄어)/.test(t) ? "up" : /부담|악재|압박|위축|타격|걸림돌/.test(t) ? "down" : /힘|도움|수혜|호재|기대/.test(t) ? "up" : null;

/**
 * 닿는 곳에서 요인과 반대쪽 말을 뺀다. 남는 말이 없으면 null(2026-12-29 연습: 원/달러 하락을 상승 요인으로 고르고 '수출 기업 환산 실적엔 부담, 외국인 수급엔 도움'이라고 적었다.
 * 한 줄에 힘과 부담이 같이 있으면 어느 쪽 요인인지 알 수 없다)
 */
export function reachFor(reach: string, side: "up" | "down"): string | null {
  const kept = reach.split(/,\s*/).filter((c) => (reachSide(c) ?? side) === side);
  return kept.length ? kept.join(", ") : null;
}

/** 위 '오늘 일정' 줄에 이미 있는 이야기 */
const OPS_TALK = /배당|휴장|거래일|동시\s?만기|서머타임|개장/;

/**
 * 오늘 움직일 포인트를 고른다. 오늘 장이 어느 쪽으로 갈지 말한 것('상승 출발 기대')은 버린다(방향은 비율 막대로만). 근거(ref)가 뉴욕 종목이면 그 마감 값을 서버가 붙이고, 오른 종목을 하락 요인으로·내린 종목을 상승 요인으로 적은 것과
 * '강세·약세'가 값과 반대인 것은 버린다. 원/달러(FX)도 값을 붙이고(거의 안 움직였거나 말한 방향이 값과 반대면 버린다), 미 국채 금리(US10Y)·소식 번호는 글만. 근거가 없는 것은 버린다
 */
export function pointsOf(raw: unknown, ctx: PreviewCheck & { stocks: readonly StockMove[]; quotes: readonly TapeQuote[]; ids: ReadonlySet<number>; ops: readonly string[] }): PreviewPoint[] {
  const out: (PreviewPoint & { ref: string })[] = [];
  for (const v of Array.isArray(raw) ? raw : []) {
    const x = (v ?? {}) as { name?: unknown; reach?: unknown; side?: unknown; ref?: unknown };
    const name = tidy(x.name, 16);
    const side = x.side === "up" || x.side === "down" ? x.side : null;
    const reach = side && reachFor(tidy(x.reach, 80), side);
    if (!side || !reach || MIXED.test(name) || !plainOk(name, 16, ctx) || !plainOk(reach, 28, ctx) || callsDirection(`${name} ${reach}`)) continue;
    if (ctx.ops.length && OPS_TALK.test(name) && ctx.ops.some((o) => OPS_TALK.test(o))) continue;
    const ref = tidy(x.ref, 12).toUpperCase().replace(/^#/, "");
    if (out.some((p) => p.ref === ref || p.name === name)) continue;
    const stock = ctx.stocks.find((s) => s.ref === ref);
    const fx = ref === "FX" ? ctx.quotes.find((q) => q.name === "원/달러") : undefined;
    if (stock) {
      if (Math.abs(stock.pct) < POINT_MOVE_MIN || stock.pct > 0 !== (side === "up")) continue;
      // '메모리주 약세'처럼 회사 이름 없이 말한 방향도 값과 견준다
      if (moveMismatch(`근거 ${name}`, [{ name: /근거/, pct: stock.pct }])) continue;
      out.push({ ref, name, reach, side, quote: { name: stock.name, pct: stock.pct } });
    } else if (fx) {
      // 원화 강세 = 원/달러 하락
      if (Math.abs(fx.pct) < FX_MOVE_MIN || moveMismatch(name, [{ name: /원\/달러|환율|달러(?!\/)/, pct: fx.pct }, { name: /원화/, pct: -fx.pct }])) continue;
      out.push({ ref, name, reach, side, quote: { name: fx.name, pct: fx.pct } });
    }
    else if (ref === "US10Y" || (/^\d+$/.test(ref) && ctx.ids.has(Number(ref)))) out.push({ ref, name, reach, side });
  }
  return out.slice(0, POINTS_MAX).map((p) => ({ name: p.name, reach: p.reach, side: p.side, ...(p.quote ? { quote: p.quote } : {}) }));
}

const WEEK = "일월화수목금토";
/** 직전 거래일을 부르는 말: 바로 어제면 '어제', 아니면 '금요일' */
export const lastDayName = (day: string, date: string): string => (addDays(date, -1) === day ? "어제" : `${WEEK[new Date(`${day}T00:00:00Z`).getUTCDay()]}요일`);

/**
 * 개장 뒤 볼 것 한 줄: '9시 개장 뒤, 외국인이 반도체를 사는지 보기'와 전 거래일 외국인 순매수. 업종을 모르면 외국인이 이어서 사는지(다시 사는지)로.
 * 사흘 넘게 이어졌으면 연속 일수로 쓴다. 수급을 못 받았으면 볼 것만
 */
export function openWatch(date: string, sector: string, flow: FlowDay | null, streak: { sign: number; run: number } | null): PreviewWatch {
  const open = openingLabel(date).replace("오전 ", "");
  const bought = !!flow && flow.foreign > 0;
  const text = `${open} 개장 뒤, 외국인이 ${sector ? `${josa(sector, "을", "를")} 사는지` : bought ? "이어서 사는지" : "다시 사는지"} 보기`;
  if (!flow || flow.foreign === 0) return { text };
  const when = lastDayName(flow.day, date);
  const side = bought ? "순매수" : "순매도";
  const amount = wonText(Math.abs(flow.foreign)).replace(/^\+/, "");
  return { text, note: streak && streak.run >= 3 ? `외국인은 ${when}까지 ${streak.run}거래일 연속 ${side}` : `외국인은 ${when} 코스피 ${amount} ${side}` };
}

/** 시장 운영 소식 한 줄을 제목과 덧붙임으로: '오늘 배당락, 오늘 산 주식부터…' → ['오늘 배당락', '오늘 산 주식부터…'], '…까지(배당 기준일이…)' → 괄호 안이 덧붙임 */
export function opsParts(line: string): { title: string; note?: string } {
  const comma = /^(.+?),\s(.+)$/.exec(line);
  if (comma) return { title: comma[1]!, note: comma[2]! };
  const paren = /^(.{8,}?)\(([^()]{2,})\)$/.exec(line);
  return paren ? { title: paren[1]!.trim(), note: paren[2]! } : { title: line };
}

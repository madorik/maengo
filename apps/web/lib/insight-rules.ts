// 맞춤 인사이트(오늘의 흐름·맞춤 체크)의 근거 번호·꼬리표·거르기 규칙(2026-11-13 품질 검토, 맹고-문서/오늘의-흐름.md).
// 서버 없이 시험할 수 있게 lib/server/briefing-insight.ts에서 뺐다(lib/__tests__/insight-rules.test.ts).
//
// 검토에서 본 문제와 여기서 막는 것:
// - 꼬리표를 AI가 지어냈다('관심 있는 반도체'라고 답한 적 없는 회원, 읽은 게 0개인데 '자주 보는 정치') → 근거에 번호를 주고 꼬리표는 서버가 붙인다
// - 때를 짐작했다(오늘 들은 소식을 '지난주 들은') → 최근 소식에 때를 붙여 주고, 근거에 없는 '지난주'는 지운다
// - 27개 중 25개가 '지켜보세요'로 끝났다 → 맞춤 체크 끝의 막연한 관찰 권유 문장을 잘라 내고, 그것뿐이면 버린다
// - 분야만 아는 회원에게 문화·정치 소식을 돈에 억지로 이었다(미술관 관람객 → 소비, 감찰 → 종부세) → 분야만 근거면 돈 쪽 소식만
// - 정치 소식을 증시 심리로 이었다('정국 혼란이 투자 심리를 위축') → 요약에 증시 얘기가 없는 정치 소식은 증시로 잇지 않는다
import { flatAmounts } from "@maengo/core/amount";
import type { ContextFact } from "@maengo/core/context";
import { isCoin, isMarketShock, isSideStory, isUsMarketShock, type CarryNote } from "@maengo/core/feed";
import { MARKET_HOLIDAYS, addDays, isMarketClosedDate } from "@maengo/core/kst";
import { domesticMarket } from "@maengo/core/market-call";
import { tidyEllipsis } from "@maengo/core/title";

export type BasisKind = "recent" | "fact" | "section" | "keyword";

/** 맞춤 체크·흐름을 회원과 잇는 근거 하나. id는 AI에게 주는 번호(F1·R2·S1·K1) */
export interface Basis {
  id: string;
  kind: BasisKind;
  /** 꼬리표(서버가 붙인다). recent는 AI가 준 대상 이름을 붙여 완성한다 */
  label: string;
  /** AI에게 주는 한 줄 */
  line: string;
  /** recent: 때('오늘 아침'·'어제'·'3일 전')와 한 일('들은'·'읽은'·'북마크한'), 며칠 전인지, 소식 번호 */
  when?: string;
  verb?: string;
  days?: number;
  clusterId?: number;
}

/** 분야만 근거일 때 맞춤 체크를 고를 수 있는 소식 종류(돈으로 닿는 길이 있는 것) */
export const MONEY_CATEGORIES: ReadonlySet<string> = new Set(["finance", "realestate", "crypto", "business"]);

/** 최근 7일 읽거나 들은 소식이 이만큼은 돼야 '자주 보는'이라고 부른다(아니면 '고른 ○○ 분야') */
export const SEEN_MIN = 3;

/** 이어지는 이야기로 보는 묶음 중심 벡터 코사인(2026-11-13 실제로 이어진 쌍 0.72~0.83, 상관없는 쌍 0.52~0.68) */
export const LINK_COSINE = 0.72;

/** 돈 쪽 사정(맞춤 체크에서 일 다음으로 먼저 쓴다) */
const MONEY_KEYS = new Set(["stock", "stock_market", "crypto", "loan", "savings", "overseas_pay", "home", "apply", "housing", "buy_plan", "region"]);
const WORK_KEYS = new Set(["job", "dev_area", "trade", "work_type"]);
/** 닿는 길이 없는 답(안 해요·없어요): 근거로는 쓰지 않고 참고로만 준다 */
const NEGATIVE = new Set(["no", "none", "rarely"]);

/** 칩 이름만으로는 뜻이 안 서는 답의 꼬리표('해요' → '주식') */
const SHORT: Record<string, string> = {
  "stock:yes": "주식",
  "stock_market:kr": "국내 주식",
  "stock_market:us": "미국 주식",
  "stock_market:both": "국내·미국 주식",
  "crypto:yes": "코인",
  "loan:variable": "변동금리 대출",
  "loan:fixed": "고정금리 대출",
  "savings:deposit": "예적금",
  "savings:invest": "투자해 둔 돈",
  "savings:both": "예적금·투자",
  "overseas_pay:often": "잦은 해외 결제",
  "overseas_pay:sometimes": "해외 결제",
  "home:one": "1주택",
  "home:multi": "다주택",
  "apply:yes": "청약 준비",
  "housing:own": "자가",
  "housing:jeonse": "전세",
  "housing:monthly": "월세",
  "buy_plan:yes": "집 살 계획",
  "region:seoul": "서울",
  "region:metro": "경기·인천",
  "region:other": "수도권 밖",
  "trade:yes": "수출입 일",
  "commute:car": "자가용 출퇴근",
  "commute:transit": "대중교통 출퇴근",
  "car:fuel": "휘발유·경유 차",
  "car:ev": "전기·하이브리드 차",
  "ai_tool:daily": "매일 쓰는 AI 도구",
  "ai_tool:sometimes": "일에 쓰는 AI 도구",
  "work_type:employee": "회사 일",
  "work_type:self": "자영업",
  "work_type:freelance": "프리랜서 일",
};

/** 사정 하나의 꼬리표 */
export function factLabel(f: ContextFact): string {
  if (f.key === "focus") return `신경 쓰는 ${f.label}`;
  if (f.key.startsWith("int_")) return `관심 있는 ${f.label}`;
  const short = SHORT[`${f.key}:${f.value}`];
  if (short) return short;
  if (f.key === "job") return `${f.label} 일`;
  if (f.key === "kids") return `${f.label} 자녀`;
  if (f.key === "kbo_team") return `${f.label} 응원`;
  return f.label;
}

/**
 * 사정을 근거(F1…)와 참고로 나눈다. 차례: 신경 쓰는 경제 부문 → 일 → 돈 사정 → 고른 관심 → 생활.
 * 분야를 통째로 고른 관심(온보딩 카드 한 번)은 무엇에 관심 있는지 알려 주지 않아 뺀다(분야 근거 S로 이미 들어간다)
 */
export function factBases(facts: ContextFact[]): { bases: Basis[]; notes: string[] } {
  const rank = (f: ContextFact) => (f.key === "focus" ? 0 : WORK_KEYS.has(f.key) ? 1 : MONEY_KEYS.has(f.key) ? 2 : f.key.startsWith("int_") ? 3 : 4);
  const usable = facts.filter((f) => !f.whole && !NEGATIVE.has(f.value)).sort((a, b) => rank(a) - rank(b));
  const notes = facts.filter((f) => !f.whole && NEGATIVE.has(f.value)).map((f) => f.fact);
  return { bases: usable.map((f, i) => ({ id: `F${i + 1}`, kind: "fact", label: factLabel(f), line: f.fact })), notes };
}

/** 최근 본 소식 하나 */
export interface RecentRead {
  clusterId: number;
  title: string;
  /** 듣거나 읽은 때(ISO). 둘 다 있으면 늦은 쪽 */
  at: string;
  listened: boolean;
  read: boolean;
  starred: boolean;
}

/** 브리핑 날짜(한국 날짜 YYYY-MM-DD)에서 본 때: '오늘 아침'·'오늘'·'어제'·'그제'·'n일 전' */
export function whenOf(atIso: string, date: string): { when: string; days: number } {
  const kst = new Date(Date.parse(atIso) + 9 * 3600_000);
  const day = kst.toISOString().slice(0, 10);
  const days = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86_400_000);
  if (days <= 0) return { when: kst.getUTCHours() < 12 ? "오늘 아침" : "오늘", days: 0 };
  if (days === 1) return { when: "어제", days };
  if (days === 2) return { when: "그제", days };
  return { when: `${days}일 전`, days };
}

/** 최근 본 소식을 근거(R1…)로. 꼬리표는 AI가 준 대상 이름으로 recentLabel이 완성한다 */
export function recentBases(reads: RecentRead[], date: string): Basis[] {
  return reads.map((r, i) => {
    const { when, days } = whenOf(r.at, date);
    const verb = r.starred ? "북마크한" : r.listened ? "들은" : "읽은";
    const how = [r.listened && "끝까지 들음", r.read && "열어 봄", r.starred && "북마크"].filter(Boolean).join("·");
    return { id: `R${i + 1}`, kind: "recent", label: `${when} ${verb} 소식`, line: `(${when}, ${how}) ${r.title}`, when, verb, days, clusterId: r.clusterId };
  });
}

/** 분야 근거(S1…): 최근 본 게 적으면 '자주 보는'이 아니라 '고른 ○○ 분야' */
export function sectionBases(sections: string[], seen: boolean): Basis[] {
  return sections.map((s, i) => {
    const label = seen ? `자주 보는 ${s}` : `고른 ${s} 분야`;
    return { id: `S${i + 1}`, kind: "section", label, line: label };
  });
}

/** 직접 넣은 키워드 근거(K1…) */
export function keywordBases(keywords: string[]): Basis[] {
  return keywords.map((k, i) => ({ id: `K${i + 1}`, kind: "keyword", label: `내 키워드 ${k}`, line: `직접 넣은 키워드: ${k}` }));
}

/** 꼬리표 완성: recent는 '오늘 아침 들은 엔비디아 소식'처럼 AI가 준 대상 이름(2~10자)을 넣는다 */
export function basisLabel(b: Basis, topic: string): string {
  if (b.kind !== "recent") return b.label;
  const t = topic.replace(/\s+/g, " ").trim().replace(/\s*소식$/, "").slice(0, 10);
  return t ? `${b.when} ${b.verb} ${t} 소식` : b.label;
}

function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!;
    na += a[i]! * a[i]!;
    nb += b[i]! * b[i]!;
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/** 오늘 소식과 이어지는 최근 소식(묶음 중심 벡터 코사인 LINK_COSINE 이상). 오늘 소식 번호 → 최근 근거 번호들 */
export function findLinks(today: { id: number; vec: number[] | null }[], recent: { basisId: string; vec: number[] | null }[]): Map<number, string[]> {
  const out = new Map<number, string[]>();
  for (const t of today) {
    if (!t.vec) continue;
    const hits = recent
      .filter((r) => r.vec)
      .map((r) => ({ id: r.basisId, c: cosine(t.vec!, r.vec!) }))
      .filter((x) => x.c >= LINK_COSINE)
      .sort((a, b) => b.c - a.c)
      .map((x) => x.id);
    if (hits.length) out.set(t.id, hits.slice(0, 2));
  }
  return out;
}

/** 관찰만 권하는 막연한 끝맺음('흐름을 지켜보세요', '어떤 영향을 줄지 확인해 보세요') */
const VAGUE = new RegExp(
  [
    "지켜보세요",
    "지켜봐 보세요",
    "지켜봐야 해요",
    "지켜볼 만해요",
    "지켜보는 게 좋아요",
    "살펴보세요",
    "살펴봐야 해요",
    "살펴보는 것이 좋아요",
    "살피면 좋아요",
    "살필 필요가 있어요",
    "주시해 보세요",
    "주시하세요",
    "모니터링해 보세요",
    "눈여겨보세요",
    "눈여겨볼 만해요",
    "주목해 보세요",
    "주목하세요",
    "관심을 두고[^.]*",
    "(흐름|추이|동향|변동성|움직임|분위기)[을를]? ?(계속 |차분히 |꾸준히 |주의 깊게 )?확인해 보세요",
    "(어떤 영향|어떤 변화|어떤 변수|어떤 파장|어떻게 [^.]{0,20})[^.]{0,40}확인해 보세요",
    "확인할 필요가 있어요",
    "지켜볼 필요가 있어요",
    "중요해요",
    // 평어로 쓰는 근거 칸(2026-12-19)
    "지켜봐야 한다",
    "지켜볼 필요가 있다",
    "확인할 필요가 있다",
    "주목된다",
    "중요하다",
  ].join("|") + "\\.?$",
);

/** 맞춤 체크 글 끝의 막연한 관찰 권유 문장을 잘라 낸다. 다 잘리면 빈 문자열(그 맞춤 체크는 버린다) */
export function trimVague(text: string): string {
  const sentences = text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
  while (sentences.length && VAGUE.test(sentences[sentences.length - 1]!)) sentences.pop();
  return sentences.join(" ");
}

const MARKET = /증시|주가|코스피|코스닥|투자 심리|주식/;

/** 정치 소식을 증시로 잇는지(요약에 증시 얘기가 없는데) */
export function politicsToMarket(category: string | undefined, itemText: string, text: string): boolean {
  return category === "politics" && MARKET.test(text) && !MARKET.test(itemText);
}

/** 근거에 없는 때·분야 말 바로잡기: 읽은 게 적으면 '자주 보는' → '고른', 5일 넘은 최근 소식이 없으면 '지난주' 지우기 */
export function fixClaims(text: string, opts: { seen: boolean; oldest: number }): string {
  let t = text;
  if (!opts.seen) t = t.replace(/자주 보는/g, "고른");
  if (opts.oldest < 5) t = t.replace(/지난주(에|에도)?\s*/g, "");
  return t;
}

const READ_CLAIM = /(오늘 아침|오늘|어제|그제|지난주|지난번|최근|\d+일 전)(에)? ?(끝까지 )?(들은|읽은|본|북마크한|확인한|접한)/g;

/** 근거가 최근 소식이면 글 속 '○○ 들은/읽은'의 때와 한 일을 근거대로(검토: 오늘 들은 걸 '어제 들은', 읽기만 한 걸 '6일 전 들은') */
export function alignReadClaim(text: string, b: Basis | undefined): string {
  if (!b || b.kind !== "recent") return text;
  return text.replace(READ_CLAIM, `${b.when} ${b.verb}`);
}

/** 가졌다고 알려 준 사정(주식을 해요·대출이 있어요·집이 한 채 등) */
const HOLDING_FACT = /주식을 해요|주식\((국장|미장)\)을 해요|주식을 다 해요|코인을 해요|대출이 있어요|집이 (한|두) 채|자기 집에 살아요|예적금으로 모아요|투자로 모아요|반반 해요/;

/** 가졌다고 알려 주지 않았는데 '보유한'이라고 단정하는 말을 뺀다(검토: 키워드 '종부세'로 '보유한 부동산의 세 부담') */
export function dropOwnership(text: string, b: Basis): string {
  if (b.kind === "fact" && HOLDING_FACT.test(b.line)) return text;
  return text.replace(/(보유한|보유 중인|가지고 있는|갖고 있는) /g, "");
}

/** 회원을 가리키는 꾸밈말: 하시는·신경 쓰는·관심 있는(사정 이름 앞에 붙는 것) */
const MEMBER_MODIFIER = /(하시는|신경 쓰(시)?는|관심 있(으신|는)|관심 가는) /g;

/**
 * 브리핑 큰 제목(핵심 요약 타이틀, 형식 13)엔 회원을 가리키는 꾸밈말(하시는·신경 쓰는·관심 있는·어제 들은)을 쓰지 않고 사정 이름만 남긴다
 * (2026-12-01 사용자 '하시는, 신경 쓰는 이런 걸로 핵심 요약 타이틀에 넣지 마'). 예: '하시는 미국 주식, …' → '미국 주식, …'.
 * '어제 들은 소식, …'처럼 꾸밈말을 떼면 남는 게 없는 머리는 통째로 뗀다. 전에는 '하시는'을 '~해요'로 알려 준 사정에만 뒀다(2026-11-16).
 * 두 마디 사이 '…'는 나쁜 소식에만 남긴다(2026-12-10 사용자 '나쁜 소식에만 ... 붙여도 돼'). bad: 제목 성격이 minus인지(모르면 글로 가른다)
 */
export function plainHeadline(text: string, bad?: boolean): string {
  return tidyEllipsis(text, bad)
    .replace(new RegExp(`^${READ_CLAIM.source} ?소식, ?`), "")
    .replace(new RegExp(`${READ_CLAIM.source} `, "g"), "")
    .replace(MEMBER_MODIFIER, "")
    // 분야 이름 머리말('경제 분야, ~')은 맞춤 근거가 아니라 떼어 낸다(2026-12-07 운영, 맹고는 경제·부동산만 다뤄 모두 같은 말이 붙는다)
    .replace(/^[가-힣A-Za-z/·]+ 분야, ?/, "")
    .trim()
    // 큰 제목엔 마침표를 찍지 않는다(2026-12-04 운영: '국내 주식 가격 변동이 커지고 있어요.')
    .replace(/[.。]+$/, "");
}

/** 꼬리표에서 사정 이름이 아닌 말(누구 이야기인지 가르지 못한다) */
const LABEL_STOP = new Set(["신경", "쓰는", "관심", "있는", "내", "키워드", "오늘", "아침", "어제", "그제", "들은", "읽은", "북마크한", "자주", "보는", "고른"]);

/**
 * 제목에 근거 사정의 말(꼬리표 낱말)이 하나라도 있는지(형식 13). 없으면 제목만 보고 누구 이야기인지 알 수 없다
 * (2026-11-16 사용자: '나에게' 같은 꼬리표 말고 글만 보고 나한테 주는 인사이트인지 알아야 한다)
 */
export function mentionsBasis(text: string, label: string): boolean {
  const words = label
    .split(/[\s·]+/)
    .map((w) => w.replace(/(소식|일)$/, ""))
    .filter((w) => w.length >= 2 && !LABEL_STOP.has(w));
  return !words.length || words.some((w) => text.includes(w));
}

const numbersIn = (t: string) => (t.match(/\d[\d,.]*/g) ?? []).map((n) => n.replace(/,/g, "").replace(/\.$/, ""));

/** 글 속 숫자 가운데 소식 글에 없는 것이 있는지(지어낸 숫자). 쉼표는 떼고 수 하나씩 견준다(소수점 아래를 뗀 것은 같은 수로 본다: 42.51 → 42) */
export function unknownNumber(text: string, source: string): boolean {
  const missing = (t: string, s: string) => {
    const src = new Set(numbersIn(s));
    return numbersIn(t).some((n) => !src.has(n) && ![...src].some((x) => x.startsWith(`${n}.`)));
  };
  // 자료가 '4만4천619달러'·'1만2천원'처럼 천을 섞어 적었으면 한 표기로 모아 다시 본다(2026-12-27: 맞는 숫자가 지어낸 숫자로 걸려 칸이 빠졌다)
  return missing(text, source) && missing(flatAmounts(text), flatAmounts(source));
}

/** 맞춤 체크 차례: 이어지는 이야기 → 신경 쓰는 경제 부문·일·경제 사정 → 최근 소식 → 키워드 → 분야 */
export function basisRank(b: Basis, linked: boolean): number {
  if (b.kind === "recent") return linked ? 0 : 2;
  if (b.kind === "fact") return 1;
  if (b.kind === "keyword") return 3;
  return 4;
}

/** 화면 글에 '돈'을 쓰지 않는다(2026-11-13 사용자: '관심 있는 경제 부문'처럼 돌려 말한다). 지시해도 나오는 '돈 쪽'을 '경제 쪽'으로, '우리 장'을 '국내 증시'로(2026-12-29) */
export function plainWords(text: string): string {
  return groupDigits(domesticMarket(text.replace(/돈 쪽/g, "경제 쪽")));
}

/**
 * 소수점 있는 네 자리 넘는 수에 세 자리 쉼표(2026-12-07 운영: 같은 날 알림 본문은 '5223.94에 마감', 숫자판은 '5,223.94'로 섞였다).
 * 소수점 없는 수('2026년'·'5000선'·'1만 2000원')는 그대로 둔다
 */
export function groupDigits(text: string): string {
  return text.replace(/(?<![\d,.])\d{4,}(?=\.\d)/g, (n) => n.replace(/\B(?=(\d{3})+$)/g, ","));
}

/**
 * 연예 기사 같은 낚시 말(알림 한 줄에 쓰지 않는다). 충격·쇼크·공포·폭탄 같은 경제 헤드라인 말은 2026-12-10부터 쓴다
 * (사용자 '다른데는 금리 올려서 공포다, 뭐 이런식으로 자극적인 타이틀을 걸어')
 */
// 결과를 일부러 가리는 말('충격 반전'·'알고 보니'·'이유는'·'그 정체')도 낚시다(2026-12-19 제목 점검)
const BAIT = /경악|헉|대박|역대급|소름|난리|미쳤|실화|충격\s?반전|알고\s?보니|이유는|그\s?이유|그\s?정체|정체는/;
/**
 * 사고팔기를 묻거나 권하는 말. 일반 투자 권유 거르기(INVESTING_ADVICE)는 '매도'만 봐도 지워
 * '매도 사이드카까지 간 이유' 같은 사실 문장이 버려졌다(2026-11-26 시험) → 알림 한 줄은 권유 꼴만 본다
 */
// '저가 매수세가 들어와 낙폭을 줄였어요'는 사실이라 '저가 매수세'는 거르지 않는다(2026-11-27 시험)
const PUSH_ADVICE = /살까|팔까|사야|팔아야|사 볼|사 보세요|팔아|매수할|매도할|매수 타이밍|매도 타이밍|저가 매수(?!세)|담아야|담을 때|들어갈 때|손절|익절|포트폴리오|비중|리밸런싱/;
/**
 * 알림 한 줄이 이보다 길면 잠금 화면에서 잘리니 버린다(그 알림은 후보 줄이나 첫 흐름의 핵심 사실로).
 * 2026-12-19 제목 점검: 아이폰 잠금 화면 굵은 줄은 18자 안팎에서 잘려 28 → 24
 */
export const PUSH_MAX = 24;
/** 알림 둘째 줄(본문) 저장 상한. 실제 알림에는 잠금 화면 한 줄(한글 19자 너비)에 드는 마디만 쓴다(pipeline push-copy bodyLine, 2026-12-25 '서브텍스트도 한줄로 핵심만') */
export const PUSH_NOTE_MAX = 40;
/** 앱 안내 말: 알림에는 핵심 이슈만(2026-11-27 사용자: 소식 몇 개, 출근길 브리핑 이런 내용 쓰지 마) */
const PUSH_META = /브리핑|소식\s*\d+\s*개|도착했|맹고/;
/** '돈'이라는 말(사용자 2026-11-13·12-09 '돈이라는 말은 좀 너무 대놓고'): 알림을 세게 쓰면서 '내 돈'·'돈 몰린다'가 나올 수 있어 거른다 */
const PUSH_MONEY = /(?:^|[\s…,·])돈(?:[이을은도줄]|\s|$)/;

function pushText(raw: string): string {
  // 두 마디 사이 '…'는 나쁜 소식에만, 나머지는 쉼표로(2026-12-10 사용자 '좋은글에 … 붙이니까 나쁜 의미같잖아' → '나쁜 소식에만 ... 붙여도 돼', @maengo/core/title)
  return tidyEllipsis(plainWords(raw))
    .replace(/[!！]+/g, "")
    .replace(/["'“”‘’`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** 존댓말로 끝난 줄(2026-12-19 사용자 '존댓말은 빼고 기사 제목처럼'): 알림은 명사나 '~다'로 끝낸다 */
const POLITE_END = /(?:요|니다)[.!]?$/;
/** 부호 붙은 등락률 뒤에 같은 뜻의 동사를 겹친 줄('나스닥 +1.48% 올랐다', 2026-12-19 모델 시험) */
const SIGN_TWICE = /[+−-]\d[\d.,]*%p?\s*(?:올랐|내렸|상승했|하락했|뛰었|떨어졌)/;

/** 물음·투자 권유·낚시 말·앱 안내 말·소식에 없는 숫자·존댓말 끝·부호와 동사 겹침이면 알림에 못 쓴다 */
function badPush(text: string, source: string): boolean {
  // 물음으로 쓰지 않는다(2026-11-26 사용자: 왜 이렇게 물음표로 끝내)
  return /[?？]/.test(text) || PUSH_ADVICE.test(text) || BAIT.test(text) || PUSH_META.test(text) || PUSH_MONEY.test(text) || POLITE_END.test(text) || SIGN_TWICE.test(text) || unknownNumber(text, source);
}

/**
 * 오늘의 이슈 줄 제목 거르기(2026-12-10 사용자 '오늘의 이슈 분석 타이틀도 개선하고'): 줄 제목을 '테슬라 합병 결렬 쇼크'처럼 헤드라인 꼴로 쓰게 하면서
 * 숫자가 들어가니 알림 한 줄과 같이 본다. 느낌표·따옴표는 떼고, 물음·권유·낚시 말·소식에 없는 숫자면 fallbacks(칸 숫자 이름표 → 판단 낱말 → 대표 소식 제목) 가운데 첫 것.
 * 두 마디 사이 '…'는 나쁜 소식에만 남긴다(2026-12-10). bad: 그 흐름의 성격이 minus인지(모르면 글로 가른다)
 */
export function cleanRowTitle(raw: string, source: string, fallbacks: readonly string[], bad?: boolean): string {
  const text = tidyEllipsis(raw.replace(/[!！"“”‘’']/g, "").replace(/\s+/g, " ").trim(), bad).replace(/[.。]+$/, "");
  if (rowTitleOk(text, source)) return text;
  // 대신 쓰는 대표 소식 제목도 기사 버릇('회복…ETF 유입')이면 같은 기준으로
  return tidyEllipsis(fallbacks.find((t) => t.trim()) ?? text, bad);
}

/** 줄 제목으로 쓸 수 있는지: 물음·권유·낚시 말·소식에 없는 숫자가 없어야 한다(cleanRowTitle의 거르기, 브리핑 검수가 고친 줄 제목도 이것을 넘어야 넣는다) */
export function rowTitleOk(text: string, source: string): boolean {
  return !!text && !/[?？]/.test(text) && !PUSH_ADVICE.test(text) && !BAIT.test(text) && !unknownNumber(text, source);
}

/**
 * 알림 제목 거르기(형식 16·17). 느낌표·따옴표를 빼고, 길거나 badPush면 빈 문자열(→ 첫 흐름의 핵심 사실로).
 * 형식 17(2026-11-27 사용자: 그냥 핵심 이슈를 보내야 해, 코스피 5000선 붕괴처럼)부터 제목은 사건 그대로라
 * 앞에 회원 사정 이름(labels: '국내 주식' 등)을 붙였으면 떼고, '국내 주식에 ~'처럼 사정에 주는 해석으로 쓰면 버린다
 */
export function cleanPushLine(raw: string, source: string, labels: readonly string[] = []): string {
  let text = pushText(raw);
  for (const label of labels) {
    if (!label || !text.startsWith(label)) continue;
    const rest = text.slice(label.length);
    if (/^\s*[,，]\s*/.test(rest)) text = rest.replace(/^\s*[,，]\s*/, "");
    else if (/^(에|에서|엔)\s/.test(rest)) return "";
  }
  if (!text || text.length > PUSH_MAX || badPush(text, source)) return "";
  return text;
}

/** 뒷말이 이어져야 하는 마디 끝. '삼성전자 신고가 경신에도, 코스피 2% 하락 마감'에서 앞 마디만 남으면 정작 큰일이 사라진다(2026-12-27 검토) */
const DANGLING = /(?:에도|지만|는데|은데|(?<![최신보경광재])고|며|면서|[하되]자|으나|에서|\s속|\s뒤|\s후|\s전|에|이어)$/;

/**
 * 알림 제목 고르기: AI가 고른 줄 → 후보 줄 → 한두 글자 넘친 줄의 앞 마디('현대차 15.23% 급등, 코스피 2.72%↑'는 25자라 앞 마디만) → 첫 이슈 줄 제목.
 * 2026-12-27 연습에서 후보 셋이 모두 25자라 알림 제목이 비어 핵심 사실(30자, 잠금 화면에서 잘림)이 나갈 뻔했다. stale은 지난 일을 오늘 일처럼 쓴 줄
 */
export function pickPushLine(lines: readonly string[], rowTitle: string, source: string, labels: readonly string[] = [], stale: (t: string) => boolean = () => false): string {
  const whole = lines.filter(Boolean);
  const heads = whole.map((t) => t.split(/[,，]\s|…/)[0]!.trim()).filter((t, i) => t !== whole[i]!.trim() && t.length >= 8 && !DANGLING.test(t));
  return [...whole, ...heads, rowTitle].map((t) => cleanPushLine(t, source, labels)).find((t) => t && !stale(t)) ?? "";
}

/** 'M월 D일'·'지난 D일'(날짜, 'YYYY-MM-DD' 브리핑 날짜 기준으로 해를 정한다) */
const DATE_IN = /(?:(?:(\d{4})년\s?)?(\d{1,2})월\s?(\d{1,2})일|지난\s?(\d{1,2})일)/g;

function datesIn(text: string, date: string): number[] {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const out: number[] = [];
  for (const x of text.matchAll(DATE_IN)) {
    let month = x[2] ? Number(x[2]) : m;
    const day = Number(x[3] ?? x[4]);
    // '지난 28일'인데 오늘이 7일이면 지난달
    if (!x[2] && day > d) month -= 1;
    // 1월 브리핑의 '12월 30일'은 지난해, 12월 브리핑의 '1월 10일'은 새해. 해가 적혀 있으면 그 해
    const year = x[1] ? Number(x[1]) : month > m + 1 ? y - 1 : month < m - 6 ? y + 1 : y;
    out.push(Date.UTC(year, month - 1, day));
  }
  return out;
}

/**
 * 알림 한 줄이 지난 일을 오늘 일처럼 보내는지(2026-12-07 운영: 12월 6일 '급락장에도 실적 안정주는 올랐다' 분석 기사의 끝 문장
 * '코스피는 12월 4일 5.01% 하락'으로 월요일 아침 알림이 '코스피 5.01% 급락'). 브리핑 날짜 전전날보다 앞선 날짜가 줄에 있거나,
 * 줄의 숫자가 소식 글에서 그렇게 지난 날짜가 붙은 문장에만 나오면 지난 일로 본다. source는 줄(제목·요약·문단)을 줄바꿈으로 나눠 준다
 * (제목은 날짜가 없으니 제목에 나온 숫자는 그 소식이 새로 알린 것으로 본다).
 * since를 주면 그날부터의 일은 지난 일로 보지 않는다(쉬는 날 뒤 첫 출근길: 쉬는 사이 나온 소식은 알림으로 나간 적이 없다, 2026-12-27)
 */
export function stalePush(text: string, source: string, date: string, since?: string): boolean {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const before = Math.min(Date.UTC(y, m - 1, d - 1), since ? Date.parse(`${since}T00:00:00Z`) : Infinity);
  const old = (t: string) => datesIn(t, date).some((at) => at < before);
  if (old(text)) return true;
  const nums = numbersIn(text.replace(DATE_IN, " "));
  if (!nums.length) return false;
  const sentences = source.split(/(?<=[.!?])\s+|\n+/);
  return nums.some((n) => {
    const has = sentences.filter((s) => numbersIn(s.replace(DATE_IN, " ")).some((x) => x === n || x.startsWith(`${n}.`)));
    return has.length > 0 && has.every(old);
  });
}

/**
 * 알림 본문 거르기(형식 17): 같은 핵심 이슈의 사실 한 줄. 길거나 badPush거나 제목과 같으면 빈 문자열(→ 본문 없이 제목만)
 */
export function cleanPushNote(raw: string, source: string, title: string): string {
  const text = pushText(raw);
  // 제목을 쉼표만 바꿔 되풀이한 본문은 뺀다(12-27 오후 연습: '아이오닉디지털, 비트코인 2,991개 매각' 아래 '아이오닉디지털 비트코인 2,991개 매각')
  const flat = (t: string) => t.replace(/[^가-힣A-Za-z0-9.%]/g, "");
  if (!text || text.length > PUSH_NOTE_MAX || flat(title).includes(flat(text)) || badPush(text, source)) return "";
  return text;
}

// ── 2026-11-28 '정리한 할 일 다 해': 핵심 요약 분석 빈 줄, 막연한 확인거리, 앞서 나온 관련 소식 ──────────

/** 읽는 사람에게 사고팔라·비중을 바꾸라고 권하는 꼴만 막는 거르기. 이번 주 리포트도 같이 써서 공용으로 옮겼다(2026-11-29, @maengo/core/context ADVICE_TO) */
export { ADVICE_TO } from "@maengo/core/context";

/**
 * 언제 무엇으로 확인할지 없는 확인거리('반도체 업황 개선 여부', '외국인·개인·기관 수급', '지수 변동성 축소 여부', '가격 흐름').
 * 숫자(날짜·수치)가 있으면 막연하지 않다고 본다. 운영 11-27~28 확인거리 85개 중 날짜가 있는 건 40개
 */
// '시장 안정 여부'·'증시 진정 여부'도 언제 무엇으로 확인할지 없는 말(2026-12-04 운영: '코스피 급락 뒤 시장 안정 여부')
// '외국인의 반도체 매매'·'중국의 통제 대응'·'보안 강화 현황'·'이익률에 미칠 영향'·'후속 사업 절차'도 언제 무엇이 나오는지 없는 말(2026-12-27 점검, 12-18~27 확인거리)
const VAGUE_WATCH = /(?:업황|수급|흐름|추이|동향|분위기|심리|변동성|움직임|속도|시장|증시|매매|대응|현황|영향|특례|확대\s?적용|후속\s?(?:사업\s?)?(?:절차|조치)|실적\s?(?:회복|개선))(?:\s?(?:개선|회복|축소|확대|변화|안정|진정))?(?:\s?(?:여부|속도|흐름))?$/;
export const vagueWatch = (text: string) => !/\d/.test(text) && VAGUE_WATCH.test(text.trim());

/** 앞서 나온 관련 소식으로 볼 코사인(2026-11-28 운영 확인: 같은 이야기 0.77~0.84, 비슷하기만 한 소식 0.69~0.76) */
export const STORY_COSINE = 0.77;

/** 제목이 같은 이야기인지 볼 때 빼는 흔한 말(움직임·평가 낱말은 다른 이야기에도 나온다) */
const STORY_STOP = new Set(["정부", "대통령", "국내", "해외", "글로벌", "발표", "전망", "우려", "기대", "가능성", "관련", "이후", "최대", "규모", "급등", "급락", "하락", "상승", "반등", "강세", "약세", "주목", "확산", "논란", "검토", "추진", "개선", "강화", "증가", "감소"]);
/**
 * 겹쳐도 같은 이야기라고 하기엔 약한 말. 이것만 겹치면 코사인이 STORY_SURE 이상일 때만 잇는다(2026-11-29 운영 30건 대 보기:
 * 'AI 데이터센터 착공' 흐름에 '정부, AI 활용한 시험 부정행위 차단'(0.77, 'AI'만 겹침)이 흐름 44개 중 14개에 붙었고, '7대 시드 프로젝트 속도'(0.79)는
 * '프로젝트'·'속도'로 붙었다. 'AI'만 겹쳐도 '뉴욕증시, AI 관련주 매수세'(0.82)는 같은 이야기라 아예 빼지는 않는다)
 */
const STORY_WEAK = new Set(["AI", "증시", "시장", "투자", "지수", "산업", "기업", "정책", "프로젝트", "속도", "유입", "매수", "매도", "피해", "지속", "확대", "회복"]);
/** 약한 말만 겹쳐도 잇는 코사인 */
const STORY_SURE = 0.8;
const PARTICLE = /(으로|에서|까지|부터|에게|은|는|이|가|을|를|에|의|로|와|과|도|만)$/;

/** 제목의 낱말(두 글자 넘는 것, 끝 조사 떼고, 흔한 말 빼고) */
function storyWords(title: string): string[] {
  return title
    .split(/[^가-힣A-Za-z0-9]+/)
    .map((w) => (w.length > 2 && /[가-힣]$/.test(w) ? w.replace(PARTICLE, "") : w))
    .filter((w) => w.length >= 2 && !/^\d+$/.test(w) && !STORY_STOP.has(w));
}

export interface StoryCandidate {
  clusterId: number;
  sim: number;
  /** KST 날짜 'YYYY-MM-DD' */
  date: string;
  title: string;
}

/**
 * 흐름의 '앞서 나온 관련 소식'(최근 7일, 오늘 브리핑 전): 코사인 STORY_COSINE 이상이고 제목 낱말이 흐름 글(제목·사실·근거 소식 제목)과
 * 하나 이상 겹치는 것(STORY_SURE 아래면 약한 말(STORY_WEAK) 말고 하나 이상), 하루에 하나(가장 가까운 것), 가까운 차례로 셋 → 날짜 차례로.
 * 벡터만 보면 다른 사고·다른 회사의 비슷한 소식도 0.75 안팎으로 걸렸다(서해안 추돌 ↔ 남해 추돌 0.81은 낱말 '추돌'로 남는다 — 그래서 이름도 '같은 이야기'가 아니라 '관련 소식')
 */
export function pickStory(flowText: string, candidates: StoryCandidate[], limit = 3): StoryCandidate[] {
  const byDay = new Map<string, StoryCandidate>();
  const seen = new Set<number>();
  for (const c of [...candidates].sort((a, b) => b.sim - a.sim)) {
    if (c.sim < STORY_COSINE || seen.has(c.clusterId) || byDay.has(c.date)) continue;
    const shared = storyWords(c.title).filter((w) => flowText.includes(w));
    if (!shared.length || (c.sim < STORY_SURE && shared.every((w) => STORY_WEAK.has(w)))) continue;
    seen.add(c.clusterId);
    byDay.set(c.date, c);
  }
  return [...byDay.values()]
    .sort((a, b) => b.sim - a.sim)
    .slice(0, limit)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** 이슈 시트 '관련 기사'에 더 붙일 후보(DB 함수 related_articles) */
export interface RelatedCandidate {
  clusterId: number;
  sim: number;
  /** 대표 기사 제목·언론사·원문 주소 */
  title: string;
  outlet: string;
  url: string;
  lang?: string | null;
  /** 맹고 요약이 있으면 그 제목(있으면 우리 글 화면으로 연다) */
  summary?: string | null;
  publishedAt?: string | null;
}

/** 관련 기사로 볼 코사인(2026-12-26 운영 12-22~26 이슈 34건 후보로 맞춤) */
export const RELATED_COSINE = 0.72;
/** 이보다 가까우면 같은 사실만 되풀이한 기사라 더 볼 것이 없다 */
const RELATED_SAME = 0.93;
/** 표·시세·속보·방송·사진 기사, 지나간 장중 이야기, 부동산, 종목 권유는 붙이지 않는다 */
const RELATED_SKIP =
  /^\s*[\[<(【][^\])>】]*(?:표|시세|시황|브리핑|팟캐스트|포토|사진|영상|인사|부고|게시판|일지|캘린더|일정|주요\s?뉴스|헤드라인|AI픽|속보|코스피|코스닥)[^\])>】]*[\])>】]|장\s?초반|장중|개장|출발|장종료|%\s?(?:대|안팎)\s?(?:강세|약세|상승세|하락세|급등|급락)|부동산|아파트|집값|분양|청약|전세|추천주|목표가|초고수|익절|장바구니|사야|담아라|팔아라/;

/** 이슈가 그 이야기가 아니면 붙이지 않는 것: 지역 소식, 다른 나라 증시, 코인 기사에 섞인 지표 수치('미국 11월 물가 3.7%, 비트코인 반등') */
const RELATED_ONLY_IF = [/대구|경북|부산|경남|울산|광주|전남|전북|충북|충남|대전|강원|제주/, /비트코인|이더리움|코인|가상자산/, /올댓차이나|(?:홍콩|대만|도쿄|일본|중국|유럽)\s?증시|닛케이/];

const overlap = (a: string[], b: string[]) => {
  if (!a.length || !b.length) return 0;
  const set = new Set(b);
  return a.filter((w) => set.has(w)).length / Math.min(a.length, b.length);
};

/**
 * 이슈마다 더 볼 기사(2026-12-26 사용자 '아쉬운점도 개선해': 근거 소식이 거의 늘 하나라 관련 기사도 하나였다). 가까운 차례로 limit개까지.
 * 낱말이 이슈 글과 겹쳐야 하고(약한 말만 겹치면 STORY_SURE 이상), 이미 보이는 기사·앞서 고른 기사와 제목이 거의 같으면 뺀다.
 * used에 든 묶음은 건너뛰고 고른 것을 넣는다(이슈끼리 같은 기사가 되풀이되지 않게)
 */
export function pickRelated(flowText: string, shownTitles: string[], candidates: RelatedCandidate[], used: Set<number>, limit = 2): RelatedCandidate[] {
  const out: RelatedCandidate[] = [];
  const seen = shownTitles.map(storyWords);
  for (const c of [...candidates].sort((a, b) => b.sim - a.sim)) {
    if (out.length >= limit) break;
    if (c.sim < RELATED_COSINE || c.sim >= RELATED_SAME || used.has(c.clusterId)) continue;
    const title = c.summary || c.title;
    if (!/[가-힣]/.test(title) || RELATED_SKIP.test(c.title) || RELATED_SKIP.test(title) || !/^https?:\/\//.test(c.url)) continue;
    if (RELATED_ONLY_IF.some((re) => re.test(title) && !re.test(flowText))) continue;
    const words = storyWords(title);
    const shared = words.filter((w) => flowText.includes(w));
    if (!shared.length || (c.sim < STORY_SURE && shared.every((w) => STORY_WEAK.has(w)))) continue;
    if (seen.some((s) => overlap(words, s) >= 0.6)) continue;
    used.add(c.clusterId);
    seen.push(words);
    out.push(c);
  }
  return out;
}

/**
 * 제도·용어를 풀이하는 문장('사이드카는 … 잠시 멈추는 장치예요', '시장 안정을 위한 조치예요'). 판단의 근거나 반대 신호가 아니라서 그 칸에서 버린다
 * (2026-12-04 운영: 코스피 4.8% 급락 이슈 8건 모두 근거·반대 신호가 사이드카 풀이였다)
 */
// '위한 ~'은 문장 끝에서만(문장 어디서든 걸려 근거 칸의 사실 문장이 사라졌다, 2026-12-04 리뷰)
export const DEFINITION = /(?:제도|장치|조치|절차|방식|기능|용어)(?:이에요|예요|이다|다)\.?$|위한\s?(?:장치|조치|제도)(?:이에요|예요|입니다|이다|다)?\.?$/;

/** 판단 낱말 끝의 막연한 말·결과 없는 끝맺음(큰 제목에 쓰지 않는다) */
export const VAGUE_RESULT = /(?:커지고 있어요|중요해요|주목돼요|변수예요|부각됐어요|흐름이에요|눈길을 끌어요|커지는 중|중요|주목|변수|부각|눈길)\.?$/;

// ── 이슈 카드(2026-12-04 품질 점검: 같은 날 같은 소식은 모두에게 같은 분석, lib/server/briefing-insight.ts withCards) ──

/** 카드에 담는 이슈 부분(모두에게 같다). 큰 제목·나에게 미치는 의미(effect·tone)·관심 꼬리표·근거 번호는 회원마다 다르니 담지 않는다 */
export const ISSUE_CARD_KEYS = ['kind', 'title', 'fact', 'figure', 'figureNote', 'stance', 'claim', 'reasons', 'counter', 'numbers', 'series', 'watch', 'branches', 'checklist', 'numberNote'] as const;
type CardKey = (typeof ISSUE_CARD_KEYS)[number];

interface CardFlow {
  text: string;
  fact?: string;
  figure?: { value: string; label: string };
  figureNote?: string;
  claim?: string;
  reasons?: string[];
  counter?: string;
  numbers?: { label: string; value: string; note: string }[];
  branches?: { when: string; then: string }[];
  numberNote?: string;
}
export type IssueCard<F extends CardFlow> = Partial<Pick<F, Extract<keyof F, CardKey>>>;

/** 흐름의 이슈 부분만 */
export function issueCardOf<F extends CardFlow>(f: F): IssueCard<F> {
  return Object.fromEntries(ISSUE_CARD_KEYS.filter((k) => (f as Record<string, unknown>)[k] !== undefined).map((k) => [k, (f as Record<string, unknown>)[k]])) as IssueCard<F>;
}

/** 카드 글에 나온 숫자가 다 있는 글(이 회원 흐름의 소식 글 + 시장 숫자)인지 볼 글 */
function cardText(c: Partial<CardFlow>): string {
  return [c.fact, c.figure?.value, c.figureNote, c.claim, ...(c.reasons ?? []), c.counter, ...(c.numbers ?? []).flatMap((n) => [n.value, n.note]), ...(c.branches ?? []).map((b) => b.then), c.numberNote]
    .filter(Boolean)
    .join(' ');
}

/**
 * 흐름의 이슈 부분을 카드로 바꾼다(카드에 없는 칸은 비운다). 카드에 핵심 한 줄이 없거나, 카드의 숫자가 source(이 회원 흐름의 소식 글·시장 숫자)에
 * 없는 게 있으면(묶은 소식이 달라 근거가 없는 숫자) 바꾸지 않는다. 흐름 글(text)은 카드의 핵심 한 줄로
 */
export function mergeIssueCard<F extends CardFlow>(f: F, card: IssueCard<F>, source: string): F {
  const c = card as Partial<CardFlow>;
  if (!c.claim || unknownNumber(cardText(c), source)) return f;
  const cleared = Object.fromEntries(ISSUE_CARD_KEYS.map((k) => [k, undefined]));
  return { ...f, ...cleared, ...card, text: c.claim } as F;
}

// ── 밤사이 미국 증시 급변(2026-12-17 사용자 '코스피, 코스닥, 나스닥, s&p500까지도 급등락 브리핑 해주면 어때?' → 검토 뒤 '이대로 진행해') ──
// 미국 장은 한국 시간 밤 11시 30분~새벽 6시라 따로 알림을 보내면 새벽 알림이 되고, 1시간 뒤 7:10 출근길·9시 국내 급변 알림과 같은 이야기가 겹친다.
// 그래서 알림을 늘리지 않고 출근길 브리핑의 큰 제목·알림 제목·첫 흐름(앵커 첫 꼭지)을 그 급변으로 쓰게 한다.
// 12-11(금) 새벽 미국이 3% 안팎 급락하고 끝났는데 그날 출근길 큰 제목은 '연준 2027년 추가 인상 시사, 금리 부담 장기화'였다.

/** 오늘 출근길 앞에 미국 장이 있었는지: 한국 날짜 하루 전이 미국 평일이고 미국 휴장일이 아니면(화~토 아침) */
export function usSessionOvernight(date: string): boolean {
  const us = addDays(date, -1);
  const day = new Date(`${us}T00:00:00Z`).getUTCDay();
  return day >= 1 && day <= 5 && !MARKET_HOLIDAYS[us]?.usClosed;
}

/**
 * 출근길 브리핑 소식 가운데 밤사이 미국 증시 급변(core/feed isUsMarketShock, 제목이나 한 줄 요약)이 있으면 지시에 붙일 규칙. 없거나 퇴근길이면 빈 문자열.
 * 소식 id만 넘긴다(제목은 소식 목록에 있다)
 */
export function usShockRules(items: readonly { clusterId: number; title: string; short?: string | null }[], date: string, pm: boolean): string {
  if (pm || !usSessionOvernight(date)) return "";
  const ids = items.filter((i) => isUsMarketShock(i.title) || (!!i.short && isUsMarketShock(i.short))).map((i) => i.clusterId);
  if (!ids.length) return "";
  return [
    `[밤사이 미국 증시 급변] 서버가 오늘 소식에서 밤사이 끝난 미국 장의 3% 넘는 급락·급등을 확인했다(소식 id ${ids.join(", ")}). 아래는 위 규칙보다 먼저 지킨다.`,
    "- headline·push·첫 흐름은 이 급변으로 쓴다. 어느 지수가 얼마나 움직였는지(소식 요약에 있는 지수 이름과 등락률 하나)를 넣고, 파장은 오늘 국내 장이나 이 회원 사정(F·K·R)에 오는 것으로 쓴다. 회원 사정에 닿으면 headlineBasis에 그 번호를 쓰고, 닿지 않으면 빈 문자열로 둔다.",
    "- 연준 발언·기업 실적처럼 급변의 원인이 된 소식은 headline으로 따로 고르지 않는다. 원인은 headlineFact와 첫 흐름의 reasons에서 다룬다.",
    "- 이 급변은 밤사이 새로 끝난 미국 장이라 오늘 일이다. 쉬는 날 규칙의 '지난 거래일'(국내 마지막 거래일)과 다르니 그 규칙으로 미루지 않는다.",
    "- 그 급변을 '지난 브리핑 큰 제목'에서 이미 다뤘으면 이 규칙을 따르지 않는다.",
  ].join("\n");
}

/**
 * 밤사이(전날 퇴근길 뒤) 나온 리포트 일정 결과를 출근길 흐름에 꼭 넣는 규칙(2026-12-26 리포트 점검: 12-16·17·24 출근길이 전날 밤 미국 지표 결과를 다루지 않았다.
 * 0시 뒤 결과는 따로 알림을 보내지 않고 출근길이 전한다). names는 일정 이름들, 없으면 빈 문자열
 */
export function overnightResultRules(names: readonly string[]): string {
  if (!names.length) return "";
  return [
    `[밤사이 나온 일정 결과] 이번 주 리포트에서 미리 본 일정의 결과가 밤사이(쉬는 날 뒤면 쉬는 사이) 나왔다: ${names.join(" / ")}. 내용은 '최근 나온 일정 결과'에 있다.`,
    "- 나온 날은 그 줄의 날짜대로 쓴다. 지난밤에 나온 것이 아니면 '간밤'·'밤사이'라고 하지 않는다.",
    "- 이 결과마다 flows에 흐름 하나를 꼭 넣는다(둘이 한 이야기면 하나로). 나온 값과 시장 예상 대비, 그래서 오늘 국내 증시·환율·금리에 무엇이 달라지는지를 쓴다. 그 결과를 다룬 소식이 있으면 그 소식 id를 붙인다.",
    "- 밤사이 미국 증시 급변이 있으면 그 급변이 먼저고, 이 결과는 그 원인이거나 다음 흐름이다. 급변이 없으면 headline 후보에 이 결과를 넣는다.",
    "- 예상대로 나온 결과를 놀란 일처럼 쓰지 않는다.",
  ].join("\n");
}

/** 코인 시세가 하루에 7% 넘게 움직인 제목 */
// '비트코인 해시레이트 14% 하락'은 시세가 아니라 채굴 이야기이고, '한 달 새 19% 하락'은 오늘 움직임이 아니다(12-27 오후 연습: 채굴 소식이 일요일 큰 제목이 됐다)
const COIN_MOVED = /(?:비트코인|이더리움|가상\s?자산|코인)(?![^,…]{0,24}(?:해시레이트|거래량|거래\s?대금|채굴|점유율|보유|수수료|예치|공급|도미넌스|한\s?달|개월|\d일간|올해|연초|고점))[^,…]{0,24}(?<![\d.])(?:[7-9]|[1-9]\d)(?:\.\d+)?%[^,…]{0,8}(?:급락|급등|폭락|폭등|하락|상승|떨어|올라|추락|↓|↑)/;

/**
 * 증시와 먼 소식(생활 제도·보안 사고·읽을거리)을 큰 제목·알림·앞 흐름에 쓰지 않게(2026-12-26 점검: 12-25 퇴근길 큰 제목이 전기차 세제, 둘째 흐름이 출산크레딧이었다).
 * 증시 소식이 둘 이상일 때만 붙인다. 앵커 원고는 흐름을 꼭지로 읽으니 여기서 빠지면 '이 밖에'로 간다. 일요일 오전은 주말 정책이 주인공이라(2026-12-13) 붙이지 않는다
 */
export function sideStoryRules(items: readonly { clusterId: number; title: string; category?: string | null }[], date: string, pm: boolean): string {
  const policyDay = !pm && new Date(`${date}T00:00:00Z`).getUTCDay() === 0;
  // 코인도 시세가 크게 움직인 소식이 아니면(해외 앱의 코인 거래·전망 등) 앞에 세우지 않는다. 일요일 오전도 코인은 뒤로(12-20 연습 큰 제목이 '비트코인 내년 1만~6만 달러 전망')
  const side = items.filter((i) => {
    const c = { title: i.title, topics: [], category: i.category };
    return (!policyDay && isSideStory(c)) || (isCoin(c) && !isMarketShock(i.title) && !COIN_MOVED.test(i.title));
  });
  if (!side.length || items.length - side.length < 2) return "";
  return [
    `[증시와 먼 소식] 소식 id ${side.map((i) => i.clusterId).join(", ")}는 생활 제도·보안 사고·코인 서비스·읽을거리다. 아래는 위 규칙보다 먼저 지킨다.`,
    "- headline·push·flows는 이 소식으로 쓰지 않는다. 증시·금리·환율·물가·기업·에너지·무역 소식에서 고른다. 흐름은 그런 소식으로 2개면 된다.",
    "- 흐름의 근거(reasons)로도 억지로 잇지 않는다.",
  ].join("\n");
}

/** 출근길 브리핑 시각 기준 이만큼(시간) 넘게 지난 소식은 큰 제목으로 쓰지 않는다. 전날 13:10 전 소식은 전날 퇴근길에 이미 나올 수 있었다 */
export const STALE_HEAD_HOURS = 18;
/** 퇴근길(17:10) 기준: 그날 출근길(07:10) 전에 나온 소식은 출근길에 이미 나올 수 있었다(2026-12-25) */
export const STALE_HEAD_HOURS_PM = 10;

/**
 * 출근길 큰 제목이 하루 지난 소식이 되지 않게 지시에 붙일 규칙(2026-12-19 브리핑·리포트 점검 → 사용자 '지금 해도 되는 것들 진행해').
 * 12-18(금) 출근길 큰 제목이 12-17 06:14 기사(미국 12-16 장)였고, 그날 새벽 나스닥 +4.14% 기사는 토요일 큰 제목이 됐다.
 * 미국 장이 있었던 아침(화~토)에만, 새 소식이 하나라도 있을 때만 붙인다(월요일 아침은 주말 소식이 주인공일 수 있다).
 * 퇴근길은 평일(월~금)에만, 그날 출근길 전에 나온 소식을 가린다(2026-12-25 사용자 '지난 소식이 다시 나오는 문제도 수정해'. 주말 오후는 한 주 결산·다음 주 미리 보기라 앞선 소식이 주인공일 수 있다)
 * changed: 앞서 전한 것이 바뀐 소식(core/feed develop, 2026-12-28)은 아침에 나왔어도 지난 소식이 아니다
 */
export function staleHeadRules(items: readonly { clusterId: number; publishedAt?: string | null }[], date: string, pm: boolean, changed: ReadonlySet<number> = new Set()): string {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  if (pm ? weekday === 0 || weekday === 6 : !usSessionOvernight(date)) return "";
  // 쉬는 날 뒤 첫 출근길은 쉬는 사이 나온 큰 소식이 주인공일 수 있다(2026-12-27, 화요일이 첫 거래일인 연휴)
  if (!pm && isMarketClosedDate(addDays(date, -1))) return "";
  const limit = pm ? STALE_HEAD_HOURS_PM : STALE_HEAD_HOURS;
  const ref = Date.parse(`${date}T${pm ? "17" : "07"}:10:00+09:00`);
  const age = (i: { publishedAt?: string | null }) => (i.publishedAt ? (ref - Date.parse(i.publishedAt)) / 3600_000 : NaN);
  const old = items.filter((i) => age(i) > limit && !changed.has(i.clusterId)).map((i) => i.clusterId);
  const fresh = items.filter((i) => age(i) <= limit || changed.has(i.clusterId)).length;
  if (!old.length || !fresh) return "";
  return [
    pm
      ? `[지난 소식] 소식 id ${old.join(", ")}는 퇴근길 기준 ${limit}시간 넘게 지난 소식이다(오늘 출근길 때 이미 나올 수 있었던 것). 아래는 위 규칙보다 먼저 지킨다.`
      : `[지난 소식] 소식 id ${old.join(", ")}는 출근길 기준 ${limit}시간 넘게 지난 소식이다(어제 브리핑 때 이미 나올 수 있었던 것). 아래는 위 규칙보다 먼저 지킨다.`,
    pm ? "- headline·push·첫 흐름은 이 소식으로 쓰지 않는다. 그보다 새 소식(오늘 장중·장 마감 소식)에서 고른다." : "- headline·push·첫 흐름은 이 소식으로 쓰지 않는다. 그보다 새 소식(밤사이·오늘 아침 소식)에서 고른다.",
    "- 이 소식은 다른 흐름이나 근거(reasons)로는 써도 된다.",
  ].join("\n");
}

// ── 미국 장과 국내 증시 엮기(2026-12-24 사용자 '경제 뉴스라고 하면 국내, 해외 특히 미국이랑 엮어서 보는 게 좋지 않나?',
// '미장과 국장을 엮어서 오늘의 증시가 어떻게 흘러갈지 오전에 미리 예측해 주는 거야. 그리고 오후에 브리핑해 주면 좋을 게 뭔지 검토해 봐',
// '전문 애널리스트들의 패턴이나 그들이 보는 데이터들이 무엇인지 … 넣어 봐') ──
// 증권사 장 전 시황·마감 시황의 차례와 애널리스트 아침 노트 규칙(가장 중요한 한 가지 먼저, 기준 시각 적기, 소음 빼기, 지난 전망이 틀렸으면 다음 글에서 한 줄로 인정,
// Anthropic financial-services morning-note·catalyst-calendar)을 공통 브리핑 지시로 옮겼다. 숫자는 lib/server/market-tape.ts가 네이버 증권에서 받은 것만 쓴다.

/**
 * 공통 브리핑 지시에 붙일 장 앞뒤 규칙. 국내 장이 열리는 날만, 숫자판(tape)을 받았을 때만. 출근길은 따로 받는 '오늘 국내 증시'(preview), 퇴근길은 '오늘 국내 증시 마감'.
 * 출근길 예상은 처음(12-24)엔 첫 흐름·큰 제목·알림이었는데 2026-12-25 사용자 '그 메인 텍스트에 예상을 넣지 말고, 밑에 따로 넣어. 오늘의 증시 예상이라는 항목으로'에
 * 큰 제목·흐름은 그날 핵심 소식으로 되돌리고 예상은 따로 받아 큰 제목 아래 칸(components/today/MarketPreview.tsx)에 보인다.
 * 2026-12-29 '1안 다듬은 판' → '예상해주지말자, 퍼센트로하자' → '보합빼고 상승, 하락 비율로': 비율과 이유 두 줄을 서버가 뉴욕 마감으로 계산해 쓰고(odds, core/market-call closeOdds) AI는 장을 가를 업종과 움직일 포인트만 고른다. 비율은 AI에게 주지 않는다.
 * 아침 비율과 실제 종가를 견주는 줄은 화면에서 서버가 그린다. AI에게 주지 않아 흐름·앵커에 '아침 예상이 맞았다' 같은 말이 나오지 않는다
 */
/**
 * 숫자판의 '기록·흐름' 줄(lib/market-tape recordLine, 2026-12-26): 서버가 일별 종가 1년치로 계산한 1년 새 최고·최저, 평소 하루 폭의 몇 배, 며칠째 같은 쪽, 1년 최고치에서 내려온 폭.
 * 등락이 큰지 작은지 말할 때 이 줄을 쓰게 하고, 이 줄에 없는 기록은 짓지 않게
 */
const RECORD_RULE =
  "- '기록·흐름' 줄은 서버가 일별 종가 1년치로 계산한 것이다(1년 새 최고·최저, 평소 하루 폭의 몇 배, 며칠째 같은 쪽, 1년 최고치에서 얼마나 내려와 있는지). 등락이 큰지 작은지는 이 줄의 말 그대로 쓴다('사흘째 하락'·'평소 하루 폭의 2.3배'·'1년 새 최고'). 이 줄에 없는 기록('사상 최고'·'n년 만에 최대')은 소식 요약에 적혀 있을 때만 쓴다. 1년 최고치에서 내려온 폭은 그 지수가 흐름의 주인공일 때만 쓰고 늘어놓지 않는다.";

/**
 * preview(오늘 국내 증시) 쓰는 법. 비율과 그 이유는 서버가 쓴다. 다 쓴 뒤 서버가 숫자 칸·종목 마감과 견줘 어긋난 줄을 버린다(lib/market-preview)
 */
const PREVIEW_RULES = [
  "- preview 쓰는 법. 오늘 코스피가 오를지 내릴지는 서버가 계산해 화면에 따로 보인다. 여기에는 무엇이 오늘 장을 움직일지만 쓰고 어느 쪽으로 갈지는 말하지 않는다. 숫자도 쓰지 않는다(숫자는 서버가 붙인다).",
  "  · sector: 오늘 국내 증시를 가를 업종 하나. 밤사이 숫자나 소식 요약에 근거가 있는 것만, 뚜렷한 것이 없으면 '없음'.",
  "  · points: 오늘 국내 증시를 움직일 것 2~3개, 큰 것부터. 밤사이 뉴욕 종목, 원/달러·금리, 간밤이나 오늘 아침 나온 정책·수급 소식에서 고른다. 서로 다른 이야기로, 할 수 있으면 상승 요인과 하락 요인을 섞는다. 어제 국내 장이 어땠는지는 포인트가 아니다. '시장 운영 소식'에 있는 일(배당락·휴장)은 화면 맨 위에 따로 있으니 넣지 않는다.",
  "    - name: 무슨 일인지 12자 안쪽('메모리주 약세'·'반도체 장비주 강세'·'원/달러 급등'·'연말 양도세 매도 끝'). 오른 것과 내린 것이 섞인 일('반도체주 혼조')은 어느 쪽 요인도 아니니 쓰지 않는다.",
  "    - reach: 국내 어디에 어떻게 닿는지 24자 안쪽('삼성전자·SK하이닉스에 부담'·'국내 장비주에 힘'·'외국인 수급에 부담'). 한 포인트에는 side와 같은 쪽 영향 하나만 쓴다(힘과 부담을 같이 쓰지 않는다). 회사 이름은 누구나 아는 대형주만 쓰고, 수혜주·유망주를 꼽지 않는다.",
  "    - side: 국내 증시에 힘이면 up(상승 요인), 부담이면 down(하락 요인).",
  "    - ref: 근거 하나. '미국 주요 종목' 줄의 대괄호 안 이름(MU·ASML 등, 그 말을 가장 잘 보여 주는 하나), 원/달러면 FX, 미 국채 금리면 US10Y, 소식이면 그 소식 id. 근거가 없으면 그 포인트를 쓰지 않는다. 내린 종목은 down, 오른 종목은 up의 근거로만 쓴다.",
  "  · 마감 지수·몇 % 오를지·오늘 어떻게 끝날지는 말하지 않는다. 사고팔기를 권하지 않는다.",
];

export function marketLinkRules(date: string, pm: boolean, opts: { tape: boolean; odds?: boolean }): string {
  if (!opts.tape || isMarketClosedDate(date)) return "";
  if (!pm) {
    return [
      opts.odds
        ? "[오늘 국내 증시] 출근길은 밤사이 미국 장과 견줘 오늘 국내 증시를 앞두고 볼 것을 따로 보인다(preview). 화면에서 큰 제목 아래 '오늘 국내 증시' 칸에 따로 있다. 아래는 위 규칙보다 먼저 지킨다."
        : "[밤사이 미국 장] 출근길은 밤사이 미국 장과 국내 증시를 엮는다. 아래는 위 규칙보다 먼저 지킨다.",
      "- headline·push·pushNote·flows는 위 규칙대로 오늘의 핵심 소식으로 쓴다. 여기에 '출발 예상'·'흐름 예상' 같은 오늘 장 예상을 쓰지 않는다. 밤사이 뉴욕 마감 자체가 오늘의 가장 큰 소식이면 headline·첫 흐름으로 써도 되지만 일어난 사실과 그 까닭으로만 쓴다('뉴욕 3대 지수 일제히 상승, 미중 휴전 연장 효과'처럼). 오늘 국내 장이 어떨지('국내 증시 안도'·'코스피 훈풍 기대')를 붙이지 않는다.",
      `- flows에 오늘 장 예상 흐름을 따로 만들지 않는다.${opts.odds ? " preview와 같은 말을 흐름에서 되풀이하지 않는다." : ""}`,
      "- '밤사이 숫자'는 서버가 네이버 증권에서 받은 뉴욕 마감 지수·필라델피아 반도체·미국 주요 종목·미국 상장 한국 ETF(EWY)·미 국채 10년 금리·원/달러·전 거래일 코스피 수급이다. 적힌 기준 날짜·시각 그대로 쓰고, 뉴욕 날짜가 어제(현지)가 아니면 '밤사이'라고 쓰지 않는다.",
      "- 미국 회사 주가가 올랐는지 내렸는지는 '미국 주요 종목' 줄이 기준이다. 소식 요약과 다르면 그 줄을 따르고, 오른 회사를 '약세'에, 내린 회사를 '강세'에 넣지 않는다. 같은 업종 안에서 오른 회사와 내린 회사가 섞였으면 '엇갈렸다'고 쓴다(업종 전체 약세·강세로 묶지 않는다). headline·flows도 같다.",
      "- 시간 순서를 지킨다: 밤사이 뉴욕 마감은 오늘 국내 장의 앞선 신호다. 어제 국내 장의 원인으로 쓰거나 '국내 장이 미국을 먼저 반영했다'처럼 거꾸로 쓰지 않는다.",
      "- 수급은 하루치로 방향을 단정하지 않는다. '외국인 n거래일 연속'·'최근 5거래일 합계' 줄이 있으면 그 줄로 며칠 이어진 방향을 쓰고, 없으면 전 거래일 숫자만 사실로 쓴다.",
      RECORD_RULE,
      ...(opts.odds ? PREVIEW_RULES : []),
      "- 어젯밤 예고를 닫는다: '지난 브리핑에서 확인하기로 한 것' 가운데 어젯밤 미국에서 나온 발표(지표·연준 발언·실적)의 결과가 소식이나 '최근 나온 일정 결과'에 있으면, 뉴욕 마감 흐름(없으면 그 결과의 흐름)에서 그 결과를 한 줄로 닫고 followups에도 쓴다. 시장 예상이 함께 있으면 '예상보다 높게·낮게·예상대로' 한마디로(예: '어젯밤 미국 물가, 예상보다 높게 나와 금리 부담 확대'). 결과가 없으면 짐작하지 않는다.",
      "- 미국 소식으로 만든 흐름은 그 일이 국내 어디에 닿는지(코스피 반도체주·원/달러·국내 금리·수출 기업) 소식 요약이나 숫자로 설명할 수 있을 때만 한 줄 잇는다. 설명할 수 없으면 잇지 않는다.",
      "- 흐름 차례: 금리·물가·환율 같은 큰 지표·정책과 오늘 국내 장에 닿는 기업·업종 소식 먼저, 그 밖은 뒤. 코인은 한 흐름을 넘지 않는다. 행동할 만한 사건과 소음(작은 등락·홍보·되풀이 기사)을 나누고 소음은 흐름으로 만들지 않는다.",
      "- 큰 제목·줄 제목은 판단이 담긴 한 마디로 쓴다. '분수령'·'갈림길'·'가르는' 같은 비유, '점검 필요'·'주목' 같은 무난한 말로 끝내지 않는다.",
    ].join("\n");
  }
  return [
    "[오늘 국내 증시 마감] 퇴근길은 오늘 국내 장을 정리하고 오늘 밤 미국으로 잇는다. 아래는 위 규칙보다 먼저 지킨다.",
    "- '오늘 마감 숫자'는 서버가 네이버 증권에서 받은 오늘 코스피·코스닥 종가와 등락, 투자자별 순매수(장 마감 직후 잠정, 억 원)와 외국인 연속 일수, 업종 평균 등락 위·아래, 원/달러다. 지수 숫자는 소식 요약의 장중 숫자보다 이 마감 숫자를 쓰고, 기준은 15시 30분 장 마감이다.",
    "- 수급은 하루치로 방향을 단정하지 않는다. '외국인 n거래일 연속'·'최근 5거래일 합계' 줄이 있으면 그 줄로 쓴다.",
    RECORD_RULE,
    "- 주도 업종은 '업종 평균 등락' 줄이나 소식 요약에서 고른다. 업종 평균은 업종 안 종목의 평균이라 한 기업의 주가 움직임으로 쓰지 않는다(기업은 요약에 적힌 그 기업 등락으로). 그 줄은 업종 안 절반 넘는 종목이 같은 쪽으로 움직인 업종만 담았다.",
    "- 첫 흐름(flows[0])은 kind market의 '오늘 국내 증시 마감'이다. headline·push도 이 마감으로 쓴다. 다만 많은 사람의 자산·생활에 바로 닿는 더 큰 일(금리 결정, 대형 정책, 대규모 사고)이 있으면 그 일을 먼저 쓰고 마감은 둘째 흐름으로 둔다.",
    "  · 차례는 증권사 마감 시황처럼 세 칸: 종가와 등락 → 누가 사고팔았나(외국인·기관·개인, 외국인 며칠째) → 무엇이 그렇게 만들었나(가장 많이 꼽힌 이유 하나) → 어디가 아팠나·올랐나(업종·대형주) → 원/달러 → 오늘 밤 일정.",
    "  · 수급은 원인이 아니라 같이 나타난 결과로 쓴다('외국인 매도에 급락'처럼 수급을 까닭으로 단정하지 않고 '간밤 반도체 약세에 외국인 3,987억 원 순매도'처럼 까닭 뒤에 둔다).",
    "  · title: 마감 결과와 까닭 한마디(예: '외국인 매도에 코스피 2% 급락', '반도체 반등, 코스피 4000선 회복').",
    "  · claim: 수급과 주도 업종으로 오늘 장이 어떤 장이었는지(예: '외국인 3,987억 원 순매도에도 기관 1조 5,421억 원 받쳐 강보합'). 개조식.",
    "  · figure: 코스피 등락률(value '+0.44%', label '코스피 마감'). 코스닥이 더 크게 움직였으면 코스닥.",
    "  · watch: 오늘 밤 미국에서 나오는 것 1~3개('다가오는 일정'이나 요약에 있는 미국 지표 발표·연준 발언·기업 실적만, 날짜를 붙여). 없으면 내일 국내 일정.",
    "- 미국 소식으로 만든 흐름은 오늘 국내 장이나 내일 아침에 어디로 닿는지 요약·숫자로 설명할 수 있을 때만 한 줄 잇는다.",
    "- 흐름 차례: 오늘 국내 증시 마감 → 환율·금리 → 국내 정책·기업 → 오늘 밤 미국 일정. 코인은 한 흐름을 넘지 않는다. 소음(작은 등락·홍보·되풀이 기사)은 흐름으로 만들지 않는다.",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * 두 번째 호출(시트 안 항목: reasons·counter·numbers·branches)에 붙일 장 앞뒤 규칙.
 * 국내 장이 열리는 날, 숫자판을 받았을 때만
 */
export function marketDetailRules(date: string, pm: boolean, opts: { tape: boolean }): string {
  if (!opts.tape || isMarketClosedDate(date)) return "";
  return pm
    ? "[장 앞뒤 흐름] '오늘 국내 증시 마감' 흐름(kind market, 국내 지수 흐름)의 reasons 하나는 '오늘 마감 숫자'에서 쓴다(적힌 기준 날짜·시각을 붙여). numbers에도 그 숫자판의 값을 쓸 수 있다."
    : "[장 앞뒤 흐름] 뉴욕 증시·국내 지수 흐름(kind market)이 있으면 reasons 하나는 '밤사이 숫자'에서 쓴다(적힌 기준 날짜·시각을 붙여). numbers에도 그 숫자판의 값을 쓸 수 있다. 오늘 장이 어떨지는 화면에 비율로 따로 보이니 흐름 근거에 '출발 예상'·'마감 예상'을 쓰지 않는다.";
}

/** 오늘 국내 장이 어떻게 될지 말하는 마디('국내 증시 안도'·'코스피 상승 출발 예상'·'코스피 훈풍 기대'). 출근길(장 전)엔 일어난 일이 아니라 예상이다(2026-12-25, 큰 제목·알림에서 뺀다) */
export const DOMESTIC_CALL = /(?:국내\s?증시|한국\s?증시|국장|코스피|코스닥)[^,]{0,10}(?:안도|훈풍|기대|출발|예상|전망|부담|반등할|오를|내릴)/;

/** 하루가 아닌 기간을 말하는 낱말 */
const PERIOD_WORD = /한\s?주(?=간|\s|동안|새)|이번\s?주|지난\s?주|주간|일주일|한\s?달|이달|지난달|월간|올해|올\s?들어|연초|연간|거래일/;

/** 숫자판 지수 이름 → 글에서 찾을 이름 */
const TAPE_INDEX: readonly [string, RegExp][] = [
  ["코스피", /코스피(?!\s?200)/g],
  ["코스닥", /코스닥/g],
  ["나스닥", /나스닥(?!\s?100)/g],
  ["S&P500", /s&p\s?500/gi],
  ["다우", /다우(?:존스|지수)?/g],
  ["필라델피아 반도체", /필라델피아\s?반도체(?:지수)?|반도체\s?지수/g],
];

/**
 * 글 속 지수 등락률이 숫자판 값과 어긋나는지(2026-12-24 화인 에이전트의 '이름 뒤 숫자 짝 대조'에서 옮김). 숫자 대조(unknownNumber)는 숫자가 어딘가 있기만 하면
 * 통과해서, 코스피 등락률 자리에 나스닥 등락률을 써도 걸리지 않았다. 숫자판 줄('코스피 5,246.43 마감(+0.44%' · '나스닥 25,028.96(+1.14%)')에서 지수마다 등락률을 읽고,
 * 글에서 그 이름 뒤 14자 안(쉼표·가운뎃점·다른 지수 이름 전까지)의 첫 퍼센트를 견준다. 반올림('1.1%')·'%대'('1%대')는 맞는 것으로 본다. 어긋난 지수 이름들(없으면 빈 배열)
 */
export function levelMismatch(text: string, tape: readonly string[]): string[] {
  const tapeText = tape.join(" ");
  const out: string[] = [];
  for (const [name, re] of TAPE_INDEX) {
    const esc = name.replace(/\s/g, "\\s?");
    const m = new RegExp(`${esc}\\s?[\\d,.]*\\s?(?:마감)?\\(([+−-])(\\d+(?:\\.\\d+)?)%`, "i").exec(tapeText);
    if (!m) continue;
    const want = Number(m[2]);
    for (const hit of text.matchAll(re)) {
      const rest = text.slice(hit.index! + hit[0].length, hit.index! + hit[0].length + 14);
      // '코스피 한 주 1.86% 상승'은 하루 등락(숫자판)과 다른 게 맞다. 기간 등락은 @maengo/core/index-period fixPeriods가 따로 본다(2026-12-27)
      if (PERIOD_WORD.test(`${text.slice(0, hit.index!).split(/[,·…]/).pop() ?? ""} ${rest.split("%")[0]}`)) continue;
      const clause = rest.split(/[,·…]|코스피|코스닥|나스닥|s&p|다우|필라델피아/i)[0] ?? "";
      const p = /(\d+(?:\.\d+)?)\s?%(대)?/.exec(clause);
      // 'S&P500과 나스닥이 각각 0.66%, 0.52% 올라'는 차례로 붙는 숫자라 이름 뒤 첫 숫자가 그 지수 것이 아니다
      if (!p || /각각/.test(clause.slice(0, p.index))) continue;
      const got = Number(p[1]);
      const decimals = (p[1]!.split(".")[1] ?? "").length;
      const ok = p[2] ? Math.floor(want) === got : Math.abs(Number(want.toFixed(decimals)) - got) < 1e-9 || Math.abs(want - got) < 1e-9;
      if (!ok && !out.includes(name)) out.push(name);
    }
  }
  return out;
}

/**
 * 퇴근길 '오늘 장 마감' 칸의 '무엇이'(close) 규칙(2026-12-25 사용자 '모두 다 해', 보고서 제안 2). 누가(수급)·어디가(업종)는 서버가 칸에 그대로 보이니 AI는 까닭만 쓴다.
 * 같은 날도 언론마다 원인 한 줄이 달라('FOMC 경계감 외인 팔자'·'AI 투자 불확실성') '이것 하나가 원인'이라 단정하지 않고 '가장 많이 꼽힌 이유'로 쓴다
 */
export function closeRules(): string {
  return [
    "[오늘 장 마감 칸] 화면에 '오늘 장 마감' 칸이 따로 있다: 누가(투자자별 순매수)·어디가(업종 등락)는 서버가 숫자로 보이고, close에는 무엇이(까닭)만 쓴다.",
    "- close.why: 오늘 국내 장을 그렇게 만든, 소식 요약에서 가장 많이 꼽힌 이유 하나. 개조식 한 줄, 35자 안쪽(예: '간밤 필라델피아 반도체 4% 급락, AI 투자 불확실성'·'미 연준 금리 동결 뒤 경계감'). 수급('외국인 매도')을 까닭으로 쓰지 않는다. 숫자는 요약·마감 숫자에 있는 것만.",
    "- close.alt: 요약에 다른 해석이 있으면 한마디(예: '연말 차익 실현 매물이라는 해석도'). 없으면 빈 문자열.",
    "- 마감 지수·목표 지수·내일 몇 % 오를지는 쓰지 않는다. 사고팔기를 권하지 않는다.",
  ].join("\n");
}

/**
 * 퇴근길: 그날 출근길에 다룬 이슈를 새로 나온 것 없이 되풀이하지 않게(2026-12-26 점검: 12-13·12-15·12-25 같은 날 출근길·퇴근길 같은 이슈 7개,
 * 12-25 '석유값 2주 동결'은 제목까지 같았다). 서버도 출근길 소식만으로 만든 흐름(첫 흐름 빼고)은 뺀다(briefing-insight clean)
 */
export function amRepeatRules(): string {
  return [
    "[출근길과 겹치지 않게] '오늘 출근길에 다룬 이슈'는 오늘 아침 이미 들은 것이다.",
    "- 같은 이슈를 퇴근길 흐름으로 다시 쓰려면 출근길 뒤 새로 나온 것(마감 숫자·후속 결정·시장 반응·새 숫자)이 소식 요약에 있을 때만 쓰고, 제목·claim도 그 새로 나온 것으로 쓴다(출근길 제목을 그대로 쓰지 않는다).",
    "- 새로 나온 것이 없으면 그 이슈는 흐름으로 만들지 않고 다른 소식을 고른다. 고를 소식이 모자라면 흐름 수를 줄인다.",
  ].join("\n");
}

/** 소식이 나온 때를 그날 퇴근길에 부르는 말로(한국 시각): '간밤'·'오늘 아침'·'오늘 오전' */
export function cameOut(publishedAt: string | null | undefined, date: string): string {
  const at = publishedAt ? Date.parse(publishedAt) : NaN;
  if (Number.isNaN(at)) return "오늘 오전";
  const k = new Date(at + 9 * 3600_000);
  const h = k.getUTCHours();
  if (k.toISOString().slice(0, 10) !== date || h < 5) return "간밤";
  return h < 8 ? "오늘 아침" : h < 12 ? "오늘 오전" : "오늘 낮";
}

type CarryItem = { clusterId: number; title: string; publishedAt?: string | null };

/** 표시가 붙은 소식을 사실 한 줄씩으로(이슈 글·재검토·신뢰 점수가 같은 줄을 본다). 재검토가 '바뀌었다'를 자료에 없는 말로 보지 않게 자료에도 넣는다 */
export function carryLines(items: readonly CarryItem[], carry: ReadonlyMap<number, CarryNote>, date: string, pm: boolean): string[] {
  return items.flatMap((i) => {
    const n = carry.get(i.clusterId);
    if (n?.kind === "changed") {
      const was = !n.before
        ? "큰 사건에 새 결정이 나왔다"
        : n.told === "today"
          ? `오늘 출근길에는 '${n.before}'로 전했는데 그 뒤 바뀌었다`
          : n.told
            ? `앞선 브리핑에서는 '${n.before}'로 전했는데 그 뒤 바뀌었다`
            : `앞서 알려진 것은 '${n.before}'였는데 그 뒤 바뀌었다`;
      return [`소식 id ${i.clusterId} '${i.title}': ${was}`];
    }
    return pm && n?.kind === "missed" ? [`소식 id ${i.clusterId} '${i.title}': ${cameOut(i.publishedAt, date)} 나온 큰 소식`] : [];
  });
}

/**
 * 공통 목록에 표시가 붙은 소식(core/feed develop CarryNote)을 어떻게 쓸지(2026-12-28 사용자 '오전에 놓친 중요한 내용들은 오후 브리핑에 들어가도록 하면 어떨까?' → '응 아침 오후 함께 만들고').
 * changed는 앞서 전한 것이나 큰 사건이 바뀐 소식이라 지금 상태로 쓰고, missed는 퇴근길에 전하는 아침 소식이라 언제 나왔는지 밝히고 오늘 장 마감보다 뒤에 둔다
 */
export function carryRules(items: readonly CarryItem[], carry: ReadonlyMap<number, CarryNote>, date: string, pm: boolean): string {
  const of = (kind: CarryNote["kind"]) => items.filter((i) => carry.get(i.clusterId)?.kind === kind);
  const changed = carryLines(of("changed"), carry, date, pm);
  const missed = carryLines(of("missed"), carry, date, pm);
  const out: string[] = [];
  if (changed.length) {
    out.push(
      "[바뀐 소식] 아래 소식은 이미 알려진 사건의 결정이 새로 나온 것이다. 아래는 위 규칙보다 먼저 지킨다.",
      ...changed.map((x) => `- ${x}.`),
      "- 이 소식마다 흐름을 하나 만든다. title·claim은 바뀐 지금 상태로 쓰고, 앞 내용은 무엇에서 무엇으로 바뀌었는지 보일 때 한마디만 쓴다. 앞 내용을 지금 일처럼 쓰지 않는다.",
      "- 다른 소식 요약이 앞 내용('서명할 방침')을 전제로 쓴 것이면 그 부분은 쓰지 않는다. 이 소식이 더 나중 일이다.",
      "- 정해진 것과 아직 남은 것을 가른다. 이미 정해진 일을 '기대'·'전망'·'가능성'으로 쓰지 않는다.",
      "- 이 소식을 headline으로 쓰면 둘째 마디는 무엇이 뒤집혔는지나 정해진 내용으로 쓴다(예: '트럼프, 반도체법 서명 방침 뒤집어', '미중 무역휴전 6개월 연장, 내년 7월까지'). 소식 요약에 파장이 없으면 '부담 덜어'·'우려 완화' 같은 파장을 지어 붙이지 않는다.",
      "- 소식 글이 짧으면 짧은 만큼만 쓴다. 소식에 없는 까닭·반응·수치를 채우지 않는다.",
    );
  }
  if (missed.length) {
    if (out.length) out.push("");
    out.push(
      "[아침 뒤 전하는 큰 소식] 아래 소식은 큰 소식인데 오늘 출근길 브리핑에 없었다. 아래는 위 규칙보다 먼저 지킨다.",
      ...missed.map((x) => `- ${x}.`),
      "- 이 소식마다 흐름을 하나 만들고, fact에 언제 나온 소식인지 위에 적힌 말(간밤·오늘 아침·오늘 오전)로 밝힌다. 오늘 장이 이 소식에 어떻게 움직였는지가 소식 요약이나 마감 숫자에 있으면 함께 쓴다.",
      "- headline·push·첫 흐름은 이 소식이 아니라 오늘 장 마감이나 오후에 나온 소식에서 고른다.",
      "- '아침에 전하지 못한'·'뒤늦게' 같은 브리핑 만드는 이야기는 쓰지 않는다.",
    );
  }
  return out.join("\n");
}

/** 표시가 붙은 소식 가운데 어느 흐름에도 들지 못한 것(로그용). 앵커 원고는 소식 목록으로도 읽어 한 문단으로 전한다 */
export const uncarried = (ids: Iterable<number>, flows: readonly { ids: readonly number[] }[]): number[] => [...ids].filter((id) => !flows.some((f) => f.ids.includes(id)));

/**
 * 시장 운영 소식(국내·미국 휴장, 단축장, 배당 막차·배당락, 미국 서머타임 전환, 선물·옵션 동시만기, 늦은 개장, core/market-days briefingOps) 규칙. 해당하는 날에만 붙는다.
 * 휴장일에 '뉴욕 마감' 꼭지가 틀리면 브리핑 전체의 신뢰가 흔들린다(보고서 제안 3)
 */
export function opsRules(ops: readonly string[]): string {
  if (!ops.length) return "";
  return [
    "[시장 운영 소식] '시장 운영 소식'은 서버 달력이다. 화면에 따로 한 줄로 보이니 흐름을 따로 만들지 않는다.",
    "- 어젯밤 미국 증시가 쉬었으면 '밤사이 뉴욕 마감'을 지금 일처럼 쓰지 않는다(숫자판 기준 날짜가 그 전 거래일이다). 큰 제목·첫 흐름도 휴장을 모르는 것처럼 쓰지 않는다.",
    "- 오늘 밤 미국 증시가 쉬면 watch에 오늘 밤 미국 발표를 쓰지 않는다.",
    "- 동시만기·서머타임 전환·늦은 개장·휴장·배당 마지막 날·배당락은 관련 흐름(시장 흐름)이 있으면 그 흐름 안에서 한마디로만 잇는다.",
    "- 배당락일의 지수·배당주 하락은 배당 몫이 빠진 것까지 섞인 값이라 그것만으로 나쁜 소식처럼 쓰지 않는다.",
  ].join("\n");
}

/** 이미 조건이거나 명사로 끝나지 않은 글('넘을 땐'·'밑돌 경우에'·'동결하고'). '~이면'을 붙이면 말이 안 된다(2026-12-27 검토) */
const NOT_NOUN = /(?:면|때|땐|때는|때엔|경우|시|시엔|에|에서|에는|에도|엔|하고|되고|지고|하며|되며|으로|보다|까지|부터|하게|되게|다)$/;
/** 붙이면 말이 되는 명사 끝말만. 모르는 끝말('빠르게'·'웃돌고'·'줄여'·'밑도는')은 그대로 둔다: '빠르게면'·'밑도는이면'이 됐다(2026-12-27 검토) */
const NOUN_END =
  /(?:상회|하회|초과|미만|이상|이하|부합|수준|통과|부결|가결|결정|동결|인상|인하|유지|확대|축소|증가|감소|급증|급감|상승|하락|급등|급락|반등|반락|둔화|개선|악화|돌파|이탈|합의|결렬|타결|무산|발표|승인|기각|연기|철회|취소|확정|강화|완화|지속|중단|재개|회복|위축|정체|안정|불안|순매수|순매도|언급|시사|예고|성공|실패|체결|파업|인용|선고|전환|흑자|적자|호조|쇼크|서프라이즈|최대|최고|최저|최소)$/;
/** '추가 인상 의견 우세'·'예상보다 낮음'처럼 명사 꼴로 끝난 조건을 '~면'으로(2026-12-27 시험) */
const asCondition = (t: string) => {
  if (!/[가-힣]$/.test(t) || NOT_NOUN.test(t) || t.length > 24) return t;
  // '예상보다 높게' → '높게 나오면', '예상보다 낮음' → '낮으면', '부담이 커짐' → '커지면'
  if (/[높낮많적]게$|크게$|작게$/.test(t)) return `${t} 나오면`;
  if (/[높낮많적같]음$/.test(t)) return `${t.slice(0, -1)}으면`;
  if (/(?:[^조]짐|됨|함|어남|아남|오름|내림)$/.test(t)) return `${t.slice(0, -1)}${String.fromCharCode(t.charCodeAt(t.length - 1) - 16)}면`;
  if (/(?:우세|부진|양호|충분|부족)$/.test(t)) return `${t}하면`;
  if (!NOUN_END.test(t)) return t;
  return (t.charCodeAt(t.length - 1) - 0xac00) % 28 ? `${t}이면` : `${t}면`;
};
/**
 * '결과에 따라'의 조건은 '…면'까지만. AI가 뒤에 까닭을 더 붙이면 30자에서 글이 잘려 '산업활동이 개선되면, 경기 흐름 확인에 참고할 지표 추'로 나갔다(2026-12-27 오전).
 * 30자 안에 '…면'이 없으면 빈 글(그 갈래를 뺀다)
 */
export function branchWhen(text: string, max = 30): string {
  const t = asCondition(text.trim());
  const m = /^(.*?면)(?=,|\s)/.exec(t);
  if (m && m[1]!.length >= 4 && m[1]!.length <= max && (t.length > max || t[m[1]!.length] === ',')) return m[1]!;
  return t.length <= max ? t : '';
}

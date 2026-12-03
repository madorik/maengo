// 경제 능력치 6가지(2026-12-02 사용자 '습관처럼 들을 때마다 성취감·보상심리', 시안 캔버스 '맹고 성취·보상 시안').
// - 레벨·경험치는 쓰지 않는다(사용자 '능력치만 두자'). 오르고 깎인 숫자(+2, −3)만 보여 준다.
// - 100점 만점, 처음 30(12-03에 10으로 낮췄다가 '그럼 30점으로 해'로 되돌림, 등급이 너무 늦게 올라서), 최저 10, 70 넘으면 오르는 점수 절반, 한 능력이 한 주에 오르는 건 +10까지(예지력·주간 정산 빼고).
// - 오르는 건 그 자리에서(출퇴근 도장에 '지구력 +2'), 깎이는 건 정산 때(빠진 평일은 다음 날, 나머지는 월요일).
// - 가입하고 아직 아무것도 안 한 사람은 '자라나는 새싹': 모두 30점이고 깎이지 않는다.
// 같은 계산을 DB 함수 ability_apply(supabase/migrations/20261202150000_abilities.sql)도 한다. 숫자를 바꾸면 둘 다 고친다.

import { josa } from './util/josa';

export const ABILITY_IDS = ['listen', 'read', 'analyze', 'insight', 'foresee', 'endure'] as const;
export type AbilityId = (typeof ABILITY_IDS)[number];
export type AbilityScores = Record<AbilityId, number>;

type AbilityInfo = {
  label: string;
  /** 1위일 때 유형 이름 앞말, 2위일 때 사람 이름, 크게 앞설 때 장인형 */
  mod: string;
  noun: string;
  master: string;
  /** 유형 풀이: 1위는 '…고', 2위는 '…요' */
  go: string;
  yo: string;
};

export const ABILITY: Record<AbilityId, AbilityInfo> = {
  listen: { label: '청취력', mod: '귀 밝은', noun: '청취자', master: '청취 장인형', go: '출퇴근길에 브리핑을 꾸준히 듣고', yo: '출퇴근길에 브리핑을 꾸준히 들어요' },
  read: { label: '독해력', mod: '꼼꼼한', noun: '탐독가', master: '탐독 장인형', go: '소식을 열어 꼼꼼히 읽고', yo: '소식을 열어 꼼꼼히 읽어요' },
  analyze: { label: '분석력', mod: '날카로운', noun: '분석가', master: '분석 장인형', go: '궁금한 건 맹고 AI에게 파고들고', yo: '궁금한 건 맹고 AI에게 파고들어요' },
  insight: { label: '통찰력', mod: '멀리 보는', noun: '전략가', master: '전략 장인형', go: '여러 주제를 고르게 챙겨 보고', yo: '여러 주제를 고르게 챙겨 봐요' },
  foresee: { label: '예지력', mod: '촉 좋은', noun: '예언가', master: '예언 장인형', go: '이번 주 일정 결과도 잘 맞히고', yo: '이번 주 일정 결과도 잘 맞혀요' },
  endure: { label: '지구력', mod: '꾸준한', noun: '개근러', master: '개근 장인형', go: '하루도 빠짐없이 들어오고', yo: '하루도 빠짐없이 들어와요' },
};

/** 육각형 꼭짓점 차례(위에서 시계 방향). 마주 보는 짝: 예지력·분석력, 독해력·지구력, 청취력·통찰력 */
export const HEX_ORDER: readonly AbilityId[] = ['foresee', 'read', 'listen', 'analyze', 'endure', 'insight'];

export const START = 30;
export const FLOOR = 10;
export const TOP = 100;
export const HALF_FROM = 70;
export const WEEK_CAP = 10;

/** 한 번 할 때마다 오르는 점수(raw). 실제로 오르는 건 applyRaw를 거친다 */
export const GAIN = {
  /** 출근·퇴근 도장 하나(주말도) */
  stamp: 2,
  /** 들은 소식 하나(5개에 +1) */
  listen: 0.2,
  /** 연 소식 하나 */
  read: 1,
  /** 맹고 AI 질문 하나, 하루 ASK_PER_DAY개까지 */
  ask: 2,
  /** Premium: 이슈 분석 자세히 보기·딥리서치 끝까지, 각각 하루 한 번 */
  premiumAnalyze: 3,
  /** 결과 맞히기 */
  right: 6,
  wrong: -6,
  /** 평일에 도장이 하나도 없는 날(다음 날 정산) */
  miss: -3,
} as const;
export const ASK_PER_DAY = 2;

export const startScores = (): AbilityScores => ({ listen: START, read: START, analyze: START, insight: START, foresee: START, endure: START });

/**
 * 점수 하나를 바꾼다. capLeft: 이번 주에 더 오를 수 있는 raw(없으면 상한 없음).
 * 오를 때: 상한까지만 → 70 넘는 부분은 절반 → 100까지. 깎일 때: 10 밑으로는 안 내려간다
 */
export function applyRaw(cur: number, raw: number, capLeft?: number): number {
  if (raw <= 0) return round2(Math.min(0, Math.max(FLOOR, cur + raw) - cur));
  const allowed = capLeft === undefined ? raw : Math.max(0, Math.min(raw, capLeft));
  let up: number;
  if (cur >= HALF_FROM) up = allowed / 2;
  else if (cur + allowed <= HALF_FROM) up = allowed;
  else up = HALF_FROM - cur + (cur + allowed - HALF_FROM) / 2;
  return round2(Math.min(TOP - cur, up));
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** 화면에 보이는 점수(정수) */
export const shownScore = (n: number) => Math.round(n);

/** 화면에 보이는 바뀐 점수: 0이 아니면 적어도 ±1 */
export function shownDelta(n: number): number {
  if (n === 0) return 0;
  const r = Math.round(n);
  return r === 0 ? Math.sign(n) : r;
}

/** 화면에 띄울 오른 점수(2026-12-03 사용자 '점수 오를 때마다 밑에서 위로 올라오는 애니메이션') */
export type Gain = { ability: AbilityId; delta: number };

/** 보이는 점수(반올림)가 오른 능력만. 0.2씩 쌓이는 청취력은 정수가 바뀔 때만 보인다 */
export function gainsBetween(before: AbilityScores, after: AbilityScores): Gain[] {
  return ABILITY_IDS.flatMap((ability) => {
    const delta = shownScore(after[ability]) - shownScore(before[ability]);
    return delta > 0 ? [{ ability, delta }] : [];
  });
}

/** 여러 개가 함께 오를 때 옆으로 나눈 자리(px): 같은 세로줄에 겹치지 않게(사용자 같은 날) */
export function riseOffsets(n: number): number[] {
  if (n <= 1) return [0];
  if (n === 2) return [-58, 58];
  const gap = n === 3 ? 100 : 86;
  return Array.from({ length: n }, (_, i) => Math.round((i - (n - 1) / 2) * gap));
}

/** 월요일 정산: 지난주 기록으로 매기는 점수(raw). 첫 주는 깎지 않는다(firstWeek) */
export type WeekCounts = { listen: number; read: number; analyze: number; topics: number; picks: number; quizzes: number };
export function weeklyRaw(c: WeekCounts, firstWeek = false): Partial<Record<AbilityId, number>> {
  const out: Partial<Record<AbilityId, number>> = {
    listen: c.listen === 0 ? -6 : c.listen < 15 ? -3 : 0,
    read: c.read === 0 ? -5 : c.read < 3 ? -2 : 0,
    analyze: c.analyze === 0 ? -4 : 0,
    insight: c.topics >= 5 ? 5 : c.topics >= 3 ? 0 : c.topics >= 1 ? -2 : -5,
    foresee: c.quizzes > 0 && c.picks === 0 ? -3 : 0,
  };
  for (const k of Object.keys(out) as AbilityId[]) {
    if (out[k] === 0 || (firstWeek && out[k]! < 0)) delete out[k];
  }
  return out;
}

/**
 * 등급: 능력치에 따라 정한다(2026-12-02 사용자 '능력치에 따라 등급을 정하는 걸 만들어 봐'). 이름은 맹고가 익어 가는 차례(같은 날 사용자 '그린 맹고~골드 맹고 이거로 하자').
 * 합계가 아니라 '몇 가지 능력이 몇 점을 넘었나'(육각형을 얼마나 채웠나)로 본다. 한 능력만 몰아 올려서는 위로 못 가고,
 * 맨 위(골드 맹고)는 예지력(결과 맞히기)까지 높아야 한다. 점수가 내려가면 등급도 조용히 내려간다(알리지 않는다).
 * 모의 실험(매일 출퇴근 다 들음): 1주 라이트 → 4주 리치 → 8주 프라임. 주 3일 소식 서너 개는 그린에 머문다.
 */
export const TIERS = [
  { id: 'green', label: '그린 맹고', line: '이제 막 경제 듣기를 시작했어요', need: { count: 0, min: 0 } },
  { id: 'light', label: '라이트 맹고', line: '금리, 환율 같은 핵심어가 익었어요', need: { count: 1, min: 40, days: 2 } },
  { id: 'rich', label: '리치 맹고', line: '어제와 오늘 뉴스가 이어져 보여요', need: { count: 3, min: 50 } },
  { id: 'prime', label: '프라임 맹고', line: '이번 주 일정과 시장의 갈래를 미리 읽어요', need: { count: 5, min: 60 } },
  { id: 'gold', label: '골드 맹고', line: '경제·부동산 판이 한눈에 읽혀요', need: { count: 6, min: 75, foresee: 80 } },
] as const;
export type Tier = (typeof TIERS)[number];
export type TierId = Tier['id'];

export const totalOf = (s: AbilityScores) => ABILITY_IDS.reduce((n, id) => n + s[id], 0);

/** min점을 넘은(같은 것 포함) 능력 수. 화면 점수(반올림)로 센다 */
export const countAtLeast = (s: AbilityScores, min: number) => ABILITY_IDS.filter((id) => shownScore(s[id]) >= min).length;

type Need = { count: number; min: number; foresee?: number; days?: number };

/**
 * stampDays: 이번 시즌에 도장을 찍은 날 수. 라이트 맹고는 '이틀 들으면'으로도 된다(2026-12-02, 가입 다음 날 다시 오게:
 * 첫날 도장에 '내일도 들으면 라이트 맹고로 익어요')
 */
const meets = (s: AbilityScores, t: Tier, stampDays: number) => {
  const need: Need = t.need;
  if (need.days !== undefined && stampDays >= need.days) return true;
  return countAtLeast(s, need.min) >= need.count && (need.foresee === undefined || shownScore(s.foresee) >= need.foresee);
};

export function tierOf(s: AbilityScores, stampDays = 0): Tier {
  return [...TIERS].reverse().find((t) => meets(s, t, stampDays))!;
}

export type NextTier = { tier: Tier; have: number; count: number; min: number; foresee?: number; days?: number; stampDays: number; /** 다음 등급까지 얼마나 왔나(0~1, 경험치 막대) */ progress: number };

/** 다음 등급과 그 조건을 얼마나 채웠는지(맨 위면 null) */
export function nextTier(s: AbilityScores, stampDays = 0): NextTier | null {
  const next = TIERS[TIERS.indexOf(tierOf(s, stampDays)) + 1];
  if (!next) return null;
  const need: Need = next.need;
  return {
    tier: next,
    have: countAtLeast(s, need.min),
    count: need.count,
    min: need.min,
    stampDays,
    progress: tierProgress(s, need, stampDays),
    ...(need.foresee ? { foresee: need.foresee } : {}),
    ...(need.days ? { days: need.days } : {}),
  };
}

/**
 * 다음 등급까지 얼마나 왔나(0~1, 2026-12-03 사용자 '라이트 맹고까지 가는 단계를 프로그레스바로, 경험치 퍼센트처럼').
 * 조건의 능력 수만큼 높은 능력부터 골라 각각 처음 점수→기준 점수 사이 어디인지의 평균. 예지력 조건이 있으면 그것도 한 칸.
 * 라이트처럼 '이틀 들으면'도 되는 등급은 둘 중 더 많이 온 쪽
 */
function tierProgress(s: AbilityScores, need: Need, stampDays: number): number {
  const part = (v: number, min: number) => Math.max(0, Math.min(1, (shownScore(v) - START) / Math.max(1, min - START)));
  const top = ranked(s).slice(0, need.count).map((id) => part(s[id], need.min));
  if (need.foresee !== undefined) top.push(part(s.foresee, need.foresee));
  const byScore = top.length ? top.reduce((a, b) => a + b, 0) / top.length : 0;
  const byDays = need.days ? Math.min(1, stampDays / need.days) : 0;
  return Math.max(byScore, byDays);
}

/** 다음 등급 조건 짧은 한 줄(2026-12-02 사용자 '설명이 너무 많아'): '내일도 들으면 돼요', '60점 넘은 능력 2/5' */
export function nextTierLine(n: NextTier): string {
  if (n.days) return n.stampDays >= n.days - 1 ? '내일도 들으면 돼요' : '이틀 들으면 돼요';
  const base = `${n.min}점 넘은 능력 ${Math.min(n.have, n.count)}/${n.count}`;
  return n.foresee ? `${base}, 예지력 ${n.foresee}점` : base;
}

/** 등급이 올랐을 때 한 줄(도장 화면): '리치 맹고로 익었어요!' */
export function tierUpLine(_prev: Tier, next: Tier): string {
  return `${josa(next.label, '으로', '로')} 익었어요!`;
}

/** 유형 이름. started가 아니면 '자라나는 새싹' */
export function abilityType(s: AbilityScores, started: boolean): string {
  if (!started) return '자라나는 새싹';
  const vals = ABILITY_IDS.map((id) => s[id]);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  if (min >= 90) return '출퇴근 경제 고수형';
  if (min >= 70 && max - min <= 20) return '빈틈없는 만능형';
  const order = ranked(s);
  const first = order[0]!;
  const second = order[1]!;
  if (s[first] - s[second] >= 30) return ABILITY[first].master;
  return `${ABILITY[first].mod} ${ABILITY[second].noun}형`;
}

/** 유형 풀이 한두 문장 */
export function abilityTypeLine(s: AbilityScores, started: boolean): string {
  if (!started) return '아직 쌓인 기록이 없어서 여섯 가지 모두 30점에서 시작해요. 새싹일 때는 점수가 깎이지 않아요.';
  const order = ranked(s);
  const first = order[0]!;
  const second = order[1]!;
  return `${ABILITY[first].go} ${ABILITY[second].yo}. ${ABILITY[first].label}과 ${ABILITY[second].label}이 가장 높아요.`;
}

/** 높은 차례(같으면 ABILITY_IDS 차례) */
export function ranked(s: AbilityScores): AbilityId[] {
  return [...ABILITY_IDS].sort((a, b) => s[b] - s[a] || ABILITY_IDS.indexOf(a) - ABILITY_IDS.indexOf(b));
}

export function lowest(s: AbilityScores): AbilityId {
  return ranked(s).at(-1)!;
}

/** 그 날(YYYY-MM-DD)이 든 주의 월요일 */
export function mondayOf(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  const back = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - back);
  return d.toISOString().slice(0, 10);
}

/**
 * 시즌: 분기마다 새로 시작한다(2026-12-02 사용자 '시즌제로 운영하자, 1분기 2분기 3분기 4분기 시작일마다 초기화, 랭킹은 나중에').
 * 1·4·7·10월 1일(한국 시간)에 여섯 능력치가 모두 30점, 등급은 그린 맹고, 유형은 '자라나는 새싹'으로 돌아간다. 지난 시즌 기록은 ability_seasons에 남긴다.
 * 이름은 시즌 1, 시즌 2…(2027년 2분기가 시즌 2)
 */
export type Season = { key: string; number: number; start: string; end: string; label: string; endLabel: string };

/** 첫 시즌(시즌 1)은 출시 때부터 2027년 3월 31일까지(사용자 2026-12-02 '추천하는 걸로': 12월에 내보내도 바로 초기화되지 않게) */
const FIRST_SEASON = { key: '2027-Q1', number: 1, start: '2026-12-01', end: '2027-03-31', label: '시즌 1', endLabel: '3월 31일' } as const;

export function seasonOf(date: string): Season {
  if (date <= FIRST_SEASON.end) return { ...FIRST_SEASON };
  const y = Number(date.slice(0, 4));
  const q = Math.floor((Number(date.slice(5, 7)) - 1) / 3) + 1;
  const startMonth = (q - 1) * 3 + 1;
  const endMonth = startMonth + 2;
  const lastDay = new Date(Date.UTC(y, endMonth, 0)).getUTCDate();
  const mm = (m: number) => String(m).padStart(2, '0');
  const number = (y - 2027) * 4 + q;
  return { key: `${y}-Q${q}`, number, start: `${y}-${mm(startMonth)}-01`, end: `${y}-${mm(endMonth)}-${mm(lastDay)}`, label: `시즌 ${number}`, endLabel: `${endMonth}월 ${lastDay}일` };
}

/** 시즌 키('2027-Q2')로 그 시즌 */
export function seasonByKey(key: string): Season | null {
  const m = /^(\d{4})-Q([1-4])$/.exec(key);
  if (!m) return null;
  return seasonOf(`${m[1]}-${String((Number(m[2]) - 1) * 3 + 1).padStart(2, '0')}-15`);
}

/** 시즌 끝까지 남은 날(오늘 포함) */
export function seasonDaysLeft(date: string): number {
  const end = seasonOf(date).end;
  return Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86_400_000) + 1;
}

/**
 * 출퇴근 도장 아래 한 줄: 오늘을 응원하는 말을 날마다 돌아가며(2026-12-03 사용자 '출근하셨군요! 이런 말 말고 오늘을 응원하는 멘트로 여러 개 랜덤, 퇴근도').
 * 같은 날은 같은 말(도장을 다시 봐도 바뀌지 않게), 날마다 다음 말로 넘어가 바로 겹치지 않는다
 */
export const STAMP_LINES = {
  am: [
    '오늘도 좋은 하루 보내요!',
    '오늘 하루도 힘내요!',
    '오늘도 잘될 거예요',
    '든든하게 시작했어요!',
    '오늘의 나를 응원해요',
    '한발 앞서 시작했어요!',
    '가볍게 시작해 볼까요?',
    '오늘도 멋지게 해낼 거예요',
    '좋은 소식만 가득하길!',
    '오늘 하루도 파이팅!',
  ],
  pm: [
    '오늘도 수고 많았어요!',
    '오늘 하루 정말 고생했어요',
    '이제 푹 쉬어요',
    '오늘도 잘 해냈어요!',
    '맛있는 저녁 드세요',
    '수고한 나에게 박수를!',
    '내일은 더 가볍게 가요',
    '집에 가는 길, 편히 들어요',
    '오늘 하루 멋졌어요',
    '오늘 할 일 끝! 푹 쉬어요',
  ],
} as const;

export function stampLine(slot: 'am' | 'pm', date: string): string {
  const lines = STAMP_LINES[slot];
  const day = Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
  // 7은 10과 서로소라 열흘 동안 모든 말이 한 번씩 나온다(차례가 덜 뻔하게)
  return lines[(day * 7) % lines.length]!;
}

/** 양력 공휴일(해마다 같은 날). 음력 공휴일·대체 공휴일은 아직 안 넣었다(설날 전에 넣는다) */
const FIXED_HOLIDAYS = new Set(['01-01', '03-01', '05-05', '06-06', '08-15', '10-03', '10-09', '12-25']);

/** 도장을 안 찍으면 깎이는 날: 월~금, 양력 공휴일 빼고 */
export function isWorkday(date: string): boolean {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day >= 1 && day <= 5 && !FIXED_HOLIDAYS.has(date.slice(5));
}

export function isAbilityId(v: unknown): v is AbilityId {
  return typeof v === 'string' && (ABILITY_IDS as readonly string[]).includes(v);
}

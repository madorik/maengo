// 전자공시(DART, 금융감독원 OpenDART) 읽기의 순수 함수(2026-12-26 사용자 'DART에서 더 제공하면 좋을 데이터 없어? 증시라던가 일정에').
// 큰 기업만: ① 실적 발표 예고(기업설명회·결산실적공시예고)를 이번 주 경제 일정의 후보로 ② 잠정실적 공시를 그 일정의 결과 근거로.
// 공시 본문은 표가 든 HTML이라 태그를 떼고 항목 이름으로 읽는다. 받기는 pipeline/src/lib/dart.ts

import { josa } from './util/josa';

export interface DartCorp {
  /** DART 고유번호 */
  code: string;
  /** 화면·기사에 쓰는 이름 */
  name: string;
  /** 제목에서 알아보는 말 */
  re: RegExp;
}

/** 시가총액·업종 대표 기업(중요한 차례). 고유번호는 2026-12-26 OpenDART 고유번호 파일로 확인. 회사를 늘리면 일정이 공시 목록처럼 되니 꼭 필요한 곳만 */
export const DART_CORPS: readonly DartCorp[] = [
  { code: '00126380', name: '삼성전자', re: /삼성전자/ },
  { code: '00164779', name: 'SK하이닉스', re: /SK\s?하이닉스|하이닉스/ },
  { code: '00164742', name: '현대차', re: /현대차(?!증권)|현대자동차/ },
  { code: '01515323', name: 'LG에너지솔루션', re: /LG에너지솔루션|LG엔솔/ },
  { code: '00877059', name: '삼성바이오로직스', re: /삼성바이오로직스|삼성바이오/ },
  { code: '00106641', name: '기아', re: /기아(?=\s|,|·|$)/ },
  { code: '00126566', name: '한화에어로스페이스', re: /한화에어로스페이스|한화에어로/ },
  { code: '01390344', name: 'HD현대중공업', re: /HD현대중공업/ },
  { code: '00159616', name: '두산에너빌리티', re: /두산에너빌리티/ },
  { code: '00688996', name: 'KB금융', re: /KB금융/ },
  { code: '00413046', name: '셀트리온', re: /셀트리온/ },
  { code: '00266961', name: '네이버', re: /네이버|NAVER/i },
  { code: '00382199', name: '신한지주', re: /신한지주|신한금융/ },
  { code: '00149655', name: '삼성물산', re: /삼성물산/ },
  { code: '00164788', name: '현대모비스', re: /현대모비스/ },
  { code: '00155319', name: '포스코홀딩스', re: /포스코홀딩스|POSCO홀딩스/i },
  { code: '00258801', name: '카카오', re: /카카오(?!뱅크|페이|게임즈)/ },
  { code: '00126362', name: '삼성SDI', re: /삼성SDI/i },
  { code: '00356361', name: 'LG화학', re: /LG화학/ },
  { code: '00401731', name: 'LG전자', re: /LG전자/ },
];

/** 한 주에 일정 후보로 넣는 회사 수(1·4·7·10월 말엔 스무 곳이 한 주에 몰린다) */
export const EARNINGS_WEEK_MAX = 8;

/** 실적 발표 일정의 회사. 이름(첫 쉼표 앞)에 회사 하나와 '실적'이 있을 때만 */
export function earningsCorp(title: string): DartCorp | null {
  const name = title.split(/[,，]/)[0]!;
  if (!/실적|어닝/.test(name)) return null;
  const hit = DART_CORPS.filter((c) => c.re.test(name));
  return hit.length === 1 ? hit[0]! : null;
}

export interface EarningsDate {
  date: string;
  name: string;
  /** '3분기'·'4분기'. 모르면 빈 글 */
  quarter: string;
}

/** 공시 본문(HTML)에서 글만 */
export const dartText = (html: string): string =>
  html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

/** 실적 발표를 예고하는 공시 제목인지 */
export const isScheduleReport = (name: string) => /기업설명회\(IR\)개최|결산실적공시예고/.test(name.replace(/\s/g, ''));
/** 회사 자신의 잠정실적 공시 제목인지(자회사 것·전망은 빼고) */
/** 연결 기준인지(네이버·카카오는 연결과 개별을 같은 날 따로 낸다. 기사는 연결을 말한다) */
export const isConsolidated = (name: string) => /연결재무제표기준/.test(name.replace(/\s/g, ''));
export const isPrelimReport = (name: string) => /^(?:\[기재정정\])?(?:연결재무제표기준)?영업\(잠정\)실적\(공정공시\)$/.test(name.replace(/\s/g, ''));

const quarterOf = (month: number) => `${Math.ceil(month / 3)}분기`;

/**
 * 예고 공시에서 실적 발표일. 기업설명회는 목적이 실적 발표일 때만(해외 투자자 방문·간담회는 이미 낸 실적을 설명하는 자리라 뺀다).
 * 공시한 날과 같은 날이거나 지난 날이면 예고가 아니다
 */
export function parseEarningsDate(text: string, filed: string): Omit<EarningsDate, 'name'> | null {
  const plan = /공시\s?예정일\s*(\d{4}-\d{2}-\d{2})/.exec(text)?.[1];
  if (plan) {
    const end = /종료일\s*(\d{4})-(\d{2})-\d{2}/.exec(text);
    return plan > filed ? { date: plan, quarter: end ? quarterOf(Number(end[2])) : '' } : null;
  }
  const date = /일시\s*(\d{4}-\d{2}-\d{2})/.exec(text)?.[1];
  const purpose = /개최목적\s*(.*?)\s*4\.\s*개최방법/.exec(text)?.[1] ?? '';
  const method = /개최방법\s*(.*?)\s*5\.\s*후원기관/.exec(text)?.[1] ?? '';
  const topic = /주요\s?설명회내용\(요약\)\s*(.*?)\s*7\.\s*결정일자/.exec(text)?.[1] ?? '';
  const all = `${purpose} ${topic}`;
  if (!date || date <= filed || !/실적/.test(all)) return null;
  if (/NDR|Non-?Deal|로드쇼|Roadshow|Conference\s?참[가석]|컨퍼런스\s?참[가석]|코퍼레이트|Corporate\s?Day/i.test(`${all} ${method}`)) return null;
  // 여러 투자자에게 한 번에 말하는 발표만(1:1·소그룹 면담은 발표 뒤 설명이다)
  if (/One-?on-?One|1\s?[:대]\s?1|소그룹|그룹\s?미팅|면담/i.test(method) || !/실적\s?(?:발표|설명|공시)|경영실적|영업실적/.test(all)) return null;
  const q = /([1-4])\s?분기|([1-4])Q/i.exec(all);
  return { date, quarter: q ? `${q[1] ?? q[2]}분기` : '' };
}

const num = (s: string | undefined) => (s && /^-?[\d,]+(?:\.\d+)?$/.test(s) ? Number(s.replaceAll(',', '')) : null);
/** 단위 → 원 */
const UNIT: Record<string, number> = { 조원: 1e12, 십억원: 1e9, 억원: 1e8, 백만원: 1e6, 천원: 1e3, 원: 1 };

/** 원 → '107.4조 원'·'8,120억 원' */
export function wonText(won: number): string {
  const abs = Math.abs(won);
  if (abs >= 1e12) {
    const jo = Math.round(abs / 1e10) / 100;
    return `${won < 0 ? '−' : ''}${jo.toLocaleString('en-US', { maximumFractionDigits: 2 })}조 원`;
  }
  return `${won < 0 ? '−' : ''}${Math.round(abs / 1e8).toLocaleString('en-US')}억 원`;
}

export interface PrelimRow {
  label: '매출' | '영업이익' | '순이익';
  now: number;
  /** 전년 동기·전 분기보다(%, 흑자·적자가 바뀌었으면 없다) */
  yoy: number | null;
  qoq: number | null;
}
export interface Prelim {
  /** '2026년 3분기' */
  period: string;
  rows: PrelimRow[];
}

const LABELS = [
  ['매출', '매출액'],
  ['영업이익', '영업이익'],
  ['순이익', '당기순이익'],
] as const;

/**
 * 잠정실적 공시 본문에서 분기 매출·영업이익·순이익. 한 줄은 '당해실적 당기 전기 전기대비 흑적자 전년동기 전년동기대비 흑적자' 차례다.
 * 다달이 내는 판매 실적(현대차·기아)처럼 석 달치가 아니거나 영업이익이 없으면 null
 */
export function parsePrelim(text: string): Prelim | null {
  const span = /당기실적\s*(\d{4}-\d{2}-\d{2})\s*~\s*(\d{4}-\d{2}-\d{2})/.exec(text);
  const unit = UNIT[(/단위\s*:\s*([가-힣]+)/.exec(text)?.[1] ?? '').replace(/\s/g, '')];
  if (!span || !unit) return null;
  const days = (Date.parse(span[2]!) - Date.parse(span[1]!)) / 86_400_000;
  if (days < 80 || days > 100) return null;
  const rows: PrelimRow[] = [];
  for (const [label, name] of LABELS) {
    const cells = new RegExp(`${name}\\s*당해실적\\s+(\\S+)\\s+(\\S+)\\s+(\\S+)\\s+(\\S+)\\s+(\\S+)\\s+(\\S+)`).exec(text);
    const now = num(cells?.[1]);
    if (!cells || now == null) continue;
    const prev = num(cells[2]);
    const year = num(cells[5]);
    // 등락률은 두 값이 모두 흑자일 때만 직접 셈한다(회사마다 반올림·부호가 달라)
    const pct = (a: number | null) => (a != null && a > 0 && now > 0 ? Math.round((now / a - 1) * 1000) / 10 : null);
    rows.push({ label, now: now * unit, yoy: pct(year), qoq: pct(prev) });
  }
  return rows.some((r) => r.label === '영업이익') ? { period: `${span[1]!.slice(0, 4)}년 ${quarterOf(Number(span[2]!.slice(5, 7)))}`, rows } : null;
}

const change = (n: number | null, than: string) => (n == null ? '' : n === 0 ? `${than} 수준` : `${than}보다 ${Math.abs(n)}% ${n > 0 ? '증가' : '감소'}`);

/** 결과를 정리하는 AI에게 기사처럼 주는 글(회사가 낸 숫자 그대로) */
export function prelimText(name: string, p: Prelim): string {
  const lines = p.rows.map((r) => {
    const than = [change(r.yoy, '1년 전 같은 분기'), change(r.qoq, '바로 앞 분기')].filter(Boolean).join(', ');
    return `${p.period} ${r.label} ${wonText(r.now)}${than ? `(${than})` : ''}.`;
  });
  return `${josa(name, '이', '가')} 금융감독원 전자공시에 낸 ${p.period} 잠정실적이다. ${lines.join(' ')} 외부감사가 끝나지 않은 잠정치라 확정 실적과 다를 수 있다.`;
}

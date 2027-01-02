import { tidyAmount } from '@maengo/core/amount';
import { briefText } from '@maengo/core/josa';
import { oddsHit, oddsTop, type OddsCheck } from '@maengo/core/market-call';
import { mapLimit } from './limit';

// 출근길·퇴근길 알림 문구(2026-11-19 사용자: 뉴스 제목이 아니라 그 사람이 관심 가질 내용으로,
// 2026-11-26 사용자: 딱 봐도 궁금해할 한 줄로, 2026-11-27 사용자: 소식 몇 개·출근길 브리핑 같은 말 쓰지 말고 핵심 이슈만,
// 예를 들어 코스피 5000선 붕괴처럼. 왜 그런지는 앱 안 브리핑이 답한다).
// 제목(잠금 화면 굵은 첫 줄)은 오늘의 핵심 이슈를 사건 그대로, 본문은 같은 사건의 사실 한 줄. 앱 안내 말(브리핑·소식 n개)은 넣지 않는다
// (11-26까지 본문은 늘 '출근길 브리핑 · 소식 10개'였다).
// 오늘의 흐름(웹 쪽 lib/server/briefing-insight.ts, 형식 17)이 같은 호출에서 알림 제목(push)·본문(pushNote)을 만들어 두니 그것을 쓴다.
// DB·AI를 직접 부르지 않는 계산만 둔다(흐름은 콜백으로 받는다). 테스트: __tests__/push-copy.test.ts

/** 알림에 쓸 오늘의 흐름의 일부 */
export interface PushInsight {
  /** 오늘의 흐름 큰 제목(앱 오늘 화면 맨 위와 같은 글) */
  headline: string;
  /** 큰 제목이 닿는 회원 사정의 꼬리표. 비면 오늘 소식 가운데 그 사람 사정에 닿는 게 없다 */
  about: string;
  /** 알림 한 줄(오늘의 핵심 이슈, 사건 그대로 24자 안팎). 형식 16 이전에 만든 흐름이나 거르기에 걸리면 없다 */
  hook?: string;
  /** 알림 본문(같은 사건의 사실 한 줄, 형식 17). 없으면 본문 없이 제목만 */
  note?: string;
  /** 첫 흐름(핵심 이슈)의 핵심 사실 한 줄. 알림 한 줄이 없을 때 제목으로 */
  fact?: string;
  /** 둘째 흐름의 줄 제목·핵심 사실(같은 날 1분 긴급 브리핑이 이미 같은 장 급변을 알렸을 때 퇴근길 알림이 대신 쓴다, sameDayShock) */
  next?: { title: string; fact?: string };
  /** 이슈 줄 제목·핵심 사실(차례대로). 아침 알림 제목을 밤사이 결과로 쓸 때 그 결과를 다룬 이슈를 찾는다(lib/result-news leadNight) */
  flows?: { title: string; fact?: string }[];
  /** 퇴근길: 아침에 보인 코스피 비율과 오늘 종가(웹 MarketClose.check). 아침 예상이 없던 날·쉬는 날엔 없다 */
  check?: OddsCheck;
}

/** 코스피 지수가 오르고 내린 이야기인 제목 */
const KOSPI_MOVE = /코스피(?!\s?(?:200|상장|편입|이전)).*(?:상승|하락|급등|급락|폭등|폭락|반등|마감|회복|붕괴|돌파|탈환|이탈|보합|\d%)/;

/**
 * 퇴근길 알림 둘째 줄: 아침 예상이 맞았는지(2027-01-02 사용자 '응 이대로 진행하고', 퇴근길에 다시 들어올 까닭). 제목은 그날 뉴스 그대로 두고 본문만 바꾼다.
 * '코스피 1.93% 반등, 5,200선 회복' / '아침 예상 하락 58%, 빗나감'. 글은 앱 '오늘 장 마감'의 아침 예상 줄과 같은 말(맞음·빗나감).
 * 제목이 코스피 지수의 등락일 때만(코스피 상장·코스피200 편입은 아니다. 다른 소식 아래 붙으면 무엇의 예상인지 모른다). 아침에 '거의 반반'이라 한 날과 종가가 그대로인 날은 채점하지 않아 null → 원래 본문
 */
export function morningCheck(copy: { title: string; body: string }, insight: PushInsight | null | undefined): { title: string; body: string } | null {
  const check = insight?.check;
  if (!check || !KOSPI_MOVE.test(copy.title)) return null;
  const hit = oddsHit(check);
  return hit === null ? null : { title: copy.title, body: `아침 예상 ${oddsTop(check.odds)}, ${hit ? '맞음' : '빗나감'}` };
}

/** 국내 장 급변·마감을 말하는 제목(1분 긴급 브리핑과 같은 사건으로 본다) */
const KR_MARKET_TITLE = /코스피|코스닥|국내\s?증시|사이드카|서킷\s?브레이커/;

/**
 * 같은 사건은 하루 한 번(2026-12-25 사용자 '모두 다 해', 보고서 제안 4): 오늘 1분 긴급 브리핑 알림이 이미 나갔고 퇴근길 알림 제목이 같은 국내 장 이야기면
 * 둘째 흐름(다른 사건)을 제목·본문으로 쓴다. 둘째 흐름이 없거나 그것도 국내 장 이야기면 null(원래 문구 그대로 보낸다)
 */
export function sameDayShock(copy: { title: string; body: string }, insight: PushInsight | null | undefined, urgentToday: boolean): { title: string; body: string } | null {
  if (!urgentToday || !insight?.next || !KR_MARKET_TITLE.test(copy.title)) return null;
  const title = clampClause(tidyPush(insight.next.title), TITLE_MAX);
  if (!title || KR_MARKET_TITLE.test(title) || POLITE_END.test(title)) return null;
  // 사실 줄이 해요체(12-19 이전 흐름)면 개조식으로 바꿔 한 번 더 본다. 그래도 안 맞으면 제목만
  return { title, body: bodyLine(insight.next.fact, title) || bodyLine(briefText(clean(insight.next.fact ?? '')), title) };
}

/** 흐름이 없을 때 쓰는 그 브리핑 첫 소식 */
export interface FirstNews {
  title?: string | null;
  /** 한 줄 요약 */
  short?: string | null;
}

/**
 * 알림 제목 글자 수 상한(대신 쓰는 큰 제목·핵심 사실·첫 소식 제목을 고르는 자리).
 * 앱이 만든 알림 한 줄(hook)은 웹 쪽에서 24자 안쪽으로 거른다(apps/web/lib/insight-rules.ts PUSH_MAX, 2026-12-19 제목 점검: 아이폰 잠금 화면 굵은 줄은 18자 안팎).
 * 대신 쓰는 줄까지 24자로 자르면 펼친 알림에서도 잘려 보여 32에 둔다(잠금 화면에서는 기기가 자른다)
 */
export const TITLE_MAX = 32;
/**
 * 알림 본문 너비 상한: 잠금 화면 한 줄(한글 19자 너비, lineWidth로 잰다).
 * 2026-12-25 사용자 '서브텍스트도 한줄로 핵심만': 본문은 제목을 받쳐 주는 사실 하나, 애널리스트 판단은 앱 안 브리핑·리포트에.
 * 아이폰 잠금 화면 본문 한 줄은 한글 19자 안팎에서 줄이 바뀐다(안드로이드 접힌 알림은 24자 안팎에서 잘림). 앱이 만든 본문은 웹 쪽에서 40자 안쪽까지 저장(PUSH_NOTE_MAX)
 */
export const BODY_MAX = 19;

/** 한 줄 너비(한글 1, 띄어쓰기 0.33, 숫자·영문·기호 0.6) */
export function lineWidth(s: string): number {
  let w = 0;
  for (const ch of s) w += ch === ' ' ? 0.33 : /[\u0000-\u024f·~]/.test(ch) ? 0.6 : 1;
  return w;
}

const clean = (s: string | undefined | null) => (s ?? '').replace(/\s+/g, ' ').trim();

/**
 * 알림 글 다듬기(2026-12-25 사용자 '푸시 알림 제목이랑 내용이 너무 들쭉날쭉'): 기사 제목의 화살표('나스닥 1.08%↓')는 낱말로,
 * 금액·수 띄어쓰기는 앱 화면과 같은 규칙으로('4만4650달러' → '4만 4,650달러', '9768만원' → '9,768만 원', 메모리 number-notation·core/deep spaceAmounts)
 */
export function tidyPush(s: string): string {
  return clean(
    tidyAmount(
      clean(s)
        .replace(/(\d[\d.,]*\s*%?p?)\s*[↓▼]/g, '$1 하락')
        .replace(/(\d[\d.,]*\s*%?p?)\s*[↑▲]/g, '$1 상승')
        .replace(/[↓↑▲▼]/g, ' ')
        .replace(/(?<![\d,.])(\d)(\d{3})(?=\s*(?:종목|톤|대(?![가-힣])))/g, '$1,$2'),
    ),
  );
}

/** 존댓말로 끝난 줄(알림 제목·본문은 신문 제목·개조식, 2026-12-19) */
const POLITE_END = /(?:요|니다)[.!]?$/;
/** 날짜('12월 23일', 숫자 앞 '24일'): 알림 본문엔 군더더기라 빼고, 되풀이 판단의 숫자에서도 뺀다 */
const DATE_WORD = /\d{1,2}월\s*\d{1,2}일\s*|(?<=\s|^)\d{1,2}일\s+(?=[\d+\-−])/g;
const numbersOf = (s: string) => [...s.replace(DATE_WORD, ' ').replace(/(\d),(?=\d{3})/g, '$1').matchAll(/\d+(?:\.\d+)?/g)].map((m) => m[0]);

/**
 * 본문이 제목을 되풀이하는지: 글이 같거나 한쪽이 다른 쪽을 품거나, 본문의 숫자가 모두 제목에 있는 숫자뿐이면('근원 PCE 3.4%, 3년 만에 최고' / '근원 PCE도 3.4%로 3년 만에 최고치', 2026-12-24 운영).
 * 숫자 없는 본문은 글자 두 개씩 60% 넘게 겹치면('앤트로픽 2.7% 상승, 상장 후 최고가' / '상장 후 최고 종가')
 */
export function repeatsTitle(title: string, body: string): boolean {
  const t = clean(title);
  const b = clean(body);
  if (!t || !b) return false;
  if (t === b || t.includes(b) || b.includes(t)) return true;
  const inBody = numbersOf(b);
  if (inBody.length) {
    const inTitle = new Set(numbersOf(t));
    return inBody.every((n) => inTitle.has(n));
  }
  const gb = grams(b);
  if (gb.size < 3) return false;
  const gt = grams(t);
  return [...gb].filter((g) => gt.has(g)).length / gb.size >= 0.6;
}

const grams = (x: string) => {
  const s = x.replace(/[\s.,…·'"“”‘’()!?-]/g, '');
  return new Set([...Array(Math.max(0, s.length - 1))].map((_, i) => s.slice(i, i + 2)));
};

/**
 * 본문 한 줄 고르기: 통째로 한 줄에 들면 그대로, 아니면 쉼표로 나뉜 마디 가운데 한 줄에 들고 제목을 되풀이하지 않는 첫 마디.
 * 마디 중간은 자르지 않는다('나스닥100 편입 뒤 이틀간 11.1% 내렸다가…'를 보내지 않는다). 날짜·끝 마침표는 뺀다. 못 고르면 빈 문자열
 */
export function bodyLine(raw: string | null | undefined, title: string): string {
  const s = tidyPush((raw ?? '').replace(DATE_WORD, ' ')).replace(/(?<=[가-힣\d%])\.$/, '');
  if (!s || POLITE_END.test(s)) return '';
  const parts = [s, ...s.split(/,\s+/).map((x) => x.trim())];
  return parts.find((x) => x && lineWidth(x) <= BODY_MAX && !POLITE_END.test(x) && !repeatsTitle(title, x)) ?? '';
}

/**
 * 길면 뜻 덩어리 자리에서 자른다(2026-12-25: 줄임표 '…'는 나쁜 소식에만 쓰는 표시라(메모리 push-copy-keep) 잘린 자리에 붙이지 않는다).
 * 쉼표 앞이 충분히 길면 거기서('3분기 건설공사 계약액 77조 원, 전년보다 28.4%…' → '3분기 건설공사 계약액 77조 원'), 아니면 띄어쓰기 자리에서
 */
const clampClause = (s: string, max: number) => {
  if (s.length <= max) return s;
  const head = s.slice(0, max + 1);
  const comma = Math.max(head.lastIndexOf(', '), head.lastIndexOf('·'));
  if (comma >= max * 0.45) return head.slice(0, comma).trim();
  const cut = s.slice(0, max);
  const at = cut.lastIndexOf(' ');
  return (at >= max * 0.6 ? cut.slice(0, at) : cut).replace(/[,·…\s]+$/, '');
};

/**
 * 알림 제목 = 오늘의 핵심 이슈 한 줄. 알림 한 줄(hook)이 먼저, 없으면 상한 안에 드는 큰 제목(앱을 열면 맨 위에 보이는 글, 2026-12-19부터 신문 제목 꼴), 그다음 첫 흐름의 핵심 사실.
 * 존댓말로 끝난 줄(12-19 이전 큰 제목)은 후보에서 뺀다. 다 길면 첫 후보를 뜻 덩어리 자리에서 자른다
 * (2026-12-25 사용자 '제목이랑 내용이 너무 들쭉날쭉': '코스피 12월 23일 5,223.44로 0.97% 상승…'처럼 사실 줄을 잘라 보냈다).
 * 다 없으면 null → 호출한 쪽이 그 브리핑 첫 소식 제목으로 보낸다
 */
export function pushTitle(insight: PushInsight | null | undefined): string | null {
  if (!insight) return null;
  const hook = tidyPush(insight.hook ?? '');
  if (hook) return clampClause(hook, TITLE_MAX);
  const lines = [tidyPush(insight.headline), tidyPush(insight.fact ?? '')].filter((x) => x && !POLITE_END.test(x));
  const fits = lines.find((x) => x.length <= TITLE_MAX);
  if (fits) return fits;
  const first = lines[0] ?? tidyPush(insight.headline);
  return first ? clampClause(first, TITLE_MAX) : null;
}

/**
 * 알림 제목과 본문. 흐름이 있으면 제목은 pushTitle(뉴스 제목처럼 무슨 일), 본문은 그걸 받쳐 주는 사실 한 줄: 알림 한 줄과 짝인 사실(note) →
 * 첫 흐름(같은 핵심 이슈)의 핵심 사실(fact) 가운데 bodyLine이 고른 첫 것. 둘 다 못 쓰면 빈 본문.
 * (2026-12-25 사용자 '푸시 알림은 사용자가 관심있어할만한 뉴스 제목같이 넣고, 서브텍스트도 한줄로 핵심만', '애널리스트 판단은 브리핑이나 레포트에 들어가는거지':
 *  판단 줄(effect·claim)은 알림에 쓰지 않는다. 같은 날 '제목이랑 내용이 너무 들쭉날쭉': 본문 없는 알림이 브리핑마다 0~16건 섞였다)
 * 흐름이 없으면 첫 소식 제목과 그 한 줄 요약의 첫 문장(개조식으로). 제목을 못 정하면 null
 */
export function pushCopy(insight: PushInsight | null | undefined, first: FirstNews | null | undefined): { title: string; body: string } | null {
  const fromInsight = pushTitle(insight);
  if (fromInsight) {
    const note = clean(insight!.hook) ? insight!.note : '';
    const body = [note, insight!.fact].map((x) => bodyLine(x, fromInsight)).find(Boolean) ?? '';
    return { title: fromInsight, body };
  }
  const title = fallbackTitle(first?.title);
  if (!title) return null;
  // 첫 소식 한 줄 요약은 해요체라 개조식으로 바꿔 보낸다('다우지수가 5만선을 회복했어요.' → '다우지수 5만선 회복', 2026-12-19 원고·권유 말고는 개조식).
  // 바꾸지 못해 존댓말이 남으면 제목만
  const short = briefText(clean(first?.short ?? '').split(/(?<=[.!?])\s+/)[0] ?? '');
  return { title, body: bodyLine(short, title) };
}

/** 흐름이 없을 때 제목으로 쓸 첫 소식 제목(공백·화살표·숫자 표기 정리, 길면 뜻 덩어리 자리에서 자르기) */
export function fallbackTitle(firstNewsTitle: string | null | undefined): string | null {
  const t = tidyPush(firstNewsTitle ?? '');
  return t ? clampClause(t, TITLE_MAX) : null;
}

export type Slot = 'am' | 'pm';
export type InsightFetcher = (userId: string, slot: Slot) => Promise<PushInsight | null>;

export const insightKey = (userId: string, slot: Slot) => `${userId}|${slot}`;

/**
 * 알림을 보내기 직전, 사람마다 오늘의 흐름을 읽거나 만든다(이미 만들어 둔 것이 있으면 바로 읽는다).
 * 한 사람에 perUserMs, 모두 합쳐 totalMs를 넘기면 그 사람은 null(= 첫 소식 제목으로 보낸다). 실패도 null.
 * 시간이 넘은 요청은 끊지 못하니 뒤에서 마저 돌아 저장되고, 다시 보내거나 앱을 열 때 그 결과를 쓴다
 */
export async function gatherInsights(
  jobs: readonly { userId: string; slot: Slot }[],
  fetchInsight: InsightFetcher,
  /**
   * leadMs: 첫 사람을 혼자 먼저, 이 시간까지 기다린다(공통 브리핑 2026-12-24: 분석은 브리핑마다 하나라 첫 사람 것이 만들어지면 나머지는 옮겨 쓰기만 한다.
   * 동시에 여럿을 시작하면 사람당 상한(perUserMs)을 넘긴 첫 무리가 모두 첫 소식 제목으로 나갔다). 브리핑(slot)마다 한 번
   */
  opts: { totalMs: number; perUserMs: number; concurrency: number; leadMs?: number },
): Promise<Map<string, PushInsight | null>> {
  const out = new Map<string, PushInsight | null>();
  const until = Date.now() + opts.totalMs;
  const one = async ({ userId, slot }: { userId: string; slot: Slot }, limitMs: number) => {
    const key = insightKey(userId, slot);
    const left = Math.min(limitMs, until - Date.now());
    if (left <= 0) {
      out.set(key, null);
      return;
    }
    // 뒤에서 늦게 실패해도 처리되지 않은 거절이 되지 않게 먼저 catch를 건다
    const work = (async () => fetchInsight(userId, slot))().catch(() => null);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), left);
    });
    out.set(key, await Promise.race([work, late]));
    clearTimeout(timer);
  };
  let rest = [...jobs];
  if (opts.leadMs) {
    const leads = rest.filter((j, i) => rest.findIndex((x) => x.slot === j.slot) === i);
    for (const lead of leads) await one(lead, Math.max(opts.perUserMs, opts.leadMs));
    rest = rest.filter((j) => !leads.includes(j));
  }
  await mapLimit(rest, opts.concurrency, (job) => one(job, opts.perUserMs));
  return out;
}

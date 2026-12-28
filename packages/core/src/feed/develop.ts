import { impactOf } from './impact';
import { DRIVERS, HEADLINE_OUTLETS, headlineBoost, isMarketHeadline, marketDriver, type DriverKind } from './driver';
import { isCoin, isPromo, isSideStory, type LineupCandidate } from './lineup';
import { cosine, SIMILAR_COSINE, SIMILAR_COSINE_SAME_TOPIC } from './similar';

// 이미 큰 사건이거나 앞 브리핑에서 전한 사건이 '바뀐' 소식(2026-12-28 첫 평일 점검 → 사용자 '응 아침 오후 함께 만들고').
// 12-28 06:35 '[속보] 트럼프 "대중 반도체 수출통제법 서명 않겠다"'를 06:40에 받고도 07:10 출근길에 넣지 못했다. 걸린 데가 넷이다:
//   ① 경제 분류 관련도 0.393(기준 0.4) ② 언론사 한 곳(기준 네 곳) ③ 이틀 전 전한 '서명 방침'과 벡터가 가까워 '되풀이'로 뺌 ④ 월요일 07:00 추가 수집을 쉼
// 되풀이인지 바뀐 것인지는 벡터로는 알 수 없다(0.875). 그래서 제목의 결정 말(서명·통과·합의·연장…)이 앞 제목과 달라졌는지를 본다. 순수 함수, 제목만

/** 결정·상태를 말하는 말. 이 말의 됨/안 됨/할 참이 바뀌면 사건이 바뀐 것이다 */
const ACTS = ['서명', '통과', '가결', '부결', '타결', '합의', '체결', '결렬', '파기', '발효', '시행', '연장', '유예', '철회', '취소', '연기', '보류', '중단', '재개', '해제', '부과', '인상', '인하', '동결', '발동', '승인', '휴전', '종전', '봉쇄', '폐지', '도입'] as const;
export type Act = (typeof ACTS)[number];
/** done 됨 · plan 할 참 · no 안 됨 · cited 이미 있는 일을 까닭으로 든 것('서명에 반발'·'연장에 상승'). cited는 앞 소식이면 된 일, 새 소식이면 새 결정이 아니다 */
export type ActState = 'done' | 'plan' | 'no' | 'cited';

/** 결정 말로 시작하지만 다른 낱말인 것. '합의안'·'연장안'은 안(案)이라 '안 했다'가 아니고, '연기금'은 연기가 아니다(2026-12-28 따로 읽힌 검토) */
const OTHER_WORD = /^(?:문|서(?!\s?(?:명|안|두))|적(?!\s)|사(?!실)|부(?!과|결)|권(?!\s?고)|식|자(?=[\s가는의])|안(?=[\s,…"”'’·을이은도과]|$)|금(?!\s?(?:지|융|리))|점(?!검)|[폭률율분액]|\s?기간)/;
const OTHER_WORDS: Partial<Record<Act, RegExp>> = {
  연기: /^(?:금|자|력)/,
  중단: /^(?:기|편)/,
  재개: /^(?:발|통|장)/,
  종전: /^(?:의|보다|\s?(?:최고|최저|최대|기록|전망|예상|대비))/,
  시행: /^(?:령|착오|일)/,
  발효: /^(?:일|\s?식품)/,
  파기: /^\s?환송/,
  체결: /^\s?강도/,
  연장: /^(?:전|\s?근로)/,
  인하: /^대(?:\s|병원|학)/,
  동결: /^\s?(?:자금|자산)/,
  취소: /^\s?(?:수수료|표)/,
};
/** 결정 말 바로 뒤가 이러면 하지 않는다는 뜻('서명 않겠다'·'합의 불발'·'부과 유예') */
const NO = /^\s?(?:은|는|을|를|도|이|가|에|에는)?\s?(?:하지\s?|하진\s?|하지는\s?|되지\s?|되진\s?|되지는\s?)?(?:않|안\s?(?:하|한|해|할|했|되|된|될|돼|됐)|못\s?(?:하|한|해|할|했)|거부(?!권)|거절|포기|철회|보류|취소|번복|불발|무산|실패|없[이다었는]|필요\s?(?:가\s?|는\s?|도\s?)?없|유예|연기|미루|미뤄|미룬|백지화|뒤집)/;
/** '합의에 도달하지 못해'·'합의에 이르지 못하고' */
const NO_REACH = /^에\s?(?:도달하|이르)지(?:는|도)?\s?(?:못|않)/;
const REACHED = /^에\s?(?:도달|이르렀|이르러|이른|성공)/;
/** 이어지던 것이 끝났거나 깨졌다('무역휴전 파기'·'관세 유예 종료'). '합의 끝났다'는 합의가 된 것이라 끝났다는 말은 이어지는 상태에만 */
const BROKEN = /^[’'”"]?\s?(?:은|는|을|를|도|이|가)?\s?(?:파기|폐기|무효화|붕괴)/;
const ENDED = /^[’'”"]?\s?(?:은|는|을|를|도|이|가)?\s?(?:종료|만료|끝났|끝나|끝내|깨졌|깨진|깨져)/;
const LASTING: ReadonlySet<Act> = new Set(['휴전', '봉쇄', '유예', '동결', '중단'] as const);
/** 하지 않는다는 말 뒤가 이러면 아직 정해지지 않았다('부과 취소 소송'·'부과 안 할 수도'·'철회 촉구'·'합의 안 되면') */
const NO_YET = /^[가-힣]{0,2}\s?(?:소송|청구|심판|요청|요구|촉구|신청|가능|수도|수\s?있|까(?![지])|검토|논의|여부|위기|우려|시사|전망|듯|압박|고심|저울질|주장|땐|면(?![가-힣])|시(?=\s)|전(?=[\s…,]|$)|임박|앞두|앞둔|시한|예정|예고|경고)/;
/** 결정 말 바로 뒤가 이러면 아직 하지 않은 일('서명 방침'·'인상 검토'·'통과될 듯'·'승인 신청') */
const PLAN = /^\s?(?:은|는|을|를|도|이|가|에|안|할|하는|하기로|한다는)?\s?(?:방침|검토|예고|예정|추진|계획|전망|시사|가능|임박|촉구|요구|압박|앞두고|앞둔|앞둬|여부|주목|관측|예상|기대|우려|논의|협상|협의|초읽기|준비|저울질|만지작|시도|목표|위해|위한|필요|신청|심사|절차|요청|제안|제의|건의|조건|소송|청구|시한|근접|눈앞|문턱|유력|가닥|기로|고심|난항|진통|불투명|서두르|신중|저지|의사|희망|선호|촉각|두고\s?보|나올까|나서|나선|만\s?남|불사|하겠|되겠|하라|해야|돼야|말아야|될\s?뻔|[할될]\s?(?:것|듯|수도|전망|방침|계획|까|지))/;
/** 결정이 아니라 이미 있는 일을 까닭으로 든 말('서명에 반발'·'인상 여파'·'연장 소식에'·'부과 위법 판결') */
const CITED = /^\s?(?:합의|결정)?\s?(?:에(?!는|도)\s?(?:[가-힣A-Za-z"“'‘]|[,…])|에도|(?:심각하게\s?|심각\s?)?(?:위반|위배|훼손|흔드|흔들|존중|유지|이행)|소식|효과|여파|이후|뒤|후|덕|탓|따른|영향|위법|무효|효력|(?:으)?로\s?(?:인한|인해|추가))/;
/** 아직 정하지 않은 경우를 따지는 말('서명해도 거부해도 부담'·'합의하더라도'·'부과 시 타격') */
const SUPPOSE = /^\s?(?:해도|하더라도|되더라도|하든|되든|돼도|하면|되면|하나(?=[\s…?]|$)|되나(?=[\s…?]|$)|된다면|한다면|하려면|되려면|할지|될지|하느냐|일지|이냐|냐\s|땐|시(?=\s)|[할될]\s?(?:때|경우))/;
/** '무역휴전 연장·AI 내용 없었다'·'휴전 발표 없었다'·'서명도 거부권도 부담' */
const UNSAID = /^[’'”"]?(?:[·\s][가-힣A-Za-z·]{1,6})?\s?(?:내용|발표|언급|얘기|소식)\s?(?:은|는|이|도)?\s?(?:없|안\s?해)|^도\s?거부권/;
/** 하기로 해도 아직인 결정('서명키로'·'체결하기로'). 연장·인상처럼 정하면 된 것은 그대로 된 일 */
const TO_DO = /^\s?(?:하기로|키로)/;
const SIGNED: ReadonlySet<Act> = new Set(['서명', '체결', '통과', '가결', '발효', '시행'] as const);
/** 앞에 붙어 '안 된다'로 만드는 말('미합의'·'불승인'). '대미합의'·'한미합의'의 미는 나라 이름이라 낱말이 거기서 시작할 때만 */
const NO_AHEAD = /(?:^|[^가-힣A-Za-z])(?:미|불)$/;

/** 결정 말 하나의 앞 두 글자(head)와 뒤 열 글자 남짓(tail)으로 본 상태. '합의문'·'인상적'·'시행사'·'도입부'처럼 다른 낱말의 앞머리면 null */
export function actState(head: string, tail: string, act: Act): ActState | null {
  if (OTHER_WORD.test(tail) || OTHER_WORDS[act]?.test(tail) || (act === '폐지' && head === '상장')) return null;
  if (NO_REACH.test(tail)) return 'no';
  if (REACHED.test(tail)) return 'done';
  const no = NO.exec(tail) ?? BROKEN.exec(tail) ?? (LASTING.has(act) ? ENDED.exec(tail) : null);
  if (no) return NO_YET.test(tail.slice(no[0].length)) ? 'plan' : 'no';
  if (NO_AHEAD.test(head)) return 'no';
  if (UNSAID.test(tail) || (SIGNED.has(act) && (TO_DO.test(tail) || /곧\s$/.test(head)))) return 'plan';
  return PLAN.test(tail) || SUPPOSE.test(tail) ? 'plan' : CITED.test(tail) ? 'cited' : 'done';
}

/** 제목의 결정 말마다 됨(done)·할 참(plan)·안 됨(no). 같은 말이 두 번 나오면 뒤의 것(제목은 뒤가 새 소식일 때가 많다) */
export function actsOf(title: string): Map<Act, ActState> {
  const out = new Map<Act, ActState>();
  for (const act of ACTS) {
    for (const m of title.matchAll(new RegExp(act, 'g'))) {
      const tail = title.slice(m.index + act.length, m.index + act.length + 14);
      const head = title.slice(Math.max(0, m.index - 2), m.index);
      const state = actState(head, tail, act);
      if (state) out.set(act, state);
    }
  }
  return out;
}

/** 서로 뒤집힌 결정 */
const OPPOSITE: Partial<Record<Act, readonly Act[]>> = {
  통과: ['부결'],
  가결: ['부결'],
  부결: ['통과', '가결'],
  타결: ['결렬', '파기'],
  합의: ['결렬', '파기'],
  체결: ['결렬', '파기'],
  결렬: ['타결', '합의', '체결'],
  파기: ['타결', '합의', '체결'],
  재개: ['중단'],
  중단: ['재개', '시행'],
  해제: ['봉쇄', '부과'],
  봉쇄: ['해제'],
};

export type Change = { act: Act; how: 'reversed' | 'advanced' };

/**
 * 새 제목이 앞 제목의 사건을 바꾼 것인지. reversed는 뒤집힘('서명 방침' → '서명 않겠다', '합의' → '결렬'), advanced는 다음 단계로 간 것('통과 임박' → '통과').
 * 앞 제목에 아예 없던 결정 말('서명 방침' 뒤 '발효')도 advanced다. 그대로면 null
 */
export function changeOf(now: string, before: string): Change | null {
  const a = actsOf(now);
  const b = actsOf(before);
  let next: Change | null = null;
  /** 앞 제목에 없던 결정 말. 앞 제목의 결정이 나아간 것이 있으면 그것이 먼저다('동결 전망' → '인상 없이 동결'은 동결이 정해진 것) */
  let fresh: Change | null = null;
  for (const [act, s] of a) {
    if (s === 'plan' || s === 'cited') continue;
    const was = b.get(act);
    if (was) {
      if ((s === 'no') !== (was === 'no')) return { act, how: 'reversed' };
      if (s === 'done' && was === 'plan') next ??= { act, how: 'advanced' };
      continue;
    }
    if (s === 'done' && (OPPOSITE[act] ?? []).some((o) => b.has(o) && b.get(o) !== 'no')) return { act, how: 'reversed' };
    fresh ??= { act, how: 'advanced' };
  }
  return next ?? fresh;
}

const FLASH = /속보|\[\s?[12]보\s?\]|\(\s?[12]보\s?\)/;
/** 언론사가 속보로 낸 글 */
export const isFlash = (title: string | null | undefined): boolean => !!title && FLASH.test(title);
/** 결정이 아니라 풀이·전망·주장인 제목은 사건을 바꾸지 못한다 */
const OPINION = /\?|왜|이유|까닭|전망|분석|칼럼|사설|기고|인터뷰|(?:하|되|않으|없으)면|땐|경우|촉구|가능성|우려|기대|관측|시나리오|주목|변수|총정리|브리핑\]|Q&A|앞두고|이번\s?주|다음\s?주/;

/** 바뀐 소식은 이만큼(시간) 안에 나온 것만. 앞 브리핑 뒤(출근길 14시간·퇴근길 10시간)에 여유 */
export const CHANGE_HOURS = 16;
/** 이만큼 가까우면 같은 사건으로 보고 결정 말을 견준다 */
export const CHANGE_COSINE = SIMILAR_COSINE;
/** 결정 말이 둘 넘게 겹치면 이만큼만 가까워도 같은 바뀜 */
const SAME_CHANGE_COSINE = 0.55;
/** 브리핑 하나에 바뀐 소식·놓친 소식이 앉는 자리 */
export const CARRY_CAP = 2;

/** 견줄 앞 소식: 브리핑에서 전한 것(told)이거나 여러 언론사가 다룬 큰 사건 */
export interface EarlierStory {
  id?: number;
  title: string;
  centroid: number[] | null;
  ageHours: number;
  /** 우리가 전한 브리핑. 전한 적 없는 큰 사건이면 없다 */
  told?: 'today' | 'past';
}

export interface Development<C> {
  item: C;
  change: Change;
  before: EarlierStory;
  /** 앞 소식과 같은 결정을 두고 바뀐 것인지. 아니면(앞 제목에 없던 결정, '수출통제법 딜레마' 곁의 '무역휴전 연장') 큰 사건의 새 결정이지 '앞서 전한 것이 바뀐' 것은 아니다 */
  same: boolean;
  /** 같은 바뀜을 다룬 다른 묶음(되풀이하지 않게 뺀다) */
  twins: C[];
}

/** 앞 소식이 이미 같은 결정을 말했는지(까닭으로 든 것도 된 일로 본다) */
const saidAlready = (now: ReadonlyMap<Act, ActState>, before: ReadonlyMap<Act, ActState>): boolean =>
  [...now].some(([act, s]) => (s === 'done' && (before.get(act) === 'done' || before.get(act) === 'cited')) || (s === 'no' && before.get(act) === 'no'));

/** 같은 바뀜을 다룬 두 묶음인지: 벡터가 같은 사건이면서 같은 결정, 또는 조금 멀어도 결정 말 둘이 겹침('무역휴전 연장' ↔ '무역휴전 6개월 연장 합의') */
function sameChange<C extends LineupCandidate & { centroid?: number[] | null }>(a: Pick<Development<C>, 'item' | 'change'>, b: Pick<Development<C>, 'item' | 'change'>): boolean {
  // '서명'과 '서명 거부'는 같은 결정 말이어도 서로 다른 결과다
  if (changeOf(b.item.title!, a.item.title!)?.how === 'reversed') return false;
  const cos = cosine(a.item.centroid!, b.item.centroid!);
  if (cos >= SIMILAR_COSINE_SAME_TOPIC && (a.change.act === b.change.act || !changeOf(b.item.title!, a.item.title!))) return true;
  const y = actsOf(b.item.title!);
  const shared = [...actsOf(a.item.title!)].filter(([act, s]) => s !== 'plan' && y.has(act) && (y.get(act) === 'no') === (s === 'no')).length;
  return cos >= SAME_CHANGE_COSINE && shared >= 2;
}

/** 바뀐 소식으로 볼 갈래: 지수·기업 하나의 소식은 날마다 바뀌어 뺀다. 나라 밖 다툼은 증시로 이어지는 것만(isMarketHeadline) */
const changeable = (title: string): DriverKind | null => (isMarketHeadline(title, HEADLINE_OUTLETS) && marketDriver(title) !== 'index' ? marketDriver(title) : null);

/** 결정이 바뀌었다고 말할 수 있는 제목인지(벡터를 읽기 전에 거른다): 증시 갈래이고, 풀이·전망이 아니고, 된 일·안 된 일을 말한다 */
export function mayChange(title: string | null | undefined): boolean {
  if (!title || OPINION.test(title) || !changeable(title) || isPromo(title)) return false;
  return [...actsOf(title).values()].some((s) => s === 'done' || s === 'no');
}

/**
 * 앞서 전했거나 이미 큰 사건이 바뀐 소식을 고른다. 언론사가 한 곳이어도, 경제 분류가 약해도, 벡터가 앞 소식과 가까워도 된다.
 * 다만 '안 한다'로 뒤집힌 것이 아니면 속보이거나 언론사 둘 이상일 때만, 앞 소식에 없던 결정 말은 속보일 때만(되풀이 기사의 느슨한 제목을 새 전개로 보지 않게).
 * 전한 소식 가운데 이미 같은 말을 한 것이 있으면 바뀐 것이 아니다
 */
export function developments<C extends LineupCandidate & { centroid?: number[] | null }>(
  pool: readonly C[],
  earlier: readonly EarlierStory[],
  opts: { outletsOf: (id: number) => number; exclude: ReadonlySet<number>; maxAge?: number },
): Development<C>[] {
  const found: Development<C>[] = [];
  for (const c of pool) {
    const title = c.title ?? '';
    if (!c.centroid || c.isVideo || opts.exclude.has(c.id) || c.ageHours > (opts.maxAge ?? CHANGE_HOURS) || !mayChange(title) || isCoin(c)) continue;
    const acts = actsOf(title);
    const same = earlier.filter((e) => e.id !== c.id && !!e.centroid && e.ageHours > c.ageHours && cosine(c.centroid!, e.centroid) >= CHANGE_COSINE);
    const flash = isFlash(title);
    const wide = opts.outletsOf(c.id) >= 2 || c.size >= 2;
    let best: { change: Change; before: EarlierStory } | null = null;
    // 전한 것 먼저, 그중 가장 최근 것과 견준다
    for (const e of [...same].sort((x, y) => Number(!!y.told) - Number(!!x.told) || x.ageHours - y.ageHours)) {
      const change = changeOf(title, e.title);
      if (!change) {
        // 이미 같은 말을 전했다
        if (e.told && saidAlready(acts, actsOf(e.title))) {
          best = null;
          break;
        }
        continue;
      }
      const firm = change.how === 'reversed' && acts.get(change.act) === 'no';
      const newAct = change.how === 'advanced' && !actsOf(e.title).has(change.act);
      if (!(firm || (newAct ? flash : flash || wide))) continue;
      best ??= { change, before: e };
    }
    if (best) found.push({ item: c, ...best, same: best.change.how === 'reversed' || actsOf(best.before.title).has(best.change.act), twins: [] });
  }
  // 같은 바뀜은 하나로: 언론사가 많고 본문이 있는(속보 한 줄이 아닌) 묶음을 대표로
  const rank = (d: Development<C>) => [opts.outletsOf(d.item.id), d.item.size, Number(!isFlash(d.item.title)), -d.item.ageHours] as const;
  found.sort((x, y) => {
    const a = rank(x);
    const b = rank(y);
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return b[i]! - a[i]!;
    return x.item.id - y.item.id;
  });
  const out: Development<C>[] = [];
  for (const d of found) {
    const twin = out.find((o) => sameChange(o, d));
    if (twin) twin.twins.push(d.item);
    else out.push(d);
  }
  // 고른 것끼리 어긋나면 나중 소식이 이긴다('서명' 10시간 전, '서명 거부' 1시간 전). 둘 다 싣거나 틀린 말이 된 쪽을 싣지 않게
  const standing = out.filter((d) => !out.some((o) => o !== d && staleBy(o, [d.item]).length));
  const weight = (d: Development<C>) => DRIVERS[marketDriver(d.item.title)!].boost * (d.change.how === 'reversed' ? 2 : 1) * (d.before.told ? 1.5 : 1) * headlineBoost(d.item.title, opts.outletsOf(d.item.id));
  return standing.sort((x, y) => weight(y) - weight(x) || x.item.ageHours - y.item.ageHours);
}

/** 그 바뀜과 어긋날 수 있는 제목인지(벡터를 읽기 전에 거른다): 같은 결정 말이나 그 반대말이 있다 */
export const mayBeStale = (d: Pick<Development<unknown>, 'change'>, title: string | null | undefined): boolean =>
  d.change.how === 'reversed' && !!title && [d.change.act, ...(OPPOSITE[d.change.act] ?? [])].some((a) => title.includes(a));

/** 뒤집힌 소식으로 틀린 말이 된 앞 묶음('서명 않겠다' 뒤의 '서명 방침에 대응'). 목록에서 뺀다 */
export function staleBy<C extends LineupCandidate & { centroid?: number[] | null }>(d: Development<C>, pool: readonly C[]): number[] {
  const now = d.item;
  return pool
    .filter((o) => o.id !== now.id && !d.twins.some((t) => t.id === o.id) && mayBeStale(d, o.title) && !!o.centroid && o.ageHours > now.ageHours && cosine(o.centroid, now.centroid!) >= CHANGE_COSINE && changeOf(now.title!, o.title!)?.how === 'reversed')
    .map((o) => o.id);
}

/** 출근길 자료를 모은 뒤 처음 나온 소식도 퇴근길엔 '아침에 못 전한 것'이다. 정오 뒤 소식은 새 소식이라 원래 고르기가 맡는다 */
export const MISSED_TO_HOURS = 5;
/** 전날 퇴근길(17:10) 뒤부터 */
export const MISSED_FROM_HOURS = 24;

/**
 * 퇴근길: 전날 퇴근길 뒤 ~ 정오에 나왔는데 출근길이 전하지 못한 큰 소식(2026-12-28 사용자 '오전에 놓친 중요한 내용들은 오후 브리핑에 들어가도록 하면 어떨까?').
 * 12-24 05:56 '미중 무역휴전 6개월 연장'(언론사 6곳)은 그날 출근길에도 퇴근길에도 없었고 12-25에야 나왔다. 퇴근길 고르기는 새로움(18시간)을 곱해 아침 소식이 오후 소식에 밀린다.
 * 언론사 여러 곳이 다룬 것만, 큰 순서로. 오래됐다고 깎지 않는다. 이미 전한 것(exclude)을 빼는 일은 부르는 쪽이 한다
 */
export function missedCandidates<C extends LineupCandidate>(pool: readonly C[], opts: { outletsOf: (id: number) => number; exclude: ReadonlySet<number>; fromHours?: number; toHours?: number }): C[] {
  const score = (c: C) => {
    const k = marketDriver(c.title);
    return (k ? DRIVERS[k].boost : 0) * headlineBoost(c.title, opts.outletsOf(c.id)) * (impactOf(c) === 'major' ? 1.5 : 1) * (1 + 0.3 * Math.log(Math.max(1, c.size)));
  };
  return pool
    .filter((c) => {
      if (opts.exclude.has(c.id) || c.isVideo || c.ageHours > (opts.fromHours ?? MISSED_FROM_HOURS) || c.ageHours < (opts.toHours ?? MISSED_TO_HOURS)) return false;
      if (isCoin(c) || isPromo(c.title) || isSideStory(c) || marketDriver(c.title) === 'index') return false;
      return isMarketHeadline(c.title, opts.outletsOf(c.id));
    })
    .sort((a, b) => score(b) - score(a) || a.id - b.id);
}

/** 공통 목록의 소식이 어떻게 들어왔는지: changed 앞서 전한 것(큰 사건)이 바뀐 소식, missed 아침에 못 전해 퇴근길에 넣은 큰 소식. 글(이슈·앵커 원고)이 이것을 보고 쓴다 */
export interface CarryNote {
  kind: 'changed' | 'missed';
  /** changed: 앞 소식 제목 */
  before?: string;
  /** changed: 앞 소식을 우리가 전한 때(전한 적 없으면 없다) */
  told?: 'today' | 'past';
}

/** briefing_common.items 한 줄의 표시(k·b·w)를 읽는다. 없거나 모르는 모양이면 null */
export function carryNoteOf(v: unknown): CarryNote | null {
  const x = v as { k?: unknown; b?: unknown; w?: unknown } | null | undefined;
  if (x?.k !== 'changed' && x?.k !== 'missed') return null;
  return { kind: x.k, ...(typeof x.b === 'string' && x.b ? { before: x.b } : {}), ...(x.w === 'today' || x.w === 'past' ? { told: x.w } : {}) };
}

export const storedCarry = (n: CarryNote | undefined): { k?: string; b?: string; w?: string } => (n ? { k: n.kind, ...(n.before ? { b: n.before } : {}), ...(n.told ? { w: n.told } : {}) } : {});

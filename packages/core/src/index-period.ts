// 지수의 한 주·한 달·올해 등락을 우리 종가로 확인한다(2026-12-27 사용자 '여섯 가지 모두 고쳐, 그리고 재발하지 않도록 개선해').
// 12-26 퇴근길 큰 제목·종·앵커 원고가 'S&P 500 한 주 7% 반등'이었는데 종가로는 12/18 7,301.33 → 12/24 7,430.93, 1.8%였다. 기사(외신을 옮긴 글)의 숫자를 그대로 썼다.
// 하루 등락은 숫자판과 견주는데(웹 lib/insight-rules levelMismatch) 기간 등락은 아무도 보지 않았다. AI 검수도 기사와만 견줘 맞다고 했다.
// 12-27 오전 종 제목 '코스피 1.86% 상승에도'는 숫자는 맞지만 한 주 등락이라 하루 등락처럼 읽혔다.
// 그래서 ① 맞는 값을 서버가 계산해 AI에게 주고(periodLine) ② 글에 적힌 값을 다시 견줘 고치거나 버린다(fixPeriods). 웹(브리핑·앵커)과 파이프라인(소식 요약)이 같이 쓴다. 순수 함수

export interface PeriodClose {
  day: string;
  close: number;
}

/** 지수 하나의 기간 등락(마지막 종가 기준) */
export interface IndexPeriod {
  name: string;
  last: PeriodClose;
  /** 마지막 종가가 든 주(앞 주 마지막 종가에서) */
  week: { pct: number; from: PeriodClose } | null;
  /** 그 주에 장이 열린 날 수. 하루뿐이면 한 주 등락이 곧 하루 등락이다 */
  weekDays: number;
  /** 그 주가 끝났는지(금요일까지의 기록이거나 다음 주에 본다). 끝나지 않았으면 '한 주'가 아니라 '이번 주 들어'다 */
  weekDone: boolean;
  /** 그 앞 주 */
  prevWeek: { pct: number; from: PeriodClose; to: PeriodClose } | null;
  /** 마지막 날 하루 등락 */
  day: number | null;
  /** 글이 '한 주'를 다르게 셌어도 맞다고 볼 값들(5거래일 전·7일 전부터) */
  weekLike: number[];
  /** 이달·지난달·30일(기록이 닿을 때만) */
  month: number[];
  /** 올해 등락(지난해 마지막 종가·올해 첫 종가부터, 최근 5거래일 어느 날까지든). 기록이 지난해까지 닿을 때만 */
  year: number[];
}

const DAY = 86_400_000;
const at = (d: string) => Date.parse(`${d}T00:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const monday = (d: string) => iso(at(d) - ((new Date(at(d)).getUTCDay() + 6) % 7) * DAY);
const pctOf = (from: number, to: number) => (to / from - 1) * 100;

/** 마지막 종가가 브리핑 날보다 이만큼(일) 넘게 앞서면 기록이 덜 온 것으로 보고 말하지 않는다 */
const STALE_DAYS = 10;

/** 종가 기록(오래된 것부터)에서 date까지의 기간 등락. 한 주를 셀 기록이 없으면 null */
export function indexPeriod(name: string, closes: readonly PeriodClose[], date: string): IndexPeriod | null {
  const all = closes.filter((c) => c.day <= date && c.close > 0).sort((a, b) => (a.day < b.day ? -1 : 1));
  const last = all.at(-1);
  if (!last || at(date) - at(last.day) > STALE_DAYS * DAY) return null;
  const before = (day: string) => all.filter((c) => c.day < day).at(-1) ?? null;
  const near = (c: PeriodClose | null, day: string) => (c && at(day) - at(c.day) <= STALE_DAYS * DAY ? c : null);
  const weekStart = monday(last.day);
  const base = near(before(weekStart), weekStart);
  if (!base) return null;
  const prevStart = monday(base.day);
  const prevBase = near(before(prevStart), prevStart);
  const five = all.at(-6);
  const seven = near(before(iso(at(last.day) - 6 * DAY)), last.day);
  const monthStart = `${last.day.slice(0, 7)}-01`;
  const mBase = near(before(monthStart), monthStart);
  const pmStart = mBase ? `${mBase.day.slice(0, 7)}-01` : '';
  const pmBase = mBase ? near(before(pmStart), pmStart) : null;
  const thirty = near(before(iso(at(last.day) - 29 * DAY)), iso(at(last.day) - 29 * DAY));
  const yearStart = `${last.day.slice(0, 4)}-01-01`;
  const yBase = near(before(yearStart), yearStart);
  const yFirst = yBase ? all.find((c) => c.day >= yearStart) : undefined;
  return {
    name,
    last,
    week: { pct: pctOf(base.close, last.close), from: base },
    weekDays: all.filter((c) => c.day >= weekStart).length,
    weekDone: [0, 5, 6].includes(new Date(at(date)).getUTCDay()) || monday(date) > weekStart,
    prevWeek: prevBase ? { pct: pctOf(prevBase.close, base.close), from: prevBase, to: base } : null,
    day: all.length > 1 ? pctOf(all.at(-2)!.close, last.close) : null,
    weekLike: [five, seven].filter((c): c is PeriodClose => !!c).map((c) => pctOf(c.close, last.close)),
    month: [mBase && pctOf(mBase.close, last.close), pmBase && mBase && pctOf(pmBase.close, mBase.close), thirty && pctOf(thirty.close, last.close)].filter((x): x is number => typeof x === 'number'),
    year: yBase ? all.slice(-5).flatMap((c) => [pctOf(yBase.close, c.close), ...(yFirst ? [pctOf(yFirst.close, c.close)] : [])]) : [],
  };
}

const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
const signed = (n: number, digits: number) => `${n < 0 ? '−' : '+'}${Math.abs(n).toFixed(digits)}%`;

/** AI와 숫자 확인에 줄 줄: '한 주 등락(…): 코스피 +1.86%(약 1.9%, 12/18~12/24)·…'. 값이 없으면 null */
export function periodLine(periods: readonly IndexPeriod[]): string | null {
  const line = (list: readonly IndexPeriod[]) => list.map((p) => `${p.name} ${signed(p.week!.pct, 2)}(약 ${Math.abs(p.week!.pct).toFixed(1)}%, ${md(p.week!.from.day)}~${md(p.last.day)})`).join(' · ');
  // 월요일 하루만 지난 주의 '한 주'는 하루 등락이다(12-22 연습: 원고가 '나스닥 한 주 0.52% 상승, 12월 18~21일'이라고 했다). 주중에는 '이번 주 들어'로 준다
  const done = periods.filter((p) => p.week && p.weekDone);
  const open = periods.filter((p) => p.week && !p.weekDone && p.weekDays > 1);
  const parts = [
    ...(done.length ? [`한 주 등락(일별 종가로 서버 계산, 앞 주 마지막 종가부터): ${line(done)}`] : []),
    ...(open.length ? [`이번 주 들어 등락(아직 한 주가 끝나지 않아 '한 주'라고 쓰지 않고 '이번 주 들어'라고 쓴다. 앞 주 마지막 종가부터): ${line(open)}`] : []),
  ];
  return parts.length ? parts.join('\n') : null;
}

/** 기간 등락을 받은 지시문에 붙일 규칙. 줄이 없으면 빈 글 */
export function periodRules(periods: readonly IndexPeriod[]): string {
  if (!periods.length) return '';
  if (!periodLine(periods)) return "[지수의 한 주 등락] 이번 주는 장이 하루만 열려 한 주 등락이 없다. 어제 하루 움직임을 '한 주'·'주간'이라고 쓰지 않는다.";
  return [
    "[지수의 한 주 등락] 지수가 한 주 동안 얼마나 움직였는지는 '한 주 등락'·'이번 주 들어 등락' 줄의 값만 쓴다. 소식에 적힌 한 주·지난주 등락률이 이 줄과 다르면 소식의 값을 쓰지 않는다(외신을 옮긴 기사는 기준일이 다르거나 틀린 일이 있다).",
    "- 지수 등락률에는 언제부터의 등락인지를 꼭 같이 쓴다: '코스피 한 주 1.86% 상승'·'코스피 금요일 0.4% 하락'. 기간 없이 '코스피 1.86% 상승'이라고 쓰면 하루 등락으로 읽힌다.",
  ].join('\n');
}

// ---- 글 속 기간 등락 ----

const NAMES: readonly [string, RegExp][] = [
  ['코스피', /코스피(?!\s?200)/g],
  ['코스닥', /코스닥(?!\s?150)/g],
  ['나스닥', /나스닥(?!\s?100)/g],
  ['S&P500', /S&P\s?500/gi],
  ['다우', /다우(?:존스(?:산업평균)?|지수)?(?![가-힣]*기술)/g],
  ['필라델피아 반도체', /필라델피아\s?반도체(?:\s?지수)?|(?<![가-힣])반도체\s?지수/g],
];
const ANY_NAME = /코스피|코스닥|나스닥|S&P\s?500|다우|반도체\s?지수|필라델피아|뉴욕\s?증시|국내\s?증시|닛케이|항셍|상하이|비트코인|환율/gi;

type Span = 'week' | 'month' | 'year' | 'other' | 'none';
// '대한 주가'의 '한 주'·'자금주'의 '금주'에 걸리지 않게 앞뒤를 본다
const WEEK = '(?<![가-힣])한\\s?주(?=간|\\s|동안|새|,|$|\\d)|이번\\s?주(?!식|가|주|요)|지난\\s?주(?!식|가|주|요)|(?<![가-힣])금주|주간|일주일|1주일';
const MONTH = '한\\s?달|이달|이번\\s?달|지난\\s?달|월간|\\d{1,2}월\\s?들어';
const YEAR = '올해|올\\s?들어|연초|연간';
/** 그 밖의 기준(고점 대비·장중·며칠 새·정해진 날짜)이면 견주지 않는다 */
const OTHER =
  '고점|저점|최고[치점]|최저[치점]|장중|한때|장\\s?초반|개장|출발|선물|전\\s?거래일|전\\s?장|전날|전일|어제|오늘|이날|하루|이틀|사흘|나흘|닷새|\\d+\\s?거래일|\\d+일|[월화수목금토일]요일|분기|상반기|하반기|작년|지난해|\\d+년|\\d+개월|두\\s?달|석\\s?달|\\d+주|목표|전망|예상|평균|내년|수익률|비중|거래대금|밤사이|간밤|마감가|미만|이내|차례|\\d+번|같은\\s?기간|그\\s?기간|이\\s?기간';
const HAS_WEEK = new RegExp(WEEK);
const SPANS = new RegExp(`(${WEEK})|(${MONTH})|(${YEAR})|(${OTHER})`, 'g');
const UP = /(상승|올라|올랐|오른|오르|올린|반등|급등|폭등|껑충|뛰|뛴|강세|상승세)/;
const DOWN = /(하락|내려|내렸|내린|내리|급락|폭락|추락|떨어|빠졌|빠진|밀려|밀렸|약세|뒷걸음)/;
const STRONG = /(급등|급락|폭등|폭락|껑충|추락)/;
/** 문장 끝(소수점의 점은 끊지 않는다) */
const SENTENCE = /(?<=[.!?。])\s+|\n+/;

interface Claim {
  name: string;
  span: Span;
  /** 숫자의 자리(문장 안, 부호 뒤)와 부호 글자 수, 숫자 글자 */
  start: number;
  sign: number;
  raw: string;
  value: number;
  /** 1 상승, -1 하락, 0 모름 */
  dir: number;
  strong: boolean;
  /** '%' 뒤 '대'·'넘게' 같은 어림말 */
  hedge: string;
  hedgeEnd: number;
  /** 기간 말과 그 자리('한 주') */
  word: string;
  wordAt: number;
}

/** 지수 이름과 등락률이 짝을 이룬 곳. 사이에 다른 주어나 다른 지수가 끼면 그 지수의 숫자로 보지 않는다 */
function claimsIn(s: string): Claim[] {
  const out: Claim[] = [];
  for (const [name, re] of NAMES) {
    for (const m of s.matchAll(re)) {
      const from = m.index + m[0].length;
      const tail = s.slice(from, from + 46);
      const pct = /([+\-−]?)(\d+(?:\.\d+)?)\s?(?:%(?!\s?(?:포인트|p))|퍼센트(?!\s?포인트))\s?(대|넘게|이상|가까이|안팎|가량)?/.exec(tail);
      if (!pct) continue;
      const gap = tail.slice(0, pct.index);
      if (new RegExp(ANY_NAME.source, 'i').test(gap)) continue;
      // 이름 바로 뒤 토씨는 이 지수가 주어라는 표시. 그 뒤에 다른 주어('외국인이'·'삼성전자는')가 있으면 그쪽 숫자다
      const rest = gap.replace(/^\s?(?:지수)?(?:은|는|이|가|도|의)?(?=[\s,])/, '');
      if (/[가-힣A-Za-z0-9]{2,}(?:은|는|이|가)\s/.test(rest) || /[·…]|\.{3}/.test(rest)) continue;
      const start = from + pct.index + pct[1]!.length;
      const end = from + pct.index + pct[0].length;
      const after = s.slice(end, end + 14).split(/[,·…]/)[0]!;
      // '1.86% 상승에도 반도체 지수 하락'처럼 둘 다 있으면 숫자에 가까운 쪽
      const up = after.search(UP);
      const down = after.search(DOWN);
      const dir = pct[1] === '+' ? 1 : pct[1] ? -1 : up >= 0 && (down < 0 || up < down) ? 1 : down >= 0 ? -1 : 0;
      // '7% 비중'·'5% 넘게 밑돌아'처럼 등락이 아닌 숫자
      if (!dir && !/^\s?(?:$|[,)·]|등락)/.test(after)) continue;
      // 숫자에 가장 가까운 앞쪽 기간 말. 이름 뒤가 먼저, 없으면 같은 문장의 이름 앞
      const inGap = [...gap.matchAll(SPANS)].at(-1);
      const head = s.slice(0, m.index);
      const inHead = inGap ? undefined : [...head.slice(Math.max(head.lastIndexOf('%') + 1, 0)).matchAll(SPANS)].at(-1);
      // '1.86% 오른 한 주'처럼 뒤에 붙는 꼴
      const inTail = inGap || inHead ? undefined : [...after.matchAll(SPANS)][0];
      const hit = inGap ?? inHead ?? inTail;
      const wordAt = !hit ? -1 : inGap ? from + hit.index : inHead ? Math.max(head.lastIndexOf('%') + 1, 0) + hit.index : end + hit.index;
      const span: Span = !hit ? 'none' : hit[1] ? 'week' : hit[2] ? 'month' : hit[3] ? 'year' : 'other';
      out.push({ name, span, start, sign: pct[1]!.length, raw: pct[2]!, value: Number(pct[2]), dir, strong: STRONG.test(after) || STRONG.test(gap), hedge: pct[3] ?? '', hedgeEnd: end, word: hit?.[0] ?? '', wordAt });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

const decimals = (raw: string) => (raw.split('.')[1] ?? '').length;

/** 글의 값이 실제 값과 맞는지. 반올림·'%대'·'넘게'는 맞는 것으로 본다. tol은 기준일 차이로 봐줄 폭, slack은 종가 기록이 하루 늦을 수 있을 때 방향까지 넣어 봐줄 폭 */
function matches(c: Claim, want: number, tol: number, slack = 0): boolean {
  if (slack && Math.abs((c.dir || Math.sign(want)) * c.value - want) <= slack) return true;
  if (c.dir && Math.abs(want) >= 0.05 && Math.sign(want) !== c.dir) return false;
  const w = Math.abs(want);
  if (Math.abs(w - c.value) <= tol) return true;
  if (c.hedge === '대') return Math.floor(w) === c.value;
  if (c.hedge === '넘게' || c.hedge === '이상') return w >= c.value && w < c.value + 1;
  if (c.hedge === '가까이') return w <= c.value && w > c.value - 1;
  return Math.abs(Number(w.toFixed(decimals(c.raw))) - c.value) < 1e-9;
}

/** 숫자 바로 뒤의 센 말 하나를 보통 말로('7% 급등' → '1.8% 상승') */
const calmer = (tail: string, want: number) => tail.replace(/^(.{0,8}?)(급등|폭등|껑충|급락|폭락|추락)/, (_m, head: string) => `${head}${want > 0 ? '상승' : '하락'}`);

/** 같은 기간을 두 번 적은 앞말: '12월 11~17일 나스닥 이번 주 들어 3.53% 상승'(12-18·21 연습). 날짜 범위를 뗀다 */
const DATED_WEEK = /\d{1,2}월\s?\d{1,2}일?\s?[~∼-]\s?(?:\d{1,2}월\s?)?\d{1,2}일\s(?=(?:코스피|코스닥|나스닥|S&P\s?500|다우|필라델피아 반도체)(?:\s지수)?(?:은|는|이|가|의)?\s(?:이번 주 들어|한 주|주간)\s)/g;

const WEEK_TOL = 0.12;
const MONTH_TOL = 0.6;
const YEAR_TOL = 1.2;

export interface PeriodFix {
  /** 고친 글(고칠 수 없으면 원래 글) */
  text: string;
  /** 고친 것·틀린 것 한 줄씩(기록용) */
  notes: string[];
  /** 틀렸는데 숫자만 바꿔서는 고칠 수 없다(방향이 반대·한 달/올해 값): 부르는 쪽이 문장이나 칸을 버린다 */
  bad: boolean;
  /** 틀린 한 주 등락(같은 이슈의 다른 칸에서 기간 없이 되풀이한 같은 숫자를 찾는 데 쓴다) */
  wrong?: WrongWeek[];
}

/** 한 이슈에서 틀린 것으로 밝혀진 지수의 한 주 등락 숫자 */
export interface WrongWeek {
  name: string;
  raw: string;
}

/**
 * 글 속 지수의 기간 등락을 우리 종가와 견줘 고친다.
 * - 한 주 등락이 틀리면 맞는 값으로 바꾼다('S&P 500 한 주 7% 반등' → 'S&P 500 한 주 1.8% 반등', 작은 등락이면 급등·급락도 상승·하락으로). 방향이 반대면 bad
 * - 기간 말이 없는데 하루 등락이 아니라 한 주 등락이면 '한 주'를 붙인다('코스피 1.86% 상승에도' → '코스피 한 주 1.86% 상승에도')
 * - 한 달·올해 등락은 넉넉히 견줘 크게 다르면 bad(기준일이 여럿이라 값을 바꾸지 않는다)
 * 기록이 없는 지수·기간은 건드리지 않는다. slack(%p)을 주면 그만큼 넘게 어긋난 것만 짚는다(소식 요약: 새벽엔 어젯밤 종가를 아직 안 적었을 수 있다).
 * known에 든 숫자는 기간 말이 없어도 한 주 등락으로 본다(12-26 제목은 '한 주 7% 반등', 사실 칸은 '7% 상승'이라 사실 칸만 남았다)
 */
export function fixPeriods(text: string, periods: readonly IndexPeriod[], opts: { slack?: number; known?: readonly WrongWeek[] } = {}): PeriodFix {
  const slack = opts.slack ?? 0;
  if (!text || !periods.length || !/%|퍼센트/.test(text)) return { text, notes: [], bad: false };
  const by = new Map(periods.map((p) => [p.name, p]));
  const notes: string[] = [];
  const wrong: WrongWeek[] = [];
  let bad = false;
  const seps: string[] = [];
  const sentences = text.split(SENTENCE);
  // 나눈 자리의 빈칸을 되살리려고 원래 사이 글자를 모은다
  let pos = 0;
  for (const s of sentences) {
    pos += s.length;
    const gap = /^(?:\s+)/.exec(text.slice(pos))?.[0] ?? '';
    seps.push(gap);
    pos += gap.length;
  }
  const out = sentences.map((s) => {
    let next = s;
    for (const c of claimsIn(s).reverse()) {
      const p = by.get(c.name);
      if (!p) continue;
      const again = c.span === 'none' && !!opts.known?.some((k) => k.name === c.name && k.raw === c.raw);
      if ((c.span === 'week' || again) && p.week) {
        // 한 주에 하루만 열렸으면 '한 주 0.66%'는 하루 등락을 잘못 부른 것이다: '하루'로 바꾼다('이번 주'는 맞는 말이라 둔다)
        const oneDay = !again && p.weekDays === 1 && !p.weekDone && !/^이번/.test(c.word);
        if (oneDay && matches(c, p.week.pct, WEEK_TOL) && ![...(p.prevWeek ? [p.prevWeek.pct] : []), ...p.weekLike].some((w) => matches(c, w, 0.02))) {
          notes.push(`${c.name} ${c.raw}%는 한 주가 아니라 하루 등락`);
          next = `${next.slice(0, c.wordAt)}하루${/^(?:간|으로|\s?동안|\s?새)/.test(next.slice(c.wordAt + c.word.length)) ? next.slice(c.wordAt + c.word.length).replace(/^(?:간|으로|\s?동안|\s?새)/, '') : next.slice(c.wordAt + c.word.length)}`;
          continue;
        }
        const likes = [p.week.pct, ...(p.prevWeek ? [p.prevWeek.pct] : []), ...p.weekLike];
        if (likes.some((w) => matches(c, w, WEEK_TOL, slack))) continue;
        const want = p.week.pct;
        const right = `${Math.abs(want).toFixed(decimals(c.raw) >= 2 ? 2 : 1)}%`;
        notes.push(`${c.name} 한 주 ${c.raw}% → 종가로는 ${signed(want, 2)}`);
        wrong.push({ name: c.name, raw: c.raw });
        if ((c.dir && Math.sign(want) !== c.dir) || Math.abs(want) < 0.05) {
          bad = true;
          continue;
        }
        const tail = next.slice(c.hedgeEnd).replace(/^(?=[가-힣])/, ' ');
        next = `${again && !HAS_WEEK.test(text) ? `${next.slice(0, c.start - c.sign)}한 주 ${next.slice(c.start - c.sign, c.start)}` : next.slice(0, c.start)}${right}${c.strong && Math.abs(want) < 3 ? calmer(tail, want) : tail}`;
      } else if ((c.span === 'month' && p.month.length) || (c.span === 'year' && p.year.length)) {
        const list = c.span === 'month' ? p.month : p.year;
        if (list.some((w) => matches(c, w, c.span === 'month' ? MONTH_TOL : YEAR_TOL, slack * 2))) continue;
        notes.push(`${c.name} ${c.span === 'month' ? '한 달' : '올해'} ${c.raw}% → 종가로는 ${signed(list[0]!, 1)}`);
        bad = true;
      } else if (c.span === 'none' && p.week && c.dir && p.day != null) {
        // 반올림한 큰 수('2%')는 하루 등락과 겹치기 쉬워 소수까지 맞을 때만
        const exact = decimals(c.raw) >= 1 && matches({ ...c, hedge: '' }, p.week.pct, 0.005);
        // 글 어딘가에 이미 '한 주'가 있으면 이어지는 말로 읽힌다('코스피는 한 주간 1.86% 올랐고, 코스닥은 1.30% 내렸다')
        if (!exact || matches(c, p.day, 0.05) || HAS_WEEK.test(text)) continue;
        const spot = c.start - c.sign;
        notes.push(`${c.name} ${c.raw}%에 '한 주'가 빠짐`);
        next = `${next.slice(0, spot)}한 주${/(?:다|요)\.?$/.test(s) ? ' 동안' : ''} ${next.slice(spot)}`;
      }
    }
    const once = next.replace(DATED_WEEK, '');
    if (once !== next) notes.push("날짜 범위와 '한 주'를 같이 적음");
    return once;
  });
  return { text: out.map((s, i) => s + seps[i]!).join(''), notes, bad, ...(wrong.length ? { wrong } : {}) };
}

/** 글에서 기간 등락이 틀린 문장을 뺀다(소식 요약: 기사와 다른 값을 지어 넣지 않고 그 문장을 버린다). '한 주'가 빠진 문장은 붙여 준다. 다 빠지면 원래 글 */
export function dropWrongPeriods(text: string, periods: readonly IndexPeriod[], opts: { slack?: number } = {}): { text: string; notes: string[] } {
  const notes: string[] = [];
  const kept = text.split(SENTENCE).flatMap((s) => {
    const f = fixPeriods(s, periods, opts);
    notes.push(...f.notes);
    const wrong = f.bad || f.notes.some((n) => n.includes('종가로는'));
    return wrong ? [] : [f.text];
  });
  return { text: kept.length ? kept.join(' ') : text, notes };
}

/** 소식 요약에서 종가 기록이 하루 늦어도 맞는 기사를 틀렸다고 하지 않을 폭(%p). 12-26 'S&P 500 한 주 7%'(실제 1.8%)는 5%p 넘게 어긋났다 */
const SUMMARY_SLACK = 2.5;

/**
 * 소식 요약 하나의 지수 기간 등락(2026-12-27): 제목은 값을 바로잡고, 짧은 글과 본문은 크게 틀린 문장을 뺀다(다 빠지면 값을 고친 글).
 * '한 주'가 빠진 등락에는 붙인다('코스피 1.86% 상승, 미중…' → '코스피 한 주 1.86% 상승, 미중…')
 */
export function fixSummaryPeriods<T extends { title: string; short: string; body: string[] }>(s: T, periods: readonly IndexPeriod[]): { summary: T; notes: string[] } {
  if (!periods.length) return { summary: s, notes: [] };
  const opts = { slack: SUMMARY_SLACK };
  const notes: string[] = [];
  const title = fixPeriods(s.title, periods, opts);
  notes.push(...title.notes);
  const clean = (t: string): string => {
    const d = dropWrongPeriods(t, periods, opts);
    notes.push(...d.notes);
    return d.notes.length && d.text === t ? fixPeriods(t, periods, opts).text : d.text;
  };
  const short = clean(s.short);
  const body = s.body.map((p) => {
    // 한 문장뿐인 문단이 틀렸으면 문단째 뺀다
    const wrong = fixPeriods(p, periods, opts);
    const one = p.split(SENTENCE).length === 1 && wrong.notes.some((n) => n.includes('종가로는'));
    if (one) notes.push(...wrong.notes);
    return one ? '' : clean(p);
  }).filter(Boolean);
  return { summary: notes.length ? { ...s, title: title.text, short, body: body.length ? body : s.body.map((p) => fixPeriods(p, periods, opts).text) } : s, notes };
}

/** market_notes 표의 시장 이름(key) → 이 파일의 지수 이름 */
export const PERIOD_KEYS: Readonly<Record<string, string>> = { kospi: '코스피', kosdaq: '코스닥', nasdaq: '나스닥', sp500: 'S&P500', dow: '다우', sox: '필라델피아 반도체' };

/** 기간 등락을 셀 지수(market_notes 줄·일별 종가)를 한 번에. 기록이 모자란 지수는 빠진다 */
export function periodsFromNotes(rows: readonly { day: string; key: string; value: number | string | null }[], date: string): IndexPeriod[] {
  return Object.entries(PERIOD_KEYS).flatMap(([key, name]) => {
    const p = indexPeriod(
      name,
      rows.filter((r) => r.key === key && Number(r.value) > 0).map((r) => ({ day: r.day, close: Number(r.value) })),
      date,
    );
    return p ? [p] : [];
  });
}

/** 지수 이름 없이 기간·등락만 적은 이름표('한 주 등락'). 이슈 제목에 지수가 하나뿐이면 그 지수의 값이다 */
const BARE_LABEL = /^(?:한\s?주|이번\s?주|지난\s?주|주간|일주일|한\s?달|이달|월간|올해|연초\s?대비)(?:\s?(?:간|동안))?\s?(?:등락(?:률|폭)?|상승(?:률|폭)|하락(?:률|폭)|낙폭)?$/;

/**
 * 이름표와 값이 나뉜 칸('S&P 500 지난주 상승률' + '+7%')을 한 문장처럼 견줘 고친다. 고칠 수 없으면 null(칸을 뺀다). 맞으면 받은 것 그대로.
 * subject(이슈 제목)를 주면 지수 이름 없는 이름표('한 주 등락')도 제목의 지수로 견준다
 */
export function fixPeriodPair<T extends { label: string; value: string }>(pair: T, periods: readonly IndexPeriod[], subject = ''): { pair: T | null; notes: string[] } {
  const named = BARE_LABEL.test(pair.label.trim()) ? NAMES.filter(([, re]) => subject.search(re) >= 0).map(([name]) => name) : [];
  const head = named.length === 1 ? `${named[0]} ` : '';
  const f = fixPeriods(`${head}${pair.label} ${pair.value}`, periods);
  if (!f.notes.length) return { pair, notes: [] };
  const m = f.bad ? null : /^(.*?)\s*([+\-−]?\d+(?:\.\d+)?\s?%.*)$/.exec(f.text.slice(head.length));
  return { pair: m ? { ...pair, label: m[1]!, value: m[2]! } : null, notes: f.notes };
}

/** 퇴근길 원고에 넘기는 오늘 우리 증시 마감(briefing-script BriefingScriptInput.close). 오늘 종가 기록이 없으면 null */
export function todayClose(periods: readonly IndexPeriod[], date: string): { line: string; say: string } | null {
  const of = (name: string) => periods.find((p) => p.name === name && p.last.day === date && p.day != null);
  const [kospi, kosdaq] = [of('코스피'), of('코스닥')];
  if (!kospi) return null;
  const cell = (p: IndexPeriod) => `${p.name} ${p.last.close.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}(${signed(p.day!, 2)}, 약 ${Math.abs(p.day!).toFixed(1).replace(/\.0$/, '')}%)`;
  const flat = (n: number) => Math.abs(n) < 0.05;
  const say = (p: IndexPeriod) => (flat(p.day!) ? '거의 제자리에서' : `약 ${Math.abs(p.day!).toFixed(1).replace(/\.0$/, '')}% ${p.day! > 0 ? '오른 채' : '내린 채'}`);
  const both = kosdaq && !flat(kosdaq.day!) ? `, 코스닥${flat(kospi.day!) || Math.sign(kosdaq.day!) !== Math.sign(kospi.day!) ? '은' : '도'} ${kosdaq.day! > 0 ? '올랐습니다' : '내렸습니다'}` : '';
  return {
    line: [kospi, ...(kosdaq ? [kosdaq] : [])].map(cell).join(' · '),
    say: both ? `코스피는 ${say(kospi)} 마감했고${both}.` : `코스피는 ${say(kospi)} 마감했습니다.`,
  };
}

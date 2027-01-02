// 소식의 무게: 새 기술이나 사회에 영향을 주는 소식을 그냥 소식보다 먼저 준다(2026-10-27 사용자 결정).
// 2026-12-04부터 경제 기준: 시장 급변(사이드카·3% 넘는 지수 급변)과 금융 보안 사고가 맨 앞이다(아래 titleImpact).
// 요약한 소식은 AI가 매긴 등급(summaries.impact)을, 요약 전이거나 등급이 없는 소식은 제목 낱말로 본다.
// 랭킹은 요약 전에 먼저 돌아서(어느 묶음을 요약할지 고른다) 제목 판정이 있어야 큰 소식이 요약 차례에 든다.

export const IMPACTS = ['major', 'notable', 'routine'] as const;
/** major: 일·돈·안전에 바로 영향을 주거나 판도를 바꾸는 소식 · notable: 새로 나오거나 바뀌는 것이 있는 소식 · routine: 전망·의견·후기처럼 바뀌는 게 없는 소식 */
export type Impact = (typeof IMPACTS)[number];

export const isImpact = (x: unknown): x is Impact => typeof x === 'string' && (IMPACTS as readonly string[]).includes(x);

/** 무게별 점수 배수. 한국어 출처 배수(×2, quality.ts)를 넘어야 해외에서 먼저 나온 큰 소식이 앞선다 */
export const IMPACT_BOOST: Record<Impact, number> = { major: 3, notable: 1.5, routine: 1 };

/**
 * 큰 소식을 하루 소식 맨 앞에 먼저 놓는 기간(묶음이 처음 보인 때부터). 지나면 배수만 남는다.
 * 2026-12-25 사용자 '지난 소식이 다시 나오는 문제도 수정해': 48시간이라 12-24 09:25 '제논 코스닥 상장'이 12-25 출근길 맨 앞(49명)이었다.
 * 앞 브리핑 뒤에 나온 소식만 맨 앞에(출근길은 전날 17:10 뒤 14시간, 퇴근길은 그날 07:10 뒤 10시간, 여유 2시간) → 16시간
 */
export const MAJOR_FIRST_HOURS = 16;

// AI만 만드는 곳은 '모델'만 나와도 AI 모델이다. 큰 기술 회사는 휴대폰·차 모델일 수 있어 'AI 모델'처럼 AI가 붙어야 한다
const AI_LAB = /(openai|오픈\s?ai|anthropic|앤트로픽|앤스로픽|deepmind|딥마인드|\bxai\b|mistral|미스트랄|deepseek|딥시크|moonshot|문샷|upstage|업스테이지|lg\s?ai)/i;
const BIG_TECH = /(google|구글|\bmeta\b|메타|microsoft|마이크로소프트|nvidia|엔비디아|alibaba|알리바바|amazon|아마존|apple|애플|samsung|삼성|naver|네이버|kakao|카카오)/i;
const MODEL_WORD = /(모델|\bmodels?\b|\bllms?\b)/i;
const AI_MODEL_WORD = /((ai|인공지능|언어|추론|생성형|파운데이션|오픈\s?소스)\s?모델|\bllms?\b|\b(ai|language|reasoning|frontier|foundation|open-weight|open-source) models?\b)/i;
// 이름만 봐도 AI 모델인 것(버전이 붙은 이름)
const MODEL_NAME = /(\bgpt-?\d|\bo\d(-mini|-pro)?\b|claude\s?(opus|sonnet|haiku|\d)|\b(opus|sonnet|haiku)\s?\d|클로드\s?(오퍼스|소네트|하이쿠|\d)|(오퍼스|소네트|하이쿠)\s?\d|gemini\s?\d|제미나이\s?\d|\bllama\s?\d|라마\s?\d|\bgrok\s?\d|그록\s?\d|deepseek[-\s]?[vr]\d|딥시크[-\s]?[vr]\d|\bqwen\s?\d|큐웬\s?\d|\bkimi\s?k?\d|exaone\s?\d|엑사원\s?\d|hyperclova|하이퍼클로바|\bsora\s?\d|\bveo\s?\d)/i;
const RELEASE = /(출시|공개|발표|선보|내놓|내놨|릴리스|등장|\blaunch(es|ed)?\b|\breleas(e|es|ed)\b|\bintroduc(es|ed|ing)\b|\bunveil(s|ed)?\b|\bannounc(es|ed)\b|\bdebut(s|ed)?\b|\brolls? out\b|\bnow available\b)/i;
const NOT_YET = /(예정|임박|루머|전망|\brumou?rs?\b)/i;

const SECURITY_KO = /(취약점|제로데이|랜섬웨어|악성\s?(코드|앱|프로그램)|멀웨어|해킹|해커|사이버\s?공격|디도스|백도어|공급망\s?공격|피싱|스미싱|침해\s?사고|보안\s?(사고|위협|경고)|(개인\s?정보|정보|데이터|고객|회원|계정|기밀|소스\s?코드)\s?(유출|탈취)|\bcve-\d{4})/i;
const SECURITY_EN = /\b(vulnerabilit(y|ies)|zero-?days?|0-day|ransomware|malware|spyware|backdoors?|hack(ed|ers?)?|breach(es|ed)?|data leaks?|exploit(s|ed)?|supply[- ]chain attacks?|phishing|cyber-?attacks?|ddos|prompt injection|compromised)\b/i;
const NOT_SECURITY = /(해커톤|해킹\s?대회|그로스\s?해킹|\bhackathons?\b|\bhack ?(days?|weeks?)\b|\bgrowth hack|\blife ?hacks?\b)/i;

/** 새 AI 모델 출시 소식인지(제목만 본다) */
export function isAiModelRelease(title: string): boolean {
  if (!RELEASE.test(title) || NOT_YET.test(title)) return false;
  return MODEL_NAME.test(title) || (AI_LAB.test(title) && MODEL_WORD.test(title)) || (BIG_TECH.test(title) && AI_MODEL_WORD.test(title));
}

/** 보안 위협 소식인지(취약점·해킹·유출·악성코드, 제목만 본다) */
export function isSecurityThreat(title: string): boolean {
  return !NOT_SECURITY.test(title) && (SECURITY_KO.test(title) || SECURITY_EN.test(title));
}

// 2026-12-04 점검: 맹고가 경제·부동산만 다루게 된 뒤에도(11-29) 테크 시절 규칙 그대로 AI 모델 출시·보안 사고가 major였다.
// 12-04 오후 34명의 1번 소식이 'AI발 보안 위협', 같은 날 코스피 4.8% 급락·사이드카는 48명 중 24명만 받았다.
// 2026-12-17 사용자 '코스피, 코스닥, 나스닥, s&p500까지도 급등락 브리핑' → 검토 뒤 '이대로 진행해':
// 12-14 코스닥 3.71% 상승('코스피, 1%대 상승하며 …등락…코스닥 3%대↑')을 앞의 코스피 숫자만 보고 놓쳤고, 12-11 새벽 미국 3% 급락 제목 넷 중 셋을 급변으로 못 알아봤다
// ('뉴욕증시'가 지수 이름에 없었고, '다우\s?\d'가 '다우 3.1%'의 '3'을 먹어 '.1%'만 남았고, '긴축 우려에 3% 급락'은 '우려'로 걸러졌다).
// 그래서 제목에 나온 지수 이름마다 그 뒤 같은 절을 보고, 등락 말은 그 절 안에서 찾는다(화살표 ↑↓·'오른'·'내린'도).
/** 지수 이름(국내·해외). '다우'는 바로 뒤에 숫자가 올 때만 이름으로 보고 그 숫자는 먹지 않는다('다우기술 5% 급등'은 아니다) */
const INDEX = /(코스피|코스닥|나스닥|다우존스|다우지수|다우(?=\s?\d)|s&p\s?500|니케이|닛케이|항셍|상하이종합|유가증권시장|국내 증시|뉴욕\s?증시|미국\s?증시|美\s?증시)/i;
export const KR_INDEX = /(코스피|코스닥|유가증권시장|국내 증시)/;
/** 미국 지수·증시(밤사이 미국 급변, 2026-12-17) */
export const US_INDEX = /(나스닥|다우존스|다우지수|다우(?=\s?\d)|s&p\s?500|뉴욕\s?증시|미국\s?증시|美\s?증시)/i;
/** 절을 끊는 지수 이름: 이 이름부터는 다른 지수의 등락이다('코스피 1%대 상승…코스닥 3%대↑'). '美 증시'처럼 원인으로 나오는 말은 끊지 않는다('코스피, 美 증시 급락에 3.95% 하락 출발') */
const PROPER_INDEX = /(코스피|코스닥|나스닥|다우존스|다우지수|다우(?=\s?\d)|s&p\s?500|니케이|닛케이|항셍|상하이종합)/i;
const HALT = /(사이드카|서킷\s?브레이커)/;
/** 등락을 말하는 말(지수 이름 뒤 같은 절 안에서 찾는다) */
const MOVE = /(급락|급등|폭락|폭등|추락|치솟|하락|상승|약세|강세|반등|반락|오르|오른|올라|내리|내린|내려|떨어|밀려|뛰어|↑|↓)/;
/** 지수 이름 뒤 이 글자 수 안에 퍼센트가 와야 그 지수의 등락으로 본다("'나스닥 23시간 거래' 첫날…증권사 3곳 거래대금 18%↑"는 아니다) */
const NEAR = 24;
/**
 * 퍼센트 바로 앞 낱말이 이 꼴이면 지수의 등락이다: 원인·때를 잇는 말('우려에 5.36%'·'약 3%'·'장 초반 4%대'·'붕괴…4.8%'·'(3.71%)').
 * 그 밖의 이름('테슬라 10%'·'MS 4%'·'주가 26%')은 종목 등락이다
 */
const LEAD_CAUSE = /(에|엔|로|서|며|고|해|중|\(|…|\.{3}|·|약|대비|일제히|한때|장중|초반|중반|후반|출발|개장|마감|오전|오후|모두|각각|하루|만에|전일)$/;
/** 주어 토씨('코스닥은 3.7%'·'코스닥도 3%대')는 지수 이름과 퍼센트 사이에 말줄임표가 없을 때만('…엔비디아가 5%'는 종목) */
const LEAD_SUBJECT = /(은|는|이|가|도)$/;
/**
 * 제목에 나온 지수 이름마다, 이름 바로 뒤 같은 절(다음 쉼표 전, 이름 바로 뒤 쉼표는 넘는다)을 본다.
 * 다른 지수 이름 전까지의 첫 퍼센트가 3 이상 30 미만이고, 그 퍼센트 앞 낱말이 종목 이름이 아니고, 절에 등락 말이 있으면 그 이름의 자리를 돌려준다. 없으면 -1.
 * '코스피 0.5% 상승…삼성전자 5% 급등'·'코스피 소폭 하락, SK하이닉스 7% 급락'처럼 종목 등락을 지수 급변으로 보지 않게(2026-12-04 리뷰). '5,000선'은 퍼센트가 아니다
 */
function bigMoveAt(title: string, index: RegExp): number {
  for (const m of title.matchAll(new RegExp(index.source, 'gi'))) {
    const rest = title.slice(m.index + m[0].length).replace(/^\s*,/, '');
    const clause = rest.split(/,(?!\d)/)[0]!;
    // 등락 말은 절 전체에서('코스피 4%·나스닥 3% 급락'), 퍼센트는 다른 지수 이름 전까지에서 찾는다
    const next = PROPER_INDEX.exec(clause);
    const own = next ? clause.slice(0, next.index) : clause;
    const pct = /(?<![\d.,])(\d+(?:\.\d+)?)\s?%/.exec(own);
    if (!pct || pct.index > NEAR) continue;
    const n = Number(pct[1]);
    if (n < 3 || n >= 30 || !MOVE.test(clause)) continue;
    const before = own.slice(0, pct.index).replace(/[‘’'"“”[\]]/g, '').trimEnd();
    if (/고점\s?대비$/.test(before)) continue;
    const lead = before.split(/\s+/).at(-1) ?? '';
    if (lead && !LEAD_CAUSE.test(lead) && !(LEAD_SUBJECT.test(lead) && !/…|\.{3}/.test(before))) continue;
    return m.index;
  }
  return -1;
}
/**
 * 아직 일어나지 않은 일·지난 일·기간 등락·해설·종목 등락(그날 지수 급변이 아니다).
 * 우려·경계·전망은 원인으로 쓰였으면('긴축 우려에 3% 급락') 거르지 않는다(2026-12-17)
 * '-면'·'가능'은 조건을 단 예상이다('맥글론 “S&P500 20% 하락세 길어지면 비트코인 1만달러 가능”'이 급변으로 잡혀 일요일 아침 큰 제목이 됐다, 12-20 연습)
 */
const NOT_SHOCK =
  /(가능성|[지르리되치]면(?=[\s,…”"’']|$)|가능(?=[\s…(”"’']|$)|우려(?!에|로|\s?속)|전망(?!에|으로)|대비해|대비책|경계(?!감?에|감?으로|감?\s?속)|만약|\?|해제|사례|기준|요건|당시|발동할|할 듯|하면|할 때|경우|내년|연말|목표|지난달|지난주|작년|지난해|과거|한 달|한달|주간|1주일|일주일|올해|연초|누적|월간|연간|상장|편입|공모|따블|그래픽|해설|Q&A)/;

/**
 * 거를 말을 볼 제목. '올해 첫 사이드카'·'지난해 8월 이후 처음'·'새해 첫 거래일'·'상장사'는 오늘 일을 꾸미는 말이라 지우고 본다.
 * 2027-01-02 점검: '올해'·'연초'·'지난해'·'상장'이 있으면 통째로 걸러, 해가 바뀐 1월에 '[속보] 코스피 매도 사이드카 발동…올해 들어 처음'이 급변이 아니었다
 */
const shockText = (t: string) =>
  t
    .replace(/(?:올해|새해|연초)\s?(?:들어\s?)?(?:첫|처음|\d+\s?번\s?째|[두세네]\s?번\s?째)(?!\s?거래일\s?(?:대비|이후|부터|보다))/g, ' ')
    .replace(/(?:올해|새해|연초)\s?(?:들어|부터|벽두)\s?(?=(?:매[수도]\s?)?(?:사이드카|서킷))/g, ' ')
    .replace(/(?:지난해|작년|재작년)\s?(?:\d{1,2}월\s?)?(?:\d{1,2}일\s?)?이후\s?(?:\d+\s?개월\s?만에\s?)?(?:첫|처음|최대|최고|최저)/g, ' ')
    .replace(/상장사/g, ' ');

/** 시장 급변 소식인지(제목만 본다): 지수 이름 + 사이드카·서킷브레이커, 또는 지수 이름 뒤 3% 넘는 급락·급등 */
export function isMarketShock(title: string): boolean {
  if (!INDEX.test(title) || NOT_SHOCK.test(shockText(title))) return false;
  return HALT.test(title) || bigMoveAt(title, INDEX) >= 0;
}

/**
 * 밤사이 미국 증시 급변인지(나스닥·S&P500·다우·뉴욕증시 3% 넘는 급락·급등, 서킷브레이커 발동). 출근길 브리핑 큰 제목을 이 소식부터 쓰게 한다(lib/insight-rules.ts usShockRules).
 * 국내 지수가 먼저 나온 제목은 국내 급변이다('코스피, 美 증시 급락에 3.95% 하락 출발')
 */
export function isUsMarketShock(title: string): boolean {
  if (!US_INDEX.test(title) || NOT_SHOCK.test(shockText(title))) return false;
  const kr = KR_INDEX.exec(title)?.index ?? Infinity;
  if (HALT.test(title) && /발동/.test(title)) return kr === Infinity;
  const at = bigMoveAt(title, US_INDEX);
  return at >= 0 && at < kr;
}

/** 금융과 엮인 보안 사고(은행·카드·증권·거래소·결제·보험). 이것만 보안 소식 가운데 major */
const FINANCE = /(은행|카드|증권|거래소|결제|페이|보험|금융|코인|가상\s?자산|가상\s?화폐|bank|exchange|payment|crypto)/i;
/** 피싱·스미싱 예방 같은 소식은 금융 보안 사고(큰 소식)로 보지 않는다(2026-12-04 리뷰: '보이스피싱 예방 캠페인'이 major) */
const PHISHING = /(피싱|스미싱)/;

/**
 * 국내 장중 급변(코스피·코스닥 사이드카·서킷브레이커, 3% 넘는 급락·급등). 장중 급변 알림(pipeline/src/breaking.ts)이 통신사 제목에서 찾는다.
 * 2026-12-04 리뷰: '코스피, 4.8% 급락'(쉼표)을 놓치고 '인도 증시 사이드카'·'지난달 코스피 10% 급락'·'따블 200% 급등'을 잡았다 → 숫자를 따로 보고 제외어를 늘렸다
 */
export function isKoreaMarketShock(title: string): boolean {
  // 국내 지수 이름이 있어야 한다(해외 증시 사이드카는 여기서 걸러진다). '뉴욕증시 급락에 코스피 사이드카'처럼 원인으로 나온 해외는 괜찮다
  if (!KR_INDEX.test(title) || NOT_SHOCK.test(shockText(title))) return false;
  return (HALT.test(title) && /발동/.test(title)) || bigMoveAt(title, KR_INDEX) >= 0;
}

/** 제목으로 본 무게: 시장 급변·금융 보안 사고면 major, 아니면 모른다(null). AI 모델 출시는 맹고 범위 밖이라 보지 않는다 */
export function titleImpact(title: string | null | undefined): Impact | null {
  if (!title) return null;
  return isMarketShock(title) || (isSecurityThreat(title) && FINANCE.test(title) && !PHISHING.test(title)) ? 'major' : null;
}

/** 소식의 무게. AI가 매긴 등급이 있으면 그것을, 없으면 제목으로 본다. 둘 다 없으면 null(배수 1). 시장 급변 제목은 AI 등급보다 앞선다 */
export function impactOf(c: { impact?: Impact | null; title?: string | null }): Impact | null {
  if (c.title && isMarketShock(c.title)) return 'major';
  return c.impact ?? titleImpact(c.title);
}

export function impactBoost(impact: Impact | null): number {
  return impact ? IMPACT_BOOST[impact] : 1;
}

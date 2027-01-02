// 기존 회원에게 한 번 뜨는 '업데이트 소식' 팝업(components/app/UpdateNews.tsx)을 띄울지 정하는 계산과 문구(테스트: __tests__/update-news.test.ts).
// 2026-12-26 사용자 '기존 사용자가 들어오면 이번에 개편한 내용 보여주는게 좋지않을까?' → 그림·넘기는 화면·구독 권유가 든 시안은 모두 거두고
// '그냥 담백하게 업데이트 소식만', '그 밖에는 빼고 만들어줘. 디자인도 심플하게'.
// 개편(증시 소식 먼저·증시 메뉴·일정) 전에 가입한 회원만, 사람마다 한 번. 개편 뒤 가입한 사람은 처음부터 지금 화면이라 볼 까닭이 없다.
// 새 순서로 나가는 첫 평일 브리핑(12-28 월 07:10)부터 띄운다: 그 전에 띄우면 '증시 소식부터'가 눈앞의 브리핑과 다르다.

//
// 2027-01-02 사용자 '증시랑 일정에 프리미엄으로 히든 시켜둔걸 … 프리에게도 다 보이게' → '응 추천한 세 가지도 이어서 만들어줘': 열렸다고 한 번 알린다. 모양은 그대로 두고 글만.
// 판은 둘, 한 사람에게 하나만: full은 12-26 것을 아직 못 본 기존 회원(Free 85명 중 본 사람 5명), open은 그걸 이미 봤거나 그 뒤 가입한 Free에게 열린 것만 짧게.

/** full 12-26 개편 전체(새로 열린 것까지) · open 증시·일정·퇴근길 앵커가 Free에게 열린 것만 */
export type UpdateNewsKind = "full" | "open";
/** 표 update_notices의 notice. full을 본 사람은 open도 본 것으로 적는다(같은 말이 들어 있다) */
export const UPDATE_NEWS_ID: Record<UpdateNewsKind, string> = { full: "2026-12-26", open: "2027-01-04" };
export const noticesOf = (kind: UpdateNewsKind): string[] => (kind === "full" ? [UPDATE_NEWS_ID.full, UPDATE_NEWS_ID.open] : [UPDATE_NEWS_ID.open]);

/** 개편이 운영에 나간 때(12-26 13:40쯤). 이보다 먼저 가입했어야 바뀐 것을 안다 */
const JOINED_BEFORE = Date.parse("2026-12-26T14:00:00+09:00");
/** 증시·일정을 Free에게 연 배포. 이 뒤에 가입한 사람은 처음부터 열려 있어 알릴 것이 없다(2027-01-02 배포한 때) */
const OPENED_AT = Date.parse("2027-01-02T13:30:00+09:00");
const FROM = Date.parse("2026-12-28T07:10:00+09:00");
/** 이 뒤로는 '이번에 바뀐 것'이 아니라 띄우지 않는다 */
const UNTIL = Date.parse("2027-02-01T00:00:00+09:00");

/** 띄울 판(아직 봤는지는 모른다). createdAt: 가입 시각(ms, Profile과 같다). 모르면(NaN) 띄우지 않는다 */
export function updateNewsKinds({ createdAt, demo, premium, now }: { createdAt: number; demo: boolean; premium: boolean; now: number }): UpdateNewsKind[] {
  if (demo || now < FROM || now >= UNTIL) return [];
  return [...(createdAt < JOINED_BEFORE ? (["full"] as const) : []), ...(!premium && createdAt < OPENED_AT ? (["open"] as const) : [])];
}

/** 본 기록까지 보고 띄울 판 하나. 둘 다 못 봤으면 full(그 안에 open 이야기가 있다) */
export const updateNewsPick = (kinds: readonly UpdateNewsKind[], seen: ReadonlySet<string>): UpdateNewsKind | null => kinds.find((k) => !seen.has(UPDATE_NEWS_ID[k])) ?? null;

interface NewsItem {
  menu: string;
  title: string;
  lines: readonly string[];
}

/** 팝업에 보일 글. Premium에겐 'Free로'를 빼고 Free 이야기인 줄은 뺀다(결제한 것이 무료가 됐다는 말로 읽힌다, 2027-01-02 검토) */
export const updateNewsItems = (kind: UpdateNewsKind, premium: boolean): NewsItem[] =>
  UPDATE_NEWS_ITEMS[kind].map((item) => (premium ? { ...item, lines: item.lines.map((l) => l.replace("Free로 ", "")).filter((l) => !l.includes("Free")) } : item));

/** 팝업 문구(2026-12-26 사용자가 전체 문구를 보고 '그 밖에'만 뺌). 메뉴 이름은 아래 메뉴와 같게 */
export const UPDATE_NEWS_ITEMS: Record<UpdateNewsKind, readonly NewsItem[]> = {
  full: [
    {
      menu: "브리핑",
      title: "증시 소식부터 알려 드려요",
      lines: [
        "아침엔 밤사이 미국 증시, 저녁엔 오늘 장 마감과 그 이유",
        "이슈마다 관련 기사를 더 볼 수 있어요",
        "앵커 브리핑은 Free도 출근길·퇴근길 모두 끝까지 들어요",
        "부동산·사회·정치 소식은 뺐어요",
      ],
    },
    {
      menu: "증시",
      title: "새 메뉴가 생겼어요",
      lines: ["코스피가 왜 움직였는지 한 줄과 한 달 그래프", "코스닥, 미국 증시, 환율, 금리, 유가까지 한곳에", "기사 분석과 급등락 이유도 Free로 볼 수 있어요"],
    },
    {
      menu: "일정",
      title: "'리포트'의 이름이 바뀌었어요",
      lines: ["증시를 움직일 발표만 모았어요", "발표 시각, 시장 예상, 직전 값을 함께 보여 드려요", "발표 결과와 그 영향도 Free로 볼 수 있어요"],
    },
  ],
  open: [
    // 같은 배포에 퇴근길 앵커도 열었다(2027-01-02 사용자 '응 풀자')
    {
      menu: "브리핑",
      title: "퇴근길도 끝까지 들어요",
      lines: ["앵커가 전하는 오늘 장 마감과 그 이유"],
    },
    {
      menu: "증시",
      title: "이제 Free로 분석까지 볼 수 있어요",
      lines: ["코스피가 왜 움직였는지 기사로 쓴 분석", "지난 급등락의 이유와 관련 기사"],
    },
    {
      menu: "일정",
      title: "이제 Free로 결과까지 볼 수 있어요",
      lines: ["발표 결과와 시장 예상, 직전 값", "결과에 따라 달라지는 점"],
    },
  ],
};

// 알림을 묻는 글(2026-12-28). 묻는 자리가 여럿이라(가입 안내 components/today/FeatureTour.tsx, 앱 위쪽 띠 components/app/AppPushOffer.tsx,
// 웹의 앱 권유 components/app-install/WebAppNudges.tsx, 리포트 맨 아래, Premium 혜택 보기) 한 곳만 고치면 말이 어긋난다. 여기서 함께 쓴다(테스트: __tests__/alert-ask.test.ts).
// 사용자 2026-12-28:
//   - '지난밤 미국 증시나 주요 이슈들을 알려드릴까요? 뭐 이런식으로 유돟해야지' → 받는 것을 콕 집어 바로 묻는다
//   - '별로야, 시간은 빼', '출근길에이나 퇴근길 이런거 하지마' → 시각도, 출근길·퇴근길도 넣지 않는다
//   - '네, 알려주세요. 이렇게하자' → 받겠다는 단추(전엔 '네, 받을게요')
// 그 앞에 거절된 것: '내일 출근길에 알려 드릴까요?'(무엇을 받는지 없음), '7시 10분'·'평일 두 번'·'언제든 끌 수 있어요',
// '먼저 알 수 있어요'·'뉴스를 찾아보지 않아도 돼요'(무슨 이득인지 와닿지 않음)

/** '…알려 드릴까요?'에 답하는 단추 */
export const ALERT_YES = '네, 알려주세요';
/** 묻는 말 */
export const ALERT_ASK = '알려 드릴까요?';
/** 좁은 띠에서 받는 것 */
export const ALERT_WHAT = '지난밤 미국 증시,';
/** 띠의 아래 줄. 이 휴대폰만 빠진 회원에겐 앞 마디를 ALERT_THIS_PHONE으로 */
export const ALERT_WHEN = '장이 열리기 전에';
export const ALERT_THIS_PHONE = '이 휴대폰으로';
export const ALERT_SEND = '핵심만 보내 드려요';

/** 가입 안내의 알림 묻기 카드. 사용자가 적어 준 글 그대로(2026-12-28): 제목 전체에 형광펜, 본문은 두 줄. 그 아래 실제 알림 예와 단추만 둔다 */
export const ALERT_CARD = {
  title: '지난밤 미국 증시와 주요 이슈 알림',
  body: '자는 사이 무슨 일이 있었는지,\n장이 열리기 전에 브리핑 해드려요.',
};

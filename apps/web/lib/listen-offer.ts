// 앱을 열었을 때 '출근길 브리핑, 앵커가 읽어 드릴까요?'(components/listen/ListenOffer.tsx)를 띄울지 정하는 계산(테스트: __tests__/listen-offer.test.ts).
// 2026-12-12 사용자 '로그인 했을 때 아무것도 안뜨고 그냥 브리핑만 보이니까 어색해 … 오늘의 브리핑을 확인해보시겠어요? 라는 toast' → 시안 C안(플레이어 막대가 묻기) '진행해'.
// 근거: 11-29~12-11 가입한 날이 아닌 날 다시 온 87번 중 36번(41%)이 읽지도 듣지도 않고 나갔다(운영 DB visits·reads·anchor_listens).
// 브리핑(날짜·출근길/퇴근길)마다 이 기기에서 한 번. 이미 들었거나, 알림을 눌러 들어왔거나(앵커 쪽이 이미 펼쳐진다), 지금 소리가 나거나,
// Free가 그날 무료 브리핑을 다른 때 이미 들었으면(누르면 결제 안내로 이어져 권유가 함정이 된다) 띄우지 않는다.

export const LISTEN_OFFER_KEY = 'maengo_listen_offer';
/** 오늘 화면이 그려지고 이만큼 뒤에 띄운다(열자마자 뜨면 어리둥절, 핫부스터와 같은 까닭) */
export const LISTEN_OFFER_DELAY_MS = 1500;
/** 가려지지 않고 이만큼 보였으면 물은 것으로 남긴다(알림 권유 띠와 같다: 그 전에 앱을 닫으면 다음에 다시 뜬다) */
export const LISTEN_OFFER_SEEN_MS = 3000;
/** 손대지 않으면 이만큼 뒤에 막대로 돌아간다 */
export const LISTEN_OFFER_IDLE_MS = 15_000;

export type AnchorState = 'idle' | 'loading' | 'playing' | 'paused' | 'done' | 'error';

export interface ListenOfferInput {
  /** 오늘 화면인지 */
  onToday: boolean;
  /** 플레이어 막대가 떠 있는지(오늘 소식이 있는지) */
  docked: boolean;
  /** 이 기기에서 마지막으로 물은 브리핑(briefingKey) */
  lastAsked: string | null;
  /**
   * 이 브리핑 권유가 지금 화면에 떠 있는지. 떠 있는 동안은 3초 뒤 남긴 '물음'(lastAsked)으로 거두지 않는다
   * (거두면 다음에 다시 그릴 때 답하기 전에 사라진다: 카드를 누르는 순간 touch로 다시 그려져 '네, 들을게요'가 안 눌렸다)
   */
  shown?: boolean;
  /** 지금 브리핑(briefingKey: 날짜:때) */
  briefing: string;
  /** 알림을 눌러 들어왔는지(앵커 쪽이 이미 펼쳐진다) */
  fromPush: boolean;
  /** 가입 7일 안 회원의 기능 안내가 아직 남았는지 */
  tourAhead: boolean;
  /** 앵커 브리핑 상태와 들은 자리(ms) */
  anchor: AnchorState;
  anchorPosMs: number;
  /** 오늘 소식을 듣는 중인지 */
  todayPlaying: boolean;
  /** 이 브리핑에서 오늘 소식 쪽을 골랐는지(오늘 소식을 틀었으면 그 브리핑은 오늘 소식 쪽, lib/player/program.ts) */
  pickedToday: boolean;
  /** 이 브리핑의 오늘 소식을 하나라도 들었는지 */
  listenedItem: boolean;
  /** 서버가 아는 '이 브리핑 앵커를 10초 넘게 들음'(다른 기기 포함). 아직 모르면 null */
  heard: boolean | null;
  /** Free인데 그날 무료 브리핑을 다른 때 이미 들었는지 */
  freeUsedElsewhere: boolean;
}

/** 'new' 처음 듣기 권유, 'resume' 듣다 만 자리부터, null 띄우지 않음 */
export type ListenOfferKind = 'new' | 'resume';

export function listenOfferKind(i: ListenOfferInput): ListenOfferKind | null {
  if (!i.onToday || !i.docked || i.fromPush || i.tourAhead) return null;
  if (i.lastAsked === i.briefing && !i.shown) return null;
  if (i.todayPlaying || i.anchor === 'playing' || i.anchor === 'loading' || i.anchor === 'done') return null;
  if (i.pickedToday || i.listenedItem || i.freeUsedElsewhere) return null;
  // 듣다 멈춘 앵커(이번에 연 동안)는 서버가 '들음'으로 셌어도 이어 듣기를 묻는다
  if (i.anchor === 'paused' && i.anchorPosMs > 0) return 'resume';
  if (i.heard !== false) return null;
  return 'new';
}

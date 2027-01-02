// 앱의 소리는 한 번에 하나: 오늘 소식(PlayerProvider)·앵커 브리핑(AnchorProvider)·글 하나 듣기(item-audio)·딥리서치(DeepListen)·긴급 브리핑(UrgentToast)·목소리 미리 듣기(ListenPrefs)가
// 서로 다른 <audio>를 써서, 소리를 낼 때마다 여기로 알리고 듣는다. 새로 소리를 내는 곳을 만들면 SOUND에 번호를 더하고 둘 다 부른다(시험 lib/player/__tests__/sounds.test.ts)

/**
 * 소리를 내기 시작한 쪽이 알리는 이벤트. 글 하나 듣기(useItemAudio)는 그 소식 번호를, 나머지는 SOUND의 번호를 보낸다.
 * 받은 쪽은 자기 것이 아니면 멈춘다(두 소리가 겹치지 않게). 2027-01-02: 앵커 브리핑·딥리서치가 보내지도 받지도 않아, 앵커를 듣다 글을 열고 '이 글 듣기'를 누르면 두 소리가 같이 났다
 */
export const ITEM_PLAY_EVENT = "maengo:item-play";
/** 글 하나 듣기가 아닌 소리들의 번호(소식 번호와 겹치지 않게 음수) */
export const SOUND = { today: -1, anchor: -2, deep: -3, urgent: -4, sample: -5 } as const;

/** 내가 소리를 내기 시작했다고 알린다 */
export const tellPlaying = (who: number) => window.dispatchEvent(new CustomEvent(ITEM_PLAY_EVENT, { detail: who }));

/** 다른 쪽이 소리를 내기 시작하면 부른다. 돌려준 함수로 그만 듣는다 */
export function onOtherPlaying(me: number, stop: (who: number) => void): () => void {
  const on = (e: Event) => {
    const who = (e as CustomEvent<number>).detail;
    if (who !== me) stop(who);
  };
  window.addEventListener(ITEM_PLAY_EVENT, on);
  return () => window.removeEventListener(ITEM_PLAY_EVENT, on);
}

/** play()가 거절된 까닭이 '그사이 멈췄거나 다른 파일을 걸어서'인지(AbortError). 사용자가 멈춘 것이지 실패가 아니다 */
export const interrupted = (e: unknown): boolean => (e as Error | null)?.name === "AbortError";

/**
 * 잠금 화면 자리를 가져가도 되는지: 소리를 내는 쪽만 새로 가져간다. 다른 소리가 시작돼 멈춘 쪽이 '멈춤'을 알리면서
 * 막 시작한 쪽의 자리를 도로 빼앗지 않게(2027-01-02: 앵커를 듣다 오늘 소식을 틀면 잠금 화면에 멈춘 앵커가 남았다)
 */
export const takesMedia = (owner: string | null, who: string, playing: boolean): boolean => playing || owner === null || owner === who;

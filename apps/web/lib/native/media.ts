import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { withBase } from "@/lib/base-path";
import { takesMedia } from "@/lib/player/sounds";

// 잠금 화면·이어폰·알림의 재생 조작. 오늘 브리핑 플레이어(PlayerProvider)·앵커 브리핑·글 하나 듣기(useItemAudio)·딥리서치·긴급 브리핑이 같은 자리를 나눠 쓴다:
// 마지막으로 재생을 알린 쪽(owner)이 제목을 띄우고 버튼을 받는다.
// 웹·iOS는 웹 표준 Media Session(iOS 웹뷰가 잠금 화면에 띄우고, Info.plist의 audio 백그라운드 모드로 화면을 꺼도 이어진다).
// 안드로이드 앱은 웹뷰가 Media Session을 시스템에 띄우지 않고, 다른 앱으로 가면 앱을 얼려 소리가 멈춘다. 그래서 앱 안 플러그인
// (apps/mobile/android의 MaengoMediaPlugin)이 재생 중에는 포그라운드 서비스를 띄우고 알림·잠금 화면 버튼을 돌려준다. 1.2 전 빌드에는 없다.

/** Media Session 동작 이름과 같다 */
export type MediaAction = "play" | "pause" | "previoustrack" | "nexttrack" | "seekbackward" | "seekforward" | "seekto";
export type MediaActionHandler = (action: MediaAction, seekTime?: number) => void;

export interface MediaState {
  title: string;
  album: string;
  playing: boolean;
  /** 초 */
  position: number;
  /** 초. 모르면 0 */
  duration: number;
  rate: number;
  /**
   * 잠금 화면·알림 플레이어 바탕(2026-12-07 사용자 '앱 플레이어에 나오는 백그라운드도 바꿀 수 있어?' → 시안 '나'):
   * 앵커 브리핑은 고른 목소리의 앵커 사진, 오늘 소식은 지금 듣는 소식 사진(없으면 앵커 사진). 없으면 앱 아이콘.
   * artwork는 iOS·웹 Media Session용(정사각에 가까운 그림), artworkWide는 안드로이드 카드 바탕용(가로, 없으면 artwork). base 붙은 경로나 전체 주소
   */
  artwork?: string;
  artworkWide?: string;
}

/** 앵커 브리핑·사진 없는 소식의 바탕: 고른 목소리의 앵커(public/artwork, 얼굴 크기·눈높이를 여자·남자 같게 맞춘 그림) */
export function anchorArtwork(voice: "f" | "m"): Pick<MediaState, "artwork" | "artworkWide"> {
  return { artwork: withBase(`/artwork/anchor-${voice}.jpg`), artworkWide: withBase(`/artwork/anchor-${voice}-wide.jpg`) };
}

/** 소식의 바탕: 그 소식 사진(원문 대표 사진), 없으면 앵커 */
export function newsArtwork(photoUrl: string | null | undefined, voice: "f" | "m"): Pick<MediaState, "artwork" | "artworkWide"> {
  return photoUrl ? { artwork: photoUrl, artworkWide: photoUrl } : anchorArtwork(voice);
}

/** 앱(안드로이드)이 받아 오도록 전체 주소로 */
const absolute = (url: string) => {
  try {
    return new URL(url, location.href).href;
  } catch {
    return url;
  }
};

interface MaengoMediaPlugin {
  /** artwork: 바탕 그림 전체 주소(1.4.4부터 읽는다. 예전 앱은 모르는 칸이라 앱 아이콘 그대로) */
  update(state: Omit<MediaState, "artwork" | "artworkWide"> & { artist: string; artwork?: string }): Promise<void>;
  stop(): Promise<void>;
  addListener(event: "action", cb: (e: { action: MediaAction; seekTime?: number }) => void): Promise<PluginListenerHandle>;
}

const plugin = registerPlugin<MaengoMediaPlugin>("MaengoMedia");
const ACTIONS: MediaAction[] = ["play", "pause", "previoustrack", "nexttrack", "seekbackward", "seekforward", "seekto"];

let owner: string | null = null;
let handler: MediaActionHandler | null = null;
let wired = false;

/** 플러그인이 든 안드로이드 앱이면 플러그인, 아니면 null(웹·iOS·예전 빌드) */
function native(): MaengoMediaPlugin | null {
  return Capacitor.getPlatform() === "android" && Capacitor.isPluginAvailable("MaengoMedia") ? plugin : null;
}

/** 버튼은 한 번만 걸고, 그때그때 owner의 처리로 넘긴다 */
function wire() {
  if (wired) return;
  wired = true;
  const run: MediaActionHandler = (action, seekTime) => handler?.(action, seekTime);
  void native()?.addListener("action", ({ action, seekTime }) => run(action, seekTime));
  if (!("mediaSession" in navigator)) return;
  for (const action of ACTIONS) {
    try {
      navigator.mediaSession.setActionHandler(action, (d) => run(action, d.seekTime ?? undefined));
    } catch {
      // 지원하지 않는 동작은 건너뛴다
    }
  }
}

/** 재생하거나 멈출 때마다, 제목이 바뀔 때마다 부른다 */
export function showMedia(who: string, state: MediaState, onAction: MediaActionHandler) {
  if (!takesMedia(owner, who, state.playing)) return;
  wire();
  owner = who;
  handler = onAction;
  const media = native();
  const { artwork, artworkWide, ...rest } = state;
  if (media) {
    const wide = artworkWide ?? artwork;
    void media.update({ ...rest, artist: "맹고", ...(wide ? { artwork: absolute(wide) } : {}) }).catch(() => {});
    return;
  }
  if (!("mediaSession" in navigator)) return;
  const ms = navigator.mediaSession;
  const art = artwork ? absolute(artwork) : absolute(withBase("/apple-icon.png"));
  if (ms.metadata?.title !== state.title || ms.metadata?.album !== state.album || ms.metadata?.artwork[0]?.src !== art) {
    ms.metadata = new MediaMetadata({
      title: state.title,
      artist: "맹고",
      album: state.album,
      artwork: artwork ? [{ src: art }] : [{ src: art, sizes: "180x180", type: "image/png" }],
    });
  }
  ms.playbackState = state.playing ? "playing" : "paused";
  try {
    if (state.duration > 0) ms.setPositionState({ duration: state.duration, position: Math.min(state.position, state.duration), playbackRate: state.rate });
  } catch {}
}

/** 다 들었거나 화면을 떠날 때. 다른 쪽이 이미 가져갔으면 아무것도 안 한다 */
export function hideMedia(who: string) {
  if (owner !== who) return;
  owner = null;
  handler = null;
  const media = native();
  if (media) {
    void media.stop().catch(() => {});
    return;
  }
  if (!("mediaSession" in navigator)) return;
  navigator.mediaSession.metadata = null;
  navigator.mediaSession.playbackState = "none";
}

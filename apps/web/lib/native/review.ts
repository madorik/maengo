import { Capacitor, registerPlugin } from "@capacitor/core";
import { kstDate } from "@maengo/core/kst";
import { track } from "@/lib/analytics";

// 스토어 별점 요청(앱 1.3부터, apps/mobile의 MaengoReview 플러그인). iOS는 SKStoreReviewController, 안드로이드는 Play 인앱 리뷰.
// 실제로 창을 띄울지는 OS가 정한다(iOS는 1년에 3번까지). 그래서 결과는 알 수 없고, 맹고는 좋은 순간에 한 번 부탁만 한다.
// 한 번 부탁하면 120일은 다시 부탁하지 않는다.
//
// 2026-12-12 바꿈(사용자 '별점이 잘 나올 수 있는 기능을 사용했을때 혹은 기준이 충족됐을 때 뜨게 해야돼', 그로스 점검 2번):
// 예전에는 '서로 다른 날 2번 이상 오늘 소식을 하나하나 다 본 순간'에만 물었다. 앵커 브리핑을 들어도 소식이 '들음'으로 표시되지 않아
// (app/api/anchor/heard는 anchor_listens에만 남긴다) 듣는 사람은 거의 닿지 않았다(별점 iOS 6·Play 7개, 뉴닉 894·625개).
// - 기준: 다시 와서 서로 다른 날 MIN_DAYS번 이상 브리핑이나 소식을 듣거나 읽은 사람(사용자 '재방문까지 해서 브리핑이나 소식 듣거나 읽는 사람 위주로').
//   앵커 소리가 10초 넘게 남(AnchorProvider)·소식을 들음·소식을 엶(TodayProvider)에서 countReviewDay. 앱을 열기만 한 날은 세지 않는다. '2번'은 2026-11-08 사용자 결정 그대로
// - 묻는 때: 기준을 채운 사람이 별점이 잘 나올 순간(ReviewMoment)을 맞았을 때 바로
// Free 앵커 미리 듣기 끝은 Premium을 권하는 자리라 넣지 않는다(이어지는 오늘 소식을 끝까지 들으면 그때 묻는다).

interface MaengoReviewPlugin {
  request(): Promise<void>;
}

/** 별점이 잘 나올 순간: 출석 도장이 찍힘 · 브리핑을 끝까지 들음 · 오늘 소식을 다 봄 · Premium 혜택 보기를 다 봄 */
export type ReviewMoment = "stamp" | "listened" | "all_done" | "premium_tour";

const plugin = registerPlugin<MaengoReviewPlugin>("MaengoReview");
const DAYS_KEY = "maengo:review-days";
const ASKED_KEY = "maengo:review-asked";
const MIN_DAYS = 2;
const AGAIN_AFTER_MS = 120 * 24 * 3600_000;

const available = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("MaengoReview");

function readDays(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(DAYS_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((d): d is string => typeof d === "string") : [];
  } catch {
    return [];
  }
}

/** 오늘(KST)을 듣거나 읽은 날로 센다(최근 10일만 남긴다). 센 날 수를 돌려준다 */
function countDay(date: string): number {
  const days = readDays();
  if (!days.includes(date)) days.push(date);
  const kept = days.slice(-10);
  try {
    localStorage.setItem(DAYS_KEY, JSON.stringify(kept));
  } catch {}
  return kept.length;
}

/** 브리핑이나 소식을 듣거나 읽은 날로 센다 */
export function countReviewDay(): void {
  if (available()) countDay(kstDate());
}

/** 별점이 잘 나올 순간에 부른다. 기준(서로 다른 날 2번 이상)을 채웠고 120일 안에 부탁한 적이 없으면 부탁한다 */
export async function askReviewAt(moment: ReviewMoment): Promise<void> {
  if (!available()) return;
  // 끝까지 들음·다 봄은 그 자체로 오늘 듣거나 읽은 것. 도장(앱을 열어도 찍힌다)·혜택 보기는 오늘을 세지 않고 지난 기록만 본다
  const days = moment === "listened" || moment === "all_done" ? countDay(kstDate()) : readDays().length;
  if (days < MIN_DAYS) return;
  try {
    const asked = Number(localStorage.getItem(ASKED_KEY) ?? 0);
    if (asked && Date.now() - asked < AGAIN_AFTER_MS) return;
    localStorage.setItem(ASKED_KEY, String(Date.now()));
  } catch {
    return;
  }
  // OS가 창을 띄웠는지는 알 수 없다. 부탁을 보낸 횟수와 순간만 센다(실제 별점은 스토어 콘솔에서 본다)
  track("review_ask", { count: days, kind: moment });
  await plugin.request().catch(() => {});
}

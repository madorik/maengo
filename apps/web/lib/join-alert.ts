// 블로그 글에서 넘어오는 가입 페이지(/join, 2026-12-29)의 글과 자막 계산. 서버·브라우저가 같이 쓴다(서버 전용 모듈을 import하지 않는다).
// 사용자 2026-12-29 '네이버 블로그에 링크가 앱 다운로드 페이지인데, 이거 가입자 수를 늘리기 위한 페이지로 개편할 수 있나?' → 시안 3개 → '3안이 괜찮다':
// 실제로 나간 아침 알림을 잠금 화면처럼 보여 주고, 누르면 그날 앵커 브리핑이 나오고, '내일도 알려 드릴까요?'에 '네, 알려주세요'로 답하면 로그인.
// 묻는 말은 lib/alert-ask.ts와 같다(출근길·퇴근길·시각을 넣지 않는다). 테스트: __tests__/join-alert.test.ts
import { addDays, BRIEFING_TIMES, isPushDay, kstDate, kstDateLabel, nextPushDay, notifyTimeMs } from "@maengo/core/kst";
import { ALERT_ASK } from "./alert-ask";

/** 가입 페이지에 보이는 알림 하나와 그날 앵커 브리핑 */
export interface JoinAlert {
  /** 알림이 나간 날(KST) */
  date: string;
  title: string;
  body: string;
  /** 그날 앵커 원고(못 읽었으면 빈 배열) */
  paragraphs: string[];
  /** 이미 만들어 둔 음성의 목소리. 없으면 null(이 페이지 때문에 새로 만들지 않는다) */
  voice: "f" | "m" | null;
}

/** 알림을 못 읽었을 때(DB 오류) 보이는 예. 2026-12-29 아침에 실제로 나간 알림 */
export const JOIN_FALLBACK: JoinAlert = { date: "2026-12-29", title: "나스닥 0.38% 하락, 반도체 규제 우려", body: "쿠바 공습 여파까지 투자심리 위축", paragraphs: [], voice: null };

/** 이만큼 지난 알림까지 찾는다(연휴에도 마지막 평일이 들어오게) */
const LOOK_BACK_DAYS = 10;

/** 알림이 나갔을 아침들, 가까운 날부터(토·일·공휴일은 알림을 보내지 않는다) */
export function alertDates(now: Date = new Date()): string[] {
  const today = kstDate(now);
  return Array.from({ length: LOOK_BACK_DAYS }, (_, i) => addDays(today, -i)).filter(isPushDay);
}

/** 받은 알림 줄에서 그날 모두가 받은 글. 한 사람만 받은 글이 바깥에 보이지 않게 셋 이상·절반 넘게 같은 것만 */
export function commonAlert(rows: readonly { title: string; body: string | null }[]): { title: string; body: string } | null {
  const seen = new Map<string, { title: string; body: string; n: number }>();
  for (const r of rows) {
    const title = r.title.trim();
    if (!title) continue;
    const body = (r.body ?? "").trim();
    const key = `${title}\n${body}`;
    const had = seen.get(key);
    if (had) had.n++;
    else seen.set(key, { title, body, n: 1 });
  }
  const top = [...seen.values()].sort((a, b) => b.n - a.n)[0];
  return top && top.n >= 3 && top.n * 2 > rows.length ? { title: top.title, body: top.body } : null;
}

const weekdayOf = (date: string) => kstDateLabel(date).split(" ").at(-1)!;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** 큰 글 두 줄: '오늘 아침에 온 알림이에요' / '내일도 알려 드릴까요?'. 주말·공휴일엔 '금요일 아침에…' / '월요일에도…' */
export function joinHeadline(date: string, now: Date = new Date()): [string, string] {
  const today = kstDate(now);
  const ago = daysBetween(date, today);
  const when = ago <= 0 ? "오늘" : ago === 1 ? "어제" : ago < 7 ? weekdayOf(date) : kstDateLabel(date).split(" ").slice(0, 2).join(" ");
  // 아직 오늘 알림이 나가기 전이면 다음 알림은 오늘
  const todayAhead = date < today && isPushDay(today) && now.getTime() < notifyTimeMs(BRIEFING_TIMES.am, now);
  const next = todayAhead ? "오늘" : nextPushDay(today).label;
  return [`${when} 아침에 온 알림이에요`, `${next}${next.endsWith("요일") ? "에도" : "도"} ${ALERT_ASK}`];
}

/** 자막 한 번에 보이는 글자 수(카드에서 두 줄 안쪽: 네이버 앱 안처럼 짧은 화면에서도 펼친 카드가 사진의 얼굴을 가리지 않게) */
const CAPTION_MAX = 40;
/** 문장·문단 뒤 쉼(글자 수로 친 값, lib/player/anchor-time.ts와 같은 방식) */
const PAUSE = { sentence: 4, paragraph: 8 } as const;

export interface Caption {
  text: string;
  /** 읽는 길이(글자 수 + 뒤 쉼) */
  weight: number;
}

/** 긴 문장을 가운데에서 가까운 쉼표(없으면 띄어쓰기, 숫자 뒤는 빼고) 뒤에서 나눈다 */
function splitLong(s: string): string[] {
  if (s.length <= CAPTION_MAX) return [s];
  const mid = s.length / 2;
  const near = (re: RegExp) => [...s.matchAll(re)].map((m) => m.index + m[0].length).filter((i) => i > 9 && i < s.length - 9).sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid))[0];
  const at = near(/,\s/g) ?? near(/[^\d%]\s/g);
  if (!at) return [s];
  return [...splitLong(s.slice(0, at).trim()), ...splitLong(s.slice(at).trim())];
}

/** 문장으로 나누기(core/briefing-script sentencesOf와 같게. 뒤돌아보기 정규식은 옛 iPhone 사파리에서 화면 전체를 멈춰 쓰지 않는다) */
const sentencesOf = (p: string) => p.replace(/([.?])\s+/g, "$1\n").split("\n").filter(Boolean);

/** 원고를 자막 조각으로(문장마다, 긴 문장은 나눠서) */
export function captionsOf(paragraphs: readonly string[]): Caption[] {
  return paragraphs.flatMap((p) => {
    const sentences = sentencesOf(p);
    return sentences.flatMap((s, j) => {
      const parts = splitLong(s.trim());
      const pause = j === sentences.length - 1 ? PAUSE.paragraph : PAUSE.sentence;
      return parts.map((text, k) => ({ text, weight: text.length + (k === parts.length - 1 ? pause : 1) }));
    });
  });
}

/** 지금 자리(ms)에 읽고 있는 자막 번호. 길이를 모르면 첫 조각 */
export function captionAt(captions: readonly Caption[], posMs: number, durMs: number): number {
  if (!durMs || !captions.length) return 0;
  const total = captions.reduce((n, c) => n + c.weight, 0);
  let acc = 0;
  for (let i = 0; i < captions.length; i++) {
    acc += captions[i]!.weight;
    if (posMs < (acc / total) * durMs) return i;
  }
  return captions.length - 1;
}

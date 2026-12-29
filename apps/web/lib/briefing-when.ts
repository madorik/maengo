import { BRIEFING_TIMES, addDays, kstDate, notifyTimeMs } from "@maengo/core/kst";
import { slotName, type BriefingSlot } from "@maengo/core/sections";

// 오늘 화면 머리의 '언제 것인지'(2026-12-29 사용자 '앱 접속하면 너무 아무 반응도 없이 정보만 나오니까 새로 받아온건지, 어제껀지 알수가없어'
// → 시안 1안 '1안 괜찮네'): 남색 머리면 오늘 것, 흰 머리면 어제 것. 왼쪽은 '오늘 출근길'·'어제 퇴근길', 오른쪽은 새로 왔는지·언제 왔는지.
// 그 전엔 사진 위 작은 '12월 28일 퇴근길' 글자만 달랐고, 어제 것인데도 칸 이름이 '오늘 장 마감'·'오늘의 이슈 분석'·'오늘 소식'이었다.

/** 브리핑 하나를 가리키는 키 'YYYY-MM-DD|am'. 글자 차례가 곧 시간 차례다(am < pm) */
export const briefingKey = (b: { date: string; slot?: BriefingSlot }): string => `${b.date}|${b.slot ?? "am"}`;

/** 그날을 부르는 말: '오늘'·'어제', 더 지난 날은 '12월 26일' */
export function dayWord(date: string, now: Date = new Date()): string {
  const today = kstDate(now);
  if (date === today) return "오늘";
  if (date === addDays(today, -1)) return "어제";
  const [, m, d] = date.split("-").map(Number);
  return `${m}월 ${d}일`;
}

/** '오늘 출근길'·'어제 퇴근길'(쉬는 날은 '오늘 오전') */
export const briefingName = (date: string, slot: BriefingSlot, now: Date = new Date()): string => `${dayWord(date, now)} ${slotName(slot, date)}`;

/** 한국 시각 'ms' → '오전 7:10' */
export function clockText(ms: number): string {
  const k = new Date(ms + 9 * 3600_000);
  const h = k.getUTCHours();
  return `${h < 12 ? "오전" : "오후"} ${h % 12 || 12}:${String(k.getUTCMinutes()).padStart(2, "0")}`;
}

/**
 * 오늘 브리핑이 온 때 '오전 7:10 도착'. 브리핑은 모두에게 정해진 시각에 열린다(BRIEFING_TIMES).
 * 그 시각 뒤에 가입했거나, 낮에 가입해 퇴근길 자리에 먼저 받은 사람(아직 17:10 전)은 그 시각에 받은 것이 아니라 '오늘 도착'
 */
export function arrivedText(slot: BriefingSlot, joinedAt: string | null = null, now: Date = new Date()): string {
  const open = notifyTimeMs(BRIEFING_TIMES[slot], now);
  if (open > now.getTime() || (joinedAt && Date.parse(joinedAt) > open)) return "오늘 도착";
  return `${clockText(open)} 도착`;
}

export interface WhenState {
  /** wait 다음 브리핑을 기다림(어제 것) · busy 지금 새로 받는 중 · off 받을 때가 지났는데 끊겨 있음 · new 이번에 처음 엶 · seen 앞서 연 것 */
  kind: "wait" | "busy" | "off" | "new" | "seen";
  text: string;
  /** 최신인지 확인을 마쳤다(체크 표시). 확인하지 못했으면(끊김) 시각만 */
  checked?: boolean;
}

/** 머리 오른쪽에 보일 것 하나 */
export function whenState(s: {
  slot: BriefingSlot;
  /** 지난 브리핑을 보고 있으면(아침 브리핑 전, 켜 둔 채 날이 바뀜) 오늘 브리핑이 열리는 때(ms) */
  nextAt: number | null;
  /** 그때가 지났는지(지났는데 아직 지난 것이면 받는 중이다) */
  due: boolean;
  /** 서버에 묻거나 화면을 새로 받는 중 */
  busy: boolean;
  /** 이번에 처음 연 브리핑인지. 아직 모르면(첫 그림) null */
  opened: "new" | "seen" | null;
  /** 마지막 확인이 실패했는지 */
  failed: boolean;
  joinedAt?: string | null;
  now?: Date;
}): WhenState | null {
  if (s.nextAt !== null) {
    if (!s.due) return { kind: "wait", text: `새 브리핑은 ${clockText(s.nextAt)}` };
    return s.failed ? { kind: "off", text: "인터넷 연결 안 됨" } : { kind: "busy", text: "새 브리핑 받는 중" };
  }
  if (s.busy) return { kind: "busy", text: "확인 중" };
  if (!s.opened) return null;
  if (s.opened === "new") return { kind: "new", text: "새로 도착" };
  return { kind: "seen", text: arrivedText(s.slot, s.joinedAt ?? null, s.now), checked: !s.failed };
}

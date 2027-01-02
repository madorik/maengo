import type { OutlookReview } from "@maengo/core/outlook-review";
import type { AdminAlert } from "./admin-ops";
import { reviewSummary, type BriefingReview, type ReviewNote } from "./briefing-review";
import type { ScriptReview } from "./script-review";

type Note = Pick<ReviewNote, "key" | "problem" | "before" | "after" | "action">;

/**
 * AI 재검토 기록 하나를 관리자 종 알림으로: 못 한 까닭과 못 고친 곳만(사람이 봐야 하는 것).
 * 스스로 고치거나 뺀 것은 알리지 않는다(2027-01-02 사용자 '관리자 알림으로 AI 재검토 수정된거 오는데 이거 종 알림 오지 않게해'). 기록은 그 글의 review에 그대로 남는다
 */
export function reviewAlerts(r: BriefingReview | ScriptReview | OutlookReview | null | undefined, what: string): AdminAlert[] {
  if (!r) return [];
  if (r.error) return [{ title: `${what} 검수를 못 했어요`, detail: `${r.error}. 글은 만든 그대로 나갔어요.` }];
  const kept = reviewSummary(r)?.kept;
  if (!kept) return [];
  const line = (n: Note) => `${n.key} ${n.problem}${n.before ? `: '${n.before}'` : ""}${n.after ? ` → '${n.after}'` : ""}`;
  const notes = (r.notes as readonly Note[]).filter((n) => n.action === "kept");
  return [{ title: `${what}에 못 고친 곳이 ${kept}곳 있어요`, detail: notes.map(line).join(" / ") }];
}

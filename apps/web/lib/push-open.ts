import { withBase } from "./base-path";

// 알림을 눌러 들어온 것 세기(2026-12-03 사용자: 관리자 통계 갈아엎기 3번). 앱(lib/native/shell.ts go)·웹(components/AnalyticsSession.tsx)이
// 알림이 연 경로를 POST /api/push-open에 보내고, 서버가 사람·한국 날짜·종류마다 push_opens에 한 줄 남긴다(마이그레이션 20261203160000_push_opens.sql).
// 종류 판단은 DB를 읽지 않는 계산만 여기(테스트: __tests__/push-open.test.ts). 알림 경로는 아래와 같다(2026-12-03 확인):
// - 출퇴근 브리핑 /today?from=push(pipeline/src/deliveries.ts) → 그날 그 사람에게 마지막으로 보낸 브리핑의 slot(am·pm)
// - 이번 주 리포트 /report?d=…&from=push(pipeline/src/reports.ts) → report
// - 결과 알림 /today?follow=…&from=result(pipeline/src/report-result.ts) → other
// - 체험 끝 알림 /settings#plan(pipeline/src/lib/trial.ts)은 from이 없어 세지 않는다. 알림함에서 다시 누른 건 from=inbox라 세지 않는다

export type PushOpenKind = "am" | "pm" | "report" | "other";

/** 알림이 붙이는 from 값 중 '알림을 눌러 들어왔다'로 셀 것 */
export function isPushFrom(from: string | null | undefined): boolean {
  return from === "push" || from === "result" || from === "breaking";
}

/** 알림이 연 경로가 어느 알림인지: 출퇴근 브리핑(briefing, slot은 서버가 delivery_jobs로 정한다)·리포트·그 밖. 경로가 이상하면 null */
export function pushOpenTarget(path: string): "briefing" | "report" | "other" | null {
  if (typeof path !== "string" || !path.startsWith("/") || path.startsWith("//") || path.length > 500) return null;
  let url: URL;
  try {
    url = new URL(path, "https://maengo.invalid");
  } catch {
    return null;
  }
  const pathname = url.pathname.replace(/\/+$/, "") || "/";
  if (pathname === "/report" || pathname.startsWith("/report/")) return "report";
  // 결과 알림도 /today로 가지만(?follow=) 브리핑 알림이 아니다
  // 장중 급변 알림(?from=breaking, 2026-12-04)도 /today로 가지만 브리핑 알림이 아니다
  if (pathname === "/today" && !url.searchParams.has("follow") && url.searchParams.get("from") !== "result" && url.searchParams.get("from") !== "breaking") return "briefing";
  return "other";
}

/** 알림 경로에 적힌 브리핑 때(?slot=am|pm, 2026-12-04부터). 없거나 이상하면 null(서버가 그날 마지막으로 보낸 알림으로 정한다) */
export function pushOpenSlot(path: string): "am" | "pm" | null {
  try {
    const s = new URL(path, "https://maengo.invalid").searchParams.get("slot");
    return s === "am" || s === "pm" ? s : null;
  } catch {
    return null;
  }
}

/** 종류: 브리핑이면 그날 마지막으로 보낸 브리핑 알림의 slot(없으면 other) */
export function pushOpenKind(target: "briefing" | "report" | "other", lastSentSlot: string | null | undefined): PushOpenKind {
  if (target === "briefing") return lastSentSlot === "am" || lastSentSlot === "pm" ? lastSentSlot : "other";
  return target;
}

/** 알림을 눌러 들어왔다고 서버에 알린다(답을 기다리지 않는다). path는 알림이 연 앱 경로(base 없이, from 포함) */
export function sendPushOpen(path: string): void {
  try {
    void fetch(withBase("/api/push-open"), { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ path }) }).catch(() => {});
  } catch {}
}

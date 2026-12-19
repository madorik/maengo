// 가입 직후 기능 안내 기록(테스트: __tests__/tour-log.test.ts). 안내(components/today/FeatureTour.tsx)가 보내고 app/api/tour가 검사해 note_tour로 남긴다.
// 2026-12-19 온보딩 점검 7번(사용자 '안내 기록 DB에 남기는 것도 진행해'): 단계·끝남이 GA4에만 있어 DB 숫자와 같이 못 봤다. 표는 supabase/migrations/20261219150000_tour_logs.sql

/** 카드 수 상한(지금 6장, 넉넉히) */
const MAX_STEPS = 12;

export type TourLog =
  | { kind: "step"; step: number; steps: number }
  | { kind: "listen" }
  | { kind: "push"; value: "on" | "later" | "fail" }
  | { kind: "end"; value: "done" | "skip"; step?: number };

const card = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= MAX_STEPS ? v : null);

/** 받은 몸을 검사한다. 맞지 않으면 null(남기지 않는다) */
export function parseTourLog(body: unknown): TourLog | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  switch (b.kind) {
    case "step": {
      const step = card(b.step);
      const steps = card(b.steps);
      return step !== null && steps !== null && step <= steps ? { kind: "step", step, steps } : null;
    }
    case "listen":
      return { kind: "listen" };
    case "push":
      return b.value === "on" || b.value === "later" || b.value === "fail" ? { kind: "push", value: b.value } : null;
    case "end": {
      if (b.value !== "done" && b.value !== "skip") return null;
      const step = card(b.step);
      return step === null ? { kind: "end", value: b.value } : { kind: "end", value: b.value, step };
    }
    default:
      return null;
  }
}

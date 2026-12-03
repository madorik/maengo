import Link from "next/link";
import { ADMIN_TABS, type AdminRange, type AdminTab, adminHref, adminPresets } from "@/lib/admin-range";
import { withBase } from "@/lib/base-path";

// 관리자 화면(app/admin/page.tsx) 조각. 서버에서만 그린다. 숫자 탭(한눈에·회원·기능·매출)의 그래프·줄은 view-parts.tsx(2026-12-03 개편).
// 여기는 탭·기간 막대와 운영·문의 탭이 쓰는 칸(Section·Card·Note·Chips).

/** 구역(운영·문의). 제목 아래 칸들을 쌓는다 */
export function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="pt-2 text-[17px] font-black tracking-[-0.01em]">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="tile p-4">
      <h3 className="mb-3 text-[15px] font-black">{title}</h3>
      {children}
    </div>
  );
}

/** 카드 아래 한 줄 설명(무엇을 셌는지) */
export function Note({ children }: { children: React.ReactNode }) {
  return <p className="mt-3 text-[12px] font-semibold text-faint">{children}</p>;
}

export function Chips({ data, labels }: { data: Record<string, number>; labels: Record<string, string> }) {
  const entries = Object.entries(data);
  if (!entries.length) return <p className="mt-1 text-[13px] font-semibold text-faint">없음</p>;
  return (
    <p className="mt-1 flex flex-wrap gap-1.5">
      {entries.map(([k, n]) => (
        <span key={k} className="rounded-lg bg-snow px-2 py-1 text-[13px] font-bold">
          {labels[k] ?? k} <span className="font-round font-black">{n}</span>
        </span>
      ))}
    </p>
  );
}

/** 탭(한눈에 / 회원 / 기능 / 매출 / 운영 / 문의). 탭마다 그 탭의 숫자만 DB에서 센다. 기간은 그대로 넘긴다. 지금 탭은 망고 밑줄(2026-12-03 시안) */
export function Tabs({ tab, range }: { tab: AdminTab; range: AdminRange }) {
  return (
    <nav aria-label="관리자 탭" className="-mb-px flex gap-6 overflow-x-auto">
      {ADMIN_TABS.map((t) => {
        const on = t.id === tab;
        return (
          <Link
            key={t.id}
            href={adminHref(t.id, range)}
            aria-current={on ? "page" : undefined}
            className={`flex min-h-11 shrink-0 items-center border-b-[3px] px-0.5 text-[15px] ${on ? "border-mango font-extrabold text-ink" : "border-transparent font-bold text-sub hover:text-ink"}`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** 빠른 기간 + 날짜 두 칸. 폼은 GET이라 주소(?tab=&from=&to=)만 바뀐다. 보던 탭은 그대로. 고른 기간은 망고 바탕(앱의 고른 상태와 같게) */
export function RangeBar({ tab, range, today }: { tab: AdminTab; range: AdminRange; today: string }) {
  return (
    <section className="flex flex-wrap items-center gap-2" aria-label="기간">
      <nav className="flex flex-wrap gap-2" aria-label="빠른 기간">
        {adminPresets(today).map((p) => {
          const on = p.from === range.from && p.to === range.to;
          return (
            <Link
              key={p.label}
              href={adminHref(tab, p)}
              aria-current={on ? "true" : undefined}
              className={`flex min-h-10 items-center rounded-full border px-4 text-[14px] ${on ? "border-mango bg-mango font-extrabold text-[#1F2340]" : "border-line bg-paper font-bold text-ink hover:border-line-dark"}`}
            >
              {p.label}
            </Link>
          );
        })}
      </nav>
      {/* 빠른 기간을 눌러도 칸이 새 값으로 바뀌게 기간이 바뀌면 다시 그린다 */}
      {/* 좁은 화면에선 날짜 두 칸이 한 줄을 다 쓰고 보기 버튼은 아래 줄로, 아주 좁으면(360px 미만) 날짜도 한 줄에 하나 */}
      <form key={`${range.from}~${range.to}`} action={withBase("/admin")} className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-1.5 max-[359px]:grid-cols-1 sm:ml-auto sm:flex sm:w-auto">
        {tab !== "overview" && <input type="hidden" name="tab" value={tab} />}
        <label htmlFor="range-from" className="sr-only">
          시작일
        </label>
        <input id="range-from" type="date" name="from" defaultValue={range.from} max={today} required className="tile min-h-11 min-w-0 rounded-xl px-2.5 text-[16px] font-bold tabular-nums sm:px-3" />
        <span aria-hidden="true" className="font-bold text-faint max-[359px]:hidden">
          ~
        </span>
        <label htmlFor="range-to" className="sr-only">
          종료일
        </label>
        <input id="range-to" type="date" name="to" defaultValue={range.to} max={today} required className="tile min-h-11 min-w-0 rounded-xl px-2.5 text-[16px] font-bold tabular-nums sm:px-3" />
        <button type="submit" className="btn btn-ink col-span-full min-h-11 shrink-0 px-4 text-[14px]">
          보기
        </button>
      </form>
    </section>
  );
}

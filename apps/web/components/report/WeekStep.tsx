import Link from "next/link";
import { IconBack, IconChevronRight } from "@/components/icons";

/** 리포트 주 넘기기: 기간('12/7 – 12/13')과 이전·다음 주 리포트 주소(없으면 그쪽 화살표를 흐리게) */
export interface WeekNav {
  label: string;
  /** 화면 읽기용 주 이름('12월 둘째 주 리포트') */
  sr: string;
  prev?: string;
  next?: string;
}

/** 이전·다음 주 화살표(32px 둥근 버튼, 눌리는 자리는 ::before로 넓혔다). 갈 곳이 없으면 흐리게. navy: 남색 머리 안(흰 화살표, 2026-12-12 10안). 시안 B2(2026-12-19)에서 44px 누르는 자리·22px 화살표로 */
export function WeekStep({ to, label, dir, navy = false }: { to: string | undefined; label: string; dir: "prev" | "next"; navy?: boolean }) {
  const icon = dir === "prev" ? <IconBack className={navy ? "size-[22px]" : "size-4"} /> : <IconChevronRight className={navy ? "size-[22px]" : "size-4"} />;
  const box = `relative inline-flex shrink-0 items-center justify-center rounded-full no-underline ${navy ? "size-11" : "size-8"}`;
  return to ? (
    <Link href={to} aria-label={label} className={`${box} before:absolute before:-inset-1 before:content-[''] ${navy ? "text-white hover:bg-white/10" : "hover:bg-snow"}`}>
      {icon}
    </Link>
  ) : (
    <span aria-hidden="true" className={`${box} ${navy ? "text-white/30" : "text-faint opacity-50"}`}>
      {icon}
    </span>
  );
}

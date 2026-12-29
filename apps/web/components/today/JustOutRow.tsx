import Link from "next/link";
import { IconChevronRight } from "@/components/icons";
import { CheckMark } from "@/components/today/issue/parts";
import { PremiumBadge } from "@/components/ui/PremiumBadge";
import type { JustOut } from "@/lib/issue-view";

/** 막 나온 일정 결과 한 줄(2026-12-26): 오늘 일정이 결과가 나오면 사라지던 자리. Premium은 결과 한 줄, Free는 나왔다는 것과 왕관. 누르면 리포트의 그 일정 */
export function JustOutRow({ out }: { out: JustOut }) {
  return (
    <Link
      href={`/report?d=${out.start}&e=${out.index}`}
      aria-label={out.short ? `${out.title} 결과, ${out.short}` : `${out.title} 결과 나왔다, 일정에서 보기`}
      className="-mx-[22px] flex items-center gap-2.5 border-b border-line py-3.5 pl-5 pr-3 text-ink no-underline active:bg-snow lg:mx-0 lg:px-7"
    >
      <span className="flex w-[58px] shrink-0 items-center gap-1.5">
        <CheckMark className="size-5" />
        <span className="text-[14px] font-extrabold tracking-[-0.03em] text-mango-deep">결과</span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[13px] font-semibold leading-[1.4] text-sub">{out.title}</span>
        <span className="flex items-center gap-1.5 text-[15.5px] font-extrabold leading-[1.35] tracking-[-0.035em]">
          <span className="truncate">{out.short ?? "결과 나왔다"}</span>
          {!out.short && <PremiumBadge className="[&_svg]:size-4" />}
        </span>
      </span>
      <IconChevronRight className="size-3.5 shrink-0 text-sub [stroke-width:2.6]" />
    </Link>
  );
}

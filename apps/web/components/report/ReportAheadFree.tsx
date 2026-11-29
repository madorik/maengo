import Link from "next/link";
import type { AheadPreview } from "@maengo/core/outlook";
import { kstDate } from "@maengo/core/kst";
import { CalendarDate, dateParts, EventWhen } from "./blocks";
import { ReportSection, VerdictFrame } from "./parts";

// Free가 보는 이번 주 리포트(2026-11-29 사용자: Free한테는 미리 보기 형식으로만, 비용 많이 들이지 않고. 딱 궁금해할 타이틀과 2~3줄을 보여 주고
// Premium 가입해 전체 보기로 이끈다. 미리 보기가 흥미를 못 끌면 할 이유가 없으니 적당히 잘 줘야 한다). 위에서부터:
// 이번 주 한 줄(남색 상자) → 관심사에 가장 닿는 일정 하나(날짜·제목·맛보기 2~3줄은 전부, '결과에 따라'는 빈 줄로 가림) → 나머지 일정은 날짜 칸만(제목은 빈 줄)
// → Premium에서 더 보는 칸과 버튼. 맛보기 일정은 AI 없이 관심사로 고른다(packages/core/src/outlook.ts pickTeaser).
// 가리는 건 화면이지만 내용은 애초에 서버가 보내지 않는다(aheadPreview: 다른 일정의 제목·'결과에 따라' 글은 없다)

/** 가린 글을 짐작하게 하는 빈 줄(글자 없음) */
function Ghost({ widths }: { widths: readonly string[] }) {
  return (
    <span aria-hidden="true" className="flex flex-col gap-2">
      {widths.map((w) => (
        <span key={w} className={`block h-3 rounded-full bg-line ${w}`} />
      ))}
    </span>
  );
}

export function ReportAheadFree({ preview }: { preview: AheadPreview }) {
  const { teaser, rest, locked } = preview;
  const total = rest.length + (teaser ? 1 : 0);
  const today = kstDate();
  return (
    <div className="flex flex-col gap-11">
      <VerdictFrame label="이번 주 한 줄" headline={preview.headline} />

      {teaser && (
        <ReportSection id="ahead-peek" title="이번 주 일정" lead={total > 1 ? `일정 ${total}개 가운데 하나를 먼저 보여 드려요` : "이번 주 일정을 먼저 보여 드려요"}>
          <article className="mt-3.5 rounded-[22px] border border-line px-5 pb-5 pt-5">
            <div className="flex gap-3.5">
              <CalendarDate date={teaser.date} />
              <div className="min-w-0 flex-1">
                <EventWhen date={teaser.date} today={today} tags={teaser.tags} />
                <h3 className="mt-0.5 text-[19px] font-extrabold leading-[1.4] tracking-[-0.04em] text-balance">{teaser.title}</h3>
              </div>
            </div>
            <p className="mt-3 text-[15px] font-medium leading-[1.7] text-ink/80 text-pretty">{teaser.teaser}</p>
            <div className="relative mt-3.5 overflow-hidden rounded-[16px] bg-snow px-4 pb-4 pt-3.5">
              <p className="text-[13px] font-extrabold text-sub">결과에 따라</p>
              <div className="mt-2.5">
                <Ghost widths={["w-full", "w-11/12", "w-3/5"]} />
              </div>
              <p className="mt-3 text-[13px] font-bold">어느 쪽으로 나오면 무엇이 달라지는지는 Premium에서 이어서 읽어요</p>
            </div>
          </article>

          {rest.length > 0 && (
            <ul aria-label="이번 주 다른 일정" className="mt-2">
              {rest.map((date, k) => {
                const at = dateParts(date);
                return (
                  <li key={`${date}-${k}`} className="flex gap-3.5 border-t border-line py-4 first:border-t-0">
                    <CalendarDate date={date} />
                    <span className="sr-only">{`${at.month}월 ${at.day}일 일정, Premium에서 볼 수 있어요`}</span>
                    <span className="min-w-0 flex-1">
                      <EventWhen date={date} today={today} />
                      <span className="mt-2 block">
                        <Ghost widths={["w-4/5", "w-1/2"]} />
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </ReportSection>
      )}

      <section aria-labelledby="ahead-free-cta" className="rounded-[22px] bg-snow px-5 pb-5 pt-[22px]">
        <h2 id="ahead-free-cta" className="text-[19px] font-extrabold leading-[1.45] tracking-[-0.04em]">
          {total > 1 ? `이번 주 일정 ${total}개, 전부는 Premium에서` : "이번 주 리포트 전부는 Premium에서"}
        </h2>
        <p className="mt-1.5 text-[15px] font-medium leading-[1.6] text-ink/80">결과가 어느 쪽이면 무엇이 달라지는지, 알려 주신 관심사에 닿는 일정까지 월요일 아침마다 한 장으로 받아요.</p>
        <ul className="mt-4 flex flex-wrap gap-2">
          {locked.map((l) => (
            <li key={l.label} className="inline-flex h-8 items-center rounded-full bg-paper px-3 text-[13px] font-semibold">
              {l.count ? `${l.label} ${l.count}개` : l.label}
            </li>
          ))}
        </ul>
        <Link href="/premium" className="btn mt-5 w-full">
          Premium으로 이번 주 전부 보기
        </Link>
      </section>
    </div>
  );
}

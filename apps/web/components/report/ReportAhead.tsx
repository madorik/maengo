import Link from "next/link";
import { addDays } from "@maengo/core/kst";
import type { AheadData, Outlook, OutlookEvent } from "@maengo/core/outlook";
import { IconChevronRight } from "@/components/icons";
import { articleToken } from "@/lib/server/share-token";
import { DateBox, dateParts, MarketBlock } from "./blocks";
import { ReportAppHint } from "./ReportAppHint";
import { ReportSection, VerdictFrame } from "./parts";

// 이번 주 리포트 한 편(Premium, 2026-11-29 사용자: '지난 거 봐서 뭐해? 이번 주에 어떤 이슈들이 있을지 미리 알려 주는 거'). 위에서부터:
// ① 이번 주 한 줄(남색 상자) + 관심사별 한 줄 ② 이번 주 일정(날짜 차례, 줄마다 맛보기 글 + '결과에 따라' 상자 + 근거 소식)
// ③ 관심사별로 보면(회원마다 AI가 쓴 것) ④ 지난주 일정, 결과는(지난 리포트에서 미리 본 일정) ⑤ 지난주 시장(ECOS).
// 일정·정리는 모든 회원이 같다(report_outlooks), 관심사별로 보면만 이 회원 것(reports.data.personal). Free는 ReportAheadFree. 맹고-문서/리포트.md

/** 일정 날짜 차례(같은 날이면 중요한 차례) */
const byDate = (events: readonly OutlookEvent[]) => events.map((e, k) => ({ e, k })).sort((a, b) => a.e.date.localeCompare(b.e.date) || a.k - b.k);

/** 근거 소식 링크 줄 */
function NewsLinks({ ids, items }: { ids: number[]; items: Outlook["items"] }) {
  const shown = ids.filter((id) => items[id]);
  if (!shown.length) return null;
  return (
    <ul className="mt-2">
      {shown.map((id) => (
        <li key={id} className="border-t border-line first:border-t-0">
          <Link href={`/article/${articleToken(id)}`} className="flex min-h-11 items-center gap-2 py-2 text-[14px] font-bold no-underline hover:text-mango-deep">
            <span className="min-w-0 flex-1 truncate">{items[id]!.title}</span>
            <IconChevronRight className="size-4 shrink-0 text-faint" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function ReportAhead({ start, data, outlook }: { start: string; data: AheadData; outlook: Outlook }) {
  const { events, items } = outlook;
  const personal = data.personal ?? [];
  return (
    <div className="flex flex-col gap-11">
      <VerdictFrame label="이번 주 한 줄" headline={outlook.headline} lines={personal.length > 0}>
        {personal.length > 0 && (
          <ul aria-label="관심사별 한 줄" className="mt-4">
            {personal.map((p) => (
              <li key={p.about} className="border-t border-white/12 py-[13px]">
                <span className="block text-[16px] font-extrabold leading-[1.35] tracking-[-0.03em]">{p.about}</span>
                <span className="mt-0.5 block text-[14px] font-medium leading-[1.45] text-white/72">{p.title}</span>
              </li>
            ))}
          </ul>
        )}
      </VerdictFrame>

      <ReportSection id="ahead-events" title="이번 주 일정" lead={`${events.length}개를 날짜 차례로, 결과에 따라 달라지는 것까지 정리했어요`}>
        <ol className="mt-2">
          {byDate(events).map(({ e, k }) => {
            const at = dateParts(e.date);
            return (
              <li key={k} className="border-t border-line py-5 first:border-t-0">
                <div className="flex gap-3.5">
                  <DateBox at={at} />
                  <div className="min-w-0 flex-1">
                    <span className="sr-only">{`${at.month}월 ${at.day}일 ${at.weekday}요일`}</span>
                    {e.tags.length > 0 && <p className="text-[12.5px] font-bold text-mango-deep">{e.tags.join(", ")}</p>}
                    <h3 className="mt-0.5 text-[18px] font-extrabold leading-[1.4] tracking-[-0.035em] text-balance">{e.title}</h3>
                  </div>
                </div>
                <p className="mt-3 text-[15px] font-medium leading-[1.7] text-ink/80 text-pretty">{e.teaser}</p>
                {e.detail && (
                  <div className="mt-3 rounded-[16px] bg-snow px-4 py-3.5">
                    <p className="text-[13px] font-extrabold text-sub">결과에 따라</p>
                    <p className="mt-1 text-[15px] font-medium leading-[1.7] text-pretty">{e.detail}</p>
                  </div>
                )}
                <NewsLinks ids={e.ids} items={items} />
              </li>
            );
          })}
        </ol>
      </ReportSection>

      {personal.length > 0 && (
        <ReportSection id="ahead-mine" title="관심사별로 보면" lead="알려 주신 사정과 관심 분야에 닿는 이번 주 일정이에요">
          <ul className="mt-3.5 flex flex-col gap-3">
            {personal.map((p) => (
              <li key={p.about} className="rounded-[22px] border border-line px-5 pb-4 pt-5">
                <span className="inline-flex h-[26px] items-center rounded-full bg-snow px-2.5 text-[12.5px] font-bold">{p.about}</span>
                <h3 className="mt-2.5 text-[19px] font-extrabold leading-[1.45] tracking-[-0.04em] text-balance">{p.title}</h3>
                <p className="mt-2 text-[15px] font-medium leading-[1.7] text-ink/80 text-pretty">{p.text}</p>
                <ul className="mt-3">
                  {p.events.map((k) => {
                    const e = events[k];
                    if (!e) return null;
                    const at = dateParts(e.date);
                    return (
                      <li key={k} className="flex items-center gap-2 border-t border-line py-2.5 text-[14px] font-bold">
                        <span className="shrink-0 tabular-nums text-sub">{`${at.month}월 ${at.day}일(${at.weekday})`}</span>
                        <span className="min-w-0 flex-1 truncate">{e.title}</span>
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ul>
        </ReportSection>
      )}

      {outlook.recap.length > 0 && (
        <ReportSection id="ahead-recap" title="지난주 일정, 결과는" lead="지난 리포트에서 미리 본 일정이 어떻게 됐는지예요">
          <ul className="mt-2">
            {outlook.recap.map((r) => (
              <li key={r.event} className="flex gap-3.5 border-t border-line py-4 first:border-t-0">
                <DateBox at={dateParts(r.date)} />
                <div className="min-w-0 flex-1 pt-0.5">
                  <span className="sr-only">{`${Number(r.date.slice(5, 7))}월 ${Number(r.date.slice(8, 10))}일`}</span>
                  <p className="text-[13.5px] font-semibold text-sub">{r.event}</p>
                  <p className="mt-1 text-[16px] font-bold leading-[1.5] tracking-[-0.02em]">{r.result}</p>
                  <NewsLinks ids={r.ids} items={items} />
                </div>
              </li>
            ))}
          </ul>
        </ReportSection>
      )}

      {!!outlook.markets?.length && <MarketBlock markets={outlook.markets} start={addDays(start, -7)} economy={outlook.economy} />}

      <ReportAppHint />
    </div>
  );
}

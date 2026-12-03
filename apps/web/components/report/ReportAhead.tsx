import Link from "next/link";
import { addDays, kstDate } from "@maengo/core/kst";
import type { AheadData, Outlook, OutlookEvent } from "@maengo/core/outlook";
import { IconChevronRight } from "@/components/icons";
import { articleToken } from "@/lib/server/share-token";
import { CalendarDate, dateParts, EventWhen, MarketBlock } from "./blocks";
import { deepHref, Outcome, ResultNote } from "./Outcome";
import { ReportAppHint } from "./ReportAppHint";
import type { QuizView } from "@/lib/server/quiz";
import { QuizPick } from "./QuizPick";
import { ResultFollowButton } from "./ResultFollowButton";
import { ReportSection, VerdictFrame } from "./parts";

// 이번 주 리포트 한 편(Premium, 2026-11-29 사용자: '지난 거 봐서 뭐해? 이번 주에 어떤 이슈들이 있을지 미리 알려 주는 거'). 위에서부터:
// ① 이번 주 한 줄(남색 상자) + 관심사별 한 줄 ② 이번 주 일정(날짜 차례, 줄마다 맛보기 글 + '결과에 따라' 상자 + 근거 소식)
// ③ 관심사별로 보면(회원마다 AI가 쓴 것) ④ 지난주 일정, 결과는(지난 리포트에서 미리 본 일정) ⑤ 지난주 시장(ECOS).
// 일정·정리는 모든 회원이 같다(report_outlooks), 관심사별로 보면만 이 회원 것(reports.data.personal). Free는 ReportAheadFree. 맹고-문서/리포트.md
// 칸 제목 아래 설명 줄('n개를 날짜 차례로 … 정리했어요' 등)은 뺐다(2026-11-29 사용자: 불필요한 내용은 제거, '정리했어요' 같은 문구는 필요 없어)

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

/** follows: 결과 알림을 걸 수 있는 일정마다 받는지(lib/server/result-follows.ts eventFollowState). 없는 일정은 버튼을 안 그린다 */
export function ReportAhead({ start, data, outlook, follows = {}, quizzes = {} }: { start: string; data: AheadData; outlook: Outlook; follows?: Record<number, boolean>; quizzes?: Record<number, QuizView> }) {
  const { events, items } = outlook;
  const personal = data.personal ?? [];
  const today = kstDate();
  // Premium 혜택 보기(lib/premium-tour.ts)로 오면 이 일정으로 내려 준다: 아직 지나지 않은 첫 일정(없으면 첫 일정)
  const sorted = byDate(events);
  const tourAt = (sorted.find(({ e }) => e.date >= today) ?? sorted[0])?.k;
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

      <ReportSection id="ahead-events" title="이번 주 일정">
        <ol className="mt-2">
          {sorted.map(({ e, k }, n, all) => {
            // 머리 한 주 달력에서 날짜를 누르면 그날 첫 일정으로 온다(WeekStrip)
            const first = n === 0 || all[n - 1]!.e.date !== e.date;
            return (
              <li
                key={k}
                id={first ? `ev-${e.date}` : undefined}
                data-unlock-event={k === tourAt ? "" : undefined}
                className="scroll-mt-20 border-t border-line py-5 first:border-t-0"
              >
                <div className="flex gap-3.5">
                  <CalendarDate date={e.date} />
                  <div className="min-w-0 flex-1">
                    <EventWhen date={e.date} today={today} tags={e.tags} />
                    <h3 className="mt-0.5 text-[18px] font-extrabold leading-[1.4] tracking-[-0.035em] text-balance">{e.title}</h3>
                  </div>
                  {/* 결과 알림(2026-12-01 사용자): 결과가 나오면 바로 알림. 딥리서치가 있는 일정은 처음부터 켜져 있다 */}
                  {k in follows && (
                    <div className="shrink-0 self-start pt-0.5">
                      <ResultFollowButton start={start} index={k} initialOn={follows[k]} premium />
                    </div>
                  )}
                </div>
                {/* 혜택 보기 때는 Free처럼 두 줄에서 전부로 펼쳐진다(globals.css .pu-teaser) */}
                <p className="pu-teaser mt-3 text-[15px] font-medium leading-[1.7] text-ink/80 text-pretty">{e.teaser}</p>
                {/* 결과가 나왔으면(결과 바로 알림, 2026-12-01) */}
                {outlook.results?.[k] && <ResultNote result={outlook.results[k]!} className="mt-4" />}
                {/* 결과 맞히기 O/X(2026-12-02) */}
                {quizzes[k] && <QuizPick start={start} index={k} quiz={quizzes[k]!} className="mt-4" />}
                {/* 주요 일정은 결과에 따라 옆에 딥리서치 링크(2026-12-01) */}
                <Outcome paths={e.paths} watch={e.watch} detail={e.detail} deep={outlook.deep?.[k] ? deepHref(start, k) : undefined} />
                <NewsLinks ids={e.ids} items={items} />
              </li>
            );
          })}
        </ol>
      </ReportSection>

      {personal.length > 0 && (
        <ReportSection id="ahead-mine" title="관심사별로 보면">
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
        <ReportSection id="ahead-recap" title="지난주 일정, 결과는">
          <ul className="mt-2">
            {outlook.recap.map((r) => (
              <li key={r.event} className="flex gap-3.5 border-t border-line py-4 first:border-t-0">
                <CalendarDate date={r.date} />
                <div className="min-w-0 flex-1">
                  <EventWhen date={r.date} rel={r.event} />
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

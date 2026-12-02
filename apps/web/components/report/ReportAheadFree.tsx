import Link from "next/link";
import type { AheadPreview } from "@maengo/core/outlook";
import { addDays, kstDate } from "@maengo/core/kst";
import { followable } from "@maengo/core/result";
import { CalendarDate, EventWhen } from "./blocks";
import { deepHref, OutcomeLocked, OutcomePeek, ResultNote } from "./Outcome";
import { ReportSection, VerdictFrame } from "./parts";
import type { QuizView } from "@/lib/server/quiz";
import { QuizPick } from "./QuizPick";
import { ResultFollowButton } from "./ResultFollowButton";

// Free가 보는 이번 주 리포트(2026-11-29 사용자: Free한테는 미리 보기 형식으로만, 비용 많이 들이지 않고. 딱 궁금해할 타이틀과 2~3줄을 보여 주고
// Premium 가입해 전체 보기로 이끈다. 미리 보기가 흥미를 못 끌면 할 이유가 없으니 적당히 잘 줘야 한다).
// 2026-12-01 사용자: Free도 주요 일정은 다 보여 주자(전엔 관심사에 닿는 일정 하나만), 결과에 따라는 첫 번째 것 2줄 정도만 보여 주고 나머지는 가리자. 위에서부터:
// 이번 주 한 줄(남색 상자) → 이번 주 일정 전부(Premium과 같은 날짜 차례, 날짜·제목은 전부, 2~3줄은 두 줄까지만 흐리게)
//   '결과에 따라'는 결과 글이 있는 첫 일정만 첫 갈래 두 줄쯤(OutcomePeek), 나머지는 왕관 달린 빈 줄(OutcomeLocked) → Premium에서 더 보는 칸과 버튼.
// 가리는 건 화면이지만 내용은 애초에 서버가 보내지 않는다(aheadPreview: 다른 갈래·다른 일정의 결과 글, 이어 읽는 글은 없다). AI 없이 만든다

export function ReportAheadFree({ preview, quizzes = {} }: { preview: AheadPreview; quizzes?: Record<number, QuizView> }) {
  const { events, locked } = preview;
  const today = kstDate();
  // 결과 알림(2026-12-01): Free는 왕관 버튼, 누르면 Premium 안내(바로 알림은 Premium만)
  const now = new Date();
  const hour = (now.getUTCHours() + 9) % 24;
  const yesterday = addDays(today, -1);
  return (
    <div className="flex flex-col gap-11">
      <VerdictFrame label="이번 주 한 줄" headline={preview.headline} />

      {events.length > 0 && (
        <ReportSection id="ahead-events" title="이번 주 일정">
          <ol className="mt-2">
            {events.map((e, n) => {
              // 머리 한 주 달력에서 날짜를 누르면 그날 첫 일정으로 온다(WeekStrip)
              const first = n === 0 || events[n - 1]!.date !== e.date;
              return (
                <li key={`${e.date}-${n}`} id={first ? `ev-${e.date}` : undefined} className="scroll-mt-20 border-t border-line py-5 first:border-t-0">
                  <div className="flex gap-3.5">
                    <CalendarDate date={e.date} />
                    <div className="min-w-0 flex-1">
                      <EventWhen date={e.date} today={today} tags={e.tags} />
                      <h3 className="mt-0.5 text-[18px] font-extrabold leading-[1.4] tracking-[-0.035em] text-balance">{e.title}</h3>
                    </div>
                    {followable(e, !!e.result, today, hour, yesterday) && (
                      <div className="shrink-0 self-start pt-0.5">
                        <ResultFollowButton start={preview.start} index={-1} premium={false} />
                      </div>
                    )}
                  </div>
                  {/* 2~3줄은 두 줄까지만, 둘째 줄은 흐리게(서버도 앞부분만 보낸다. 2026-12-01 사용자: 일정 전체 정보가 나오네, 이것도 2줄까지만) */}
                  <p className="mt-3 line-clamp-2 text-[15px] font-medium leading-[1.7] text-ink/80 text-pretty [mask-image:linear-gradient(to_bottom,black_45%,transparent)]">
                    {e.teaser}
                  </p>
                  {e.result && <ResultNote result={e.result} free className="mt-4" />}
                  {/* 결과 맞히기 O/X(2026-12-02): Free도 같다 */}
                  {quizzes[e.index] && <QuizPick start={preview.start} index={e.index} quiz={quizzes[e.index]!} className="mt-4" />}
                  {/* 딥리서치: Free도 세 줄 요약·숫자로 보기까지(2026-12-01 사용자). 결과에 따라 옆 글자 링크 */}
                  {e.peek ? (
                    <OutcomePeek peek={e.peek} count={e.outcomes} watch={e.watch} deep={e.deep !== undefined ? deepHref(preview.start, e.deep) : undefined} />
                  ) : (
                    (e.outcomes > 0 || e.deep !== undefined) && (
                      <OutcomeLocked count={e.outcomes} watch={e.watch} deep={e.deep !== undefined ? deepHref(preview.start, e.deep) : undefined} />
                    )
                  )}
                </li>
              );
            })}
          </ol>
        </ReportSection>
      )}

      <section aria-labelledby="ahead-free-cta" className="rounded-[22px] bg-snow px-5 pb-5 pt-[22px]">
        <h2 id="ahead-free-cta" className="text-[19px] font-extrabold leading-[1.45] tracking-[-0.04em]">
          결과에 따라 달라지는 것까지 Premium에서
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

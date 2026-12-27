import Link from "next/link";
import { asOfLabel, type DeepPreview, type OutlookDeep } from "@maengo/core/deep";
import type { OutlookResult } from "@maengo/core/result";
import { isExpectFigure, shownExpect, shownPrev } from "@maengo/core/expect";
import { ResultFollowButton } from "./ResultFollowButton";
import { eventDateLabel, type OutlookEvent } from "@maengo/core/outlook";
import { kstDate } from "@maengo/core/kst";
import { pressTitle } from "@maengo/core/title";
import { IconChevronRight } from "@/components/icons";
import { CalendarDate, EventWhen } from "./blocks";
import { DeepListen, DeepListenLocked } from "./DeepListen";
import { ExpectLine, GhostLines, Marked, OutcomeList, ResultLocked, ResultNote } from "./Outcome";
import { figureText, keepNumbers } from "@/lib/insight-card";
import { Signed } from "@/components/ui/Signed";
import { DIR_TEXT, figureParts } from "@/lib/issue-view";
import { ReportSection } from "./parts";

// 이번 주 리포트 '딥리서치' 한 편(2026-12-01 사용자: 블로그 예산안 분석 글처럼 '전문 애널리스트가 정리해 주는 방식'으로). 위에서부터:
// 머리(달력·제목·기준 시각) → 시장 예상 한 줄(있으면, 2026-12-09) → 세 줄 요약 → 숫자로 보기 → 쟁점과 양쪽 입장 → 지난 기록 → 결과에 따른 시나리오 → 결과 때 확인할 숫자 → 참고한 기사.
// Premium은 전부(ReportDeep), Free는 세 줄 요약·숫자로 보기·참고한 기사와 가린 칸의 이름(ReportDeepFree, 글은 서버가 보내지 않는다 deepPreview).
// 숫자는 만들 때 읽은 기사 원문에 있는 값만 남는다(core/deep.ts cleanDeep). 글은 모두에게 같다(report_outlooks.data.deep)

function DeepHead({ event, deep }: { event: OutlookEvent; deep: Pick<OutlookDeep, "asOf" | "sources"> }) {
  return (
    <header>
      <p className="text-[13px] font-extrabold text-mango-deep">딥리서치</p>
      <div className="mt-3 flex gap-3.5">
        <CalendarDate date={event.date} />
        <div className="min-w-0 flex-1">
          <EventWhen date={event.date} today={kstDate()} tags={event.tags} />
          <h1 className="mt-0.5 text-[22px] font-extrabold leading-[1.38] tracking-[-0.045em] text-balance">{event.title}</h1>
        </div>
      </div>
      <p className="mt-3 text-[13px] font-semibold text-sub">{`${asOfLabel(deep.asOf)} 기준 · 기사 ${deep.sources.length}건 참고`}</p>
    </header>
  );
}

function Summary({ lines }: { lines: string[] }) {
  return (
    <ReportSection id="deep-summary" title="세 줄 요약">
      <ol className="mt-3 flex flex-col gap-3">
        {lines.map((l, n) => (
          <li key={l} className="flex gap-3">
            <span aria-hidden="true" className="w-4 shrink-0 pt-[1px] text-[16px] font-extrabold tabular-nums text-mango-deep">
              {n + 1}
            </span>
            <p className="min-w-0 flex-1 text-[16px] font-semibold leading-[1.65] tracking-[-0.02em] text-pretty">{l}</p>
          </li>
        ))}
      </ol>
    </ReportSection>
  );
}

function Figures({ figures: all, expect }: { figures: OutlookDeep["figures"]; expect?: string }) {
  // 시장 예상 줄이 위에 있으면 같은 칸('시장 예상', '예상 인상폭')은 뺀다(core/expect isExpectFigure, 일정 카드와 같은 규칙)
  const figures = expect ? all.filter((f) => !isExpectFigure(f.label)) : all;
  if (!figures.length) return null;
  return (
    <ReportSection id="deep-figures" title="숫자로 보기">
      {/* 회색 타일 대신 줄로 나눈 두 칸(2026-12-04 사용자 '회색 카드 쓰지 마', 리포트 일정 칸 숫자와 같은 모양) */}
      <ul className="mt-3 grid grid-cols-2 border-t border-line">
        {/* 칸 수가 홀수면 마지막 칸이 두 열을 다 쓴다(2026-12-06 사용자 '홀수인 경우에도 넓이 조절해서 UI가 깨지지 않게'. 예전엔 빈 칸을 그렸다) */}
        {figures.map((f, i) => {
          // 넓은 칸(홀수 마지막)은 숫자 옆에 설명(2026-12-06 사용자 '수치 옆으로 텍스트 보여지게, 줄 낭비다')
          const wide = figures.length % 2 === 1 && i === figures.length - 1;
          const head = (
            <>
              <p className="text-[13px] font-bold text-sub">{f.label}</p>
              <p className={`mt-1 text-[21px] font-extrabold leading-tight tracking-[-0.04em] tabular-nums text-balance ${DIR_TEXT[figureParts(f.value).dir]}`}>
                <Signed text={keepNumbers(figureText(f.value))} tone="inherit" />
              </p>
            </>
          );
          return (
            <li key={f.label} className={`border-b border-line py-3 ${wide ? "col-span-2" : i % 2 ? "border-l pl-3.5" : "pr-3"}`}>
              {wide ? (
                <div className="flex items-end gap-4">
                  <div className="shrink-0">{head}</div>
                  {f.note && <p className="min-w-0 flex-1 pb-0.5 text-[12.5px] font-semibold leading-[1.45] text-sub text-pretty">{f.note}</p>}
                </div>
              ) : (
                <>
                  {head}
                  {f.note && <p className="mt-1.5 text-[12.5px] font-semibold leading-[1.45] text-sub text-pretty">{f.note}</p>}
                </>
              )}
            </li>
          );
        })}
      </ul>
    </ReportSection>
  );
}

function Sources({ sources }: { sources: OutlookDeep["sources"] }) {
  if (!sources.length) return null;
  return (
    <ReportSection id="deep-sources" title="참고한 기사">
      <ul className="mt-2">
        {sources.map((s) => (
          <li key={s.url} className="border-t border-line first:border-t-0">
            <a href={s.url} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center gap-2 py-2.5 no-underline hover:text-mango-deep">
              <span className="min-w-0 flex-1">
                <span className="block text-[12.5px] font-semibold text-sub">{`${s.outlet} · ${eventDateLabel(s.date)}`}</span>
                <span className="mt-0.5 block text-[14px] font-bold leading-[1.45] text-pretty">{pressTitle(s.title)}</span>
              </span>
              <IconChevronRight className="size-4 shrink-0 text-faint" />
            </a>
          </li>
        ))}
      </ul>
    </ReportSection>
  );
}

function Note() {
  return <p className="text-[12.5px] font-medium leading-[1.6] text-sub">공개된 기사를 읽고 정리한 글이에요. 숫자는 기사에 나온 값만 썼고, 투자 권유가 아니에요.</p>;
}

/** Premium: 전부 */
/** follow: 결과 알림을 받는지(걸 수 있을 때만, 결과가 나왔거나 지난 일정은 undefined) */
export function ReportDeep({
  start,
  index,
  event,
  deep,
  result,
  follow,
}: {
  start: string;
  index: number;
  event: OutlookEvent;
  deep: OutlookDeep;
  result?: OutlookResult;
  follow?: boolean;
}) {
  const expect = shownExpect(event, result);
  return (
    <article className="flex flex-col gap-10">
      <DeepHead event={event} deep={deep} />
      {expect && <ExpectLine value={expect} prev={shownPrev(event, result)} past={!!result} className="-mt-4" />}
      {result && <ResultNote result={result} signal={result.scenario !== null ? deep.scenarios[result.scenario]?.signal : undefined} className="-mt-4" />}
      {follow !== undefined && <FollowRow start={start} index={index} on={follow} premium />}
      {/* 딥리서치 듣기(출근길 3분, 2026-12-01). 대본이 있을 때만 */}
      {!!deep.script?.length && (
        <div className="-mt-4">
          <DeepListen start={start} index={index} />
        </div>
      )}
      <Summary lines={deep.summary} />
      <Figures figures={deep.figures} expect={expect} />

      {deep.issues.length > 0 && (
        <ReportSection id="deep-issues" title="쟁점과 양쪽 입장">
          <div className="mt-1">
            {deep.issues.map((i) => (
              <section key={i.title} aria-label={i.title} className="border-t border-line py-4 first:border-t-0">
                <h3 className="text-[17px] font-extrabold leading-[1.4] tracking-[-0.035em]">{i.title}</h3>
                <dl className="mt-2.5 flex flex-col gap-2.5">
                  {i.sides.map((s) => (
                    <div key={s.who} className="flex gap-3">
                      <dt className="w-[72px] shrink-0 pt-[2px] text-[13.5px] font-extrabold text-sub">{s.who}</dt>
                      <dd className="min-w-0 flex-1 text-[15px] font-medium leading-[1.62] text-ink/80 text-pretty">
                        <Marked text={s.says} mark={i.mark} />
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        </ReportSection>
      )}

      {deep.history && (
        <ReportSection id="deep-history" title="지난 기록">
          <p className="mt-2.5 text-[15px] font-medium leading-[1.7] text-ink/80 text-pretty">{deep.history}</p>
        </ReportSection>
      )}

      {deep.scenarios.length > 0 && (
        <ReportSection id="deep-scenarios" title="결과에 따른 시나리오">
          <OutcomeList paths={deep.scenarios} matched={result?.scenario} />
        </ReportSection>
      )}

      {deep.checks.length > 0 && (
        <ReportSection id="deep-checks" title="결과 때 확인할 숫자">
          <ol className="mt-2">
            {deep.checks.map((c, n) => (
              <li key={c.what} className="flex gap-3 border-t border-line py-3.5 first:border-t-0">
                <span aria-hidden="true" className="w-4 shrink-0 text-[16px] font-extrabold tabular-nums text-mango-deep">
                  {n + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[15.5px] font-extrabold leading-[1.4] tracking-[-0.03em]">{c.what}</p>
                  <p className="mt-1 text-[14px] font-medium leading-[1.55] text-sub text-pretty">{c.why}</p>
                </div>
                {c.now && <p className="shrink-0 pt-[1px] text-right text-[15px] font-extrabold tabular-nums">{c.now}</p>}
              </li>
            ))}
          </ol>
        </ReportSection>
      )}

      <Sources sources={deep.sources} />
      <Note />
    </article>
  );
}

/** Free: 세 줄 요약·숫자로 보기·참고한 기사. 나머지 칸은 이름과 왕관 달린 빈 줄(글은 서버가 보내지 않는다) */
export function ReportDeepFree({ start, event, preview, result, followOpen = false }: { start: string; event: OutlookEvent; preview: DeepPreview; result?: OutlookResult; followOpen?: boolean }) {
  // 시장 예상은 Free에게도(일정 카드·종 '시장 예상은 X였어요. 실제는 Premium에서'와 이어지게, 2026-12-09). 실제 결과는 아래에서 가린다
  const expect = shownExpect(event, result);
  return (
    <article className="flex flex-col gap-10">
      <DeepHead event={event} deep={preview} />
      {expect && <ExpectLine value={expect} prev={shownPrev(event, result)} past={!!result} className="-mt-4" />}
      {/* 결과 글은 Premium(2026-12-05 '프리가 결과를 다 볼 수 있어, 가려 줘'): '결과 · 시각'과 왕관·빈 줄만 */}
      {result && <ResultLocked at={result.at} className="-mt-4" />}
      {followOpen && <FollowRow start={start} index={-1} on={false} premium={false} />}
      {preview.listenMinutes && (
        <div className="-mt-4">
          <DeepListenLocked />
        </div>
      )}
      <Summary lines={preview.summary} />
      <Figures figures={preview.figures} expect={expect} />

      {preview.locked.length > 0 && (
        <section aria-labelledby="deep-locked" className="border-y border-line pb-5 pt-[22px]">
          <h2 id="deep-locked" className="text-[19px] font-extrabold leading-[1.45] tracking-[-0.04em]">
            쟁점과 시나리오까지 Premium에서
          </h2>
          <p className="mt-1.5 text-[15px] font-medium leading-[1.6] text-ink/80">양쪽 입장과 근거, 결과에 따라 달라지는 것, 결과가 나올 때 확인할 숫자까지 볼 수 있어요.</p>
          <ul className="mt-4 flex flex-col gap-5">
            {preview.locked.map((l) => (
              <li key={l.label}>
                <p className="text-[15px] font-extrabold tracking-[-0.03em]">{l.count > 1 ? `${l.label} ${l.count}개` : l.label}</p>
                <GhostLines />
              </li>
            ))}
          </ul>
          <Link href="/premium?from=report_deep" className="btn mt-6 w-full">
            Premium으로 전부 보기
          </Link>
        </section>
      )}

      <Sources sources={preview.sources} />
      <Note />
    </article>
  );
}

/** 결과 알림 한 줄(2026-12-01 사용자 '이번 주 일정 리서치에서도 결과 알림 받기'): Premium은 켜고 끄고, Free는 왕관 버튼(Premium 안내) */
function FollowRow({ start, index, on, premium }: { start: string; index: number; on: boolean; premium: boolean }) {
  return (
    <div className="-mt-4 flex items-center justify-between gap-3 border-y border-line py-2.5">
      <p className="min-w-0 text-[14px] font-semibold leading-snug text-ink/80">{premium ? "결과가 나오면 바로 알림으로 받아요" : "결과가 나오면 바로 알림은 Premium이에요"}</p>
      <ResultFollowButton start={start} index={index} initialOn={on} premium={premium} />
    </div>
  );
}

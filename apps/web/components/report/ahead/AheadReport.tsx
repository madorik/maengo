import Link from "next/link";
import { addDays } from "@maengo/core/kst";
import type { InsightMarket } from "@maengo/core/markets";
import type { AheadData, AheadPreview, Outlook, OutlookEvent, OutlookPath } from "@maengo/core/outlook";
import { followable, type OutlookResult } from "@maengo/core/result";
import { dayName } from "@maengo/core/report";
import { IconCheck, IconChevronRight } from "@/components/icons";
import { PremiumBadge } from "@/components/ui/PremiumBadge";
import { TRIAL_DAYS } from "@/lib/site";
import { CheckMark } from "@/components/today/issue/parts";
import { DIR_TEXT, figureParts } from "@/lib/issue-view";
import { figureText, keepNumbers } from "@/lib/insight-card";
import { nextWeekNumbers, roundLine, sinceCell, weekDays, weekRows, type SinceCell } from "@/lib/report-view";
import type { QuizView } from "@/lib/server/quiz";
import { articleToken } from "@/lib/server/share-token";
import { deepHref, Fuzz, Outcome, OutcomeLocked, OutcomePeek, ResultLocked, ResultNote } from "../Outcome";
import { QuizPick } from "../QuizPick";
import { ReportAppHint } from "../ReportAppHint";
import { ResultFollowButton } from "../ResultFollowButton";
import { Signed } from "@/components/ui/Signed";
import { AheadTabs, type EventPanel } from "./AheadTabs";

/**
 * 이번 주 리포트 한 편(형식: 2026-12-04 시안 report2 '구성은 괜찮은데 디자인이 별로다 → 다시 개선'): 맨 위 남색 '이번 주 한 줄'(한 주 달력: 결과 나온 날 체크·오늘 망고)
 * → 탭 네 개(AheadTabs). Premium은 일정마다 결과에 따라 전부·딥리서치 시나리오와 결과 견주기, Free는 aheadPreview(서버가 추린 것)만.
 * 숫자는 한국은행 ECOS(지난주 마감 → 지금, 서버가 그 자리에서 받는다)와 일정의 볼 숫자·딥리서치 숫자(기사에 나온 값)만 쓴다.
 * 박스·회색 면은 쓰지 않는다(사용자 2026-12-04). 확인할 것·결과는 망고 체크
 */

type Common = {
  start: string;
  today: string;
  /** ECOS 코스피·원·달러·국고채 3년·기준금리(한 달) */
  markets: InsightMarket[];
  /** FRED 미국 지표 발표일(다음 주에 나올 숫자) */
  releases: { id: number; date: string }[];
  quizzes: Record<number, QuizView>;
};

type Ev = Pick<OutlookEvent, "date" | "title" | "teaser" | "watch"> & { k: number };

const monthDay = (date: string) => `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일`;
const slash = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;

/** 줄·고르기 칸 왼쪽 날짜: 숫자 + 요일·'오늘'('11월 월'은 오타처럼 읽혔다, 2026-12-04 점검) */
function dateMap(events: Ev[], today: string) {
  return Object.fromEntries(events.map((e) => [e.date, { day: Number(e.date.slice(8, 10)), sub: e.date === today ? "오늘" : dayName(e.date), today: e.date === today }]));
}

/** 고르기 칸의 짧은 이름: 앞의 '미국'·'11월' 같은 꾸밈을 줄인 제목 */
function shortTitle(title: string): string {
  // 쉼표·가운뎃점 앞 이름만('증안펀드 논의, 코스피 5,000선 …' → '증안펀드 논의'), 앞의 나라·달은 뗀다
  const head = title.split(/,\s|·|…|:/)[0] ?? title;
  const t = head.replace(/^(미국|한국|국내)\s+/, "").replace(/^\d{1,2}월\s+/, "").trim();
  return t.length > 9 ? t.slice(0, 9).trimEnd() : t;
}

/** 아직 지나지 않은 첫 일정(없으면 첫 일정) */
const firstOpen = (events: Ev[], today: string) => ([...events].sort((a, b) => a.date.localeCompare(b.date) || a.k - b.k).find((e) => e.date >= today) ?? events[0])?.k ?? 0;

export function AheadReportPremium({ data, outlook, follows, ...c }: Common & { data: AheadData; outlook: Outlook; follows: Record<number, boolean> }) {
  const events: Ev[] = outlook.events.map((e, k) => ({ ...e, k }));
  const resultOf = (k: number) => outlook.results?.[String(k)];
  const personal = data.personal ?? [];
  const tourAt = firstOpen(events, c.today);
  const sorted = [...events].sort((a, b) => a.date.localeCompare(b.date) || a.k - b.k);
  const panels: EventPanel[] = sorted.map((e) => {
    const full = outlook.events[e.k]!;
    const deep = outlook.deep?.[String(e.k)];
    const result = resultOf(e.k);
    const d = dateMap([e], c.today)[e.date]!;
    return {
      k: e.k,
      day: d.day,
      sub: d.sub.replace(/^\d+월 /, ""),
      today: d.today,
      short: shortTitle(e.title),
      done: !!result,
      panel: (
        <article data-unlock-event={e.k === tourAt ? "" : undefined} className="scroll-mt-20 pt-4">
          <EventHead e={e} today={c.today} bell={e.k in follows ? <ResultFollowButton start={c.start} index={e.k} initialOn={follows[e.k]} premium /> : null} />
          {/* 혜택 보기 때는 Free처럼 두 줄에서 전부로 펼쳐진다(globals.css .pu-teaser) */}
          <p className="pu-teaser mt-2.5 break-keep text-[15px] font-medium leading-[1.7] text-ink/80 text-pretty">{e.teaser}</p>
          <Figures list={deep?.figures?.length ? deep.figures : e.watch?.value ? [{ label: e.watch.label || "볼 숫자", value: e.watch.value, note: "" }] : []} />
          {result && <ResultNote result={result} className="mt-4" />}
          {c.quizzes[e.k] && <QuizPick start={c.start} index={e.k} quiz={c.quizzes[e.k]!} className="mt-4" />}
          <Outcome paths={full.paths} watch={full.watch} detail={full.detail} deep={deep ? deepHref(c.start, e.k) : undefined} />
          <NewsLinks ids={full.ids} items={outlook.items} />
        </article>
      ),
    };
  });
  return (
    <>
      <WeekHead start={c.start} today={c.today} headline={outlook.headline} events={events} hasResult={(k) => !!resultOf(k)} />
      <AheadTabs
        weekTop={<KospiSince markets={c.markets} start={c.start} />}
        weekBottom={personal.length > 0 ? <Personal list={personal} events={outlook.events} /> : undefined}
        rows={weekRows(events, c.today, resultOf)}
        rowDate={dateMap(events, c.today)}
        events={panels}
        firstEvent={tourAt}
        numbers={<NumbersPanel {...c} events={events} />}
        results={
          <ResultsPanel
            today={c.today}
            events={sorted}
            resultOf={resultOf}
            scenarioOf={(k, r) => (r.scenario !== null ? outlook.deep?.[String(k)]?.scenarios?.[r.scenario] : undefined)}
            recap={outlook.recap}
          />
        }
      />
      <div className="mt-11">
        <ReportAppHint />
      </div>
    </>
  );
}

export function AheadReportFree({ preview, firstSub = false, ...c }: Common & { preview: AheadPreview; firstSub?: boolean }) {
  const events: (Ev & AheadPreview["events"][number])[] = preview.events.map((e) => ({ ...e, k: e.index }));
  const resultOf = (k: number) => events.find((e) => e.k === k)?.result;
  const now = new Date();
  const hour = (now.getUTCHours() + 9) % 24;
  const yesterday = addDays(c.today, -1);
  const panels: EventPanel[] = events.map((e) => {
    const d = dateMap([e], c.today)[e.date]!;
    const deep = e.deep !== undefined ? deepHref(preview.start, e.deep) : undefined;
    return {
      k: e.k,
      day: d.day,
      sub: d.sub.replace(/^\d+월 /, ""),
      today: d.today,
      short: shortTitle(e.title),
      done: !!e.result,
      panel: (
        <article className="pt-4">
          <EventHead e={e} today={c.today} bell={followable(e, !!e.result, c.today, hour, yesterday) ? <ResultFollowButton start={preview.start} index={-1} premium={false} /> : null} />
          {/* 2~3줄은 두 줄까지만, 둘째 줄은 흐리게(서버도 앞부분만 보낸다) */}
          <p className="mt-2.5 line-clamp-2 break-keep text-[15px] font-medium leading-[1.7] text-ink/80 text-pretty [mask-image:linear-gradient(to_bottom,black_45%,transparent)]">{e.teaser}</p>
          <Figures list={e.watch?.value ? [{ label: e.watch.label || "볼 숫자", value: e.watch.value, note: "" }] : []} />
          {/* 결과 글은 Premium(2026-12-05 '프리가 결과를 다 볼 수 있어, 가려 줘'): '결과 · 시각'과 왕관·빈 줄만 */}
          {e.result && <ResultLocked at={e.result.at} className="mt-4" />}
          {c.quizzes[e.k] && <QuizPick start={preview.start} index={e.k} quiz={c.quizzes[e.k]!} className="mt-4" />}
          {e.peek ? (
            <OutcomePeek peek={e.peek} count={e.outcomes} watch={e.watch} deep={deep} />
          ) : (
            (e.outcomes > 0 || deep) && <OutcomeLocked count={e.outcomes} watch={e.watch} deep={deep} />
          )}
          <FreeMore locked={preview.locked} />
        </article>
      ),
    };
  });
  return (
    <>
      <WeekHead start={c.start} today={c.today} headline={preview.headline} events={events} hasResult={(k) => !!resultOf(k)} />
      <AheadTabs
        weekTop={<KospiSince markets={c.markets} start={c.start} />}
        rows={weekRows(events, c.today, resultOf, true)}
        rowDate={dateMap(events, c.today)}
        events={panels}
        // Free는 맛보기(결과에 따라 앞부분)가 보이는 일정을 먼저 연다(2026-12-04 점검: 잠긴 일정이 먼저 열려 첫 화면이 빈 줄뿐이었다)
        // 날짜와 상관없이(맛보기는 보통 지난 월요일 일정이라 날짜 조건이면 화~일엔 늘 잠긴 일정이 열렸다, 2026-12-04 리뷰)
        firstEvent={events.find((e) => e.peek)?.k ?? firstOpen(events, c.today)}
        // 수치로 보면·결과 기록은 은근히 가린다(2026-12-05 사용자 '프리가 수치랑 결과를 다 볼 수 있어, 가려 줘' → 같은 날 '너무 다 막아 뒀잖아, 은근히 가리라고,
        // 대략적으로 어떻게 표시되는지 정도는 보여 줘야', '탭에 왕관 아이콘은 빼고'): Premium과 같은 모양에 첫 칸·첫 줄만 보이고 나머지 값은 흐린 가짜 글(진짜 값은 서버가 보내지 않는다)
        numbers={<NumbersPanel {...c} events={events} free firstSub={firstSub} />}
        results={<ResultsPanel today={c.today} events={events} resultOf={resultOf} free firstSub={firstSub} />}
      />
      <div className="mt-11">
        <ReportAppHint />
      </div>
    </>
  );
}

/**
 * 맨 위 남색 '이번 주 한 줄'(시안 RptB1): 이름표·날짜 범위 → 한 줄 → 한 주 달력(지난날은 흐리게, 오늘은 망고 동그라미, 결과 나온 날은 망고 체크, 일정 있는 날은 점)
 * → '결과 나옴 n · 남은 일정 n'. 남색은 밝기 설정과 상관없이 같다(글자는 흰색으로 직접)
 */
function WeekHead({ start, today, headline, events, hasResult }: { start: string; today: string; headline: string; events: Ev[]; hasResult: (k: number) => boolean }) {
  const days = weekDays(start, today, events, hasResult);
  const done = events.filter((e) => hasResult(e.k)).length;
  const left = events.filter((e) => !hasResult(e.k) && e.date >= today).length;
  return (
    <section aria-labelledby="report-sum" data-tour="report-week" className="mt-3 rounded-3xl bg-[#1F2340] px-5 pb-3.5 pt-[18px] text-white [--color-focus:#FFC23D]">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-[13px] font-extrabold text-[#FFC23D]">이번 주 한 줄</p>
        <p className="text-[12.5px] font-bold tabular-nums text-white/60">
          {monthDay(start)} – {monthDay(addDays(start, 6))}
        </p>
      </div>
      <h2 id="report-sum" className="mt-2 break-keep text-[22px] font-extrabold leading-[1.42] tracking-[-0.045em] text-balance">
        {headline}
      </h2>
      <ol aria-label="이번 주 달력" className="-mx-1.5 mt-4 grid grid-cols-7">
        {days.map((d) => (
          <li key={d.date} className="flex flex-col items-center">
            <span className={`text-[12px] font-bold ${d.today ? "text-[#FFC23D]" : "text-white/70"}`}>{d.name}</span>
            <span
              aria-current={d.today ? "date" : undefined}
              className={`mt-1 flex size-[34px] items-center justify-center rounded-full text-[16px] font-extrabold tabular-nums ${d.today ? "bg-[#FFC23D] text-[#1F2340]" : d.past ? "text-white/42" : "text-white/92"}`}
            >
              {d.day}
            </span>
            <span aria-hidden="true" className="mt-1 flex h-3.5 items-center justify-center">
              {d.mark === "done" ? (
                <IconCheck className="size-3 text-[#FFC23D] [stroke-width:3.2]" />
              ) : d.mark === "event" ? (
                <i className={`block size-1.5 rounded-full bg-[#FFC23D] ${d.today ? "shadow-[0_0_0_3px_rgba(255,194,61,0.3)]" : "opacity-70"}`} />
              ) : null}
            </span>
            {d.mark !== "none" && <span className="sr-only">{d.mark === "done" ? "결과 나옴" : "일정 있음"}</span>}
          </li>
        ))}
      </ol>
      {(done > 0 || left > 0) && (
        <p className="mt-1.5 flex gap-3.5 text-[12px] font-bold text-white/72">
          {done > 0 && (
            <span className="flex items-center gap-1.5">
              <IconCheck className="size-[11px] text-[#FFC23D] [stroke-width:3.2]" />
              결과 나옴 {done}
            </span>
          )}
          {left > 0 && (
            <span className="flex items-center gap-1.5">
              <i aria-hidden="true" className="block size-1.5 rounded-full bg-[#FFC23D]" />
              남은 일정 {left}
            </span>
          )}
        </p>
      )}
    </section>
  );
}

/** 코스피, 지난주 마감부터(시안 RptB1): 오른쪽 위 지금 값과 등락, 꺾은선 아래 옅은 면, 천 단위 선을 지나면 점선과 '5,000선' */
function KospiSince({ markets, start }: { markets: InsightMarket[]; start: string }) {
  const m = markets.find((x) => x.key === "kospi");
  const cell = m && sinceCell(m, start);
  if (!cell || cell.spark.length < 2) return null;
  const W = 350;
  const H = 76;
  const top = 6;
  const bottom = 58;
  const line = roundLine(cell.spark);
  const vals = line ? [...cell.spark, line] : cell.spark;
  const min = Math.min(...vals);
  const span = Math.max(...vals) - min || 1;
  const x = (i: number) => 6 + (i * (W - 12)) / (cell.spark.length - 1);
  const y = (v: number) => top + (1 - (v - min) / span) * (bottom - top);
  const d = `M${cell.spark.map((v, i) => `${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" L")}`;
  const stroke = cell.dir === "down" ? "var(--color-fall)" : "var(--color-rise)";
  return (
    <section aria-labelledby="ahead-kospi">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="ahead-kospi" className="text-[15.5px] font-extrabold tracking-[-0.03em]">
          코스피, 지난주 마감부터
        </h2>
        <p className="text-[15px] font-extrabold tabular-nums">
          {cell.value} <span className={`text-[13.5px] ${DIR_TEXT[cell.dir]}`}>
            <Signed text={cell.move} tone="inherit" />
          </span>
        </p>
      </div>
      <svg role="img" aria-label={`지난주 마감 ${cell.from}에서 ${monthDay(cell.asOf)} ${cell.value}${line ? `, ${line.toLocaleString("ko-KR")}선을 지났어요` : ""}`} viewBox={`0 0 ${W} ${H}`} className="mt-1.5 block h-auto w-full">
        <path d={`${d} L${x(cell.spark.length - 1).toFixed(1)} ${bottom} L6 ${bottom} Z`} fill={stroke} opacity="0.1" />
        {line !== null && (
          <>
            <line x1="6" y1={y(line)} x2={W - 6} y2={y(line)} stroke="var(--color-line-dark)" strokeDasharray="4 4" />
            {/* 왼쪽 끝은 지난주 마감 점과 겹치기 쉬워 오른쪽 끝에 단다 */}
            <text x={W - 8} y={y(line) - 5} fontSize="13" fontWeight="700" fill="var(--color-sub)" textAnchor="end">
              {line.toLocaleString("ko-KR")}선
            </text>
          </>
        )}
        <path d={d} fill="none" stroke={stroke} strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={x(0)} cy={y(cell.spark[0]!)} r="3.5" fill="var(--color-paper)" stroke={stroke} strokeWidth="2" />
        <circle cx={x(cell.spark.length - 1)} cy={y(cell.spark.at(-1)!)} r="4.5" fill={stroke} />
        <text x="6" y={H - 2} fontSize="13" fontWeight="600" fill="var(--color-sub)">
          지난주 {cell.from}
        </text>
        <text x={W - 6} y={H - 2} fontSize="13" fontWeight="600" fill="var(--color-sub)" textAnchor="end">
          {monthDay(cell.asOf)}
        </text>
      </svg>
    </section>
  );
}

/** 일정 머리: 제목 + 언제(오늘이면 망고) + 결과 알림 종 */
function EventHead({ e, today, bell }: { e: Pick<OutlookEvent, "date" | "title">; today: string; bell: React.ReactNode }) {
  const when = e.date === today ? "오늘 발표" : e.date < today ? `${monthDay(e.date)}(${dayName(e.date)}) 지난 일정` : `${monthDay(e.date)}(${dayName(e.date)})`;
  return (
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0">
        <h2 className="break-keep text-[20px] font-extrabold leading-[1.35] tracking-[-0.04em] text-balance">{e.title}</h2>
        <p className={`mt-0.5 text-[13.5px] font-extrabold ${e.date === today ? "text-mango-deep" : "text-sub"}`}>{when}</p>
      </div>
      {bell && <div className="-mr-2.5 -mt-1 shrink-0">{bell}</div>}
    </div>
  );
}

/**
 * 숫자 칸(시안 RptB2): 큰 값 + 무엇의 숫자인지, 칸 사이는 세로 선. 셋까지.
 * 2026-12-05 '텍스트 겹침': 긴 값('8만 8,000~9만 3,000명')이 옆 칸으로 넘쳤다 → 범위는 '~' 뒤에서 줄바꿈(keepNumbers),
 * 세 칸 중 하나라도 길면 글자를 조금 줄이고, 그래도 안 들어가면 칸 안에서 꺾는다(옆 칸 위로는 절대 넘치지 않게)
 */
function Figures({ list }: { list: { label: string; value: string; note: string }[] }) {
  const shown = list.slice(0, 3);
  if (!shown.length) return null;
  const long = shown.length === 3 && shown.some((f) => figureText(f.value).length > 8);
  return (
    <div className="mt-3.5 grid border-y border-line" style={{ gridTemplateColumns: `repeat(${shown.length}, minmax(0, 1fr))` }}>
      {shown.map((f, i) => (
        <div key={`${f.label}${f.value}`} className={`min-w-0 py-2.5 ${i ? "border-l border-line pl-3" : ""} pr-2`}>
          <b className={`block break-keep [overflow-wrap:anywhere] ${long ? "text-[16px]" : "text-[18px]"} font-extrabold leading-[1.3] tracking-[-0.03em] tabular-nums ${DIR_TEXT[figureParts(f.value).dir]}`}>
            <Signed text={keepNumbers(figureText(f.value))} tone="inherit" />
          </b>
          <span className="mt-0.5 block break-keep text-[12px] font-semibold leading-[1.4] text-sub">{f.label}</span>
        </div>
      ))}
    </div>
  );
}

/** 근거 소식 링크 줄 */
function NewsLinks({ ids, items }: { ids: number[]; items: Outlook["items"] }) {
  const shown = ids.filter((id) => items[id]);
  if (!shown.length) return null;
  return (
    <ul className="mt-4 border-b border-line">
      {shown.map((id) => (
        <li key={id} className="border-t border-line">
          <Link href={`/article/${articleToken(id)}`} className="flex min-h-11 items-center gap-2 py-2 text-[14px] font-bold no-underline hover:text-mango-deep">
            <span className="min-w-0 flex-1 truncate">{items[id]!.title}</span>
            <IconChevronRight className="size-4 shrink-0 text-faint" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** 관심사별로 보면(Premium, 회원마다 AI가 쓴 것): 상자 없이 선으로 나눈다 */
function Personal({ list, events }: { list: NonNullable<AheadData["personal"]>; events: OutlookEvent[] }) {
  return (
    <section aria-labelledby="ahead-mine" className="mt-7">
      <h2 id="ahead-mine" className="text-[15.5px] font-extrabold tracking-[-0.03em]">
        관심사별로 보면
      </h2>
      <ul className="mt-1 border-b border-line">
        {list.map((p) => (
          <li key={p.about} className="border-t border-line py-3.5 first:border-t-0">
            <p className="text-[13px] font-extrabold text-mango-deep">{p.about}</p>
            <h3 className="mt-1 break-keep text-[16.5px] font-extrabold leading-[1.45] tracking-[-0.03em] text-balance">{p.title}</h3>
            <p className="mt-1 break-keep text-[14.5px] font-medium leading-[1.65] text-ink/80">{p.text}</p>
            {p.events.length > 0 && (
              <p className="mt-1.5 break-keep text-[12.5px] font-bold text-sub">
                {p.events
                  .map((k) => events[k])
                  .filter((e): e is OutlookEvent => !!e)
                  .map((e) => `${slash(e.date)} ${e.title}`)
                  .join(", ")}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** 탭 안 소제목 줄 */
function SubHead({ title, note, className = "" }: { title: string; note?: string; className?: string }) {
  return (
    <p className={`flex items-baseline justify-between gap-3 ${className}`}>
      <b className="text-[15px] font-extrabold tracking-[-0.02em]">{title}</b>
      {note && <span className="truncate text-[12px] font-semibold text-sub">{note}</span>}
    </p>
  );
}

/**
 * 수치로 보면(시안 RptB3): 지난주 마감 → 지금(ECOS 칸 넷, 줄로만 나눈다) → 일정마다 볼 숫자(일정의 볼 숫자) → 다음 주에 나올 숫자(FOMC·금통위·미국 지표 발표일).
 * 그 주 ECOS 값이 아직 없으면(월요일 아침) 칸을 빼고, 다 비면 안내 한 줄
 */
/** Free 수치 칸의 흐린 가짜 값(지표마다 비슷한 모양) */
const FAKE_VALUE: Record<string, string> = { kospi: "5,000.00", usdkrw: "1,300.0원", ktb3y: "3.00%", base: "3.00%" };

/**
 * Free 탭 끝 버튼: 결제하고 싶어지는 말로(2026-12-05 사용자 '구독하고 무제한 보기 이런 식으로 결제하고 싶어지는 문구로 버튼 만들어 줘').
 * 처음 구독하는 사람에게는 무료 체험 한 줄(결제 페이지 PremiumBuy firstSub와 같은 판단)
 */
function FreeAll({ what, firstSub }: { what: "수치" | "결과"; firstSub: boolean }) {
  return (
    <div className="mt-6">
      <Link href="/premium" className="btn w-full gap-1.5 no-underline">
        <PremiumBadge className="[&_svg]:size-[18px]" />
        Premium 구독하고 {what} 전부 보기
      </Link>
      {firstSub && <p className="mt-2 text-center text-[13px] font-semibold text-sub">처음 구독하면 {TRIAL_DAYS}일 무료로 써 볼 수 있어요</p>}
    </div>
  );
}

function NumbersPanel({ start, today, markets, releases, events, free = false, firstSub = false }: Common & { events: Ev[]; free?: boolean; firstSub?: boolean }) {
  const cells = (["kospi", "usdkrw", "ktb3y", "base"] as const).map((k) => markets.find((m) => m.key === k)).flatMap((m) => (m ? [sinceCell(m, start)] : [])).filter((c): c is SinceCell => !!c);
  const watched = [...events].filter((e) => e.watch?.value).sort((a, b) => a.date.localeCompare(b.date));
  const next = nextWeekNumbers(start, today, releases);
  const asOf = cells.map((c) => c.asOf).sort().at(-1);
  return (
    <>
      {cells.length > 0 && (
        <section>
          <SubHead title="지난주 마감 → 지금" note={asOf ? `한국은행 ECOS, ${monthDay(asOf)}` : undefined} />
          <div className="mt-1.5 grid grid-cols-2 border-b border-line">
            {cells.map((c, i) => {
              // 칸이 홀수면 마지막 칸이 두 열을 다 쓰고, 숫자 옆에 변동·기준을 둔다(2026-12-06 사용자 '홀수인 경우에도 넓이 조절해서', '수치 옆으로 텍스트 보여지게')
              const wide = cells.length % 2 === 1 && i === cells.length - 1;
              return (
              <div key={c.key} className={`border-t border-line py-3 ${wide ? "col-span-2" : i % 2 ? "border-l pl-3.5" : "pr-3"}`}>
                {/* 이름 옆 작은 흐름선은 뺐다 — 읽히지 않는 장식(2026-12-04 사용자 '이런 실지렁이 같은 건 뭐야 ㅡㅡ') */}
                <span className="block text-[12.5px] font-bold text-sub">{c.name}</span>
                {free && i > 0 ? (
                  // Free: 첫 칸(코스피)만 보이고 나머지는 같은 자리에 흐린 가짜 값
                  <div className={wide ? "flex flex-wrap items-baseline gap-x-3" : undefined}>
                    <b className="mt-0.5 block text-[22px] font-extrabold tracking-[-0.04em] tabular-nums">
                      <Fuzz fake={FAKE_VALUE[c.key] ?? "0.00"} />
                    </b>
                    <span className="mt-px block text-[12.5px] font-bold tabular-nums text-sub">
                      <Fuzz fake="+0.00 0,000에서" />
                    </span>
                  </div>
                ) : (
                  <div className={wide ? "flex flex-wrap items-baseline gap-x-3" : undefined}>
                    <b className="mt-0.5 block text-[22px] font-extrabold tracking-[-0.04em] tabular-nums">{c.value}</b>
                    <span className={`mt-px block text-[12.5px] font-bold tabular-nums ${c.dir === "flat" ? "text-sub" : DIR_TEXT[c.dir]}`}>
                      {c.dir === "flat" ? c.note : (
                        <>
                          <Signed text={c.move} tone="inherit" /> <em className="not-italic text-sub">{c.note}</em>
                        </>
                      )}
                    </span>
                  </div>
                )}
              </div>
              );
            })}
          </div>
        </section>
      )}
      {watched.length > 0 && (
        <section className={cells.length ? "mt-6" : ""}>
          <SubHead title="일정마다 볼 숫자" note="기사에 나온 예상·기준" />
          <ul className="mt-1.5 border-b border-line">
            {watched.map((e, j) => (
              <li key={e.k} className="grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3 border-t border-line py-2.5">
                <span className="text-[12.5px] font-bold tabular-nums text-sub">{slash(e.date)}</span>
                <span className="min-w-0">
                  <span className="block break-keep text-[14.5px] font-extrabold leading-[1.35]">{e.title}</span>
                  {e.watch!.label && <span className="block text-[12px] font-semibold text-sub">{e.watch!.label}</span>}
                </span>
                {/* 증감이면 부호와 숫자를 같이 빨강·파랑(흰 바탕 어디서나 같게, 2026-12-04 사용자 '흰 바탕에서도 다 똑같이 통일해') */}
                {free && j > 0 ? (
                  <b className="text-right text-[16px] font-extrabold tracking-[-0.03em] tabular-nums">
                    <Fuzz fake="0.0%" />
                  </b>
                ) : (
                  <b className={`text-right text-[16px] font-extrabold tracking-[-0.03em] tabular-nums ${DIR_TEXT[figureParts(e.watch!.value).dir]}`}>
                    <Signed text={keepNumbers(figureText(e.watch!.value))} tone="inherit" />
                  </b>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {next.length > 0 && (
        <section className={cells.length || watched.length ? "mt-6" : ""}>
          <SubHead title="다음 주에 나올 숫자" note={`${monthDay(addDays(start, 7))} – ${monthDay(addDays(start, 13))}`} />
          <ul className="mt-1.5 border-b border-line">
            {next.map((n) => (
              <li key={`${n.date}${n.label}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-t border-line py-2.5">
                <span className="text-[14.5px] font-extrabold">{n.label}</span>
                <span className="text-[13px] font-bold tabular-nums text-mango-deep">{free ? <Fuzz fake="12월 00일" /> : n.when}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!cells.length && !watched.length && !next.length && <p className="py-6 text-center text-[14px] font-medium text-sub">아직 이번 주 숫자가 나오지 않았어요.</p>}
      {free && (cells.length > 0 || watched.length > 0 || next.length > 0) && <FreeAll what="수치" firstSub={firstSub} />}
    </>
  );
}

/**
 * 결과 기록(시안 RptB4): 'n/m 결과 나옴' → 결과가 나온 일정마다 월요일에 본 갈래(딥리서치 시나리오 가운데 맞은 것, Premium)와 결과(망고 체크)
 * → 아직 결과를 기다리는 일정(오늘·지난 일정) → 지난주 일정 결과(recap)
 */
function ResultsPanel({
  today,
  events,
  resultOf,
  scenarioOf,
  recap = [],
  free = false,
  firstSub = false,
}: {
  today: string;
  events: Ev[];
  resultOf: (k: number) => Pick<OutlookResult, "headline" | "meaning"> | undefined;
  scenarioOf?: (k: number, r: OutlookResult) => OutlookPath | undefined;
  recap?: Outlook["recap"];
  /** Free: 첫 결과의 한 줄만 흐려지며 보이고, 나머지 결과 글은 같은 자리에 흐린 가짜 글 */
  free?: boolean;
  /** Free 중 처음 구독하는 사람(끝 버튼 아래 무료 체험 한 줄) */
  firstSub?: boolean;
}) {
  const sorted = [...events].sort((a, b) => a.date.localeCompare(b.date) || a.k - b.k);
  const due = sorted.filter((e) => e.date <= today);
  const done = sorted.filter((e) => resultOf(e.k));
  const waiting = sorted.filter((e) => !resultOf(e.k) && e.date <= today);
  return (
    <>
      <p className="flex items-baseline gap-2 pb-3">
        <span className="text-[40px] font-extrabold leading-none tracking-[-0.05em] tabular-nums">
          {done.length}
          <span className="text-ink/30">/{Math.max(due.length, done.length)}</span>
        </span>
        <span className="text-[15px] font-extrabold">결과 나옴</span>
      </p>
      {done.map((e, j) => {
        const r = resultOf(e.k)!;
        const seen = scenarioOf?.(e.k, r as OutlookResult);
        return (
          <section key={e.k} aria-label={`${e.title} 결과`} className="border-t border-line py-4">
            {/* 날짜는 왼쪽 열로(제목 둘째 줄이 날짜 밑으로 감기지 않게, 2026-12-04 점검) */}
            <p className="grid grid-cols-[40px_minmax(0,1fr)] gap-2">
              <em className="pt-[3px] text-[12.5px] font-bold not-italic text-mango-deep tabular-nums">{slash(e.date)}</em>
              <b className="break-keep text-[17px] font-extrabold tracking-[-0.035em] text-pretty">{e.title}</b>
            </p>
            <div className="mt-2.5 grid grid-cols-[22px_minmax(0,1fr)] gap-x-2.5 gap-y-2.5">
              {seen && (
                <>
                  <span aria-hidden="true" className="mt-[3px] size-4 rounded-full border-2 border-mango" />
                  <div>
                    <span className="block text-[12px] font-extrabold text-sub">월요일에 본 갈래</span>
                    <p className="mt-0.5 break-keep text-[14.5px] leading-[1.6] text-ink/85">
                      {seen.when && (
                        <span className="outcome-mark font-extrabold text-ink" data-signal={seen.signal}>
                          {seen.when}
                        </span>
                      )}{" "}
                      {seen.then}
                    </p>
                  </div>
                </>
              )}
              <CheckMark className="mt-px size-[22px]" />
              <div>
                <span className="block text-[12px] font-extrabold text-mango-deep">결과</span>
                {free ? (
                  <>
                    {/* 첫 결과는 한 줄만 흐려지며 보이고(맛보기와 같이), 뜻과 나머지 결과는 흐린 가짜 글 */}
                    <p className="mt-0.5 break-keep text-[15.5px] font-bold leading-[1.55] tabular-nums">
                      {j === 0 ? (
                        <span className="line-clamp-1 [mask-image:linear-gradient(to_right,black_55%,transparent)]">{keepNumbers(r.headline)}</span>
                      ) : (
                        <Fuzz fake="발표된 수치가 예상과 어떻게 달랐는지 정리한 한 줄" />
                      )}
                    </p>
                    <p className="mt-1 break-keep text-[13.5px] font-medium leading-[1.6] text-sub">
                      <Fuzz fake="그래서 무엇이 달라지는지, 이번 주 시장에 주는 뜻을 풀어 드려요." />
                    </p>
                  </>
                ) : (
                  <>
                    <p className="mt-0.5 break-keep text-[15.5px] font-bold leading-[1.55] tabular-nums">{keepNumbers(r.headline)}</p>
                    {r.meaning && <p className="mt-1 break-keep text-[13.5px] font-medium leading-[1.6] text-sub">{keepNumbers(r.meaning)}</p>}
                  </>
                )}
              </div>
            </div>
          </section>
        );
      })}
      {waiting.map((e) => (
        <section key={e.k} aria-label={e.title} className="flex items-center justify-between gap-2 border-t border-line py-3.5">
          <span className="grid min-w-0 grid-cols-[40px_minmax(0,1fr)] gap-2">
            <em className="pt-[3px] text-[12.5px] font-bold not-italic text-mango-deep tabular-nums">{slash(e.date)}</em>
            <span className="min-w-0">
              <b className="block break-keep text-[16px] font-extrabold tracking-[-0.03em] text-pretty">{e.title}</b>
              <span className="mt-0.5 block text-[13px] font-semibold text-sub">{e.date === today ? "발표 뒤 여기에 적어요" : "결과 기사를 찾고 있어요"}</span>
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-1.5 text-[12.5px] font-extrabold">
            <i aria-hidden="true" className={`block size-[7px] rounded-full ${e.date === today ? "bg-mango-dark" : "bg-line-dark"}`} />
            {e.date === today ? "오늘" : "결과 대기"}
          </span>
        </section>
      ))}
      {!done.length && !waiting.length && <p className="border-t border-line py-6 text-center text-[14px] font-medium text-sub">아직 결과가 나올 일정이 오지 않았어요.</p>}
      {recap.length > 0 && (
        <section aria-labelledby="ahead-recap" className="mt-6">
          <SubHead title="지난주 일정 결과" />
          <ul className="mt-1.5 border-b border-line">
            {recap.map((r) => (
              <li key={r.event} className="grid grid-cols-[40px_minmax(0,1fr)] gap-3 border-t border-line py-2.5">
                <span className="pt-0.5 text-[12.5px] font-bold tabular-nums text-sub">{slash(r.date)}</span>
                <span className="min-w-0">
                  <span className="block break-keep text-[14px] font-extrabold">{r.event}</span>
                  <span className="mt-0.5 block break-keep text-[13.5px] font-medium leading-[1.55] text-ink/80">
                    {free ? <Fuzz fake="지난주 일정의 결과를 한 줄로 정리해요" /> : keepNumbers(r.result)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {free && (done.length > 0 || recap.length > 0) && <FreeAll what="결과" firstSub={firstSub} />}
    </>
  );
}

/** Free: 일정 분석 아래 Premium 안내(회색 상자 대신 선과 글, 사용자 2026-12-04 '박스랑 회색 안좋아해') */
function FreeMore({ locked }: { locked: AheadPreview["locked"] }) {
  return (
    <section aria-labelledby="ahead-free-cta" className="mt-6 border-t border-line pt-5">
      <h2 id="ahead-free-cta" className="break-keep text-[17px] font-extrabold leading-[1.45] tracking-[-0.035em]">
        결과에 따라 달라지는 것까지 Premium에서
      </h2>
      <p className="mt-1 break-keep text-[14px] font-medium leading-[1.6] text-ink/80">
        {locked.map((l) => (l.count ? `${l.label} ${l.count}개` : l.label)).join(", ")}
      </p>
      <Link href="/premium" className="btn mt-4 w-full">
        Premium으로 이번 주 전부 보기
      </Link>
    </section>
  );
}

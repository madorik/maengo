import Link from "next/link";
import type { ReactNode } from "react";
import { addDays } from "@maengo/core/kst";
import { isExpectFigure, shownExpect } from "@maengo/core/expect";
import type { InsightMarket } from "@maengo/core/markets";
import type { AheadData, AheadPreview, Outlook, OutlookEvent } from "@maengo/core/outlook";
import { followable } from "@maengo/core/result";
import { dayName } from "@maengo/core/report";
import { IconChevronRight } from "@/components/icons";
import { DIR_TEXT, figureParts } from "@/lib/issue-view";
import { figureText, keepNumbers } from "@/lib/insight-card";
import { dayClose, eventDays, firstDay, nextWeekNumbers, shortTitle, slashDate, splitTitle, tinyTitle, weekDays, type DayCloseCell, type EventDay } from "@/lib/report-view";
import type { QuizView } from "@/lib/server/quiz";
import { articleToken } from "@/lib/server/share-token";
import { deepHref, ExpectLine, Fuzz, Marked, Outcome, OutcomeLocked, OutcomePeek, ResultLocked, ResultNote } from "../Outcome";
import { QuizPick } from "../QuizPick";
import { ReportAppHint } from "../ReportAppHint";
import { ResultFollowButton } from "../ResultFollowButton";
import { Signed } from "@/components/ui/Signed";
import { Phrases } from "@/components/ui/Phrases";
import { AheadDays, EventTabs, type DayDot, type DayPage } from "./AheadDays";
import type { WeekNav } from "../WeekStep";

/**
 * 이번 주 리포트 한 편, 날짜별(2026-12-10 캔버스 '맹고 이번 주 리포트 구성 시안' 4차, 사용자 '이걸로 앱에 구현해줘'):
 * 이번 주 한 줄과 한 주 줄기(AheadDays) → 일정 있는 날짜 칸 → 그날 페이지(좌우로 넘긴다).
 * 그날 페이지: 일정마다 머리(이름·관점·결과 알림 종) + 탭(핵심·결과에 따라·수치로 보면, 관련 기사는 핵심 아래) → 이날 마감(ECOS) → 관심사별로 보면(그날 일정에 닿는 것)
 * → 마지막 날엔 다음 주 일정. 페이지 아래 늘 지난주 일정 결과.
 * 예전 탭 넷의 내용은 이렇게 옮겼다: 이번 주 일정 줄 → 줄기·날짜 칸, 일정 분석 → 그날 페이지, 일정마다 볼 수치 → 일정의 수치로 보면,
 * 다음 주에 나올 수치 → 마지막 날, 결과 기록의 월요일에 본 갈래 → 결과에 따라의 맞은 갈래 체크. 코스피 그래프·지난주 마감부터 칸은 뺐다(줄기·이날 마감으로).
 * Premium은 일정마다 결과에 따라 전부·딥리서치, Free는 aheadPreview(서버가 추린 것)만.
 * 박스·회색 면은 쓰지 않는다(사용자 2026-12-04). 확인할 것·결과는 망고 체크. 날짜는 어디서나 '12/9 수'(2026-12-07)
 */

type Common = {
  start: string;
  today: string;
  /** ECOS 코스피·원·달러·국고채 3년(이날 마감) */
  markets: InsightMarket[];
  /** FRED 미국 지표 발표일(다음 주 일정) */
  releases: { id: number; date: string }[];
  quizzes: Record<number, QuizView>;
  /** 주소(?e=)로 고른 일정 차례: 그 일정의 날짜를 펼친다(오늘 화면 '이번 주 일정' 줄, 2026-12-09) */
  openEvent?: number;
  /** 주 넘기기(기간과 이전·다음 주, 한 주 일정 줄 위에 그린다) */
  nav?: WeekNav;
};

type Ev = Pick<OutlookEvent, "date" | "title" | "teaser" | "watch"> & { k: number };

/** 한국 시각 하루 중 몇 분째(결과 알림 종을 달지, 장이 끝났는지) */
const kstMinutes = () => {
  const d = new Date(Date.now() + 9 * 3600_000);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
};

/** 볼 숫자 값: 증감이면 부호와 숫자를 같이 빨강·파랑 */
function WatchValue({ value }: { value: string }) {
  return (
    <span className={DIR_TEXT[figureParts(value).dir]}>
      <Signed text={keepNumbers(figureText(value))} tone="inherit" />
    </span>
  );
}

/** 줄기 하루하루(요일 위 그날 일정의 짧은 이름, 셋 이상이면 둘째 자리에 '외 n') */
function dots(start: string, today: string, events: Ev[], days: EventDay[], hasResult: (k: number) => boolean): DayDot[] {
  return weekDays(start, today, [], () => false).map((d) => {
    const page = days.findIndex((x) => x.date === d.date);
    const mine = page >= 0 ? days[page]!.ks.map((k) => events.find((e) => e.k === k)!) : [];
    const names = mine.map((e) => tinyTitle(e.title));
    const labels = names.length > 2 ? [names[0]!, `외 ${names.length - 1}`] : names;
    return { date: d.date, name: d.name, past: d.past, today: d.today, labels, done: mine.length > 0 && mine.every((e) => hasResult(e.k)), page: page >= 0 ? page : null };
  });
}

/** 날짜 칸 하나의 머리(내용은 따로) */
const pageHead = (d: EventDay, today: string, events: Ev[], hasResult: (k: number) => boolean): Omit<DayPage, "content"> => ({
  date: d.date,
  label: slashDate(d.date),
  sub: d.date === today ? "오늘" : dayName(d.date),
  today: d.date === today,
  shorts: d.ks.map((k) => ({ name: shortTitle(events.find((e) => e.k === k)!.title), done: hasResult(k) })),
});

export function AheadReportPremium({ data, outlook, follows, ...c }: Common & { data: AheadData; outlook: Outlook; follows: Record<number, boolean> }) {
  const events: Ev[] = outlook.events.map((e, k) => ({ ...e, k }));
  const resultOf = (k: number) => outlook.results?.[String(k)];
  const hasResult = (k: number) => !!resultOf(k);
  const personal = data.personal ?? [];
  const days = eventDays(events);
  const initial = firstDay(days, c.today, c.openEvent);
  // 혜택 보기 1단계에 풀리는 일정: 처음 펼치는 날의 첫 일정(components/premium/PremiumTour.tsx가 [data-unlock-event]로 내려 준다)
  const tourAt = days[initial]?.ks[0];
  const block = (e: Ev, first: boolean) => {
    const full = outlook.events[e.k]!;
    const deep = outlook.deep?.[String(e.k)];
    const result = resultOf(e.k);
    const expect = shownExpect(full, result);
    const seen = result?.scenario != null ? (deep?.scenarios ?? full.paths)?.[result.scenario] : undefined;
    const figures = shownFigures(deep?.figures?.length ? deep.figures : e.watch?.value ? [{ label: e.watch.label || "볼 숫자", value: e.watch.value, note: "" }] : [], e.date, expect);
    const watch = e.watch?.value && !figures.some((f) => f.value === e.watch!.value) ? e.watch : undefined;
    // 관련 기사: 예전 넷째 탭 '관련 소식'을 핵심 아래로(2026-12-12 브리핑 이슈 시트와 같이, 사용자 '관련 소식 탭을 없애고, 핵심으로' → 리포트도 '응')
    const news = full.ids.filter((id) => outlook.items[id]);
    const teaser = (
      // 혜택 보기 때는 Free처럼 두 줄에서 전부로 펼쳐진다(globals.css .pu-teaser)
      <p className={`pu-teaser break-keep text-[16px] font-medium leading-[1.72] text-ink/85 text-pretty ${result ? "mt-5 border-t border-line pt-5" : ""}`}>
        <Marked text={e.teaser} mark={full.mark} />
      </p>
    );
    const tabs: { key: string; label: string; content: ReactNode }[] = [
      {
        key: "core",
        label: "핵심",
        content: (
          <>
            {/* 결과가 나왔으면 결과부터(사용자 2026-12-09 '사람들은 핵심만 알고싶어하잖아') */}
            {result ? (
              <>
                <ResultNote result={result} signal={seen?.signal} />
                {expect && <ExpectLine value={expect} past />}
                {teaser}
              </>
            ) : (
              <>
                {teaser}
                {expect && <ExpectLine value={expect} past={false} />}
              </>
            )}
            {c.quizzes[e.k] && <QuizPick start={c.start} index={e.k} quiz={c.quizzes[e.k]!} className="mt-4" />}
            {news.length > 0 && (
              <section className="mt-6">
                <p className="text-[15px] font-extrabold tracking-[-0.02em] text-ink">관련 기사 {news.length}개</p>
                <NewsLinks ids={news} items={outlook.items} className="mt-1.5" />
              </section>
            )}
          </>
        ),
      },
    ];
    if (full.paths?.length || full.detail || deep)
      tabs.push({ key: "paths", label: "결과에 따라", content: <Outcome bare paths={full.paths} detail={full.detail} deep={deep ? deepHref(c.start, e.k) : undefined} matched={seen?.when} /> });
    if (figures.length || watch)
      tabs.push({
        key: "numbers",
        label: "수치로 보면",
        content: (
          <>
            {watch && <WatchRow label={watch.label} value={watch.value} />}
            <Figures list={figures} className={watch ? "mt-3" : ""} />
          </>
        ),
      });
    return (
      <EventBlock
        key={e.k}
        k={e.k}
        title={e.title}
        first={first}
        unlock={e.k === tourAt}
        bell={e.k in follows ? <ResultFollowButton start={c.start} index={e.k} initialOn={follows[e.k]} premium /> : null}
        tabs={tabs}
      />
    );
  };
  const pages: DayPage[] = days.map((d, i) => ({
    ...pageHead(d, c.today, events, hasResult),
    content: (
      <>
        {d.ks.map((k, j) => block(events.find((e) => e.k === k)!, j === 0))}
        <DayCloseSection cells={dayClose(c.markets, d.date, c.today)} />
        <Personal list={personal.filter((p) => p.events.some((k) => d.ks.includes(k)))} events={outlook.events} />
        {i === days.length - 1 && <NextWeek start={c.start} releases={c.releases} />}
      </>
    ),
  }));
  return (
    <>
      <AheadDays headline={outlook.headline} nav={c.nav} days={dots(c.start, c.today, events, days, hasResult)} pages={pages} initial={initial} openEvent={c.openEvent} after={<Recap today={c.today} recap={outlook.recap} />} />
      <div className="mt-11">
        <ReportAppHint />
      </div>
    </>
  );
}

export function AheadReportFree({ preview, ...c }: Common & { preview: AheadPreview; firstSub?: boolean }) {
  const events: (Ev & AheadPreview["events"][number])[] = preview.events.map((e) => ({ ...e, k: e.index }));
  const resultOf = (k: number) => events.find((e) => e.k === k)?.result;
  const hasResult = (k: number) => !!resultOf(k);
  const hour = Math.floor(kstMinutes() / 60);
  const yesterday = addDays(c.today, -1);
  const days = eventDays(events);
  const block = (e: (typeof events)[number], first: boolean) => {
    const deep = e.deep !== undefined ? deepHref(preview.start, e.deep) : undefined;
    const expect = shownExpect(e, e.result);
    const figures = shownFigures(e.watch?.value ? [{ label: e.watch.label || "볼 숫자", value: e.watch.value, note: "" }] : [], e.date, expect);
    // 2~3줄은 두 줄까지만, 둘째 줄은 흐리게(서버도 앞부분만 보낸다)
    const teaser = (
      <p className={`line-clamp-2 break-keep text-[16px] font-medium leading-[1.72] text-ink/85 text-pretty [mask-image:linear-gradient(to_bottom,black_45%,transparent)] ${e.result ? "mt-5 border-t border-line pt-5" : ""}`}>
        <Marked text={e.teaser} mark={e.mark} />
      </p>
    );
    const tabs: { key: string; label: string; content: ReactNode }[] = [
      {
        key: "core",
        label: "핵심",
        content: (
          <>
            {/* 결과 글은 Premium(2026-12-05 '프리가 결과를 다 볼 수 있어, 가려 줘'): '결과 · 시각'과 왕관·흐린 글만. 시장 예상은 Free도 본다(2026-12-09) */}
            {e.result ? (
              <>
                <ResultLocked at={e.result.at} />
                {expect && <ExpectLine value={expect} past />}
                {teaser}
              </>
            ) : (
              <>
                {teaser}
                {expect && <ExpectLine value={expect} past={false} />}
              </>
            )}
            {c.quizzes[e.k] && <QuizPick start={preview.start} index={e.k} quiz={c.quizzes[e.k]!} className="mt-4" />}
          </>
        ),
      },
    ];
    if (e.peek) tabs.push({ key: "paths", label: "결과에 따라", content: <OutcomePeek bare peek={e.peek} count={e.outcomes} deep={deep} /> });
    else if (e.outcomes > 0 || deep) tabs.push({ key: "paths", label: "결과에 따라", content: <OutcomeLocked bare count={e.outcomes} deep={deep} /> });
    if (figures.length) tabs.push({ key: "numbers", label: "수치로 보면", content: <Figures list={figures} /> });
    return (
      <EventBlock
        key={e.k}
        k={e.k}
        title={e.title}
        first={first}
        bell={followable(e, !!e.result, c.today, hour, yesterday) ? <ResultFollowButton start={preview.start} index={-1} premium={false} /> : null}
        tabs={tabs}
      />
    );
  };
  const pages: DayPage[] = days.map((d, i) => ({
    ...pageHead(d, c.today, events, hasResult),
    content: (
      <>
        {d.ks.map((k, j) => block(events.find((e) => e.k === k)!, j === 0))}
        {/* 이날 마감은 코스피만 보이고 나머지 값은 흐리게(2026-12-05 '수치는 은근히 가리라고') */}
        <DayCloseSection cells={dayClose(c.markets, d.date, c.today)} free />
        {i === days.length - 1 && <NextWeek start={c.start} releases={c.releases} free />}
        <FreeMore locked={preview.locked} />
      </>
    ),
  }));
  return (
    <>
      <AheadDays headline={preview.headline} nav={c.nav} days={dots(c.start, c.today, events, days, hasResult)} pages={pages} initial={firstDay(days, c.today, c.openEvent)} openEvent={c.openEvent} />
      <div className="mt-11">
        <ReportAppHint />
      </div>
    </>
  );
}

/**
 * 일정 한 편: 머리(이름 크게·관점 보통 + 결과 알림 종) → 탭. 날짜는 위 날짜 칸에 있어 머리에 다시 쓰지 않는다(2026-12-10 사용자 '날짜가 중복되어 나와, 타이틀이 위로').
 * 같은 날 둘째 일정부터는 위에 연한 남색 띠(화면 폭 가득 10px)로 나눈다. 일정 이름은 망고 작은 줄, 걸린 것은 24px(2026-12-12 10안, 사용자 '10안으로 진행해')
 */
function EventBlock({ k, title, first, unlock = false, bell, tabs }: { k: number; title: string; first: boolean; unlock?: boolean; bell: ReactNode; tabs: { key: string; label: string; content: ReactNode }[] }) {
  const t = splitTitle(title);
  return (
    <article
      data-event={k}
      data-unlock-event={unlock ? "" : undefined}
      className={`scroll-mt-[calc(58px+76px+env(safe-area-inset-top))] lg:scroll-mt-[90px] ${first ? "pt-6" : "-mx-5 mt-8 border-t-[10px] border-band px-5 pt-7"}`}
    >
      <div className="flex items-start justify-between gap-2">
        {/* 큰 제목은 걸린 것과 파장(헤드라인), 일정 이름은 그 위에 작게(2026-12-10 사용자 '메인 타이틀들이 너무 단조로운 사실들만') */}
        <h2 className="min-w-0 break-keep">
          {t.angle && <span className="block text-[14px] font-extrabold leading-[1.4] tracking-[-0.02em] text-mango-deep">{t.name}</span>}
          <span className={`block text-[24px] font-black leading-[1.38] tracking-[-0.045em] text-balance ${t.angle ? "mt-1.5" : ""}`}>
            <Phrases text={t.angle || t.name} />
          </span>
        </h2>
        {bell && <div className="-mr-2.5 mt-0.5 shrink-0">{bell}</div>}
      </div>
      {/* 혜택 보기 1단계엔 가려졌던 '결과에 따라'가 풀리는 칸부터 */}
      <EventTabs name={t.name} tabs={tabs} tourTab={unlock ? "paths" : undefined} />
    </article>
  );
}

type Figure = { label: string; value: string; note: string };

/** 숫자 칸에 보일 것: 일정 날짜와 같은 값('12월 9일' 보고서 제출 계획)과 시장 예상(위 한 줄에 있다)은 빼고 셋까지 */
function shownFigures(list: Figure[], date: string, expect?: string): Figure[] {
  const same = new Set([`${Number(date.slice(5, 7))}월${Number(date.slice(8, 10))}일`, slashDate(date)]);
  return list.filter((f) => !same.has(f.value.replace(/\s/g, "")) && !(expect && isExpectFigure(f.label))).slice(0, 3);
}

/**
 * 숫자 칸(시안 RptB2): 큰 값 + 무엇의 숫자인지, 칸 사이는 세로 선. 셋까지.
 * 2026-12-05 '텍스트 겹침': 긴 값('8만 8,000~9만 3,000명')이 옆 칸으로 넘쳤다 → 범위는 '~' 뒤에서 줄바꿈(keepNumbers),
 * 세 칸 중 하나라도 길면 글자를 조금 줄이고, 그래도 안 들어가면 칸 안에서 꺾는다(옆 칸 위로는 절대 넘치지 않게)
 */
function Figures({ list, className = "" }: { list: Figure[]; className?: string }) {
  if (!list.length) return null;
  const long = list.length === 3 && list.some((f) => figureText(f.value).length > 8);
  return (
    <div className={`grid border-y border-line ${className}`} style={{ gridTemplateColumns: `repeat(${list.length}, minmax(0, 1fr))` }}>
      {list.map((f, i) => (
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

/** 일정의 볼 숫자(예전 수치로 보면 탭 '일정마다 볼 수치'): 이름은 한 줄(넘치면 …), 값은 오른쪽 굵게 */
function WatchRow({ label, value }: { label: string; value: string }) {
  return (
    <p className="flex items-baseline justify-between gap-3">
      <span className="min-w-0 truncate text-[14.5px] font-semibold text-ink/72">{label || "볼 숫자"}</span>
      <b className="shrink-0 whitespace-nowrap text-[17px] font-extrabold tracking-[-0.03em] tabular-nums">
        <WatchValue value={value} />
      </b>
    </p>
  );
}

/** 관련 기사 링크 줄(일정 핵심 탭 아래) */
function NewsLinks({ ids, items, className = "" }: { ids: number[]; items: Outlook["items"]; className?: string }) {
  const shown = ids.filter((id) => items[id]);
  if (!shown.length) return null;
  return (
    <ul className={`border-b border-line ${className}`}>
      {shown.map((id) => (
        <li key={id} className="border-t border-line">
          {/* 기사 제목은 두 줄까지(한 줄에서 잘리면 무슨 기사인지 몰랐다, 2026-12-07 시안) */}
          <Link href={`/article/${articleToken(id)}`} className="flex min-h-12 items-center gap-2 py-3 text-[15.5px] font-bold leading-[1.45] no-underline hover:text-mango-deep">
            <span className="line-clamp-2 min-w-0 flex-1 break-keep">{items[id]!.title}</span>
            <IconChevronRight className="size-4 shrink-0 text-sub" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** 탭 안 소제목 줄 */
function SubHead({ title, note, className = "" }: { title: string; note?: string; className?: string }) {
  return (
    <p className={`flex items-baseline justify-between gap-3 ${className}`}>
      <b className="text-[19px] font-black tracking-[-0.035em]">{title}</b>
      {note && <span className="truncate text-[13px] font-semibold text-sub">{note}</span>}
    </p>
  );
}

/** Free 이날 마감 칸의 흐린 가짜 값(지표마다 비슷한 모양) */
const FAKE_VALUE: Record<string, string> = { kospi: "5,000.00", usdkrw: "1,300.0원", ktb3y: "3.00%" };

/**
 * 이날 마감(한국은행 ECOS 일별 값, 예전 수치로 보면 탭을 날짜별로): 코스피·원·달러·국고채 3년의 그날 값과 전 거래일 대비. 오늘 아직 값이 없으면 '장 중'(장이 끝난 뒤엔 '집계 중').
 * 일정 아래에 둔다(2026-12-10 사용자 '타이틀이 위로 가야지'). Free는 첫 칸만 보이고 나머지는 흐린 가짜 값(진짜 값을 그리지 않는다)
 */
function DayCloseSection({ cells, free = false }: { cells: DayCloseCell[]; free?: boolean }) {
  if (!cells.length) return null;
  const closed = kstMinutes() >= 15 * 60 + 30;
  return (
    // 일정과는 연한 남색 띠로 나눈다(10안)
    <section aria-label="이날 마감" className="-mx-5 mt-8 border-t-[10px] border-band px-5 pt-6">
      <SubHead title="이날 마감" note="한국은행 ECOS" />
      <dl className="mt-3 grid gap-x-3 border-t border-line pt-4" style={{ gridTemplateColumns: `repeat(${cells.length}, minmax(0, 1fr))` }}>
        {cells.map((c, i) => (
          <div key={c.key} className="min-w-0">
            <dt className="text-[13.5px] font-semibold text-sub">{c.name}</dt>
            {"pending" in c ? (
              <dd className="mt-1 text-[15px] font-bold text-sub">{closed ? "집계 중" : "장 중"}</dd>
            ) : free && i > 0 ? (
              <>
                <dd className="mt-1 text-[20px] font-extrabold tracking-[-0.03em] tabular-nums">
                  <Fuzz fake={FAKE_VALUE[c.key] ?? "0.00"} num />
                </dd>
                <dd className="mt-0.5 text-[14px] font-bold tabular-nums text-sub">
                  <Fuzz fake="+0.00" num />
                </dd>
              </>
            ) : (
              <>
                <dd className="mt-1 truncate text-[20px] font-extrabold tracking-[-0.03em] tabular-nums">{c.value}</dd>
                <dd className={`mt-0.5 text-[14px] font-bold tabular-nums ${c.dir === "flat" ? "text-sub" : DIR_TEXT[c.dir]}`}>
                  {c.dir === "flat" ? c.move : <Signed text={c.move} tone="inherit" />}
                </dd>
              </>
            )}
          </div>
        ))}
      </dl>
    </section>
  );
}

/** 관심사별로 보면(Premium, 회원마다 AI가 쓴 것): 그날 일정에 닿는 것만. 상자 없이 선으로 나눈다 */
function Personal({ list, events }: { list: NonNullable<AheadData["personal"]>; events: OutlookEvent[] }) {
  if (!list.length) return null;
  return (
    <section aria-label="관심사별로 보면" className="mt-10">
      <SubHead title="관심사별로 보면" />
      <ul className="mt-1 border-b border-line">
        {list.map((p) => (
          <li key={p.about} className="border-t border-line py-3.5">
            <p className="text-[13px] font-extrabold text-mango-deep">{p.about}</p>
            <h3 className="mt-1 break-keep text-[16.5px] font-extrabold leading-[1.45] tracking-[-0.03em] text-balance">{p.title}</h3>
            <p className="mt-1 break-keep text-[14.5px] font-medium leading-[1.65] text-ink/80">
              <Marked text={p.text} mark={p.mark} />
            </p>
            {/* 이어진 일정은 한 줄에 하나(예전엔 쉼표로 이었는데 제목에도 쉼표가 있어 어디서 끊기는지 몰랐다, 2026-12-07) */}
            {p.events.length > 0 && (
              <ul className="mt-1.5">
                {p.events
                  .map((k) => events[k])
                  .filter((e): e is OutlookEvent => !!e)
                  .map((e) => (
                    <li key={`${e.date}${e.title}`} className="flex gap-2 text-[12.5px] font-bold leading-[1.6] text-sub">
                      <span className="shrink-0 tabular-nums">
                        {slashDate(e.date)} <span className="font-medium">{dayName(e.date)}</span>
                      </span>
                      <span className="min-w-0 truncate">{e.title}</span>
                    </li>
                  ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** 줄 왼쪽 날짜: 작은 회색 '12/9', 그 아래 가운데 요일(오늘은 '오늘', 망고) */
function DateCell({ date, today }: { date: string; today: string }) {
  const now = date === today;
  return (
    <span className={`flex flex-col items-center text-center leading-[1.35] tabular-nums ${now ? "text-mango-deep" : "text-sub"}`}>
      <b className="text-[12.5px] font-bold">{slashDate(date)}</b>
      <span className="text-[11.5px] font-medium">{now ? "오늘" : dayName(date)}</span>
    </span>
  );
}

/**
 * 다음 주 일정(예전 수치로 보면 탭 '다음 주에 나올 수치', 마지막 날 페이지 끝): FOMC·금통위·미국 지표 발표일, 오른쪽에 시각(망고 글자).
 * Free는 시각만 흐리게(2026-12-05 '은근히 가리라고')
 */
function NextWeek({ start, releases, free = false }: { start: string; releases: { id: number; date: string }[]; free?: boolean }) {
  const next = nextWeekNumbers(start, releases);
  if (!next.length) return null;
  return (
    <section aria-label="다음 주 일정" className="mt-10">
      <SubHead title="다음 주 일정" note={`${slashDate(addDays(start, 7))} – ${slashDate(addDays(start, 13))}`} />
      <ul className="mt-1.5 border-b border-line">
        {next.map((n) => (
          <li key={`${n.date}${n.label}`} className="grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3 border-t border-line py-[11px]">
            <DateCell date={n.date} today="" />
            <span className="truncate text-[14.5px] font-extrabold">{n.label}</span>
            <span className="whitespace-nowrap text-[13px] font-bold tabular-nums text-mango-deep">{free ? <Fuzz fake="밤 10:30" num /> : n.time}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** 지난주 일정 결과(예전 결과 기록 탭 끝, 날짜 페이지 아래 늘 보인다) */
function Recap({ today, recap = [], free = false }: { today: string; recap?: Outlook["recap"]; free?: boolean }) {
  if (!recap.length) return null;
  return (
    <section aria-label="지난주 일정 결과" className="mt-12">
      <SubHead title="지난주 일정 결과" />
      <ul className="mt-1.5 border-b border-line">
        {recap.map((r) => (
          <li key={r.event} className="grid grid-cols-[40px_minmax(0,1fr)] items-center gap-3 border-t border-line py-2.5">
            <DateCell date={r.date} today={today} />
            <span className="min-w-0">
              <span className="block break-keep text-[14px] font-extrabold">{r.event}</span>
              <span className="mt-0.5 block break-keep text-[13.5px] font-medium leading-[1.55] text-ink/80">{free ? <Fuzz fake="지난주 일정의 결과를 한 줄로 정리해요" /> : keepNumbers(r.result)}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Free: 그날 페이지 아래 Premium 안내(회색 상자 대신 선과 글, 사용자 2026-12-04 '박스랑 회색 안좋아해') */
function FreeMore({ locked }: { locked: AheadPreview["locked"] }) {
  return (
    <section aria-label="Premium 안내" className="mt-10 border-t border-line pt-5">
      <h2 className="break-keep text-[17px] font-extrabold leading-[1.45] tracking-[-0.035em]">
        결과에 따라 달라지는 것까지 Premium에서
      </h2>
      <p className="mt-1 break-keep text-[14px] font-medium leading-[1.6] text-ink/80">{locked.map((l) => (l.count ? `${l.label} ${l.count}개` : l.label)).join(", ")}</p>
      <Link href="/premium?from=report_end" className="btn mt-4 w-full">
        Premium으로 이번 주 전부 보기
      </Link>
    </section>
  );
}


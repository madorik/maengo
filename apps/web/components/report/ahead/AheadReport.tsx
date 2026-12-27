import Link from "next/link";
import type { ReactNode } from "react";
import { addDays } from "@maengo/core/kst";
import { deepRateNow } from "@maengo/core/outlook";
import { clockLabel, eventPlainName, eventShortName, releaseClock, type Gate } from "@maengo/core/calendar";
import { reactsAt } from "@maengo/core/event-facts";
import { hasPast, marketDays } from "@maengo/core/market-days";
import type { InsightMarket } from "@maengo/core/markets";
import type { AheadData, AheadPreview, Outlook, OutlookEvent } from "@maengo/core/outlook";
import { followable } from "@maengo/core/result";
import { dayName } from "@maengo/core/report";
import { DIR_TEXT } from "@/lib/issue-view";
import { keepNumbers } from "@/lib/insight-card";
import { askAbout, dayClose, eventDays, firstDay, kospiMove, nextWeekNumbers, repeats, sameTopic, shownEvents, slashDate, splitTitle, type DayCloseCell, type EventDay } from "@/lib/report-view";
import { deepHref, Fuzz, Marked } from "../Outcome";
import { ReportAppHint } from "../ReportAppHint";
import { ResultFollowButton } from "../ResultFollowButton";
import { Signed } from "@/components/ui/Signed";
import { Phrases } from "@/components/ui/Phrases";
import { MarketOps } from "@/components/today/MarketOps";
import { BODY, Bold, eventCells, Figures, MarketDayBlock, NewsLinks, NextGate, PastMoves, Paths, PathsLocked, ReactionRow, reactionNote, ReactsRow, ResultHead, ResultHeadLocked, shownFigures, Trio } from "./EventParts";
import { AheadDays, EventSections, type DayPage, type EventPart, type KeyDay } from "./AheadDays";
import type { WeekNav } from "../WeekStep";

/**
 * 이번 주 리포트 한 편, 날짜별(2026-12-10 캔버스 '맹고 이번 주 리포트 구성 시안' 4차, 사용자 '이걸로 앱에 구현해줘'):
 * 이번 주 한 줄(AheadDays) → 일정 있는 날짜 칸 → 그날 페이지(좌우로 넘긴다).
 * 그날 페이지: 일정마다 머리(이름·관점·결과 알림 종) → 핵심·결과에 따라·수치로 보면·관련 기사를 차례로(2026-12-25 탭을 없앴다, 결과 맞히기 O/X는 2026-12-26 없앰) → 이날 마감(ECOS) → 관심사별로 보면(그날 일정에 닿는 것)
 * → 마지막 날엔 다음 주 일정. 페이지 아래 늘 지난주 일정 결과.
 * 예전 탭 넷의 내용은 이렇게 옮겼다: 이번 주 일정 줄 → 줄기·날짜 칸, 일정 분석 → 그날 페이지, 일정마다 볼 수치 → 일정의 수치로 보면,
 * 다음 주에 나올 수치 → 마지막 날, 결과 기록의 월요일에 본 갈래 → 결과에 따라의 맞은 갈래 체크. 코스피 그래프·지난주 마감부터 칸은 뺐다(줄기·이날 마감으로).
 * Premium은 일정마다 결과에 따라 전부·딥리서치, Free는 aheadPreview(서버가 추린 것)만.
 * 박스·회색 면은 쓰지 않는다(사용자 2026-12-04). 확인할 것·결과는 망고 체크. 날짜는 어디서나 '12/9 수'(2026-12-07)
 * 날짜 칸만(2026-12-19 사용자 시안 B2 '날짜 칸만' 고름): 한 주 줄기를 없앴고, O/X 질문은 일정 제목 바로 아래로 올렸다(예전엔 핵심 탭 맨 아래라 두 번만 눌렸다).
 * 투자자 날짜와 승부처(2026-12-27 '모두 다 하고 어떻게 나올지 샘플 캡쳐해줘봐', 이번 주 일정 검토 여섯 가지): 배당 막차·배당락·휴장·늦은 개장도 날짜 칸이 되고(core/market-days),
 * 승부처(event.key) 하나만 크게, 나머지는 짧게(제목 20px·첫 문장·지난 반응 한 줄·수치 없음). 그 전에 만든 주는 key가 없어 모두 크게 보인다.
 * 본문 글은 17px·줄간격 1.75. Free는 결과 한마디를 그대로 가린다(사용자 결정). 이날 마감은 Free에게도 열려 있다
 */

type Common = {
  start: string;
  today: string;
  /** ECOS 코스피·원·달러·국고채 3년(이날 마감) */
  markets: InsightMarket[];
  /** FRED 미국 지표 발표일(다음 주 일정) */
  releases: { id: number; date: string }[];
  /** 다음 관문(결과가 아직인 다음 승부처, core/calendar nextGate). 지난 주를 다시 볼 때는 없다 */
  gate?: Gate | null;
  /** 주소(?e=)로 고른 일정 차례: 그 일정의 날짜를 펼친다(오늘 화면 '이번 주 일정' 줄, 2026-12-09) */
  openEvent?: number;
  /** 주 넘기기(기간과 이전·다음 주, 한 주 일정 줄 위에 그린다) */
  nav?: WeekNav;
};

type Ev = Pick<OutlookEvent, "date" | "title" | "teaser" | "watch" | "source" | "key" | "reaction" | "records"> & { k: number };

/** 짧게 보이는 일정의 소개는 첫 문장만 */
const firstLine = (s: string) => s.split(/(?<=[.!?])\s+/)[0] ?? s;

/** 머리 칸 아래: 국내 증시에 반영되는 때(그 장이 끝났으면 그날 코스피)와, 짧은 일정이면 지난 세 번 코스피도 한 줄로 */
function FactRows({ event, markets, small }: { event: Ev; markets: InsightMarket[]; small: boolean }) {
  const at = reactsAt(event);
  return (
    <>
      <ReactsRow event={event} move={at && kospiMove(markets, at.date)} />
      {/* 갈래마다 지난 기록이 붙는 일정은 거기서 본다 */}
      {small && event.reaction && !event.records && <ReactionRow days={event.reaction.days} />}
    </>
  );
}

/** 승부처의 '지난 발표 뒤 코스피' 칸(핵심·결과에 따라 다음) */
const reactionPart = (e: Ev): EventPart[] =>
  e.reaction ? [{ key: "reaction", label: "지난 발표 뒤 코스피", content: <PastMoves days={e.reaction.days} note={reactionNote(e.reaction)} /> }] : [];

/** 머리의 승부처 줄 */
function keyDayOf(events: Ev[], days: EventDay[], hasResult: (k: number) => boolean): KeyDay | undefined {
  const e = events.find((x) => x.key);
  const page = e ? days.findIndex((d) => d.ks.includes(e.k)) : -1;
  if (!e || page < 0) return undefined;
  const clock = releaseClock(e);
  return { page, when: [slashDate(e.date), dayName(e.date), clock && clockLabel(clock)].filter(Boolean).join(" "), name: eventPlainName(e.title), done: hasResult(e.k) };
}

/** 그날의 투자자 날짜: 발표 일정이 있는 날엔 맨 위 한 줄씩, 없으면 그것이 그날 내용 */
function DayFacts({ day, past }: { day: EventDay; past?: Outlook["dayPast"] }) {
  if (!day.days?.length) return null;
  // 그 줄은 글 줄 맞춤이 브리핑 화면 몫이라 안쪽 여백만큼 당긴다
  if (day.ks.length)
    return (
      <div className="-mx-1.5">
        <MarketOps ops={day.days.map((d) => d.line)} />
      </div>
    );
  return day.days.map((d, i) => <MarketDayBlock key={d.kind} day={d} past={hasPast(d.kind) ? past?.[d.kind] : undefined} first={i === 0} />);
}

/** 한국 시각 하루 중 몇 분째(결과 알림 종을 달지, 장이 끝났는지) */
const kstMinutes = () => {
  const d = new Date(Date.now() + 9 * 3600_000);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
};

/** 날짜 칸 하나의 머리(내용은 따로) */
const pageHead = (d: EventDay, today: string, events: Ev[], hasResult: (k: number) => boolean): Omit<DayPage, "content"> => ({
  date: d.date,
  label: slashDate(d.date),
  weekday: dayName(d.date),
  name: d.ks.length ? eventShortName(events.find((e) => e.k === d.ks[0])!.title) : d.days![0]!.name,
  today: d.date === today,
  // 그날 일정 중 결과가 나온 게 하나라도 있으면 날짜 칸에 체크(예전 줄기는 모두 나와야 체크였다. 둘째 일정만 나온 날도 결과를 읽으러 오게)
  done: d.ks.some(hasResult),
});

export function AheadReportPremium({ data, outlook, follows, ...c }: Common & { data: AheadData; outlook: Outlook; follows: Record<number, boolean> }) {
  const events: Ev[] = outlook.events.map((e, k) => ({ ...e, k }));
  const resultOf = (k: number) => outlook.results?.[String(k)];
  const hasResult = (k: number) => !!resultOf(k);
  const personal = data.personal ?? [];
  const days = eventDays(shownEvents(events, c.openEvent), marketDays(c.start));
  /** 승부처가 있는 주면 승부처 하나만 크게(2026-12-27) */
  const ranked = events.some((e) => e.key);
  /** 그날 결과가 나온 마지막 일정('다음 관문' 줄은 하루에 하나) */
  const lastDone = (date: string) => days.find((d) => d.date === date)?.ks.filter(hasResult).at(-1);
  const initial = firstDay(days, c.today, c.openEvent);
  // 혜택 보기 1단계에 풀리는 일정: 처음 펼치는 날의 첫 일정(components/premium/PremiumTour.tsx가 [data-unlock-event]로 내려 준다)
  const tourAt = (days.slice(initial).find((d) => d.ks.length) ?? days.findLast((d) => d.ks.length))?.ks[0];
  const block = (e: Ev, first: boolean) => {
    const deep = outlook.deep?.[String(e.k)];
    const raw = outlook.events[e.k]!;
    // 금리 결정인데 직전 값이 없으면 딥리서치의 '현재 기준금리'로('지금 1.25%')
    const full = raw.expectPrev ? raw : { ...raw, expectPrev: deepRateNow(raw, deep, !!resultOf(e.k)) };
    const result = resultOf(e.k);
    const small = ranked && !e.key;
    const seen = result?.scenario != null ? (deep?.scenarios ?? full.paths)?.[result.scenario] : undefined;
    const figures = shownFigures([...(e.watch?.value ? [{ label: e.watch.label || "볼 숫자", value: e.watch.value }] : []), ...(deep?.figures ?? [])], full, result);
    const news = full.ids.filter((id) => outlook.items[id] && sameTopic(full, outlook.items[id]!.title)).slice(0, result?.sources.length || small ? 1 : 2);
    const sources = result?.sources.slice(0, 1) ?? [];
    const tabs: EventPart[] = [
      {
        key: "core",
        label: "핵심",
        // 결과가 나왔으면 결과부터(사용자 2026-12-09 '사람들은 핵심만 알고싶어하잖아'), 미리 쓴 소개 글은 뺀다(2026-12-26 시안: 결과 뒤에도 '금리를 결정'이 남았다)
        content: result ? (
          <>
            <ResultHead at={result.at} title={result.short ?? result.headline} />
            <Trio cells={eventCells(full, result)} />
            <FactRows event={e} markets={c.markets} small={small} />
            {result.meaning && (
              <p className={BODY}>
                <Marked text={result.meaning} />
              </p>
            )}
            {c.gate && e.k === lastDone(e.date) && <NextGate gate={c.gate} />}
          </>
        ) : (
          <>
            <Trio cells={eventCells(full)} />
            <FactRows event={e} markets={c.markets} small={small} />
            {/* 혜택 보기 때는 Free처럼 두 줄에서 전부로 펼쳐진다(globals.css .pu-teaser) */}
            {e.teaser && (
              <p className={`pu-teaser ${BODY}`}>
                <Bold text={small ? firstLine(e.teaser) : e.teaser} mark={full.mark} />
              </p>
            )}
          </>
        ),
      },
    ];
    if (full.paths?.length || full.detail || deep)
      tabs.push({ key: "paths", kind: "full", label: "결과에 따라", content: <Paths paths={full.paths} detail={full.detail} deep={deep ? deepHref(c.start, e.k) : undefined} matched={seen?.when} event={full} /> });
    if (!small) tabs.push(...reactionPart(e));
    if (figures.length && !small) tabs.push({ key: "numbers", label: "수치로 보면", content: <Figures list={figures} /> });
    // 관련 기사는 일정 끝에: 결과 기사를 맨 앞에(원문으로), 그 일정 이야기가 아닌 소식은 뺀다(2026-12-26)
    if (news.length + sources.length)
      tabs.push({ key: "news", label: `관련 기사 ${news.length + sources.length}개`, content: <NewsLinks sources={sources} ids={news} items={outlook.items} /> });
    return (
      <EventBlock
        key={e.k}
        k={e.k}
        title={e.title}
        first={first}
        size={small ? "small" : e.key ? "key" : undefined}
        unlock={e.k === tourAt}
        bell={e.k in follows ? <ResultFollowButton start={c.start} index={e.k} initialOn={follows[e.k]} premium /> : null}
        tabs={tabs}
      />
    );
  };
  /** 그날 화면에 이미 나온 글(관심사별로 보면이 되풀이하는지 견준다) */
  const dayText = (ks: number[]) =>
    ks
      .map((k) => outlook.events[k]!)
      .map((e) => [e.title, e.teaser, e.detail, ...(e.paths ?? []).map((x) => x.then)].join(" "))
      .join(" ");
  const pages: DayPage[] = days.map((d, i) => ({
    ...pageHead(d, c.today, events, hasResult),
    content: (
      <>
        <DayFacts day={d} past={outlook.dayPast} />
        {d.ks.map((k, j) => block(events.find((e) => e.k === k)!, j === 0))}
        <DayCloseSection cells={dayClose(c.markets, d.date, c.today)} />
        <Personal list={personal.filter((p) => p.events.some((k) => d.ks.includes(k)) && !repeats(`${p.title} ${p.text}`, dayText(d.ks)))} events={outlook.events} />
        {i === days.length - 1 && <NextWeek start={c.start} releases={c.releases} />}
      </>
    ),
  }));
  // 지난주 일정 결과는 이번 주 결과가 나오기 전까지만(2026-12-26 시안: 결과가 나온 뒤엔 이날 마감에서 끝난다. 지난주 것은 ← 로 본다)
  return (
    <>
      <AheadDays headline={outlook.headline} keyDay={keyDayOf(events, days, hasResult)} nav={c.nav} pages={pages} initial={initial} openEvent={c.openEvent} after={events.some((e) => hasResult(e.k)) ? null : <Recap today={c.today} recap={outlook.recap} />} />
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
  const days = eventDays(shownEvents(events, c.openEvent), marketDays(preview.start));
  const ranked = events.some((e) => e.key);
  const block = (e: (typeof events)[number], first: boolean) => {
    const small = ranked && !e.key;
    const deep = e.deep !== undefined ? deepHref(preview.start, e.deep) : undefined;
    const figures = e.result ? [] : shownFigures(e.watch?.value ? [{ label: e.watch.label || "볼 숫자", value: e.watch.value }] : [], e);
    // 서버가 앞부분만 보낸다(core/outlook peekText). 문장 중간에서 끊겼을 때만 둘째 줄을 흐린다
    const teaser = small ? firstLine(e.teaser) : e.teaser;
    const cut = !/[.다요함임됨음]$/.test(teaser);
    const tabs: EventPart[] = [
      {
        key: "core",
        label: "핵심",
        content: (
          <>
            {/* 결과 글은 Premium(2026-12-05 '프리가 결과를 다 볼 수 있어, 가려 줘'): 나온 때와 왕관·흐린 글만. 시장 예상·직전은 Free도 본다 */}
            {e.result && <ResultHeadLocked at={e.result.at} />}
            <Trio cells={eventCells(e, e.result, true)} />
            <FactRows event={e} markets={c.markets} small={small} />
            {e.teaser && (
              <p className={`${BODY} ${cut ? "line-clamp-2 [mask-image:linear-gradient(to_bottom,black_45%,transparent)]" : ""}`}>
                <Bold text={teaser} mark={e.mark} />
              </p>
            )}
          </>
        ),
      },
    ];
    if (e.outcomes > 0 || deep)
      tabs.push({ key: "paths", kind: "locked", label: "결과에 따라", content: <PathsLocked peek={e.result ? undefined : e.peek} count={e.outcomes} deep={e.result ? undefined : deep} /> });
    if (!small) tabs.push(...reactionPart(e));
    if (figures.length && !small) tabs.push({ key: "numbers", label: "수치로 보면", content: <Figures list={figures} /> });
    return (
      <EventBlock
        key={e.k}
        k={e.k}
        title={e.title}
        first={first}
        size={small ? "small" : e.key ? "key" : undefined}
        bell={followable(e, !!e.result, c.today, hour, yesterday) ? <ResultFollowButton start={preview.start} index={-1} premium={false} /> : null}
        tabs={tabs}
      />
    );
  };
  const pages: DayPage[] = days.map((d, i) => ({
    ...pageHead(d, c.today, events, hasResult),
    content: (
      <>
        <DayFacts day={d} past={preview.dayPast} />
        {d.ks.map((k, j) => block(events.find((e) => e.k === k)!, j === 0))}
        {/* 권유는 가린 칸 바로 아래, 그날 첫 일정 이야기로(2026-12-26 시안) */}
        {d.ks.length > 0 && <FreeMore event={events.find((e) => e.k === d.ks[0])!} />}
        {/* 이날 마감은 Free에게도 다 연다(2026-12-19 점검 R5 → '지금 해도 되는 것들 진행해'). 2026-12-05 '수치는 은근히 가리라고'로 원·달러·국고채를 흐렸지만
            어디서나 무료로 보는 시세라 사고 싶게 만들지 못하고 '이것까지 막나'만 남는다. 결과 한마디·왜는 그대로 가린다 */}
        <DayCloseSection cells={dayClose(c.markets, d.date, c.today)} />
        {i === days.length - 1 && <NextWeek start={c.start} releases={c.releases} free />}
      </>
    ),
  }));
  return (
    <>
      <AheadDays headline={preview.headline} keyDay={keyDayOf(events, days, hasResult)} nav={c.nav} pages={pages} initial={firstDay(days, c.today, c.openEvent)} openEvent={c.openEvent} />
      <div className="mt-11">
        <ReportAppHint />
      </div>
    </>
  );
}

/**
 * 일정 한 편: 머리(이름 크게·관점 보통 + 결과 알림 종) → 탭. 날짜는 위 날짜 칸에 있어 머리에 다시 쓰지 않는다(2026-12-10 사용자 '날짜가 중복되어 나와, 타이틀이 위로').
 * 머리 아래 탭(결과 맞히기 O/X는 2026-12-26 없앴다: 2주 동안 고른 사람 2명, 사용자 '모두 다 해'). 같은 날 둘째 일정부터는 위에 연한 남색 띠(화면 폭 가득 10px)로 나눈다. 일정 이름은 망고 작은 줄, 걸린 것은 24px(2026-12-12 10안, 사용자 '10안으로 진행해')
 */
function EventBlock({ k, title, first, size, unlock = false, bell, tabs }: { k: number; title: string; first: boolean; /** key: 이번 주 승부처, small: 승부처가 따로 있는 주의 나머지 일정 */ size?: "key" | "small"; unlock?: boolean; bell: ReactNode; tabs: EventPart[] }) {
  const t = splitTitle(title);
  return (
    <article
      data-event={k}
      data-unlock-event={unlock ? "" : undefined}
      className={`scroll-mt-[calc(58px+62px+env(safe-area-inset-top))] lg:scroll-mt-[74px] ${first ? "pt-5" : "-mx-5 mt-8 border-t-[10px] border-band px-5 pt-7"}`}
    >
      <div className="flex items-start justify-between gap-2">
        {/* 큰 제목은 걸린 것과 파장(헤드라인), 일정 이름은 그 위에 작게(2026-12-10 사용자 '메인 타이틀들이 너무 단조로운 사실들만') */}
        <h2 className="min-w-0 break-keep">
          {(t.angle || size === "key") && (
            <span className="block text-[14px] font-extrabold leading-[1.4] tracking-[-0.02em] text-mango-deep">
              {size === "key" ? "이번 주 승부처" : t.name}
              {size === "key" && t.angle && <span className="ml-2 text-ink">{t.name}</span>}
            </span>
          )}
          <span className={`block font-black leading-[1.38] tracking-[-0.045em] text-balance ${size === "small" ? "text-[20px]" : "text-[24px]"} ${t.angle || size === "key" ? "mt-1.5" : ""}`}>
            <Phrases text={t.angle || t.name} />
          </span>
        </h2>
        {bell && <div className="-mr-2.5 mt-0.5 shrink-0">{bell}</div>}
      </div>
      {/* 핵심·결과에 따라·수치로 보면·관련 기사를 차례로(2026-12-25 사용자 '탭으로 분리하지말자'). 혜택 보기 1단계엔 '결과에 따라'가 그 자리에서 풀린다 */}
      <EventSections parts={tabs} />
    </article>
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

/**
 * 이날 마감(한국은행 ECOS 일별 값, 예전 수치로 보면 탭을 날짜별로): 코스피·원·달러·국고채 3년의 그날 값과 전 거래일 대비. 오늘 아직 값이 없으면 '장 중'(장이 끝난 뒤엔 '집계 중').
 * 일정 아래에 둔다(2026-12-10 사용자 '타이틀이 위로 가야지'). Free도 같은 값을 본다(2026-12-19까지는 첫 칸만 보이고 나머지는 흐렸다)
 */
function DayCloseSection({ cells }: { cells: DayCloseCell[] }) {
  if (!cells.length) return null;
  const closed = kstMinutes() >= 15 * 60 + 30;
  return (
    // 일정과는 연한 남색 띠로 나눈다(10안)
    <section aria-label="이날 마감" className="-mx-5 mt-8 border-t-[10px] border-band px-5 pt-6">
      <SubHead title="이날 마감" note="한국은행 ECOS" />
      <dl className="mt-3 grid gap-x-3 border-t border-line pt-4" style={{ gridTemplateColumns: `repeat(${cells.length}, minmax(0, 1fr))` }}>
        {cells.map((c) => (
          <div key={c.key} className="min-w-0">
            <dt className="text-[13.5px] font-semibold text-sub">{c.name}</dt>
            {"pending" in c ? (
              <dd className="mt-1 text-[15px] font-bold text-sub">{closed ? "집계 중" : "장 중"}</dd>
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
            <span className="whitespace-nowrap text-[13px] font-bold tabular-nums text-mango-deep">{free && n.time && !/^새해|배당|만기|휴장|단축|미국 장/.test(n.label) ? <Fuzz fake="밤 10:30" num /> : n.time}</span>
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
              <span className="mt-0.5 block break-keep text-[13.5px] font-medium leading-[1.55] text-ink/80">{free ? <Fuzz fake="지난주 일정 결과 한 줄 정리" /> : keepNumbers(r.result)}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Free: 그날 일정 아래 권유. 기능을 늘어놓지 않고 그 일정을 묻는다(2026-12-02 '권유 문구는 묻고 답하기', 2026-12-26 시안) */
function FreeMore({ event }: { event: Pick<OutlookEvent, "title" | "tags"> }) {
  const [after, ask] = askAbout(event);
  return (
    <section aria-label="Premium 안내" className="mt-7 border-t border-line pt-6">
      <h2 className="break-keep text-[19px] font-black leading-[1.45] tracking-[-0.035em]">
        {after}
        <br />
        {ask}
      </h2>
      <Link href="/premium?from=report_end" className="btn mt-4 h-[52px] w-full">
        네, Premium으로 볼게요
      </Link>
    </section>
  );
}

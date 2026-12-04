"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ownTitle } from "@maengo/core/issue";
import { kstDate } from "@maengo/core/kst";
import { IconChevronRight } from "@/components/icons";
import { ResultFollowButton } from "@/components/report/ResultFollowButton";
import { useProfile } from "@/components/providers/ProfileProvider";
import { useToday } from "@/components/providers/TodayProvider";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { showGains, type GainShow } from "@/lib/gains";
import { withBase } from "@/lib/base-path";
import { figureText, keepNumbers } from "@/lib/insight-card";
import { dDay, figureParts, marketTile, railDate, railItems, withoutDate, type RailItem, type WeekEvent } from "@/lib/issue-view";
import { setTourState, subscribeTour, tourState, TOUR_CLOSE_INSIGHT_EVENT, TOUR_FOLLOW_EVENT } from "@/lib/premium-tour";
import type { BriefingInsight } from "@/lib/server/briefing-insight";
import { CheckMark, DIR_TEXT, Spark, WatchBell } from "./parts";
import { IssueSheet, type IssueTab } from "./IssueSheet";

/**
 * 오늘의 이슈 분석 숫자판(형식 21, 2026-12-04 시안 '머리 B' 화면). 머리(제목 + 근거 그래프) 아래에서
 * ① '오늘의 이슈 분석' 칸 2×2(흐름 하나가 칸 하나: 이름표·큰 숫자·읽는 법, 흰 칸) → ② '전세·미국 주식으로 보면' 남색 칸(큰 숫자 흰색)
 * → ③ 이번 주 일정 D-day 줄기(결과 알림 종). 칸·머리를 누르면 탭 시트(핵심·수치로 보면·다음에 볼 것·관련 소식).
 * 사용자: 'A안은 스크롤이 너무 길어 오늘 소식을 안 보게 된다, 시각적으로·수치적으로·핵심만', '한 페이지에 다 나오는 건 가독성·사용성이 없다 → 탭으로'.
 * 예전 형식(20까지)으로 만든 인사이트도 같은 칸으로 보인다(유형·판단이 없으면 큰 숫자 또는 제목).
 * 머리(InsightHead)는 다른 Suspense 자리라서 머리를 누르면 창 이벤트(ISSUE_OPEN_EVENT)로 여기에 연다
 */

/** 머리 근거 그래프·사진을 누르면 보내는 창 이벤트(detail: { flow, tab }) */
export const ISSUE_OPEN_EVENT = "maengo:open-issue";

export function IssueBoard({ insight, week, personalOff }: { insight: BriefingInsight; week: WeekEvent[]; personalOff: boolean }) {
  const { data } = useToday();
  const premium = useProfile().plan === "plus";
  const toast = useToast();
  const [open, setOpen] = useState<number | null>(null);
  const [tab, setTab] = useState<IssueTab>("core");
  /** 연 흐름·'결과 알림'을 누른 확인거리(서버 briefing_insights.data.marks와 같은 모양) */
  const [marks, setMarks] = useState<NonNullable<BriefingInsight["marks"]>>(insight.marks ?? {});
  const sentOpen = useRef(new Set<number>());
  const flows = insight.flows;
  const today = kstDate();

  const mark = (body: { kind: "open" | "follow" | "unfollow"; flow: number; text?: string }) =>
    fetch(withBase("/api/insight/mark"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ date: data.date, slot: data.slot ?? "am", ...body }),
    })
      .then((r) => (r.ok ? (r.json() as Promise<{ marks?: BriefingInsight["marks"]; push?: "on" | "premium" | "limit" | "off"; gains?: GainShow["gains"] }>) : null))
      .then((j) => {
        // 상세를 처음 열면 경제 능력치가 올라 아래에서 올라온다(2026-12-03)
        showGains(j?.gains);
        return j;
      })
      .catch(() => null);

  // 연 것을 남긴다(흐름마다 한 번, 2026-11-28 상세를 여는지 몰랐다)
  const openFlow = (k: number, t: IssueTab = "core") => {
    if (!flows[k]) return;
    setTab(t);
    setOpen(k);
    if (sentOpen.current.has(k) || marks.opened?.includes(k)) return;
    sentOpen.current.add(k);
    void mark({ kind: "open", flow: k });
  };
  // '결과 알림': 바로 바꿔 보이고 서버가 남긴 값으로 맞춘다(못 남기면 되돌린다). quiet면 알림 글을 띄우지 않는다(한꺼번에 켤 때)
  const follow = async (k: number, text: string, on: boolean, quiet = false) => {
    const before = marks;
    const rest = (marks.follow ?? []).filter((x) => !(x.flow === k && x.text === text));
    setMarks({ ...marks, follow: on ? [...rest, { flow: k, text }] : rest });
    const res = await mark({ kind: on ? "follow" : "unfollow", flow: k, text });
    setMarks(res?.marks ?? before);
    if (quiet) return !!res?.marks;
    if (!res?.marks) toast.showError("결과 알림을 바꾸지 못했어요");
    else toast.showError(!on ? "결과 알림을 껐어요" : res.push === "limit" ? "다음 브리핑에서 먼저 알려 드릴게요" : "결과 나오면 알려 드릴게요");
    return !!res?.marks;
  };

  // 머리(제목·근거 그래프)를 누르면 그 흐름을 연다
  useEffect(() => {
    const onOpen = (e: Event) => {
      const d = (e as CustomEvent<{ flow?: number; tab?: IssueTab }>).detail;
      openFlow(d?.flow ?? 0, d?.tab ?? "core");
    };
    window.addEventListener(ISSUE_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(ISSUE_OPEN_EVENT, onOpen);
  });

  // Premium 혜택 보기 2단계(lib/premium-tour.ts): 다음에 확인할 것이 있는 첫 이슈를 '다음에 볼 것' 탭으로 열고, 안내 카드의 '네, 받을게요'면 결과 알림을 모두 켠다
  useEffect(() => {
    const firstWatch = flows.findIndex((f) => !!f.watch?.length);
    const openForTour = () => {
      const t = tourState();
      if (!t || t.step !== 2 || t.insightOpened) return;
      if (firstWatch < 0) return setTourState({ ...t, step: 3, played: [...t.played, 2] });
      setTourState({ ...t, insightOpened: true });
      openFlow(firstWatch, "next");
    };
    const followAll = async () => {
      const k = open ?? firstWatch;
      if (k < 0) return;
      if (open === null) openFlow(k, "next");
      else setTab("next");
      const already = new Set((marks.follow ?? []).filter((x) => x.flow === k).map((x) => x.text));
      let ok = true;
      for (const text of flows[k]?.watch ?? []) if (!already.has(text)) ok = (await follow(k, text, true, true)) && ok;
      toast.showError(ok ? "결과 나오면 알려 드릴게요" : "결과 알림을 다 켜지 못했어요");
    };
    const onFollowAll = () => void followAll();
    const close = () => setOpen(null);
    openForTour();
    const off = subscribeTour(openForTour);
    window.addEventListener(TOUR_FOLLOW_EVENT, onFollowAll);
    window.addEventListener(TOUR_CLOSE_INSIGHT_EVENT, close);
    return () => {
      off();
      window.removeEventListener(TOUR_FOLLOW_EVENT, onFollowAll);
      window.removeEventListener(TOUR_CLOSE_INSIGHT_EVENT, close);
    };
  });

  if (!flows.length) return null;
  const opened = open === null ? null : flows[open];
  const own = insight.own ?? [];
  const rail = railItems(week, flows, today);
  const followedOf = (k: number) => (marks.follow ?? []).filter((x) => x.flow === k).map((x) => x.text);

  return (
    <section aria-labelledby="flows-title" className="mt-[18px] px-1.5">
      <h2 id="flows-title" className="text-[17px] font-extrabold tracking-[-0.035em]">
        오늘의 이슈 분석
      </h2>
      <ul aria-label="오늘의 이슈 분석 칸" className="mt-2.5 grid grid-cols-2 gap-2">
        {flows.map((f, k) => (
          // 이슈가 홀수면 마지막 칸은 가로로 길게(2026-12-04 사용자 'ui 균형이 안 맞잖아')
          <IssueTile key={`${k}:${f.title}`} flow={f} today={today} wide={flows.length % 2 === 1 && k === flows.length - 1} onOpen={() => openFlow(k)} />
        ))}
      </ul>

      {own.length > 0 && (
        <section aria-labelledby="own-title" className="mt-4">
          <h2 id="own-title" className="text-[15px] font-extrabold tracking-[-0.03em]">
            {ownTitle(own)}
          </h2>
          <ul className="mt-2 grid grid-cols-2 gap-2">
            {own.map((c) => {
              // 이 칸의 지표가 나온 이슈가 있으면 그 이슈의 '수치로 보면'을 연다
              const k = flows.findIndex((f) => f.markets?.some((m) => m.key === c.market));
              const body = (
                <>
                  {/* 여는 이슈가 있으면 오른쪽 위에 꺾쇠(누름 표시 1) */}
                  {k >= 0 && <IconChevronRight className="absolute right-3 top-3.5 size-4 text-white/55 [stroke-width:2.4]" />}
                  <span className="block text-[13px] font-extrabold text-[#FFC23D]">{c.label}</span>
                  <span className="mt-0.5 block text-[26px] font-extrabold leading-[1.2] tracking-[-0.04em] tabular-nums">
                    {c.value}
                    <small className="ml-px text-[15px]">{c.unit}</small>
                  </span>
                  <span className="mt-1 block break-keep text-[12.5px] font-semibold leading-[1.45] text-white/78 tabular-nums">{c.note}</span>
                </>
              );
              // 남색 칸은 밝기 설정과 상관없이 같은 색(흰 글자). keep-light는 글자색을 남색으로 덮어서 쓰지 않는다
              const cls = "relative block h-full w-full rounded-[18px] bg-[#1F2340] px-3.5 pb-3.5 pt-3 text-left text-white";
              return (
                <li key={c.key}>
                  {k >= 0 ? (
                    <button type="button" aria-haspopup="dialog" onClick={() => openFlow(k, "numbers")} className={`${cls} active:scale-[0.99] motion-reduce:active:scale-100`}>
                      {body}
                    </button>
                  ) : (
                    <div className={cls}>{body}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {(rail.length > 0 || !!insight.followups?.length) && (
        <WeekRail
          items={rail}
          results={insight.followups ?? []}
          today={today}
          premium={premium}
          followed={(k, text) => followedOf(k).includes(text)}
          onFollow={(k, text, on) => void follow(k, text, on)}
        />
      )}

      <Sheet frame title={opened?.title ?? ""} open={!!opened} onClose={() => setOpen(null)}>
        {opened && open !== null && (
          <IssueSheet
            key={open}
            insight={insight}
            flow={opened}
            index={open}
            tab={tab}
            onTab={setTab}
            followed={followedOf(open)}
            onFollow={(text, on) => void follow(open, text, on)}
            premium={premium}
            personalOff={personalOff}
            onClose={() => setOpen(null)}
            next={open < flows.length - 1 ? { title: flows[open + 1]!.title, open: () => openFlow(open + 1) } : undefined}
          />
        )}
      </Sheet>
    </section>
  );
}

/**
 * 숫자판 칸 하나(2026-12-04 시안 TplTiles): 이름표(+ 한 달 작은 선) → 큰 숫자(오르면 빨강·내리면 파랑, 부호 없는 숫자는 검정) → 읽는 법 한 줄.
 * 큰 숫자는 소식 글 속 숫자(figure) → ECOS 지표 → 다가올 일정이면 D-day → 판단 낱말 차례. 칸 전체가 탭 시트 버튼
 */
function IssueTile({ flow, today, wide = false, onOpen }: { flow: BriefingInsight["flows"][number]; today: string; wide?: boolean; onOpen: () => void }) {
  const due = flow.kind === "schedule" ? flow.watchDates?.find(Boolean) : undefined;
  const fig = flow.figure ? figureParts(figureText(flow.figure.value)) : null;
  const mt = !fig && flow.markets?.[0] ? marketTile(flow.markets[0]) : null;
  let big: React.ReactNode;
  let cap: React.ReactNode;
  let spark: React.ReactNode = null;
  if (due && daysAhead(due, today)) {
    big = <span className="text-mango-deep">{dDay(due, today)}</span>;
    cap = flow.figure ? `${flow.figure.label} ${figureText(flow.figure.value)}` : withoutDate(flow.watch?.[0] ?? flow.claim ?? "");
  } else if (fig) {
    big = (
      <span className={DIR_TEXT[fig.dir]}>
        {fig.num}
        {fig.unit && <small className="ml-px text-[15px]">{fig.unit}</small>}
      </span>
    );
    cap = flow.figureNote || flow.figure!.label;
  } else if (mt) {
    big = (
      <>
        {mt.num}
        {mt.unit && <small className="ml-px text-[15px]">{mt.unit}</small>}
      </>
    );
    cap = (
      <>
        <b className={`font-extrabold ${DIR_TEXT[mt.dir]}`}>{mt.move}</b> {mt.cap}
      </>
    );
    spark = <Spark values={mt.spark} dir={mt.dir} label={`${mt.label} 한 달 흐름`} />;
  } else {
    big = <span className="text-[19px]">{flow.stance || flow.title}</span>;
    cap = flow.claim || flow.fact || "";
  }
  const bigNode = <span className={`block text-[24px] font-extrabold leading-[1.25] tracking-[-0.04em] tabular-nums text-ink ${wide ? "shrink-0" : "mt-px"}`}>{big}</span>;
  const capNode = <span className={`line-clamp-2 break-keep text-[12.5px] font-semibold leading-[1.45] text-ink/80 tabular-nums ${wide ? "min-w-0" : "mt-0.5"}`}>{typeof cap === "string" ? keepNumbers(cap) : cap}</span>;
  return (
    <li className={`flex ${wide ? "col-span-2" : ""}`}>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={onOpen}
        className="flex w-full flex-col rounded-2xl border border-line bg-paper px-3 pb-3 pt-2.5 text-left active:scale-[0.99] motion-reduce:active:scale-100"
      >
        {/* 이름표 줄: 이름 + 한 달 작은 선, 오른쪽 끝에 누르면 열린다는 꺾쇠(2026-12-04 사용자가 고른 누름 표시 1) */}
        <span className="flex min-h-4 items-center gap-1.5 text-[12px] font-bold text-sub">
          <span className="truncate">{flow.title}</span>
          {spark}
          <IconChevronRight className="ml-auto size-4 shrink-0 text-faint [stroke-width:2.4]" />
        </span>
        {/* 가로로 긴 칸(이슈가 홀수일 때 마지막)은 큰 숫자와 읽는 법을 나란히, 위아래 가운데로(사용자: 균형이 안 맞는다) */}
        {wide ? (
          <span className="mt-1 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3.5">
            {bigNode}
            {capNode}
          </span>
        ) : (
          <>
            {bigNode}
            {capNode}
          </>
        )}
      </button>
    </li>
  );
}

/** 오늘이거나 앞으로의 날짜 */
const daysAhead = (date: string, today: string) => date >= today;

/**
 * 이번 주 일정 D-day 줄기(2026-12-04 시안): 왼쪽 D-day와 날짜, 가운데 점과 선(오늘 일정은 망고 점), 오른쪽 일정 이름·볼 숫자, 끝에 결과 알림 종.
 * 리포트 일정의 종은 리포트와 같은 결과 알림(ResultFollowButton), 이슈 확인거리의 종은 이슈 분석 결과 알림. Free는 종 위 왕관 → Premium 안내.
 * 지난 브리핑 확인거리의 결과(형식 20 followups)는 맨 위 줄로: D-day 자리에 망고 체크, 확인거리 → 결과 한 문장, 누르면 그 소식.
 * 예전엔 숫자판 위에 '지난번 확인하기로 한 것' 칸이 따로 있었다(2026-12-04 사용자 '설명글은 넣지 마, 아이콘으로 대체할 수 있는 건 아이콘으로')
 */
function WeekRail({
  items,
  results,
  today,
  premium,
  followed,
  onFollow,
}: {
  items: RailItem[];
  results: NonNullable<BriefingInsight["followups"]>;
  today: string;
  premium: boolean;
  followed: (flow: number, text: string) => boolean;
  onFollow: (flow: number, text: string, on: boolean) => void;
}) {
  const { data } = useToday();
  const total = results.length + items.length;
  return (
    <section aria-labelledby="week-rail-title" className="mt-[18px]">
      <h2 id="week-rail-title" className="text-[15px] font-extrabold tracking-[-0.03em]">
        이번 주 일정
      </h2>
      <ol className="mt-2.5">
        {results.map((r, k) => {
          const token = data.items.find((i) => i.clusterId === r.id)?.token;
          const last = k === total - 1;
          const row = (
            <>
              <span className="flex pt-px">
                <CheckMark className="size-[22px]" />
                <span className="sr-only">결과 나옴</span>
              </span>
              <span aria-hidden="true" className="relative flex h-full justify-center">
                <span className="relative z-[1] mt-[7px] size-2.5 rounded-full bg-mango-dark" />
                {!last && <span className="absolute -bottom-0 top-[18px] w-[1.5px] bg-line" />}
              </span>
              <span className={`min-w-0 pt-0.5 ${last ? "" : "pb-3.5"}`}>
                <span className="block break-keep text-[14.5px] font-extrabold leading-[1.35] tracking-[-0.03em] text-ink">{keepNumbers(withoutDate(r.watch))}</span>
                <span className="mt-px block break-keep text-[12.5px] font-semibold leading-[1.45] text-ink/75 tabular-nums">{keepNumbers(r.result)}</span>
              </span>
              <span className="flex justify-end pt-0.5">{token && <IconChevronRight className="size-4 text-faint" />}</span>
            </>
          );
          const grid = "grid grid-cols-[58px_14px_minmax(0,1fr)_44px] items-start gap-x-2";
          return (
            <li key={`r:${r.watch}`}>
              {token ? (
                <Link href={`/article/${token}`} className={`${grid} no-underline`}>
                  {row}
                </Link>
              ) : (
                <div className={grid}>{row}</div>
              )}
            </li>
          );
        })}
        {items.map((it, i) => {
          const k = results.length + i;
          const now = it.date <= today;
          const last = k === total - 1;
          return (
            <li key={it.key} className="grid grid-cols-[58px_14px_minmax(0,1fr)_44px] items-start gap-x-2">
              <span className="pt-0.5">
                <span className={`block text-[15px] font-extrabold leading-[1.3] tracking-[-0.03em] tabular-nums ${now ? "text-mango-deep" : "text-ink"}`}>{dDay(it.date, today)}</span>
                <span className="block text-[11.5px] font-semibold leading-[1.35] text-sub">{railDate(it.date, today)}</span>
              </span>
              <span aria-hidden="true" className="relative flex h-full justify-center">
                <span className={`relative z-[1] mt-[7px] size-2.5 rounded-full ${now ? "bg-mango-dark" : "bg-line-dark"}`} />
                {!last && <span className="absolute -bottom-0 top-[18px] w-[1.5px] bg-line" />}
              </span>
              <span className={`min-w-0 pt-0.5 ${last ? "" : "pb-3.5"}`}>
                <span className="block break-keep text-[14.5px] font-extrabold leading-[1.35] tracking-[-0.03em] text-ink">{keepNumbers(it.title)}</span>
                {it.sub && <span className="mt-px block break-keep text-[12.5px] font-semibold leading-[1.45] text-ink/75 tabular-nums">{keepNumbers(it.sub)}</span>}
              </span>
              <span className="-mt-1.5 flex justify-end">
                {it.follow.kind === "report" ? (
                  it.follow.open ? <ResultFollowButton start={it.follow.start} index={it.follow.index} initialOn={it.follow.on} premium={premium} /> : null
                ) : (
                  <WatchBell on={followed(it.follow.flow, it.follow.text)} premium={premium} onToggle={(on) => onFollow((it.follow as { flow: number }).flow, (it.follow as { text: string }).text, on)} />
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

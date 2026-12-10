"use client";

import { AnchorButton } from "@/components/today/AnchorButton";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ownTitle } from "@maengo/core/issue";
import { kstDate } from "@maengo/core/kst";
import { IconChevronRight } from "@/components/icons";
import { ResultFollowButton } from "@/components/report/ResultFollowButton";
import { useProfile } from "@/components/providers/ProfileProvider";
import { useToday } from "@/components/providers/TodayProvider";
import { Sheet } from "@/components/ui/Sheet";
import { Signed } from "@/components/ui/Signed";
import { useToast } from "@/components/ui/Toast";
import { showGains, type GainShow } from "@/lib/gains";
import { track } from "@/lib/analytics";
import { withBase } from "@/lib/base-path";
import { arrowSign, figureText, keepNumbers } from "@/lib/insight-card";
import { DIR_TEXT, dDay, figureParts, marketTile, railDate, railItems, railResults, withoutDate, type RailItem, type WeekEvent } from "@/lib/issue-view";
import { setTourState, subscribeTour, tourState, TOUR_CLOSE_INSIGHT_EVENT, TOUR_FOLLOW_EVENT } from "@/lib/premium-tour";
import type { BriefingInsight } from "@/lib/server/briefing-insight";
import { ISSUE_OPEN_WATCH_EVENT, startTour as startFeatureTour, useTourSeen } from "../FeatureTour";
import { CheckMark, WatchBell } from "./parts";
import { IssueSheet, type IssueTab } from "./IssueSheet";

/**
 * 오늘의 이슈 분석 숫자판(형식 21, 2026-12-04 시안 '머리 B' 화면). 머리(제목 + 근거 그래프) 아래에서
 * ① '오늘의 이슈 분석' 줄(흐름 하나가 줄 하나: 왼쪽 이름·핵심 한 줄, 오른쪽 숫자. 2026-12-04 사용자 '가독성 좋게, 카드 형태가 아니어도 돼' → 1안) → ② '전세·미국 주식으로 보면' 남색 칸(큰 숫자는 오르면 빨강·내리면 파랑)
 * → ③ 이번 주 일정 D-day 줄기(결과 알림 종). 칸·머리를 누르면 탭 시트(핵심·수치로 보면·다음에 볼 것·관련 소식).
 * 사용자: 'A안은 스크롤이 너무 길어 오늘 소식을 안 보게 된다, 시각적으로·수치적으로·핵심만', '한 페이지에 다 나오는 건 가독성·사용성이 없다 → 탭으로'.
 * 예전 형식(20까지)으로 만든 인사이트도 같은 줄로 보인다(숫자·판단이 없으면 오른쪽 없이 이름과 한 줄만).
 * 머리(InsightHead)는 다른 Suspense 자리라서 머리를 누르면 창 이벤트(ISSUE_OPEN_EVENT)로 여기에 연다
 */

/** 머리 근거 그래프·사진을 누르면 보내는 창 이벤트(detail: { flow, tab }) */
export const ISSUE_OPEN_EVENT = "maengo:open-issue";
/** 알림이 열어 달라고 한 이슈(이 탭 sessionStorage)와 기다리는 시간 */
const OPEN_ISSUE_KEY = "maengo_open_issue";
const OPEN_ISSUE_MS = 120_000;


export function IssueBoard({ insight, week, personalOff }: { insight: BriefingInsight; week: WeekEvent[]; personalOff: boolean }) {
  const { data, game } = useToday();
  const premium = useProfile().plan === "plus";
  const router = useRouter();
  // 시트 안 항목(두 번째)을 아직 받는 중이면 다 될 때까지 기다렸다가 화면을 새로 그린다(2026-12-06 두 번에 나눠 받기, api/insight/details)
  const pendingDetail = insight.detail === "pending";
  useEffect(() => {
    if (!pendingDetail) return;
    let alive = true;
    fetch(withBase(`/api/insight/details?d=${data.date}&slot=${data.slot ?? "am"}`))
      .then((res) => (res.ok ? (res.json() as Promise<{ done?: boolean }>) : null))
      .then((j) => {
        if (alive && j?.done) router.refresh();
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [pendingDetail, data.date, data.slot, router]);
  const toast = useToast();
  const [open, setOpen] = useState<number | null>(null);
  const [tab, setTab] = useState<IssueTab>("core");
  /** 연 흐름·'결과 알림'을 누른 확인거리(서버 briefing_insights.data.marks와 같은 모양) */
  const [marks, setMarks] = useState<NonNullable<BriefingInsight["marks"]>>(insight.marks ?? {});
  const sentOpen = useRef(new Set<number>());
  const flows = insight.flows;
  const today = kstDate();

  // 처음 온 회원(가입 선물이 있는 7일)의 기능 안내(../FeatureTour.tsx)는 이 판(앵커 버튼)이 그려진 뒤에 시작한다.
  // 예전엔 오늘 화면(TodayList)에서 소식이 들어오자마자 시작해, 이슈 분석을 만드는 몇 초 동안 짚을 곳 없이 어두운 화면만 있었다(2026-12-08 갤럭시 사용자).
  // 다음에 확인할 것이 있는 이슈가 없으면 이슈 시트(종) 단계를 뺀다(12-10부터 알림 묻기 다음 3단계)
  const tourSeen = useTourSeen();
  const newMember = !!data.signupGift;
  const hasWatch = flows.some((f) => !!f.watch?.length);
  useEffect(() => {
    if (newMember && game.total > 0 && flows.length > 0 && !tourSeen) startFeatureTour({ watch: hasWatch });
  }, [newMember, game.total, flows.length, tourSeen, hasWatch]);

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

  // 연 것을 남긴다(흐름마다 한 번, 2026-11-28 상세를 여는지 몰랐다). GA4엔 열 때마다(where: 기능 안내·혜택 보기가 연 것은 tour, 2026-12-08)
  const openFlow = (k: number, t: IssueTab = "core", where?: "tour") => {
    if (!flows[k]) return;
    track("issue_open", { kind: t, count: k + 1, where });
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

  // 출퇴근 알림을 눌러 왔으면 알림에 쓴 이슈(?issue=0, 그날·그 때 브리핑일 때만)를 바로 연다(2026-12-04 점검: 알림을 눌러도 오늘 화면 맨 위로만 갔다).
  // 앱이 켜져 있던 채로 누르면 주소가 먼저 바뀌고 화면 소식(TodayProvider)은 뒤이어 새로 온다(lib/native/shell.ts go: push 뒤 refresh).
  // 그래서 표시는 이 탭의 sessionStorage에 옮겨 두고(이 판이 새로 그려져도 남게) 주소에서는 바로 지운 뒤, 화면 소식이 그 브리핑이 되면 연다(2분 지나면 버린다).
  // 주소는 pipeline/src/deliveries.ts messageFor
  const params = useSearchParams();
  const want = params.get("issue");
  useEffect(() => {
    if (want === null) return;
    try {
      sessionStorage.setItem(OPEN_ISSUE_KEY, JSON.stringify({ k: Number(want), d: params.get("d"), slot: params.get("slot") ?? "am", at: Date.now() }));
    } catch {}
    const url = new URL(window.location.href);
    for (const key of ["issue", "d", "slot"]) url.searchParams.delete(key);
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    // 알림 표시가 바뀔 때만 다시 본다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want]);
  useEffect(() => {
    let pending: { k: number; d: string | null; slot: string; at: number } | null = null;
    try {
      pending = JSON.parse(sessionStorage.getItem(OPEN_ISSUE_KEY) ?? "null");
    } catch {}
    if (!pending) return;
    const drop = () => {
      try {
        sessionStorage.removeItem(OPEN_ISSUE_KEY);
      } catch {}
    };
    if (Date.now() - pending.at > OPEN_ISSUE_MS) return drop();
    // 아직 앞 브리핑의 화면이면 새 소식이 올 때까지 기다린다(이 효과는 다시 그려질 때마다 본다)
    if (pending.d !== data.date || pending.slot !== (data.slot ?? "am")) return;
    drop();
    const k = pending.k;
    if (!Number.isInteger(k) || !flows[k]) return;
    // 화면이 그려진 다음 연다(머리를 눌렀을 때와 같은 창 이벤트). 지우지 않는다(다시 그려져도 한 번은 열리게)
    window.setTimeout(() => window.dispatchEvent(new CustomEvent(ISSUE_OPEN_EVENT, { detail: { flow: k, tab: "core" } })), 0);
  });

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
      openFlow(firstWatch, "next", "tour");
    };
    const followAll = async () => {
      const k = open ?? firstWatch;
      if (k < 0) return;
      if (open === null) openFlow(k, "next", "tour");
      else setTab("next");
      const already = new Set((marks.follow ?? []).filter((x) => x.flow === k).map((x) => x.text));
      let ok = true;
      for (const text of flows[k]?.watch ?? []) if (!already.has(text)) ok = (await follow(k, text, true, true)) && ok;
      toast.showError(ok ? "결과 나오면 알려 드릴게요" : "결과 알림을 다 켜지 못했어요");
    };
    const onFollowAll = () => void followAll();
    const close = () => setOpen(null);
    const onOpenWatch = () => {
      if (firstWatch >= 0) openFlow(firstWatch, "next", "tour");
    };
    openForTour();
    const off = subscribeTour(openForTour);
    window.addEventListener(TOUR_FOLLOW_EVENT, onFollowAll);
    window.addEventListener(TOUR_CLOSE_INSIGHT_EVENT, close);
    window.addEventListener(ISSUE_OPEN_WATCH_EVENT, onOpenWatch);
    return () => {
      off();
      window.removeEventListener(TOUR_FOLLOW_EVENT, onFollowAll);
      window.removeEventListener(TOUR_CLOSE_INSIGHT_EVENT, close);
      window.removeEventListener(ISSUE_OPEN_WATCH_EVENT, onOpenWatch);
    };
  });

  if (!flows.length) return null;
  const opened = open === null ? null : flows[open];
  const own = insight.own ?? [];
  // 같은 일정은 한 줄만(결과 줄끼리, 결과가 나온 일정의 D-day 줄, 이름만 다른 일정 줄, 2026-12-10)
  const results = railResults(insight.followups);
  const rail = railItems(week, flows, today, 4, results);
  const followedOf = (k: number) => (marks.follow ?? []).filter((x) => x.flow === k).map((x) => x.text);

  return (
    <section aria-labelledby="flows-title" className="mt-[18px] px-1.5">
      {/* 제목 옆 '앵커 브리핑' 버튼: 누르면 플레이어가 앵커 브리핑으로 펼쳐져 재생(2026-12-06) */}
      <div className="flex items-center justify-between gap-3">
        <h2 id="flows-title" className="text-[17px] font-extrabold tracking-[-0.035em]">
          오늘의 이슈 분석
        </h2>
        <AnchorButton />
      </div>
      <ul aria-label="오늘의 이슈 분석" className="mt-1 divide-y divide-line">
        {flows.map((f, k) => (
          <IssueRow key={`${k}:${f.title}`} flow={f} today={today} onOpen={() => openFlow(k)} />
        ))}
      </ul>

      {own.length > 0 && (
        <section aria-labelledby="own-title" className="mt-4">
          <h2 id="own-title" className="text-[15px] font-extrabold tracking-[-0.03em]">
            {ownTitle(own)}
          </h2>
          <ul className="mt-2 grid grid-cols-2 gap-2">
            {own.map((c, i) => {
              // 이 칸의 지표가 나온 이슈가 있으면 그 이슈의 '수치로 보면'을 연다
              const k = flows.findIndex((f) => f.markets?.some((m) => m.key === c.market));
              const signed = arrowSign(c.value);
              // 남색 칸 위 밝은 빨강(오름)·파랑(내림): 부호·숫자·단위 모두 같은 색, 방향이 없으면 흰색
              const navyTone = signed.includes("▲") ? "text-[#FF5C66]" : signed.includes("▼") ? "text-[#5B9BFF]" : "";
              // 칸이 홀수면 마지막 칸이 두 열을 다 쓴다(2026-12-06 사용자 '홀수인 경우에도 넓이 조절해서 UI가 깨지지 않게': 하나면 반쪽만 차고 오른쪽이 비었다).
              // 넓은 칸은 숫자 옆에 설명을 둔다(같은 날 '수치 옆으로 텍스트 보여지게, 줄 낭비다 빈 공간이 많아')
              const wide = own.length % 2 === 1 && i === own.length - 1;
              const head = (
                <>
                  <span className="block text-[13px] font-extrabold text-[#FFC23D]">{c.label}</span>
                  <span className={`mt-0.5 block whitespace-nowrap text-[26px] font-extrabold leading-[1.2] tracking-[-0.04em] tabular-nums ${navyTone}`}>
                    {/* 남색 칸: 수치 전체를 오르면 밝은 빨강·내리면 밝은 파랑(2026-12-04 사용자 '여기 수치도 하락이면 파랑, 상승이면 붉은색') */}
                    <Signed text={signed} tone="inherit" />
                    <small className="ml-px text-[15px]">{c.unit}</small>
                  </span>
                </>
              );
              const note = <span className={`block break-keep text-[12.5px] font-semibold leading-[1.45] text-white/78 tabular-nums ${wide ? "min-w-0 flex-1 pb-1" : "mt-1"}`}>{c.note}</span>;
              const body = (
                <>
                  {/* 여는 이슈가 있으면 오른쪽 위에 꺾쇠(누름 표시 1) */}
                  {k >= 0 && <IconChevronRight className="absolute right-3 top-3.5 size-4 text-white/55 [stroke-width:2.4]" />}
                  {wide ? (
                    <span className={`flex items-end gap-4 ${k >= 0 ? "pr-5" : ""}`}>
                      <span className="shrink-0">{head}</span>
                      {note}
                    </span>
                  ) : (
                    <>
                      {head}
                      {note}
                    </>
                  )}
                </>
              );
              // 남색 칸은 밝기 설정과 상관없이 같은 색(흰 글자). keep-light는 글자색을 남색으로 덮어서 쓰지 않는다
              const cls = "relative block h-full w-full rounded-[18px] bg-[#1F2340] px-3.5 pb-3.5 pt-3 text-left text-white";
              return (
                <li key={c.key} className={wide ? "col-span-2" : undefined}>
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

      {(rail.length > 0 || results.length > 0) && (
        <WeekRail
          items={rail}
          results={results}
          today={today}
          premium={premium}
          followed={(k, text) => followedOf(k).includes(text)}
          onFollow={(k, text, on) => void follow(k, text, on)}
          onOpen={(k) => openFlow(k, "next")}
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
 * 이슈 한 줄(2026-12-04 사용자 '이 영역 가독성 좋게, 카드 형태가 아니어도 돼' → 시안 1안 '이름 먼저, 숫자는 오른쪽'): 상자 없이 얇은 선으로 나눈 줄.
 * 왼쪽은 이슈 이름(16.5px 굵게, 한 번만)과 핵심 한 줄(14px, 잘리지 않게 폭을 다 쓴다), 오른쪽은 숫자 기둥(주식 목록처럼 줄마다 오른쪽 끝에 세운다):
 * 다가올 일정은 D-day(망고)와 날짜, 숫자(figure)는 오르면 빨강·내리면 파랑과 무엇의 숫자인지, 시장 지표는 값과 움직임(빨강·파랑),
 * 숫자가 없으면 판단 낱말(stance), 그것도 없으면(예전 형식) 오른쪽 없이. 끝에 누르면 열린다는 꺾쇠(누름 표시 1)
 */
function IssueRow({ flow, today, onOpen }: { flow: BriefingInsight["flows"][number]; today: string; onOpen: () => void }) {
  const due = flow.kind === "schedule" ? flow.watchDates?.find(Boolean) : undefined;
  const fig = flow.figure ? figureParts(figureText(flow.figure.value)) : null;
  const mt = !fig && flow.markets?.[0] ? marketTile(flow.markets[0]) : null;
  let big: React.ReactNode = null;
  let small: React.ReactNode = null;
  if (due && daysAhead(due, today)) {
    big = <span className="text-mango-deep">{dDay(due, today)}</span>;
    small = railDate(due, today);
  } else if (fig) {
    big = (
      <span className={DIR_TEXT[fig.dir]}>
        <Signed text={fig.num} tone="inherit" />
        {fig.unit && <small className="ml-px text-[13px]">{fig.unit}</small>}
      </span>
    );
    small = flow.figure!.label;
  } else if (mt) {
    big = (
      <>
        {mt.num}
        {mt.unit && <small className="ml-px text-[13px]">{mt.unit}</small>}
      </>
    );
    small = (
      <span className={DIR_TEXT[mt.dir]}>
        <Signed text={mt.move} tone="inherit" />
      </span>
    );
  } else if (flow.stance) {
    big = <span className="text-[15px] tracking-[-0.03em]">{flow.stance}</span>;
  }
  // 핵심 한 줄: 형식 21은 claim, 예전 형식은 핵심 사실·의미
  const read = flow.claim || flow.fact || flow.effect || flow.figureNote || "";
  return (
    <li>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={onOpen}
        className="grid w-full grid-cols-[minmax(0,1fr)_auto_16px] items-center gap-x-3 py-[15px] text-left active:bg-snow motion-reduce:active:bg-transparent"
      >
        <span className="min-w-0">
          <span className="block break-keep text-[16.5px] font-extrabold leading-[1.35] tracking-[-0.035em] text-ink">{flow.title}</span>
          {read && <span className="mt-[3px] block break-keep text-[14px] font-medium leading-[1.5] text-ink/72 tabular-nums">{keepNumbers(read)}</span>}
        </span>
        {big ? (
          <span className="max-w-[9.5rem] text-right tabular-nums">
            <span className="block whitespace-nowrap text-[20px] font-extrabold leading-[1.2] tracking-[-0.035em] text-ink">{big}</span>
            {small && <span className="mt-0.5 block truncate text-[12px] font-bold text-sub">{small}</span>}
          </span>
        ) : (
          <span />
        )}
        <IconChevronRight className="size-4 shrink-0 text-faint [stroke-width:2.4]" />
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
 * 일정 줄을 누르면 그 일정이 무엇인지 연다(2026-12-09 사용자 '이번 주 일정 목록 누르면 아무 반응이 없어. 해당 일정이 어떤건지 내용을 보여줘야'):
 * 리포트 일정은 리포트 일정 분석 탭의 그 일정(/report?d=&e=), 이슈 분석 확인거리는 그 이슈 탭 시트의 '다음에 볼 것'. 끝의 종은 따로 눌린다
 */
function WeekRail({
  items,
  results,
  today,
  premium,
  followed,
  onFollow,
  onOpen,
}: {
  items: RailItem[];
  results: NonNullable<BriefingInsight["followups"]>;
  today: string;
  premium: boolean;
  followed: (flow: number, text: string) => boolean;
  onFollow: (flow: number, text: string, on: boolean) => void;
  /** 이슈 분석 확인거리 줄을 눌렀다: 그 이슈 탭 시트의 '다음에 볼 것'을 연다 */
  onOpen: (flow: number) => void;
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
          const body = (
            <>
              <span className="pt-0.5">
                <span className={`block text-[15px] font-extrabold leading-[1.3] tracking-[-0.03em] tabular-nums ${now ? "text-mango-deep" : "text-ink"}`}>{dDay(it.date, today)}</span>
                <span className="block text-[12px] font-semibold leading-[1.35] text-sub">{railDate(it.date, today)}</span>
              </span>
              <span aria-hidden="true" className="relative flex h-full justify-center">
                <span className={`relative z-[1] mt-[7px] size-2.5 rounded-full ${now ? "bg-mango-dark" : "bg-line-dark"}`} />
                {!last && <span className="absolute -bottom-0 top-[18px] w-[1.5px] bg-line" />}
              </span>
              <span className={`min-w-0 pt-0.5 ${last ? "" : "pb-3.5"}`}>
                <span className="block break-keep text-[14.5px] font-extrabold leading-[1.35] tracking-[-0.03em] text-ink">{keepNumbers(it.title)}</span>
                {it.sub && <span className="mt-px block break-keep text-[12.5px] font-semibold leading-[1.45] text-ink/75 tabular-nums">{keepNumbers(it.sub)}</span>}
              </span>
            </>
          );
          // 줄(날짜·점·이름)이 한 덩어리로 눌리고 종은 따로(누를 곳이 겹치지 않게). 칸 너비는 예전 한 줄 격자(58px·14px·나머지·44px)와 같다
          const press = "grid self-stretch grid-cols-[58px_14px_minmax(0,1fr)] items-start gap-x-2 rounded-lg text-left no-underline active:bg-snow";
          const f = it.follow;
          return (
            <li key={it.key} className="grid grid-cols-[minmax(0,1fr)_44px] items-start gap-x-2">
              {f.kind === "report" ? (
                <Link href={`/report?d=${f.start}&e=${f.index}`} className={press}>
                  {body}
                </Link>
              ) : (
                <button type="button" aria-haspopup="dialog" onClick={() => onOpen(f.flow)} className={press}>
                  {body}
                </button>
              )}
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

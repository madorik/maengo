"use client";

import { Spinner } from "@/components/ui/Spinner";
import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CHECK_STATE_LABEL, ISSUE_KIND_LABEL } from "@maengo/core/issue";
import { kstDate, publishedLabel } from "@maengo/core/kst";
import {
  formatMarket,
  marketDateLabel,
  type InsightMarket,
} from "@maengo/core/markets";
import {
  MONEY_EXAMPLE,
  amountText,
  moneyLines,
  rateMove,
} from "@maengo/core/money";
import { SECTION_LABEL, isSection } from "@maengo/core/sections";
import { pressTitle } from "@maengo/core/title";
import { IconChevronRight, IconExternal, IconPlay, IconSparkles } from "@/components/icons";
import { PremiumBadge } from "@/components/ui/PremiumBadge";
import { useProfile } from "@/components/providers/ProfileProvider";
import { AskChat, type AskTarget } from "@/components/article/AskChat";
import { usePlayer } from "@/components/providers/PlayerProvider";
import { useToday } from "@/components/providers/TodayProvider";
import { PhotoImg } from "@/components/ui/PhotoImg";
import { Sheet } from "@/components/ui/Sheet";
import { Thumb } from "../Thumb";
import { InterestCalculator } from "../InterestCalculator";
import { track } from "@/lib/analytics";
import { dueLabel, dueOf } from "@/lib/econ-calendar";
import { termQuestion, termsIn } from "@/lib/glossary";
import { arrowSign, figureText, keepNumbers, keepTail, shortLabel, whoOf } from "@/lib/insight-card";
import { Signed } from "@/components/ui/Signed";
import {
  DIR_TEXT,
  dDay,
  figureParts,
  followableWatch,
  headRows,
  marketTile,
  SHORT_NAME,
  withoutDate,
} from "@/lib/issue-view";
import type { BriefingInsight } from "@/lib/server/briefing-insight";
import type { FeedItem } from "@/lib/types";
import { CheckMark, HeadChart, WatchBell } from "./parts";

/**
 * 이슈 탭 시트(형식 21, 2026-12-04 시안 TabA1~4, 사용자 '탭으로 나누기 하자, 애널리스트가 작성해서 보여 주자, 보여 줄 수 있는 데이터로'):
 * 핵심(판단 상태·핵심 한 줄·근거 그래프·근거 둘과 반대 신호·내 사정 한 줄, 그 아래 관련 기사·이야기 흐름·숫자 확인) / 수치로 보면(소식 속 숫자 줄·ECOS 표·이자 계산) /
 * 다음에 볼 것(다음 숫자 D-day·결과에 따라 갈래·다른 분기점과 결과 알림 종).
 * 2026-12-12 사용자 '관련 소식 탭을 없애고, 핵심으로 해당 내용 보여지게하자. 소식이라는 관련 기사로바꿔': 넷째 탭 '관련 소식'을 없애고 그 내용을 핵심 끝에 붙였다(근거가 된 소식 → 관련 기사).
 * 탭마다 휴대폰 한 화면 안에 들어가게 쓰고(넘치면 그 탭 안에서만 스크롤), 물어보기·이 이슈부터 듣기는 맨 아래 고정.
 * 박스·회색 면은 쓰지 않는다(사용자). 확인할 것은 망고 체크 표시(CheckMark). '맹고 AI 애널리스트' 같은 글쓴이 줄은 쓰지 않는다(사용자)
 */

export type IssueTab = "core" | "numbers" | "next";
const TABS: { key: IssueTab; label: string }[] = [
  { key: "core", label: "핵심" },
  { key: "numbers", label: "수치로 보면" },
  { key: "next", label: "다음에 볼 것" },
];

type Flow = BriefingInsight["flows"][number];

/** 혜택 보기 2단계에서 종 왕관이 열리는 때(ms): 첫 줄, 그다음 줄은 이만큼씩 뒤에 */
const WATCH_UNLOCK_AT = 700;
const WATCH_UNLOCK_STEP = 900;

export function IssueSheet({
  insight,
  flow,
  index,
  tab,
  onTab,
  followed,
  onFollow,
  premium,
  personalOff,
  onClose,
  next,
  source,
}: {
  insight: BriefingInsight;
  flow: Flow;
  index: number;
  tab: IssueTab;
  onTab: (t: IssueTab) => void;
  followed: string[];
  onFollow: (text: string, on: boolean) => void;
  premium: boolean;
  personalOff: boolean;
  onClose: () => void;
  /** 다음 이슈(마지막 탭 끝에서 이어 읽기). 마지막 이슈면 없다 */
  next?: { title: string; open: () => void };
  /**
   * 지난 브리핑(보관함 브리핑을 눌러 열 때, 2026-12-05 사용자 '똑같이 해'): 오늘 피드 대신 그 브리핑의 날짜·때·소식으로 근거 소식·물어보기·다음 일정을 맞춘다.
   * 물어보기 옆은 '브리핑 듣기'(같은 날 '물어보기 옆에 브리핑 듣기 버튼도 추가해'): listen이 있으면(Premium) 그 브리핑을 처음부터, 없으면(Free) 왕관과 함께 Premium 안내로
   */
  source?: { date: string; slot: "am" | "pm"; items: FeedItem[]; listen?: () => void };
}) {
  const { data: today, listenAccess, briefingFree } = useToday();
  const data = source ? { date: source.date, slot: source.slot, items: source.items } : today;
  const p = usePlayer();
  /** 물어보기 화면: true면 그냥 열기, 글이면 그 질문을 바로 묻기 */
  const [asking, setAsking] = useState<boolean | string>(false);
  // 좌우 밀기: 탭 내용 가로 줄·탭 밑줄·탭 버튼(useTabSwipe가 옮기고 칠한다)
  const trackRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLSpanElement>(null);
  const tabsRef = useRef<(HTMLButtonElement | null)[]>([]);
  const { onScroll, go } = useTabSwipe(trackRef, barRef, tabsRef, tab, onTab, asking === false);
  const related = flow.ids
    .map((id) => data.items.find((i) => i.clusterId === id))
    .filter((i): i is FeedItem => !!i);
  // 이 이슈부터 듣기(브리핑 이어 듣기): Premium, 또는 Free의 오늘 무료 브리핑(하루 한 번, 2026-12-05). 아니면 같은 자리에 왕관 버튼(Premium 안내)
  const audio = useProfile().audio;
  const hasListen = !source && p.enabled && related.length > 0;
  const canListen = hasListen && (audio || related.some((i) => briefingFree(i.clusterId))) && related.some((i) => listenAccess(i.clusterId) !== null);
  const terms = termsIn(
    [
      flow.title,
      flow.claim,
      flow.fact,
      ...(flow.reasons ?? []),
      flow.counter,
      ...(flow.watch ?? []),
    ]
      .filter(Boolean)
      .join(" "),
  );
  const target: AskTarget = {
    key: `flow.${data.date}.${data.slot ?? "am"}.${index}`,
    ref: { flow: { date: data.date, slot: data.slot ?? "am", index } },
    category: "insight",
    chips: [
      ...terms.map(termQuestion),
      "이 판단의 근거를 더 설명해 줘",
      "앞으로 뭘 지켜보면 돼?",
      "더 쉽게 설명해 줘",
    ],
  };

  if (asking) {
    return (
      <div
        data-no-sheet-drag
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-[max(20px,env(safe-area-inset-bottom))]"
      >
        <button
          type="button"
          onClick={() => setAsking(false)}
          className="-ml-1.5 mb-2 inline-flex min-h-11 items-center gap-0.5 rounded-xl px-1.5 text-[14px] font-semibold text-sub hover:text-ink"
        >
          <IconChevronRight className="size-4 rotate-180" />
          분석 보기
        </button>
        <AskChat
          target={target}
          variant="sheet"
          autoAsk={typeof asking === "string" ? asking : undefined}
        />
      </div>
    );
  }

  return (
    <>
      <div className="px-5">
        {/* 탭 줄: 밑줄은 손가락을 따라 옆 탭으로 미끄러진다(useTabSwipe) */}
        <div role="tablist" aria-label="분석 나눠 보기" className="relative flex gap-5 border-b border-line">
          {TABS.map((t, k) => (
            <button
              key={t.key}
              ref={(el) => {
                tabsRef.current[k] = el;
              }}
              type="button"
              role="tab"
              id={`issue-tab-${t.key}`}
              aria-selected={tab === t.key}
              aria-controls={`issue-panel-${t.key}`}
              onClick={() => go(t.key)}
              className={`h-11 shrink-0 text-[15px] tracking-[-0.02em] transition-colors ${tab === t.key ? "font-extrabold text-ink" : "font-semibold text-sub"}`}
            >
              {t.label}
            </button>
          ))}
          <span ref={barRef} aria-hidden="true" className="pointer-events-none absolute -bottom-px left-0 h-[2.5px] w-0 rounded-full bg-ink" />
        </div>
      </div>
      {/* 탭 내용: 세 장을 옆으로 붙여 두고 좌우로 밀어 넘긴다(2026-12-04 사용자 '탭으로 나눴는데 좌우 스와이프가 안 된다').
          한 장씩 딱 맞게 멈추고(scroll-snap), 장마다 위아래로 따로 스크롤한다. 끌어 내려 닫기와 섞이지 않게 data-no-sheet-drag.
          장의 overscroll은 위아래만 막는다(가로까지 막으면 옆으로 민 손짓이 이 줄까지 오지 않아 넘어가지 않았다) */}
      <div
        ref={trackRef}
        onScroll={onScroll}
        data-no-sheet-drag
        className="flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {TABS.map((t, k) => (
          <div
            key={t.key}
            role="tabpanel"
            id={`issue-panel-${t.key}`}
            aria-labelledby={`issue-tab-${t.key}`}
            inert={tab !== t.key}
            className="h-full w-full shrink-0 snap-start snap-always overflow-y-auto overscroll-y-contain px-5 pb-8 pt-4"
          >
            {k === 0 && <CoreTab insight={insight} flow={flow} related={related} personalOff={personalOff} onTab={go} onClose={onClose} past={!!source && source.date !== kstDate()} />}
            {k === 1 && <NumbersTab flow={flow} />}
            {k === 2 && <NextTab flow={flow} followed={followed} onFollow={onFollow} premium={premium} base={data.date} />}
            {/* 핵심은 관련 기사 위에 이 줄을 둔다(CoreTab) */}
            {insight.detail === "pending" && k > 0 && <Pending />}
            {/* 탭 끝: 다음 탭으로(마지막 탭은 다음 이슈로) 이어 읽기. 옆으로 미는 걸 모르는 사람도 끝까지 읽고 넘어간다 */}
            {k < TABS.length - 1 ? (
              <button type="button" onClick={() => go(TABS[k + 1]!.key)} className="mt-6 flex min-h-11 w-full items-center justify-end gap-1 text-[14px] font-bold text-sub hover:text-ink">
                {TABS[k + 1]!.label}
                <IconChevronRight className="size-4 [stroke-width:2.4]" />
              </button>
            ) : (
              next && (
                <button type="button" onClick={next.open} className="mt-6 flex min-h-12 w-full items-center gap-3 border-t border-line pt-4 text-left">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[12.5px] font-bold text-sub">다음 이슈</span>
                    <span className="mt-0.5 block truncate text-[16px] font-extrabold tracking-[-0.03em] text-ink">{next.title}</span>
                  </span>
                  <IconChevronRight className="size-5 shrink-0 text-faint [stroke-width:2.4]" />
                </button>
              )
            )}
          </div>
        ))}
      </div>
      <div className="flex gap-2 border-t border-line bg-paper px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-3">
        <button
          type="button"
          onClick={() => {
            setAsking(true);
            track("ask", { category: "insight", action: "open" });
          }}
          className={`flex h-[52px] items-center justify-center gap-1.5 rounded-2xl border-2 border-line bg-paper px-4 text-[15px] font-bold text-ink hover:bg-snow ${hasListen || source ? "" : "flex-1"}`}
        >
          <IconSparkles className="size-[18px]" />
          물어보기
        </button>
        {canListen && related[0] && (
          <button
            type="button"
            onClick={() => {
              // 듣기는 누른 손짓 안에서 건다(iOS). 시트를 닫으면 오늘 화면이 듣는 소식으로 내려간다
              p.playFrom(related[0]!.clusterId);
              onClose();
            }}
            className="flex h-[52px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#1F2340] text-[16px] font-bold text-white"
          >
            <IconPlay className="size-[18px]" />이 이슈부터 듣기
          </button>
        )}
        {hasListen && !canListen && (
          <Link
            href="/premium?from=issue_listen"
            onClick={onClose}
            aria-label="이 이슈부터 듣기, Premium에서 들을 수 있어요"
            className="flex h-[52px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#1F2340] text-[16px] font-bold text-white no-underline"
          >
            <IconPlay className="size-[18px]" />이 이슈부터 듣기
            <PremiumBadge className="[&_svg]:size-[18px]" />
          </Link>
        )}
        {/* 지난 브리핑: 그 브리핑 듣기(Premium 다시 듣기와 같다). Free는 같은 자리에서 왕관과 함께 Premium 안내로 */}
        {source &&
          (source.listen ? (
            <button
              type="button"
              onClick={() => {
                source.listen!();
                onClose();
              }}
              className="flex h-[52px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#1F2340] text-[16px] font-bold text-white"
            >
              <IconPlay className="size-[18px]" />브리핑 듣기
            </button>
          ) : (
            <Link
              href="/premium?from=issue_briefing"
              onClick={onClose}
              aria-label="브리핑 듣기, Premium에서 들을 수 있어요"
              className="flex h-[52px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#1F2340] text-[16px] font-bold text-white no-underline"
            >
              <IconPlay className="size-[18px]" />브리핑 듣기
              <PremiumBadge className="[&_svg]:size-[18px]" />
            </Link>
          ))}
      </div>
    </>
  );
}

/** 두 번째(시트 안 항목: 근거들·반론·숫자 목록·결과에 따라·할 일·숫자 확인)를 아직 받는 중이면 한 줄(2026-12-06 두 번에 나눠 받기). 다 되면 화면이 새로 그려져 채워진다 */
function Pending() {
  return (
    <p role="status" className="mt-5 flex items-center gap-2 text-[13.5px] font-semibold text-sub">
      <Spinner className="size-4" />
      숫자와 근거를 마저 정리하고 있어요
    </p>
  );
}

/** 탭 안 소제목 줄: 왼쪽 굵은 이름, 오른쪽 흐린 출처·때 */
function SubHead({
  title,
  note,
  className = "",
}: {
  title: string;
  note?: string;
  className?: string;
}) {
  return (
    <p className={`flex items-baseline justify-between gap-3 ${className}`}>
      <b className="text-[14.5px] font-extrabold tracking-[-0.02em] text-ink">
        {title}
      </b>
      {note && (
        <span className="truncate text-[13px] font-semibold text-sub">
          {note}
        </span>
      )}
    </p>
  );
}

/** 체크 표시 줄: 망고 체크 + 망고 이름표 + 본문(+ 오른쪽 끝 링크) */
function CheckRow({
  label,
  children,
  action,
  className = "",
}: {
  label: string;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`grid grid-cols-[22px_minmax(0,1fr)_auto] items-start gap-x-2.5 ${className}`}
    >
      <CheckMark className="mt-px size-[22px]" />
      <div className="min-w-0">
        <p className="text-[13px] font-extrabold text-mango-deep">{label}</p>
        <div className="mt-0.5">{children}</div>
      </div>
      {action ?? <span />}
    </div>
  );
}

// ── 핵심 ─────────────────────────────────────────────

function CoreTab({
  insight,
  flow,
  related,
  personalOff,
  onTab,
  onClose,
  past = false,
}: {
  insight: BriefingInsight;
  flow: Flow;
  related: FeedItem[];
  personalOff: boolean;
  onTab: (t: IssueTab) => void;
  onClose: () => void;
  /** 지난 브리핑(보관함)이면 '오늘의 이슈' 대신 '그날의 이슈' */
  past?: boolean;
}) {
  const rows = headRows(flow);
  const photo = !rows.length
    ? related.map((i) => i.photo?.url ?? i.thumbnail ?? "").find(Boolean)
    : undefined;
  // 근거: 형식 21은 근거 둘, 그 전 형식은 핵심 요약 줄(분석이 있으면 분석)
  const reasons = flow.reasons?.length
    ? flow.reasons
    : (flow.points ?? [])
        .map((pt, k) =>
          flow.analysis?.[k] ? `${pt}. ${flow.analysis[k]}` : pt,
        )
        .slice(0, 2);
  const counter = flow.counter ?? "";
  const claim = flow.claim || flow.effect || flow.fact || flow.title;
  const counts = [
    reasons.length ? `근거 ${reasons.length}개` : "",
    counter ? `반대 신호 1개` : "",
  ]
    .filter(Boolean)
    .join(", ");
  // 내 사정 한 줄: 이 이슈 지표로 계산한 사정 칸 → 이 이슈 소식으로 짚은 맞춤 체크 → 닿는 관심과 의미
  const ownCell = (insight.own ?? []).find((c) =>
    flow.markets?.some((m) => m.key === c.market),
  );
  const personal = personalOff
    ? undefined
    : insight.personal?.find((x) => flow.ids.includes(x.id));
  const who = whoOf(
    flow.links?.length ? flow.links : flow.tag ? [flow.tag] : [],
  );
  return (
    <>
      <p className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-[16px] font-extrabold text-mango-deep">
          <i
            aria-hidden="true"
            className="block size-[9px] rounded-full bg-mango-deep"
          />
          {flow.stance
            ? `판단: ${flow.stance}`
            : flow.kind
              ? ISSUE_KIND_LABEL[flow.kind]
              : past
                ? "그날의 이슈"
                : "오늘의 이슈"}
        </span>
        {counts && (
          <span className="text-[12.5px] font-bold text-sub">{counts}</span>
        )}
      </p>
      {/* 줄은 끝까지 채운다(text-pretty: 마지막 줄 외톨이 단어만 막는다). text-balance는 두 줄 길이를 맞추느라 첫 줄을 일찍 꺾어
          오른쪽이 비었다(2026-12-05 사용자 '메인 타이틀이 왜 저래, 줄바꿈 처리 잘해 봐, 비어 있잖아') */}
      <p className="mt-2.5 break-keep text-[20px] font-extrabold leading-[1.45] tracking-[-0.045em] text-pretty">
        <span className="insight-mark">{keepTail(keepNumbers(claim))}</span>
      </p>
      {rows.length > 0 && <HeadChart rows={rows} className="mt-3.5" />}
      {photo && (
        <span className="relative mt-3.5 block h-[150px] overflow-hidden rounded-2xl bg-[#1F2340]">
          <PhotoImg
            src={photo}
            size="card"
            className="absolute inset-0 size-full"
          />
        </span>
      )}
      {flow.kind === "incident" && !!flow.checklist?.length && (
        <Checklist list={flow.checklist} title="할 일" className="mt-4" />
      )}
      {(reasons.length > 0 || counter) && (
        <dl className="mt-3.5 border-b border-line">
          {reasons.map((r, k) => (
            <div
              key={r}
              className="grid grid-cols-[64px_minmax(0,1fr)] items-baseline gap-2.5 border-t border-line py-2.5"
            >
              <dt className="text-[13px] font-extrabold text-sub">
                근거 {k + 1}
              </dt>
              <dd className="break-keep text-[15px] font-semibold leading-[1.5] text-ink/85 tabular-nums">
                {keepNumbers(r)}
              </dd>
            </div>
          ))}
          {counter && (
            <div className="grid grid-cols-[64px_minmax(0,1fr)] items-baseline gap-2.5 border-t border-line py-2.5">
              <dt className="text-[13px] font-extrabold text-mango-deep">
                반대 신호
              </dt>
              <dd className="break-keep text-[15px] font-semibold leading-[1.5] text-ink/85 tabular-nums">
                {keepNumbers(counter)}
              </dd>
            </div>
          )}
        </dl>
      )}
      {ownCell ? (
        <CheckRow
          label={ownCell.label}
          className="mt-4"
          action={
            <button
              type="button"
              onClick={() => onTab("numbers")}
              className="min-h-11 -mt-3 text-[13px] font-extrabold text-ink underline underline-offset-[3px]"
            >
              계산 보기
            </button>
          }
        >
          <p className="break-keep text-[15.5px] font-bold leading-[1.45] tabular-nums">
            {ownCell.note.split(".")[0]}{" "}
            <b
              className={ownCell.dir === "up" ? "text-rise" : "text-fall"}
            >
              <Signed text={`${arrowSign(ownCell.value)}${ownCell.unit}`} tone="inherit" />
            </b>
          </p>
        </CheckRow>
      ) : personal ? (
        <CheckRow label={shortLabel(personal.about)} className="mt-4">
          <p className="break-keep text-[15.5px] font-bold leading-[1.45]">
            {keepNumbers(personal.title)}
          </p>
          <p className="mt-0.5 break-keep text-[13.5px] font-medium leading-[1.55] text-sub">
            {keepNumbers(personal.text)}
          </p>
        </CheckRow>
      ) : flow.effect && who ? (
        <CheckRow label={`${who}라면`} className="mt-4">
          <p className="break-keep text-[15.5px] font-bold leading-[1.45]">
            {keepNumbers(flow.effect)}
          </p>
        </CheckRow>
      ) : null}
      {insight.detail === "pending" && <Pending />}
      <Related flow={flow} related={related} onClose={onClose} />
    </>
  );
}

/** 할 일(사고·보안)·정해진 것과 아직인 것(정책·제도): 꼭 할 일·정해진 것은 망고 체크, 아직인 것은 빈 동그라미 */
function Checklist({
  list,
  title,
  className = "",
}: {
  list: NonNullable<Flow["checklist"]>;
  title: string;
  className?: string;
}) {
  return (
    <section className={className}>
      <SubHead title={title} />
      <ul className="mt-1.5">
        {list.map((c) => (
          <li
            key={c.text}
            className="grid grid-cols-[22px_minmax(0,1fr)_auto] items-start gap-x-2.5 border-t border-line py-2.5 first:border-t-0"
          >
            {c.state === "wait" ? (
              <span
                aria-hidden="true"
                className="mt-px size-[22px] rounded-full border-2 border-line-dark"
              />
            ) : (
              <CheckMark className="mt-px size-[22px]" />
            )}
            <span className="break-keep text-[15px] font-semibold leading-[1.5] text-ink">
              {keepNumbers(c.text)}
            </span>
            <span
              className={`pt-0.5 text-[12.5px] font-extrabold ${c.state === "wait" ? "text-sub" : "text-mango-deep"}`}
            >
              {CHECK_STATE_LABEL[c.state]}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ── 수치로 보면 ─────────────────────────────────────────

function NumbersTab({ flow }: { flow: Flow }) {
  const numbers = [
    ...(flow.figure
      ? [
          {
            label: flow.figure.label,
            value: figureText(flow.figure.value),
            note: flow.figureNote ?? "",
          },
        ]
      : []),
    ...(flow.numbers ?? []).map((n) => ({ ...n, value: figureText(n.value) })),
  ];
  const markets = flow.markets ?? [];
  const empty = !numbers.length && !markets.length && !flow.checklist?.length;
  return (
    <>
      {numbers.length > 0 && (
        <section>
          <SubHead title={flow.title} note="소식에 나온 숫자" />
          <ul className="mt-1.5 border-b border-line">
            {numbers.map((n) => {
              const parts = figureParts(figureText(n.value));
              return (
                <li
                  key={`${n.label}${n.value}`}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-t border-line py-2.5"
                >
                  <span className="min-w-0">
                    <span className="block break-keep text-[14.5px] font-bold leading-[1.4] text-ink">
                      {n.label}
                    </span>
                    {n.note && (
                      <span className="mt-px block break-keep text-[13px] font-semibold text-sub">
                        {keepNumbers(n.note)}
                      </span>
                    )}
                  </span>
                  <span
                    className={`text-right text-[17px] font-extrabold tracking-[-0.03em] tabular-nums ${DIR_TEXT[parts.dir]}`}
                  >
                    <Signed text={keepNumbers(n.value)} tone="inherit" />
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {flow.kind === "policy" && !!flow.checklist?.length && (
        <Checklist
          list={flow.checklist}
          title="정해진 것과 아직인 것"
          className={numbers.length ? "mt-5" : ""}
        />
      )}
      {markets.length > 0 && (
        <MarketTable
          markets={markets}
          className={numbers.length || flow.checklist?.length ? "mt-5" : ""}
        />
      )}
      <MoneyCheck markets={markets} />
      {empty && (
        <p className="py-6 text-center text-[14px] font-medium text-sub">
          이 이슈엔 견줄 숫자가 없어요. 핵심에서 이어서 보세요.
        </p>
      )}
    </>
  );
}

/** 한국은행 ECOS 표: 이름·값의 날짜, 작은 선, 값과 등락(오르면 빨강·내리면 파랑) */
function MarketTable({
  markets,
  className = "",
}: {
  markets: InsightMarket[];
  className?: string;
}) {
  return (
    <section className={className}>
      <SubHead
        title="한국은행 지표"
        note={`ECOS, ${marketDateLabel(markets[0]!)}`}
      />
      <ul className="mt-1.5 border-b border-line">
        {markets.map((m) => {
          const t = marketTile(m);
          if (!t) return null;
          return (
            <li
              key={m.key}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-t border-line py-2.5"
            >
              <span className="min-w-0">
                <span className="block text-[14.5px] font-bold text-ink">
                  {SHORT_NAME[m.key]}
                </span>
                <span className="mt-px block text-[13px] font-semibold text-sub">
                  {marketDateLabel(m)}
                  {t.cap.includes(",") ? `, ${t.cap.split(", ")[1]}` : ""}
                </span>
              </span>
              {/* 이름 옆 작은 흐름선(40×16)은 뺐다 — 읽히지 않는 장식(2026-12-04 사용자 '이런 실지렁이 같은 건 뭐야') */}
              <span className="text-right">
                <span className="block text-[17px] font-extrabold tracking-[-0.03em] tabular-nums text-ink">
                  {formatMarket(m.key, m.points.at(-1)!.value)}
                </span>
                <span
                  className={`block text-[13px] font-bold tabular-nums ${DIR_TEXT[t.dir]}`}
                >
                  <Signed text={t.move} tone="inherit" /> {t.cap.split(",")[0]}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** 이자 계산 한 줄(체크 표시, 2026-12-04 사용자 '체크해야 되는 거 있으면 체크 아이콘, 회색 카드 쓰지 마'). 금리가 움직인 날만. 화면에 '대출'을 쓰지 않는다 */
function MoneyCheck({ markets }: { markets: InsightMarket[] }) {
  const line = useMemo(
    () =>
      moneyLines(markets, { loan: MONEY_EXAMPLE.loan, fx: 0 }).find(
        (l) => l.kind === "loan",
      ),
    [markets],
  );
  const move = useMemo(() => rateMove(markets), [markets]);
  const [session, setSession] = useState(0);
  const [open, setOpen] = useState(false);
  if (!line || !move) return null;
  const label =
    line.key === "jeonse"
      ? "전세라면, 계산해 보면"
      : line.key === "base"
        ? "기준금리만큼 움직였다면"
        : "변동금리라면, 계산해 보면";
  const delta = Math.abs(line.delta);
  // 표기 통일(2026-12-04): 만 뒤는 띄우고 숫자 바로 뒤 원은 붙인다('6만 2,500원', '16만 원'), 증감은 위·아래 화살표 아이콘(components/ui/Signed)
  const won =
    delta >= 10_000
      ? `${Math.floor(delta / 10_000)}만${delta % 10_000 ? ` ${(delta % 10_000).toLocaleString("ko-KR")}원` : " 원"}`
      : `${delta.toLocaleString("ko-KR")}원`;
  return (
    <>
      <CheckRow label={label} className="mt-5">
        <p className="break-keep text-[16px] font-extrabold tracking-[-0.03em] tabular-nums">
          {amountText(MONEY_EXAMPLE.loan)} × {Math.abs(move.diff).toFixed(2)}%p
          ÷ 12 = 월{" "}
          <span className={line.delta > 0 ? "text-rise" : "text-fall"}>
            <Signed text={`${line.delta > 0 ? "▲" : "▼"}${won}`} tone="inherit" />
          </span>
        </p>
        <p className="mt-1 break-keep text-[12.5px] font-semibold leading-[1.5] text-sub">
          {line.basis}.{" "}
          <button
            type="button"
            onClick={() => {
              setSession((n) => n + 1);
              setOpen(true);
            }}
            className="font-extrabold text-ink underline underline-offset-[3px]"
          >
            이자 계산기
          </button>
        </p>
        <p className="mt-0.5 text-[13px] font-medium text-sub">
          실제 이자와 다를 수 있어요
        </p>
      </CheckRow>
      {session > 0 &&
        createPortal(
          <Sheet title="이자 계산기" open={open} onClose={() => setOpen(false)}>
            <InterestCalculator key={session} move={move} />
          </Sheet>,
          document.body,
        )}
    </>
  );
}

// ── 다음에 볼 것 ────────────────────────────────────────

function NextTab({
  flow,
  followed,
  onFollow,
  premium,
  base,
}: {
  flow: Flow;
  followed: string[];
  onFollow: (text: string, on: boolean) => void;
  premium: boolean;
  /** 확인거리 날짜를 셀 기준 날(그 브리핑 날, 지난 브리핑이면 그날) */
  base: string;
}) {
  const today = kstDate();
  const watch = flow.watch ?? [];
  if (!watch.length)
    return (
      <p className="py-6 text-center text-[14px] font-medium text-sub">
        이 이슈엔 날짜가 정해진 다음 일정이 아직 없어요.
      </p>
    );
  const dueAt = (j: number) =>
    dueOf(watch[j]!, base) ?? (flow.watchDates?.[j] || null);
  const row = (w: string, j: number) => {
    const due = dueAt(j);
    const when = due ? dueLabel(due, today) : null;
    return (
      <div
        key={w}
        className="grid grid-cols-[52px_minmax(0,1fr)_44px] items-center gap-2.5 border-t border-line py-2"
      >
        <span>
          <span
            className={`block text-[16px] font-extrabold tracking-[-0.03em] tabular-nums ${due && due <= today ? "text-mango-deep" : "text-ink"}`}
          >
            {due ? dDay(due, today) : "미정"}
          </span>
          <span className="block text-[12px] font-semibold text-sub">
            {due
              ? `${Number(due.slice(5, 7))}월 ${Number(due.slice(8, 10))}일`
              : "날짜"}
          </span>
        </span>
        <span className="min-w-0">
          <span className="block break-keep text-[14.5px] font-extrabold leading-[1.4] tracking-[-0.03em]">
            {keepNumbers(withoutDate(w))}
          </span>
          {when && when !== "지난 일정" && (
            <span className="mt-px block text-[12.5px] font-semibold text-sub">
              {when}
            </span>
          )}
        </span>
        {/* 결과 알림(종)은 날짜가 정해진 일정에만(2026-12-25 사용자 '결과 알림 받아야 되는 항목들도 이벤트 중심으로해'). 그 밖의 확인거리는 보기만 */}
        {followableWatch(flow, j, base) ? (
          <WatchBell
            on={followed.includes(w)}
            premium={premium}
            onToggle={(on) => onFollow(w, on)}
            at={WATCH_UNLOCK_AT + j * WATCH_UNLOCK_STEP}
          />
        ) : (
          <span aria-hidden="true" className="size-11" />
        )}
      </div>
    );
  };
  return (
    <>
      <SubHead title="이 이슈의 다음 숫자" />
      <div className="mt-1.5">{row(watch[0]!, 0)}</div>
      {!!flow.branches?.length && (
        <div className="border-b border-line pb-3">
          {flow.branches.map((b) => (
            <p
              key={b.when}
              className="mt-2 break-keep text-[14.5px] leading-[1.6] text-ink/85"
            >
              <span className="outcome-mark font-extrabold text-ink">
                {keepNumbers(b.when)}
              </span>{" "}
              {keepNumbers(b.then)}
            </p>
          ))}
        </div>
      )}
      {watch.length > 1 && (
        <>
          <SubHead title="그 밖에 볼 것" className="mt-5" />
          <div className="mt-1.5 border-b border-line">
            {watch.slice(1).map((w, j) => row(w, j + 1))}
          </div>
        </>
      )}
    </>
  );
}

// ── 핵심 아래: 관련 기사·이야기 흐름·숫자 확인 ─────────────────────

const dayText = (date: string) =>
  `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일`;

/** 핵심 끝에 붙는다(예전 넷째 탭 '관련 소식', 2026-12-12 탭을 없애고 핵심으로): 관련 기사 → 이야기 흐름 → 숫자 확인 → 안내 */
function Related({
  flow,
  related,
  onClose,
}: {
  flow: Flow;
  related: FeedItem[];
  onClose: () => void;
}) {
  const story = flow.story ?? [];
  // 근거 소식 말고 더 볼 기사(2026-12-26): 맹고 요약이 있으면 글 화면, 없으면 언론사 원문
  const more = flow.more ?? [];
  const rows = [
    ...story.map((x) => ({
      key: String(x.id),
      label: dayText(x.date),
      title: x.title,
      href: x.token ? `/article/${x.token}` : null,
      today: false,
    })),
    {
      key: "today",
      label: "오늘",
      title: flow.stance
        ? `판단: ${flow.stance}${flow.claim ? `, ${flow.claim}` : ""}`
        : flow.fact || flow.title,
      href: null,
      today: true,
    },
  ];
  return (
    <>
      {related.length + more.length > 0 && (
        <section className="mt-6">
          <SubHead title={`관련 기사 ${related.length + more.length}개`} />
          <ul className="mt-1 border-b border-line">
            {related.map((i) => {
              const section =
                i.section && isSection(i.section)
                  ? SECTION_LABEL[i.section]
                  : null;
              const meta = [
                (i.sourceCount ?? 0) >= 2
                  ? `언론 ${i.sourceCount}곳`
                  : i.sourceLabel,
                i.publishedLabel,
              ]
                .filter(Boolean)
                .join(", ");
              return (
                <li key={i.clusterId} className="border-t border-line">
                  <Link
                    href={`/article/${i.token}`}
                    onClick={onClose}
                    className="flex items-start gap-3 py-2.5 no-underline"
                  >
                    <span className="min-w-0 flex-1">
                      {section && (
                        <span className="block text-[13px] font-bold text-mango-deep">
                          {section}
                        </span>
                      )}
                      <span className="mt-0.5 line-clamp-2 break-keep text-[14.5px] font-bold leading-[1.45] tracking-[-0.02em] text-ink">
                        {i.title}
                      </span>
                      {meta && (
                        <span className="mt-0.5 block truncate text-[12.5px] font-medium text-sub">
                          {meta}
                        </span>
                      )}
                    </span>
                    {(i.photo?.url ?? i.thumbnail) && (
                      <span className="relative size-14 shrink-0 overflow-hidden rounded-[12px]">
                        <Thumb
                          item={i}
                          className="absolute inset-0 size-full object-cover"
                        />
                        <span
                          aria-hidden="true"
                          className="absolute inset-0 rounded-[12px] ring-1 ring-inset ring-ink/[0.07]"
                        />
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
            {more.map((m) => {
              const body = (
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 break-keep text-[14.5px] font-bold leading-[1.45] tracking-[-0.02em] text-ink">
                    {pressTitle(m.title)}
                  </span>
                  <span className="mt-0.5 block truncate text-[12.5px] font-medium text-sub">
                    {[m.outlet, m.at ? publishedLabel(m.at) : ""]
                      .filter(Boolean)
                      .join(", ")}
                  </span>
                </span>
              );
              const row = "flex items-start gap-3 py-2.5 no-underline";
              return (
                <li key={m.id} className="border-t border-line">
                  {m.token ? (
                    <Link href={`/article/${m.token}`} onClick={onClose} className={row}>
                      {body}
                    </Link>
                  ) : (
                    <a href={m.url} target="_blank" rel="noopener noreferrer" className={row}>
                      {body}
                      <IconExternal
                        aria-label="언론사 원문"
                        className="mt-1 size-4 shrink-0 text-sub"
                      />
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {story.length > 0 && (
        <section className="mt-6">
          <SubHead title="이야기 흐름" note="최근 7일" />
          <ol className="mt-3">
            {rows.map((r, k) => (
              <li
                key={r.key}
                className="grid grid-cols-[56px_12px_minmax(0,1fr)] gap-x-2"
              >
                <span
                  className={`pt-[2px] text-[12.5px] font-bold tabular-nums ${r.today ? "text-mango-deep" : "text-sub"}`}
                >
                  {r.label}
                </span>
                <span
                  aria-hidden="true"
                  className="relative flex justify-center"
                >
                  <span
                    className={`relative z-[1] mt-[7px] size-[9px] rounded-full ${r.today ? "bg-mango" : "bg-line-dark"}`}
                  />
                  {k < rows.length - 1 && (
                    <span className="absolute -bottom-[6px] top-[16px] w-px bg-line" />
                  )}
                </span>
                <span className={k < rows.length - 1 ? "pb-3" : ""}>
                  {r.href ? (
                    <Link
                      href={r.href}
                      onClick={onClose}
                      className="line-clamp-2 break-keep text-[14.5px] font-semibold leading-[1.45] text-ink no-underline hover:underline"
                    >
                      {r.title}
                    </Link>
                  ) : (
                    <span
                      className={`block break-keep text-[14.5px] leading-[1.45] text-ink ${r.today ? "font-extrabold" : "font-semibold"}`}
                    >
                      {keepNumbers(r.title)}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}
      {flow.numberNote && (
        <CheckRow label="숫자 확인" className="mt-4">
          <p className="break-keep text-[14px] font-semibold leading-[1.5] text-ink/85">
            {keepNumbers(flow.numberNote)}
          </p>
        </CheckRow>
      )}
      <p className="mt-3 text-[13px] leading-[1.55] text-sub">
        AI가 공개된 보도와 통계로 정리했어요. 투자 권유가 아니에요.
      </p>
    </>
  );
}

/**
 * 탭 시트 좌우 밀기(2026-12-04 사용자 '좌우 스와이프가 안 된다, 기사 보는 사용자 관점으로 편하게'): 탭 내용 세 장이 옆으로 붙은 가로 스크롤(scroll-snap)이라
 * 손가락으로 밀면 그 자리에서 다음 장으로 딱 멈춘다. 스크롤 자리로 지금 탭을 맞추고, 탭 밑줄은 미는 만큼 옆 탭 쪽으로 따라간다(다시 그리지 않고 스타일만).
 * 탭을 누르거나 '계산 보기'·'다음 탭' 같은 버튼은 go로 미끄러져 간다. 밖에서 탭이 바뀌면(혜택 보기가 '다음에 볼 것'을 연다) 그 장으로 옮긴다.
 * 처음 열 때(또는 물어보기에서 돌아올 때)는 움직임 없이 그 탭 자리에서 시작한다
 */
function useTabSwipe(
  trackRef: React.RefObject<HTMLDivElement | null>,
  barRef: React.RefObject<HTMLSpanElement | null>,
  tabsRef: React.RefObject<(HTMLButtonElement | null)[]>,
  tab: IssueTab,
  onTab: (t: IssueTab) => void,
  on: boolean,
) {
  const at = TABS.findIndex((t) => t.key === tab);
  const latest = useRef({ tab, onTab });
  useLayoutEffect(() => {
    latest.current = { tab, onTab };
  });
  const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const paint = (pos: number) => paintBar(barRef.current, tabsRef.current, pos);
  // 처음(물어보기에서 돌아올 때도)은 고른 탭 자리에서 움직임 없이
  useLayoutEffect(() => {
    const el = trackRef.current;
    if (!on || !el) return;
    el.scrollLeft = at * el.clientWidth;
    paintBar(barRef.current, tabsRef.current, at);
    // 처음 자리만 잡는다(탭이 바뀔 때는 아래 효과가 옮긴다)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on]);
  // 밖에서 탭이 바뀌었는데 그 장이 아니면 미끄러져 간다
  useEffect(() => {
    const el = trackRef.current;
    if (!on || !el || !el.clientWidth) return;
    const shown = Math.round(el.scrollLeft / el.clientWidth);
    if (shown !== at) el.scrollTo({ left: at * el.clientWidth, behavior: reduced() ? "auto" : "smooth" });
  }, [at, on, trackRef]);
  // 시트 너비가 바뀌면(화면 돌림) 지금 탭 자리를 다시 잡는다
  useEffect(() => {
    const el = trackRef.current;
    if (!on || !el) return;
    const ro = new ResizeObserver(() => {
      const k = TABS.findIndex((t) => t.key === latest.current.tab);
      el.scrollLeft = k * el.clientWidth;
      paintBar(barRef.current, tabsRef.current, k);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [on, trackRef, barRef, tabsRef]);
  const onScroll = () => {
    const el = trackRef.current;
    if (!el || !el.clientWidth) return;
    const pos = el.scrollLeft / el.clientWidth;
    paint(pos);
    const k = Math.round(pos);
    const t = TABS[k]?.key;
    if (t && t !== latest.current.tab) latest.current.onTab(t);
  };
  const go = (t: IssueTab) => {
    const el = trackRef.current;
    const k = TABS.findIndex((x) => x.key === t);
    latest.current.onTab(t);
    if (el) el.scrollTo({ left: k * el.clientWidth, behavior: reduced() ? "auto" : "smooth" });
  };
  return { onScroll, go };
}

/** 탭 밑줄을 스크롤 자리(0~2 사이 소수)에 맞춘다: 두 탭 사이면 두 탭의 자리·너비 사이로 */
function paintBar(b: HTMLSpanElement | null, tabs: (HTMLButtonElement | null)[], pos: number) {
  const i = Math.max(0, Math.min(TABS.length - 1, Math.floor(pos)));
  const j = Math.min(TABS.length - 1, i + 1);
  const a = tabs[i];
  const c = tabs[j];
  if (!b || !a || !c) return;
  const f = Math.max(0, Math.min(1, pos - i));
  b.style.transform = `translateX(${a.offsetLeft + (c.offsetLeft - a.offsetLeft) * f}px)`;
  b.style.width = `${a.offsetWidth + (c.offsetWidth - a.offsetWidth) * f}px`;
}

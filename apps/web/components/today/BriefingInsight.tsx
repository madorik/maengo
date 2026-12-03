"use client";

import Link from "next/link";
import { showGains, type GainShow } from "@/lib/gains";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Crown, IconBell, IconCheck, IconChevronRight, IconFlag, IconPlay } from "@/components/icons";
import { BELL_OFF, BELL_ON } from "@/components/report/ResultFollowButton";
import { CalendarDate } from "@/components/report/blocks";
import { UnlockCrown } from "@/components/premium/UnlockCrown";
import { BrandMango } from "@/components/abilities/MyTier";
import { ToneIcon } from "@/components/ui/ToneIcon";
import { AskChat, type AskTarget } from "@/components/article/AskChat";
import { AiMark } from "@/components/ui/AiMark";
import { usePlayer } from "@/components/providers/PlayerProvider";
import { useCallName, useProfile } from "@/components/providers/ProfileProvider";
import { useToday } from "@/components/providers/TodayProvider";
import { PhotoImg } from "@/components/ui/PhotoImg";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { setTourState, subscribeTour, tourState, TOUR_CLOSE_INSIGHT_EVENT, TOUR_FOLLOW_EVENT } from "@/lib/premium-tour";
import { MoneyPart } from "./MoneyPart";
import { Thumb } from "./Thumb";
import { SECTION_LABEL, isSection } from "@maengo/core/sections";
import { kstDate } from "@maengo/core/kst";
import { MARKET_SERIES, formatChange, formatMarket, insightChange, marketDateLabel, type InsightMarket } from "@maengo/core/markets";
import { SLOT_LABEL } from "@maengo/core/sections";
import type { FeedItem } from "@/lib/types";
import type { BriefingInsight, InsightTone } from "@/lib/server/briefing-insight";
import { SEEN_MIN } from "@/lib/insight-rules";
import { alsoOf, figureText, keepNumbers, pointsOf, shortLabel, whoOf } from "@/lib/insight-card";
import { track } from "@/lib/analytics";
import { withBase } from "@/lib/base-path";
import { dueLabel, dueOf } from "@/lib/econ-calendar";
import { termQuestion, termsIn } from "@/lib/glossary";

/**
 * 오늘 화면의 인사이트 두 조각. 서버가 흐름을 만들어 끼운다(today/page.tsx, lib/server/briefing-insight.ts).
 * - InsightHead: 머리. 작은 줄 '출근길 브리핑, 11월 26일 수요일' 아래 인사이트 한 줄(insight.headline)이 굵은 제목(주황 형광펜),
 *   그 아래 제목의 근거 사실 한 줄(성격 알약 + 숫자 든 사실, lead). 인사이트가 없거나 만드는 중이면 '출근길 브리핑'과 '날짜, 소식 n개' 한 줄. 시간('8분')은 적지 않는다.
 * - InsightFlows: '오늘의 흐름'. 흐름 카드를 옆으로 넘긴다(2026-11-26 시안 C안, 사용자: 사진·제목만 있는 카드는 다른 뉴스 앱과 다를 게 없다,
 *   핵심 요약 카드는 좌우로 넘기고 이미지는 잘 보이게, 재생 버튼은 뺀다): 위쪽 큰 사진에 소식 수·흐름 제목 → 핵심 요약 두 줄 →
 *   '국내 주식에 부담 요인' + 영향 한 문장(같은 흐름이 다른 관심에도 닿으면 한 줄 더). 카드를 누르면 흐름 상세 시트. 만드는 동안은 같은 자리에 진행 카드(InsightFallback).
 * 'OO님에게 맞춤 인사이트' 꼬리표·맞춤 체크 칸(MatchCheck)은 없다. 맞춤 체크는 흐름 상세 시트 아래쪽의 '챙겨 볼 것'에.
 * 언론 N곳·기사 N건은 보여 주지 않는다(2026-11-12 사용자: 날짜만)
 */
export function InsightHead({
  headline,
  lead = null,
  failed = false,
}: {
  /** 인사이트 한 줄. 없으면(못 만들었거나 만드는 중) 제목만 */
  headline: string | null;
  /** 제목 아래 줄: 제목의 근거 사실과 성격(형식 13부터) */
  lead?: BriefingInsight["lead"] | null;
  /** 소식은 있는데 만들지 못했다(모델 오류·키 없음). 다시 열면 다시 만든다 */
  failed?: boolean;
}) {
  const { data } = useToday();
  const name = useCallName();
  const slotLabel = SLOT_LABEL[data.slot ?? "am"];
  // 인사 날짜 끝의 때(아침·저녁 등)는 떼고 출근길·퇴근길을 붙인다(저녁에 출근길 브리핑을 보면 "저녁 출근길"이 되지 않게)
  const day = data.greetingDate.replace(/\s*(오전|오후|새벽|아침|점심|낮|저녁|밤)$/, "");
  if (headline) {
    return (
      <>
        <p className="text-[14px] font-medium text-sub">
          {slotLabel} 브리핑, {day}
        </p>
        {/* 주황 형광펜을 글자 아래쪽에 줄마다 긋는다(globals.css insight-mark, 2026-11-26 사용자: 지난번처럼 형광펜 밑줄).
            줄은 띄어쓰기에서만 바꾸고(break-keep) 두 줄 길이를 고르게(text-balance) — 사용자: 줄바꿈이 자연스러워야 */}
        <h1 id="briefing-title" className="mt-1 break-keep text-[22px] font-extrabold leading-[1.4] tracking-[-0.04em] text-balance">
          <span className="insight-mark">{callName(headline, name)}</span>
        </h1>
        {/* 제목이 무엇에 근거했는지(2026-11-26 사용자: 핵심 요약과 나한테 어떤 영향인지가 보여야 다른 뉴스 앱과 다르다) */}
        {lead?.fact && (
          <p className="mt-2.5 break-keep text-[15px] font-medium leading-[1.65] text-ink/85">
            <ToneChip tone={lead.tone} className="mr-1.5 align-[1px]" />
            {lead.fact}
          </p>
        )}
      </>
    );
  }
  const count = data.items.length;
  return (
    <>
      <h1 id="briefing-title" className="text-[24px] font-extrabold tracking-[-0.04em]">
        {slotLabel} 브리핑
      </h1>
      <p className="mt-1 text-[14px] font-medium text-sub">
        {day}
        {count > 0 && `, 소식 ${count}개`}
      </p>
      {failed && (
        <p role="status" className="mt-1.5 text-[14px] font-medium leading-snug text-sub">
          오늘의 인사이트를 만들지 못했어요. 잠시 뒤 다시 열어 주세요.
        </p>
      )}
    </>
  );
}

/** AI가 쓴 글에 남은 'OO님'·'회원님'을 프로필 이름으로(이름 없는 계정(운영엔 없다)만 '회원님') */
export function callName(s: string, name: string | null): string {
  return s.replace(/(?:OO|○○|회원)님/g, name ? `${name}님` : "회원님");
}

/**
 * AI가 쓴 글에 남은 'OO님'·'회원님'을 프로필 이름으로(형식 4부터는 AI가 부르지 않는다. 그 전에 만든 글이 다시 만들지 못해 남았을 때만).
 * 이름은 Gemini에 보내지 않는다(개인정보 처리방침 5조)
 */
function withName(insight: BriefingInsight, name: string | null): BriefingInsight {
  const n = (s: string) => callName(s, name);
  return {
    ...insight,
    headline: n(insight.headline),
    // 꼬리표에 호칭이 들어가면('주식하는 당신') 꼬리표를 숨긴다(AI가 부르지 말라는 말을 어길 때)
    flows: insight.flows.map((f) => ({ ...f, title: n(f.title), text: n(f.text), tag: f.tag && !/당신|님/.test(f.tag) ? f.tag : "", why: f.why && n(f.why), watch: f.watch?.map(n) })),
    checks: insight.checks.map((c) => ({ ...c, text: n(c.text) })),
    personal: insight.personal?.map((x) => ({ ...x, title: n(x.title), text: n(x.text) })),
  };
}

/** 흐름 하나에 묶인 소식의 사진(있는 것만). 첫 소식 사진이 카드 바탕이 되고, 없으면 다음 소식 사진을 쓴다 */
function photosOf(ids: number[], items: FeedItem[]): string[] {
  return ids
    .map((id) => items.find((i) => i.clusterId === id))
    .map((i) => i?.photo?.url ?? i?.thumbnail ?? "")
    .filter(Boolean);
}

/** 카드 줄의 가장자리(머리 글자와 같은 줄)와 카드 사이 간격. 카드 너비는 줄 너비에서 30px을 빼서 다음 카드가 40px쯤 보이게(넘길 수 있다는 표시) */
const EDGE = 22;
const GAP = 12;

/**
 * 오늘의 흐름(2026-11-26 시안 E안, 사용자: 더 임팩트 있게): '오늘의 흐름' + 오른쪽 '전체 보기'(지금 보는 카드의 흐름 상세 시트)
 * → 흐름 카드를 옆으로 넘긴다(scroll-snap). 카드 위 관심 탭 줄('⚠ 국내 주식'·'👁 내 집 마련')은 같은 날 사용자가 빼라고 했다
 *   (카드 위에 제목 라벨이 생긴다). 다음 카드가 옆에 조금 보여서 넘길 수 있는 걸 안다.
 * 카드를 누르면 흐름 상세 시트(2026-11-11 사용자: 누르면 상세를 볼 수 있어야 한다). 카드에 재생 버튼은 없다(2026-11-26 사용자) — 듣기는 떠 있는 플레이어와 흐름 상세에서
 */
export function InsightFlows({
  insight: made,
  personalOff = false,
}: {
  insight: BriefingInsight;
  /** 설정에서 맞춤 인사이트를 껐다(챙겨 볼 것이 비는 게 정상이라 읽을수록 좋아진다는 안내를 하지 않는다) */
  personalOff?: boolean;
}) {
  const name = useCallName();
  const { data } = useToday();
  const insight = withName(made, name);
  /** 열어 본 흐름(상세 시트) */
  const [open, setOpen] = useState<number | null>(null);
  /** 연 흐름·'결과 알림'을 누른 확인거리(형식 20, 서버 briefing_insights.data.marks와 같은 모양) */
  const [marks, setMarks] = useState<NonNullable<BriefingInsight["marks"]>>(made.marks ?? {});
  /** 결과 알림을 눌렀을 때 서버가 알려 준 바로 알림 여부(on: 결과 기사가 나오면 바로 알림, limit: 한꺼번에 5개까지라 다음 브리핑에서만) */
  const [pushState, setPushState] = useState<"on" | "limit" | null>(null);
  const premium = useProfile().plan === "plus";
  // 종만 있어 켜졌는지 글로 잠깐 알린다(리포트 일정의 결과 알림과 같은 말)
  const toast = useToast();
  /** 이 화면에서 이미 '열었다'를 보낸 흐름 */
  const sentOpen = useRef(new Set<number>());
  const count = insight.flows.length;
  const opened = open === null ? null : insight.flows[open];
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
  // 흐름 상세를 연 것을 남긴다(2026-11-28: 상세를 여는지 몰랐다). 흐름마다 한 번
  const openFlow = (k: number) => {
    setOpen(k);
    if (sentOpen.current.has(k) || marks.opened?.includes(k)) return;
    sentOpen.current.add(k);
    void mark({ kind: "open", flow: k });
  };
  // '결과 알림': 바로 바꿔 보이고, 서버가 남긴 값으로 맞춘다(못 남기면 되돌린다). quiet면 알림 글을 띄우지 않는다(한꺼번에 켤 때)
  const follow = async (k: number, text: string, on: boolean, quiet = false) => {
    const before = marks;
    const rest = (marks.follow ?? []).filter((x) => !(x.flow === k && x.text === text));
    setMarks({ ...marks, follow: on ? [...rest, { flow: k, text }] : rest });
    const res = await mark({ kind: on ? "follow" : "unfollow", flow: k, text });
    setMarks(res?.marks ?? before);
    if (on && (res?.push === "on" || res?.push === "limit")) setPushState(res.push);
    if (quiet) return !!res?.marks;
    if (!res?.marks) toast.showError("결과 알림을 바꾸지 못했어요");
    else toast.showError(!on ? "결과 알림을 껐어요" : res.push === "limit" ? "다음 브리핑에서 먼저 알려 드릴게요" : "결과 나오면 알려 드릴게요");
    return !!res?.marks;
  };
  // Premium 혜택 보기 2단계(lib/premium-tour.ts): 다음에 확인할 것이 있는 첫 이슈를 열고, 안내 카드의 '네, 받을게요'면 그 확인거리 결과 알림을 모두 켠다(이미 켠 건 그대로)
  const followAllForTour = async () => {
    // 시트를 닫아 버렸으면 다음에 확인할 것이 있는 첫 이슈를 다시 연다
    const k = open ?? made.flows.findIndex((f) => !!f.watch?.length);
    if (k < 0) return;
    if (open === null) openFlow(k);
    const already = new Set((marks.follow ?? []).filter((x) => x.flow === k).map((x) => x.text));
    let ok = true;
    for (const text of insight.flows[k]?.watch ?? []) if (!already.has(text)) ok = (await follow(k, text, true, true)) && ok;
    toast.showError(ok ? "결과 나오면 알려 드릴게요" : "결과 알림을 다 켜지 못했어요");
  };
  useEffect(() => {
    const openForTour = () => {
      const t = tourState();
      if (!t || t.step !== 2 || t.insightOpened) return;
      const k = made.flows.findIndex((f) => !!f.watch?.length);
      // 오늘 브리핑에 확인거리가 없으면 이 단계를 건너뛴다(브리핑 듣기로)
      if (k < 0) return setTourState({ ...t, step: 3, played: [...t.played, 2] });
      setTourState({ ...t, insightOpened: true });
      openFlow(k);
    };
    const followAll = () => void followAllForTour();
    const close = () => setOpen(null);
    openForTour();
    const off = subscribeTour(openForTour);
    window.addEventListener(TOUR_FOLLOW_EVENT, followAll);
    window.addEventListener(TOUR_CLOSE_INSIGHT_EVENT, close);
    return () => {
      off();
      window.removeEventListener(TOUR_FOLLOW_EVENT, followAll);
      window.removeEventListener(TOUR_CLOSE_INSIGHT_EVENT, close);
    };
  });
  if (!count) return null;
  return (
    <section aria-labelledby="flows-title" className="mt-4">
      <div className="flex min-h-11 items-center justify-between gap-2 px-1.5">
        {/* 2026-11-26 사용자: '오늘의 흐름'은 밖에서 보면 뜻이 애매하다 → '오늘의 핵심 이슈', 2026-11-27 → '오늘의 이슈 분석' */}
        <h2 id="flows-title" className="text-[20px] font-extrabold tracking-[-0.04em]">
          오늘의 이슈 분석
        </h2>
        {/* '전체 보기'는 뺐다(2026-11-26 사용자). 카드를 누르면 상세가 열린다.
            '브리핑 듣기'(브리핑 음성 챕터)는 2026-12-01 사용자 요청으로 되돌렸다: 핵심 요약 줄이 제목투 조각이라 읽으면 어색했다 */}
      </div>
      {!!insight.followups?.length && <Followups list={insight.followups} />}
      <ul
        aria-label="오늘의 이슈 분석 카드"
        style={{ paddingInline: EDGE, scrollPaddingInline: EDGE, columnGap: GAP }}
        className={`-mx-4 flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden mt-1`}
      >
        {insight.flows.map((f, k) => (
          <FlowCard key={f.title} flow={f} personal={insight.personal} onOpen={() => openFlow(k)} />
        ))}
      </ul>
      <Sheet title={opened?.title ?? ""} open={!!opened} onClose={() => setOpen(null)}>
        {opened && open !== null && (
          <FlowDetail
            key={open}
            flow={opened}
            index={open}
            care={careOf(insight, open, personalOff, name)}
            followed={(marks.follow ?? []).filter((x) => x.flow === open).map((x) => x.text)}
            onFollow={(text, on) => void follow(open, text, on)}
            premium={premium}
            pushLimit={pushState === "limit"}
            onClose={() => setOpen(null)}
          />
        )}
      </Sheet>
    </section>
  );
}

/**
 * 지난번 확인하기로 한 것의 결과(형식 20, 2026-11-28 '내일로 이어지는 확인거리'): 이슈 카드 위 한 장. 지난 브리핑 확인거리(흐린 작은 글) 아래
 * 오늘 소식에서 찾은 결과(굵게), 누르면 그 소식. '결과 알림'을 누른 것이 먼저 온다(서버가 정렬). 카드 줄과 같은 왼쪽 선에 맞춘다(EDGE)
 */
function Followups({ list }: { list: NonNullable<BriefingInsight["followups"]> }) {
  const { data } = useToday();
  return (
    <section aria-labelledby="followups-title" className="mx-1.5 mb-3 mt-1 rounded-[22px] border border-line bg-paper px-4 pt-3.5">
      <h3 id="followups-title" className="flex items-center gap-1.5 text-[13px] font-extrabold text-mango-deep">
        <IconFlag className="size-[14px]" />
        지난번 확인하기로 한 것
      </h3>
      <ul className="divide-y divide-line">
        {list.map((f) => {
          const token = data.items.find((i) => i.clusterId === f.id)?.token;
          const body = (
            <span className="min-w-0 flex-1">
              <span className="block break-keep text-[13px] font-semibold leading-[1.5] text-sub">{keepNumbers(f.watch)}</span>
              <span className="mt-1 block break-keep text-[16px] font-bold leading-[1.5] tracking-[-0.025em] text-ink">{keepNumbers(f.result)}</span>
            </span>
          );
          return (
            <li key={f.watch}>
              {token ? (
                <Link href={`/article/${token}`} className="flex items-center gap-3 py-3.5 no-underline">
                  {body}
                  <IconChevronRight className="size-4 shrink-0 text-faint" />
                </Link>
              ) : (
                <div className="py-3.5">{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * 흐름 카드 한 장(2026-11-26 시안 E안, 사용자: 오늘의 흐름을 더 임팩트 있게). 카드 전체가 흐름 상세 시트 버튼.
 * ① 위쪽 큰 사진(228px, 이미지가 잘 보여야 눈이 간다). 글자는 사진 위라 밝기 설정과 상관없이 흰 글자, 사진이 없으면 남색 바탕.
 *    - 왼쪽 위: 흐름 제목. 핵심 숫자가 있으면(형식 15) 그 아래 큰 숫자 '−4.6%' + 이름 '코스피 장중', 없으면 제목을 크게 + '소식 n개'
 *    - 오른쪽 아래: 흰 알약 '⚠ 국내 주식에 부담 요인'(영향이 있을 때), 같은 흐름이 다른 관심에도 닿으면 작은 알약 하나 더
 *      (2026-11-26 사용자: 제목은 왼쪽 위로, 부담 요인 같은 라벨은 오른쪽 아래로)
 * ② 영향 한 문장(굵게) ③ 핵심 요약 두 줄(points, 예전 형식은 사실 + 설명 첫 문장) ④ '자세히 보기'.
 * 카드 높이는 줄에서 가장 긴 카드에 맞추고(늘어남), 남는 자리는 요약과 '자세히 보기' 사이로 가서 '자세히 보기' 줄이 카드마다 같은 높이에 온다
 */
function FlowCard({ flow, personal, onOpen }: { flow: BriefingInsight["flows"][number]; personal: BriefingInsight["personal"]; onOpen: () => void }) {
  const { data } = useToday();
  const photo = photosOf(flow.ids, data.items)[0];
  const tone: InsightTone | null = flow.effect && flow.tone ? flow.tone : null;
  const points = pointsOf(flow);
  const who = whoOf(flow.links);
  const also = tone ? alsoOf(flow, who, personal) : null;
  const figure = flow.figure ? { value: figureText(flow.figure.value), label: flow.figure.label } : null;
  return (
    <li className="flex w-[calc(100%-30px)] max-w-[360px] shrink-0 snap-start">
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={onOpen}
        className="flex w-full flex-col overflow-hidden rounded-[22px] border border-line bg-paper text-left active:scale-[0.99] motion-reduce:active:scale-100"
      >
        <span className="relative block h-[228px] w-full shrink-0 bg-[#1F2340]">
          {photo && <PhotoImg src={photo} size="card" className="absolute inset-0 size-full" />}
          {/* 제목이 놓이는 위쪽은 진하게, 알약이 놓이는 아래쪽은 옅게(흰 알약이라 많이 어둡지 않아도 된다), 가운데는 사진이 그대로 보이게 */}
          <span
            aria-hidden="true"
            className="absolute inset-0 bg-[linear-gradient(180deg,rgba(12,13,16,0.84)_0%,rgba(12,13,16,0.55)_40%,rgba(12,13,16,0)_68%,rgba(12,13,16,0.24)_100%)]"
          />
          {/* 왼쪽 위: 흐름 제목(핵심 숫자가 있으면 제목 바로 아래에 크게) */}
          <span className="absolute inset-x-4 top-3.5 block text-white [text-shadow:0_1px_8px_rgba(12,13,16,0.35)]">
            {figure ? (
              <>
                <span className="line-clamp-2 block break-keep text-[17px] font-extrabold leading-[1.35] tracking-[-0.04em]">{flow.title}</span>
                <span className="mt-0.5 flex items-baseline gap-2">
                  <span className={`shrink-0 font-extrabold leading-[1.15] tracking-[-0.04em] tabular-nums ${figure.value.length > 6 ? "text-[34px]" : "text-[42px]"}`}>{figure.value}</span>
                  <span className="min-w-0 truncate text-[14px] font-bold text-white/85">{figure.label}</span>
                </span>
              </>
            ) : (
              <>
                <span className="line-clamp-2 block break-keep text-[22px] font-extrabold leading-[1.32] tracking-[-0.045em]">{flow.title}</span>
                <span className="mt-1 block text-[13px] font-bold text-white/85">소식 {flow.ids.length}개</span>
              </>
            )}
          </span>
          {/* 오른쪽 아래: 판정 알약(2026-11-26 사용자: 제목은 왼쪽 위, 라벨은 오른쪽 아래) */}
          {tone && (
            <span className="absolute inset-x-3.5 bottom-3.5 flex flex-col items-end gap-1.5">
              <TonePill tone={tone} who={who} />
              {also && <TonePill tone={also.tone} who={also.who} small />}
            </span>
          )}
        </span>
        <span className="flex flex-1 flex-col px-4 pt-3.5">
          {flow.effect && <span className="block break-keep text-[17px] font-extrabold leading-[1.42] tracking-[-0.035em] text-balance">{flow.effect}</span>}
          {points.length > 0 && (
            <span className={`flex flex-col gap-[3px] ${flow.effect ? "mt-2" : ""}`}>
              {points.map((t) => (
                <span key={t} className="flex gap-2 text-[14px] font-medium leading-[1.5] tracking-[-0.02em] text-ink/75">
                  <span aria-hidden="true" className="mt-[9px] size-1 shrink-0 rounded-full bg-sub" />
                  <span className="line-clamp-2 break-keep">{t}</span>
                </span>
              ))}
            </span>
          )}
          <span aria-hidden="true" className="min-h-2 flex-1" />
          <span className="flex h-11 items-center gap-0.5 text-[14px] font-bold text-sub">
            자세히 보기
            <IconChevronRight className="size-4" />
          </span>
        </span>
      </button>
    </li>
  );
}

/** 사진 위 흰 알약 '⚠ 국내 주식에 부담 요인'. 흰 바탕이라 어두운 화면에서도 밝은 화면의 판정 색(keep-light). small은 둘째 관심 */
function TonePill({ tone, who, small = false }: { tone: InsightTone; who: string; small?: boolean }) {
  return (
    <span
      className={`keep-light inline-flex max-w-full items-center gap-[5px] rounded-full font-extrabold text-[#1F2340] shadow-[0_2px_10px_rgba(12,13,16,0.18)] ${small ? "h-[26px] bg-white/92 pl-[9px] pr-[11px] text-[12.5px]" : "h-[30px] bg-white pl-2.5 pr-3 text-[13px]"}`}
    >
      <ToneIcon tone={tone} className={`shrink-0 ${small ? "size-[13px]" : "size-3.5"} ${VERDICT[tone].text}`} />
      <span className="truncate">
        {who && `${who}에 `}
        <span className={VERDICT[tone].text}>{TONE_LABEL[tone]}</span>
      </span>
    </span>
  );
}

/** 챙겨 볼 것(옛 맞춤 체크, 2026-11-26 홈에서 시트 아래쪽으로): 이 흐름의 소식에 닿는 맞춤 체크·할 일, 못 만들었을 때의 안내 */
interface Care {
  personal: NonNullable<BriefingInsight["personal"]>;
  checks: BriefingInsight["checks"];
  /** 비었거나 읽은 소식이 적을 때 왜인지와 어떻게 하면 좋아지는지(첫 흐름 시트에만) */
  hint: { title: string | null; text: string } | null;
  /** 맹고 분석 상자와 같은 관심을 짚는 맞춤 체크의 설명. 챙겨 볼 것에서는 빼고, 상자에 연결 문장(relation)이 없을 때만 아래 줄로 */
  merged: string | null;
}

/**
 * 맞춤 체크(2026-11-11 사용자: 사용자 맞춤 체크 항목이어야 한다)와 생활 속 할 일을 흐름마다 나눈다: 그 흐름의 소식(id)에 닿는 것만.
 * 어느 흐름에도 닿지 않는 것은 첫 흐름 시트로(잃지 않게). 맞춤 체크가 비었거나 읽은 소식이 적으면 왜인지와 어떻게 하면 좋아지는지 알린다
 * (2026-11-13 사용자: '이전에 읽던 소식이 아직 없다', '많이 읽을수록 분석을 잘해 준다'). 제목 아래에서 이미 '오늘은 맞춤 소식이 없어요'를 말한 형식 13은 또 말하지 않는다
 */
function careOf(insight: BriefingInsight, k: number, personalOff: boolean, name: string | null): Care {
  const mine = (id: number) => insight.flows[k]?.ids.includes(id) || (k === 0 && !insight.flows.some((f) => f.ids.includes(id)));
  const all = insight.personal ?? [];
  const recent = insight.basis?.recent ?? 0;
  const noted = !!insight.lead && !insight.lead.about;
  const hint = !personalOff && !noted && (!all.length || recent < SEEN_MIN);
  // 같은 말 두 번 하지 않기(2026-11-28 검토): 맹고 분석 상자가 짚는 관심(예: 대출 이자)과 같은 관심을 이 흐름 소식으로 짚은 맞춤 체크는
  // '챙겨 볼 것'에 또 쓰지 않는다(상자 제목 '시장금리 하락세가 …'과 체크 제목 '시장금리 하락세가 …'이 겹쳤다). 그 설명은 상자에 연결 문장이 없을 때만 아래 줄로
  const flow = insight.flows[k];
  const who = flow?.effect ? whoOf(flow.links?.length ? flow.links : flow.tag ? [flow.tag] : []) : "";
  const same = who ? all.find((x) => flow!.ids.includes(x.id) && shortLabel(x.about) === who) : undefined;
  return {
    personal: all.filter((x) => mine(x.id) && x !== same),
    merged: same?.text ?? null,
    checks: insight.checks.slice(0, 1).filter((c) => mine(c.id)),
    hint:
      hint && k === 0
        ? {
            title: all.length ? null : recent === 0 ? "아직 읽은 소식이 없어서 챙겨 볼 것을 짚지 못했어요" : "오늘은 챙겨 볼 것으로 짚을 소식이 없어요",
            text: all.length ? "소식을 많이 읽을수록 챙겨 볼 것이 더 정확해져요." : `소식을 많이 읽고 들을수록 ${name ? `${name}님에게` : "나에게"} 맞는 인사이트를 더 정확하게 분석해 드려요.`,
          }
        : null,
  };
}

/** 영향의 성격 표시(2026-11-13 사용자: 신뢰도 있는 말투 → 차분한 분석 용어) */
const TONE_LABEL: Record<InsightTone, string> = { plus: "긍정 요인", minus: "부담 요인", watch: "지켜볼 변수" };

/** 성격 배지(긍정 요인 파랑, 부담 요인 주황, 지켜볼 변수 빨강) */
function ToneChip({ tone, className = "" }: { tone: InsightTone; className?: string }) {
  const cls = tone === "plus" ? "bg-plus-tint text-plus" : tone === "minus" ? "bg-minus-tint text-minus" : "bg-watch-tint text-watch";
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-bold ${cls} ${className}`}>
      <ToneIcon tone={tone} />
      {TONE_LABEL[tone]}
    </span>
  );
}

/** 묶인 소식의 출처 한 줄: '연합뉴스 마켓 외 3곳 보도, 11월 6일'(언론사 이름 sourceLabel, author는 기자 이름일 때가 많다) */
function sourceLine(items: FeedItem[]): string {
  const names = [...new Set(items.map((i) => i.sourceLabel || i.author).filter(Boolean))].slice(0, 2);
  const total = items.reduce((n, i) => n + Math.max(1, i.sourceCount ?? 1), 0);
  const date = items[0]?.publishedLabel;
  if (!names.length) return "";
  // 가운뎃점으로 이어 붙인 메타 줄 대신 문장으로: '연합뉴스 마켓 외 3곳 보도, 11월 6일'
  const more = total - 1;
  return `${names[0]}${more > 0 ? ` 외 ${more}곳` : ""} 보도${date ? `, ${date}` : ""}`;
}

/**
 * 흐름 상세 물어보기의 추천 질문(AI를 부르지 않고 흐름에서 바로). 글 화면 기본 질문(ASK_CHIPS)처럼 반말.
 * 내 관심 꼬리표('자주 보는 경제', '3일 전 읽은 … 소식')는 문장에 넣으면 어색해서 쓰지 않는다
 */
function flowChips(flow: BriefingInsight["flows"][number]): string[] {
  const tone = flow.effect && flow.tone ? flow.tone : null;
  return [
    tone ? `왜 ${TONE_LABEL[tone]}${tone === "watch" ? "라고" : "이라고"} 봤어?` : "이게 왜 나랑 관련 있어?",
    "앞으로 뭘 지켜보면 돼?",
    "더 쉽게 설명해 줘",
  ];
}

/** 판단 색(2026-11-13 사용자 지정: 긍정 요인 파랑, 부담 요인 주황, 지켜볼 변수 빨강) */
const VERDICT: Record<InsightTone, { text: string }> = {
  plus: { text: "text-plus" },
  minus: { text: "text-minus" },
  watch: { text: "text-watch" },
};

/**
 * 흐름 상세의 단락: 굵은 제목(17px) + 내용. 단락 사이는 선 대신 넉넉한 틈으로 나눈다
 * (2026-11-28 사용자 '가독성 좋게': 13px 회색 이름 + 얇은 선이 여섯 번 되풀이돼 무엇이 중요한지 안 보였다)
 */
function Part({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="mt-9 first:mt-0">
      <h3 className="text-[17px] font-extrabold tracking-[-0.03em] text-ink">{label}</h3>
      <div className="mt-3.5">{children}</div>
    </section>
  );
}

/**
 * 목록 줄 앞 표시: 회색 둥근 네모 안의 선 아이콘(2026-11-28 사용자: 주황 동그라미 말고 다른 예쁜 아이콘).
 * 다음에 확인할 것은 깃발, 챙겨 볼 것의 할 일은 종(체크는 핵심 요약 분석 줄 앞에만 써서 한 화면에 체크가 두 모양이 되지 않게, 2026-11-28 검토)
 */
function RowMark({ icon }: { icon: ReactNode }) {
  return (
    <span aria-hidden="true" className="flex size-[30px] shrink-0 items-center justify-center rounded-[10px] bg-snow text-ink">
      {icon}
    </span>
  );
}

/** 숫자로 보면의 작은 선 크기(viewBox, 주간 리포트 '지난주 시장'과 같다) */
const SW = 72;
const SH = 26;

/**
 * 숫자로 보면(형식 20, 2026-11-28 '정리한 할 일 다 해'): 흐름에 나온 지수·환율·금리의 실제 값(한국은행 ECOS). 주간 리포트 '지난주 시장' 줄과 같은 모양 —
 * 이름과 값의 날짜·견준 때, 작은 선(일별 거래일 열흘·월별 일곱 달), 값과 ▲▼ 등락(색 없이: 판단 색과 섞이지 않게, 0061d01 결정)
 */
function MarketRows({ markets }: { markets: InsightMarket[] }) {
  const rows = markets.flatMap((m) => {
    const c = insightChange(m);
    if (!c) return [];
    const vals = m.points.map((p) => p.value);
    const min = Math.min(...vals);
    const span = Math.max(...vals) - min || 1;
    const x = (i: number) => 3 + (i * (SW - 6)) / Math.max(1, vals.length - 1);
    const y = (v: number) => 4 + (1 - (v - min) / span) * (SH - 8);
    return [{ m, c, f: formatChange(m.key, c), path: `M${vals.map((v, i) => `${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" L")}`, end: { x: x(vals.length - 1), y: y(vals.at(-1)!) } }];
  });
  if (!rows.length) return null;
  return (
    <Part label="숫자로 보면">
      <ul className="-mt-1">
        {rows.map(({ m, c, f, path, end }) => {
          const name = MARKET_SERIES[m.key].name;
          return (
            <li key={m.key} className="flex items-center gap-3 border-t border-line py-3.5 first:border-t-0">
              <span className="min-w-0 flex-1">
                <span className="block break-keep text-[16px] font-bold tracking-[-0.02em] text-ink">{name}</span>
                <span className="mt-0.5 block text-[13px] font-medium text-sub">
                  {marketDateLabel(m)}, {c.versus}
                </span>
              </span>
              <svg viewBox={`0 0 ${SW} ${SH}`} className="h-[26px] w-[72px] shrink-0 text-ink" role="img" aria-label={`${name} 최근 흐름, ${formatMarket(m.key, c.to)}, ${c.versus} ${f.spoken}`}>
                <path d={path} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                <circle cx={end.x} cy={end.y} r="3" fill="currentColor" />
              </svg>
              <span className="min-w-[5.75rem] text-right">
                <span className="block text-[18px] font-extrabold tracking-[-0.03em] tabular-nums text-ink">{formatMarket(m.key, c.to)}</span>
                <span className="mt-px block text-[13px] font-bold tabular-nums text-ink/80">{f.text}</span>
              </span>
            </li>
          );
        })}
      </ul>
      <p className="mt-1 text-[12.5px] font-medium leading-normal text-sub">출처: 한국은행 경제통계시스템(ECOS)</p>
    </Part>
  );
}

/** 'M월 D일' */
const dayText = (date: string) => `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일`;

/**
 * 앞서 나온 관련 소식(형식 20): 최근 7일 가까운 소식을 날짜 차례로 잇고 맨 끝에 '오늘'(이 흐름의 핵심 사실). 왼쪽 날짜, 가운데 점과 선, 오른쪽 제목(누르면 그 소식).
 * 벡터로 고른 '관련' 소식이라 같은 사건이 아닐 수도 있어서 '앞서 있었던 일'이 아니라 '앞서 나온 관련 소식'
 */
function StoryRows({ story, now }: { story: NonNullable<BriefingInsight["flows"][number]["story"]>; now: string }) {
  const rows = [...story.map((x) => ({ key: String(x.id), label: dayText(x.date), title: x.title, href: x.token ? `/article/${x.token}` : null, today: false })), { key: "today", label: "오늘", title: now, href: null, today: true }];
  return (
    <Part label="앞서 나온 관련 소식">
      <ol>
        {rows.map((r, k) => (
          <li key={r.key} className="grid grid-cols-[60px_12px_minmax(0,1fr)] gap-x-2.5">
            <span className={`pt-[2px] text-[13px] font-bold tabular-nums ${r.today ? "text-mango-deep" : "text-sub"}`}>{r.label}</span>
            <span aria-hidden="true" className="relative flex justify-center">
              <span className={`relative z-[1] mt-[7px] size-[9px] rounded-full ${r.today ? "bg-mango" : "bg-line-dark"}`} />
              {k < rows.length - 1 && <span className="absolute -bottom-[7px] top-[16px] w-px bg-line" />}
            </span>
            <span className={k < rows.length - 1 ? "pb-4" : ""}>
              {r.href ? (
                <Link href={r.href} className="line-clamp-2 break-keep text-[15px] font-semibold leading-[1.5] tracking-[-0.02em] text-ink no-underline hover:underline">
                  {r.title}
                </Link>
              ) : (
                <span className="block break-keep text-[15px] font-bold leading-[1.5] tracking-[-0.02em] text-ink">{keepNumbers(r.title)}</span>
              )}
            </span>
          </li>
        ))}
      </ol>
    </Part>
  );
}

/** 관련 소식 줄 아래 흐린 글: '언론 3곳, 11월 23일'(한 곳이면 언론사 이름). 오늘 화면 소식 줄(TodayList metaOf)과 같은 말 */
function rowMeta(item: FeedItem): string {
  const from = (item.sourceCount ?? 0) >= 2 ? `언론 ${item.sourceCount}곳` : item.sourceLabel;
  return [from, item.publishedLabel].filter(Boolean).join(", ");
}

/** 혜택 보기 2단계에서 종 왕관이 열리는 때(ms): 첫 줄, 그다음 줄은 이만큼씩 뒤에 */
const WATCH_UNLOCK_AT = 700;
const WATCH_UNLOCK_STEP = 900;

/**
 * 다음에 확인할 것(형식 20): 맹고 분석 바로 아래. 리포트 일정처럼 달력 날짜(날짜를 모르면 깃발) + 확인거리 + 남은 때('7일 뒤') + 결과 알림 종.
 * 종: 켜짐 = 망고색, 꺼짐 = 흰 속 선(리포트 ResultFollowButton과 같은 모양, 글자 없이). Free는 종 위 왕관, 누르면 Premium 안내.
 * Premium 혜택 보기 2단계(lib/premium-tour.ts)에선 종 위 왕관이 차례로 열린다(globals.css .pu-2)
 */
function WatchNext({
  flow,
  today,
  dataDate,
  followed,
  onFollow,
  premium,
  pushLimit,
}: {
  flow: BriefingInsight["flows"][number];
  today: string;
  dataDate: string;
  followed: string[];
  onFollow: (text: string, on: boolean) => void;
  premium: boolean;
  pushLimit: boolean;
}) {
  if (!flow.watch?.length) return null;
  return (
    <section aria-labelledby="watch-next-title" className="mt-7">
      <h3 id="watch-next-title" className="text-[17px] font-extrabold tracking-[-0.03em] text-ink">
        다음에 확인할 것
      </h3>
      <p className="mt-1 text-[13.5px] font-semibold text-sub">{premium ? "종을 눌러 두면 결과가 나올 때 알려 드려요" : "결과가 나오는 그때 받는 알림은 Premium이에요"}</p>
      <ul className="mt-2.5">
        {flow.watch.map((w, j) => {
          // 남은 때: 글 속 날짜, 없으면 서버가 찾은 날짜(미국 지표 발표일·금통위). 날짜는 달력이 보여 주니 글은 '7일 뒤'만
          const own = dueOf(w, dataDate);
          const due = own ?? (flow.watchDates?.[j] || null);
          const when = due ? dueLabel(due, today) : null;
          const soon = when === "오늘" || when === "내일" || when === "모레";
          const on = followed.includes(w);
          const at = WATCH_UNLOCK_AT + j * WATCH_UNLOCK_STEP;
          return (
            <li key={w} className="flex items-center gap-3.5 border-t border-line py-3.5 last:border-b">
              {due ? (
                <CalendarDate date={due} />
              ) : (
                <span className="flex w-[52px] shrink-0 justify-center">
                  <RowMark icon={<IconFlag className="size-[15px]" />} />
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block break-keep text-[16.5px] font-bold leading-[1.45] tracking-[-0.025em] text-ink">{keepNumbers(w)}</span>
                {when && <span className={`mt-0.5 block text-[13px] font-bold ${soon ? "text-mango-deep" : "text-sub"}`}>{when}</span>}
              </span>
              {premium ? (
                <button
                  type="button"
                  aria-pressed={on}
                  aria-label="결과 알림"
                  title={on ? "결과 알림 켜짐" : "결과 알림 꺼짐"}
                  onClick={() => onFollow(w, !on)}
                  data-watch-bell=""
                  className="relative -my-1.5 flex size-11 shrink-0 items-center justify-center"
                  style={{ "--pu-d": `${at}ms` } as CSSProperties}
                >
                  <IconBell className={`${on ? BELL_ON : `${BELL_OFF} hover:text-ink`} pu-ring-2`} />
                  <UnlockCrown step={2} at={at} className="right-[7px] top-[6px]" />
                </button>
              ) : (
                <Link
                  href="/premium?from=watch_follow"
                  aria-label="결과 알림(Premium)"
                  title="결과 알림은 Premium이에요"
                  className="-my-1.5 flex size-11 shrink-0 items-center justify-center no-underline"
                >
                  <span className="relative">
                    <IconBell className={BELL_OFF} />
                    <Crown className="absolute -right-2 -top-1.5 size-3.5" />
                  </span>
                </Link>
              )}
            </li>
          );
        })}
      </ul>
      {/* Premium은 결과 기사가 나오면 바로 알림(result_follows). 한꺼번에 5개를 넘으면 다음 브리핑에서 먼저 */}
      {premium && followed.length > 0 && (
        <p className="mt-3 text-[13px] font-medium leading-[1.6] text-sub">
          {pushLimit ? "바로 알림은 한꺼번에 5개까지예요. 이건 결과가 나오면 다음 브리핑에서 먼저 알려 드려요." : "결과 기사가 나오면 바로 알림으로 알려 드려요."}
        </p>
      )}
    </section>
  );
}

/**
 * 흐름 상세(시트, 2026-11-11 사용자: 누르면 상세를 볼 수 있어야 한다).
 * 2026-11-13 사용자 여러 번: '임팩트가 없다', '신뢰도 있는 말투로 핵심을', '어떻게 닿나요는 필요 없다',
 * '중요한 핵심 소식이 내가 등록한 관심사와 어떤 연관이고, 앞으로 유의 깊게 볼 것, 나에게 미칠 영향을 분석해야 한다', '디자인 스킬로 개선' →
 * 증권사 리서치 노트처럼 맹고의 판단과 확인된 사실을 나눠 믿을 수 있게:
 * 맨 위 '맹고 분석'(판단 색 굵은 왼쪽 선 + 내 관심 칩 + 판단 낱말 크게 + 나에게 미칠 영향 한 문장) — 눈에 띄는 건 이것 하나 →
 * 확인된 사실(숫자 그대로, 보도 언론·날짜) → 왜 나와 관련 있나요(관심과의 연결·읽던 소식) → 다음에 확인할 것 → 배경(흐리게) → 관련 소식 → 듣기.
 * 번호(①②③)는 순서가 아니라서 뺐다. 판단이 없는 예전 형식은 '왜'를 영향 자리에.
 * 2026-11-14 사용자 '인사이트에도 물어보기 기능 넣어줘': 분석 끝에 '이 분석에 대해 물어보기' → 같은 시트가 맹고 AI 대화로 바뀐다(글 화면과 같은 AskChat,
 * 하루 횟수도 같이 센다). 서버가 저장된 이 흐름과 관련 소식을 맥락으로 붙인다(lib/server/ask.ts). 추천 질문은 흐름에서 바로 만든다.
 * 2026-11-26 시안: 홈의 맞춤 체크 칸을 없애고 그 내용을 관련 소식 아래 '챙겨 볼 것'으로 옮겼다(care)
 * 2026-11-28 사용자 '자세히 보기 가독성 좋게', '핵심 요약을 분석해 주는 웹 디자인으로', '색상이 디자인 톤에 안 맞아', '핵심 요약 카드를 넣지 말고':
 * '핵심 요약을 분석해서 작성돼야 한다', '맹고 분석을 맨 위로, 긍정 알약은 카드 안쪽 오른쪽 위로': 13px 회색 이름 + 얇은 선 단락 여섯 개 → 바이라인(보도 언론·날짜)
 * → 맹고 분석(리포트 '지난주 한 줄'과 같은 남색 판: 노랑 이름표 + 오른쪽 위 흰 판정 알약 / 영향 한 문장 / 관심과의 연결)
 * → 핵심 요약 분석(카드의 요약 두 줄 + 줄마다 분석, 형식 18. 예전 형식은 '무슨 일이 있었나요' 사실 + 흐름 설명)
 * → 다음에 확인할 것(깃발) → 물어보기 → 선 → 근거가 된 소식(오늘 화면 소식 줄 모양) → 챙겨 볼 것 → 듣기.
 * 단락 이름은 17px 굵게, 본문은 16px. 큰 판단 낱말('긍정 요인' 26px)은 뺐다(사용자: 그게 메인 타이틀이 아니다)
 * 2026-11-28 사용자 '정리한 할 일 다 해'(형식 20): 핵심 요약 분석 뒤에 숫자로 보면(ECOS 실제 값·작은 선) → 앞서 나온 관련 소식(지난 7일 → 오늘)
 * → 다음에 확인할 것(남은 때 '6일 뒤' + '결과 알림', 누르면 다음 브리핑에서 결과를 먼저 찾는다) → 물어보기 아래 낯선 말 칩('증안펀드가 뭐야?', 누르면 바로 묻는다)
 */
function FlowDetail({
  flow,
  index,
  care,
  followed,
  onFollow,
  premium,
  pushLimit,
  onClose,
}: {
  flow: BriefingInsight["flows"][number];
  index: number;
  care: Care;
  /** '결과 알림'을 누른 이 흐름 확인거리(형식 20) */
  followed: string[];
  onFollow: (text: string, on: boolean) => void;
  /** Premium이면 결과 기사가 나오는 그때 바로 알림(2026-12-01 결과 알림 신청), Free는 다음 브리핑에서 먼저 */
  premium: boolean;
  /** 바로 알림이 한꺼번에 5개를 넘어 이번 것은 다음 브리핑에서만 */
  pushLimit: boolean;
  onClose: () => void;
}) {
  const { data, listenAccess } = useToday();
  /** 물어보기 화면: true면 그냥 열기, 글이면 그 질문을 바로 묻기(낯선 말 칩) */
  const [asking, setAsking] = useState<boolean | string>(false);
  const p = usePlayer();
  const related = flow.ids.map((id) => data.items.find((i) => i.clusterId === id)).filter((i): i is FeedItem => !!i);
  const canListen = p.enabled && related.some((i) => listenAccess(i.clusterId) !== null);
  const sources = sourceLine(related);
  // 카드 사진 위의 큰 숫자(형식 15)를 상세 맨 위에도 이어 보여 준다(2026-11-28 검토: 카드에서 상세로 넘어오면 숫자가 사라졌다)
  const figure = flow.figure ? { value: figureText(flow.figure.value), label: flow.figure.label } : null;
  const head = !!(figure || sources);
  const who = whoOf(flow.links?.length ? flow.links : flow.tag ? [flow.tag] : []);
  const effect = flow.effect || flow.why;
  const tone: InsightTone | null = flow.effect && flow.tone ? flow.tone : null;
  // 분석 상자 아래 줄: 내 관심과 어떻게 이어지는지(relation, 짧다) → 읽던 소식과의 이어짐(why, 영향 자리에 이미 쓴 게 아닐 때만)
  // → 둘 다 없으면 같은 관심을 짚은 맞춤 체크의 설명(챙겨 볼 것에서 뺀 것). 맞춤 체크 설명을 먼저 두었더니 상자 제목과 같은 말을 되풀이했다(2026-11-28 확인)
  const note = flow.relation || (flow.effect ? flow.why : "") || care.merged || "";
  // 핵심 요약 분석(형식 18): 요약 줄과 그 줄의 분석 짝. 분석이 하나도 없으면(예전 형식) 비워서 '무슨 일이 있었나요'로
  const analyzed = flow.analysis?.some(Boolean) ? (flow.points ?? []).map((point, k) => ({ point, note: flow.analysis?.[k] ?? "" })) : [];
  // 낯선 말 칩(형식 상관없이 글에서 바로, AI 호출 없음): 화면에 보이는 글에 나온 경제 말 두 개까지
  const terms = termsIn([flow.title, flow.fact, ...(flow.points ?? []), ...(flow.analysis ?? []), effect, note, ...(flow.watch ?? [])].filter(Boolean).join(" "));
  const today = kstDate();
  const target: AskTarget = {
    key: `flow.${data.date}.${data.slot ?? "am"}.${index}`,
    ref: { flow: { date: data.date, slot: data.slot ?? "am", index } },
    category: "insight",
    chips: [...terms.map(termQuestion), ...flowChips(flow)],
  };
  if (asking) {
    return (
      <div className="pb-2">
        <button
          type="button"
          onClick={() => setAsking(false)}
          className="-ml-1.5 mb-2 inline-flex min-h-11 items-center gap-0.5 rounded-xl px-1.5 text-[14px] font-semibold text-sub hover:bg-snow hover:text-ink"
        >
          <IconChevronRight className="size-4 rotate-180" />
          분석 보기
        </button>
        <AskChat target={target} variant="sheet" autoAsk={typeof asking === "string" ? asking : undefined} />
      </div>
    );
  }
  return (
    <div className="pb-2">
      {/* 시트 제목 바로 아래 한 줄: 왼쪽은 카드의 큰 숫자('1조 3,900억 수요예측 주문'), 오른쪽 끝은 보도 언론·날짜
          (2026-11-28 사용자: 연합뉴스 마켓 보도는 오른쪽으로). 좁으면 바이라인이 다음 줄 오른쪽으로 내려간다 */}
      {head && (
        <div className="-mt-1 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          {figure && (
            <p className="flex min-w-0 items-baseline gap-1.5">
              <span className="shrink-0 text-[18px] font-extrabold tracking-[-0.03em] text-ink tabular-nums">{figure.value}</span>
              <span className="truncate text-[13px] font-semibold text-sub">{figure.label}</span>
            </p>
          )}
          {sources && <p className="ml-auto text-right text-[13px] font-medium text-sub">{sources}</p>}
        </div>
      )}

      {/* 맹고 분석: 맨 위(2026-11-28 사용자: 맹고 분석을 맨 위로). 화면의 결론 상자라 리포트 '지난주 한 줄'과 같은 판 —
          남색 + 망고 노랑 이름표 + 흰 굵은 글, 구분선 white/12, 다크에서도 같은 남색(같은 날 사용자: 색상이 디자인 톤에 안 맞아).
          판정 알약('대출 이자에 긍정 요인', 흐름 카드의 TonePill 그대로)은 상자 안 오른쪽 위, 이름표와 같은 줄(사용자: 긍정 알약은 카드 안쪽 오른쪽 위로).
          주인공은 영향 한 문장(사용자: 긍정 요인이 메인 타이틀이 아니다) */}
      {effect && (
        <section
          aria-labelledby="flow-analysis"
          className={`rounded-[22px] bg-[#1F2340] px-5 pb-5 pt-4 text-white [--color-focus:#FFC23D] ${head ? "mt-4" : ""}`}
        >
          <div className="flex min-h-[30px] items-center justify-between gap-3">
            <h3 id="flow-analysis" className="shrink-0 text-[13px] font-extrabold text-mango">
              맹고 분석
            </h3>
            {tone && (
              <p className="flex min-w-0 justify-end">
                <TonePill tone={tone} who={who} />
              </p>
            )}
          </div>
          <p className="mt-3 break-keep text-[20px] font-extrabold leading-[1.45] tracking-[-0.04em] text-pretty">{keepNumbers(effect)}</p>
          {note && <p className="mt-4 break-keep border-t border-white/12 pt-3.5 text-[15px] font-medium leading-[1.65] text-white/80">{keepNumbers(note)}</p>}
        </section>
      )}

      {/* 핵심 요약 분석(형식 18, 2026-11-28 사용자: 핵심 요약 카드를 넣지 말고, 핵심 요약을 분석해서 작성돼야 한다):
          방금 누른 카드의 요약 줄을 체크 + 굵은 글로 다시 짚고, 바로 아래에 그 줄이 왜 그렇게 됐는지·무엇이 달라지는지를 본문 글로.
          분석이 없는 예전 형식은 확인된 사실 + 흐름 설명('무슨 일이 있었나요') */}
      {/* 다음에 확인할 것: 맹고 분석 바로 아래(2026-12-03 사용자 '눈에 잘 안 띄어, 다음에 궁금해할 것들을 알림 눌러 놓고 소식을 듣고 싶은데'). 전엔 숫자·관련 소식 다음 맨 아래였다 */}
      <WatchNext flow={flow} today={today} dataDate={data.date} followed={followed} onFollow={onFollow} premium={premium} pushLimit={pushLimit} />

      <div className={effect ? "mt-9" : head ? "mt-6" : ""}>
        {analyzed.length > 0 ? (
          <Part label="핵심 요약 분석">
            <ul className="flex flex-col gap-6">
              {analyzed.map(({ point, note }) => (
                <li key={point}>
                  <p className="flex gap-2.5 text-[16px] font-bold leading-[1.55] tracking-[-0.025em] text-ink">
                    {/* 요약 줄 앞 체크(2026-11-28 사용자: 핵심 요약 분석은 앞에 체크 아이콘으로). 남색 원 + 흰 체크, 다크에선 색이 뒤집힌다 */}
                    <span aria-hidden="true" className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-ink text-paper">
                      <IconCheck className="size-3 [stroke-width:3]" />
                    </span>
                    <span className="break-keep tabular-nums">{keepNumbers(point)}</span>
                  </p>
                  {note && <p className="mt-1.5 break-keep pl-[30px] text-[16px] leading-[1.75] tracking-[-0.01em] text-ink/80">{keepNumbers(note)}</p>}
                </li>
              ))}
            </ul>
          </Part>
        ) : (
          <Part label="무슨 일이 있었나요">
            {/* 사실은 단락 이름(굵게)보다 한 단계 가볍게: 둘 다 굵으면 제목이 두 줄 겹친 것처럼 보였다 */}
            {flow.fact && <p className="break-keep text-[17px] font-semibold leading-[1.55] tracking-[-0.02em] text-ink tabular-nums text-balance">{keepNumbers(flow.fact)}</p>}
            <p className={`break-keep text-[16px] leading-[1.75] tracking-[-0.01em] text-ink/80 ${flow.fact ? "mt-2.5" : ""}`}>{keepNumbers(flow.text)}</p>
          </Part>
        )}
      </div>

      {/* 숫자로 보면 → 앞서 나온 관련 소식 → 다음에 확인할 것(형식 20): 분석을 실제 값으로 받치고, 지난 며칠에서 앞으로 나올 것으로 잇는다 */}
      {!!flow.markets?.length && (
        <div className="mt-9">
          <MarketRows markets={flow.markets} />
        </div>
      )}
      {/* 내 돈으로 보면(2026-12-01, 결제할 이유 3번): 금리·환율 움직임을 대출 이자·해외 결제액으로. 금리·환율이 없으면 그리지 않는다 */}
      {!!flow.markets?.length && <MoneyPart markets={flow.markets} />}
      {!!flow.story?.length && (
        <div className="mt-9">
          <StoryRows story={flow.story} now={flow.fact || flow.title} />
        </div>
      )}

      <button
        type="button"
        onClick={() => {
          setAsking(true);
          track("ask", { category: "insight", action: "open" });
        }}
        className="mt-9 flex w-full items-center gap-3 rounded-2xl border-2 border-line bg-paper py-2.5 pl-2.5 pr-3 text-left hover:bg-snow"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-snow">
          <AiMark className="size-6" />
        </span>
        <span className="min-w-0 flex-1 text-[15px] font-bold tracking-[-0.02em] text-ink">이 분석에 대해 물어보기</span>
        <IconChevronRight className="size-5 shrink-0 text-faint" />
      </button>
      {/* 낯선 말 풀이(형식 상관없음): 누르면 물어보기 화면이 열리며 그 질문을 바로 묻는다. 칩을 고르는 데는 AI를 부르지 않는다(lib/glossary.ts) */}
      {terms.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-2">
          {terms.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setAsking(termQuestion(t));
                track("ask", { category: "insight", action: "open" });
              }}
              className="min-h-11 rounded-full border-2 border-line bg-paper px-4 text-left text-[14px] font-bold text-ink hover:border-mango hover:bg-snow"
            >
              {termQuestion(t)}
            </button>
          ))}
        </div>
      )}
      {/* 분석과 근거(관련 소식·챙겨 볼 것)는 선 하나로 나눈다. 관련 소식 줄은 오늘 화면 소식 줄과 같은 모양(주황 분야·굵은 제목·출처, 오른쪽 둥근 정사각 사진) */}
      <section className="mt-8 border-t border-line pt-8">
        <h3 className="text-[17px] font-extrabold tracking-[-0.03em] text-ink">근거가 된 소식 {related.length}개</h3>
        <ul className="mt-1">
          {related.map((i) => {
            const section = i.section && isSection(i.section) ? SECTION_LABEL[i.section] : null;
            const meta = rowMeta(i);
            return (
              <li key={i.clusterId} className="border-b border-line last:border-b-0">
                <Link href={`/article/${i.token}`} onClick={onClose} className="flex items-start gap-3.5 py-4 no-underline">
                  <span className="min-w-0 flex-1">
                    {section && <span className="block text-[12px] font-bold text-mango-deep">{section}</span>}
                    <span className="mt-1 line-clamp-2 break-keep text-[16px] font-bold leading-[1.45] tracking-[-0.03em] text-ink">{i.title}</span>
                    {meta && <span className="mt-1.5 block truncate text-[13px] font-medium text-sub">{meta}</span>}
                  </span>
                  {(i.photo?.url ?? i.thumbnail) && (
                    <span className="relative size-[72px] shrink-0 overflow-hidden rounded-[12px] bg-snow">
                      <Thumb item={i} className="absolute inset-0 size-full object-cover" />
                      <span aria-hidden="true" className="absolute inset-0 rounded-[12px] ring-1 ring-inset ring-ink/[0.07]" />
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
      <TakeCare care={care} onClose={onClose} />
      {canListen && related[0] && (
        <button
          type="button"
          onClick={() => {
            // 듣기는 누른 손짓 안에서 건다(iOS). 시트를 닫으면 오늘 화면이 듣는 소식으로 내려간다
            p.playFrom(related[0]!.clusterId);
            onClose();
          }}
          className="btn btn-ink mt-8 w-full gap-2"
        >
          <IconPlay className="size-[18px]" />이 이슈부터 듣기
        </button>
      )}
    </div>
  );
}

/** 챙겨 볼 것: 내 맞춤 정보·읽던 소식으로 짚은 영향(예: 국내 주식 → 금리 인상의 영향) → 생활 속 확인할 것. 모두 없으면 그리지 않는다 */
function TakeCare({ care, onClose }: { care: Care; onClose: () => void }) {
  const { data } = useToday();
  if (!care.personal.length && !care.checks.length && !care.hint) return null;
  const tokenOf = (id: number) => data.items.find((i) => i.clusterId === id)?.token;
  return (
    <Part label="챙겨 볼 것">
      <ul className="-mt-3 divide-y divide-line">
        {care.personal.map((x) => {
          const token = tokenOf(x.id);
          // 성격은 알약으로 박지 않고 관심 이름 옆 작은 글자로(2026-11-28 사용자: 긍정 요인이 주요 타이틀이 아니다)
          const body = (
            <>
              <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] font-semibold">
                <span className="text-mango-deep">{x.about}</span>
                {x.tone && (
                  <span className={`inline-flex items-center gap-1 ${VERDICT[x.tone].text}`}>
                    <ToneIcon tone={x.tone} className="size-[13px]" />
                    {TONE_LABEL[x.tone]}
                  </span>
                )}
              </span>
              <span className="mt-1.5 block break-keep text-[17px] font-bold leading-[1.45] tracking-[-0.025em] text-ink">{keepNumbers(x.title)}</span>
              <span className="mt-1.5 block break-keep text-[15px] leading-[1.7] text-ink/75">{keepNumbers(x.text)}</span>
            </>
          );
          return (
            <li key={x.title}>
              {token ? (
                <Link href={`/article/${token}`} onClick={onClose} className="block py-4 no-underline">
                  {body}
                </Link>
              ) : (
                <div className="py-4">{body}</div>
              )}
            </li>
          );
        })}
        {care.checks.map((c) => {
          const token = tokenOf(c.id);
          const cls = "flex items-start gap-3 py-4 break-keep text-[16px] font-medium leading-[1.55] text-ink no-underline";
          const body = (
            <>
              <RowMark icon={<IconBell className="size-[15px]" />} />
              <span className="pt-[3px]">{keepNumbers(c.text)}</span>
            </>
          );
          return (
            <li key={c.text}>
              {token ? (
                <Link href={`/article/${token}`} onClick={onClose} className={cls}>
                  {body}
                </Link>
              ) : (
                <p className={cls}>{body}</p>
              )}
            </li>
          );
        })}
      </ul>
      {care.hint && (
        <div className="mt-1 rounded-2xl bg-snow px-4 py-3.5">
          {care.hint.title && <p className="text-[15px] font-bold leading-snug tracking-[-0.02em] text-ink">{care.hint.title}</p>}
          <p className={`text-[14px] leading-relaxed text-sub ${care.hint.title ? "mt-1" : ""}`}>{care.hint.text}</p>
          <Link href="/settings#personal" onClick={onClose} className="mt-2 inline-block text-[13px] font-semibold text-mango-deep underline underline-offset-4">
            맞춤 정보 고르기
          </Link>
        </div>
      )}
    </Part>
  );
}


/** 맹고가 무엇을 하고 있는지(시작 초·끝 초, 마지막은 끝없이). 서버가 진행을 알려 주지 않아서 기다린 시간으로 바꾼다 */
function makingLines(name: string | null, count: number): { text: string; from: number; to?: number }[] {
  const who = name ? `${name}님` : "회원님";
  return [
    { text: `${who} 관심사를 맹고가 열심히 분석하고 있어요`, from: 0, to: 3 },
    { text: `오늘 소식 ${count}개를 하나로 엮고 있어요`, from: 3, to: 5 },
    { text: `${who}에게 어떤 영향이 있는지 짚고 있어요`, from: 5, to: 8 },
    { text: "거의 다 됐어요", from: 8, to: 20 },
    { text: "조금만 더 기다려 주세요", from: 20 },
  ];
}

/**
 * 흐름을 만드는 동안(처음 열 때 보통 5~10초, 미리 만들어 둔 사람은 바로 나온다) '오늘의 흐름' 자리의 진행 카드.
 * 2026-11-13 사용자: 회색 뼈대 대신 'OO님 관심사를 맹고가 열심히 분석하고 있어요 → 거의 다 됐어요'처럼 무엇을 하는지 보여 주고, 진행률도.
 * 머리는 InsightHead(제목만), 카드 자리는 흐름 카드와 같은 크기의 남색 카드: 앱 아이콘·바뀌는 말·진행 막대·%.
 * 말 바뀜·진행률은 CSS 애니메이션만으로 한다(globals.css making-*): 서버가 먼저 그린 이 대체 화면은 React가 브라우저에서 살리지 않아(기다리는 경계의
 * 대체 화면은 하이드레이션하지 않는다) JS 타이머가 돌지 않았다. 끝을 모르므로 100%는 채우지 않는다. 다 되면 이 화면이 통째로 바뀐다
 */
/**
 * 대체 화면을 바로 보이지 않고 이만큼(초) 기다렸다 보인다(2026-11-29 사용자: '페이지 들어갈 때마다 관심사를 분석하고 있어요가 나온다, 새로 만드는 거야?').
 * 미리 만들어 둔 분석은 새로 만들지 않고 읽기만 해서 1초 안에 들어오는데, 그 짧은 사이에도 '분석하고 있어요'가 번쩍여 매번 새로 만드는 것처럼 보였다.
 * 이 시간 안에 들어오면 빈 남색 카드만 잠깐 보이고, 정말 처음 만드는 때(5초 넘게)에만 '분석하고 있어요'와 진행 막대가 보인다
 */
const MAKING_WAIT_S = 1.5;

export function InsightFallback() {
  const { data } = useToday();
  const name = useCallName();
  const count = Math.min(data.items.length, data.dailyLimit || data.items.length);
  const lines = makingLines(name, count);
  return (
    <section aria-labelledby="flows-title" className="mt-4">
      <div className="flex min-h-11 items-center px-1.5">
        {/* 2026-11-26 사용자: '오늘의 흐름'은 밖에서 보면 뜻이 애매하다 → '오늘의 핵심 이슈', 2026-11-27 → '오늘의 이슈 분석' */}
        <h2 id="flows-title" className="text-[20px] font-extrabold tracking-[-0.04em]">
          오늘의 이슈 분석
        </h2>
      </div>
      {/* 흐름 카드와 같은 틀(위 남색 칸 = 사진 자리, 아래 회색 줄 = 영향·핵심 요약 자리)이라 다 되면 같은 자리에 카드가 들어온다 */}
      <div className="mx-1.5 mt-1 overflow-hidden rounded-[22px] border border-line">
      <div className="flex h-[228px] flex-col justify-center bg-[#1F2340] px-5">
        <p role="status" className="sr-only">
          오늘의 이슈 분석을 불러오고 있어요
        </p>
        <div className="making-wait" style={{ "--making-wait": `${MAKING_WAIT_S}s` } as CSSProperties}>
        <div className="flex items-center gap-3" aria-hidden="true">
          {/* 서류를 뒤지던 맹고 캐릭터가 있던 자리에 새 앱 아이콘 (2026-11-26 사용자: 캐릭터 자리에 새 앱 아이콘). 스크립트 없이 CSS 움직임(bob)만 */}
          <BrandMango className="bob size-14 shrink-0" />
          {/* 다섯 문장을 한 자리에 겹쳐 두고 시간대마다 하나만 보인다 */}
          <div className="grid min-w-0 flex-1">
            {lines.map((l) => (
              <p
                key={l.from}
                className={`${l.to ? "making-line" : "making-line making-line-last"} self-center text-[17px] font-bold leading-snug tracking-[-0.03em] text-white text-balance [grid-area:1/1]`}
                style={{ "--making-at": `${l.from + MAKING_WAIT_S}s`, "--making-for": `${(l.to ?? l.from + 1) - l.from}s` } as CSSProperties}
              >
                {l.text}
              </p>
            ))}
          </div>
        </div>
        <div className="mt-5 flex items-center gap-3" aria-hidden="true">
          <div className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-white/15">
            <div className="making-fill stripes h-full rounded-full bg-mango" style={{ animationDelay: `${MAKING_WAIT_S}s` }} />
          </div>
          <span className="making-pct w-11 shrink-0 text-right font-round text-[15px] font-extrabold tabular-nums text-mango" style={{ animationDelay: `${MAKING_WAIT_S}s` }} />
        </div>
        </div>
      </div>
      <div aria-hidden="true" className="flex h-[170px] flex-col px-4 pt-4">
        <div className="sk h-[18px] w-11/12 rounded-md" />
        <div className="sk mt-2 h-[18px] w-3/5 rounded-md" />
        <div className="sk mt-4 h-3.5 w-4/5 rounded-md" />
        <div className="sk mt-2.5 h-3.5 w-2/3 rounded-md" />
      </div>
      </div>
    </section>
  );
}

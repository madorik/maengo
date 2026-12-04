"use client";

import type { CSSProperties } from "react";
import { BrandMango } from "@/components/abilities/MyTier";
import { IconChevronRight } from "@/components/icons";
import { useCallName } from "@/components/providers/ProfileProvider";
import { useToday } from "@/components/providers/TodayProvider";
import { PhotoImg } from "@/components/ui/PhotoImg";
import { SLOT_LABEL } from "@maengo/core/sections";
import type { BriefingInsight } from "@/lib/server/briefing-insight";
import { headRows, type WeekEvent } from "@/lib/issue-view";
import { keepNumbers } from "@/lib/insight-card";
import { HeadChart } from "./issue/parts";
import { ISSUE_OPEN_EVENT, IssueBoard } from "./issue/IssueBoard";

/**
 * 오늘 화면의 인사이트 두 조각. 서버가 흐름을 만들어 끼운다(today/page.tsx, lib/server/briefing-insight.ts).
 * - InsightHead: 머리 B(2026-12-04 사용자 '머리 B 제목 + 근거 그래프로 하자, 근거 그래프가 없으면 이미지로'): 작은 줄 '12월 4일 목요일 출근길' 아래
 *   인사이트 한 줄이 굵은 제목(망고 형광펜) → 제목이 짚은 이슈의 근거 그래프(ECOS 한 달 흐름·소식 글 속 날짜별 값) → 없으면 그 이슈 기사 사진
 *   → 사진도 없으면 제목과 한 줄 설명만. 그 아래 근거 사실 한 줄. 그래프·사진을 누르면 그 이슈의 탭 시트가 열린다(글자만 있는 머리는 '심심하다, 썰렁해').
 *   인사이트가 없거나 만드는 중이면 '출근길 브리핑'과 '날짜, 소식 n개' 한 줄.
 * - InsightFlows: 오늘의 이슈 분석 숫자판(issue/IssueBoard.tsx: 칸 2×2·사정 칸·이번 주 일정·탭 시트).
 * '맹고 AI 애널리스트' 같은 글쓴이 줄은 쓰지 않는다(사용자 2026-12-04)
 */
export function InsightHead({
  headline,
  lead = null,
  flow = null,
  photoId = null,
  failed = false,
}: {
  /** 인사이트 한 줄. 없으면(못 만들었거나 만드는 중) 제목만 */
  headline: string | null;
  /** 제목 아래 줄: 제목의 근거 사실(형식 13부터), 제목이 짚은 흐름 번호(21) */
  lead?: BriefingInsight["lead"] | null;
  /** 제목이 짚은 흐름(근거 그래프를 여기서 고른다) */
  flow?: BriefingInsight["flows"][number] | null;
  /** 머리에 깔 사진 소식(제목 글과 맞춰 서버가 고른다, lib/head-match.ts pickHead). 없으면 사진 없이 */
  photoId?: number | null;
  /** 소식은 있는데 만들지 못했다(모델 오류·키 없음). 다시 열면 다시 만든다 */
  failed?: boolean;
}) {
  const { data } = useToday();
  const name = useCallName();
  // 출근길·퇴근길은 지금 시각으로(정오 전 출근길, 뒤 퇴근길, 2026-12-04 사용자). 예전 데이터엔 없어서 보여 주는 브리핑으로.
  // 오늘 브리핑 전이라 지난 브리핑을 그대로 보여 주면 받은 날·받은 브리핑('12월 3일 퇴근길', 2026-12-04 시안)
  const slotLabel = SLOT_LABEL[(data.carried ? data.slot : data.nowSlot) ?? data.slot ?? "am"];
  // 인사 날짜 끝의 때(아침·저녁 등)는 떼고 출근길·퇴근길을 붙인다(저녁에 출근길 브리핑을 보면 "저녁 출근길"이 되지 않게)
  const day = data.carried?.day ?? data.greetingDate.replace(/\s*(오전|오후|새벽|아침|점심|낮|저녁|밤)$/, "");
  // 머리 B 작은 줄은 '12월 4일 출근길'(시안): 요일은 뺀다
  const shortDay = day.replace(/\s*[월화수목금토일]요일$/, "");
  if (headline) {
    const rows = headRows(flow ?? undefined);
    // 그래프가 없으면 제목에 맞춘 사진 소식(맞는 사진이 없으면 사진 없이 제목과 근거 줄만: 다른 사건의 사진을 깔지 않는다)
    const item = !rows.length && photoId !== null ? data.items.find((i) => i.clusterId === photoId) : undefined;
    const photo = item?.photo?.url ?? item?.thumbnail ?? "";
    const openLead = () => window.dispatchEvent(new CustomEvent(ISSUE_OPEN_EVENT, { detail: { flow: lead?.flow ?? 0, tab: "core" } }));
    const title = callName(headline, name);
    const label = `${flow?.title ?? "이슈"} 분석 열기`;
    // 머리 A(2026-12-04 사용자 '그래프가 없는 기사면 머리 A 사진 위에 제목'): 사진을 화면 폭 가득(머리말 바로 아래 262px), 위에 날짜(왼쪽)·사진 출처(오른쪽),
    // 아래에 흰 제목(얇은 망고 밑줄). 사진 전체가 그 이슈의 탭 시트 버튼이고 글자는 그 위에 얹는다(버튼 안에 제목을 넣지 않게).
    // 오늘 화면 맨 위(안내 띠가 없을 때)면 바깥 여백을 지우고 머리말에 붙인다
    if (photo) {
      return (
        <div className="relative -mx-[22px] h-[262px] overflow-hidden bg-[#1F2340] text-white [section:first-child>&]:-mt-5 lg:mx-0 lg:rounded-3xl lg:[section:first-child>&]:mt-0">
          <PhotoImg src={photo} size="card" className="absolute inset-0 size-full" />
          <span aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(180deg,rgba(12,13,16,0.35)_0%,rgba(12,13,16,0.05)_32%,rgba(12,13,16,0.55)_62%,rgba(12,13,16,0.86)_100%)]" />
          <button type="button" aria-haspopup="dialog" onClick={openLead} aria-label={label} className="absolute inset-0 [--color-focus:#FFC23D]" />
          <p className="pointer-events-none absolute left-5 top-3.5 text-[13.5px] font-bold text-white/90">
            {shortDay} {slotLabel}
          </p>
          {item?.photo?.source && <p className="pointer-events-none absolute right-3 top-4 max-w-[45%] truncate text-[12px] font-semibold text-white/90 [text-shadow:0_1px_3px_rgb(0_0_0/0.55)]">사진: {item.photo.source}</p>}
          <div className="pointer-events-none absolute inset-x-5 bottom-[18px] flex items-end gap-2">
            <h1 id="briefing-title" className="min-w-0 flex-1 break-keep text-[24px] font-extrabold leading-[1.42] tracking-[-0.045em] text-balance [text-shadow:0_1px_8px_rgba(12,13,16,0.35)]">
              <span className="photo-mark">{title}</span>
            </h1>
            <IconChevronRight className="mb-1.5 size-5 shrink-0 text-white/75 [stroke-width:2.4]" />
          </div>
        </div>
      );
    }
    return (
      <>
        <p className="text-[13.5px] font-semibold text-sub">
          {shortDay} {slotLabel}
        </p>
        {/* 주황 형광펜을 글자 아래쪽에 줄마다 긋는다(globals.css insight-mark). 줄은 띄어쓰기에서만 바꾸고 두 줄 길이를 고르게 */}
        <h1 id="briefing-title" className="mt-1.5 break-keep text-[22px] font-extrabold leading-[1.4] tracking-[-0.045em] text-balance">
          <span className="insight-mark">{title}</span>
        </h1>
        {/* 머리 B: 근거 그래프와 그 아래 한 줄이 한 버튼(그 이슈의 탭 시트). 한 줄 앞은 망고 세로 줄(사용자: 설명글이 눈에 안 들어온다 → 후보 중 6번),
            끝은 누르면 열린다는 꺾쇠(누름 표시 1). 그래프도 사진도 없으면 제목과 한 줄만 */}
        {(rows.length > 0 || lead?.fact) && (
          <button type="button" aria-haspopup="dialog" onClick={openLead} aria-label={rows.length ? label : undefined} className="mt-3.5 block w-full text-left">
            {rows.length > 0 && <HeadChart rows={rows} />}
            {lead?.fact && (
              <span className={`flex items-start gap-2.5 break-keep text-[13.5px] font-bold leading-[1.5] text-ink tabular-nums ${rows.length ? "mt-2.5" : ""}`}>
                <span aria-hidden="true" className="w-[3px] shrink-0 self-stretch rounded-full bg-[#FFC23D]" />
                <span className="min-w-0 flex-1">{keepNumbers(lead.fact)}</span>
                <IconChevronRight className="mt-px size-[18px] shrink-0 text-faint [stroke-width:2.4]" />
              </span>
            )}
          </button>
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
 * 이름은 AI에 보내지 않는다(개인정보 처리방침 5조)
 */
function withName(insight: BriefingInsight, name: string | null): BriefingInsight {
  const n = (s: string) => callName(s, name);
  return {
    ...insight,
    headline: n(insight.headline),
    // 꼬리표에 호칭이 들어가면('주식하는 당신') 꼬리표를 숨긴다(AI가 부르지 말라는 말을 어길 때)
    flows: insight.flows.map((f) => ({ ...f, title: n(f.title), text: n(f.text), claim: f.claim && n(f.claim), tag: f.tag && !/당신|님/.test(f.tag) ? f.tag : "", why: f.why && n(f.why), watch: f.watch?.map(n) })),
    checks: insight.checks.map((c) => ({ ...c, text: n(c.text) })),
    personal: insight.personal?.map((x) => ({ ...x, title: n(x.title), text: n(x.text) })),
  };
}

/** 오늘의 이슈 분석 숫자판(칸 2×2·사정 칸·이번 주 일정·탭 시트) */
export function InsightFlows({
  insight,
  week = [],
  personalOff = false,
}: {
  insight: BriefingInsight;
  /** 이번 주 리포트 일정 가운데 앞으로의 것(서버가 읽는다) */
  week?: WeekEvent[];
  /** 설정에서 맞춤 인사이트를 껐다 */
  personalOff?: boolean;
}) {
  const name = useCallName();
  return <IssueBoard insight={withName(insight, name)} week={week} personalOff={personalOff} />;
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
        <h2 id="flows-title" className="text-[18px] font-extrabold tracking-[-0.035em]">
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

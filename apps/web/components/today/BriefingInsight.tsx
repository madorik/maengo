"use client";

import type { CSSProperties } from "react";
import Link from "next/link";
import { IconChevronRight } from "@/components/icons";
import type { HeardLink } from "@/components/listen/JustHeard";
import { useCallName } from "@/components/providers/ProfileProvider";
import { useToday } from "@/components/providers/TodayProvider";
import { Phrases } from "@/components/ui/Phrases";
import { PhotoImg } from "@/components/ui/PhotoImg";
import type { BriefingInsight } from "@/lib/server/briefing-insight";
import { headRows, type WeekEvent } from "@/lib/issue-view";
import { keepNumbers } from "@/lib/insight-card";
import { noteOpenFrom } from "@/lib/analytics";
import { briefingName, dayWord } from "@/lib/briefing-when";
import { BriefingWhen } from "./BriefingWhen";
import { BulbMark, HeadChart } from "./issue/parts";
import { ISSUE_OPEN_EVENT, IssueBoard } from "./issue/IssueBoard";

/**
 * 오늘 화면의 인사이트 두 조각. 서버가 흐름을 만들어 끼운다(today/page.tsx, lib/server/briefing-insight.ts).
 * - InsightHead: 머리 B(2026-12-04 사용자 '머리 B 제목 + 근거 그래프로 하자, 근거 그래프가 없으면 이미지로'): 작은 줄 '12월 4일 출근길' 아래
 *   인사이트 한 줄이 굵은 제목(2026-12-12 4안부터 남색 머리 위 흰 글자·망고 밑줄) → 제목이 짚은 이슈의 근거 그래프(ECOS 한 달 흐름·소식 글 속 날짜별 값) → 없으면 그 이슈 기사 사진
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
  readIds = [],
  failed = false,
  plain = false,
}: {
  /** 인사이트 한 줄. 없으면(못 만들었거나 만드는 중) 제목만 */
  headline: string | null;
  /** 제목 아래 줄: 제목의 근거 사실(형식 13부터), 제목이 짚은 흐름 번호(21) */
  lead?: BriefingInsight["lead"] | null;
  /** 제목이 짚은 흐름(근거 그래프를 여기서 고른다) */
  flow?: BriefingInsight["flows"][number] | null;
  /** 머리에 깔 사진 소식(제목 글과 맞춰 서버가 고른다, lib/head-match.ts pickHead). 없으면 사진 없이 */
  photoId?: number | null;
  /** 머리 안 기사 줄 후보: 제목이 짚은 이야기의 소식 먼저, 그다음 다른 이야기 차례(서버가 고른다). 퇴근길에만 둘을 보인다 */
  readIds?: readonly number[];
  /** 소식은 있는데 만들지 못했다(모델 오류·키 없음). 다시 열면 다시 만든다 */
  failed?: boolean;
  /** 남색 머리 없이 글자만(오늘 소식이 아직 없어 아래에 남색 카드가 올 때: 한 화면에 남색 덩어리는 하나) */
  plain?: boolean;
}) {
  const { data, old } = useToday();
  const name = useCallName();
  // 출근길·퇴근길은 보여 주는 브리핑 그대로(2026-12-09 사용자 '출근길에 받은건데 시간대가 오후니까 퇴근길 브리핑이라고 뜨고 있어'):
  // 12-04엔 지금 시각으로(정오 뒤 퇴근길) 붙여서 퇴근길이 오기 전(12:00~17:10) 출근길 소식 위에 '퇴근길'이 떴고 플레이어('출근길 브리핑')와도 달랐다.
  // 오늘 브리핑 전이라 지난 브리핑을 그대로 보여 주면 받은 날·받은 브리핑('12월 3일 퇴근길', 2026-12-04 시안). 주말에는 오전·오후(2026-12-06)
  // 2026-12-29 사용자 '새로 받아온건지, 어제껀지 알수가없어' → 1안: 작은 '12월 28일 퇴근길' 대신 '오늘 출근길'·'어제 퇴근길'(BriefingWhen)을 크게,
  // 오늘 것은 남색 머리, 어제 것(old)은 흰 머리·흑백 사진·밑줄 없이
  // 인사 날짜 끝의 때(아침·저녁 등)는 떼고 출근길·퇴근길을 붙인다(저녁에 출근길 브리핑을 보면 "저녁 출근길"이 되지 않게)
  const day = data.carried?.day ?? data.greetingDate.replace(/\s*(오전|오후|새벽|아침|점심|낮|저녁|밤)$/, "");
  if (headline) {
    const rows = headRows(flow ?? undefined);
    const reads = data.slot === "pm" ? headReads(readIds, data.items) : [];
    // 그래프가 없으면 제목에 맞춘 사진 소식(맞는 사진이 없으면 사진 없이 제목과 근거 줄만: 다른 사건의 사진을 깔지 않는다)
    const item = !rows.length && photoId !== null ? data.items.find((i) => i.clusterId === photoId) : undefined;
    const photo = item?.photo?.url ?? item?.thumbnail ?? "";
    const openLead = () => window.dispatchEvent(new CustomEvent(ISSUE_OPEN_EVENT, { detail: { flow: lead?.flow ?? 0, tab: "core" } }));
    const title = callName(headline, name);
    const label = `${flow?.title ?? "이슈"} 분석 열기`;
    // 머리 A(2026-12-04 사용자 '그래프가 없는 기사면 머리 A 사진 위에 제목'): 사진을 화면 폭 가득, 오른쪽 위에 사진 출처, 아래에 흰 제목(얇은 망고 밑줄).
    // '오늘 출근길 · 새로 도착' 줄은 사진 위 띠에 따로 둔다(2026-12-29: 시세판 같은 복잡한 사진 위에선 글자가 안 읽혔고, 사진인 날도 남색이면 오늘·흰색이면 어제). 사진 전체가 그 이슈의 탭 시트 버튼이고 글자는 그 위에 얹는다(버튼 안에 제목을 넣지 않게).
    // 제목을 왼쪽 위로 올려 봤다가 되돌렸다(2026-12-10 사용자 '브리핑에 메인 타이틀은 좌측 상단으로 옮겨줘' → '아니다 위치는 예전처럼해줘' → '응 브리핑도 예전처럼 해줘').
    // 오늘 화면 맨 위(안내 띠가 없을 때)면 바깥 여백을 지우고 머리말에 붙인다
    if (photo) {
      const head = (
        <div
          data-arrive={old ? undefined : (data.slot ?? "am")}
          className={`-mx-[22px] overflow-hidden [section:first-child>&]:-mt-5 lg:mx-0 lg:rounded-3xl lg:[section:first-child>&]:mt-0 ${old ? "bg-paper text-ink lg:border lg:border-line" : "bg-[#1F2340] text-white"}`}
        >
          <BriefingWhen tone={old ? "paper" : "navy"} className="px-5 pb-2.5 pt-3" />
          <div className="relative h-[222px] overflow-hidden bg-[#1F2340] text-white">
            <PhotoImg src={photo} size="card" className={`absolute inset-0 size-full ${old ? "grayscale" : ""}`} />
            <span aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(180deg,rgba(12,13,16,0.35)_0%,rgba(12,13,16,0.05)_32%,rgba(12,13,16,0.55)_62%,rgba(12,13,16,0.86)_100%)]" />
            <button type="button" aria-haspopup="dialog" onClick={openLead} aria-label={label} className="absolute inset-0 [--color-focus:#FFC23D]" />
            {item?.photo?.source && <p className="pointer-events-none absolute right-5 top-3 max-w-[45%] truncate text-[12px] font-semibold text-white/90 [text-shadow:0_1px_3px_rgb(0_0_0/0.55)]">사진: {item.photo.source}</p>}
            <div className="pointer-events-none absolute inset-x-5 bottom-[18px] flex items-end gap-2">
              <h1 id="briefing-title" className="min-w-0 flex-1 break-keep text-[30px] font-black leading-[1.38] tracking-[-0.045em] text-balance [text-shadow:0_1px_8px_rgba(12,13,16,0.35)]">
                <span className={old ? undefined : "photo-mark"}>
                  <Phrases text={title} />
                </span>
              </h1>
              <IconChevronRight className="mb-1.5 size-5 shrink-0 text-white/75 [stroke-width:2.4]" />
            </div>
          </div>
        </div>
      );
      // 퇴근길 사진 머리는 사진 바로 아래 흰 바탕에 같은 기사 두 줄(남색 머리와 같은 시험)
      return reads.length ? (
        <>
          {head}
          <HeadReads reads={reads} />
        </>
      ) : (
        head
      );
    }
    // 머리 B는 남색 머리(2026-12-12 사용자 '1 정돈된 느낌이 좋긴한데, 너무 다 흰색 배경이라 가독성이 좋진 않아. 자극적인 제목이 잘 드러나게' → 4안):
    // 머리말 바로 아래 화면 폭 가득 남색, 망고 날짜 줄 → 흰 큰 제목(30px, 망고 밑줄) → 근거 그래프(남색 위 밝은 빨강·파랑) → 전구 + 근거 한 줄.
    // 남색은 밝기 설정과 상관없이 같다. 그래프·사진 머리와 같이 오늘 화면 맨 위(안내 띠가 없을 때)면 머리말에 붙는다
    return (
      <div data-arrive={old ? undefined : (data.slot ?? "am")} className={old ? PAPER_HEAD : NAVY_HEAD}>
        <BriefingWhen tone={old ? "paper" : "navy"} />
        {/* 줄은 뜻 덩어리 사이에서만, 그 가운데 두 줄 길이가 고른 곳에서 바꾼다
            (Phrases, 2026-12-10 사용자 '연준 .. 인상, 오늘 밤 / 미국 물가가 남은 관문 이런식으로 해야해': 낱말마다 고르게 맞추면 '오늘 / 밤'처럼 갈라졌다).
            크기 30px(2026-12-12 4안. 같은 날 앞서 22px → 26px '브리핑에 메인 텍스트 크기가 너무 작아') */}
        <h1 id="briefing-title" className="mt-2.5 break-keep text-[30px] font-black leading-[1.4] tracking-[-0.045em] text-balance">
          <span className={old ? undefined : "photo-mark"}>
            <Phrases text={title} />
          </span>
        </h1>
        {/* 근거 그래프와 그 아래 한 줄이 한 버튼(그 이슈의 탭 시트). 한 줄 앞은 망고 전구(사용자: 설명글이 눈에 안 들어온다), 끝은 누르면 열린다는 꺾쇠(누름 표시 1).
            그래프도 사진도 없으면 제목과 한 줄만 */}
        {(rows.length > 0 || lead?.fact) && (
          <button type="button" aria-haspopup="dialog" onClick={openLead} aria-label={rows.length ? label : undefined} className="mt-5 block w-full text-left">
            {rows.length > 0 && <HeadChart rows={rows} navy={!old} />}
            {lead?.fact && (
              <span className={`flex items-start gap-2.5 break-keep text-[15.5px] font-semibold leading-[1.55] tabular-nums ${rows.length ? `mt-4 border-t pt-4 ${old ? "border-line" : "border-white/16"}` : ""}`}>
                <BulbMark className="mt-0.5 size-5" />
                <span className="min-w-0 flex-1">{keepNumbers(lead.fact)}</span>
                <IconChevronRight className={`mt-[3px] size-[18px] shrink-0 [stroke-width:2.4] ${old ? "text-faint" : "text-[#CECFD5]"}`} />
              </span>
            )}
          </button>
        )}
        {reads.length > 0 && <HeadReads reads={reads} head={old ? "paper" : "navy"} first={!(rows.length > 0 || lead?.fact)} />}
      </div>
    );
  }
  const count = data.items.length;
  // 인사이트를 만드는 중이거나 못 만들었을 때도 같은 남색 머리(다 되면 제목만 바뀌게). 오늘 소식이 아직 없으면 글자만
  return (
    <div data-head-wait="" className={plain ? "" : old ? PAPER_HEAD : NAVY_HEAD}>
      <h1 id="briefing-title" className={`break-keep tracking-[-0.04em] ${plain ? "text-[24px] font-extrabold" : "text-[28px] font-black"}`}>
        {briefingName(data.date, data.slot ?? "am")} 브리핑
      </h1>
      <p className={`mt-1 text-[14px] font-medium ${plain || old ? "text-sub" : "text-[#CECFD5]"}`}>
        {day}
        {count > 0 && `, 소식 ${count}개`}
      </p>
      {failed && (
        <p role="status" className={`mt-1.5 text-[14px] font-medium leading-snug ${plain || old ? "text-sub" : "text-[#CECFD5]"}`}>
          {dayWord(data.date)}의 인사이트를 만들지 못했어요. 잠시 뒤 다시 열어 주세요.
        </p>
      )}
    </div>
  );
}

/** 머리 안 기사 줄 수 */
const HEAD_READS = 2;

/** 후보 차례대로 오늘 화면에 있는 소식 둘 */
function headReads(ids: readonly number[], items: readonly { clusterId: number; token: string; title: string }[]): HeardLink[] {
  const byId = new Map(items.map((i) => [i.clusterId, i]));
  const out: HeardLink[] = [];
  for (const id of ids) {
    const item = byId.get(id);
    if (item && !out.some((r) => r.token === item.token)) out.push({ token: item.token, title: item.title });
    if (out.length === HEAD_READS) break;
  }
  return out;
}

/**
 * 퇴근길 머리 안 기사 두 줄(2026-12-12 듣기·읽기 점검 5번 → 9안, 사용자 '9안 괜찮네'):
 * 듣기는 아침 7~9시(59%), 기사 열기는 오후 5시·밤 10시~1시에 몰리는데 퇴근길 첫 화면엔 기사로 가는 곳이 없었다(오늘 소식은 두 화면쯤 아래).
 * 순서는 그대로 두고 큰 제목 이야기의 기사를 머리 안에 둔다. 출근길(듣기)은 그대로. GA4 item_open where=head로 견준다(news_view·오늘 소식과)
 */
function HeadReads({ reads, head, first = false }: { reads: readonly HeardLink[]; /** 글자 머리 안에 그릴 때 그 머리의 색. 없으면 사진 아래 흰 바탕 */ head?: "navy" | "paper"; first?: boolean }) {
  const navy = head === "navy";
  return (
    <ul aria-label="큰 제목 기사" className={head ? (first ? "mt-5" : "mt-4") : "divide-y divide-line border-b border-line"}>
      {reads.map((r) => (
        <li key={r.token}>
          <Link
            href={`/article/${r.token}`}
            onClick={() => noteOpenFrom("head")}
            className={`flex min-h-12 items-center gap-2.5 no-underline ${navy ? "border-t border-white/16 text-white" : head ? "border-t border-line text-ink" : "text-ink"}`}
          >
            <span className={`shrink-0 text-[13px] font-extrabold ${navy ? "text-mango" : "text-mango-deep"}`}>기사</span>
            <span className="min-w-0 flex-1 truncate text-[15.5px] font-bold leading-[1.4] tracking-[-0.02em]">{r.title}</span>
            <IconChevronRight className={`size-[18px] shrink-0 [stroke-width:2.4] ${navy ? "text-[#CECFD5]" : "text-faint"}`} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * 남색 머리 틀(2026-12-12 4안): 화면 폭 가득(바깥 여백 22px을 되돌린다), 오늘 화면 맨 위면 머리말에 붙는다. 넓은 화면에선 둥근 판.
 * 안쪽 초점 테두리는 망고(남색 위 남색 테두리는 안 보인다)
 */
const NAVY_HEAD =
  "-mx-[22px] bg-[#1F2340] px-5 pb-[22px] pt-6 text-white [--color-focus:#FFC23D] [section:first-child>&]:-mt-5 lg:mx-0 lg:rounded-3xl lg:px-7 lg:[section:first-child>&]:mt-0";

/** 어제 브리핑의 머리(2026-12-29 1안): 남색을 빼 오늘 것이 아님을 색으로 먼저 알린다. 자리와 여백은 남색 머리와 같다 */
const PAPER_HEAD =
  "-mx-[22px] border-b border-line bg-paper px-5 pb-[22px] pt-6 text-ink [section:first-child>&]:-mt-5 lg:mx-0 lg:rounded-3xl lg:border lg:px-7 lg:[section:first-child>&]:mt-0";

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
  headFlow,
}: {
  insight: BriefingInsight;
  /** 이번 주 리포트 일정 가운데 앞으로의 것(서버가 읽는다) */
  week?: WeekEvent[];
  /** 설정에서 맞춤 인사이트를 껐다 */
  personalOff?: boolean;
  /** 머리가 짚은 흐름 번호(이슈 목록에서 뺀다, 머리를 누르면 열린다) */
  headFlow?: number;
}) {
  const name = useCallName();
  return <IssueBoard insight={withName(insight, name)} week={week} personalOff={personalOff} headFlow={headFlow} />;
}

/** 맹고가 무엇을 하고 있는지(시작 초·끝 초, 마지막은 끝없이). 서버가 진행을 알려 주지 않아서 기다린 시간으로 바꾼다 */
function makingLines(name: string | null, count: number, day: string): { text: string; from: number; to?: number }[] {
  const who = name ? `${name}님` : "회원님";
  return [
    { text: `${who} 관심사에 맞춰 보고 있어요`, from: 0, to: 3 },
    { text: `${day} 소식 ${count}개를 하나로 엮고 있어요`, from: 3, to: 6 },
    { text: `${who}에게 어떤 영향이 있는지 짚고 있어요`, from: 6, to: 10 },
    { text: "거의 다 됐어요", from: 10, to: 20 },
    { text: "조금만 더 기다려 주세요", from: 20 },
  ];
}

/**
 * 오늘의 이슈 분석을 만드는 동안(미리 만들어 두지 못했으면 열 때 보통 10~20초) 그 자리의 대체 화면.
 * 2026-12-06 사용자 '그 영역의 디자인도 다시, 시안 5개' → C안 '소리 막대': 남색 상자·줄무늬 진행 막대·%를 빼고(상자·시간 숫자 싫어함),
 * 제목 아래 얇은 망고 줄이 오가고, 맹고 앱 아이콘의 막대가 말하듯 움직이며 '맹고가 분석하고 있어요' + 지금 하는 일 한 줄(시간에 따라 바뀜),
 * 그 아래는 다 되면 들어올 이슈 줄 자리(반짝이는 빈 줄). 제목 줄 높이는 다 된 화면(이슈 분석 옆 '앵커 브리핑' 버튼)과 같게 해 바뀔 때 튀지 않게.
 * 움직임은 CSS로만 한다(globals.css making-*): 서버가 먼저 그린 이 대체 화면은 브라우저에서 살리지 않아 JS 타이머가 돌지 않는다
 */
/**
 * 대체 화면을 바로 보이지 않고 이만큼(초) 기다렸다 보인다(2026-11-29 사용자: '페이지 들어갈 때마다 관심사를 분석하고 있어요가 나온다, 새로 만드는 거야?').
 * 미리 만들어 둔 분석은 읽기만 해서 1초 안에 들어오는데, 그 짧은 사이에도 '분석하고 있어요'가 번쩍여 매번 새로 만드는 것처럼 보였다
 */
const MAKING_WAIT_S = 1.5;

/** 앱 아이콘 막대 높이(px, 64px 동그라미 안) */
const BARS = [9, 17, 23, 18, 10];

export function InsightFallback() {
  const { data } = useToday();
  const name = useCallName();
  const count = Math.min(data.items.length, data.dailyLimit || data.items.length);
  const lines = makingLines(name, count, dayWord(data.date));
  return (
    <section aria-labelledby="flows-title" className="mt-6 px-1.5">
      <div className="flex min-h-10 items-center">
        {/* 2026-11-26 사용자: '오늘의 흐름'은 밖에서 보면 뜻이 애매하다 → '오늘의 핵심 이슈', 2026-11-27 → '오늘의 이슈 분석' */}
        <h2 id="flows-title" className="text-[19px] font-black tracking-[-0.035em]">
          {dayWord(data.date)}의 이슈 분석
        </h2>
      </div>
      <p role="status" className="sr-only">
        {dayWord(data.date)}의 이슈 분석을 불러오고 있어요
      </p>
      <div className="making-wait" style={{ "--making-wait": `${MAKING_WAIT_S}s` } as CSSProperties}>
        {/* 끝을 모르니 채우지 않고 오가는 얇은 줄 */}
        <div aria-hidden="true" className="mt-2 h-[3px] overflow-hidden rounded-full bg-snow">
          <div className="making-slide h-full w-[35%] rounded-full bg-mango" />
        </div>
        <div aria-hidden="true" className="flex items-center gap-4 py-5">
          {/* 맹고 앱 아이콘(남색 동그라미 + 망고 막대)의 막대가 말하듯 움직인다 */}
          <span className="making-bars flex size-16 shrink-0 items-end justify-center gap-1 rounded-full bg-[#1B1F3B] pb-[17px]">
            {BARS.map((h, i) => (
              <i key={i} className="block w-[5px] rounded-full bg-[#FFAA00]" style={{ height: h, animationDelay: `${i * 0.15}s` }} />
            ))}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[17px] font-extrabold tracking-[-0.03em]">맹고가 분석하고 있어요</p>
            {/* 문장들을 한 자리에 겹쳐 두고 시간대마다 하나만 보인다 */}
            <div className="mt-0.5 grid">
              {lines.map((l) => (
                <p
                  key={l.from}
                  className={`${l.to ? "making-line" : "making-line making-line-last"} break-keep text-[14.5px] font-semibold leading-snug text-sub [grid-area:1/1]`}
                  style={{ "--making-at": `${l.from + MAKING_WAIT_S}s`, "--making-for": `${(l.to ?? l.from + 1) - l.from}s` } as CSSProperties}
                >
                  {l.text}
                </p>
              ))}
            </div>
          </div>
        </div>
        {/* 다 되면 들어올 이슈 줄 자리 */}
        {[0, 1].map((k) => (
          <div key={k} aria-hidden="true" className="grid grid-cols-[minmax(0,1fr)_64px] gap-3.5 border-t border-line py-3.5">
            <div>
              <div className="sk h-[13px] rounded-md" />
              <div className="sk mt-2 h-[13px] w-2/3 rounded-md" />
            </div>
            <div className="sk h-[22px] self-center rounded-md" />
          </div>
        ))}
      </div>
    </section>
  );
}

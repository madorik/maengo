import type { OutlookPath, OutlookSignal } from "@maengo/core/outlook";
import type { OutlookResult } from "@maengo/core/result";
import { expectLine } from "@maengo/core/expect";
import { dayName } from "@maengo/core/report";
import Link from "next/link";
import { IconChevronRight } from "@/components/icons";
import { PremiumBadge } from "@/components/ui/PremiumBadge";
import { UnlockCrownInline } from "@/components/premium/UnlockCrown";
import { CheckMark } from "@/components/today/issue/parts";
import { slashDate } from "@/lib/report-view";

// 이번 주 일정의 '결과에 따라' 칸(2026-11-29 사용자: '결과에 따라' 정보가 더 유의미하니 '오 이런 것도 알려 주네?' 느낌으로).
// 같은 날 고친 차례: 오르내림 칩 → 빼고 '결과에 따라 어떻게 되는지'만(가능성으로 2~3문장) → 칩·머리 띠·아이콘은 촌스럽다 → 시안 T1(조건에 망고 형광펜 + 문장, 상자 없이)
// → '눈에 띄게 청신호·황색 신호·빨간 신호처럼 어떤 신호인지 시각적으로', '보통일 수도 있고' → 신호등 그림은 촌스럽다 → 조건 형광펜 색으로(시안 U1), '색깔로 할 거면 청신호 같은 글자는 없어도 돼'.
// 형광펜 색: 청신호 연초록, 보통 연회색, 주의(황색) 망고, 적신호 연분홍(globals.css outcome-mark). 신호 이름은 화면 읽기 프로그램에만 글자로 남긴다.
// Free도 전부 본다(2027-01-02). 그 전엔 첫 일정 첫 갈래 두 줄만 보이고 나머지는 왕관 달린 빈 줄이었다

export const SIGNAL_NAME: Record<OutlookSignal, string> = { green: "청신호", neutral: "보통", yellow: "주의", red: "적신호" };

/**
 * 글의 핵심 구절에 형광펜(2026-12-07 사용자 '분석 내용에 핵심이 되는 중요한 문장에는 형광펜 밑줄 그어줘(핵심 한줄정도만)').
 * 구절(mark)은 AI가 글에서 글자 그대로 골라 둔 것(core/outlook markIn). 글에 없으면 글만. 색은 신호(갈래) 또는 망고(맛보기 글)
 */
export function Marked({ text, mark, signal }: { text: string; mark?: string; signal?: OutlookSignal }) {
  const at = mark ? text.indexOf(mark) : -1;
  if (!mark || at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <span className="outcome-mark font-semibold text-ink" data-signal={signal}>
        {mark}
      </span>
      {text.slice(at + mark.length)}
    </>
  );
}

/** 결과 나온 때('12/10 목 오전 6시', 2026-12-07 날짜 표기 하나로. AI에게 주는 글은 core resultTimeLabel 그대로) */
export function resultAt(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 9 * 3600_000);
  const date = d.toISOString().slice(0, 10);
  const h = d.getUTCHours();
  const m = d.getUTCMinutes();
  const hh = h === 0 ? "밤 12시" : h === 12 ? "낮 12시" : `${h < 12 ? "오전" : "오후"} ${h % 12}시`;
  return `${slashDate(date)} ${dayName(date)} ${hh}${m ? ` ${m}분` : ""}`;
}

/** 딥리서치 화면 주소(주요 일정만, ?d=그 주 월요일&e=일정 차례 번호) */
export const deepHref = (start: string, index: number) => `/report/deep?d=${start}&e=${index}`;

/**
 * 일정 안 '결과에 따라'의 끝 줄 '자세히 보기 ›'(딥리서치 화면으로, 2026-12-10 날짜별 리포트).
 * 딥리서치 전체는 Premium이라 Free 줄엔 왕관(2026-12-03 사용자 '자세히 보기 왕관도 앱에 붙이고', 링크는 그대로 요약까지 본다), Premium 혜택 보기 1단계엔 풀리는 왕관
 */
export function DeepRow({ deep, locked = false }: { deep: string; locked?: boolean }) {
  return (
    <Link
      href={deep}
      aria-label={locked ? "딥리서치 자세히 보기(전체는 Premium)" : "딥리서치 자세히 보기"}
      className="mt-3 flex min-h-12 items-center gap-1 border-b border-line py-[11px] text-[16px] font-bold text-ink no-underline hover:text-mango-deep"
    >
      {locked ? <PremiumBadge className="mr-0.5 [&_svg]:size-4" /> : <UnlockCrownInline step={1} at={1200} />}
      <span className="flex-1">자세히 보기</span>
      <IconChevronRight className="size-[18px] text-sub" />
    </Link>
  );
}

/** 조건 줄: 형광펜 색이 신호(신호가 없는 예전 정리는 망고). 신호 이름은 화면 읽기 프로그램에만 */
function When({ path }: { path: Pick<OutlookPath, "when" | "signal"> }) {
  return (
    <dt className="text-[17px] font-extrabold leading-snug tracking-[-0.035em]">
      <span className="outcome-mark" data-signal={path.signal}>
        {path.when}
      </span>
      {path.signal && <span className="sr-only">{`, ${SIGNAL_NAME[path.signal]}`}</span>}
    </dt>
  );
}

/** 예시 일정의 '결과에 따라'(리포트가 아직 없을 때, ReportTeaser). 진짜 일정은 ahead/EventParts Paths */
export function Outcome({ paths }: { paths: OutlookPath[] }) {
  return (
    <section aria-label="결과에 따라" className="mt-6 border-t border-line pt-[18px]">
      <h3 className="text-[17px] font-extrabold tracking-[-0.035em]">결과에 따라</h3>
      <dl>
        {paths.map((p) => (
          <div key={p.when} className="mt-4">
            <When path={p} />
            <dd className="mt-1.5 text-[16px] font-medium leading-[1.68] text-ink/85 text-pretty">
              <Marked text={p.then} mark={p.mark} signal={p.signal} />
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** 갈래 목록만(머리 없이). 딥리서치 화면의 '결과에 따른 시나리오'(ReportDeep) */
export function OutcomeList({ paths, matched }: { paths: OutlookPath[]; matched?: number | null }) {
  return (
    <dl>
      {paths.map((p, i) => (
        <div key={p.when} className="mt-4 first:mt-3">
          <When path={p} />
          {/* 결과가 나왔으면 맞은 시나리오에 글자로(칩 없이) */}
          {matched === i && <p className="mt-1 text-[13px] font-extrabold text-mango-deep">결과가 이렇게 됐어요</p>}
          <dd className="mt-1.5 text-[16px] font-medium leading-[1.68] text-ink/85 text-pretty">
            <Marked text={p.then} mark={p.mark} signal={p.signal} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * 가린 줄(갈래마다 두 줄, 글자 없음). 가린 칸마다 앞에 Premium 왕관 하나를 달아 Premium에서 보는 칸인 걸 알린다(2026-12-01 사용자: 가려진 영역은 아이콘 달아 주고, Premium).
 * 왕관은 화면 읽기 프로그램에 'Premium'으로 읽힌다
 */
export function GhostLines({ groups = 1 }: { groups?: number }) {
  return (
    <span className="mt-3 flex items-start gap-2.5">
      <PremiumBadge className="-mt-[3px]" />
      <span aria-hidden="true" className="flex min-w-0 flex-1 flex-col gap-5">
        {Array.from({ length: Math.max(1, groups) }, (_, k) => (
          <span key={k} className="flex flex-col gap-2">
            <span className="block h-[11px] w-full rounded-full bg-line" />
            <span className="block h-[11px] w-3/5 rounded-full bg-line" />
          </span>
        ))}
      </span>
    </span>
  );
}

/**
 * 시장 예상 한 줄(2026-12-09 사용자 문구 '시장 예상은 2.8%로 동결이에요' → 12-19 개조식 '시장 예상 2.8%로 동결', core/expect): 값만 굵게.
 * 예상치 표·확률 없이 한 줄만(사용자 '너무 전문가스럽게 갈 건 아니라서, 사람들은 핵심만'). 일정 카드(소개 글 아래)와 딥리서치(머리 아래, 결과 위).
 * big: 이번 주 리포트 날짜 페이지의 본문 크기(17px, 2026-12-19 사용자 시안 B2).
 * prev: 직전 값(2026-12-24 사용자 '예상치에 기준이랑 직전 값 붙이는 것도 해줘'). 값 뒤에 ' · 직전 2.7%'를 한 단계 옅게(예상 값이 먼저 읽히게).
 * past는 예전 호출과 맞추려고 남겨 둔다(결과 뒤에도 같은 줄)
 */
export function ExpectLine({ value, prev, big = false, className = "mt-3" }: { value: string; prev?: string; past?: boolean; big?: boolean; className?: string }) {
  const line = expectLine(value);
  const at = line.indexOf(value);
  return (
    <p className={`break-keep font-semibold text-pretty ${big ? "text-[17px] leading-[1.5] tracking-[-0.02em] text-ink" : "text-[15.5px] leading-[1.6] text-ink/85"} ${className}`}>
      {line.slice(0, at)}
      <b className="font-extrabold text-ink">{value}</b>
      {line.slice(at + value.length)}
      {prev && <span className="font-medium text-sub">{` · 직전 ${prev}`}</span>}
    </p>
  );
}

/**
 * 결과 바로 알림으로 찾은 결과(2026-12-01, core/result.ts). 일정 칸과 딥리서치 화면 위에. 결과는 모두에게 보이고(2026-12-05~2027-01-02엔 Free에게 가렸다),
 * Free에게는 'Premium은 결과가 나온 그때 알림으로 받아요' 한 줄(결제할 이유가 생기는 순간).
 * 2026-12-04: 회색 면 대신 체크 표시 + 글(사용자 '회색 카드 쓰지 말라고 했지', 결과 기록 탭과 같은 모양)
 */
export function ResultNote({
  result,
  signal,
  free = false,
  big = false,
  className = "",
}: {
  result: Pick<OutlookResult, "at" | "headline" | "meaning" | "mark">;
  /** 맞은 시나리오의 신호(형광펜 색). 없으면 망고 */
  signal?: OutlookSignal;
  free?: boolean;
  /** 이번 주 리포트 날짜 페이지의 본문 크기(17px·줄간격 1.75, 2026-12-19 사용자 시안 B2) */
  big?: boolean;
  className?: string;
}) {
  return (
    <section aria-label="결과" className={`grid grid-cols-[24px_minmax(0,1fr)] gap-x-2.5 ${className}`}>
      <CheckMark className="mt-px size-6" />
      <div>
        <p className="text-[13px] font-extrabold text-mango-deep tabular-nums">{`결과 · ${resultAt(result.at)}`}</p>
        <p className="mt-1 text-[18px] font-extrabold leading-[1.45] tracking-[-0.03em] text-pretty">{result.headline}</p>
        {result.meaning && (
          <p className={`mt-2 font-medium text-pretty ${big ? "text-[17px] leading-[1.75] text-ink" : "text-[16px] leading-[1.68] text-ink/85"}`}>
            <Marked text={result.meaning} mark={result.mark} signal={signal} />
          </p>
        )}
        {free && <p className="mt-2.5 text-[12.5px] font-bold text-mango-deep">Premium은 결과가 나온 그때 알림으로 받아요</p>}
      </div>
    </section>
  );
}

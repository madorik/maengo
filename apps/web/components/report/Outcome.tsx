import type { OutlookPath, OutlookSignal } from "@maengo/core/outlook";
import type { OutlookResult } from "@maengo/core/result";
import { expectLine } from "@maengo/core/expect";
import { dayName } from "@maengo/core/report";
import Link from "next/link";
import type { CSSProperties } from "react";
import { IconChevronRight } from "@/components/icons";
import { PremiumBadge } from "@/components/ui/PremiumBadge";
import { UnlockCrown, UnlockCrownInline } from "@/components/premium/UnlockCrown";
import { CheckMark } from "@/components/today/issue/parts";
import { slashDate } from "@/lib/report-view";

// 이번 주 일정의 '결과에 따라' 칸(2026-11-29 사용자: '결과에 따라' 정보가 더 유의미하니 '오 이런 것도 알려 주네?' 느낌으로).
// 같은 날 고친 차례: 오르내림 칩 → 빼고 '결과에 따라 어떻게 되는지'만(가능성으로 2~3문장) → 칩·머리 띠·아이콘은 촌스럽다 → 시안 T1(조건에 망고 형광펜 + 문장, 상자 없이)
// → '눈에 띄게 청신호·황색 신호·빨간 신호처럼 어떤 신호인지 시각적으로', '보통일 수도 있고' → 신호등 그림은 촌스럽다 → 조건 형광펜 색으로(시안 U1), '색깔로 할 거면 청신호 같은 글자는 없어도 돼'.
// 형광펜 색: 청신호 연초록, 보통 연회색, 주의(황색) 망고, 적신호 연분홍(globals.css outcome-mark). 신호 이름은 화면 읽기 프로그램에만 글자로 남긴다.
// Free는 결과 글이 있는 첫 일정만 OutcomePeek(첫 갈래 두 줄쯤), 나머지는 OutcomeLocked(빈 줄). 가린 글은 서버도 보내지 않는다(2026-12-01 사용자)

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
 * 머리 줄: '결과에 따라'(17px 묶음 제목). 딥리서치가 있는 일정은 오른쪽에 '자세히 보기 ›' 글자 링크(딥리서치 화면으로)(2026-12-01 사용자: 제목 옆 망고 칸은
 * '이미 딥서치 된 결과'처럼 보여서, 결과에 따라 옆에 텍스트 링크처럼).
 * locked(Free): 딥리서치 전체는 Premium이라 '자세히 보기' 앞에 왕관(2026-12-03 사용자 '자세히 보기 왕관도 앱에 붙이고'). 링크는 그대로 딥리서치 화면(Free는 요약까지).
 * 2026-12-07 시안: 13px 회색이라 이 탭에서 가장 값진 칸이 묻혔다 → 제목 크기로, 위 숫자 칸과 겹치던 볼 숫자 줄은 뺐다
 */
function Head({ deep, locked = false }: { deep?: string; locked?: boolean }) {
  const title = <h3 className="text-[17px] font-extrabold tracking-[-0.035em]">결과에 따라</h3>;
  if (deep)
    return (
      <>
        <div className="flex items-baseline justify-between gap-3">
          {title}
          {/* 2026-12-01 사용자: 글자는 '자세히 보기 ›'만. 화면 읽기에는 무엇을 자세히 보는지 '딥리서치'까지 */}
          <Link
            href={deep}
            aria-label={locked ? "딥리서치 자세히 보기(전체는 Premium)" : "딥리서치 자세히 보기"}
            className="relative inline-flex shrink-0 items-center gap-0.5 text-[14px] font-extrabold text-mango-deep no-underline before:absolute before:-inset-x-2 before:-inset-y-3 before:content-[''] hover:underline"
          >
            {locked ? <PremiumBadge className="mr-1 [&_svg]:size-4" /> : <UnlockCrownInline step={1} at={3200} />}
            자세히 보기
            <IconChevronRight className="size-4" />
          </Link>
        </div>
      </>
    );
  return title;
}

/**
 * 일정 안 '결과에 따라' 탭(2026-12-10 날짜별 리포트, bare)의 끝 줄: 탭 이름과 같은 제목은 빼고 '자세히 보기 ›'를 한 줄로(딥리서치 화면으로).
 * Free는 왕관, Premium 혜택 보기 1단계엔 풀리는 왕관
 */
export function DeepRow({ deep, locked = false }: { deep: string; locked?: boolean }) {
  return (
    <Link
      href={deep}
      aria-label={locked ? "딥리서치 자세히 보기(전체는 Premium)" : "딥리서치 자세히 보기"}
      className="mt-3 flex min-h-12 items-center gap-1 border-b border-line py-[11px] text-[16px] font-bold text-ink no-underline hover:text-mango-deep"
    >
      {locked ? <PremiumBadge className="mr-0.5 [&_svg]:size-4" /> : <UnlockCrownInline step={1} at={3200} />}
      <span className="flex-1">자세히 보기</span>
      <IconChevronRight className="size-[18px] text-sub" />
    </Link>
  );
}

/** 조건 줄: 형광펜 색이 신호(신호가 없는 예전 정리는 망고). 신호 이름은 화면 읽기 프로그램에만 */
function When({ path, hit = false, className = "", style }: { path: Pick<OutlookPath, "when" | "signal">; hit?: boolean; className?: string; style?: CSSProperties }) {
  return (
    <dt className={`text-[17px] font-extrabold leading-snug tracking-[-0.035em] ${className}`} style={style}>
      {/* 결과와 맞은 갈래(예전 결과 기록 탭의 '월요일에 본 갈래', 2026-12-10 날짜별 리포트) */}
      {hit && (
        <>
          <CheckMark className="mr-1.5 inline-block size-[18px] align-[-3px]" />
          <span className="sr-only">결과와 맞은 갈래, </span>
        </>
      )}
      <span className="outcome-mark" data-signal={path.signal}>
        {path.when}
      </span>
      {path.signal && <span className="sr-only">{`, ${SIGNAL_NAME[path.signal]}`}</span>}
    </dt>
  );
}

/** Premium: 두 갈래. 갈래가 없는 예전 정리는 글(detail) 그대로 */
export function Outcome({
  paths,
  detail,
  deep,
  bare = false,
  matched,
}: {
  paths?: OutlookPath[];
  detail: string;
  deep?: string;
  /** 일정 안 '결과에 따라' 탭: 제목 없이, '자세히 보기'는 끝 줄로 */
  bare?: boolean;
  /** 결과와 맞은 갈래의 조건(when). 그 갈래 앞에 망고 체크 */
  matched?: string;
}) {
  if (!paths?.length && !detail && !deep) return null;
  return (
    <section aria-label="결과에 따라" className={bare ? "" : "mt-6 border-t border-line pt-[18px]"}>
      {!bare && <Head deep={deep} />}
      {paths?.length ? (
        // Premium 혜택 보기(lib/premium-tour.ts): 결제 직후 처음 올 때만 Free 때처럼 왕관 달린 빈 줄이 덮었다가 녹고 갈래가 한 줄씩 나온다(globals.css .pu-reveal)
        <div className="pu-reveal" style={{ "--pu-d": "1200ms" } as CSSProperties}>
          <span aria-hidden="true" className="pu-ghost pu-1">
            <UnlockCrown step={1} at={1200} size={18} className="left-0 top-[12px]" />
            <span className="pu-bars">
              {paths.slice(0, 2).map((p, g) => (
                <span key={p.when}>
                  <i style={{ "--i": g * 2 } as CSSProperties} />
                  <i style={{ "--i": g * 2 + 1 } as CSSProperties} />
                </span>
              ))}
            </span>
          </span>
          <dl>
            {paths.map((p, i) => (
              <div key={p.when} className={bare && i === 0 ? "" : "mt-4"}>
                <When path={p} hit={!!matched && p.when === matched} className="pu-line" style={{ "--i": i * 2 } as CSSProperties} />
                <dd className="pu-line mt-1.5 text-[16px] font-medium leading-[1.68] text-ink/85 text-pretty" style={{ "--i": i * 2 + 1 } as CSSProperties}>
                  <Marked text={p.then} mark={p.mark} signal={p.signal} />
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ) : (
        detail && <p className={`${bare ? "" : "mt-2 "}text-[16px] font-medium leading-[1.68] text-ink/85 text-pretty`}>{detail}</p>
      )}
      {bare && deep && <DeepRow deep={deep} />}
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
 * Free, 결과 글이 있는 첫 일정: 첫 갈래의 조건과 어떻게 되는지 두 줄쯤만 보이고(두 줄째는 흐리게) 나머지 갈래는 빈 줄(2026-12-01 사용자:
 * 결과에 따라는 첫 번째 것 2줄 정도만 보여 주고 나머지는 가리자). 서버는 앞부분(aheadPreview peek)만 보낸다
 */
export function OutcomePeek({ peek, count, deep, bare = false }: { peek: { when?: string; signal?: OutlookSignal; then: string; mark?: string }; count: number; deep?: string; bare?: boolean }) {
  return (
    <section aria-label="결과에 따라, 앞부분만 보여요. 전부는 Premium에서 볼 수 있어요" className={bare ? "" : "mt-6 border-t border-line pt-[18px]"}>
      {!bare && <Head deep={deep} locked />}
      <dl>
        <div className={bare ? "" : "mt-4"}>
          {peek.when ? <When path={{ when: peek.when, signal: peek.signal }} /> : <dt className="sr-only">결과에 따라</dt>}
          <dd className="mt-1.5 line-clamp-2 text-[16px] font-medium leading-[1.68] text-ink/85 text-pretty [mask-image:linear-gradient(to_bottom,black_45%,transparent)]">
            <Marked text={peek.then} mark={peek.mark} signal={peek.signal} />
          </dd>
        </div>
        {count > 1 && (
          <div className="mt-4">
            <dt className="sr-only">다른 결과</dt>
            <dd>
              <GhostLines groups={count - 1} />
            </dd>
          </div>
        )}
      </dl>
      <p className="mt-4 text-[13px] font-bold">결과에 따라 어떻게 되는지는 Premium에서 봐요</p>
      {bare && deep && <DeepRow deep={deep} locked />}
    </section>
  );
}

/** Free, 나머지 일정: 머리만 보이고 결과 글은 왕관 하나와 갈래 수만큼 빈 줄(서버가 보내지 않는다) */
export function OutcomeLocked({ count, deep, bare = false }: { count: number; deep?: string; bare?: boolean }) {
  return (
    <section aria-label="결과에 따라, Premium에서 볼 수 있어요" className={bare ? "" : "mt-6 border-t border-line pt-[18px]"}>
      {!bare && <Head deep={deep} locked />}
      {count > 0 && <GhostLines groups={count} />}
      {bare && deep && <DeepRow deep={deep} locked />}
    </section>
  );
}

/**
 * Free에게 흐리게 보이는 자리(2026-12-05 사용자 '수치로 보기·결과 보기 너무 다 막아 뒀잖아, 은근히 가리라고. 대략적으로 어떻게 표시되는지 정도는 보여 줘야'): 실제 화면과 같은 자리·모양에 비슷한 모양의 가짜 글을 흐리게 둔다(진짜 값은 서버가 보내지 않는다).
 * 화면 읽기에는 'Premium에서 볼 수 있어요'
 */
export function Fuzz({ fake, num = false, className = "" }: { fake: string; num?: boolean; className?: string }) {
  // 글 줄은 2px(2026-12-09 사용자 '너무 흐릿하다 좀 과해' → 5·3·2.5·2·1.5px 견줘 보고 '블러는 2로하자'. 5px은 얼룩처럼 보였다),
  // 짧은 숫자(num)는 5px 그대로(덜 흐리면 가짜 '0.00'이 진짜 값처럼 읽힌다)
  return (
    <>
      <span aria-hidden="true" className={`pointer-events-none select-none ${num ? "blur-[5px]" : "blur-[2px]"} ${className}`}>{fake}</span>
      <span className="sr-only">Premium에서 볼 수 있어요</span>
    </>
  );
}

/** 결과 글 자리의 가짜 글(흐리게만 보인다) */
export const FAKE_HEADLINE = "발표 수치와 시장 예상의 차이, 결과 한 줄 정리";
const FAKE_MEANING = "그래서 달라지는 것, 이번 주 시장에 주는 뜻 두세 줄 정리.";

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
 * Free의 결과 자리(2026-12-05 '프리가 결과를 다 볼 수 있어, 가려 줘' → 같은 날 '은근히, 대략 어떻게 표시되는지는 보이게'):
 * Premium과 같은 모양('결과 · 시각' + 결과 한 줄 + 뜻)에 글만 흐리게(가짜 글, 진짜 결과 글은 서버가 보내지 않는다). 예전(12-01)엔 결과를 모두에게 보였다.
 * 2026-12-09부터 흐린 결과를 누르면 결제 페이지로 간다. '결과 · 시각' 옆 왕관으로 Premium 자리임을 알린다. Free는 결과가 나온 것을 여기서 안다(종 줄은 2026-12-25에 뺌)
 */
export function ResultLocked({ at, big = false, className = "" }: { at: string; big?: boolean; className?: string }) {
  return (
    <Link href="/premium?from=result_locked" aria-label="결과, Premium에서 볼 수 있어요" className={`grid grid-cols-[24px_minmax(0,1fr)] gap-x-2.5 text-ink no-underline ${className}`}>
      <CheckMark className="mt-px size-6" />
      <div>
        <p className="flex items-center gap-1 text-[13px] font-extrabold text-mango-deep tabular-nums">
          {`결과 · ${resultAt(at)}`}
          <PremiumBadge className="[&_svg]:size-3.5" />
        </p>
        <p className="mt-1 text-[18px] font-extrabold leading-[1.45] tracking-[-0.03em]">
          <Fuzz fake={FAKE_HEADLINE} />
        </p>
        <p className={`mt-2 font-medium ${big ? "text-[17px] leading-[1.75] text-ink" : "text-[16px] leading-[1.68] text-ink/85"}`}>
          <Fuzz fake={FAKE_MEANING} />
        </p>
      </div>
    </Link>
  );
}

/**
 * 결과 바로 알림으로 찾은 결과(2026-12-01, core/result.ts). 일정 칸과 딥리서치 화면 위에. 결과는 모두에게 보이고,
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

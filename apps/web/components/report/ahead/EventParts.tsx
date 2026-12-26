import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { clockLabel, releaseClock, type Gate } from "@maengo/core/calendar";
import { isExpectFigure, isRateDecision, shownExpect, shownPrev } from "@maengo/core/expect";
import { pathLine, type Outlook, type OutlookEvent, type OutlookPath, type OutlookSignal } from "@maengo/core/outlook";
import { dayName } from "@maengo/core/report";
import type { OutlookResult } from "@maengo/core/result";
import { IconChevronRight } from "@/components/icons";
import { UnlockCrown } from "@/components/premium/UnlockCrown";
import { CheckMark } from "@/components/today/issue/parts";
import { PremiumBadge } from "@/components/ui/PremiumBadge";
import { Signed } from "@/components/ui/Signed";
import { figureText, keepNumbers } from "@/lib/insight-card";
import { DIR_TEXT, figureParts } from "@/lib/issue-view";
import { actualFrom, slashDate, splitValue } from "@/lib/report-view";
import { articleToken } from "@/lib/server/share-token";
import { DeepRow, FAKE_HEADLINE, Fuzz, resultAt, SIGNAL_NAME } from "../Outcome";

// 이번 주 리포트 일정 한 편의 조각(2026-12-26 리포트 점검 시안, 사용자 '위에 고칠것 모두 작업해서 이대로 만들고 Free 제목은 결과 가려줘').
// 결과 전: 발표·시장 예상·지금 세 칸 → 소개 두 줄 → 결과에 따라(조건 + 뜻 한 줄) → 수치. 결과 뒤: 결과 한 줄 → 실제·시장 예상·직전 → 뜻 → 다음 관문,
// 갈래는 맞은 것만 남기고 수치는 새 값으로. 형광펜은 조건과 실제 값에만

/** 일정 본문 글 */
export const BODY = "mt-2.5 break-keep text-[16.5px] font-medium leading-[1.68] tracking-[-0.01em] text-ink/85 text-pretty";

/** 소개 글의 핵심 구절은 굵게(형광펜은 조건·실제 값에만) */
export function Bold({ text, mark }: { text: string; mark?: string }) {
  const at = mark ? text.indexOf(mark) : -1;
  if (!mark || at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <b className="font-extrabold text-ink">{mark}</b>
      {text.slice(at + mark.length)}
    </>
  );
}

/** 머리 칸 하나. locked는 가린 값(Free의 실제) */
export interface TrioCell {
  label: string;
  value: string;
  sub?: string;
  hit?: boolean;
  locked?: boolean;
}

type CellEvent = Pick<OutlookEvent, "date" | "title" | "source" | "expect" | "expectPrev">;

/**
 * 일정 머리 칸: 결과 전엔 발표(시각을 알 때)·시장 예상·지금(금리 결정)이나 직전, 결과 뒤엔 실제·시장 예상·직전. 모르는 값은 칸을 뺀다.
 * free면 실제 값 자리를 흐리게(서버도 보내지 않는다)
 */
export function eventCells(e: CellEvent, result?: Pick<OutlookResult, "at"> & Partial<OutlookResult>, free = false): TrioCell[] {
  const expect = shownExpect(e, result);
  const prev = shownPrev(e, result);
  const cells: TrioCell[] = [];
  if (result) {
    const actual = result.actual ?? (result.headline ? actualFrom(result.headline) : undefined);
    if (free) cells.push({ label: "실제", value: "0.00%", locked: true });
    else if (actual) cells.push({ label: "실제", ...splitValue(actual), hit: true });
  } else {
    const clock = releaseClock(e);
    if (clock) cells.push({ label: "발표", value: `${dayName(e.date)} ${clockLabel(clock)}` });
  }
  if (expect) cells.push({ label: "시장 예상", ...splitValue(expect) });
  if (prev) cells.push({ label: !result && isRateDecision(e.title) ? "지금" : "직전", ...splitValue(prev) });
  // 금리 결정은 값만: '1.50% 인상'의 '인상'은 지금 값과 견주면 보이고, 칸이 두 줄이 된다. 실제가 1.5%면 예상도 1.5%로(1.50%와 달라 보인다)
  if (isRateDecision(e.title)) {
    const actual = cells.find((c) => c.hit)?.value;
    for (const c of cells) {
      delete c.sub;
      if (actual && /^[\d.]+%$/.test(c.value) && /^[\d.]+%$/.test(actual) && parseFloat(c.value) === parseFloat(actual)) c.value = actual;
    }
  }
  // 결과 뒤에 실제 값 하나만 남으면 바로 위 결과 줄과 같은 말이라 뺀다
  return result && cells.length < 2 ? [] : cells;
}

function CellValue({ cell }: { cell: TrioCell }) {
  if (cell.locked) return <Fuzz fake={cell.value} num />;
  const text = keepNumbers(cell.value);
  return cell.hit ? <span className="outcome-mark">{text}</span> : <>{text}</>;
}

/** 머리 세 칸(위아래 가는 선, 칸 사이 세로 선). 하나뿐이면 이름 왼쪽·값 오른쪽 한 줄 */
export function Trio({ cells }: { cells: TrioCell[] }) {
  if (!cells.length) return null;
  if (cells.length === 1)
    return (
      <dl className="mt-3.5 flex items-baseline justify-between gap-3 border-y border-line py-3">
        <dt className="text-[14px] font-semibold text-sub">{cells[0]!.label}</dt>
        <dd className="text-right text-[18px] font-extrabold tracking-[-0.03em] tabular-nums">
          <CellValue cell={cells[0]!} />
          {cells[0]!.sub && <span className="ml-1.5 text-[13px] font-semibold text-sub">{cells[0]!.sub}</span>}
        </dd>
      </dl>
    );
  const long = cells.some((c) => c.value.length > (cells.length === 3 ? 7 : 12) && c.label !== "발표");
  const columns = cells.map((c) => (c.label === "발표" ? "auto" : "minmax(0,1fr)")).join(" ");
  return (
    <dl className="mt-3.5 grid border-y border-line py-[13px]" style={{ gridTemplateColumns: columns }}>
      {cells.map((c, i) => (
        <div key={c.label} className={`min-w-0 ${i ? "border-l border-line pl-3.5" : ""} ${i < cells.length - 1 ? "pr-3" : ""}`}>
          <dt className="text-[13px] font-semibold text-sub">{c.label}</dt>
          <dd className={`mt-[3px] break-keep font-extrabold leading-[1.35] tracking-[-0.03em] tabular-nums ${long ? "text-[17px]" : "text-[20px]"}`}>
            <CellValue cell={c} />
            {c.sub && <span className="block text-[12.5px] font-semibold tracking-[-0.01em] text-sub">{c.sub}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** 결과 머리: 체크 + '결과 12/18 금 낮 12시 30분' + 결과 한 줄('1.5%로 인상, 예상대로') */
export function ResultHead({ at, title }: { at: string; title: string }) {
  return (
    <div className="mt-4 flex gap-2.5">
      <CheckMark className="size-6" />
      <div className="min-w-0">
        <p className="mt-0.5 text-[13.5px] font-extrabold text-mango-deep tabular-nums">{`결과 ${resultAt(at)}`}</p>
        <h3 className="mt-1 break-keep text-[20px] font-black leading-[1.4] tracking-[-0.035em] text-pretty">{title}</h3>
      </div>
    </div>
  );
}

/** Free의 결과 머리: 나온 때는 보이고 결과 한 줄은 왕관과 함께 흐리게(진짜 글은 서버가 보내지 않는다). 누르면 결제 페이지 */
export function ResultHeadLocked({ at }: { at: string }) {
  return (
    <Link href="/premium?from=result_locked" aria-label="결과, Premium에서 볼 수 있어요" className="mt-4 flex gap-2.5 text-ink no-underline">
      <CheckMark className="size-6" />
      <span className="min-w-0">
        <span className="mt-0.5 flex items-center gap-1.5 text-[13.5px] font-extrabold text-mango-deep tabular-nums">
          {`결과 ${resultAt(at)}`}
          <PremiumBadge className="[&_svg]:size-4" />
        </span>
        <span className="mt-1 block text-[19px] font-black leading-[1.4] tracking-[-0.035em]">
          <Fuzz fake={FAKE_HEADLINE} />
        </span>
      </span>
    </Link>
  );
}

/** 결과 뒤 '다음 관문' 줄: '12/23 수 밤 10:30 미국 GDP·물가' */
export function NextGate({ gate }: { gate: Gate }) {
  return (
    <p className="mt-4 flex items-baseline justify-between gap-3 border-t border-line pt-3">
      <span className="shrink-0 text-[15px] font-semibold text-sub">다음 관문</span>
      <b className="break-keep text-right text-[16px] font-extrabold tracking-[-0.03em] tabular-nums">
        {[slashDate(gate.date), dayName(gate.date), gate.time, gate.name].filter(Boolean).join(" ")}
      </b>
    </p>
  );
}

const line = (i: number) => ({ "--i": i }) as CSSProperties;

/** 갈래 하나: 조건(신호 색 형광펜) + 뜻 한 줄 */
function PathRow({ when, signal, text, hit = false, i = 0 }: { when: string; signal?: OutlookSignal; text: ReactNode; hit?: boolean; i?: number }) {
  return (
    <div className="mt-3.5 flex gap-[9px]">
      {hit && <CheckMark className="size-[22px]" />}
      <div className="min-w-0">
        <dt className="pu-line text-[17px] font-extrabold leading-snug tracking-[-0.03em]" style={line(i * 2)}>
          {hit && <span className="sr-only">결과와 맞은 갈래, </span>}
          <span className="outcome-mark" data-signal={signal}>
            {when}
          </span>
          {signal && <span className="sr-only">{`, ${SIGNAL_NAME[signal]}`}</span>}
        </dt>
        <dd className="pu-line mt-[5px] break-keep text-[16px] font-medium leading-[1.55] text-ink/85 text-pretty" style={line(i * 2 + 1)}>
          {text}
        </dd>
      </div>
    </div>
  );
}

/** Premium '결과에 따라': 갈래마다 조건 + 한 줄. 결과가 나왔으면 맞은 갈래를 위에 체크와 함께, 나머지는 조건만 회색으로 */
export function Paths({ paths, detail, deep, matched }: { paths?: OutlookPath[]; detail: string; deep?: string; matched?: string }) {
  const hit = matched ? paths?.find((p) => p.when === matched) : undefined;
  const shown = hit ? [hit] : (paths ?? []);
  const rest = hit ? (paths ?? []).filter((p) => p !== hit) : [];
  return (
    <>
      {paths?.length ? (
        // Premium 혜택 보기(lib/premium-tour.ts): 결제 직후 처음 올 때만 왕관 달린 빈 줄이 덮었다가 녹고 갈래가 한 줄씩 나온다(globals.css .pu-reveal)
        <div className="pu-reveal" style={{ "--pu-d": "1200ms" } as CSSProperties}>
          <span aria-hidden="true" className="pu-ghost pu-1">
            <UnlockCrown step={1} at={1200} size={18} className="left-0 top-[12px]" />
            <span className="pu-bars">
              {shown.slice(0, 2).map((p, g) => (
                <span key={p.when}>
                  <i style={line(g * 2)} />
                  <i style={line(g * 2 + 1)} />
                </span>
              ))}
            </span>
          </span>
          <dl>
            {shown.map((p, i) => (
              <PathRow key={p.when} when={p.when} signal={p.signal} text={pathLine(p)} hit={p === hit} i={i} />
            ))}
          </dl>
          {rest.map((p) => (
            <p key={p.when} className="mt-3 pl-[31px] text-[16px] font-bold leading-snug tracking-[-0.03em] text-sub">
              {p.when}
            </p>
          ))}
        </div>
      ) : (
        detail && <p className={BODY}>{detail}</p>
      )}
      {deep && <DeepRow deep={deep} />}
    </>
  );
}

/** 가린 갈래 자리의 가짜 글(흐리게만 보인다) */
const FAKE_PATHS: [string, string][] = [
  ["이렇게 결정되면 커지는 영향", "환율과 물가가 움직이는 쪽을 한 줄로"],
  ["반대로 결정되면 달라지는 것", "수입물가와 소비에 남는 부담"],
  ["예상과 비슷하면 이어지는 흐름", "지금 흐름이 이어질 까닭 한 줄"],
];

/** Free '결과에 따라': 결과가 아직인 첫 일정만 첫 갈래를 보이고, 나머지는 왕관과 흐린 글(진짜 글은 서버가 보내지 않는다) */
export function PathsLocked({ peek, count, deep }: { peek?: { when?: string; signal?: OutlookSignal; then: string }; count: number; deep?: string }) {
  const hidden = FAKE_PATHS.slice(0, Math.min(2, Math.max(0, count - (peek ? 1 : 0))));
  return (
    <>
      {peek && (peek.when ? <dl><PathRow when={peek.when} signal={peek.signal} text={peek.then} /></dl> : <p className={BODY}>{peek.then}</p>)}
      {hidden.length > 0 && (
        <div className="mt-3.5 flex gap-[9px]">
          <PremiumBadge className="mt-0.5 self-start [&_svg]:size-5" />
          <div className="min-w-0" aria-hidden="true">
            {hidden.map(([when, then], i) => (
              <p key={when} className={`pointer-events-none select-none text-[16px] leading-[1.6] text-ink/85 blur-[2px] ${i ? "mt-3" : ""}`}>
                <b className="block font-extrabold">{when}</b>
                <span className="font-medium">{then}</span>
              </p>
            ))}
          </div>
          <span className="sr-only">Premium에서 볼 수 있어요</span>
        </div>
      )}
      {deep && <DeepRow deep={deep} locked />}
    </>
  );
}

/** 글 속 %가 하나뿐이면 그 수 */
const onlyPercent = (s: string | undefined): number | undefined => {
  const all = [...(s ?? "").matchAll(/(\d+(?:\.\d+)?)%(?!p)/g)];
  return all.length === 1 ? Number(all[0]![1]) : undefined;
};

export interface ShownFigure {
  label: string;
  value: string;
  /** 결과로 바뀐 숫자면 발표 전 값 */
  was?: string;
}

/**
 * '수치로 보면'에 보일 것 셋: 일정 날짜와 같은 값('12월 9일' 제출 계획), 머리 칸에 이미 있는 시장 예상·지금 값은 뺀다.
 * 결과가 나왔으면 바뀐 숫자를 새 값으로(core/result figures), 바꾸지 못한 '현재 …'는 낡은 값이라 뺀다
 */
export function shownFigures(list: { label: string; value: string }[], e: CellEvent, result?: Partial<OutlookResult>): ShownFigure[] {
  const day = new Set([`${Number(e.date.slice(5, 7))}월${Number(e.date.slice(8, 10))}일`, slashDate(e.date)]);
  const expect = shownExpect(e, result);
  const prev = shownPrev(e, result);
  // 머리 칸에 이미 있는 값('시장 인상 관측 1.50%'과 시장 예상 '1.5%로 인상')
  const head = [expect, prev, result?.actual].map(onlyPercent).filter((n) => n !== undefined);
  const out: ShownFigure[] = [];
  for (const f of list) {
    if (day.has(f.value.replace(/\s/g, "")) || (expect && isExpectFigure(f.label)) || out.some((x) => x.label === f.label || x.value === f.value)) continue;
    const next = result?.figures?.find((x) => x.from === f.label);
    const percent = onlyPercent(next?.value ?? f.value);
    if (/금리|관측|전망|예상/.test(f.label) && !/차|폭/.test(f.label) && percent !== undefined && head.includes(percent)) continue;
    // 머리 칸의 실제·직전과 같은 값
    if (/^현재|기준금리$/.test(f.label) && (f.value === prev || (result && (/^현재/.test(f.label) || next?.value === result.actual)))) continue;
    out.push(next ? { label: next.label, value: next.value, was: next.was } : { label: f.label, value: f.value });
  }
  return out.slice(0, 3);
}

function FigureValue({ value }: { value: string }) {
  return (
    <span className={DIR_TEXT[figureParts(value).dir]}>
      <Signed text={keepNumbers(figureText(value))} tone="inherit" />
    </span>
  );
}

/** 수치: 첫째는 이름 왼쪽·값 오른쪽 한 줄, 나머지는 나란히(하나면 폭 전체) */
export function Figures({ list }: { list: ShownFigure[] }) {
  const [first, ...rest] = list;
  if (!first) return null;
  return (
    <dl>
      <div className="mt-3 flex items-baseline justify-between gap-3 border-t border-line pt-3">
        <dt className="min-w-0 truncate text-[15px] font-semibold text-sub">{first.label}</dt>
        <dd className="shrink-0 text-right text-[18px] font-extrabold tracking-[-0.02em] tabular-nums">
          <FigureValue value={first.value} />
          {first.was && <span className="mt-0.5 block text-[13px] font-semibold tracking-[-0.01em] text-sub">{`발표 전 ${first.was}`}</span>}
        </dd>
      </div>
      {rest.length > 0 && (
        <div className="mt-3 grid border-t border-line pt-3" style={{ gridTemplateColumns: `repeat(${rest.length}, minmax(0, 1fr))` }}>
          {rest.map((f, i) => (
            <div key={f.label} className={`flex min-w-0 flex-col-reverse justify-end pr-2 ${i ? "border-l border-line pl-4" : ""}`}>
              <dt className="mt-[3px] break-keep text-[13px] font-semibold leading-[1.4] text-sub">
                {f.label}
                {f.was && `, 발표 전 ${f.was}`}
              </dt>
              <dd className="break-keep text-[18px] font-extrabold leading-[1.35] tracking-[-0.03em] tabular-nums [overflow-wrap:anywhere]">
                <FigureValue value={f.value} />
              </dd>
            </div>
          ))}
        </div>
      )}
    </dl>
  );
}

const NEWS_ROW = "flex min-h-12 items-center justify-between gap-3 border-b border-line py-[11px] text-ink no-underline hover:text-mango-deep";

/** 관련 기사: 결과 기사(원문, 새 창)를 앞에, 그다음 맹고 소식 */
export function NewsLinks({ sources, ids, items }: { sources: OutlookResult["sources"]; ids: number[]; items: Outlook["items"] }) {
  return (
    <ul className="mt-1">
      {sources.map((s) => (
        <li key={s.url}>
          <a href={s.url} target="_blank" rel="noopener noreferrer" data-report-news="result" className={NEWS_ROW}>
            <span className="min-w-0">
              <span className="line-clamp-2 break-keep text-[16px] font-bold leading-[1.45]">{s.title}</span>
              <span className="mt-0.5 block text-[13px] font-semibold text-sub">{`${s.outlet}, 결과 기사`}</span>
            </span>
            <IconChevronRight className="size-4 shrink-0 text-sub" />
          </a>
        </li>
      ))}
      {ids.map((id) => (
        <li key={id}>
          <Link href={`/article/${articleToken(id)}`} data-report-news="news" className={NEWS_ROW}>
            <span className="line-clamp-2 min-w-0 break-keep text-[16px] font-bold leading-[1.45]">{items[id]!.title}</span>
            <IconChevronRight className="size-4 shrink-0 text-sub" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

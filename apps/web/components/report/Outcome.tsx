import type { OutlookEvent, OutlookPath, OutlookSignal } from "@maengo/core/outlook";
import { PremiumBadge } from "@/components/ui/PremiumBadge";

// 이번 주 일정의 '결과에 따라' 칸(2026-11-29 사용자: '결과에 따라' 정보가 더 유의미하니 '오 이런 것도 알려 주네?' 느낌으로).
// 같은 날 고친 차례: 오르내림 칩 → 빼고 '결과에 따라 어떻게 되는지'만(가능성으로 2~3문장) → 칩·머리 띠·아이콘은 촌스럽다 → 시안 T1(조건에 망고 형광펜 + 문장, 상자 없이)
// → '눈에 띄게 청신호·황색 신호·빨간 신호처럼 어떤 신호인지 시각적으로', '보통일 수도 있고' → 신호등 그림은 촌스럽다 → 조건 형광펜 색으로(시안 U1), '색깔로 할 거면 청신호 같은 글자는 없어도 돼'.
// 형광펜 색: 청신호 연초록, 보통 연회색, 주의(황색) 망고, 적신호 연분홍(globals.css outcome-mark). 신호 이름은 화면 읽기 프로그램에만 글자로 남긴다.
// Free는 결과 글이 있는 첫 일정만 OutcomePeek(첫 갈래 두 줄쯤), 나머지는 OutcomeLocked(빈 줄). 가린 글은 서버도 보내지 않는다(2026-12-01 사용자)

const SIGNAL_NAME: Record<OutlookSignal, string> = { green: "청신호", neutral: "보통", yellow: "주의", red: "적신호" };

function Head({ watch }: { watch?: OutlookEvent["watch"] }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <p className="text-[13px] font-bold text-sub">결과에 따라</p>
      {watch && (
        <p className="min-w-0 truncate text-[13px] font-semibold text-sub">
          {watch.label} <span className="font-extrabold tabular-nums text-ink">{watch.value}</span>
        </p>
      )}
    </div>
  );
}

/** 조건 줄: 형광펜 색이 신호(신호가 없는 예전 정리는 망고). 신호 이름은 화면 읽기 프로그램에만 */
function When({ path }: { path: Pick<OutlookPath, "when" | "signal"> }) {
  return (
    <dt className="text-[16.5px] font-extrabold leading-snug tracking-[-0.035em]">
      <span className="outcome-mark" data-signal={path.signal}>
        {path.when}
      </span>
      {path.signal && <span className="sr-only">{`, ${SIGNAL_NAME[path.signal]}`}</span>}
    </dt>
  );
}

/** Premium: 두 갈래. 갈래가 없는 예전 정리는 글(detail) 그대로 */
export function Outcome({ paths, watch, detail }: { paths?: OutlookPath[]; watch?: OutlookEvent["watch"]; detail: string }) {
  if (!paths?.length && !detail) return null;
  return (
    <section aria-label="결과에 따라" className="mt-5 border-t border-line pt-4">
      <Head watch={watch} />
      {paths?.length ? (
        <dl>
          {paths.map((p) => (
            <div key={p.when} className="mt-4">
              <When path={p} />
              <dd className="mt-1.5 text-[15px] font-medium leading-[1.65] text-ink/78 text-pretty">{p.then}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-2 text-[15px] font-medium leading-[1.65] text-ink/78 text-pretty">{detail}</p>
      )}
    </section>
  );
}

/** 갈래 목록만(머리 없이). 깊게 보기 화면의 '결과에 따른 시나리오'(ReportDeep) */
export function OutcomeList({ paths }: { paths: OutlookPath[] }) {
  return (
    <dl>
      {paths.map((p) => (
        <div key={p.when} className="mt-4 first:mt-3">
          <When path={p} />
          <dd className="mt-1.5 text-[15px] font-medium leading-[1.65] text-ink/78 text-pretty">{p.then}</dd>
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
export function OutcomePeek({ peek, count, watch }: { peek: { when?: string; signal?: OutlookSignal; then: string }; count: number; watch?: OutlookEvent["watch"] }) {
  return (
    <section aria-label="결과에 따라, 앞부분만 보여요. 전부는 Premium에서 볼 수 있어요" className="mt-5 border-t border-line pt-4">
      <Head watch={watch} />
      <dl>
        <div className="mt-4">
          {peek.when ? <When path={{ when: peek.when, signal: peek.signal }} /> : <dt className="sr-only">결과에 따라</dt>}
          <dd className="mt-1.5 line-clamp-2 text-[15px] font-medium leading-[1.65] text-ink/78 text-pretty [mask-image:linear-gradient(to_bottom,black_45%,transparent)]">
            {peek.then}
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
    </section>
  );
}

/** Free, 나머지 일정: 머리(볼 숫자)만 보이고 결과 글은 왕관 하나와 갈래 수만큼 빈 줄(서버가 보내지 않는다) */
export function OutcomeLocked({ count, watch }: { count: number; watch?: OutlookEvent["watch"] }) {
  return (
    <section aria-label="결과에 따라, Premium에서 볼 수 있어요" className="mt-5 border-t border-line pt-4">
      <Head watch={watch} />
      <GhostLines groups={count} />
    </section>
  );
}

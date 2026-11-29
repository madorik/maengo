import type { OutlookEvent, OutlookPath, OutlookSignal } from "@maengo/core/outlook";

// 이번 주 일정의 '결과에 따라' 칸(2026-11-29 사용자: '결과에 따라' 정보가 더 유의미하니 '오 이런 것도 알려 주네?' 느낌으로).
// 같은 날 고친 차례: 오르내림 칩 → 빼고 '결과에 따라 어떻게 되는지'만(가능성으로 2~3문장) → 칩·머리 띠·아이콘은 촌스럽다 → 시안 T1(조건에 망고 형광펜 + 문장, 상자 없이)
// → '눈에 띄게 청신호·황색 신호·빨간 신호처럼 어떤 신호인지 시각적으로', '보통일 수도 있고'로 조건 줄 오른쪽에 작은 신호등.
// 신호등은 남색 몸통에 불 셋(국내 가로 신호등 차례: 빨강·노랑·초록), 켜진 불 하나 + 신호 이름. 보통은 불이 꺼진 채 이름만 회색.
// Free는 OutcomeLocked(조건과 신호는 보이고 어떻게 되는지는 빈 줄, 서버도 보내지 않는다)

const SIGNAL: Record<OutlookSignal, { label: string; lamp: number | null; text: string }> = {
  green: { label: "청신호", lamp: 2, text: "text-leaf" },
  neutral: { label: "보통", lamp: null, text: "text-sub" },
  yellow: { label: "황색 신호", lamp: 1, text: "text-mango-deep" },
  red: { label: "적신호", lamp: 0, text: "text-cherry" },
};
/** 켜진 불 색(빨강·노랑·초록). 몸통이 늘 남색이라 밝은 색을 쓴다 */
const LAMP = ["bg-[#FF5A5F]", "bg-[#FFC23D]", "bg-[#2FBF71]"];

export function SignalLight({ signal }: { signal: OutlookSignal }) {
  const s = SIGNAL[signal];
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5">
      <span aria-hidden="true" className="inline-flex items-center gap-[3px] rounded-full bg-[#1F2340] px-[5px] py-1 ring-1 ring-white/0 dark:ring-white/10">
        {LAMP.map((on, k) => (
          <span key={on} className={`size-[7px] rounded-full ${k === s.lamp ? on : "bg-white/18"}`} />
        ))}
      </span>
      <span className={`text-[13px] font-extrabold tracking-[-0.02em] ${s.text}`}>{s.label}</span>
    </span>
  );
}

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

/** 조건 줄: 망고 형광펜 조건 + 오른쪽 신호등 */
function When({ path }: { path: Pick<OutlookPath, "when" | "signal"> }) {
  return (
    <dt className="flex items-center justify-between gap-3">
      <span className="text-[16.5px] font-extrabold leading-snug tracking-[-0.035em]">
        <span className="outcome-mark">{path.when}</span>
      </span>
      {path.signal && <SignalLight signal={path.signal} />}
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

/** Free: 조건과 신호는 보이고 어떻게 되는지는 빈 줄(서버가 보내지 않는다). 갈래가 없는 예전 정리면 빈 줄만 */
export function OutcomeLocked({ paths, watch }: { paths?: Pick<OutlookPath, "when" | "signal">[]; watch?: OutlookEvent["watch"] }) {
  return (
    <section aria-label="결과에 따라, 어떻게 되는지는 Premium에서 볼 수 있어요" className="mt-5 border-t border-line pt-4">
      <Head watch={watch} />
      {paths?.length ? (
        <dl>
          {paths.map((p) => (
            <div key={p.when} className="mt-4">
              <When path={p} />
              <dd aria-hidden="true" className="mt-3 flex flex-col gap-2">
                <span className="block h-[11px] w-full rounded-full bg-line" />
                <span className="block h-[11px] w-3/5 rounded-full bg-line" />
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <span aria-hidden="true" className="mt-3 flex flex-col gap-2">
          <span className="block h-[11px] w-full rounded-full bg-line" />
          <span className="block h-[11px] w-3/5 rounded-full bg-line" />
        </span>
      )}
      <p className="mt-4 text-[13px] font-bold">왜 그런 신호인지, 어떻게 되는지는 Premium에서 봐요</p>
    </section>
  );
}

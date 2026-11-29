import type { OutlookEvent, OutlookPath } from "@maengo/core/outlook";

// 이번 주 일정의 '결과에 따라' 칸(2026-11-29 사용자: '결과에 따라' 정보가 더 유의미하니 '오 이런 것도 알려 주네?' 느낌으로).
// 같은 날 '코스피가 오른다 내린다 이런 판단은 하지 말고, 결과에 따라 어떻게 되는지 정도만'으로 오르내림 칩을 뺐고, 칩·머리 띠·아이콘이 촌스럽다고 해서
// 장식 없이 글로만: 조건(굵게)과 그 결과면 어떻게 되는지(보통 굵기)를 두 줄로. 볼 숫자가 있으면 머리 오른쪽.
// Free는 OutcomeLocked(조건만 보이고 어떻게 되는지는 빈 줄, 서버도 보내지 않는다)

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

/** Premium: 두 갈래. 갈래가 없는 예전 정리는 글(detail) 그대로 */
export function Outcome({ paths, watch, detail }: { paths?: OutlookPath[]; watch?: OutlookEvent["watch"]; detail: string }) {
  if (!paths?.length && !detail) return null;
  return (
    <section aria-label="결과에 따라" className="mt-4 rounded-[20px] bg-snow px-[18px] pb-1.5 pt-4">
      <Head watch={watch} />
      {paths?.length ? (
        <dl className="mt-1">
          {paths.map((p) => (
            <div key={p.when} className="border-t border-line py-3.5 first:border-t-0">
              <dt className="text-[16px] font-extrabold leading-snug tracking-[-0.035em]">{p.when}</dt>
              <dd className="mt-1 text-[15px] font-medium leading-[1.65] text-ink/75 text-pretty">{p.then}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="pb-3.5 pt-2 text-[15px] font-medium leading-[1.65] text-ink/75 text-pretty">{detail}</p>
      )}
    </section>
  );
}

/** Free: 조건은 보이고 어떻게 되는지는 빈 줄(서버가 보내지 않는다). 갈래가 없는 예전 정리면 빈 줄만 */
export function OutcomeLocked({ paths, watch }: { paths?: { when: string }[]; watch?: OutlookEvent["watch"] }) {
  return (
    <section aria-label="결과에 따라, Premium에서 볼 수 있어요" className="mt-4">
      <div className="rounded-[20px] bg-snow px-[18px] pb-1.5 pt-4">
        <Head watch={watch} />
        {paths?.length ? (
          <dl className="mt-1">
            {paths.map((p) => (
              <div key={p.when} className="border-t border-line py-3.5 first:border-t-0">
                <dt className="text-[16px] font-extrabold leading-snug tracking-[-0.035em]">{p.when}</dt>
                <dd aria-hidden="true" className="mt-2.5 flex flex-col gap-2">
                  <span className="block h-[11px] w-full rounded-full bg-line" />
                  <span className="block h-[11px] w-3/5 rounded-full bg-line" />
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <span aria-hidden="true" className="flex flex-col gap-2 pb-3.5 pt-3">
            <span className="block h-[11px] w-full rounded-full bg-line" />
            <span className="block h-[11px] w-3/5 rounded-full bg-line" />
          </span>
        )}
      </div>
      <p className="mt-2.5 px-1 text-[13px] font-bold">결과에 따라 어떻게 되는지는 Premium에서 봐요</p>
    </section>
  );
}

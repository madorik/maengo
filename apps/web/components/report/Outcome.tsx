import type { OutlookEvent, OutlookMove, OutlookPath } from "@maengo/core/outlook";

// 이번 주 일정의 '결과에 따라' 칸(2026-11-29 사용자: '결과에 따라' 정보가 더 유의미하니 효용감과 놀람을 주는 UX로, '오 이런 것도 알려 주네?' 느낌).
// 예전엔 회색 상자에 두 갈래를 이은 글 한 덩어리였다. 이제 갈래 둘을 나무 가지처럼 나눠 놓고, 갈래마다
// 조건(예상보다 강하면) → 무엇이 오르내리는지 칩(원·달러 환율 ▲, 미국 기술주 ▼) → 왜 그런지 한 줄. 머리 오른쪽엔 이 일정에서 볼 숫자 하나.
// 칩 색은 국내 시세 표기 관례대로 오름 빨강·내림 파랑(좋고 나쁨이 아니라 방향만). Free는 OutcomeLocked(조건만 보이고 칩·이유는 비어 있다, 서버도 보내지 않는다)

/** 갈래가 나뉘는 모양(머리 아이콘) */
function ForkMark() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4 shrink-0 text-mango-deep">
      <path d="M8 1.5v5M8 6.5 3.5 11v3.5M8 6.5l4.5 4.5v3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Arrow({ dir }: { dir: OutlookMove["dir"] }) {
  return (
    <svg viewBox="0 0 10 10" aria-hidden="true" className="size-2.5 shrink-0">
      <path d={dir === "up" ? "M5 1.5 9 8.5H1z" : "M5 8.5 1 1.5h8z"} fill="currentColor" />
    </svg>
  );
}

function Head({ watch }: { watch?: OutlookEvent["watch"] }) {
  return (
    <div className="flex min-h-11 items-center gap-2 border-b border-line bg-snow pl-3 pr-4">
      <ForkMark />
      <p className="text-[13px] font-extrabold tracking-[-0.02em]">결과에 따라</p>
      {watch && (
        <p className="ml-auto min-w-0 truncate text-[12.5px] font-semibold text-sub">
          {watch.label} <span className="font-extrabold tabular-nums text-ink">{watch.value}</span>
        </p>
      )}
    </div>
  );
}

/** 가지: 머리 아이콘 아래에서 내려오는 세로줄과 조건으로 꺾이는 짧은 가로줄. 마지막 갈래는 세로줄이 조건 높이에서 끝난다 */
function Branch({ last, children }: { last: boolean; children: React.ReactNode }) {
  return (
    <li className="relative py-3.5 pl-9 pr-4">
      <span aria-hidden="true" className={`absolute left-[19.5px] top-0 w-px bg-line-dark ${last ? "h-[26px]" : "bottom-0"}`} />
      <span aria-hidden="true" className="absolute left-[19.5px] top-[25.5px] h-px w-[11px] bg-line-dark" />
      {children}
    </li>
  );
}

function When({ text }: { text: string }) {
  return <p className="text-[15.5px] font-extrabold leading-snug tracking-[-0.03em]">{text}</p>;
}

function MoveChip({ move }: { move: OutlookMove }) {
  const up = move.dir === "up";
  return (
    <li className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13.5px] font-bold ${up ? "bg-watch-tint text-watch" : "bg-plus-tint text-plus"}`}>
      {move.what}
      <Arrow dir={move.dir} />
      <span className="sr-only">{up ? " 오름" : " 내림"}</span>
    </li>
  );
}

/** Premium: 두 갈래. 갈래가 없는 예전 정리는 글(detail) 그대로 */
export function Outcome({ paths, watch, detail }: { paths?: OutlookPath[]; watch?: OutlookEvent["watch"]; detail: string }) {
  if (!paths?.length && !detail) return null;
  return (
    <section aria-label="결과에 따라" className="mt-3.5 overflow-hidden rounded-[18px] border border-line">
      <Head watch={watch} />
      {paths?.length ? (
        <ul>
          {paths.map((p, i) => (
            <Branch key={p.when} last={i === paths.length - 1}>
              <When text={p.when} />
              <ul aria-label={`${p.when} 움직이는 것`} className="mt-2 flex flex-wrap gap-1.5">
                {p.moves.map((m) => (
                  <MoveChip key={m.what} move={m} />
                ))}
              </ul>
              <p className="mt-2 text-[14px] font-medium leading-[1.6] text-ink/75 text-pretty">{p.why}</p>
            </Branch>
          ))}
        </ul>
      ) : (
        <p className="px-4 py-3.5 text-[15px] font-medium leading-[1.7] text-pretty">{detail}</p>
      )}
    </section>
  );
}

/** 빈 칩(글자 없음) 폭: 칩마다 조금씩 다르게 */
const GHOST_W = ["w-[72px]", "w-[58px]", "w-[66px]"];

/**
 * Free: 조건은 보이고 무엇이 오르내리는지·왜는 빈 칩과 빈 줄(서버가 보내지 않는다). 아래에 Premium 안내.
 * 갈래가 없는 예전 정리면 빈 줄 세 개만
 */
export function OutcomeLocked({ paths, watch }: { paths?: { when: string; moves: number }[]; watch?: OutlookEvent["watch"] }) {
  return (
    <section aria-label="결과에 따라, Premium에서 볼 수 있어요" className="mt-3.5 overflow-hidden rounded-[18px] border border-line">
      <Head watch={watch} />
      {paths?.length ? (
        <ul>
          {paths.map((p, i) => (
            <Branch key={p.when} last={i === paths.length - 1}>
              <When text={p.when} />
              <span aria-hidden="true" className="mt-2 flex flex-wrap gap-1.5">
                {Array.from({ length: Math.max(1, p.moves) }, (_, k) => (
                  <span key={k} className={`inline-flex h-8 items-center gap-1.5 rounded-full bg-snow px-3 ${GHOST_W[k % GHOST_W.length]}`}>
                    <span className="h-2.5 flex-1 rounded-full bg-line" />
                    <span className="size-2.5 rounded-full bg-line" />
                  </span>
                ))}
              </span>
              <span aria-hidden="true" className="mt-2.5 block h-3 w-4/5 rounded-full bg-line" />
            </Branch>
          ))}
        </ul>
      ) : (
        <span aria-hidden="true" className="flex flex-col gap-2 px-4 py-3.5">
          <span className="block h-3 w-full rounded-full bg-line" />
          <span className="block h-3 w-11/12 rounded-full bg-line" />
          <span className="block h-3 w-3/5 rounded-full bg-line" />
        </span>
      )}
      <p className="border-t border-line px-4 py-3 text-[13px] font-bold">무엇이 오르고 내리는지, 왜 그런지는 Premium에서 봐요</p>
    </section>
  );
}

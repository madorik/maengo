// 앵커 브리핑 원고 문단의 시작 시각 어림(2026-12-06 플레이어 '앵커 브리핑' 탭: 지금 읽는 문단 표시·이전·다음 이슈).
// 음성이 파일 하나라 문단 경계를 모른다: 글자 수에 비례해 나누고, 문단 사이 쉼을 글자 PAUSE_CHARS개로 친다(몇 초 어긋날 수 있다)

/** 문단 사이 쉼(글자 수로 친 값) */
const PAUSE_CHARS = 8;

/** 문단마다 시작 시각(ms). 길이를 모르면(0) 모두 0 */
export function paraStarts(paragraphs: readonly string[], durMs: number): number[] {
  const weights = paragraphs.map((p) => p.length + PAUSE_CHARS);
  const total = weights.reduce((a, b) => a + b, 0);
  if (!durMs || !total) return paragraphs.map(() => 0);
  let acc = 0;
  return weights.map((w) => {
    const at = Math.round((acc / total) * durMs);
    acc += w;
    return at;
  });
}

/** 이 시각에 읽고 있는 문단 번호(시작 시각이 같으면 앞 문단: 길이를 모를 때는 첫 문단) */
export function paraAt(starts: readonly number[], posMs: number): number {
  let i = 0;
  for (let k = 1; k < starts.length; k++) if (starts[k]! <= posMs && starts[k]! > starts[k - 1]!) i = k;
  return i;
}

/**
 * 지금 자리를 25% 단위로 내림(0·25·50·75). 끝(100)은 다 들었을 때(ended) 따로 남긴다. 길이를 모르면 0.
 * 앵커 브리핑을 어디까지 들었는지 남길 때(app/api/anchor/heard, 2026-12-12 듣기·읽기 점검)
 */
export function listenStep(sec: number, durSec: number): 0 | 25 | 50 | 75 {
  if (!Number.isFinite(durSec) || durSec <= 0 || !(sec > 0)) return 0;
  return (Math.min(3, Math.floor((sec / durSec) * 4)) * 25) as 0 | 25 | 50 | 75;
}

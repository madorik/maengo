import type { ScriptLine } from '../types';
import { josa } from '../util/josa';
import { hapsyo } from './hapsyo';
import type { ScriptInput } from './types';

// 듣기 대본(아나운서). LLM 없이 요약 본문을 그대로 읽고 앞뒤에 짧은 연결 문장만 붙인다(대본 호출 비용 0).
// 순서 문장("세 번째 소식")은 넣지 않는다. 관심사도 읽지 않아서 같은 소식이면 누가 듣든 대본이 같고 음성을 목소리별로 한 번만 만든다.

export function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.?!])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function withPeriod(s: string): string {
  return /[.?!]$/.test(s) ? s : `${s}.`;
}

/** 본문을 문장 단위 줄로 나누고, 각 줄에 문단 번호를 단다 */
function bodyLines(body: string[]): ScriptLine[] {
  return body.flatMap((p, para) => splitSentences(p).map((text) => ({ text, para })));
}

/**
 * 마지막 줄: '정리하면, (제목)이라는 소식이었습니다.' 제목 끝 문장부호는 떼고 받침에 맞춰 '이라는·라는'.
 * 관심사별 why는 읽지 않는다(2026-10-25 사용자 결정). 그래서 같은 소식·목소리면 관심사가 달라도 음성이 같다
 */
export function closingLine(title: string): string {
  const t = title.trim().replace(/[\s.…!?,'"“”‘’]+$/u, '');
  return `정리하면, ${josa(t, '이라는', '라는')} 소식이었습니다.`;
}

/** 띄어쓰기를 뺀 글의 두 글자씩 조각 */
const bigrams = (s: string) => {
  const t = s.replace(/[\s.,…!?'"“”‘’·]/g, '');
  const out = new Set<string>();
  for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2));
  return out;
};

/** 첫 문장이 제목을 거의 그대로 담았는지(제목 두 글자 조각의 70% 넘게가 첫 문장에 있다) */
export function repeatsTitle(title: string, first: string | undefined): boolean {
  if (!first) return false;
  const t = bigrams(title);
  if (t.size < 4) return false;
  const f = bigrams(first);
  let hit = 0;
  for (const b of t) if (f.has(b)) hit++;
  return hit / t.size >= 0.7;
}

/**
 * 제목, 본문(문장마다 한 줄). 2026-12-04 사용자 결정으로 마무리 줄('정리하면, (제목)이라는 소식이었습니다', 2026-10-25)을 뺐다:
 * 소식당 6초, 10개면 1분 45초였고 첫 문장이 제목과 거의 같은 소식(26%)은 같은 말을 세 번 들었다. 첫 문장이 제목을 거의 그대로 담았으면 제목 줄도 읽지 않는다
 */
export function templateScript(input: ScriptInput): ScriptLine[] {
  const body = bodyLines(input.body);
  const lines = repeatsTitle(input.title, body[0]?.text) ? body : [{ text: withPeriod(input.title) }, ...body];
  // 말투는 앵커 브리핑처럼 합쇼체(2026-12-07 사용자 '뉴스 읽어주는것도 지금 브리핑 말투처럼 다 바꿔'). 화면의 요약 글은 해요체 그대로, 듣기 대본 줄만
  return lines.map((l) => ({ ...l, text: hapsyo(l.text) }));
}

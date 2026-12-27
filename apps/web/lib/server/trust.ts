import 'server-only';
import { OPENAI_MODELS } from '@maengo/core/ai';
import { runTrust, TRUST_SCHEMA, TRUST_SYSTEM, type Trust, type TrustItem } from '@maengo/core/trust';
import { openAiKey, openaiJson } from './openai';

// 내부 신뢰 점수의 AI 부분(2026-12-27, 까닭과 규칙은 @maengo/core/trust). 브리핑 이슈 글은 재검토와 나란히(첫 알림이 늦어지지 않게),
// 앵커 원고는 재검토 다음에 한 번 부른다. 한 번 약 5초, 의심된 문장이 있으면 3초쯤 더 걸린다. 못 재면 글은 그대로 두고 까닭만 남긴다

/** 두 번 다 합쳐 기다리는 최대 시간 */
const TRUST_MS = 20_000;

export type TrustAsk = (req: { system: string; user: string; schema: typeof TRUST_SCHEMA }) => Promise<unknown>;

const defaultAsk: TrustAsk = (req) => {
  const apiKey = openAiKey();
  if (!apiKey) return Promise.reject(new Error('OpenAI 키 없음'));
  return openaiJson<unknown>({ apiKey, model: OPENAI_MODELS.insight, kind: 'trust', system: req.system, user: req.user, schema: req.schema, name: 'trust', timeoutMs: TRUST_MS, effort: 'low' });
};

/** 문장마다 자료에 근거가 있는지 재고, 의심된 문장만 한 번 더 확인한다(@maengo/core/trust runTrust). 던지지 않는다 */
export async function measureTrust(items: readonly TrustItem[], source: string, day: string, ask: TrustAsk = defaultAsk): Promise<Trust> {
  const until = Date.now() + TRUST_MS;
  return runTrust(items, source, day, async (user) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        ask({ system: TRUST_SYSTEM, user, schema: TRUST_SCHEMA }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error(`근거 확인 시간 초과 ${TRUST_MS}ms`)), Math.max(0, until - Date.now()));
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  });
}

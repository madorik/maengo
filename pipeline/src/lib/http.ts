import { BlockedAddressError, safeGet } from './safe-http';

// 봇임을 밝히는 UA. 봇을 막는 사이트는 우회하지 않고 출처에서 뺀다.
export const USER_AGENT = 'Mozilla/5.0 (compatible; MaengoBot/0.1; +https://github.com/madorik/maengo)';

/**
 * 'Mozilla/5.0'을 뺀, 봇 이름만 쓴 UA. Vercel 보안 검문을 켠 사이트는 'Mozilla/5.0'으로 시작하는 요청을 브라우저로 보고
 * 자바스크립트 확인 화면을 429로 준다(응답 머리 x-vercel-mitigated: challenge). 봇 이름만 쓰면 브라우저가 아니라고 그대로 밝힌 것이라 통과한다.
 * CoinDesk가 2026-12-07 오후부터 그래서 수집이 날마다 'HTTP 429'로 실패했다(robots.txt는 RSS를 막지 않는다).
 * 더 그대로 밝히는 것이라 우회가 아니다. 요청이 잦아 막은 것(deny)이나 봇을 막은 것(403 등)엔 쓰지 않는다
 */
export const PLAIN_BOT_UA = 'MaengoBot/0.1';

/** 이 실행 안에서 브라우저 확인을 받은 호스트. 다음 요청부터는 처음부터 PLAIN_BOT_UA로 간다(같은 사이트 기사 본문 등) */
const plainHosts = new Set<string>();

/** Vercel 보안 검문이 브라우저 확인을 요구한 응답인지(요청 과다로 막은 deny와 다르다). safeGet이 던진 오류를 본다 */
export function isBrowserChallenge(e: unknown): boolean {
  const err = e as { status?: number; headers?: Record<string, string | string[] | undefined> } | null;
  return err?.status === 429 && err.headers?.['x-vercel-mitigated'] === 'challenge';
}

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * 바깥 주소의 본문. 사설·내부 주소로는 가지 않는다(safe-http). 막힌 주소는 다시 해 보지 않는다.
 * 브라우저 확인(isBrowserChallenge)을 받으면 봇 이름만으로 곧바로 한 번 더 한다(attempts에 더해서)
 */
export async function fetchText(url: string, { timeoutMs = 20_000, attempts = 1, maxBytes = 3_000_000, httpsOnly = false } = {}): Promise<string> {
  const host = hostOf(url);
  let plain = plainHosts.has(host);
  let tries = attempts;
  let last: unknown;
  for (let i = 1; i <= tries; i++) {
    try {
      const { text } = await safeGet(url, {
        headers: { 'user-agent': plain ? PLAIN_BOT_UA : USER_AGENT, accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' },
        timeoutMs,
        maxBytes,
        httpsOnly,
      });
      return text;
    } catch (e) {
      if (e instanceof BlockedAddressError) throw e;
      last = e;
      if (!plain && isBrowserChallenge(e)) {
        plain = true;
        if (host) plainHosts.add(host);
        tries++;
        continue;
      }
      if (i < tries) await sleep(1500 * i);
    }
  }
  throw last;
}

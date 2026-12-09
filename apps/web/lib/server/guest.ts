import 'server-only';
import { createHash } from 'node:crypto';
import type { NextRequest } from 'next/server';

// 로그인 전 사람 세기에 같이 쓰는 것: 방문(app/api/visit)과 앱 받기(app/go/app, 2026-12-09).
// 사람 값은 그날·종류마다 비밀값과 함께 바꾼 값이라 원래 값(IP 포함)은 남지 않고, 날이 바뀌면 같은 사람도 다른 값이 된다.

/** 검색 로봇·링크 미리보기·스크립트(세지 않는다) */
export const BOT_UA = /bot|crawl|spider|slurp|scrap|preview|headless|lighthouse|pagespeed|facebookexternalhit|curl|wget|python|axios|node-fetch|go-http/i;

export function clientIp(request: NextRequest): string {
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown';
}

/** 그날만 쓰는 사람 값(32자). kind가 다르면 같은 사람도 다른 값 */
export function dailyVisitor(kind: 'visit' | 'app', date: string, who: string): string {
  return createHash('sha256').update(`${process.env.SESSION_SECRET ?? 'maengo'}:${kind}:${date}:${who}`).digest('hex').slice(0, 32);
}

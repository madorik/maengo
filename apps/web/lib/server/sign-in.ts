import 'server-only';
import { cookies, headers } from 'next/headers';
import type { NextResponse } from 'next/server';
import { isMobileWebUa, isPcBrowser, LOGIN_APP_PROMPT } from '../app-install';
import { db } from './db';
import { startWithFocus } from './onboarding';
import { redirectInApp } from './redirect';
import { AFTER_LOGIN_COOKIE, SESSION_COOKIE, SIGNED_IN_HINT } from '../session-cookie';
import { AUTH_EVENT_COOKIE } from '../analytics';
import { supabaseAuth } from '../supabase/server';

/**
 * 로그인이 끝난 뒤: 데모 세션을 지우고 로그인 힌트를 남긴 다음, 처음이면 경제·부동산으로 바로 시작시키고(2026-11-29 온보딩 화면을 뺐다, lib/server/onboarding.ts)
 * 오늘 피드로 보낸다. 둘러보기에서 'Premium 무료 체험하기'를 누르고 왔으면 오늘 대신 요금제로
 */
export async function afterSignIn(userId: string, provider: string): Promise<NextResponse> {
  return redirectInApp(await finishSignIn(userId, provider));
}

/** afterSignIn에서 넘겨주기만 뺀 것: 쿠키·처음 시작을 마치고 갈 앱 경로(basePath 없이)를 돌려준다. 앱 안 애플 로그인(app/api/auth/apple)이 JSON으로 넘긴다 */
export async function finishSignIn(userId: string, provider: string): Promise<string> {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  jar.set(SIGNED_IN_HINT, '1', { path: '/', sameSite: 'lax', maxAge: 60 * 60 * 24 * 30 });
  const { data: profile } = await db.from('profiles').select('onboarded_at').eq('id', userId).maybeSingle();
  const first = !profile?.onboarded_at;
  if (first) await startWithFocus(userId);
  // 가입·로그인 완료를 GA4로(2026-12-08). 다음에 여는 화면이 읽고 지운다(components/SignInEvent.tsx). 화면이 못 읽으면 10분 뒤 사라진다
  jar.set(AUTH_EVENT_COOKIE, `${first ? 'sign_up' : 'login'}:${provider === 'apple' ? 'apple' : 'google'}`, { path: '/', sameSite: 'lax', maxAge: 600 });
  return landingPath(first);
}

/**
 * 로그인(또는 처음 시작) 뒤 갈 곳. 체험을 누르고 왔으면 요금제(체험 안내), PC 브라우저로 처음 가입했거나 체험을 누르고 왔으면 앱 받기
 * (2026-11-23 사용자 '가입 완료하면 앱 다운로드 페이지로, 모바일이 아닌 경우'). 그 밖의 PC 회원은 /today로 보내면 proxy.ts가 앱 받기로 돌린다(관리자는 그대로)
 */
export async function landingPath(first: boolean): Promise<string> {
  const intent = await takeAfterLogin();
  const trial = intent === 'trial';
  const ua = (await headers()).get('user-agent');
  if ((first || trial) && isPcBrowser(ua)) return `/get-app?from=${trial ? 'trial' : intent === 'alert' ? 'alert' : 'signup'}`;
  if (trial) return TRIAL_PATH;
  // 가입 페이지에서 '네, 알려주세요'로 처음 가입했으면 알림을 받을 앱부터(2026-12-29, app/join). 앱 받기 화면에 '오늘 브리핑 먼저 보기'가 있다
  if (first && intent === 'alert' && isMobileWebUa(ua)) return '/get-app?from=alert';
  // 휴대폰 웹에서 로그인했으면 오늘 화면에서 '앱으로 보기'를 한 번 묻는다(2026-12-01 사용자, components/app-install/WebAppNudges.tsx)
  return isMobileWebUa(ua) ? `/today?${LOGIN_APP_PROMPT}=1` : '/today';
}

/** 요금제에서 체험 안내 팝업을 바로 띄우는 주소(PremiumBuy autoTrial) */
export const TRIAL_PATH = '/premium?trial=1';

/** 로그인 앞에 무엇을 누르고 왔는지('Premium 무료 체험하기' trial, 가입 페이지의 '네, 알려주세요' alert). 읽으면 표시를 지운다(한 번만 쓴다) */
async function takeAfterLogin(): Promise<'trial' | 'alert' | null> {
  const jar = await cookies();
  const v = jar.get(AFTER_LOGIN_COOKIE)?.value;
  if (v !== 'trial' && v !== 'alert') return null;
  jar.delete(AFTER_LOGIN_COOKIE);
  return v;
}

/** 구글 ID 토큰으로 Supabase 세션을 만든다(lib/server/google-login.ts). 처음이면 Supabase 트리거가 프로필을 만든다 */
export async function signInWithGoogleIdToken(idToken: string): Promise<NextResponse> {
  const supabase = await supabaseAuth();
  const { data, error } = await supabase.auth.signInWithIdToken({ provider: 'google', token: idToken });
  if (error || !data.user) {
    console.error('[auth] 구글 ID 토큰 로그인 실패', error?.message);
    return redirectInApp('/login?error=oauth');
  }
  return afterSignIn(data.user.id, 'google');
}

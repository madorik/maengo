import { startWithFocus } from "@/lib/server/onboarding";
import { redirectInApp } from "@/lib/server/redirect";
import { currentProfile } from "@/lib/server/session";
import { landingPath } from "@/lib/server/sign-in";

// 예전 온보딩 주소(2026-11-29 관심사 고르기 화면을 뺐다, 사용자: '화면 없이 바로 오늘로'). 로그인은 처음이면 바로 시작시키지만(lib/server/sign-in.ts),
// 온보딩을 안 마친 채 남은 회원(requireOnboarded가 여기로 보낸다)과 앱의 옛 시작 주소를 위해 남긴다: 경제·부동산으로 시작시키고 오늘(또는 체험 안내·앱 받기)로 보낸다
export async function GET() {
  const profile = await currentProfile();
  if (!profile) return redirectInApp("/login");
  if (!profile.onboarded) await startWithFocus(profile.id);
  return redirectInApp(await landingPath(!profile.onboarded));
}

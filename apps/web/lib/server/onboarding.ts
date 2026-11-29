import 'server-only';
import { FOCUS_SECTIONS, SECTION_IDS } from '@maengo/core/sections';
import { db, must } from './db';

// 온보딩 없이 시작(2026-11-29 사용자: '온보딩에서 관심사 고르는 거 빼자. 경제 쪽만 할 거잖아. 부동산도 하자', 첫 화면은 '화면 없이 바로 오늘로').
// 처음 로그인하면(lib/server/sign-in.ts afterSignIn, 예전 주소 /onboarding도 app/onboarding/route.ts) 분야 비중을 맹고가 다루는 분야(FOCUS_SECTIONS: 경제·부동산)만 1로 넣고
// 온보딩을 마친 것으로 표시한다. 다른 분야 줄은 두지 않는다(비중이 없으면 그 분야 소식은 고르지 않는다, rankFeed).
// 알림은 켜지 않는다(예전엔 온보딩의 '시작하기'를 누를 때 권한을 물었다. 이제는 설정에서 켠다). 맞춤 정보도 넣지 않는다(소식을 읽는 자리에서 가끔 묻는다)

/** 처음 온 회원을 경제·부동산으로 시작시킨다. 이미 온보딩을 마친 회원이면 아무것도 하지 않는다 */
export async function startWithFocus(userId: string): Promise<void> {
  const others = SECTION_IDS.filter((id) => !FOCUS_SECTIONS.includes(id));
  must(await db.from('user_topics').delete().eq('user_id', userId).in('topic_id', others), 'user_topics other sections');
  must(
    await db.from('user_topics').upsert(
      FOCUS_SECTIONS.map((topic_id) => ({ user_id: userId, topic_id, weight: 1, source: 'onboarding' })),
      { onConflict: 'user_id,topic_id' },
    ),
    'user_topics focus',
  );
  must(await db.from('profiles').update({ onboarded_at: new Date().toISOString() }).eq('id', userId).is('onboarded_at', null), 'profiles onboarded');
}

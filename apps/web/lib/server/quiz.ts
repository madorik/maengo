import 'server-only';
import { kstDate } from '@maengo/core/kst';
import type { Outlook } from '@maengo/core/outlook';
import { quizAnswer, quizOpen, type QuizPick } from '@maengo/core/quiz';
import { db } from './db';
import type { Profile } from './profile';
import { outlookOf } from './report';

// 결과 맞히기 O/X(2026-12-02 사용자). 규칙은 packages/core/src/quiz.ts, 질문은 파이프라인 report_deep이 딥리서치 뒤에 붙인다.
// 고른 것은 quiz_picks. 결과가 나오면 맞혔는지만 보인다(2026-12-25 능력치를 없애 예지력 점수도 뺐다).

export type QuizView = {
  q: string;
  pick: QuizPick | null;
  /** 아직 고를 수 있는지(일정 날 전, 결과 전) */
  open: boolean;
  /** 결과로 본 답. 결과 전이면 null, 어느 갈래도 아니면 'none' */
  answer: QuizPick | 'none' | null;
};

/** 이번 주 리포트 일정마다 맞히기(질문이 있는 일정만, 키는 events 차례 번호) */
export async function quizViews(userId: string, start: string, outlook: Outlook): Promise<Record<number, QuizView>> {
  const keys = Object.keys(outlook.quiz ?? {});
  if (!keys.length) return {};
  const picks = await db.from('quiz_picks').select('event_idx,pick').eq('user_id', userId).eq('start_date', start);
  if (picks.error) console.error('[quiz] 고른 것 읽기', picks.error.message);
  const pickOf = new Map(((picks.data ?? []) as { event_idx: number; pick: QuizPick }[]).map((p) => [p.event_idx, p.pick]));
  const today = kstDate();
  const out: Record<number, QuizView> = {};
  for (const key of keys) {
    const k = Number(key);
    const e = outlook.events[k];
    if (!e) continue;
    const result = outlook.results?.[key];
    out[k] = {
      q: outlook.quiz![key]!.q,
      pick: pickOf.get(k) ?? null,
      open: quizOpen(e.date, today, result),
      answer: result ? (quizAnswer(result) ?? 'none') : null,
    };
  }
  return out;
}

/** 고르기(바꾸기). 일정 날이 되었거나 결과가 나왔으면 closed */
export async function pickQuiz(profile: Profile, start: string, k: number, pick: QuizPick): Promise<'ok' | 'closed' | 'not_found'> {
  const outlook = await outlookOf(start);
  const e = outlook?.events[k];
  if (!outlook || !e || !outlook.quiz?.[String(k)]) return 'not_found';
  if (!quizOpen(e.date, kstDate(), outlook.results?.[String(k)])) return 'closed';
  const { error } = await db.from('quiz_picks').upsert({ user_id: profile.id, start_date: start, event_idx: k, pick }, { onConflict: 'user_id,start_date,event_idx' });
  if (error) throw new Error(`quiz_picks: ${error.message}`);
  return 'ok';
}

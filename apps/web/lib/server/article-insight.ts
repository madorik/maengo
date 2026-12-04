import 'server-only';
import { kstDate } from '@maengo/core/kst';
import type { FeedItem } from '../types';
import type { BriefingInsight, InsightTone } from './briefing-insight';
import { db } from './db';

/**
 * 글 화면(기사 G, 2026-12-05 사용자 '기사 g는 구현 시작해')에 붙는 이슈 분석 조각.
 * 이 소식이 들어간 그날 그 브리핑의 인사이트(briefing_insights, 이미 만든 것만 읽는다)에서 이 소식이 든 흐름을 찾아
 * 숫자로 보면·나에게 주는 영향·이어서 볼 일정을 꺼낸다. 흐름에 없는 소식이거나 인사이트가 없으면 null(글 화면은 그 묶음을 비운다).
 * 여기서 인사이트를 새로 만들지 않는다(AI 비용, 오늘 화면이 만든다)
 */
export type ArticleInsight = {
  /** 흐름 이름(숫자 줄 왼쪽) */
  title: string;
  /** 칸의 큰 숫자와 읽는 법 */
  figure?: { value: string; label: string; note: string };
  /** 수치로 보면의 둘째 숫자(큰 숫자와 다른 것 하나) */
  number?: { label: string; value: string; note: string };
  /** 나에게 주는 영향: 맞춤 체크 → 흐름의 영향 → 반대 신호, 셋까지 */
  impacts: { tone: InsightTone; text: string; sub?: string }[];
  /** 이어서 볼 일정: 오늘 이후 날짜가 있는 확인거리 먼저, 둘까지(date가 비면 날짜 미정) */
  watch: { text: string; date: string }[];
};

export async function articleInsight(
  userId: string,
  item: Pick<FeedItem, 'clusterId' | 'feedDate' | 'slot'>,
  personal: boolean,
): Promise<ArticleInsight | null> {
  const { data, error } = await db
    .from('briefing_insights')
    .select('data')
    .eq('user_id', userId)
    .eq('date', item.feedDate)
    .eq('slot', item.slot ?? 'am')
    .maybeSingle();
  if (error) {
    console.error('[article-insight] 읽기 실패', error.message);
    return null;
  }
  const insight = (data as { data: BriefingInsight } | null)?.data;
  const flow = insight?.flows?.find((f) => f.ids?.includes(item.clusterId));
  if (!insight || !flow) return null;

  const impacts: ArticleInsight['impacts'] = [];
  // 맞춤 정보를 껐으면 회원 사정으로 만든 맞춤 체크는 보이지 않는다(오늘 화면 IssueSheet와 같다)
  const mine = personal ? insight.personal?.find((x) => flow.ids.includes(x.id)) : undefined;
  if (mine) impacts.push({ tone: mine.tone ?? 'watch', text: mine.title, sub: mine.text });
  if (flow.effect) impacts.push({ tone: flow.tone ?? 'watch', text: flow.effect });
  if (flow.counter) impacts.push({ tone: 'watch', text: flow.counter });

  const today = kstDate();
  const watch = (flow.watch ?? [])
    .map((text, k) => ({ text, date: flow.watchDates?.[k] ?? '' }))
    .filter((w) => w.text && (!w.date || w.date >= today))
    .sort((a, b) => (a.date ? 0 : 1) - (b.date ? 0 : 1) || a.date.localeCompare(b.date))
    .slice(0, 2);

  const figure = flow.figure?.value ? { value: flow.figure.value, label: flow.figure.label, note: flow.figureNote ?? '' } : undefined;
  const number = flow.numbers?.find((n) => n.value && n.value !== figure?.value);
  return { title: flow.title, figure, number, impacts: impacts.slice(0, 3), watch };
}

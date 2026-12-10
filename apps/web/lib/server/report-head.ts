import 'server-only';
import { addDays } from '@maengo/core/kst';
import type { Outlook } from '@maengo/core/outlook';
import { headCandidates, pickReportHead, type HeadCand, type ReportHead } from '../report-view';
import { db } from './db';
import { storyPhotos } from './feed';

/** 사진을 받아 볼 후보 수(차례가 앞선 것부터) */
const PHOTO_TRY = 12;

/**
 * 이번 주 리포트 맨 위 제목 뒤에 깔 기사 사진(2026-12-10 사용자 '상단 메인 타이틀에 어울리는 이미지도 해당 관련 기사 이미지로 보여줘').
 * 후보는 그 주(금요일 ~ 일요일) 요약 소식과 일정 근거 소식(지난주), 고르기는 lib/report-view.ts headCandidates.
 * 소식은 14일 보관이라 지난 리포트는 사진 없이 보일 수 있다. 못 받으면 null(사진 없이 제목만)
 */
export async function reportHead(o: Pick<Outlook, 'start' | 'headline' | 'events' | 'items'>): Promise<ReportHead | null> {
  if (!o.headline || !o.events.length) return null;
  const { data, error } = await db
    .from('summaries')
    .select('cluster_id,title,created_at')
    .gte('created_at', `${addDays(o.start, -3)}T00:00:00+09:00`)
    .lt('created_at', `${addDays(o.start, 7)}T00:00:00+09:00`)
    .order('created_at', { ascending: false })
    .limit(600);
  if (error) throw new Error(`리포트 머리 사진 후보 읽기 실패: ${error.message}`);
  const week = (data ?? []) as { cluster_id: number; title: string; created_at: string }[];
  const cands: HeadCand[] = o.events.flatMap((e, k) => [
    ...week.map((s) => ({ k, id: s.cluster_id, title: s.title, week: true, at: s.created_at })),
    ...e.ids.map((id) => ({ k, id, title: o.items[String(id)]?.title ?? '' })),
  ]);
  const ranked = headCandidates(o.headline, o.events, cands).slice(0, PHOTO_TRY);
  if (!ranked.length) return null;
  return pickReportHead(ranked, await storyPhotos([...new Set(ranked.map((c) => c.id))]));
}

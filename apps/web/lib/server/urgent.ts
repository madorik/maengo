import 'server-only';
import { BRIEFING_TIMES, kstDate } from '@maengo/core/kst';
import type { Voice } from '@maengo/core/types';
import { URGENT_VERSION, urgentPreviewSpeech, type UrgentAnchor } from '@maengo/core/urgent';
import { anchorAudioObject } from './anchor';
import { db } from './db';

// 1분 긴급 브리핑(2026-12-09, core/urgent.ts). 원고는 파이프라인이 장중 급변을 찾았을 때 써서 그날 급변 줄(breaking_alerts.anchor)에 둔다(pipeline/src/breaking.ts).
// 음성은 앵커 브리핑과 같은 목소리·말투(anchorAudioObject: Premium 목소리 + 앵커 말투, 원고·목소리 해시로 한 번만). Premium은 전부, Free는 무슨 일까지와 끝 한 마디(왜는 Premium만, 2026-12-12).
// 원고를 저장하면 스케줄러가 여·남 목소리로 미리 만들고(prewarmUrgent) 알림을 보낸다. 못 만들었으면 누를 때 만든다.

export interface UrgentAlert {
  date: string;
  /** 통신사 제목(알림 제목과 같다) */
  title: string;
  outlet: string | null;
  anchor: UrgentAnchor;
  /** 그날 보낸 가장 센 단계(core/urgent.ts urgentLevel). 번지면 줄의 제목·원고가 새것으로 바뀐다(2026-12-25) */
  level: number;
}

/** 그날 1분 긴급 브리핑(원고가 있을 때만). 표에 칸이 없으면(마이그레이션 전) null */
export async function readUrgent(date: string): Promise<UrgentAlert | null> {
  // level 칸은 마이그레이션 20261225190000 뒤에만 있어 칸을 고르지 않는다
  const { data, error } = await db.from('breaking_alerts').select('*').eq('date', date).maybeSingle();
  if (error) {
    console.warn('[urgent] 읽기 실패', error.message);
    return null;
  }
  const row = data as { date: string; title: string; outlet: string | null; anchor: UrgentAnchor | null; level?: number | null } | null;
  const a = row?.anchor;
  if (!row || !a || a.v !== URGENT_VERSION || !Array.isArray(a.paragraphs) || !a.paragraphs.length) return null;
  return { date: row.date, title: row.title, outlet: row.outlet, anchor: a, level: Number(row.level) || 1 };
}

/** 듣는 글: Premium은 원고 전부, Free는 원인 문장 앞까지와 끝 한 마디('왜 그런지는 프리미엄에서 들으실 수 있습니다.', core/urgent.ts urgentFreePart) */
export const urgentSpeech = (anchor: UrgentAnchor, preview: boolean) => (preview ? urgentPreviewSpeech(anchor.paragraphs, anchor.why) : anchor.paragraphs);

/** 음성 파일의 저장소 키. 없으면 만든다(수십 초). userId는 새로 만든 음성 기록(미리 만들기는 null) */
export function urgentAudio(anchor: UrgentAnchor, voice: Voice, preview: boolean, userId: string | null): Promise<string> {
  return anchorAudioObject(urgentSpeech(anchor, preview), voice, userId);
}

/** 원고를 저장한 뒤(스케줄러): 여·남 목소리로 전부와 미리 듣기를 만든다. Premium 것을 먼저 */
export async function prewarmUrgent(anchor: UrgentAnchor): Promise<void> {
  const voices: Voice[] = ['f', 'm'];
  await Promise.all(voices.map((v) => urgentAudio(anchor, v, false, null)));
  await Promise.all(voices.map((v) => urgentAudio(anchor, v, true, null)));
}

/** 오늘 화면에 저절로 띄울 날(토스트, d=now): 퇴근길 브리핑이 열리기 전(17:10 KST)이면 오늘. 그 뒤엔 퇴근길 브리핑이 이어 다룬다 */
export function urgentDateNow(now = new Date()): string | null {
  const date = kstDate(now);
  const [h, m] = BRIEFING_TIMES.pm.split(':').map(Number);
  return now.getTime() < Date.parse(`${date}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+09:00`) ? date : null;
}

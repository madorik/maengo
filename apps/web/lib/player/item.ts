import type { Persona, Voice } from "@maengo/core/types";
import { withBase } from "@/lib/base-path";

export function itemQuery(clusterId: number, persona: Persona, voice: Voice): string {
  return `id=${clusterId}&persona=${persona}&voice=${voice}`;
}

/** 소식 하나짜리 음성 파일. 음성이 없으면 이 요청에서 그 소식 하나만 만든다 */
export function itemAudioUrl(query: string): string {
  return withBase(`/api/episode/item/audio?${query}`);
}

/**
 * 소식 하나짜리 음성을 미리 만들어 달라고 할 때(전체 듣기에서 다음 소식 하나만). 파일 주소는 주지 않고 204만 온다.
 * Free의 오늘 듣기 몫을 쓰지 않는다(몫은 실제로 들으려고 파일을 열 때 쓴다, 2026-11-09)
 */
export function itemWarmUrl(query: string): string {
  return withBase(`/api/episode/item/audio?${query}&warm=1`);
}

/** 소식 하나짜리 대본 시각표. 파일이 열린 뒤 부르면 실제 시각이 온다 */
export function itemInfoUrl(query: string): string {
  return withBase(`/api/episode/item?${query}`);
}

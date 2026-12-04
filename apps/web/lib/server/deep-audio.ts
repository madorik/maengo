import 'server-only';
import { createHash } from 'node:crypto';
import { PERSONA, SEGMENT_TAIL_MS, withTrailingSilence } from '@maengo/core/audio';
import type { OutlookDeep } from '@maengo/core/deep';
import type { Voice } from '@maengo/core/types';
import { basicTts, ttsEngineFor, type TtsEngine } from './ai';
import { audioStore } from './audio-store';
import { recordUse } from './limits';
import { encodeMp3 } from './mp3';

// 딥리서치 듣기(2026-12-01 사용자: 결제할 이유 2번 '딥리서치를 귀로', Premium). 딥리서치를 만들 때 써 둔 3분 대본(OutlookDeep.script)을
// 처음 듣는 Premium 회원이 누를 때 Premium 목소리로 한 번 합성해 저장소(audio/deep/<대본·목소리 해시>.mp3)에 두고, 그다음부터는 그 파일을 준다.
// 대본은 모두에게 같아서 목소리(여·남)마다 한 번씩만 만든다. 전날 밤 딥리서치를 다시 만들면 대본이 바뀌어 새 파일이 된다.

const VERSION = 1;
const g = globalThis as typeof globalThis & { __maengoDeepAudio?: Map<string, Promise<string>> };
const inflight = (g.__maengoDeepAudio ??= new Map());

function keyOf(script: readonly string[], voice: Voice, engine: TtsEngine): string {
  const hash = createHash('sha256')
    .update(JSON.stringify({ v: VERSION, script, voice, engine: engine.id, model: engine.model, voiceId: engine.voiceId(voice) ?? null, version: engine.version ?? null }))
    .digest('hex')
    .slice(0, 24);
  return `audio/deep/${hash}.mp3`;
}

async function synth(script: readonly string[], voice: Voice, engine: TtsEngine, key: string, userId: string | null): Promise<string> {
  const speech = await engine.client.speak({ model: engine.model, persona: PERSONA, voice, lines: script.map((text) => ({ text })) });
  if (speech.bitsPerSample !== 16) throw new Error('16비트 PCM만 MP3로 바꿀 수 있어요');
  const mp3 = encodeMp3(withTrailingSilence(speech.pcm, speech.sampleRate, 16, SEGMENT_TAIL_MS), speech.sampleRate);
  await audioStore.put(key, mp3, 'audio/mpeg');
  await recordUse(userId, 'voice');
  console.log(`[deep-audio] ${voice} ${engine.id} ${Math.round(mp3.length / 1024)}KB ${key}`);
  return key;
}

/**
 * 딥리서치 음성 파일의 저장소 키. 없으면 만든다(Premium 목소리, 실패하면 기본 목소리). 대본이 없으면 null.
 * 같은 파일을 동시에 두 번 만들지 않는다(같은 서버 안)
 */
export async function deepAudioObject(deep: Pick<OutlookDeep, 'script'>, voice: Voice, userId: string | null): Promise<string | null> {
  const script = deep.script;
  if (!script?.length) return null;
  const engine = await ttsEngineFor(true);
  const key = keyOf(script, voice, engine);
  if (await audioStore.exists(key)) return key;
  const running = inflight.get(key);
  if (running) return running;
  const job = (async () => {
    try {
      return await synth(script, voice, engine, key, userId);
    } catch (e) {
      if (engine === basicTts) throw e;
      // Premium 목소리가 실패하면 기본 목소리로(이미 있으면 그것을). 다음에 들을 때 Premium을 다시 해 본다
      console.warn(`[deep-audio] Premium 목소리 실패, 기본 목소리로: ${String((e as Error)?.message ?? e).slice(0, 160)}`);
      const basicKey = keyOf(script, voice, basicTts);
      return (await audioStore.exists(basicKey)) ? basicKey : synth(script, voice, basicTts, basicKey, userId);
    }
  })().finally(() => inflight.delete(key));
  inflight.set(key, job);
  return job;
}

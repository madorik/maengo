import 'server-only';
import { speechText } from '@maengo/core/ai';
import type { SpeakInput, SpeakOutput } from '@maengo/core/ai';
import { alignLines, insertSilence, parseWav, pauseCenterMs, trimSilence } from '@maengo/core/audio';
import type { Voice } from '@maengo/core/types';

// Google Cloud Text-to-Speech, Chirp 3: HD 한국어 목소리. 2026-10-10 Gemini TTS(무료 등급 하루 10번)에서 바꿨다.
// 과금은 글자 수(공백 포함, 한글도 1자). 매월 100만 자 무료, 그 뒤 100만 자당 $30. 요청 하나에 5,000바이트(한글 약 1,600자)까지.
// 같은 사람이 말하는 한 문단을 한 번에 만들어 이어 붙인다. 처음엔 줄(문장)마다 따로 만들었는데 문장마다 억양이 처음부터 다시 시작해
// 뚝뚝 끊겨 들렸다(2026-10-26). 문단 안 줄별 시각은 음성의 쉼으로 찾는다(core/audio/align.ts).
// Chirp는 요청마다 음성 앞뒤에 무음(0.2~0.4초)을 붙여서, 문단을 그대로 이어 붙이면 이음매마다 1초 가까이 비어 다시 끊겨 들렸다(2026-10-29).
// 그래서 앞뒤 무음을 조금만 남기고 잘라 낸 뒤 정한 쉼만 넣는다(문장 사이 쉼 0.2~0.4초와 비슷하게, 문단 사이는 조금 더).
// 2026-11-27 사용자 'free는 음성 듣기가 자연스럽지 않다': 문단마다 따로 만들면 제목·문단·마무리마다 억양이 다시 시작한다.
// 그래서 요청 한도 안에서 소식 하나를 한 번에 만든다(문단 사이는 줄바꿈, 문단 안 줄은 띄어쓰기). 소식 하나(약 650자, 1,550바이트)는 보통 한 요청이다.
// 만드는 시간은 약 3.5초 → 11초로 늘지만 플레이어가 지금 소식을 듣는 동안 다음 소식을 미리 만들어서(브리핑 35초 → 첫 소식) 거의 들리지 않는다.
// 줄 시각은 음성 전체의 쉼으로 찾는다(core/audio/align.ts). 한도를 넘는 긴 글만 나눠 보내고 사이에 문단 쉼을 넣는다. Premium(Gemini)은 그대로
// 2026-12-02 사용자 'free 뉴스 듣는데 문장 시작 전에 으 이런 단음이 발생해': 문단 사이를 줄바꿈으로 보내면 Chirp가 줄바꿈 뒤 첫머리에
// '으'·'어' 같은 군소리를 붙였다(운영 음성에서 문장만큼 큰 0.2초 모음 뒤 0.3초 쉬고 문장 시작). 같은 소식 18개로 비교하니 문단 첫머리 군소리가
// 줄바꿈 86곳 중 11곳 → 띄어쓰기 86곳 중 4곳. 그래서 모두 띄어쓰기로 보내고, 띄어쓰기면 문단 쉼이 문장 쉼(약 0.6초)과 같아지므로
// 문단이 바뀌는 쉼 가운데에 PARA_EXTRA_MS를 더 끼워 줄바꿈 때 문단 쉼(약 0.9초)을 맞춘다. 음성 캐시는 ai.ts chirp version 3으로 새로 만든다

const ENDPOINT = 'https://texttospeech.googleapis.com/v1/text:synthesize';
/** 목소리(ko-KR-Chirp3-HD-이름). Gemini 때와 같은 Kore(여)·Charon(남) */
const VOICES: Record<Voice, string> = { f: 'Kore', m: 'Charon' };

/** 음성 캐시 키에 넣을 실제 목소리 이름(목소리를 바꾸면 새로 만들게) */
export function chirpVoiceId(voice: Voice): string {
  return VOICES[voice];
}
const SAMPLE_RATE = 24000;
/** 한도를 넘어 나눠 보낸 글 사이 쉼(앞뒤 무음을 잘라 낸 뒤 넣는다, 문단 사이만큼) */
const PARA_GAP_MS = 380;
/** 한 요청 안에서 문단(제목·마무리 포함)이 바뀌는 쉼에 더 끼우는 무음. 띄어쓰기 문단 쉼 약 0.6초 → 줄바꿈 때처럼 약 0.9초(2026-12-02 실측) */
const PARA_EXTRA_MS = 320;
/** 잘라 낼 때 음성 앞뒤에 남기는 무음(말끝이 잘리지 않게) */
const EDGE_KEEP_MS = 60;
/** 빠르기(1이 기본). 1.05였다가 1로(2026-10-26: 플레이어 속도 1.0x가 원래 빠르기가 되게, 빠르게 듣고 싶으면 플레이어에서 올린다) */
const RATE = 1;
/** 나눠 보낸 글을 동시에 몇 개까지 만들지(긴 글만 나뉜다) */
const PARALLEL = 4;
/** 한 번에 보낼 글 크기. 요청 한도 5,000바이트보다 넉넉히 작게, 넘으면 문단을 나눠 보낸다 */
const MAX_BYTES = 4000;

/** 요청 한도(분당 요청 수 등)에 걸렸다. retryMs는 Google이 알려 준 대기 시간(모르면 null) */
export class TtsQuotaError extends Error {
  constructor(
    message: string,
    readonly retryMs: number | null,
  ) {
    super(message);
    this.name = 'TtsQuotaError';
  }
}

export interface TtsClient {
  readonly provider: 'dummy' | 'gemini' | 'google';
  speak(input: SpeakInput): Promise<SpeakOutput>;
}

export function createGoogleTts(opts: { apiKey: string; onChars?: (chars: number) => void }): TtsClient {
  async function synth(text: string, name: string, rate: number): Promise<Uint8Array> {
    const res = await fetch(`${ENDPOINT}?key=${encodeURIComponent(opts.apiKey)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        input: { text },
        voice: { languageCode: 'ko-KR', name: `ko-KR-Chirp3-HD-${name}` },
        audioConfig: { audioEncoding: 'LINEAR16', sampleRateHertz: SAMPLE_RATE, speakingRate: rate },
      }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) {
      const body = (await res.text()).slice(0, 300);
      if (res.status === 429) {
        const after = Number(res.headers.get('retry-after'));
        throw new TtsQuotaError(`Google TTS 한도: ${body}`, after > 0 ? after * 1000 : null);
      }
      throw new Error(`Google TTS ${res.status}: ${body}`);
    }
    const { audioContent } = (await res.json()) as { audioContent?: string };
    if (!audioContent) throw new Error('Google TTS 응답에 음성이 없어요');
    // LINEAR16은 WAV 머리말이 붙어 온다
    const wav = parseWav(new Uint8Array(Buffer.from(audioContent, 'base64')));
    if (!wav || wav.bitsPerSample !== 16 || wav.channels !== 1 || wav.sampleRate !== SAMPLE_RATE) throw new Error('Google TTS 음성 형식이 예상(24kHz 16비트 모노)과 달라요');
    return trimSilence(wav.pcm, SAMPLE_RATE, EDGE_KEEP_MS);
  }

  return {
    provider: 'google',
    async speak(input) {
      // 줄을 이어 한 글로, 모두 띄어쓰기(줄바꿈은 문단 첫머리에 '으' 군소리를 낳았다, 맨 위 설명). 문단 쉼은 합성 뒤에 늘린다
      const newPara = (i: number) => {
        const prev = input.lines[i - 1];
        const line = input.lines[i]!;
        return !(prev?.para !== undefined && prev.para === line.para);
      };
      // 소리 내어 읽을 글로(괄호 속 원어·한자 약어·범위 기호, core/ai/speech.ts). 화면 대본 줄은 그대로
      const said = input.lines.map((l) => speechText(l.text));
      const textOf = (run: number[]) => run.map((i, j) => (j ? ' ' : '') + said[i]!).join('');
      // 요청 한도 안에서 한 요청에 최대한 담는다(소식 하나는 보통 하나). 넘치면 그 줄부터 다음 요청으로
      const runs: number[][] = [];
      input.lines.forEach((line, i) => {
        const run = runs.at(-1);
        if (run && Buffer.byteLength(textOf(run)) + 1 + Buffer.byteLength(said[i]!) <= MAX_BYTES) run.push(i);
        else runs.push([i]);
      });
      const pcms: Uint8Array[] = new Array(runs.length);
      let next = 0;
      await Promise.all(
        Array.from({ length: Math.min(PARALLEL, runs.length) }, async () => {
          while (next < runs.length) {
            const r = next++;
            const run = runs[r]!;
            pcms[r] = await synth(textOf(run), VOICES[input.voice], RATE);
          }
        }),
      );
      opts.onChars?.(runs.reduce((n, run) => n + textOf(run).length, 0));

      // 나눠 보냈으면 사이에 문단 쉼을 넣어 이어 붙인다. 줄 시각은 혼자인 줄이면 음성 전체, 묶인 줄이면 쉼으로 찾는다
      const bytesPerMs = (SAMPLE_RATE * 2) / 1000;
      const silence = (ms: number) => new Uint8Array(Math.round((ms * bytesPerMs) / 2) * 2);
      const parts: Uint8Array[] = [];
      const lineTimesMs: { startMs: number; endMs: number }[] = new Array(input.lines.length);
      let at = 0;
      runs.forEach((run, r) => {
        if (r > 0) {
          const gap = silence(PARA_GAP_MS);
          parts.push(gap);
          at += gap.length;
        }
        let pcm = pcms[r]!;
        const base = at / bytesPerMs;
        let times = run.length > 1 ? alignLines(pcm, SAMPLE_RATE, run.map((i) => said[i]!)) : [{ startMs: 0, endMs: pcm.length / bytesPerMs }];
        // 문단이 바뀌는 쉼(앞 줄 끝~다음 줄 시작) 가장 조용한 가운데에 무음을 더 끼우고, 그 뒤 줄 시각을 민다
        const cuts = run.flatMap((i, j) => {
          if (j === 0 || !newPara(i)) return [];
          const from = times[j - 1]!.endMs;
          const to = times[j]!.startMs;
          if (to - from < 100) return [];
          return [pauseCenterMs(pcm, SAMPLE_RATE, from, to) ?? (from + to) / 2];
        });
        if (cuts.length) {
          pcm = insertSilence(pcm, SAMPLE_RATE, cuts, PARA_EXTRA_MS);
          const pushed = (t: number) => t + cuts.filter((c) => c <= t).length * PARA_EXTRA_MS;
          times = times.map((t) => ({ startMs: pushed(t.startMs), endMs: pushed(t.endMs) }));
        }
        run.forEach((i, j) => (lineTimesMs[i] = { startMs: Math.round(base + times[j]!.startMs), endMs: Math.round(base + times[j]!.endMs) }));
        parts.push(pcm);
        at += pcm.length;
      });
      const pcm = new Uint8Array(at);
      let offset = 0;
      for (const p of parts) {
        pcm.set(p, offset);
        offset += p.length;
      }
      return { pcm, sampleRate: SAMPLE_RATE, bitsPerSample: 16, durationMs: Math.round(at / bytesPerMs), lineTimesMs };
    },
  };
}

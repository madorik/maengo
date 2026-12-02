// WAV 인코더·디코더. Gemini TTS가 24kHz 16비트 WAV를 준다. 저장용 MP3 변환은 R2를 붙일 때 한다(PLAN.md 8.1).

export function wavHeader(dataBytes: number, sampleRate: number, bitsPerSample: 8 | 16): Uint8Array {
  const header = new Uint8Array(44);
  const view = new DataView(header.buffer);
  const blockAlign = bitsPerSample / 8;
  const ascii = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) header[offset + i] = s.charCodeAt(i);
  };
  ascii(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  ascii(8, 'WAVE');
  ascii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  ascii(36, 'data');
  view.setUint32(40, dataBytes, true);
  return header;
}

/** 같은 형식의 PCM 조각을 이어 붙여 WAV 하나로 만든다(재인코딩 없음 = MP3 concat -c copy와 같은 발상). */
export function concatWav(parts: Uint8Array[], sampleRate: number, bitsPerSample: 8 | 16): Uint8Array {
  const dataBytes = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(44 + dataBytes);
  out.set(wavHeader(dataBytes, sampleRate, bitsPerSample), 0);
  let at = 44;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** 모노 PCM 끝에 ms만큼 무음을 붙인다(16비트는 0, 8비트는 128이 무음) */
export function withTrailingSilence(pcm: Uint8Array, sampleRate: number, bitsPerSample: 8 | 16, ms: number): Uint8Array {
  const bytes = Math.round((sampleRate * ms) / 1000) * (bitsPerSample / 8);
  const out = new Uint8Array(pcm.length + bytes);
  out.set(pcm, 0);
  if (bitsPerSample === 8) out.fill(128, pcm.length);
  return out;
}

/**
 * 16비트 모노 PCM의 앞뒤 무음을 keepMs만 남기고 잘라 낸다. 진폭이 amp보다 작으면 무음으로 본다(500 ≈ -36dBFS).
 * 다 무음이면 그대로 돌려준다. TTS가 요청마다 앞뒤에 붙이는 무음을 걷어 이어 붙일 때 쓴다(apps/web lib/server/google-tts.ts)
 */
export function trimSilence(pcm: Uint8Array, sampleRate: number, keepMs: number, amp = 500): Uint8Array {
  const view = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  const samples = pcm.byteLength >> 1;
  const loud = (i: number) => Math.abs(view.getInt16(i * 2, true)) >= amp;
  let start = 0;
  while (start < samples && !loud(start)) start++;
  if (start === samples) return pcm;
  let end = samples;
  while (end > start && !loud(end - 1)) end--;
  const keep = Math.round((sampleRate * keepMs) / 1000);
  return pcm.subarray(Math.max(0, start - keep) * 2, Math.min(samples, end + keep) * 2);
}

/** WAV에서 PCM과 형식을 꺼낸다. 헤더가 없으면(raw PCM) null */
export function parseWav(bytes: Uint8Array): { pcm: Uint8Array; sampleRate: number; bitsPerSample: 8 | 16; channels: number } | null {
  const ascii = (at: number) => String.fromCharCode(bytes[at]!, bytes[at + 1]!, bytes[at + 2]!, bytes[at + 3]!);
  if (bytes.length < 12 || ascii(0) !== 'RIFF' || ascii(8) !== 'WAVE') return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let sampleRate = 24000;
  let bitsPerSample: 8 | 16 = 16;
  let channels = 1;
  for (let at = 12; at + 8 <= bytes.length; ) {
    const id = ascii(at);
    // 스트리밍으로 만든 WAV는 data 길이가 0이나 0xFFFFFFFF일 수 있어 남은 바이트로 자른다
    let size = view.getUint32(at + 4, true);
    if (id === 'fmt ') {
      channels = view.getUint16(at + 10, true);
      sampleRate = view.getUint32(at + 12, true);
      bitsPerSample = view.getUint16(at + 22, true) === 8 ? 8 : 16;
    } else if (id === 'data') {
      if (size === 0 || at + 8 + size > bytes.length) size = bytes.length - at - 8;
      return { pcm: bytes.subarray(at + 8, at + 8 + size), sampleRate, bitsPerSample, channels };
    }
    at += 8 + size + (size % 2);
  }
  return null;
}

/**
 * fromMs~toMs 사이 쉼의 가운데(ms). 10ms 창으로 가장 길게 조용한(amp 아래) 구간을 찾아 그 가운데를 준다. 조용한 곳이 없으면 null.
 * 16비트 모노 PCM. 문단 사이 쉼을 늘릴 자리를 고를 때 쓴다(말소리 가운데를 자르지 않게)
 */
export function pauseCenterMs(pcm: Uint8Array, sampleRate: number, fromMs: number, toMs: number, amp = 500): number | null {
  const view = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  const samples = pcm.byteLength >> 1;
  const win = Math.max(1, Math.round(sampleRate / 100));
  const a = Math.max(0, Math.floor((fromMs * sampleRate) / 1000 / win));
  const b = Math.min(Math.floor(samples / win), Math.ceil((toMs * sampleRate) / 1000 / win));
  let best: [number, number] | null = null;
  let start = -1;
  for (let w = a; w <= b; w++) {
    let quiet = w < b;
    for (let i = w * win; quiet && i < (w + 1) * win && i < samples; i++) if (Math.abs(view.getInt16(i * 2, true)) >= amp) quiet = false;
    if (quiet && start < 0) start = w;
    if (!quiet && start >= 0) {
      if (!best || w - start > best[1] - best[0]) best = [start, w];
      start = -1;
    }
  }
  return best ? Math.round((((best[0] + best[1]) / 2) * win * 1000) / sampleRate) : null;
}

/** 16비트 모노 PCM의 atMs 자리마다 ms만큼 무음을 끼운다(atMs는 원래 음성 기준, 어떤 차례든 된다) */
export function insertSilence(pcm: Uint8Array, sampleRate: number, atMs: number[], ms: number): Uint8Array {
  if (!atMs.length || ms <= 0) return pcm;
  const gap = Math.round((sampleRate * ms) / 1000) * 2;
  const cuts = [...atMs].map((t) => Math.min(pcm.byteLength, Math.max(0, Math.round((t * sampleRate) / 1000) * 2))).sort((x, y) => x - y);
  const out = new Uint8Array(pcm.byteLength + gap * cuts.length);
  let from = 0;
  let to = 0;
  for (const c of cuts) {
    out.set(pcm.subarray(from, c), to);
    to += c - from + gap;
    from = c;
  }
  out.set(pcm.subarray(from), to);
  return out;
}

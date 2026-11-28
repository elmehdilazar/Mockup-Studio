import type { RemotionTimelinePlan } from '../remotion/types';
import type { SfxCueId } from '../types/video';

/**
 * Pure client-side procedural WAV sound design synthesizer.
 * Generates clean, restrained agency motion-design audio accents (warm intro swell,
 * subtle air whooshes, crisp glass UI taps, shutter reveals, soft finale chord)
 * aligned accurately to the Remotion TransitionSeries scene timestamps.
 * Zero external audio-generation API dependencies; returns a standard audio/wav Blob URL
 * that plays identically in @remotion/player and encodes into MP4 via @remotion/web-renderer.
 */
export function buildProceduralSoundtrackWavBlob(params: {
  timeline: RemotionTimelinePlan;
  accentIntensity: number; // 0..1
  fadeInSec?: number;
  fadeOutSec?: number;
  sampleRate?: number;
}): Blob {
  const sampleRate = params.sampleRate || 44100;
  const totalSec = Math.max(1, Math.min(180, params.timeline.totalDurationSec));
  const totalSamples = Math.ceil(totalSec * sampleRate);
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);
  const gain = Math.max(0.05, Math.min(1, params.accentIntensity || 0.55)) * 0.42;

  // Deterministic PRNG for clean repeatable air-whoosh noise bursts
  let seed = 133791;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  // 1) Very subtle warm studio harmonic bed (C2 + G2 + D3 soft sine pad)
  const bedGain = gain * 0.16;
  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const breath = 0.78 + 0.22 * Math.sin(2 * Math.PI * 0.12 * t);
    const padL =
      Math.sin(2 * Math.PI * 65.41 * t) * 0.55 +
      Math.sin(2 * Math.PI * 98.0 * t + 0.3) * 0.3 +
      Math.sin(2 * Math.PI * 146.83 * t + 0.9) * 0.15;
    const padR =
      Math.sin(2 * Math.PI * 65.41 * t + 0.12) * 0.55 +
      Math.sin(2 * Math.PI * 98.0 * t + 0.7) * 0.3 +
      Math.sin(2 * Math.PI * 196.0 * t + 0.4) * 0.15;
    left[i] += padL * bedGain * breath;
    right[i] += padR * bedGain * breath;
  }

  // 2) Scene-aligned transition & reveal accents
  const addCue = (startSec: number, cue: SfxCueId) => {
    if (cue === 'none') return;
    const startIdx = Math.max(0, Math.floor(startSec * sampleRate));

    if (cue === 'subtle-whoosh') {
      const len = Math.floor(0.42 * sampleRate);
      let lp = 0;
      for (let j = 0; j < len && startIdx + j < totalSamples; j++) {
        const u = j / len;
        const env = Math.sin(Math.PI * u) ** 1.8;
        const cutoff = 0.03 + 0.18 * Math.sin(Math.PI * u);
        lp += cutoff * (nextRand() - lp);
        const val = lp * env * gain * 0.7;
        left[startIdx + j] += val * (1 - 0.15 * u);
        right[startIdx + j] += val * (0.85 + 0.15 * u);
      }
      return;
    }

    if (cue === 'glass-tap' || cue === 'minimal-chime') {
      const len = Math.floor(0.36 * sampleRate);
      const baseFreq = cue === 'glass-tap' ? 880 : 587.33;
      for (let j = 0; j < len && startIdx + j < totalSamples; j++) {
        const t = j / sampleRate;
        const env = Math.exp(-t * 14) * Math.min(1, t / 0.004);
        const tone =
          Math.sin(2 * Math.PI * baseFreq * t) * 0.65 +
          Math.sin(2 * Math.PI * baseFreq * 1.5 * t) * 0.35;
        const val = tone * env * gain * 0.55;
        left[startIdx + j] += val;
        right[startIdx + j] += val * 0.96;
      }
      return;
    }

    if (cue === 'shutter-reveal') {
      const len = Math.floor(0.24 * sampleRate);
      for (let j = 0; j < len && startIdx + j < totalSamples; j++) {
        const t = j / sampleRate;
        const env = Math.exp(-t * 22) * Math.min(1, t / 0.002);
        const sub = Math.sin(2 * Math.PI * (140 - 70 * (j / len)) * t);
        const click = nextRand() * Math.exp(-t * 95) * 0.4;
        const val = (sub * 0.75 + click) * env * gain * 0.75;
        left[startIdx + j] += val;
        right[startIdx + j] += val;
      }
      return;
    }

    // deep-swell (opening / finale accent)
    const len = Math.floor(0.95 * sampleRate);
    for (let j = 0; j < len && startIdx + j < totalSamples; j++) {
      const u = j / len;
      const t = j / sampleRate;
      const env = Math.sin(Math.PI * u) ** 1.4;
      const tone =
        Math.sin(2 * Math.PI * 82.41 * t) * 0.55 +
        Math.sin(2 * Math.PI * 123.47 * t) * 0.3 +
        Math.sin(2 * Math.PI * 164.81 * t) * 0.15;
      const val = tone * env * gain * 0.65;
      left[startIdx + j] += val;
      right[startIdx + j] += val;
    }
  };

  params.timeline.items.forEach((item, idx) => {
    const startSec = item.startFrame / Math.max(1, params.timeline.fps);
    const cue: SfxCueId =
      item.scene.sfxCue && item.scene.sfxCue !== 'none'
        ? item.scene.sfxCue
        : idx === 0
          ? 'deep-swell'
          : idx === params.timeline.items.length - 1
            ? 'minimal-chime'
            : idx % 2 === 0
              ? 'subtle-whoosh'
              : 'shutter-reveal';
    addCue(startSec, cue);
  });

  // 3) Smooth master fade-in & fade-out + soft limiter
  const fadeInSamples = Math.min(
    totalSamples,
    Math.floor(Math.max(0.05, params.fadeInSec ?? 0.45) * sampleRate)
  );
  const fadeOutSamples = Math.min(
    totalSamples,
    Math.floor(Math.max(0.1, params.fadeOutSec ?? 0.9) * sampleRate)
  );

  for (let i = 0; i < totalSamples; i++) {
    let env = 1;
    if (i < fadeInSamples) {
      env *= i / Math.max(1, fadeInSamples);
    }
    if (i > totalSamples - fadeOutSamples) {
      env *= (totalSamples - i) / Math.max(1, fadeOutSamples);
    }
    left[i] = Math.tanh(left[i] * env);
    right[i] = Math.tanh(right[i] * env);
  }

  // 4) Encode standard 16-bit stereo PCM WAV
  const numChannels = 2;
  const bitsPerSample = 16;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const byteRate = sampleRate * blockAlign;
  const dataSize = totalSamples * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < totalSamples; i++) {
    const sL = Math.max(-1, Math.min(1, left[i]));
    const sR = Math.max(-1, Math.min(1, right[i]));
    view.setInt16(offset, sL < 0 ? sL * 0x8000 : sL * 0x7fff, true);
    view.setInt16(offset + 2, sR < 0 ? sR * 0x8000 : sR * 0x7fff, true);
    offset += 4;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

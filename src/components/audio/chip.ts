import type { Graph } from './ctx';
import { noteFreq } from './notes';

/** The voices of the chip: pulse (12.5/25/50 %), stepped triangle, and noise. */
export type Wave = 'pulse' | 'tri' | 'noise';

export type Blip = {
  wave: Wave;
  /** Pitch as a note name or Hz. Not used by noise. */
  f?: string | number;
  /** Slide to this pitch by the end of the blip. */
  to?: string | number;
  at: number;
  len: number;
  vol: number;
  duty?: number;
  /** Noise colour: filter type, centre frequency, and optional end frequency. */
  filter?: [BiquadFilterType, number, number?];
};

const waves = new WeakMap<AudioContext, Map<string, PeriodicWave>>();

const hz = (f: string | number | undefined): number =>
  typeof f === 'number' ? f : (noteFreq(f ?? 'A4') ?? 440);

function cached(ctx: AudioContext, key: string, make: () => PeriodicWave): PeriodicWave {
  const m = waves.get(ctx) ?? new Map<string, PeriodicWave>();
  waves.set(ctx, m);
  const w = m.get(key) ?? make();
  m.set(key, w);
  return w;
}

/** Pulse wave of the given duty, from its Fourier series. */
const pulseWave = (ctx: AudioContext, duty: number): PeriodicWave =>
  cached(ctx, `p${duty}`, () => {
    const n = 48;
    const real = new Float32Array(n);
    const imag = new Float32Array(n);
    for (let k = 1; k < n; k++) {
      real[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * duty);
      imag[k] = (2 / (k * Math.PI)) * (1 - Math.cos(k * Math.PI * duty));
    }
    return ctx.createPeriodicWave(real, imag);
  });

/** A triangle squeezed into a few levels, like a small wave-table channel. */
const stepWave = (ctx: AudioContext): PeriodicWave =>
  cached(ctx, 'tri', () => {
    const size = 32;
    const levels = 8;
    const samples = Array.from({ length: size }, (_, i) => {
      const tri = 1 - Math.abs((i / size) * 4 - 2);
      return Math.round(tri * levels) / levels;
    });
    const n = size / 2;
    const real = new Float32Array(n);
    const imag = new Float32Array(n);
    for (let k = 1; k < n; k++) {
      samples.forEach((s, i) => {
        real[k] = (real[k] ?? 0) + (2 / size) * s * Math.cos((2 * Math.PI * k * i) / size);
        imag[k] = (imag[k] ?? 0) + (2 / size) * s * Math.sin((2 * Math.PI * k * i) / size);
      });
    }
    return ctx.createPeriodicWave(real, imag);
  });

/** Short envelope: a quick attack, a gentle decay, and a clean release before the end. */
function envelope(g: GainNode, t0: number, len: number, vol: number): void {
  const end = t0 + Math.max(len, 0.03);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.006);
  g.gain.linearRampToValueAtTime(vol * 0.7, end - 0.012);
  g.gain.linearRampToValueAtTime(0, end);
}

/** Schedule one blip on `bus`, starting `at` seconds after `base` (an AudioContext time). */
export function blip(g: Graph, bus: AudioNode, b: Blip, base: number): void {
  const { ctx } = g;
  const t0 = Math.max(base + b.at, ctx.currentTime);
  const t1 = t0 + Math.max(b.len, 0.03);
  const gain = ctx.createGain();
  envelope(gain, t0, b.len, b.vol);
  gain.connect(bus);
  if (b.wave === 'noise') {
    const src = ctx.createBufferSource();
    src.buffer = g.noise;
    src.loop = true;
    const [type, freq, end] = b.filter ?? ['highpass', 2000];
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t0);
    if (end) filter.frequency.linearRampToValueAtTime(end, t1);
    src.connect(filter).connect(gain);
    src.start(t0, Math.random() * 0.9);
    src.stop(t1 + 0.02);
  } else {
    const osc = ctx.createOscillator();
    osc.setPeriodicWave(b.wave === 'tri' ? stepWave(ctx) : pulseWave(ctx, b.duty ?? 0.5));
    osc.frequency.setValueAtTime(hz(b.f), t0);
    if (b.to !== undefined) osc.frequency.exponentialRampToValueAtTime(hz(b.to), t1);
    osc.connect(gain);
    osc.start(t0);
    osc.stop(t1 + 0.02);
  }
}

/** A drum hit for the noise channel: k kick, s snare, h hat. */
export function drumBlip(kind: string, len: number): Omit<Blip, 'at' | 'vol'> | null {
  if (kind === 'k') return { wave: 'tri', f: 150, to: 45, len: Math.min(len, 0.11) };
  if (kind === 's') return { wave: 'noise', len: Math.min(len, 0.12), filter: ['bandpass', 2200] };
  if (kind === 'h') return { wave: 'noise', len: Math.min(len, 0.04), filter: ['highpass', 7500] };
  return null;
}

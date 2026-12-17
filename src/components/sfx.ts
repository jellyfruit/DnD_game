/** Tiny synthesized sounds (WebAudio, no files). Every call fails silently. */
export type Sound = 'rattle' | 'hit' | 'miss' | 'hurt' | 'victory' | 'chime';

let ctx: AudioContext | null = null;
let muted = false;

export const setMuted = (m: boolean): void => {
  muted = m;
};

/** Create or resume the audio context. Must run from a user tap. */
export function unlock(): void {
  try {
    if (!ctx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      ctx = new Ctor();
    }
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    ctx = null;
  }
}

type Note = {
  f: number;
  at: number;
  len: number;
  type?: OscillatorType;
  vol?: number;
  to?: number;
};

function tone(a: AudioContext, n: Note): void {
  const osc = a.createOscillator();
  const gain = a.createGain();
  const t0 = a.currentTime + n.at;
  osc.type = n.type ?? 'sine';
  osc.frequency.setValueAtTime(n.f, t0);
  if (n.to) osc.frequency.exponentialRampToValueAtTime(n.to, t0 + n.len);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(n.vol ?? 0.15, t0 + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + n.len);
  osc.connect(gain).connect(a.destination);
  osc.start(t0);
  osc.stop(t0 + n.len + 0.02);
}

const RATTLE: Note[] = Array.from({ length: 9 }, (_, i) => ({
  f: 300 + ((i * 137) % 260),
  at: i * 0.1,
  len: 0.05,
  type: 'square',
  vol: 0.06,
}));

const SOUNDS: Record<Sound, Note[]> = {
  rattle: RATTLE,
  hit: [
    { f: 220, to: 90, at: 0, len: 0.18, type: 'sawtooth', vol: 0.2 },
    { f: 660, at: 0, len: 0.08, type: 'square', vol: 0.08 },
  ],
  miss: [{ f: 400, to: 160, at: 0, len: 0.3, type: 'triangle' }],
  hurt: [
    { f: 180, to: 70, at: 0, len: 0.25, type: 'sawtooth', vol: 0.18 },
    { f: 140, to: 60, at: 0.12, len: 0.2, type: 'square', vol: 0.1 },
  ],
  victory: [523, 659, 784, 1047].map((f, i) => ({ f, at: i * 0.14, len: 0.3, type: 'triangle' })),
  chime: [
    { f: 784, at: 0, len: 0.25 },
    { f: 1175, at: 0.12, len: 0.4 },
  ],
};

export function play(name: Sound): void {
  if (muted || !ctx) return;
  try {
    for (const n of SOUNDS[name]) tone(ctx, n);
  } catch {
    // audio unavailable: stay silent
  }
}

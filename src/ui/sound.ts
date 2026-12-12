/** Little sound effects made on the spot with Web Audio (no sound files). On by default; the mute button remembers. */

export type Sfx = 'tick' | 'land' | 'hit' | 'miss' | 'crit' | 'hurt' | 'heal' | 'poof' | 'win' | 'tap';

const KEY = 'dd.muted';
let muted = false;
try {
  muted = localStorage.getItem(KEY) === '1';
} catch {
  // Storage blocked: sound stays on for this visit.
}
let ctx: AudioContext | null = null;

export const isMuted = (): boolean => muted;

export function setMuted(m: boolean): void {
  muted = m;
  try {
    localStorage.setItem(KEY, m ? '1' : '0');
  } catch {
    // Not remembered, still works.
  }
}

function audio(): AudioContext | null {
  if (muted || typeof window === 'undefined') return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    ctx ??= new Ctor();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

/** One short note: a pitch that can slide, a shape, a length, and a start delay. */
function note(a: AudioContext, freq: number, ms: number, opts: { to?: number; type?: OscillatorType; vol?: number; at?: number } = {}) {
  const t0 = a.currentTime + (opts.at ?? 0);
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = opts.type ?? 'sine';
  osc.frequency.setValueAtTime(freq, t0);
  if (opts.to) osc.frequency.exponentialRampToValueAtTime(opts.to, t0 + ms / 1000);
  const vol = opts.vol ?? 0.18;
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + ms / 1000);
  osc.connect(gain).connect(a.destination);
  osc.start(t0);
  osc.stop(t0 + ms / 1000 + 0.05);
}

export function sfx(kind: Sfx): void {
  const a = audio();
  if (!a) return;
  switch (kind) {
    case 'tick':
      return note(a, 700 + Math.random() * 500, 45, { type: 'square', vol: 0.06 });
    case 'land':
      return note(a, 220, 120, { to: 110, type: 'triangle', vol: 0.25 });
    case 'hit':
      note(a, 150, 220, { to: 55, type: 'sawtooth', vol: 0.28 });
      return note(a, 90, 160, { type: 'square', vol: 0.12 });
    case 'miss':
      return note(a, 1400, 260, { to: 300, type: 'sine', vol: 0.1 });
    case 'crit':
      [523, 659, 784].forEach((f, i) => note(a, f, 220, { type: 'square', vol: 0.12, at: i * 0.11 }));
      return note(a, 1046, 380, { type: 'triangle', vol: 0.16, at: 0.33 });
    case 'hurt':
      return note(a, 420, 260, { to: 160, type: 'sawtooth', vol: 0.16 });
    case 'heal':
      return [523, 659, 880, 1175].forEach((f, i) => note(a, f, 160, { type: 'sine', vol: 0.12, at: i * 0.07 }));
    case 'poof':
      return note(a, 500, 200, { to: 120, type: 'triangle', vol: 0.18 });
    case 'win':
      return [523, 659, 784, 1046].forEach((f, i) => note(a, f, 260, { type: 'triangle', vol: 0.16, at: i * 0.14 }));
    case 'tap':
      return note(a, 880, 60, { type: 'sine', vol: 0.08 });
  }
}

/** A short buzz on phones that have one. */
export function buzz(pattern: number | number[]): void {
  if (muted) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // No vibration here.
  }
}

import type { StageEvent } from '../../store/adventure';

type SfxName = Extract<StageEvent, { kind: 'sfx' }>['name'];

/** Tiny synthesized cues, so the stage makes noise before any cartridge ships audio files (SPEC §6.5). */
let ctx: AudioContext | null = null;
let muted = false;
let installed = false;

export function setMuted(value: boolean) { muted = value; }
export function isMuted() { return muted; }

/** Create / resume the AudioContext. Must run inside a user gesture on iPad. Never throws. */
export function unlockAudio(): void {
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    ctx ??= new Ctor();
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
  } catch {
    ctx = null;
  }
}

/** Unlocks audio on the first touch or click. Safe to call more than once. */
export function installAudioUnlock(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  const go = () => unlockAudio();
  window.addEventListener('pointerdown', go, { passive: true });
  window.addEventListener('touchend', go, { passive: true });
}

interface Note { f: number; at: number; len: number; type?: OscillatorType; gain?: number; to?: number }

const PATTERNS: Record<SfxName, Note[]> = {
  tap: [{ f: 520, at: 0, len: 0.07, type: 'triangle' }],
  roll: [0, 0.07, 0.14, 0.21, 0.28].map((at, i) => ({ f: 300 + i * 40, at, len: 0.05, type: 'square' as const, gain: 0.05 })),
  hit: [{ f: 220, at: 0, len: 0.16, type: 'sawtooth', to: 90, gain: 0.12 }],
  shield: [{ f: 880, at: 0, len: 0.1, type: 'square', gain: 0.06 }, { f: 660, at: 0.08, len: 0.14, type: 'square', gain: 0.06 }],
  miss: [{ f: 260, at: 0, len: 0.25, type: 'triangle', to: 120 }],
  wrong: [{ f: 180, at: 0, len: 0.12, type: 'square', gain: 0.05 }, { f: 160, at: 0.12, len: 0.12, type: 'square', gain: 0.05 }],
  win: [523, 659, 784, 1047].map((f, i) => ({ f, at: i * 0.1, len: 0.18, type: 'triangle' as const })),
  critical: [784, 988, 1175, 1568].map((f, i) => ({ f, at: i * 0.07, len: 0.2, type: 'sine' as const, gain: 0.14 })),
};

/** No-op until the first gesture has unlocked audio, when muted, or if the browser refuses. Never throws. */
export function playSfx(name: SfxName): void {
  if (muted || !ctx || ctx.state !== 'running') return;
  try {
    const now = ctx.currentTime;
    for (const n of PATTERNS[name]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = n.type ?? 'sine';
      osc.frequency.setValueAtTime(n.f, now + n.at);
      if (n.to) osc.frequency.exponentialRampToValueAtTime(n.to, now + n.at + n.len);
      gain.gain.setValueAtTime(n.gain ?? 0.09, now + n.at);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + n.at + n.len);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + n.at);
      osc.stop(now + n.at + n.len + 0.02);
    }
  } catch {
    /* audio must never break the adventure */
  }
}

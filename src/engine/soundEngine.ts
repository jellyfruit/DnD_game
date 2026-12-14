/**
 * Zero-asset procedural sound (game_feel_spec §5). Browser Web Audio only; no genre words, no cartridge data.
 * Every call is safe before the first gesture, when muted, or when the browser has no audio: it just does nothing.
 */

/** Cue names. The first group is what the stage/store already emit; the second group is the feel-spec set. */
export type SfxName =
  | 'tap' | 'roll' | 'hit' | 'miss' | 'shield' | 'win' | 'wrong' | 'critical'
  | 'crackle' | 'tile_flip' | 'dice_bounce' | 'math_ok' | 'math_retry' | 'crit' | 'fumble' | 'shield_break';

export interface Note {
  /** Start frequency in Hz (for noise: centre of the band-pass). */
  f: number;
  /** Seconds after the cue starts. */
  at: number;
  len: number;
  type?: OscillatorType;
  gain?: number;
  /** Slide to this frequency over `len`. */
  to?: number;
  /** A burst of band-passed noise instead of a tone. */
  noise?: boolean;
}

const arp = (freqs: number[], step: number, len: number, gain = 0.1): Note[] =>
  freqs.map((f, i) => ({ f, at: i * step, len, type: 'triangle' as const, gain }));

/** C5 E5 G5 C6 */
const MAJOR = [523.25, 659.25, 783.99, 1046.5];

export const SFX_PATTERNS: Record<SfxName, Note[]> = {
  tap: [{ f: 900, at: 0, len: 0.06, type: 'square', gain: 0.05, to: 400 }, { f: 1400, at: 0, len: 0.04, noise: true, gain: 0.08 }],
  // Campfire: a few soft pops of filtered noise on top of a low hush.
  crackle: [
    { f: 120, at: 0, len: 0.5, type: 'sine', gain: 0.03, to: 90 },
    ...[0.02, 0.11, 0.2, 0.34, 0.41].map((at, i) => ({ f: 2400 + (i % 3) * 700, at, len: 0.03, noise: true, gain: 0.07 + (i % 2) * 0.03 })),
  ],
  tile_flip: [{ f: 1800, at: 0, len: 0.12, noise: true, gain: 0.12 }, { f: 120, at: 0.08, len: 0.08, type: 'sine', gain: 0.14, to: 60 }],
  dice_bounce: [
    ...[0, 0.1, 0.19, 0.27].map((at, i) => ({ f: 300 - i * 40, at, len: 0.05, type: 'triangle' as const, gain: 0.1 - i * 0.015, to: 180 })),
    { f: 1318.5, at: 0.34, len: 0.22, type: 'sine', gain: 0.1 },
  ],
  math_ok: arp(MAJOR, 0.07, 0.2),
  crit: arp(MAJOR, 0.06, 0.28, 0.14),
  math_retry: [{ f: 164.8, at: 0, len: 0.16, type: 'sine', gain: 0.13 }, { f: 130.8, at: 0.14, len: 0.2, type: 'sine', gain: 0.13 }],
  hit: [{ f: 150, at: 0, len: 0.16, type: 'sine', gain: 0.2, to: 50 }, { f: 700, at: 0, len: 0.05, noise: true, gain: 0.1 }],
  shield_break: [{ f: 140, at: 0, len: 0.12, type: 'sine', gain: 0.16, to: 60 }, ...[2093, 2637, 3136].map((f, i) => ({ f, at: 0.04 + i * 0.05, len: 0.3, type: 'sine' as const, gain: 0.05 }))],
  fumble: [{ f: 440, at: 0, len: 0.3, type: 'triangle', gain: 0.1, to: 140 }],
  // Older cue names keep their sound: aliases of the set above or small variants.
  roll: [],
  win: [],
  critical: [],
  wrong: [],
  shield: [{ f: 880, at: 0, len: 0.1, type: 'square', gain: 0.05 }, { f: 660, at: 0.08, len: 0.14, type: 'square', gain: 0.05 }],
  miss: [{ f: 260, at: 0, len: 0.25, type: 'triangle', gain: 0.1, to: 120 }],
};
SFX_PATTERNS.roll = SFX_PATTERNS.dice_bounce;
SFX_PATTERNS.win = SFX_PATTERNS.math_ok;
SFX_PATTERNS.critical = SFX_PATTERNS.crit;
SFX_PATTERNS.wrong = SFX_PATTERNS.math_retry;

/** SFX volume while the Storyteller scroll is open for reading (spec §5). */
export const DUCK_LEVEL = 0.3;

/** The slice of AudioContext the engine uses, so tests can pass a recorder. */
export interface AudioLike {
  state: string;
  currentTime: number;
  sampleRate: number;
  destination: unknown;
  resume(): Promise<void>;
  createGain(): { gain: { value: number; setValueAtTime(v: number, t: number): unknown; exponentialRampToValueAtTime(v: number, t: number): unknown; setTargetAtTime(v: number, t: number, k: number): unknown }; connect(n: unknown): unknown };
  createOscillator(): { type: string; frequency: { setValueAtTime(v: number, t: number): unknown; exponentialRampToValueAtTime(v: number, t: number): unknown }; connect(n: unknown): unknown; start(t: number): void; stop(t: number): void };
  createBiquadFilter(): { type: string; frequency: { value: number }; Q: { value: number }; connect(n: unknown): unknown };
  createBufferSource(): { buffer: unknown; connect(n: unknown): unknown; start(t: number): void; stop(t: number): void };
  createBuffer(channels: number, length: number, rate: number): { getChannelData(c: number): Float32Array };
}

export function createSoundEngine(makeContext: () => AudioLike | null) {
  let ctx: AudioLike | null = null;
  let master: ReturnType<AudioLike['createGain']> | null = null;
  let muted = false;
  let ducked = false;
  let duckEnabled = true;
  let noise: unknown = null;

  const level = () => (muted ? 0 : ducked && duckEnabled ? DUCK_LEVEL : 1);
  const applyLevel = () => {
    if (ctx && master) master.gain.setTargetAtTime(level(), ctx.currentTime, 0.03);
  };

  /** Create / resume the context. Must run inside a user gesture on iPad. Never throws. */
  function unlock(): void {
    try {
      if (!ctx) {
        ctx = makeContext();
        if (!ctx) return;
        master = ctx.createGain();
        master.gain.value = level();
        master.connect(ctx.destination);
      }
      if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    } catch {
      ctx = null;
      master = null;
    }
  }

  function noiseBuffer(c: AudioLike) {
    if (!noise) {
      const buf = c.createBuffer(1, Math.floor(c.sampleRate * 0.3), c.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      noise = buf;
    }
    return noise;
  }

  function play(name: SfxName): void {
    if (muted || !ctx || !master || ctx.state !== 'running') return;
    try {
      const now = ctx.currentTime;
      for (const n of SFX_PATTERNS[name]) {
        const gain = ctx.createGain();
        const peak = n.gain ?? 0.09;
        gain.gain.setValueAtTime(peak, now + n.at);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + n.at + n.len);
        if (n.noise) {
          const src = ctx.createBufferSource();
          src.buffer = noiseBuffer(ctx);
          const filter = ctx.createBiquadFilter();
          filter.type = 'bandpass';
          filter.frequency.value = n.f;
          filter.Q.value = 1.2;
          src.connect(filter);
          filter.connect(gain);
          gain.connect(master);
          src.start(now + n.at);
          src.stop(now + n.at + n.len + 0.02);
        } else {
          const osc = ctx.createOscillator();
          osc.type = n.type ?? 'sine';
          osc.frequency.setValueAtTime(n.f, now + n.at);
          if (n.to) osc.frequency.exponentialRampToValueAtTime(n.to, now + n.at + n.len);
          osc.connect(gain);
          gain.connect(master);
          osc.start(now + n.at);
          osc.stop(now + n.at + n.len + 0.02);
        }
      }
    } catch {
      /* audio must never break the adventure */
    }
  }

  return {
    unlock,
    play,
    setMuted(v: boolean) { muted = v; applyLevel(); },
    isMuted: () => muted,
    /** Storyteller ducking: SFX drop to DUCK_LEVEL while the scroll is open for reading. */
    setDucked(v: boolean) { ducked = v; applyLevel(); },
    isDucked: () => ducked,
    /** Title-menu setting "lower sound while reading" (default on). Off: setDucked is remembered but never lowers the level. */
    setDuckEnabled(v: boolean) { duckEnabled = v; applyLevel(); },
    isDuckEnabled: () => duckEnabled,
    /** Level the master gain is heading to (for tests and a UI hint). */
    level,
  };
}

const browserContext = (): AudioLike | null => {
  const w = typeof window === 'undefined' ? undefined : (window as unknown as { AudioContext?: new () => AudioLike; webkitAudioContext?: new () => AudioLike });
  const Ctor = w?.AudioContext ?? w?.webkitAudioContext;
  return Ctor ? new Ctor() : null;
};

const engine = createSoundEngine(browserContext);

export const unlockAudio = engine.unlock;
export const playSfx = engine.play;
export const setMuted = engine.setMuted;
export const isMuted = engine.isMuted;
export const setDucked = engine.setDucked;
export const setDuckEnabled = engine.setDuckEnabled;

let installed = false;
/** Unlocks audio on the first touch or click. Safe to call more than once. */
export function installAudioUnlock(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  const go = () => unlockAudio();
  window.addEventListener('pointerdown', go, { passive: true });
  window.addEventListener('touchend', go, { passive: true });
}

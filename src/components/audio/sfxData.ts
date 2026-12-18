import type { Blip } from './chip';

export type Sound =
  | 'rattle'
  | 'stop'
  | 'hit'
  | 'heavyHit'
  | 'miss'
  | 'hurt'
  | 'crit'
  | 'chime'
  | 'victory'
  | 'defeat'
  | 'select'
  | 'reveal';

const p = (f: string, at: number, len: number, vol: number, duty = 0.5, to?: string): Blip => ({
  wave: 'pulse',
  f,
  at,
  len,
  vol,
  duty,
  ...(to ? { to } : {}),
});
const n = (at: number, len: number, vol: number, filter: Blip['filter']): Blip => ({
  wave: 'noise',
  at,
  len,
  vol,
  ...(filter ? { filter } : {}),
});

const RATTLE_PITCH = [2500, 3600, 2800, 4200, 3000, 3800, 2600];

/** Everything except `victory`, which is a tune (see tunes.ts). */
export const BLIPS: Record<Exclude<Sound, 'victory'>, Blip[]> = {
  rattle: RATTLE_PITCH.map((f, i) => n(i * 0.11 + (i % 2) * 0.02, 0.035, 0.14, ['bandpass', f])),
  stop: [n(0, 0.025, 0.2, ['highpass', 4000]), p('C6', 0.025, 0.09, 0.1, 0.25, 'E6')],
  hit: [p('A4', 0, 0.13, 0.16, 0.25, 'A3'), n(0, 0.07, 0.14, ['lowpass', 1800])],
  heavyHit: [
    { wave: 'tri', f: 'A2', to: 'A1', at: 0, len: 0.32, vol: 0.34 },
    n(0, 0.24, 0.26, ['bandpass', 900, 300]),
    p('E3', 0, 0.2, 0.12, 0.125, 'E2'),
  ],
  miss: [p('E5', 0, 0.3, 0.12, 0.25, 'A3')],
  hurt: [p('E4', 0, 0.22, 0.14, 0.5, 'C3'), p('B3', 0.12, 0.22, 0.1, 0.25, 'G2')],
  crit: [
    ...['C5', 'E5', 'G5', 'C6', 'E6', 'G6'].map((f, i) => p(f, i * 0.055, 0.07, 0.11, 0.25)),
    p('C7', 0.33, 0.25, 0.1, 0.5),
    { wave: 'tri', f: 'C4', at: 0.33, len: 0.25, vol: 0.2 },
  ],
  chime: [p('G5', 0, 0.1, 0.1), p('B5', 0.08, 0.1, 0.1), p('D6', 0.16, 0.28, 0.1)],
  defeat: [
    p('G4', 0, 0.18, 0.13, 0.25),
    p('Eb4', 0.2, 0.18, 0.13, 0.25),
    p('C4', 0.4, 0.18, 0.13, 0.25),
    p('G3', 0.6, 0.55, 0.13, 0.25, 'E3'),
    { wave: 'tri', f: 'C3', at: 0.6, len: 0.55, vol: 0.22, to: 'A2' },
  ],
  select: [p('A5', 0, 0.035, 0.05)],
  reveal: [n(0, 0.26, 0.12, ['bandpass', 400, 3500]), p('C5', 0, 0.2, 0.05, 0.125, 'C6')],
};

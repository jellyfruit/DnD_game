import { rep, seq } from './notes';
import type { Tune } from './sequencer';

/** Original loops, written for this game. One bar is 16 steps (sixteenth notes). */
export type TuneName = 'explore' | 'battle' | 'boss';

/** Relaxed and bright, C major, 8 bars. */
const explore: Tune = {
  bpm: 100,
  channels: {
    pulse1: seq(`
      E5:2 G5:2 C6:4 B5:2 G5:2 E5:4
      A5:4 G5:2 E5:2 C5:4 E5:4
      F5:2 A5:2 C6:4 A5:2 F5:2 A5:4
      G5:4 B5:4 D6:4 -:4
      C6:2 B5:2 G5:2 E5:2 G5:4 C5:4
      E5:2 G5:2 B5:4 G5:2 E5:2 B4:4
      A5:4 G5:2 F5:2 E5:4 D5:4
      D5:2 G5:2 B5:4 D6:8`),
    pulse2: seq(`
      ${'C4:2 E4:2 G4:2 E4:2 '.repeat(2)}
      ${'A3:2 C4:2 E4:2 C4:2 '.repeat(2)}
      ${'F3:2 A3:2 C4:2 A3:2 '.repeat(2)}
      ${'G3:2 B3:2 D4:2 B3:2 '.repeat(2)}
      ${'C4:2 E4:2 G4:2 E4:2 '.repeat(2)}
      ${'E3:2 G3:2 B3:2 G3:2 '.repeat(2)}
      ${'F3:2 A3:2 C4:2 A3:2 '.repeat(2)}
      ${'G3:2 B3:2 D4:2 B3:2 '.repeat(2)}`),
    tri: seq(`
      C3:4 G3:4 C3:4 G3:4  A2:4 E3:4 A2:4 E3:4
      F2:4 C3:4 F2:4 C3:4  G2:4 D3:4 G2:4 D3:4
      C3:4 G3:4 C3:4 G3:4  E2:4 B2:4 E2:4 B2:4
      F2:4 C3:4 F2:4 C3:4  G2:4 D3:4 G2:4 D3:4`),
    noise: rep('h:4 -:4 h:4 -:4', 8),
  },
};

/** Upbeat and bouncy, G major, 8 bars. */
const battle: Tune = {
  bpm: 140,
  duty: { pulse1: 0.5, pulse2: 0.125 },
  channels: {
    pulse1: seq(`
      G5:2 G5:2 B5:2 D6:2 B5:2 G5:2 D5:4
      F#5:2 F#5:2 A5:2 D6:2 A5:2 F#5:2 D5:4
      E5:2 G5:2 B5:2 E6:2 B5:2 G5:2 E5:4
      E5:2 G5:2 C6:2 E6:2 D6:4 C6:4
      D6:2 B5:2 G5:2 B5:2 D6:2 B5:2 G5:4
      A5:2 D6:2 F#6:2 D6:2 A5:4 F#5:4
      C6:2 E6:2 G6:2 E6:2 C6:2 G5:2 E5:4
      D6:4 C6:2 B5:2 A5:4 D5:4`),
    pulse2: seq(`
      ${'-:2 B4:2 -:2 D5:2 '.repeat(2)}
      ${'-:2 F#4:2 -:2 A4:2 '.repeat(2)}
      ${'-:2 G4:2 -:2 B4:2 '.repeat(2)}
      ${'-:2 E4:2 -:2 G4:2 '.repeat(2)}
      ${'-:2 B4:2 -:2 D5:2 '.repeat(2)}
      ${'-:2 F#4:2 -:2 A4:2 '.repeat(2)}
      ${'-:2 E4:2 -:2 G4:2 '.repeat(2)}
      ${'-:2 F#4:2 -:2 A4:2 '.repeat(2)}`),
    tri: seq(`
      ${'G2:2 G2:2 G3:2 G2:2 '.repeat(2)}
      ${'D3:2 D3:2 D4:2 D3:2 '.repeat(2)}
      ${'E2:2 E2:2 E3:2 E2:2 '.repeat(2)}
      ${'C3:2 C3:2 C4:2 C3:2 '.repeat(2)}
      ${'G2:2 G2:2 G3:2 G2:2 '.repeat(2)}
      ${'D3:2 D3:2 D4:2 D3:2 '.repeat(2)}
      ${'C3:2 C3:2 C4:2 C3:2 '.repeat(2)}
      ${'D3:2 D3:2 D4:2 D3:2 '.repeat(2)}`),
    noise: rep('k:2 h:2 h:2 h:2 s:2 h:2 h:2 h:2', 8),
  },
};

/** Tense and driving, D minor, 8 bars. */
const boss: Tune = {
  bpm: 150,
  duty: { pulse1: 0.25, pulse2: 0.125 },
  channels: {
    pulse1: seq(`
      D5:2 -:2 D5:2 F5:2 A5:4 G5:2 F5:2
      E5:2 -:2 E5:2 G5:2 Bb5:4 A5:2 G5:2
      D6:4 C6:2 Bb5:2 A5:4 F5:4
      E5:2 A5:2 C#6:2 E6:2 D6:4 C#6:4
      D6:2 -:2 D6:2 C6:2 Bb5:2 A5:2 G5:2 F5:2
      G5:2 Bb5:2 D6:4 C6:2 Bb5:2 A5:4
      C#6:2 E6:2 A6:4 G6:2 E6:2 C#6:4
      E6:4 D6:2 C#6:2 A5:2 -:2 A5:2 -:2`),
    pulse2: seq(`
      ${'D4:2 A4:2 '.repeat(4)}
      ${'D4:2 A4:2 '.repeat(4)}
      ${'Bb3:2 F4:2 '.repeat(4)}
      ${'A3:2 E4:2 '.repeat(4)}
      ${'D4:2 A4:2 '.repeat(4)}
      ${'G3:2 D4:2 '.repeat(4)}
      ${'A3:2 E4:2 '.repeat(4)}
      ${'A3:2 E4:2 '.repeat(4)}`),
    tri: seq(`
      ${'D2:2 D2:2 D3:2 D2:2 '.repeat(2)}
      ${'D2:2 D2:2 D3:2 D2:2 '.repeat(2)}
      ${'Bb1:2 Bb1:2 Bb2:2 Bb1:2 '.repeat(2)}
      ${'A1:2 A1:2 A2:2 A1:2 '.repeat(2)}
      ${'D2:2 D2:2 D3:2 D2:2 '.repeat(2)}
      ${'G1:2 G1:2 G2:2 G1:2 '.repeat(2)}
      ${'A1:2 A1:2 A2:2 A1:2 '.repeat(2)}
      ${'A1:2 A1:2 A2:2 A1:2 '.repeat(2)}`),
    noise: rep('k:2 h:2 k:2 h:2 s:2 h:2 k:2 s:2', 8),
  },
};

export const TUNES: Record<TuneName, Tune> = { explore, battle, boss };

/** Short jingles played once through the sound effects. 4 bars of 4/4 for the fanfare. */
export const FANFARE: Tune = {
  bpm: 176,
  channels: {
    pulse1: seq(`
      C5:2 E5:2 G5:2 C6:2 G5:2 C6:2 E6:4
      D6:2 F6:2 D6:2 B5:2 G5:4 B5:4
      A5:2 C6:2 E6:2 A6:2 G6:2 E6:2 C6:2 E6:2
      G6:4 E6:2 G6:2 C7:8`),
    pulse2: seq(`
      E4:2 G4:2 E4:2 G4:2 E4:2 G4:2 G4:4
      F4:2 A4:2 F4:2 G4:2 D4:4 G4:4
      C5:2 E5:2 C5:2 E5:2 C5:2 E5:2 C5:2 E5:2
      E5:4 C5:2 E5:2 E5:8`),
    tri: seq(`
      C3:4 C3:4 C3:4 G3:4
      G2:4 G2:4 G2:4 G3:4
      A2:4 A2:4 A2:4 E3:4
      G2:4 C3:4 C3:8`),
    noise: seq(`
      k:2 h:2 s:2 h:2 k:2 h:2 s:4
      k:2 h:2 s:2 h:2 k:2 h:2 s:4
      k:2 h:2 s:2 h:2 k:2 h:2 s:2 h:2
      k:4 s:4 k:8`),
  },
};

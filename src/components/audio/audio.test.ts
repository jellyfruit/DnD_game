import { describe, expect, it } from 'vitest';
import { midiOf, noteFreq, rep, seq, stepsOf } from './notes';
import { hitToBlip } from './player';
import {
  advance,
  buildSchedule,
  CHANNELS,
  stepSeconds,
  stepTime,
  timeline,
  tuneLength,
} from './sequencer';
import { BLIPS } from './sfxData';
import { FANFARE, TUNES } from './tunes';

describe('notes', () => {
  it('maps note names to frequencies', () => {
    expect(noteFreq('A4')).toBeCloseTo(440, 5);
    expect(noteFreq('A5')).toBeCloseTo(880, 5);
    expect(noteFreq('C4')).toBeCloseTo(261.626, 2);
    expect(noteFreq('F#3')).toBeCloseTo(184.997, 2);
    expect(noteFreq('Bb3')).toBeCloseTo(233.082, 2);
  });
  it('treats rests and drum names as having no pitch', () => {
    expect(noteFreq(null)).toBeNull();
    expect(noteFreq('k')).toBeNull();
    expect(midiOf('H9')).toBeNull();
    expect(midiOf('C-1')).toBe(0);
  });
  it('parses the compact text form', () => {
    expect(seq('C5:2 -:4 E5')).toEqual([
      ['C5', 2],
      [null, 4],
      ['E5', 1],
    ]);
    expect(stepsOf(rep('C4:2 -:2', 3))).toBe(12);
  });
});

describe('sequencer', () => {
  it('has 60/bpm/4 seconds per step', () => {
    expect(stepSeconds(120)).toBeCloseTo(0.125, 6);
    expect(stepSeconds(100)).toBeCloseTo(0.15, 6);
  });
  it('places notes on their starting steps and drops rests', () => {
    expect(timeline(seq('C4:2 -:3 E4:1'))).toEqual([
      { step: 0, len: 2, note: 'C4' },
      { step: 5, len: 1, note: 'E4' },
    ]);
  });
  it('turns a step into a time from the loop start', () => {
    expect(stepTime(10, 8, 120)).toBeCloseTo(11, 6);
  });
  it('wraps to the next pass without a gap', () => {
    const total = 8;
    let c = { step: 0, loopStart: 5 };
    for (let i = 0; i < total; i++) c = advance(c, total, 120);
    expect(c.step).toBe(0);
    expect(c.loopStart).toBeCloseTo(5 + total * stepSeconds(120), 9);
    expect(advance({ step: 2, loopStart: 5 }, total, 120)).toEqual({ step: 3, loopStart: 5 });
  });
  it('groups every note by its start step', () => {
    const sched = buildSchedule({
      bpm: 100,
      channels: { pulse1: seq('C5:2 D5:2'), tri: seq('C3:4') },
    });
    expect(
      sched
        .get(0)
        ?.map((h) => h.channel)
        .sort(),
    ).toEqual(['pulse1', 'tri']);
    expect(sched.get(2)).toEqual([{ channel: 'pulse1', note: 'D5', len: 2 }]);
    expect(sched.get(1)).toBeUndefined();
  });
  it('reports mismatched channels as no length', () => {
    expect(
      tuneLength({ bpm: 100, channels: { pulse1: seq('C5:4'), tri: seq('C3:3') } }),
    ).toBeNull();
  });
});

describe('tunes', () => {
  const all = { ...TUNES, fanfare: FANFARE };
  it.each(Object.entries(all))('%s: channels line up and are whole bars', (_, tune) => {
    const len = tuneLength(tune);
    expect(len).not.toBeNull();
    expect((len ?? 0) % 16).toBe(0);
    for (const c of CHANNELS) expect(tune.channels[c]).toBeDefined();
  });
  it('loops are 8 to 16 bars at the asked tempos', () => {
    for (const t of Object.values(TUNES)) {
      const bars = (tuneLength(t) ?? 0) / 16;
      expect(bars).toBeGreaterThanOrEqual(8);
      expect(bars).toBeLessThanOrEqual(16);
    }
    expect([TUNES.explore.bpm, TUNES.battle.bpm, TUNES.boss.bpm]).toEqual([100, 140, 150]);
  });
  it('the fanfare is 4 bars', () => {
    expect(tuneLength(FANFARE)).toBe(64);
  });
  it('every pitched note and drum has a sound', () => {
    for (const tune of [...Object.values(TUNES), FANFARE]) {
      for (const hits of buildSchedule(tune).values()) {
        for (const h of hits) {
          if (h.channel !== 'noise') expect(noteFreq(h.note)).not.toBeNull();
          expect(hitToBlip(tune, h, 0)).not.toBeNull();
        }
      }
    }
  });
});

describe('sound effects', () => {
  it('define every sound but the fanfare, with valid pitches', () => {
    expect(Object.keys(BLIPS).sort()).toEqual(
      [
        'chime',
        'crit',
        'defeat',
        'heavyHit',
        'hit',
        'hurt',
        'miss',
        'rattle',
        'reveal',
        'select',
        'stop',
      ].sort(),
    );
    for (const list of Object.values(BLIPS)) {
      for (const b of list) {
        if (b.wave !== 'noise' && typeof b.f === 'string') expect(noteFreq(b.f)).not.toBeNull();
        if (typeof b.to === 'string') expect(noteFreq(b.to)).not.toBeNull();
      }
    }
  });
});

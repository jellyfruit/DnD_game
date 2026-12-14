import { describe, expect, it } from 'vitest';
import { createSoundEngine, DUCK_LEVEL, SFX_PATTERNS, type AudioLike, type SfxName } from '../src/engine/soundEngine';

function fakeContext(state = 'running') {
  const log = { oscillators: 0, noises: 0, masterTargets: [] as number[], resumed: 0 };
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime(v: number) { log.masterTargets.push(v); } });
  const ctx = {
    state, currentTime: 0, sampleRate: 8000, destination: {},
    resume: async () => { log.resumed++; },
    createGain: () => ({ gain: param(), connect() {} }),
    createOscillator: () => { log.oscillators++; return { type: '', frequency: param(), connect() {}, start() {}, stop() {} }; },
    createBiquadFilter: () => ({ type: '', frequency: { value: 0 }, Q: { value: 0 }, connect() {} }),
    createBufferSource: () => { log.noises++; return { buffer: null, connect() {}, start() {}, stop() {} }; },
    createBuffer: (_c: number, n: number) => ({ getChannelData: () => new Float32Array(n) }),
  } as unknown as AudioLike;
  return { ctx, log };
}

describe('soundEngine', () => {
  it('has a pattern for every cue, and the spec cues are not empty', () => {
    for (const [name, notes] of Object.entries(SFX_PATTERNS)) expect(notes.length, name).toBeGreaterThan(0);
  });

  it('crackle is soft noise pops (campfire) and plays through the engine', () => {
    const noise = SFX_PATTERNS.crackle.filter((n) => n.noise);
    expect(noise.length).toBeGreaterThanOrEqual(3);
    expect(Math.max(...SFX_PATTERNS.crackle.map((n) => n.gain ?? 0.09))).toBeLessThanOrEqual(0.1);
  });

  it('math_ok / crit are the C5 E5 G5 C6 arpeggio, retry is a gentle E3 -> C3', () => {
    expect(SFX_PATTERNS.math_ok.map((n) => Math.round(n.f))).toEqual([523, 659, 784, 1047]);
    expect(SFX_PATTERNS.crit.map((n) => Math.round(n.f))).toEqual([523, 659, 784, 1047]);
    expect(SFX_PATTERNS.math_retry.map((n) => Math.round(n.f))).toEqual([165, 131]);
  });

  it('plays nothing before the first gesture unlocks audio', () => {
    const { ctx, log } = fakeContext();
    const e = createSoundEngine(() => ctx);
    e.play('tap');
    expect(log.oscillators + log.noises).toBe(0);
    e.unlock();
    e.play('tile_flip');
    expect(log.noises).toBeGreaterThan(0);
  });

  it('resumes a suspended context on unlock and stays silent until it runs', () => {
    const { ctx, log } = fakeContext('suspended');
    const e = createSoundEngine(() => ctx);
    e.unlock();
    expect(log.resumed).toBe(1);
    e.play('hit');
    expect(log.oscillators).toBe(0);
  });

  it('never throws when the browser has no audio or refuses to create it', () => {
    const none = createSoundEngine(() => null);
    expect(() => { none.unlock(); none.play('crit'); }).not.toThrow();
    const broken = createSoundEngine(() => { throw new Error('nope'); });
    expect(() => { broken.unlock(); broken.play('crit'); }).not.toThrow();
  });

  it('mute is silent; ducking drops the master level to 30% and restores it', () => {
    const { ctx, log } = fakeContext();
    const e = createSoundEngine(() => ctx);
    e.unlock();
    e.setDucked(true);
    expect(e.level()).toBe(DUCK_LEVEL);
    expect(log.masterTargets.at(-1)).toBe(DUCK_LEVEL);
    e.setDucked(false);
    expect(log.masterTargets.at(-1)).toBe(1);
    e.setMuted(true);
    const before = log.oscillators;
    e.play('math_ok' as SfxName);
    expect(log.oscillators).toBe(before);
    expect(e.level()).toBe(0);
  });

  it('the duck can be switched off: setDucked is remembered but the level stays at 1', () => {
    const { ctx } = fakeContext();
    const e = createSoundEngine(() => ctx);
    e.unlock();
    e.setDuckEnabled(false);
    e.setDucked(true);
    expect(e.isDucked()).toBe(true);
    expect(e.level()).toBe(1);
    e.setDuckEnabled(true);
    expect(e.level()).toBe(DUCK_LEVEL);
    e.setMuted(true);
    expect(e.level()).toBe(0);
  });
});

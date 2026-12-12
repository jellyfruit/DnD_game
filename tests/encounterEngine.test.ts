import { describe, expect, it } from 'vitest';
import { damageFor, isDamaging, resolveChoice, startEncounter, unbrokenLayers } from '../src/engine/encounterEngine';
import type { ChoiceSpec } from '../src/types/engine';
import { stageCartridge } from './helpers';

const cart = stageCartridge();
const keeperScene = cart.scenes['twin-guardian'];
const blobScene = cart.scenes['bouncy-blob'];
const choice = (scene: typeof keeperScene, id: string): ChoiceSpec => scene.choices.find((c) => c.id === id)!;
const win = { success: true, miracleTriumph: false };
const nat20 = { success: true, miracleTriumph: true };
const lose = { success: false, miracleTriumph: false };
const hero = { tags: [] as string[] };

describe('startEncounter', () => {
  it('builds runtime state from the scene and never touches cartridge data', () => {
    const s = startEncounter(keeperScene)!;
    expect(s.targetVitality).toBe(3);
    expect(s.shieldLayers.map((l) => [l.id, l.hp, l.isBroken])).toEqual([['shell', 1, false], ['veil', 1, false]]);
    s.shieldLayers[0].hp = 0;
    expect(startEncounter(keeperScene)!.shieldLayers[0].hp).toBe(1);
  });
  it('is null for scenes without a target', () => {
    expect(startEncounter(cart.scenes.start)).toBeNull();
  });
});

describe('damage', () => {
  it('defaults to 1, 0 stays 0, a natural 20 adds 1 only to damaging checks', () => {
    expect(damageFor({}, false)).toBe(1);
    expect(damageFor({ damage: 2 }, true)).toBe(3);
    expect(damageFor({ damage: 0 }, true)).toBe(0);
    expect(isDamaging({ stat: 'might' })).toBe(true);
    expect(isDamaging({ stat: 'might', damage: 0 })).toBe(false);
    expect(isDamaging({ damage: 1 })).toBe(false);
  });
});

describe('resolveChoice: shields', () => {
  it('deflects a choice the layer is not weak to: no damage, no cost, stay', () => {
    const s = startEncounter(blobScene)!;
    const r = resolveChoice(s, choice(blobScene, 'smash'), hero, win);
    expect(r.effect).toEqual({ kind: 'deflected', hintLayerIds: ['skin'] });
    expect(r.state!.shieldLayers[0].hp).toBe(1);
    expect(r.nextSceneId).toBeNull();
    expect(r.heroVitalityCost).toBe(0);
    expect(r.completed).toBe(false);
  });
  it('a matching stat breaks the layer first, then pips drop', () => {
    let s = startEncounter(blobScene)!;
    const poke = choice(blobScene, 'poke');
    const r1 = resolveChoice(s, poke, hero, win);
    expect(r1.effect).toMatchObject({ kind: 'shield_hit', layerId: 'skin', broken: true });
    expect(r1.state!.targetVitality).toBe(2);
    s = r1.state!;
    const r2 = resolveChoice(s, choice(blobScene, 'smash'), hero, win);
    expect(r2.effect).toMatchObject({ kind: 'target_hit', damage: 1, defeated: false });
    expect(r2.state!.targetVitality).toBe(1);
    expect(r2.nextSceneId).toBeNull();
    const r3 = resolveChoice(r2.state!, choice(blobScene, 'smash'), hero, win);
    expect(r3.effect).toMatchObject({ kind: 'target_hit', defeated: true });
    expect(r3.nextSceneId).toBe('clue-yard');
    expect(r3.completed).toBe(true);
  });
  it('breaksShieldLayerId only hits that layer; the other can be cracked in any order', () => {
    const s = startEncounter(keeperScene)!;
    const veil = resolveChoice(s, choice(keeperScene, 'puzzle'), hero, win);
    expect(veil.effect).toMatchObject({ kind: 'shield_hit', layerId: 'veil', broken: true });
    const shell = resolveChoice(veil.state!, choice(keeperScene, 'hammer'), hero, win);
    expect(unbrokenLayers(shell.state!)).toHaveLength(0);
    // the hammer aimed at the veil would bounce
    const again = resolveChoice(s, { ...choice(keeperScene, 'hammer'), breaksShieldLayerId: 'veil' }, hero, win);
    expect(again.effect.kind).toBe('deflected');
  });
  it('an unaimed strike cannot touch pips while a layer stands, even if it counters nothing', () => {
    const s = startEncounter(keeperScene)!;
    expect(resolveChoice(s, choice(keeperScene, 'strike'), hero, win).effect.kind).toBe('deflected');
  });
  it('a hero counterTag also cracks a layer', () => {
    const s = startEncounter(keeperScene)!;
    const tagged = { ...s, shieldLayers: s.shieldLayers.map((l) => (l.id === 'shell' ? { ...l, counterTags: ['sparky'] } : l)) };
    const r = resolveChoice(tagged, choice(keeperScene, 'strike'), { tags: ['sparky'] }, win);
    expect(r.effect).toMatchObject({ kind: 'shield_hit', layerId: 'shell' });
  });
  it('a natural 20 hits for +1 but extra shield damage is not carried over', () => {
    const s = startEncounter(keeperScene)!;
    const r = resolveChoice(s, choice(keeperScene, 'hammer'), hero, nat20);
    expect(r.damageDealt).toBe(1);
    expect(r.state!.targetVitality).toBe(3);
  });
});

describe('resolveChoice: pips, fail-forward and routes', () => {
  const open = (scene: typeof keeperScene) => ({ ...startEncounter(scene)!, shieldLayers: [] });
  it('a natural 20 removes an extra pip and never goes below zero', () => {
    const r = resolveChoice({ ...open(keeperScene), targetVitality: 1 }, choice(keeperScene, 'strike'), hero, nat20);
    expect(r.state!.targetVitality).toBe(0);
    expect(r.damageDealt).toBe(1);
    expect(r.nextSceneId).toBe('rest');
  });
  it('failure costs the hero vitality and stays unless failNextSceneId exists', () => {
    const s = startEncounter(keeperScene)!;
    const r = resolveChoice(s, choice(keeperScene, 'strike'), hero, lose);
    expect(r).toMatchObject({ effect: { kind: 'fail' }, heroVitalityCost: 2, nextSceneId: null, completed: false });
    const r2 = resolveChoice(s, { ...choice(keeperScene, 'strike'), failNextSceneId: 'start' }, hero, lose);
    expect(r2.nextSceneId).toBe('start');
  });
  it('damage 0 success leaves by successNextSceneId (approved by David 2026-12-12)', () => {
    const s = startEncounter(blobScene)!;
    const r = resolveChoice(s, choice(blobScene, 'hello'), hero, win);
    expect(r).toMatchObject({ effect: { kind: 'no_damage' }, nextSceneId: 'clue-yard', completed: true });
    expect(r.state!.targetVitality).toBe(2);
  });
  it('a pure story choice (no stat) needs no roll and no target', () => {
    const r = resolveChoice(null, cart.scenes.start.choices[0], hero, null);
    expect(r).toMatchObject({ effect: { kind: 'no_target' }, nextSceneId: 'bouncy-blob', completed: true });
  });
  it('clues are granted on a success only', () => {
    const c = choice(cart.scenes['clue-yard'], 'look-ground');
    expect(resolveChoice(null, c, hero, win).grantsClueId).toBe('clue-a');
    expect(resolveChoice(null, c, hero, lose).grantsClueId).toBeNull();
  });
  it('does not mutate the input state', () => {
    const s = startEncounter(blobScene)!;
    const snapshot = JSON.stringify(s);
    resolveChoice(s, choice(blobScene, 'poke'), hero, win);
    expect(JSON.stringify(s)).toBe(snapshot);
  });
});

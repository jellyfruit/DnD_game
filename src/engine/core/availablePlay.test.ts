import { beforeAll, describe, expect, it } from 'vitest';
import type { Cartridge } from '../cartridge/types';
import type { Action } from './actions';
import { type AvailableAction, getAvailableActions } from './available';
import { atk, fightState, mapPlayer, patchMonster, setMonster, step } from './combatTestHelpers';
import { started } from './mapTestHelpers';
import { bag, enterEvent, eventTileState, stat, withSkill, withTrait } from './playTestHelpers';
import { reduce } from './reduce';
import type { GameState } from './state';
import { deepFreeze, mini } from './testHelpers';

let cart: Cartridge;
beforeAll(async () => {
  cart = await mini();
});

const NEW = [
  'useSkill',
  'breath',
  'pacify',
  'useItem',
  'cheer',
  'resolveEvent',
  'reroll',
  'declineReroll',
];

function toAction(a: AvailableAction): Action {
  switch (a.type) {
    case 'useSkill':
      return { type: 'useSkill', ...(a.targetId ? { targetId: a.targetId } : {}) };
    case 'useItem':
      return {
        type: 'useItem',
        itemId: a.itemId as string,
        ...(a.targetId ? { targetId: a.targetId } : {}),
      };
    case 'cheer':
      return { type: 'cheer', targetId: a.targetId as string };
    case 'reroll':
      return { type: 'reroll', source: a.source ?? 'skill', rolls: [10] };
    case 'pacify':
    case 'resolveEvent':
      return { type: a.type };
    default:
      return { type: a.type } as Action;
  }
}

const PROBES: Action[] = [
  { type: 'useSkill' },
  { type: 'breath' },
  { type: 'pacify' },
  { type: 'resolveEvent' },
  { type: 'reroll', source: 'skill' },
  { type: 'reroll', source: 'item' },
  { type: 'declineReroll' },
  { type: 'cheer', targetId: 'p2' },
  { type: 'useItem', itemId: 'tonic' },
];

function agrees(s: GameState, c: Cartridge): AvailableAction[] {
  const list = getAvailableActions(s, c);
  for (const a of list.filter((x) => NEW.includes(x.type))) {
    const rej = reduce(s, toAction(a), c).rejected;
    if (a.enabled) expect(rej, JSON.stringify(a)).toBeUndefined();
    else expect(rej?.code, JSON.stringify(a)).toBe(a.reason);
  }
  for (const probe of PROBES) {
    if (
      list.some(
        (x) => x.type === probe.type && (probe.type !== 'reroll' || x.source === probe.source),
      )
    )
      continue;
    expect(reduce(s, probe, c).rejected, JSON.stringify(probe)).toBeDefined();
  }
  return list;
}

const digital = (s: GameState): GameState => ({ ...s, diceMode: 'digital' });
const types = (l: AvailableAction[]) => l.map((a) => a.type);

describe('available play actions agree with reduce', () => {
  it('fight: attack skill, pacify, items', () => {
    const s = digital(bag(fightState(cart), 0, ['tonic', 'bomb']));
    const l = agrees(s, cart);
    expect(types(l)).toEqual([
      'attack',
      'useSkill',
      'pacify',
      'useItem',
      'useItem',
      'retreat',
      'setDiceMode',
    ]);
  });
  it('fight: a skill without energy is disabled with noEnergy', () => {
    const s = digital(stat(fightState(cart), 0, { energy: 0 }));
    expect(agrees(s, cart).find((a) => a.type === 'useSkill')).toMatchObject({
      enabled: false,
      reason: 'noEnergy',
    });
  });
  it('fight: heal lists each conscious player on the tile as a target', () => {
    const c = withSkill(cart, 'heal_ally');
    const s = digital(fightState(c, { count: 2 }));
    const l = agrees(s, c).filter((a) => a.type === 'useSkill');
    expect(l.map((a) => a.targetId)).toEqual(['p1', 'p2']);
    const ko = mapPlayer(s, 1, (p) => ({ ...p, ko: { turnsRemaining: 2 } }));
    expect(
      agrees(ko, c)
        .filter((a) => a.type === 'useSkill')
        .map((a) => a.targetId),
    ).toEqual(['p1']);
  });
  it('fight: steal, inspire, passive skills', () => {
    for (const id of ['steal_or_evade', 'inspire_party', 'stun_and_damage', 'heavy_smash']) {
      const c = withSkill(cart, id);
      expect(types(agrees(digital(fightState(c)), c))).toContain('useSkill');
    }
    const seer = withSkill(cart, 'reroll_or_hint');
    expect(types(agrees(digital(fightState(seer)), seer))).not.toContain('useSkill');
  });
  it('fight: breath, used or not; pacify gated', () => {
    const c = patchMonster(withTrait(cart, 'dragon_flame', { damage: 1 }), 'blob', { health: 9 });
    let s = digital(fightState(c));
    expect(agrees(s, c).find((a) => a.type === 'breath')).toMatchObject({ enabled: true });
    s = setMonster(s, { breathUsedBy: ['p1'], pacifyTried: true });
    const l = agrees(s, c);
    expect(l.find((a) => a.type === 'breath')).toMatchObject({ reason: 'breathUsed' });
    expect(l.find((a) => a.type === 'pacify')).toMatchObject({ reason: 'alreadyTried' });
    const boss = digital(fightState(cart, { enc: 'enc-boss' }));
    expect(agrees(boss, cart).find((a) => a.type === 'pacify')).toMatchObject({
      reason: 'unpacifiable',
    });
  });
  it('EXPLORE: heal, cheer, items', () => {
    const c = withSkill(cart, 'heal_ally', undefined, 'scout');
    let s = bag(started(c, 1, 2), 0, ['tonic']);
    s = stat(s, 0, { health: 3 });
    const l = agrees(s, c);
    expect(types(l)).toEqual(expect.arrayContaining(['useSkill', 'useItem', 'cheer', 'endTurn']));
    expect(types(agrees(stat(s, 0, { energy: 0 }), c))).toContain('cheer');
    expect(agrees(stat(s, 0, { energy: 0 }), c).find((a) => a.type === 'cheer')?.reason).toBe(
      'noEnergy',
    );
  });
  it('event tile: resolveEvent', () => {
    const c = cart;
    const s = digital(enterEvent(eventTileState(c, 'enc-trap'), c));
    expect(types(agrees(s, c))).toEqual(['resolveEvent', 'setDiceMode']);
  });
  it('reroll offer: only reroll per source and declineReroll', () => {
    const c = withSkill(cart, 'reroll_or_hint');
    const s = step(bag(fightState(c), 0, ['lucky-cookie']), c, atk(1)).state;
    const l = agrees(s, c);
    expect(l.map((a) => [a.type, a.source])).toEqual([
      ['reroll', 'skill'],
      ['reroll', 'item'],
      ['declineReroll', undefined],
    ]);
  });
});

describe('purity', () => {
  it('does not mutate frozen input', () => {
    const c = withSkill(cart, 'heal_ally');
    const s = deepFreeze(digital(fightState(c, { count: 2 })));
    expect(() => reduce(s, { type: 'useSkill', targetId: 'p2' }, c)).not.toThrow();
    const p = deepFreeze(digital(fightState(cart)));
    expect(() => reduce(p, { type: 'pacify' }, cart)).not.toThrow();
    const e = deepFreeze(digital(enterEvent(eventTileState(cart, 'enc-trap'), cart)));
    expect(() => reduce(e, { type: 'resolveEvent' }, cart)).not.toThrow();
  });
  it('is deterministic for a seed', () => {
    const run = () => reduce(digital(fightState(cart, { seed: 7 })), { type: 'attack' }, cart);
    expect(run()).toEqual(run());
  });
});

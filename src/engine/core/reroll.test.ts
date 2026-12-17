import { beforeAll, describe, expect, it } from 'vitest';
import type { Cartridge } from '../cartridge/types';
import type { Action } from './actions';
import { getAvailableActions } from './available';
import {
  atk,
  dodge,
  fightState,
  mapPlayer,
  monsterOf,
  setMonster,
  step,
} from './combatTestHelpers';
import { code, F, started, tile, withDeck, withTiles } from './mapTestHelpers';
import {
  bag,
  codeOf,
  enterEvent,
  eventTileState,
  resolve,
  stat,
  typesOf,
  withSkill,
} from './playTestHelpers';
import type { GameState } from './state';
import { mini } from './testHelpers';

let cart: Cartridge;
let seer: Cartridge;
beforeAll(async () => {
  cart = await mini();
  seer = withSkill(cart, 'reroll_or_hint');
});

const reroll = (source: 'skill' | 'item', ...rolls: number[]): Action => ({
  type: 'reroll',
  source,
  rolls,
});
const decline: Action = { type: 'declineReroll' };
const cookie = (s: GameState, i = 0) => bag(s, i, ['lucky-cookie']);

describe('offer after a failed attack', () => {
  it('is made to a reroll_or_hint archetype with energy, and blocks everything else', () => {
    const s = step(fightState(seer), seer, atk(1)).state;
    expect(s.rerollOffer).toMatchObject({
      playerId: 'p1',
      sources: ['skill'],
      context: { kind: 'attack' },
    });
    expect(s.rerollOffer?.result.success).toBe(false);
    expect(getAvailableActions(s, seer).map((a) => [a.type, a.source])).toEqual([
      ['reroll', 'skill'],
      ['declineReroll', undefined],
    ]);
    for (const a of [
      atk(10),
      { type: 'setDiceMode', mode: 'digital' },
      { type: 'pass' },
    ] as Action[]) {
      expect(codeOf(s, a, seer)).toBe('notAllowedNow');
    }
    expect(codeOf(s, reroll('item', 10), seer)).toBe('notAllowedNow');
  });
  it('is not made on success, without energy, or twice', () => {
    expect(step(fightState(seer), seer, atk(9)).state.rerollOffer).toBeNull();
    const dry = stat(fightState(seer), 0, { energy: 0 });
    expect(step(dry, seer, atk(1)).state.rerollOffer).toBeNull();
    const s = step(fightState(seer), seer, atk(1)).state;
    const again = step(s, seer, reroll('skill', 2)).state;
    expect(again.rerollOffer).toBeNull();
    expect(again.encounter?.pending).toEqual({ type: 'dodge', playerId: 'p1' });
  });
  it('is not made to other archetypes', () => {
    expect(step(fightState(cart), cart, atk(1)).state.rerollOffer).toBeNull();
  });
  it('reroll pays 1 energy, keeps the higher die and continues with the new result', () => {
    const open = mapPlayer(fightState(seer, { enc: 'enc-boss' }), 0, (p) => ({
      ...p,
      momentum: 1,
    }));
    const offered = step(open, seer, atk(1)).state;
    expect(offered.players[0]?.momentum).toBe(1);
    const r = step(offered, seer, reroll('skill', 9));
    expect(r.state.players[0]).toMatchObject({ energy: 2, momentum: 0 });
    expect(r.state.rerollOffer).toBeNull();
    expect(monsterOf(r.state)?.health).toBe(6);
    expect(typesOf(r.events)).toEqual(expect.arrayContaining(['rerolled', 'attackRolled']));
    const attacked = r.events.find((e) => e.type === 'attackRolled');
    expect(attacked).toMatchObject({ result: { natural: 9, rerolled: true, rolls: [1, 9] } });
  });
  it('a lower reroll keeps the first die', () => {
    const offered = step(fightState(seer), seer, atk(3)).state;
    const r = step(offered, seer, reroll('skill', 1));
    const attacked = r.events.find((e) => e.type === 'attackRolled');
    expect(attacked).toMatchObject({ result: { natural: 3, success: false } });
  });
  it('decline continues with the original result and updates momentum once', () => {
    const offered = step(fightState(seer), seer, atk(1)).state;
    const r = step(offered, seer, decline);
    expect(r.state.players[0]).toMatchObject({ energy: 3, momentum: 1 });
    expect(r.state.encounter?.pending).toEqual({ type: 'dodge', playerId: 'p1' });
    expect(typesOf(r.events)).toContain('rerollDeclined');
  });
  it('a reroll needs a manual die in manual mode', () => {
    const offered = step(fightState(seer), seer, atk(1)).state;
    expect(codeOf(offered, { type: 'reroll', source: 'skill' }, seer)).toBe('needManualRoll');
  });
});

describe('item source', () => {
  it('a lucky cookie is offered, consumed, and can sit beside the skill source', () => {
    const only = step(cookie(fightState(cart)), cart, atk(1)).state;
    expect(only.rerollOffer?.sources).toEqual(['item']);
    const r = step(only, cart, reroll('item', 8));
    expect(r.state.players[0]?.bag).toEqual([]);
    expect(r.state.players[0]?.energy).toBe(3);
    const both = step(cookie(fightState(seer)), seer, atk(1)).state;
    expect(both.rerollOffer?.sources).toEqual(['skill', 'item']);
    expect(getAvailableActions(both, seer).map((a) => a.source)).toEqual([
      'skill',
      'item',
      undefined,
    ]);
    expect(step(both, seer, reroll('item', 8)).state.players[0]).toMatchObject({
      energy: 3,
      bag: [],
    });
  });
  it('only one cookie is spent', () => {
    const two = bag(fightState(cart), 0, ['lucky-cookie', 'tonic', 'lucky-cookie']);
    const offered = step(two, cart, atk(1)).state;
    expect(step(offered, cart, reroll('item', 8)).state.players[0]?.bag).toEqual([
      'tonic',
      'lucky-cookie',
    ]);
  });
});

describe('continuations', () => {
  it('dodge: a rerolled dodge avoids the damage; declining takes it', () => {
    const s = step(fightState(seer, { enc: 'enc-boss' }), seer, atk(1)).state;
    const fail = step(s, seer, decline).state;
    expect(fail.encounter?.pending).toEqual({ type: 'dodge', playerId: 'p1' });
    const dodged = step(fail, seer, dodge(1)).state;
    expect(dodged.rerollOffer).toMatchObject({ context: { kind: 'dodge', playerId: 'p1' } });
    const saved = step(dodged, seer, reroll('skill', 10));
    expect(saved.state.players[0]?.health).toBe(6);
    expect(saved.state.encounter?.summary?.outcome).toBe('roundOver');
    expect(typesOf(saved.events)).toContain('dodgeRolled');
    const hit = step(dodged, seer, decline);
    expect(hit.state.players[0]?.health).toBe(4);
    expect(hit.state.players[0]?.momentum).toBe(2);
  });
  it('dodge: the target is offered the reroll, not the active player', () => {
    const c = withSkill(cart, 'reroll_or_hint', undefined, 'scout');
    let s = fightState(c, { count: 2, enc: 'enc-boss' });
    s = setMonster(s, { targetId: 'p2', focusId: 'p2' });
    s = mapPlayer(s, 0, (p) => ({ ...p, energy: 0 }));
    const dodged = step(step(s, c, atk(9)).state, c, dodge(1)).state;
    expect(dodged.rerollOffer?.playerId).toBe('p2');
  });
  it('pacify: a rerolled pacify can win', () => {
    const offered = step(fightState(seer), seer, { type: 'pacify', rolls: [1] }).state;
    expect(offered.rerollOffer).toMatchObject({ context: { kind: 'pacify' } });
    expect(monsterOf(offered)?.pacifyTried).toBe(true);
    const r = step(offered, seer, reroll('skill', 10));
    expect(r.state.encounter?.summary?.outcome).toBe('won');
    expect(typesOf(r.events)).toContain('pacified');
    const lost = step(offered, seer, decline);
    expect(typesOf(lost.events)).toContain('pacifyFailed');
  });
  it('event: a rerolled trap check succeeds', () => {
    const s = enterEvent(cookie(eventTileState(cart, 'enc-trap')), cart);
    const offered = step(s, cart, resolve(1)).state;
    expect(offered.rerollOffer).toMatchObject({ context: { kind: 'event' }, sources: ['item'] });
    const r = step(offered, cart, reroll('item', 6));
    expect(r.state.players[0]?.health).toBe(6);
    expect(r.state.encounter?.summary?.outcome).toBe('event');
    const failed = step(offered, cart, decline);
    expect(failed.state.players[0]?.health).toBe(4);
  });
  it('breach: a rerolled breach opens the wall; declining ends the turn', () => {
    const walled = withDeck(
      withTiles(started(seer, 1, 2), tile(3, 3, [F, F, F, F], { kind: 'camp' })),
      ['hall'],
    );
    const s: GameState = { ...walled, diceMode: 'manual' };
    const breach = (n: number): Action => ({ type: 'breach', dir: 1, rolls: [n] });
    const offered = step(s, seer, breach(1)).state;
    expect(offered.rerollOffer).toMatchObject({ context: { kind: 'breach', dir: 1 } });
    expect(offered.turn.current).toBe(0);
    const open = step(offered, seer, reroll('skill', 9));
    expect(open.state.phase).toBe('TILE_PREVIEW');
    expect(open.state.map.tiles['3,3']?.exits[1]).toBe(true);
    const shut = step(offered, seer, decline);
    expect(shut.state.phase).toBe('EXPLORE');
    expect(shut.state.turn.current).toBe(1);
    expect(shut.state.players[0]?.momentum).toBe(1);
    expect(code(offered, breach(9), seer)).toBe('notAllowedNow');
  });
  it('a reroll without an offer is not allowed', () => {
    expect(codeOf(fightState(seer), reroll('skill', 5), seer)).toBe('notAllowedNow');
    expect(codeOf(fightState(seer), decline, seer)).toBe('notAllowedNow');
  });
});

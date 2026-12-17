import { beforeAll, describe, expect, it } from 'vitest';
import type { Cartridge } from '../cartridge/types';
import { getAvailableActions } from './available';
import { mapPlayer, step } from './combatTestHelpers';
import {
  codeOf,
  enterEvent,
  eventTileState,
  patchEvent,
  resolve,
  stat,
  typesOf,
  withTrait,
} from './playTestHelpers';
import { mini } from './testHelpers';

let cart: Cartridge;
beforeAll(async () => {
  cart = await mini();
});

const close = { type: 'closeSummary' } as const;
const tileOf = (s: ReturnType<typeof eventTileState>) => s.map.tiles['3,4'];

describe('entering an event tile', () => {
  it('starts an encounter with the event', () => {
    const s = enterEvent(eventTileState(cart, 'enc-gate'), cart);
    expect(s.phase).toBe('ENCOUNTER');
    expect(s.encounter).toMatchObject({ encounterId: 'enc-gate', event: { eventId: 'gate' } });
    expect(getAvailableActions(s, cart).map((a) => a.type)).toEqual([
      'resolveEvent',
      'setDiceMode',
    ]);
  });
  it('a failed condition turns the tile into an empty one: resolved, no summary', () => {
    const c = patchEvent(cart, 'gate', { condition: { type: 'hasFlag', flag: 'key' } });
    const s = enterEvent(eventTileState(c, 'enc-gate'), c);
    expect(s.phase).toBe('EXPLORE');
    expect(s.encounter).toBeNull();
    expect(tileOf(s)?.resolved).toBe(true);
    const open = enterEvent({ ...eventTileState(c, 'enc-gate'), flags: ['key'] }, c);
    expect(open.phase).toBe('ENCOUNTER');
  });
  it('conditions look at the active player (items, race, stats)', () => {
    const c = patchEvent(cart, 'gate', { condition: { type: 'statAtLeast', stat: 3, value: 3 } });
    expect(enterEvent(eventTileState(c, 'enc-gate'), c).phase).toBe('EXPLORE');
    const strong = mapPlayer(eventTileState(c, 'enc-gate'), 0, (p) => ({
      ...p,
      stats: [1, 1, 1, 3],
    }));
    expect(enterEvent(strong, c).phase).toBe('ENCOUNTER');
  });
});

describe('resolveEvent without a check', () => {
  it('applies the effects, shows a summary and passes the turn on close', () => {
    const s = enterEvent(eventTileState(cart, 'enc-gate', 2), cart);
    const r = step(s, cart, resolve());
    expect(r.state.flags).toContain('gate-open');
    expect(r.state.encounter?.summary).toMatchObject({ outcome: 'event' });
    expect(tileOf(r.state)?.resolved).toBe(true);
    expect(typesOf(r.events)).toEqual(['eventResolved', 'effectsApplied', 'combatEnded']);
    expect(codeOf(r.state, resolve(), cart)).toBe('notAllowedNow');
    const closed = step(r.state, cart, close).state;
    expect(closed.phase).toBe('EXPLORE');
    expect(closed.turn.current).toBe(1);
    expect(closed.encounter).toBeNull();
  });
  it('treasure gives gold, +1 more to a stone_craft race', () => {
    const gold = (c: Cartridge) => {
      const s = enterEvent(eventTileState(c, 'enc-chest'), c);
      return step(s, c, resolve()).state.players[0]?.gold;
    };
    expect(gold(cart)).toBe(5);
    expect(gold(withTrait(cart, 'stone_craft'))).toBe(6);
  });
  it('a non-treasure event gets no stone_craft gold', () => {
    const c = withTrait(cart, 'stone_craft');
    const r = step(enterEvent(eventTileState(c, 'enc-gate'), c), c, resolve());
    expect(r.state.players[0]?.gold).toBe(3);
  });
});

describe('resolveEvent with a check', () => {
  const trap = () => enterEvent(eventTileState(cart, 'enc-trap'), cart);
  it('success applies onSuccess; a crit adds onCrit', () => {
    const ok = step(trap(), cart, resolve(5));
    expect(ok.state.players[0]).toMatchObject({ health: 6, gold: 3 });
    expect(ok.events.find((e) => e.type === 'eventResolved')).toMatchObject({ outcome: 'success' });
    const crit = step(trap(), cart, resolve(10));
    expect(crit.state.players[0]?.gold).toBe(4);
    expect(crit.events.find((e) => e.type === 'eventResolved')).toMatchObject({ outcome: 'crit' });
  });
  it('failure applies onFail with a failNarration line and builds momentum', () => {
    const r = step(trap(), cart, resolve(1));
    expect(r.state.players[0]).toMatchObject({ health: 4, momentum: 1 });
    expect(r.events.find((e) => e.type === 'eventFailed')).toMatchObject({
      text: 'narration.pit-trap.fail',
    });
    expect(r.state.encounter?.summary?.outcome).toBe('event');
  });
  it('momentum and inspiration count; the need is listed', () => {
    const s = stat(trap(), 0, { momentum: 2 });
    expect(getAvailableActions(s, cart)[0]).toMatchObject({ type: 'resolveEvent', need: 2 });
    expect(step(s, cart, resolve(2)).state.players[0]?.health).toBe(6);
    const inspired = stat(trap(), 0, { inspired: { bonus: 0 } });
    expect(step(inspired, cart, resolve(1, 5)).state.players[0]).toMatchObject({
      health: 6,
      inspired: null,
    });
  });
  it('a manual roll is required in manual mode', () => {
    expect(codeOf(trap(), { type: 'resolveEvent' }, cart)).toBe('needManualRoll');
  });
  it('lucky_step gives advantage on a trap, but not on another check', () => {
    const lucky = withTrait(cart, 'lucky_step');
    const s = enterEvent(eventTileState(lucky, 'enc-trap'), lucky);
    expect(codeOf(s, resolve(5), lucky)).toBe('needManualRoll');
    expect(step(s, lucky, resolve(1, 5)).state.players[0]?.health).toBe(6);
    const plain = patchEvent(lucky, 'pit-trap', { trap: false });
    const p = enterEvent(eventTileState(plain, 'enc-trap'), plain);
    expect(step(p, plain, resolve(5)).state.players[0]?.health).toBe(6);
  });
  it('stone_craft reduces each negative health change on a trap by 1', () => {
    const stone = withTrait(cart, 'stone_craft');
    const s = enterEvent(eventTileState(stone, 'enc-trap'), stone);
    expect(step(s, stone, resolve(1)).state.players[0]?.health).toBe(5);
    const notTrap = patchEvent(stone, 'pit-trap', { trap: false });
    const n = enterEvent(eventTileState(notTrap, 'enc-trap'), notTrap);
    expect(step(n, notTrap, resolve(1)).state.players[0]?.health).toBe(4);
  });
  it('a trap that knocks the last player out is defeat', () => {
    const s = stat(trap(), 0, { health: 2 });
    expect(step(s, cart, resolve(1)).state.phase).toBe('DEFEAT');
  });
});

describe('repeatable events', () => {
  it('stay unresolved and trigger again; one-shot events do not', () => {
    const c = patchEvent(cart, 'chest', { repeatable: true });
    let s = enterEvent(eventTileState(c, 'enc-chest', 2), c);
    s = step(step(s, c, resolve()).state, c, close).state;
    expect(tileOf(s)?.resolved).toBe(false);
    const again = enterEvent(
      mapPlayer({ ...s, turn: { ...s.turn, current: 1, movesLeft: 3 } }, 1, (p) => p),
      c,
    );
    expect(again.phase).toBe('ENCOUNTER');
    let o = enterEvent(eventTileState(cart, 'enc-chest', 2), cart);
    o = step(step(o, cart, resolve()).state, cart, close).state;
    expect(tileOf(o)?.resolved).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import { started } from './mapTestHelpers';
import { reduce } from './reduce';
import { miniRoom } from './testHelpers';

describe('room map: locked doors and random marks (W8, M9, M10)', () => {
  it('a locked door opens once its condition is met, and the room behind is seen', async () => {
    const cart = await miniRoom();
    const s = started(cart);
    expect(s.map.tiles['2,4']?.resolved).toBe(false);
    const r = reduce(s, { type: 'useThing', at: { row: 1, col: 1 } }, cart);
    expect(r.state.map.tiles['2,4']?.resolved).toBe(true);
    expect(r.events).toContainEqual({ type: 'doorOpened', cell: { row: 2, col: 4 } });
    expect(r.state.map.seen).toContain('2,5');
  });

  it('a random mark draws from the encounter deck the first time it is seen, once', async () => {
    const cart = await miniRoom();
    const s = started(cart);
    expect(s.map.tiles['5,5']).toMatchObject({ kind: 'random', resolved: false });
    const r = reduce(s, { type: 'move', to: { row: 5, col: 2 } }, cart);
    const drawn = r.events.filter((e) => e.type === 'randomRevealed');
    expect(drawn).toHaveLength(1);
    const t = r.state.map.tiles['5,5'];
    expect(
      t?.resolved === true || ['monster', 'chest', 'event', 'puzzle'].includes(t?.kind ?? ''),
    ).toBe(true);
    if (t && !t.resolved) expect(t.encounterId).not.toBeNull();
    const again = reduce(r.state, { type: 'endTurn' }, cart);
    expect(again.events.filter((e) => e.type === 'randomRevealed')).toHaveLength(0);
  });

  it('the same seed draws the same thing', async () => {
    const cart = await miniRoom();
    const draw = () =>
      reduce(started(cart, 7), { type: 'move', to: { row: 5, col: 2 } }, cart).state.map.tiles[
        '5,5'
      ];
    expect(draw()).toEqual(draw());
  });
});

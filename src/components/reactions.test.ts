import { describe, expect, it } from 'vitest';
import { started } from '../engine/core/mapTestHelpers';
import { miniRoom } from '../engine/core/testHelpers';
import { reactionsOf } from './reactions';

describe('reactions on the room map (W12, M15)', () => {
  it('puts numbers and pops on the right cells', async () => {
    const cart = await miniRoom();
    const s = started(cart);
    const id = s.players[0]?.id as string;
    const r = reactionsOf(
      [
        { type: 'encounterStarted', cell: { row: 1, col: 6 }, encounterId: 'enc-blob' },
        { type: 'monsterDamaged', amount: 2, health: 1 },
        { type: 'playerDamaged', playerId: id, amount: 1 },
        { type: 'monsterDefeated', monsterId: 'blob' },
        { type: 'doorOpened', cell: { row: 2, col: 4 } },
      ],
      s,
    );
    expect(r['1,6']?.map((x) => x.kind)).toEqual(['hit', 'defeat']);
    expect(r['1,6']?.[0]?.text).toBe('-2');
    expect(r['2,2']).toEqual([{ kind: 'hurt', text: '-1' }]);
    expect(r['2,4']).toEqual([{ kind: 'door', text: '' }]);
  });

  it('shows nothing for an empty feed', async () => {
    const cart = await miniRoom();
    expect(reactionsOf([], started(cart))).toEqual({});
  });
});

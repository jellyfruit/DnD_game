import type { Cell, GameEvent, GameState } from '../engine/core';
import { cellKey } from '../engine/systems';

/** What the map shows on a cell after an action (M15). */
export type ReactionKind =
  'hit' | 'crit' | 'miss' | 'hurt' | 'defeat' | 'loot' | 'door' | 'reveal' | 'note';

export type Reaction = { kind: ReactionKind; text: string };

/** Cell of the fight in this feed: the encounter that started now, else the running one. */
function fightCell(feed: GameEvent[], state: GameState): Cell | null {
  const started = feed.find((e) => e.type === 'encounterStarted');
  if (started?.type === 'encounterStarted') return started.cell;
  return state.encounter?.cell ?? null;
}

/**
 * The reactions of the last accepted action, by cell key: numbers float up from the monster
 * or the player hit, a miss sidesteps, a defeat sparkles, loot pops, doors and marks flash.
 */
export function reactionsOf(feed: GameEvent[], state: GameState): Record<string, Reaction[]> {
  const out: Record<string, Reaction[]> = {};
  const add = (cell: Cell | null | undefined, r: Reaction) => {
    if (!cell) return;
    const key = cellKey(cell);
    out[key] = [...(out[key] ?? []), r];
  };
  const foe = fightCell(feed, state);
  const at = (id: string) => state.players.find((p) => p.id === id)?.position;
  const crit = feed.some((e) => e.type === 'checkRolled' && e.result.crit);
  for (const e of feed) {
    switch (e.type) {
      case 'monsterDamaged':
        add(foe, { kind: crit ? 'crit' : 'hit', text: `-${e.amount}` });
        break;
      case 'attackMissed':
        add(foe, { kind: 'miss', text: '' });
        break;
      case 'playerDamaged':
        add(at(e.playerId), { kind: 'hurt', text: `-${e.amount}` });
        break;
      case 'monsterDefeated':
        add(foe, { kind: 'defeat', text: '' });
        break;
      case 'rewardsGiven':
        add(foe, { kind: 'loot', text: '' });
        break;
      case 'doorOpened':
        add(e.cell, { kind: 'door', text: '' });
        break;
      case 'randomRevealed':
        add(e.cell, { kind: 'reveal', text: '' });
        break;
      case 'noteRead':
        add(at(e.playerId), { kind: 'note', text: '' });
        break;
    }
  }
  return out;
}

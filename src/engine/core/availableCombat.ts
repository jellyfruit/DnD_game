import type { Cartridge } from '../cartridge/types';
import { neededRoll } from '../rules/check';
import { attackInput } from '../systems/combatChecks';
import { currentIntent } from '../systems/monster';
import type { AvailableAction } from './available';
import { fightOf } from './combatContext';
import type { GameState } from './state';

/** EXPLORE on a live elite/boss tile: fight one round or run. */
export const engageActions = (): AvailableAction[] => [
  { type: 'engage', enabled: true },
  { type: 'retreat', enabled: true },
];

/** ENCOUNTER entries. Pending roll and summary list nothing else. */
export function combatActions(state: GameState, cartridge: Cartridge): AvailableAction[] {
  const dice: AvailableAction = { type: 'setDiceMode', enabled: true };
  if (state.encounter?.summary) return [{ type: 'closeSummary', enabled: true }];
  const fight = fightOf(state, cartridge);
  if (!fight) return [dice];
  if (fight.enc.pending) {
    return [{ type: 'submitRoll', enabled: true, playerId: fight.enc.pending.playerId }];
  }
  const id = fight.enc.queue[0];
  const player = state.players.find((p) => p.id === id);
  const active = state.players[state.turn.current];
  if (!player || !active) return [dice];
  const guarded = currentIntent(fight.monster, fight.data).type === 'guard';
  const need = neededRoll(attackInput(player, fight.data, guarded, cartridge));
  const list: AvailableAction[] = [{ type: 'attack', enabled: true, playerId: player.id, need }];
  if (player.id !== active.id) list.push({ type: 'pass', enabled: true, playerId: player.id });
  list.push({ type: 'retreat', enabled: true, playerId: active.id }, dice);
  return list;
}

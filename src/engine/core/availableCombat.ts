import type { Cartridge } from '../cartridge/types';
import { neededRoll } from '../rules/check';
import { attackInput } from '../systems/combatChecks';
import { eventInput } from '../systems/eventChecks';
import { weaponStats } from '../systems/gear';
import { currentIntent } from '../systems/monster';
import { MOVE_TIERS, movesOf } from '../systems/moves';
import type { AvailableAction } from './available';
import { breathEntries, itemEntries, pacifyEntries, skillEntries } from './availablePlay';
import { fightOf } from './combatContext';
import { eventOf } from './eventContext';
import type { GameState } from './state';

/** EXPLORE on a live elite/boss tile: fight one round or run. */
export const engageActions = (): AvailableAction[] => [
  { type: 'engage', enabled: true },
  { type: 'retreat', enabled: true },
];

/** An event tile waiting to be resolved by the active player. */
function eventActions(state: GameState, cartridge: Cartridge): AvailableAction[] {
  const dice: AvailableAction = { type: 'setDiceMode', enabled: true };
  const enc = state.encounter;
  const player = state.players[state.turn.current];
  const event = enc?.event ? eventOf(enc.encounterId, cartridge) : null;
  if (!player || !event) return [dice];
  const input = eventInput(player, event, cartridge);
  const need = input ? { need: neededRoll(input) } : {};
  return [{ type: 'resolveEvent', enabled: true, playerId: player.id, ...need }, dice];
}

/** ENCOUNTER entries. Pending roll and summary list nothing else. */
export function combatActions(state: GameState, cartridge: Cartridge): AvailableAction[] {
  const dice: AvailableAction = { type: 'setDiceMode', enabled: true };
  if (state.encounter?.summary) return [{ type: 'closeSummary', enabled: true }];
  const fight = fightOf(state, cartridge);
  if (!fight) return eventActions(state, cartridge);
  if (fight.enc.pending) {
    return [{ type: 'submitRoll', enabled: true, playerId: fight.enc.pending.playerId }];
  }
  const id = fight.enc.queue[0];
  const player = state.players.find((p) => p.id === id);
  const active = state.players[state.turn.current];
  if (!player || !active) return [dice];
  const guarded = currentIntent(fight.monster, fight.data).type === 'guard';
  const weaponDamage = weaponStats(player, cartridge).damage;
  const moves = movesOf(player, cartridge);
  const attacks: AvailableAction[] =
    moves.length === 0
      ? [
          {
            type: 'attack',
            enabled: true,
            playerId: player.id,
            need: neededRoll(attackInput(player, fight.data, guarded, cartridge)),
            damage: weaponDamage,
          },
        ]
      : moves.map((move) => ({
          type: 'attack',
          enabled: true,
          playerId: player.id,
          moveId: move.id,
          need: neededRoll(attackInput(player, fight.data, guarded, cartridge, { move })),
          damage: MOVE_TIERS[move.tier].damage(weaponDamage),
        }));
  const list: AvailableAction[] = [
    ...attacks,
    ...skillEntries(state, cartridge, player, fight),
    ...breathEntries(player, cartridge, fight),
    ...pacifyEntries(player, cartridge, fight),
    ...itemEntries(state, cartridge, player, true),
  ];
  if (player.id !== active.id) list.push({ type: 'pass', enabled: true, playerId: player.id });
  list.push({ type: 'retreat', enabled: true, playerId: active.id }, dice);
  return list;
}

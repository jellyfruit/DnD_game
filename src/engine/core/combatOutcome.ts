import type { Cartridge } from '../cartridge/types';
import { campCell } from '../systems/map';
import { applyPlayerEffects } from '../systems/playerEffects';
import { rewardOrder, splitEvenly, splitLoot, starsFor } from '../systems/rewards';
import { isRoomState } from '../systems/room/near';
import { stepAway } from '../systems/room/walk';
import { type Fight, withEncounter, withTile } from './combatContext';
import type { GameEvent } from './events';
import type { CombatOutcome, CombatSummary, EncounterState, GameState, Player } from './state';

type Step = { state: GameState; events: GameEvent[] };

const emptySummary = (outcome: CombatOutcome): CombatSummary => ({
  outcome,
  stars: {},
  gold: {},
  items: [],
  stashed: [],
});

/** Stay in ENCOUNTER and show the summary; `closeSummary` passes the turn. */
export function endWith(state: GameState, base: EncounterState, summary: CombatSummary): Step {
  const enc = { ...base, queue: [], pending: null, summary };
  return {
    state: withEncounter(state, enc),
    events: [{ type: 'combatEnded', outcome: summary.outcome }],
  };
}

export const roundOver = (state: GameState, fight: Fight): Step =>
  endWith(state, fight.enc, emptySummary('roundOver'));

export const lost = (state: GameState, fight: Fight): Step =>
  endWith(state, fight.enc, emptySummary('lost'));

/** Victory: split stars and gold, hand out loot, run `onDefeat`, resolve the tile. */
export function win(state: GameState, fight: Fight): Step {
  const { data } = fight;
  const order = rewardOrder(state, fight.monster.participants);
  const stars = splitEvenly(starsFor(data), order);
  const gold = splitEvenly(fight.monster.goldLeft, order);
  const active = state.players[state.turn.current];
  const loot = splitLoot(fight.monster.lootLeft, active?.bag.length ?? 0);
  let next: GameState = {
    ...state,
    players: state.players.map((p) => ({
      ...p,
      stars: p.stars + (stars[p.id] ?? 0),
      gold: p.gold + (gold[p.id] ?? 0),
      bag: p.id === active?.id ? [...p.bag, ...loot.items] : p.bag,
    })),
    campStash: [...state.campStash, ...loot.stashed],
  };
  next = withTile(next, { ...fight.tile, resolved: true, monster: null });
  const events: GameEvent[] = [
    { type: 'monsterDefeated', monsterId: data.id },
    { type: 'rewardsGiven', stars, gold, items: loot.items, stashed: loot.stashed },
  ];
  const effects = active ? applyPlayerEffects(next, active.id, data.onDefeat ?? []) : null;
  if (effects) {
    next = effects.state;
    events.push(...effects.events);
  }
  if (next.phase === 'DEFEAT') {
    return { state: { ...next, encounter: null }, events };
  }
  const summary: CombatSummary = {
    outcome: 'won',
    stars,
    gold,
    items: loot.items,
    stashed: loot.stashed,
  };
  const ended = endWith(next, fight.enc, summary);
  return { state: ended.state, events: [...events, ...ended.events] };
}

/** Move the retreating players to their own last cell (camp when none). */
export function retreat(
  state: GameState,
  cartridge: Cartridge,
  enc: EncounterState,
  ids: string[],
): Step {
  const camp = campCell(cartridge);
  const back = (p: Player) =>
    isRoomState(state) ? stepAway(state, cartridge, p.position, p.lastCell) : (p.lastCell ?? camp);
  const players = state.players.map((p) =>
    ids.includes(p.id) ? { ...p, position: back(p), lastCell: p.position } : p,
  );
  const moved: GameState = { ...state, players };
  const ended = endWith(moved, enc, emptySummary('retreated'));
  return { state: ended.state, events: [{ type: 'retreated', playerIds: ids }, ...ended.events] };
}

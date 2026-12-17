import type { Cartridge, EffectData, EventData } from '../cartridge/types';
import type { CheckResult } from '../rules/check';
import { rollPlayerCheck } from '../systems/checkPipeline';
import { pickOne } from '../systems/encounters';
import { eventInput } from '../systems/eventChecks';
import { cellKey } from '../systems/grid';
import { afterCheck } from '../systems/momentum';
import { applyPlayerEffects } from '../systems/playerEffects';
import { trapEffects, treasureBonus } from '../systems/traits';
import { settleCheck } from './checkFlow';
import { type Outcome, reject, withTile } from './combatContext';
import { endWith } from './combatOutcome';
import { eventOf, isTreasure } from './eventContext';
import type { GameEvent } from './events';
import type { CheckContext, GameState } from './state';

/** The event waiting on the active player, when nothing else is pending. */
function openEvent(state: GameState, cartridge: Cartridge) {
  const enc = state.encounter;
  const player = state.players[state.turn.current];
  const event = enc?.event ? eventOf(enc.encounterId, cartridge) : null;
  if (!enc || !player || !event || enc.summary || state.rerollOffer) return null;
  return { enc, player, event };
}

/** The active player resolves the event: roll its check, or apply its effects. */
export function resolveEvent(
  state: GameState,
  cartridge: Cartridge,
  rolls: number[] | undefined,
): Outcome {
  const open = openEvent(state, cartridge);
  if (!open) return reject('notAllowedNow');
  const { player, event } = open;
  if (!event.check) return finishEvent(state, cartridge, event, 'none', event.effects ?? [], []);
  const input = eventInput(player, event, cartridge);
  if (!input) return reject('notAllowedNow');
  const rolled = rollPlayerCheck(state, player.id, input, rolls);
  if ('error' in rolled) return reject(rolled.error);
  return settleCheck(
    rolled.state,
    cartridge,
    player.id,
    { kind: 'event' },
    input,
    rolled.result,
    [],
    continueEvent,
  );
}

export function continueEvent(
  state: GameState,
  cartridge: Cartridge,
  playerId: string,
  _context: CheckContext,
  result: CheckResult,
  prior: GameEvent[],
): Outcome {
  const open = openEvent(state, cartridge);
  const check = open?.event.check;
  if (!open || !check) return reject('notAllowedNow');
  const events: GameEvent[] = [...prior, { type: 'checkRolled', result }];
  const next: GameState = {
    ...state,
    players: state.players.map((p) => (p.id === playerId ? afterCheck(p, result.success) : p)),
  };
  if (result.success) {
    const effects = [...check.onSuccess, ...(result.crit ? (check.onCrit ?? []) : [])];
    return finishEvent(
      next,
      cartridge,
      open.event,
      result.crit ? 'crit' : 'success',
      effects,
      events,
    );
  }
  const [text, rng] = pickOne(check.failNarration, next.rng);
  if (text) events.push({ type: 'eventFailed', text });
  return finishEvent({ ...next, rng }, cartridge, open.event, 'fail', check.onFail, events);
}

/** Apply the chosen effects (with trait adjustments), resolve the tile and show the summary. */
function finishEvent(
  state: GameState,
  cartridge: Cartridge,
  event: EventData,
  outcome: 'success' | 'crit' | 'fail' | 'none',
  chosen: EffectData[],
  prior: GameEvent[],
): Outcome {
  const enc = state.encounter;
  const player = state.players[state.turn.current];
  if (!enc || !player) return reject('notAllowedNow');
  const adjusted = event.trap ? trapEffects(player, chosen, cartridge) : chosen;
  const bonus = isTreasure(enc.encounterId, cartridge) ? treasureBonus(player, cartridge) : [];
  const applied = applyPlayerEffects(state, player.id, [...adjusted, ...bonus]);
  const events: GameEvent[] = [
    ...prior,
    { type: 'eventResolved', eventId: event.id, outcome },
    ...applied.events,
  ];
  if (applied.state.phase === 'DEFEAT') {
    return { state: { ...applied.state, encounter: null }, events };
  }
  const tile = applied.state.map.tiles[cellKey(enc.cell)];
  const marked = tile
    ? withTile(applied.state, { ...tile, resolved: event.repeatable !== true })
    : applied.state;
  const summary = { outcome: 'event' as const, stars: {}, gold: {}, items: [], stashed: [] };
  const ended = endWith(marked, { ...enc, event: null }, summary);
  return { state: ended.state, events: [...events, ...ended.events] };
}

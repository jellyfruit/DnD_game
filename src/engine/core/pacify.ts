import type { Cartridge } from '../cartridge/types';
import type { CheckResult } from '../rules/check';
import { rollPlayerCheck } from '../systems/checkPipeline';
import { pacifyInput } from '../systems/combatChecks';
import { pickOne } from '../systems/encounters';
import { afterCheck } from '../systems/momentum';
import { advanceQueue } from './attack';
import { settleCheck } from './checkFlow';
import {
  fightOf,
  type Outcome,
  participate,
  readyFight,
  reject,
  withMonster,
} from './combatContext';
import { win } from './combatOutcome';
import type { GameEvent } from './events';
import type { CheckContext, GameState } from './state';

/** Presence check against the monster, once per monster. Success wins with full rewards. */
export function pacify(
  state: GameState,
  cartridge: Cartridge,
  rolls: number[] | undefined,
): Outcome {
  const fight = readyFight(state, cartridge);
  const player = state.players.find((p) => p.id === fight?.enc.queue[0]);
  if (!fight || !player) return reject('notAllowedNow');
  if (fight.data.unpacifiable) return reject('unpacifiable');
  if (fight.monster.pacifyTried) return reject('alreadyTried');
  const input = pacifyInput(player, fight.data, cartridge);
  const rolled = rollPlayerCheck(state, player.id, input, rolls);
  if ('error' in rolled) return reject(rolled.error);
  const marked = withMonster(rolled.state, fight, {
    ...participate(fight.monster, player.id),
    pacifyTried: true,
  });
  return settleCheck(
    marked,
    cartridge,
    player.id,
    { kind: 'pacify' },
    input,
    rolled.result,
    [],
    continuePacify,
  );
}

export function continuePacify(
  state: GameState,
  cartridge: Cartridge,
  playerId: string,
  _context: CheckContext,
  result: CheckResult,
  prior: GameEvent[],
): Outcome {
  const fight = fightOf(state, cartridge);
  if (!fight) return reject('notAllowedNow');
  const events: GameEvent[] = [...prior, { type: 'checkRolled', result }];
  const next: GameState = {
    ...state,
    players: state.players.map((p) => (p.id === playerId ? afterCheck(p, result.success) : p)),
  };
  if (result.success) {
    const text = fight.data.narration.pacified;
    events.push({ type: 'pacified', playerId, ...(text ? { text } : {}) });
    const won = win(next, fight);
    return { state: won.state, events: [...events, ...won.events] };
  }
  const [text, rng] = pickOne(fight.data.narration.pacifyFail ?? [], next.rng);
  if (text) events.push({ type: 'pacifyFailed', playerId, text });
  return advanceQueue({ ...next, rng }, cartridge, events);
}

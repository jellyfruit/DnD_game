import type { Cartridge } from '../cartridge/types';
import { isRoomMode } from '../systems/room/cells';
import { openDoors, revealRandom } from '../systems/room/reveal';
import { updateSight } from '../systems/room/sight';
import type { GameEvent } from './events';
import type { GameState } from './state';

type Out = { state: GameState; events: GameEvent[] };

/**
 * After every accepted action on the room map: open doors whose condition is met (M10),
 * add what the party sees to the remembered cells (M2), and draw random marks just seen (M9).
 */
export function withRoom(out: Out, cartridge: Cartridge): Out {
  if (!isRoomMode(cartridge) || out.state.players.length === 0) return out;
  const doors = openDoors(out.state, cartridge);
  const sight = updateSight(doors.state, cartridge);
  const random = revealRandom(sight.state, cartridge, sight.fresh);
  return {
    state: random.state,
    events: [...out.events, ...doors.events, ...sight.events, ...random.events],
  };
}

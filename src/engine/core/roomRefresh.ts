import type { Cartridge } from '../cartridge/types';
import { isRoomMode } from '../systems/room/cells';
import { updateSight } from '../systems/room/sight';
import type { GameEvent } from './events';
import type { GameState } from './state';

type Out = { state: GameState; events: GameEvent[] };

/** After every accepted action on the room map: update what the party has seen (M2). */
export function withRoom(out: Out, cartridge: Cartridge): Out {
  if (!isRoomMode(cartridge) || out.state.players.length === 0) return out;
  const sight = updateSight(out.state, cartridge);
  return { state: sight.state, events: [...out.events, ...sight.events] };
}

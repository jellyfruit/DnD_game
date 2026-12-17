import type { Cartridge, EventData } from '../cartridge/types';
import { checkAll } from '../rules/conditions';
import type { GameState, Player } from './state';

/** The event of an `event` or `treasure` encounter, or null for any other kind. */
export function eventOf(encounterId: string | null, cartridge: Cartridge): EventData | null {
  const enc = encounterId ? cartridge.byId.encounters[encounterId] : undefined;
  if (!enc?.ref || (enc.kind !== 'event' && enc.kind !== 'treasure')) return null;
  return cartridge.byId.events[enc.ref] ?? null;
}

export const isTreasure = (encounterId: string, cartridge: Cartridge): boolean =>
  cartridge.byId.encounters[encounterId]?.kind === 'treasure';

/** Does `player` meet the event's condition (always true without one)? */
export function eventOpen(event: EventData, player: Player, state: GameState): boolean {
  if (!event.condition) return true;
  return checkAll([event.condition], {
    flags: state.flags,
    items: [
      ...player.bag,
      ...Object.values(player.equipment).filter((id) => id !== null),
    ] as string[],
    stats: player.stats,
    race: player.raceId,
  });
}

import type { Cartridge, EventData } from '../cartridge/types';
import type { Player } from '../core/state';
import type { CheckInput } from '../rules/check';
import { buildCheck } from './checkPipeline';

/** The event's check for `player` (trap events add the trap trait context). */
export function eventInput(
  player: Player,
  event: EventData,
  cartridge: Cartridge,
): CheckInput | null {
  const check = event.check;
  if (!check) return null;
  return buildCheck(
    player,
    {
      dc: check.dc,
      stat: player.stats[check.stat as 0 | 1 | 2 | 3],
      statSlot: check.stat as 0 | 1 | 2 | 3,
      gear: { slot: check.stat },
      ...(event.trap ? { trait: 'trap' as const } : {}),
    },
    cartridge,
  );
}

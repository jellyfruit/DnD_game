import type { Cartridge } from '../cartridge/types';
import type { Player, SetupSlot } from '../core/state';
import { campCell } from './map';
import { BAG_MAX, TRAITS, type TraitId } from './traits';

/** Index of the first slot missing race, archetype, colour or stats; -1 if complete. */
export function firstIncompleteSlot(setup: SetupSlot[]): number {
  return setup.findIndex((s) => !s.raceId || !s.archetypeId || !s.color || !s.stats);
}

/** Build players from a complete setup. Caller must check completeness first. */
export function buildPlayers(setup: SetupSlot[], cartridge: Cartridge): Player[] {
  return setup.map((slot, i) => {
    const arch = cartridge.byId.archetypes[slot.archetypeId as string];
    const race = cartridge.byId.races[slot.raceId as string];
    if (!arch || !race || !slot.stats) throw new Error(`incomplete setup slot ${i}`);
    let player: Player = {
      id: `p${i + 1}`,
      name: slot.name,
      color: slot.color as string,
      raceId: race.id,
      archetypeId: arch.id,
      stats: [...slot.stats],
      level: 1,
      stars: 0,
      health: arch.health,
      maxHealth: arch.health,
      energy: arch.energy,
      maxEnergy: arch.energy,
      gold: cartridge.manifest.party.startingGold,
      bag: [],
      equipment: { weapon: null, armor: null, trinket: null },
      ko: null,
      position: campCell(cartridge),
      momentum: 0,
      lastCell: null,
      inspired: null,
    };
    for (const itemId of arch.startingItems ?? []) {
      const kind = cartridge.byId.items[itemId]?.kind;
      if (
        (kind === 'weapon' || kind === 'armor' || kind === 'trinket') &&
        !player.equipment[kind]
      ) {
        player = {
          ...player,
          equipment: { ...player.equipment, [kind]: itemId },
        };
      } else if (player.bag.length < BAG_MAX) {
        player = { ...player, bag: [...player.bag, itemId] };
      }
    }
    const hook = TRAITS[race.trait.id as TraitId]?.onCreate;
    return hook ? hook(player, race.trait.params ?? {}, cartridge) : player;
  });
}

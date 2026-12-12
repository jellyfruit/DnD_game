import type { HeroInstance, ItemDefinition, SaveSlotState, SceneSpec, StoryCartridge, UniversalStatKey } from '../types/engine';
import { discoverClue } from './clues';
import { giveItem } from './diceEngine';
import { awardXp, canLevelUp, levelUp } from './heroBuilder';

/**
 * Scene-to-scene bookkeeping for the adventure (DESIGN §5, §5.1). Pure: takes a save slot, returns a new one.
 */

export const DEFAULT_XP_ENCOUNTER = 2;
export const DEFAULT_XP_PUZZLE = 1;

/** DESIGN §5: encounters 2, clue/puzzle scenes 1, pure story 0, unless the scene says otherwise. */
export function sceneXp(scene: SceneSpec): number {
  if (scene.xpReward !== undefined) return scene.xpReward;
  if (scene.targetEntity) return DEFAULT_XP_ENCOUNTER;
  if (scene.clueMystery) return DEFAULT_XP_PUZZLE;
  return 0;
}

/** Puts an item on a hero: equips it if it has a free slot of its kind, otherwise a quick slot, otherwise the shared stash. */
export function receiveItem(
  slot: Pick<SaveSlotState, 'party' | 'sharedStash'>,
  heroId: string,
  item: ItemDefinition,
): Pick<SaveSlotState, 'party' | 'sharedStash'> {
  const hero = slot.party.find((h) => h.id === heroId);
  if (hero && item.equipSlot && !hero.equipped[item.equipSlot]) {
    return {
      ...slot,
      party: slot.party.map((h) => (h.id === heroId ? { ...h, equipped: { ...h.equipped, [item.equipSlot!]: item } } : h)),
    };
  }
  return giveItem(slot, heroId, item);
}

/** DESIGN §13.3: a blessing site heals the party (vitality, focus) and refills some supply. */
export function applyBlessing(slot: SaveSlotState, b: NonNullable<SceneSpec['blessing']>): SaveSlotState {
  const gain = (cur: number, max: number, v: number | 'full' | undefined) => (v === undefined ? cur : v === 'full' ? max : Math.min(max, cur + v));
  return {
    ...slot,
    party: slot.party.map((h) => ({ ...h, vitality: gain(h.vitality, h.maxVitality, b.restoreVitality), focusPool: gain(h.focusPool, h.maxFocusPool, b.restoreFocus) })),
    supply: gain(slot.supply, slot.maxSupply, b.restoreSupply),
  };
}

/** Restores vitality and focus (a safe hub does this, SPEC §5.2 item 4). */
export function restParty(party: readonly HeroInstance[]): HeroInstance[] {
  return party.map((h) => ({ ...h, vitality: h.maxVitality, focusPool: h.maxFocusPool, isWinded: false, consecutiveLeadTiles: 0 }));
}

/**
 * Moves the party into a scene. First visit only: grants items (clue items go to the clue board) and stickers.
 * A hub checkpoint restores the party and becomes the new restart point. Unknown scene ids are ignored.
 */
export function enterScene(cartridge: StoryCartridge, slot: SaveSlotState, sceneId: string): SaveSlotState {
  const scene = cartridge.scenes[sceneId];
  if (!scene) return slot;
  let next: SaveSlotState = { ...slot, currentSceneId: sceneId };
  if (scene.isHubCheckpoint) next = { ...next, party: restParty(next.party), lastHubSceneId: sceneId };
  // Reaching an ending scene finishes the campaign (unlocks the replayable mode later, SPEC §5.3).
  if (isEnding(scene)) next = { ...next, campaignCompleted: true };
  if (next.visitedSceneIds.includes(sceneId)) return next;

  next = { ...next, visitedSceneIds: [...next.visitedSceneIds, sceneId] };
  const itemById = new Map(cartridge.items.map((i) => [i.id, i]));
  for (const id of scene.grantsItemIds ?? []) {
    const item = itemById.get(id);
    if (!item) continue;
    if (item.category === 'clue_item') {
      next = { ...next, discoveredClueIds: discoverClue(next.discoveredClueIds, id) };
    } else if (next.expedition) {
      // DESIGN §13.5: loot found on an expedition waits in the bag until the party gets home safely.
      next = { ...next, unbankedLoot: [...next.unbankedLoot, item] };
    } else {
      next = { ...next, ...receiveItem(next, next.activeHeroId, item) };
    }
  }
  if (scene.blessing) next = applyBlessing(next, scene.blessing);
  const stickers = (scene.grantsStickerIds ?? []).filter((s) => !next.unlockedStickerIds.includes(s));
  if (stickers.length) next = { ...next, unlockedStickerIds: [...next.unlockedStickerIds, ...stickers] };
  return next;
}

/** First time a scene is solved: everyone (also absent heroes and companions) gets its XP. */
export function completeScene(slot: SaveSlotState, scene: SceneSpec): { slot: SaveSlotState; xpGained: number } {
  if (slot.completedSceneIds.includes(scene.id)) return { slot, xpGained: 0 };
  const xp = sceneXp(scene);
  return {
    slot: {
      ...slot,
      completedSceneIds: [...slot.completedSceneIds, scene.id],
      party: xp > 0 ? awardXp(slot.party, xp) : slot.party,
    },
    xpGained: xp,
  };
}

/** A scene with no choices is an ending. */
export function isEnding(scene: SceneSpec): boolean {
  return scene.choices.length === 0;
}

/** Uses a consumable from a hero's quick slots on that hero. Null if the hero does not carry it. */
export function useConsumable(hero: HeroInstance, itemId: string): HeroInstance | null {
  const idx = hero.quickSlots.findIndex((i) => i.id === itemId && i.category === 'consumable');
  if (idx < 0) return null;
  const item = hero.quickSlots[idx];
  return {
    ...hero,
    quickSlots: hero.quickSlots.filter((_, i) => i !== idx),
    vitality: Math.min(hero.maxVitality, hero.vitality + (item.restoresVitality ?? 0)),
    focusPool: Math.min(hero.maxFocusPool, hero.focusPool + (item.restoresFocusPool ?? 0)),
    // SPEC §5.3: a recovery item also shakes off Winded.
    ...(hero.isWinded ? { isWinded: false, consecutiveLeadTiles: 0 } : {}),
  };
}

/** Heroes that have earned a level they have not taken yet. */
export function heroesReadyToLevel(party: readonly HeroInstance[]): HeroInstance[] {
  return party.filter((h) => canLevelUp(h));
}

/** Level-up is only possible at a safe hub (DESIGN §5). Returns the same slot when not allowed. */
export function levelUpAtHub(cartridge: StoryCartridge, slot: SaveSlotState, heroId: string, stat: UniversalStatKey): SaveSlotState {
  if (!cartridge.scenes[slot.currentSceneId]?.isHubCheckpoint) return slot;
  const hero = slot.party.find((h) => h.id === heroId);
  const upgraded = hero ? levelUp(hero, stat) : null;
  if (!upgraded) return slot;
  return { ...slot, party: slot.party.map((h) => (h.id === heroId ? upgraded : h)) };
}

import { describe, expect, it } from 'vitest';
import { completeScene, enterScene, receiveItem, sceneXp, useConsumable } from '../src/engine/adventure';
import { createHeroFromPreset } from '../src/engine/heroBuilder';
import { createSaveSlot } from '../src/engine/saveManager';
import { stageCartridge } from './helpers';

const cart = stageCartridge();
const party = () => cart.presets.slice(0, 2).map((p, i) => createHeroFromPreset(cart, p, `h${i}`));
const fresh = () => createSaveSlot(cart, 's', party());

describe('enterScene', () => {
  it('grants scene items on the first visit only; weapons are equipped, clue items go to the board', () => {
    let slot = enterScene(cart, fresh(), 'start');
    expect(slot.party[0].equipped.trinket?.id).toBe('lucky-charm');
    slot = enterScene(cart, slot, 'bouncy-blob');
    expect(slot.party[0].equipped.main_hand?.id).toBe('sturdy-stick');
    const again = enterScene(cart, slot, 'bouncy-blob');
    expect(again.party[0].quickSlots).toHaveLength(0);
    expect(again.visitedSceneIds).toEqual(['start', 'bouncy-blob']);
  });
  it('a second weapon goes to the quick slots, overflow to the shared stash', () => {
    const stick = cart.items.find((i) => i.id === 'sturdy-stick')!;
    const snack = cart.items.find((i) => i.id === 'snack')!;
    let s: Pick<ReturnType<typeof fresh>, 'party' | 'sharedStash'> = fresh();
    s = receiveItem(s, 'h0', stick);
    s = receiveItem(s, 'h0', stick);
    s = receiveItem(s, 'h0', snack);
    s = receiveItem(s, 'h0', snack);
    expect(s.party[0].quickSlots).toHaveLength(2);
    expect(s.sharedStash).toHaveLength(1);
  });
  it('a hub checkpoint heals the party and becomes the restart point', () => {
    const base = fresh();
    const hurt = { ...base, party: base.party.map((h) => ({ ...h, vitality: 1, focusPool: 0 })) };
    const slot = enterScene(cart, hurt, 'rest');
    expect(slot.party.every((h) => h.vitality === h.maxVitality && h.focusPool === h.maxFocusPool)).toBe(true);
    expect(slot.lastHubSceneId).toBe('rest');
  });
  it('unlocks stickers once and ignores unknown scenes', () => {
    const slot = enterScene(cart, enterScene(cart, fresh(), 'end'), 'end');
    expect(slot.unlockedStickerIds).toEqual(['paper-hero']);
    const base = fresh();
    expect(enterScene(cart, base, 'nowhere')).toBe(base);
  });
});

describe('XP', () => {
  it('uses the defaults from DESIGN §5 and pays only the first completion, to the whole party', () => {
    expect(sceneXp({ ...cart.scenes.start })).toBe(0);
    expect(sceneXp({ ...cart.scenes.start, targetEntity: cart.scenes['twin-guardian'].targetEntity })).toBe(2);
    expect(sceneXp({ ...cart.scenes.start, clueMystery: cart.scenes['clue-yard'].clueMystery })).toBe(1);
    expect(sceneXp(cart.scenes['twin-guardian'])).toBe(3);
    const first = completeScene(fresh(), cart.scenes['bouncy-blob']);
    expect(first.xpGained).toBe(2);
    expect(first.slot.party.map((h) => h.xp)).toEqual([2, 2]);
    const second = completeScene(first.slot, cart.scenes['bouncy-blob']);
    expect(second.xpGained).toBe(0);
    expect(second.slot.party.map((h) => h.xp)).toEqual([2, 2]);
  });
});

describe('consumables', () => {
  it('heals up to max and is used up', () => {
    const snack = cart.items.find((i) => i.id === 'snack')!;
    const h = { ...party()[0], vitality: 3, quickSlots: [snack] };
    const used = useConsumable(h, 'snack')!;
    expect(used.vitality).toBe(5);
    expect(used.quickSlots).toHaveLength(0);
    expect(useConsumable(used, 'snack')).toBeNull();
    expect(useConsumable({ ...h, vitality: h.maxVitality }, 'snack')!.vitality).toBe(h.maxVitality);
  });
});

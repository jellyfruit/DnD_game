import type { Cartridge } from '../engine/cartridge';
import type { Action, GameState } from '../engine/core';
import type { AvailableAction } from '../engine/core/available';
import type { CheckResult } from '../engine/rules/check';
import type { GearChange } from '../engine/systems/gear';
import { STAT_CAP } from '../engine/systems/level';
import { t } from '../i18n/t';
import { ct } from './text';

export type Ctx = {
  cart: Cartridge;
  state: GameState;
  name: (id: string | null | undefined) => string;
};

export function makeCtx(cart: Cartridge, state: GameState): Ctx {
  return {
    cart,
    state,
    name: (id) => state.players.find((p) => p.id === id)?.name ?? '',
  };
}

/** The dispatchable action for an available entry (null: handled elsewhere). */
export function toAction(a: AvailableAction): Action | null {
  switch (a.type) {
    case 'move':
    case 'revealTile':
      return a.targetCell ? { type: a.type, to: a.targetCell } : null;
    case 'breach':
      return a.dir === undefined ? null : { type: 'breach', dir: a.dir };
    case 'useThing':
      return a.targetCell ? { type: 'useThing', at: a.targetCell } : null;
    case 'rescue':
      return a.targetId ? { type: a.type, targetId: a.targetId } : null;
    case 'submitAnswer':
      return a.answer ? { type: 'submitAnswer', answer: a.answer } : null;
    case 'levelUp':
      return a.playerId && a.pick !== undefined
        ? { type: 'levelUp', playerId: a.playerId, pick: a.pick }
        : null;
    case 'give':
      if (!a.targetId) return null;
      return a.itemId
        ? { type: 'give', targetId: a.targetId, itemId: a.itemId }
        : { type: 'give', targetId: a.targetId };
    case 'attack':
      return a.moveId ? { type: 'attack', moveId: a.moveId } : { type: 'attack' };
    case 'useSkill':
      return a.targetId ? { type: 'useSkill', targetId: a.targetId } : { type: 'useSkill' };
    case 'useItem':
      if (!a.itemId) return null;
      return a.targetId
        ? { type: 'useItem', itemId: a.itemId, targetId: a.targetId }
        : { type: 'useItem', itemId: a.itemId };
    case 'reroll':
      return a.source ? { type: 'reroll', source: a.source } : null;
    case 'submitRoll':
      return { type: 'submitRoll', rolls: [] };
    case 'endTurn':
    case 'acknowledgeKo':
    case 'rotatePreview':
    case 'redrawPreview':
    case 'placeTile':
    case 'pass':
    case 'retreat':
    case 'engage':
    case 'closeSummary':
    case 'breath':
    case 'pacify':
    case 'resolveEvent':
    case 'rollClue':
    case 'replayPuzzle':
    case 'usePuzzleHint':
    case 'declineReroll':
    case 'openCamp':
    case 'closeCamp':
      return { type: a.type };
    case 'rest':
      return a.restKind ? { type: 'rest', kind: a.restKind } : null;
    case 'buy':
    case 'toStash':
    case 'fromStash':
    case 'equip':
      return a.itemId ? { type: a.type, itemId: a.itemId } : null;
    case 'unequip':
      return a.slot ? { type: 'unequip', slot: a.slot } : null;
    default:
      return null;
  }
}

/** "Need 6+" text for a check. */
export function needText(need: number): string {
  if (need <= 1) return t('need.always');
  if (need >= 10) return t('need.only10');
  return t('need.x', { n: need });
}

/** Border colour of an action card: green, yellow or red. */
export type Risk = 'safe' | 'medium' | 'hard';

/** Risk of a check by the die face it needs on a d10 (ENGINE.md 7, L4): 1-3 safe (80% or better), 4-6 medium, 7+ hard (40% or worse). */
export const riskOf = (need: number): Risk => (need <= 3 ? 'safe' : need <= 6 ? 'medium' : 'hard');

/** Die face a finished roll needed: the same number the button showed before it (`dc - bonus`). */
export const needOfResult = (r: CheckResult): number => r.dc - r.bonus;

/** A key that is unique per button: every field that tells two offers of the same action apart. */
export const actionKey = (a: AvailableAction): string =>
  [
    a.type,
    a.targetId,
    a.playerId,
    a.moveId,
    a.itemId,
    a.source,
    a.restKind,
    a.slot,
    a.pick,
    a.dir,
    a.targetCell && `${a.targetCell.row},${a.targetCell.col}`,
  ]
    .map((v) => v ?? '')
    .join('|');

export type Label = { icon: string; label: string };

/** The cartridge move a player has, by id (ids are unique per archetype). */
export function moveOf(c: Ctx, playerId: string | undefined, moveId: string | undefined) {
  const player = c.state.players.find((p) => p.id === playerId);
  const moves = player ? c.cart.byId.archetypes[player.archetypeId]?.moves : undefined;
  return moves?.find((m) => m.id === moveId);
}

export function labelOf(a: AvailableAction, c: Ctx): Label {
  const target = c.name(a.targetId);
  const actor = c.state.players.find((p) => p.id === a.playerId);
  const item = a.itemId ? c.cart.byId.items[a.itemId] : undefined;
  switch (a.type) {
    case 'attack': {
      const move = moveOf(c, a.playerId, a.moveId);
      if (!move) return { icon: t('icon.attack'), label: t('act.attack') };
      return { icon: move.icon, label: ct(c.cart, move.name) };
    }
    case 'useSkill': {
      const arch = actor ? c.cart.byId.archetypes[actor.archetypeId] : undefined;
      const key = `skill.${arch?.skill.id ?? ''}`;
      const text = t(key, { name: target });
      return { icon: arch?.icon ?? '', label: text === key ? t('act.skill') : text };
    }
    case 'useItem':
      return {
        icon: item?.icon ?? '',
        label: a.targetId
          ? t('act.useItemOn', { item: ct(c.cart, item?.name ?? ''), name: target })
          : t('act.useItem', { item: ct(c.cart, item?.name ?? '') }),
      };
    case 'reroll': {
      if (a.source === 'skill') {
        return { icon: t('icon.again'), label: t('act.reroll.skill', { energy: energyName(c) }) };
      }
      const cookie = c.cart.items.find((i) => i.reroll && actor?.bag.includes(i.id));
      return {
        icon: cookie?.icon ?? t('icon.again'),
        label: t('act.reroll.item', { item: ct(c.cart, cookie?.name ?? '') }),
      };
    }
    case 'breach':
      return { icon: t('icon.breach'), label: t('act.breach', { dir: t(`dir.${a.dir ?? 0}`) }) };
    case 'rollClue':
      return { icon: t('icon.rollClue'), label: t('act.rollClue') };
    case 'useThing':
      return {
        icon: t(`icon.use.${a.thing ?? 'chest'}`),
        label: t(`act.use.${a.thing ?? 'chest'}`),
      };
    case 'replayPuzzle':
      return { icon: t('icon.replayPuzzle'), label: t('act.replayPuzzle') };
    case 'usePuzzleHint':
      return { icon: t('icon.puzzleHint'), label: t('act.puzzleHint', { energy: energyName(c) }) };
    case 'resolveEvent':
      return {
        icon: t('icon.resolveEvent'),
        label: t(a.need === undefined ? 'act.resolveEvent.plain' : 'act.resolveEvent'),
      };
    case 'rescue':
      return { icon: t('icon.rescue'), label: t('act.rescue', { name: target }) };
    case 'buy':
      return { icon: item?.icon ?? '', label: ct(c.cart, item?.name ?? '') };
    case 'levelUp': {
      const p = c.state.players.find((x) => x.id === a.playerId);
      if (a.pick === 'health' || a.pick === undefined) {
        const h = c.cart.labels.health;
        return { icon: h.icon, label: t('act.levelHealth', { label: ct(c.cart, h.name) }) };
      }
      const s = c.cart.labels.stats[a.pick];
      const now = p?.stats[a.pick] ?? 0;
      return {
        icon: s.icon,
        label:
          now >= STAT_CAP
            ? t('act.levelStatTop', { label: ct(c.cart, s.name), from: now })
            : t('act.levelStat', { label: ct(c.cart, s.name), from: now, to: now + 1 }),
      };
    }
    case 'give':
      return a.itemId
        ? {
            icon: item?.icon ?? '',
            label: t('act.giveItem', { item: ct(c.cart, item?.name ?? ''), name: target }),
          }
        : {
            icon: c.cart.labels.gold.icon,
            label: t('act.giveGold', { gold: ct(c.cart, c.cart.labels.gold.name), name: target }),
          };
    case 'equip':
    case 'unequip':
      return {
        icon: item?.icon ?? '',
        label: t(`act.${a.type}`, { item: ct(c.cart, item?.name ?? '') }),
      };
    case 'toStash':
    case 'fromStash': {
      const here =
        a.type === 'toStash'
          ? (c.state.players[c.state.turn.current]?.bag ?? [])
          : c.state.campStash;
      const n = here.filter((id) => id === a.itemId).length;
      const name = ct(c.cart, item?.name ?? '');
      return {
        icon: item?.icon ?? '',
        label: t(a.type === 'toStash' ? 'act.toStash' : 'act.fromStash', {
          item: n > 1 ? t('act.many', { item: name, n }) : name,
        }),
      };
    }
    case 'rest': {
      const rest = c.cart.labels.rest[a.restKind ?? 'nap'];
      return { icon: rest.icon, label: ct(c.cart, rest.name) };
    }
    default:
      return {
        icon: t(`icon.${a.type}`) === `icon.${a.type}` ? '' : t(`icon.${a.type}`),
        label: t(`act.${a.type}`),
      };
  }
}

export const energyName = (c: Ctx): string => ct(c.cart, c.cart.labels.energy.name);

/** What wearing an item changes, for its card: "+1 to hit, -1 damage"; "no change" when nothing does. */
export function gearText(changes: GearChange[], c: Ctx): string {
  if (changes.length === 0) return t('gear.same');
  return changes
    .map((g) => {
      const n = g.by > 0 ? `+${g.by}` : `${g.by}`;
      if (g.what !== 'stat') return t(`gear.${g.what}`, { n });
      const label = c.cart.labels.stats[g.stat as 0 | 1 | 2 | 3];
      return t('gear.stat', { n, stat: label ? ct(c.cart, label.name) : '' });
    })
    .join(t('gear.join'));
}

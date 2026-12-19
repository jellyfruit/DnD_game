import type { GameEvent } from '../engine/core';
import type { CheckResult } from '../engine/rules/check';
import { t } from '../i18n/t';
import { type Ctx, moveOf } from './actions';
import { ct } from './text';

/** A roll carried by an event, with who rolled it. */
export function rollOf(ev: GameEvent, c: Ctx): { result: CheckResult; who: string } | null {
  const current = c.state.players[c.state.turn.current]?.id;
  switch (ev.type) {
    case 'attackRolled':
    case 'dodgeRolled':
    case 'rerolled':
      return { result: ev.result, who: c.name(ev.playerId) };
    case 'checkRolled':
      return { result: ev.result, who: c.name(current) };
    default:
      return null;
  }
}

const textOf = (c: Ctx, key: string | undefined, fallback: string): string =>
  key ? ct(c.cart, key) : fallback;

type Applied = Extract<GameEvent, { type: 'effectsApplied' }>;

/** Gains and losses from effects, as one short sentence each. */
function effectsText(ev: Applied, c: Ctx): string {
  const { labels, byId } = c.cart;
  const name = c.name(ev.playerId);
  const item = (id: string) => ct(c.cart, byId.items[id]?.name ?? id);
  const change = (label: { name: string }, from: number, to: number) =>
    t(to > from ? 'log.gain' : 'log.lose', {
      name,
      n: Math.abs(to - from),
      what: ct(c.cart, label.name),
    });
  return ev.events
    .flatMap((e) => {
      switch (e.type) {
        case 'healthChanged':
          return [change(labels.health, e.from, e.to)];
        case 'energyChanged':
          return [change(labels.energy, e.from, e.to)];
        case 'goldChanged':
          return [change(labels.gold, e.from, e.to)];
        case 'starsGained':
          return [t('log.gain', { name, n: e.amount, what: ct(c.cart, labels.stars.name) })];
        case 'itemGained':
          return [t('log.found', { name, item: item(e.item) })];
        case 'bagFull':
          return [t('log.bagFull', { item: item(e.item) })];
        default:
          return [];
      }
    })
    .join(' ');
}

/** One short sentence for an event, or null when it is not worth showing. */
export function describe(ev: GameEvent, c: Ctx): string | null {
  const n = (id: string | null) => c.name(id);
  switch (ev.type) {
    case 'adventureStarted':
      return t('log.start');
    case 'turnStarted':
      return t('log.turn', { name: n(ev.playerId), round: ev.round });
    case 'moved':
      return t('log.moved', { name: n(ev.playerId) });
    case 'tilePlaced':
      return t('log.placed');
    case 'noteRead':
      return t('log.noteRead', { name: n(ev.playerId), text: ct(c.cart, ev.text) });
    case 'doorOpened':
      return t('log.doorOpened');
    case 'passageOpened':
      return t('log.passage');
    case 'attackRolled': {
      const move = moveOf(c, ev.playerId, ev.moveId);
      const used = move
        ? `${t('log.move', { name: n(ev.playerId), move: ct(c.cart, move.name) })} `
        : '';
      return `${used}${
        ev.result.success
          ? t('log.hit', { name: n(ev.playerId), n: ev.damage })
          : t('log.miss', { name: n(ev.playerId) })
      }`;
    }
    case 'attackMissed':
    case 'pacifyFailed':
    case 'eventFailed':
      return ct(c.cart, ev.text);
    case 'immune':
      return t('log.immune');
    case 'passed':
      return t('log.passed', { name: n(ev.playerId) });
    case 'monsterHealed':
      return t('log.monsterHealed');
    case 'monsterActed':
      return textOf(c, ev.intent.text, t('log.heavy'));
    case 'dodgeRolled':
      return t(ev.result.success ? 'log.dodged' : 'log.notDodged', { name: n(ev.playerId) });
    case 'playerDamaged':
      return t('log.damaged', { name: n(ev.playerId), n: ev.amount });
    case 'knockedOut':
      return t('log.ko', { name: n(ev.playerId) });
    case 'koTurnSkipped':
      return t('log.koWait', { name: n(ev.playerId), n: ev.turnsRemaining });
    case 'returnedToCamp':
      return t('log.camp', { name: n(ev.playerId) });
    case 'rescued':
      return t('log.rescued', { name: n(ev.targetId) });
    case 'bought': {
      const item = c.cart.byId.items[ev.itemId];
      return t('log.bought', { name: n(ev.playerId), item: ct(c.cart, item?.name ?? '') });
    }
    case 'stashed': {
      const item = ct(c.cart, c.cart.byId.items[ev.itemId]?.name ?? '');
      return t(ev.into === 'stash' ? 'log.toStash' : 'log.fromStash', {
        name: n(ev.playerId),
        item,
      });
    }
    case 'leveledUp': {
      const what =
        ev.pick === 'health'
          ? t('log.levelHealth', { label: ct(c.cart, c.cart.labels.health.name) })
          : t('log.levelStat', { label: ct(c.cart, c.cart.labels.stats[ev.pick].name) });
      return t('log.leveledUp', { name: n(ev.playerId), level: ev.level, what });
    }
    case 'gave': {
      const what = ev.itemId
        ? ct(c.cart, c.cart.byId.items[ev.itemId]?.name ?? '')
        : t('log.oneGold', { gold: ct(c.cart, c.cart.labels.gold.name) });
      return t('log.gave', { name: n(ev.playerId), item: what, target: n(ev.targetId) });
    }
    case 'equipped':
    case 'unequipped': {
      const item = ct(c.cart, c.cart.byId.items[ev.itemId]?.name ?? '');
      return t(`log.${ev.type}`, { name: n(ev.playerId), item });
    }
    case 'puzzleClue':
      return t(ev.success ? 'log.puzzleClue' : 'log.puzzleNoClue', { name: n(ev.playerId) });
    case 'puzzleMissed':
      return t(ev.triesLeft > 0 ? 'log.puzzleMissed' : 'log.puzzleOut', { n: ev.triesLeft });
    case 'puzzleSolved':
      return t('log.puzzleSolved', { name: n(ev.playerId) });
    case 'puzzleHinted':
      return t('log.puzzleHinted', { name: n(ev.playerId) });
    case 'puzzleFailed':
      return null;
    case 'rested':
      return t('log.rested', {
        name: n(ev.playerId),
        rest: ct(c.cart, c.cart.labels.rest[ev.kind].name),
      });
    case 'effectsApplied':
      return effectsText(ev, c) || null;
    case 'eventResolved': {
      const key = c.cart.byId.events[ev.eventId]?.narration[0];
      return ev.outcome === 'fail' || !key ? null : ct(c.cart, key);
    }
    case 'monsterDefeated':
      return ct(c.cart, c.cart.byId.monsters[ev.monsterId]?.narration.defeat ?? '');
    case 'retreated':
      return t('log.retreated');
    case 'skillUsed':
      return t('log.skill', { name: n(ev.playerId) });
    case 'itemUsed':
      return t('log.item', {
        name: n(ev.playerId),
        item: ct(c.cart, c.cart.byId.items[ev.itemId]?.name ?? ''),
      });
    case 'monsterInterrupted':
      return t('log.interrupted');
    case 'monsterStunned':
      return t('log.stunned');
    case 'monsterEvaded':
      return t('log.evaded');
    case 'pacified':
      return textOf(c, ev.text, t('log.pacified'));
    case 'breathUsed':
      return t('log.breath', { name: n(ev.playerId), n: ev.damage });
    case 'rerollDeclined':
      return t('log.noReroll', { name: n(ev.playerId) });
    case 'victory':
      return t('log.victory');
    default:
      return null;
  }
}

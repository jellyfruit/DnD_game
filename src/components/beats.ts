import type { GameEvent } from '../engine/core';
import type { CheckResult } from '../engine/rules/check';
import { cellKey } from '../engine/systems';
import { type Ctx, moveOf } from './actions';
import { describe } from './logText';
import { ct, statLabels } from './text';

export type RollKind = 'attack' | 'check' | 'dodge';

/** One step shown on the stage. `from` is the index of its first event in the batch. */
export type Beat =
  | {
      kind: 'roll';
      from: number;
      rollKind: RollKind;
      name: string;
      color: string;
      result: CheckResult;
      tumble: boolean;
      moveName: string | null;
      stats: string[];
    }
  | {
      kind: 'damage';
      from: number;
      onMonster: boolean;
      name: string;
      icon: string;
      heart: string;
      color: string;
      amount: number;
      before: number;
      after: number;
      max: number;
    }
  | {
      kind: 'acts';
      from: number;
      monster: string;
      icon: string;
      text: string;
      targetName: string;
      color: string;
    }
  | { kind: 'text'; from: number; lines: string[]; win: boolean };

/** Auto-play pace for every beat. */
export const AUTO_MS = 1800;
/** Narration-only beats move on by themselves after this long; a tap skips (ENGINE.md 7). */
export const NARRATION_MS = 1500;

/** How long a finished beat waits before moving on by itself, or null to wait for a tap. */
export function autoAdvanceMs(beat: Beat, autoplay: boolean): number | null {
  if (beat.kind === 'text' && !beat.win) return NARRATION_MS;
  return autoplay ? AUTO_MS : null;
}

/** Events that read as one narration line. */
const TEXT_EVENTS = new Set<GameEvent['type']>([
  'attackMissed',
  'pacifyFailed',
  'eventFailed',
  'immune',
  'passed',
  'monsterHealed',
  'knockedOut',
  'koTurnSkipped',
  'returnedToCamp',
  'rescued',
  'effectsApplied',
  'eventResolved',
  'monsterDefeated',
  'retreated',
  'skillUsed',
  'itemUsed',
  'monsterInterrupted',
  'monsterStunned',
  'monsterEvaded',
  'pacified',
  'rerollDeclined',
  'victory',
]);

const NEUTRAL = '#ffffff';

/** Health before and after each damage event, found by walking the batch backwards. */
function healthSpans(events: GameEvent[], c: Ctx): Map<number, { before: number; after: number }> {
  const cur = new Map(c.state.players.map((p) => [p.id, p.health]));
  const out = new Map<number, { before: number; after: number }>();
  for (let i = events.length - 1; i >= 0; i--) {
    const ev = events[i];
    if (ev?.type === 'playerDamaged') {
      const max = c.state.players.find((p) => p.id === ev.playerId)?.maxHealth ?? Infinity;
      const from = Math.min(max, (cur.get(ev.playerId) ?? 0) + ev.amount);
      out.set(i, { before: from, after: cur.get(ev.playerId) ?? 0 });
      cur.set(ev.playerId, from);
    } else if (ev?.type === 'effectsApplied') {
      for (const e of [...ev.events].reverse()) {
        if (e.type === 'healthChanged') cur.set(ev.playerId, e.from);
      }
    }
  }
  return out;
}

function monsterInfo(c: Ctx): { name: string; icon: string; max: number } {
  const enc = c.state.encounter;
  const data = enc && c.cart.byId.monsters[c.cart.byId.encounters[enc.encounterId]?.ref ?? ''];
  const tile = enc && c.state.map.tiles[cellKey(enc.cell)];
  if (!data) return { name: '', icon: '', max: 0 };
  return {
    name: ct(c.cart, data.name),
    icon: data.icon,
    max: tile?.monster?.maxHealth ?? data.health,
  };
}

const colorOf = (c: Ctx, id: string | null | undefined): string =>
  c.state.players.find((p) => p.id === id)?.color ?? NEUTRAL;

function rollerOf(events: GameEvent[], c: Ctx): string | null {
  const ended = events.find((e) => e.type === 'turnEnded');
  if (ended?.type === 'turnEnded') return ended.playerId;
  return c.state.players[c.state.turn.current]?.id ?? null;
}

/**
 * Turns the events of one action into the steps the child sees, one at a time.
 * Pure: the engine has already resolved everything, this only decides how to reveal it.
 */
export function toBeats(events: GameEvent[], c: Ctx): Beat[] {
  const digital = c.state.diceMode === 'digital';
  const spans = healthSpans(events, c);
  const beats: Beat[] = [];
  const { health } = c.cart.labels;
  const monster = monsterInfo(c);
  const stats = statLabels(c.cart);
  const roll = (
    from: number,
    rollKind: RollKind,
    id: string | null,
    result: CheckResult,
    moveId?: string,
  ) => {
    const move = moveOf(c, id ?? undefined, moveId);
    beats.push({
      kind: 'roll',
      from,
      rollKind,
      name: c.name(id),
      color: colorOf(c, id),
      result,
      tumble: digital,
      moveName: move ? ct(c.cart, move.name) : null,
      stats,
    });
  };
  for (const [i, ev] of events.entries()) {
    switch (ev.type) {
      case 'attackRolled':
        roll(i, 'attack', ev.playerId, ev.result, ev.moveId);
        break;
      case 'rerolled':
        roll(
          i,
          c.state.encounter && !c.state.encounter.event ? 'attack' : 'check',
          ev.playerId,
          ev.result,
        );
        break;
      case 'dodgeRolled':
        roll(i, 'dodge', ev.playerId, ev.result);
        break;
      case 'checkRolled':
        roll(i, 'check', rollerOf(events, c), ev.result);
        break;
      case 'monsterDamaged':
      case 'breathUsed': {
        const amount = ev.type === 'breathUsed' ? ev.damage : ev.amount;
        const max = Math.max(monster.max, ev.health + amount);
        beats.push({
          kind: 'damage',
          from: i,
          onMonster: true,
          name: monster.name,
          icon: monster.icon,
          heart: health.icon,
          color: 'transparent',
          amount,
          before: Math.min(max, ev.health + amount),
          after: ev.health,
          max,
        });
        break;
      }
      case 'playerDamaged': {
        const p = c.state.players.find((x) => x.id === ev.playerId);
        const span = spans.get(i) ?? { before: ev.amount, after: 0 };
        beats.push({
          kind: 'damage',
          from: i,
          onMonster: false,
          name: p?.name ?? '',
          icon: '',
          heart: health.icon,
          color: p?.color ?? NEUTRAL,
          amount: ev.amount,
          before: span.before,
          after: span.after,
          max: p?.maxHealth ?? 0,
        });
        break;
      }
      case 'monsterActed': {
        const text = ev.intent.text ? ct(c.cart, ev.intent.text) : '';
        beats.push({
          kind: 'acts',
          from: i,
          monster: monster.name,
          icon: monster.icon,
          text,
          targetName: c.name(ev.targetId),
          color: colorOf(c, ev.targetId),
        });
        break;
      }
      default: {
        if (!TEXT_EVENTS.has(ev.type)) break;
        const line = describe(ev, c);
        if (!line) break;
        const win = ev.type === 'monsterDefeated' || ev.type === 'victory';
        const last = beats[beats.length - 1];
        if (last?.kind === 'text') {
          last.lines.push(line);
          last.win ||= win;
        } else beats.push({ kind: 'text', from: i, lines: [line], win });
      }
    }
  }
  return beats;
}

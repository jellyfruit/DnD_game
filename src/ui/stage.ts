import { isElite, monsterAc, type Battle, type BattleEvent, type Intent } from '../engine/combat';
import { getClass, getSpecies } from '../engine/data';
import { courageOf } from '../engine/character';
import { isUp } from '../engine/character';
import type { Hero, LogEvent } from '../engine/types';
import { t } from '../i18n';
import { esc } from './html';
import type { Sfx } from './sound';

// ---------------------------------------------------------------- beats

type Plain = Exclude<BattleEvent, { t: 'say' } | { t: 'hold' }>;

/** One thing happening on the stage: an animation (maybe), the words that go with it, and whether to wait for a tap. */
export interface Beat {
  /** Changes that just set the scene for this beat (a critical hit, the monster's roll, a new round). */
  pre: Plain[];
  ev: Plain | null;
  says: LogEvent[];
  hold: boolean;
}

/** Events that only set the scene for the one after them. */
const SCENE = new Set(['crit', 'mroll', 'round']);

/** Cut the engine's event list into beats: one animation each, with its captions and an optional wait for a tap. */
export function buildBeats(events: BattleEvent[]): Beat[] {
  const raw: Beat[] = [];
  let cur: Beat | null = null;
  const close = () => {
    if (cur) raw.push(cur);
    cur = null;
  };
  for (const e of events) {
    if (e.t === 'say') {
      cur ??= { pre: [], ev: null, says: [], hold: false };
      cur.says.push(e.line);
    } else if (e.t === 'hold') {
      if (cur) (cur as Beat).hold = true;
      else if (raw.length) raw[raw.length - 1].hold = true;
      close();
    } else {
      close();
      cur = { pre: [], ev: e, says: [], hold: false };
    }
  }
  close();
  // Scene-setting beats move into the beat after them.
  const out: Beat[] = [];
  let carry: Beat | null = null;
  for (const b of raw) {
    const merged: Beat = carry ? { pre: [...carry.pre, ...(carry.ev ? [carry.ev] : [])], ev: b.ev, says: [...carry.says, ...b.says], hold: b.hold } : b;
    carry = null;
    if (merged.ev && SCENE.has(merged.ev.t) && !merged.hold && b !== raw[raw.length - 1]) {
      carry = merged;
      continue;
    }
    out.push(merged);
  }
  if (carry) out.push(carry);
  return out;
}

// ---------------------------------------------------------------- what is on screen

export interface DiceShow {
  sides: number;
  values: number[];
  /** Which of the values is the one that counts (advantage / disadvantage). */
  kept?: number;
  /** The line under the dice, e.g. "17 + 5 = 22  HIT!". */
  line: string;
  tone: 'good' | 'bad' | 'gold';
  gold?: boolean;
}

/** What the table shows right now. While a beat plays it lags behind the engine, which has already finished the action. */
export interface View {
  mhp: number;
  count: number;
  hp: Record<string, number>;
  prevMhp: number;
  prevHp: Record<string, number>;
  /** Hero id whose turn it is on stage, 'monster', or null. */
  actor: string | null;
  turn: number;
  slot: number;
  intent: Intent | null;
  mroll: { d20: number; total: number; ac: number; hit: boolean } | null;
  dice: DiceShow | null;
  crit: boolean;
}

export function liveView(b: Battle): View {
  return {
    mhp: b.monsterHp,
    count: b.count,
    hp: Object.fromEntries(b.heroes.map((h) => [h.id, h.hp])),
    prevMhp: b.monsterHp,
    prevHp: Object.fromEntries(b.heroes.map((h) => [h.id, h.hp])),
    actor: b.outcome === 'ongoing' ? b.heroes[b.turn]?.id ?? null : null,
    turn: b.turn,
    slot: b.slot,
    intent: b.intent,
    mroll: null,
    dice: null,
    crit: false,
  };
}

/** The table as it was before the events from `from` on. */
export function viewBefore(b: Battle, turn: number, slot: number, intent: Intent | null, atStart: boolean): View {
  const s = atStart ? b.start : b.shown;
  return {
    mhp: s.mhp,
    count: s.count,
    hp: { ...s.hp },
    prevMhp: s.mhp,
    prevHp: { ...s.hp },
    actor: b.heroes[turn]?.id ?? null,
    turn,
    slot,
    intent: intent ? { ...intent } : null,
    mroll: null,
    dice: null,
    crit: false,
  };
}

export interface Float {
  text: string;
  tone: 'dmg' | 'heal' | 'miss' | 'hurt';
}

/** What a beat does on screen: classes for the figures, floating numbers, a sound, and how long it lasts. */
export interface Cue {
  ms: number;
  fx: Record<string, string>;
  floats: Record<string, Float>;
  quake: boolean;
  sfx?: Sfx;
  buzz?: number | number[];
}

function scene(view: View, e: Plain) {
  if (e.t === 'crit') view.crit = true;
  else if (e.t === 'mroll') view.mroll = { d20: e.d20, total: e.total, ac: e.ac, hit: e.hit };
  else if (e.t === 'round') {
    view.intent = e.intent;
    view.actor = null;
    view.mroll = null;
  }
}

/** Apply one beat to the view and say what to animate. */
export function applyBeat(view: View, beat: Beat): Cue {
  view.prevMhp = view.mhp;
  view.prevHp = { ...view.hp };
  const cue: Cue = { ms: 0, fx: {}, floats: {}, quake: false };
  for (const e of beat.pre) scene(view, e);
  const e = beat.ev;
  if (!e) return cue;
  const hero = view.actor && view.actor !== 'monster' ? view.actor : null;
  switch (e.t) {
    case 'act':
      view.actor = e.hero;
      cue.fx[e.hero] = 'h-step';
      cue.ms = 420;
      cue.sfx = 'tap';
      break;
    case 'miss':
      view.dice = null;
      if (hero) cue.fx[hero] = 'h-lunge';
      cue.fx.monster = 'm-dodge';
      cue.floats.monster = { text: t('stage.miss'), tone: 'miss' };
      cue.sfx = 'miss';
      cue.ms = 1000;
      break;
    case 'mhp':
      view.mhp = e.hp;
      view.dice = null;
      if (e.delta < 0) {
        if (hero) cue.fx[hero] = 'h-lunge';
        cue.fx.monster = 'm-hit';
        cue.floats.monster = { text: `${e.delta}`, tone: 'dmg' };
        cue.quake = view.crit;
        cue.sfx = view.crit ? 'crit' : 'hit';
        cue.buzz = view.crit ? [40, 30, 60] : 30;
        view.crit = false;
        cue.ms = 1100;
      } else {
        cue.fx.monster = 'h-heal';
        cue.floats.monster = { text: `+${e.delta}`, tone: 'heal' };
        cue.sfx = 'heal';
        cue.ms = 800;
      }
      break;
    case 'count':
      view.count = e.count;
      view.dice = null;
      if (e.delta < 0) {
        if (hero) cue.fx[hero] = 'h-lunge';
        cue.fx.monster = 'm-poof';
        cue.floats.monster = { text: e.count > 0 ? t('stage.left', { n: e.count }) : t('stage.poof'), tone: 'dmg' };
        cue.sfx = 'poof';
        cue.buzz = 30;
        cue.ms = 1000;
      } else {
        cue.fx.monster = 'm-giggle';
        cue.floats.monster = { text: `+${e.delta}`, tone: 'miss' };
        cue.ms = 800;
      }
      break;
    case 'hp':
      view.hp[e.hero] = e.hp;
      view.dice = null;
      if (e.delta < 0) {
        if (view.actor === 'monster') cue.fx.monster = 'm-lunge';
        cue.fx[e.hero] = 'h-hit';
        cue.floats[e.hero] = { text: `${e.delta}`, tone: 'hurt' };
        cue.sfx = 'hurt';
        cue.buzz = 30;
        cue.ms = 1100;
      } else {
        cue.fx[e.hero] = 'h-heal';
        cue.floats[e.hero] = { text: `+${e.delta}`, tone: 'heal' };
        cue.sfx = 'heal';
        cue.ms = 900;
      }
      break;
    case 'monster':
      view.actor = 'monster';
      view.dice = null;
      view.mroll = null;
      cue.fx.monster = 'm-pulse';
      cue.ms = 700;
      break;
    case 'monsterMiss':
      cue.fx.monster = 'm-lunge';
      cue.fx[e.hero] = 'h-dodge';
      cue.floats[e.hero] = { text: t('stage.miss'), tone: 'miss' };
      cue.sfx = 'miss';
      cue.ms = 1000;
      break;
    default:
      scene(view, e);
      cue.ms = 200;
  }
  return cue;
}

// ---------------------------------------------------------------- drawing

/** A big die for the middle of the table. */
export function sdie(value: number | string, cls = '', sides = 20): string {
  return `<div class="sdie s${sides} ${cls}" aria-label="d${sides}: ${value}"><span>${value}</span>${sides === 20 ? '' : `<small>d${sides}</small>`}</div>`;
}

export function diceShowHtml(d: DiceShow): string {
  const dice = d.values.map((v, i) => sdie(v, `${d.kept !== undefined && i !== d.kept ? 'dim' : ''} ${d.gold ? 'gold' : ''}`, d.sides)).join('');
  return `<div class="dice-show"><div class="sdice">${dice}</div><div class="roll-line ${d.tone}">${d.line}</div></div>`;
}

function pct(n: number, max: number): number {
  return Math.max(0, Math.min(100, (100 * n) / Math.max(1, max)));
}

/** A bar that slides from where it was to where it is (the page finishes the slide after drawing). */
function bar(cls: string, from: number, to: number, max: number): string {
  const a = pct(from, max);
  const b = pct(to, max);
  const tone = b > 50 ? 'hi' : b > 25 ? 'mid' : 'lo';
  return `<div class="sbar ${cls} ${tone}"><i style="width:${a}%" data-to="${b}%"></i></div>`;
}

const floatHtml = (f?: Float) => (f ? `<div class="sfloat ${f.tone}">${esc(f.text)}</div>` : '');

const STATUS: [(b: Battle, h: Hero) => boolean, string][] = [
  [(b, h) => b.dodging.includes(h.id), '💨'],
  [(b, h) => b.warded.includes(h.id), '🫧'],
  [(b, h) => b.raging.includes(h.id), '😡'],
  [(b, h) => b.blessed.includes(h.id), '🙏'],
  [(b, h) => b.helped.includes(h.id), '🤝'],
  [(b, h) => !!b.inspired[h.id], '🎶'],
  [(b, h) => b.markedBy === h.id, '🎯'],
];

export interface StageParts {
  b: Battle;
  view: View;
  cue: Cue | null;
  /** True while a beat is playing or the dice are out: nobody is being asked to choose. */
  busy: boolean;
  colorOf: (id: string) => string;
  /** Replaces the dice area (a roll in progress). */
  dice: string;
  intentText: (i: Intent) => string;
  banner: string;
  muted: boolean;
  pace: 'tap' | 'auto';
  hint: string | null;
  canLeave: boolean;
}

export function stageHtml(p: StageParts): string {
  const { b, view, cue } = p;
  const m = b.monster;
  const elite = isElite(b);
  const fx = cue?.fx ?? {};
  const floats = cue?.floats ?? {};
  const monsterOut = b.outcome === 'won' && !p.busy;
  const n = Math.max(1, view.count);
  const figs = Array.from({ length: Math.min(n, 3) }, () => `<span>${m.emoji}</span>`).join('');

  const heroes = b.heroes
    .map((h) => {
      const hp = view.hp[h.id] ?? h.hp;
      const down = hp <= 0;
      const now = !p.busy && view.actor === h.id && b.outcome === 'ongoing';
      const stepped = view.actor === h.id && b.outcome === 'ongoing';
      const badges = [...STATUS.filter(([f]) => f(b, h)).map(([, e]) => e), courageOf(h) > 0 ? `💪${courageOf(h)}` : ''].filter(Boolean);
      return `
      <div class="sh ${fx[h.id] ?? ''} ${stepped ? 'front' : ''} ${now ? 'now' : ''} ${down ? 'down' : ''}" style="--hero:${p.colorOf(h.id)}" data-act="open-sheet" data-v="${h.id}" role="button" tabindex="0" title="${t('sheet.open')}">
        ${now ? `<div class="sh-turn">▼ ${t('stage.yourTurn')}</div>` : ''}
        <div class="sh-emoji">${getSpecies(h.speciesId).emoji}<small>${getClass(h.classId).emoji}</small></div>
        <div class="sh-base"></div>
        <div class="sh-name">${esc(h.name)}</div>
        ${bar('hero', view.prevHp[h.id] ?? hp, hp, h.maxHp)}
        <div class="sh-hp">${down ? '💫' : `${hp}/${h.maxHp}`}</div>
        ${badges.length ? `<div class="sh-badges">${badges.join(' ')}</div>` : ''}
        ${floatHtml(floats[h.id])}
      </div>`;
    })
    .join('');

  const intent = view.intent && elite && b.outcome === 'ongoing' && view.actor !== 'monster' ? view.intent : null;
  const target = intent?.target ?? null;
  const intentHtml = intent ? `<div class="intent-bubble" style="--tc:${target ? p.colorOf(target) : '#d9483b'}">${p.intentText(intent)}</div>` : '';
  const mroll = view.mroll
    ? `<div class="mroll ${view.mroll.hit ? 'hit' : 'miss'}"><div class="sdie small">${view.mroll.d20}</div><div class="roll-line">${view.mroll.total} vs 🛡️${view.mroll.ac}</div></div>`
    : '';
  const dice = p.dice || (view.dice ? diceShowHtml(view.dice) : '');

  return `
  <section class="stage ${cue?.quake ? 'quake' : ''}" data-act="skip" aria-label="${esc(m.name)}">
    <div class="stage-tools">
      <button class="icon-btn" data-act="mute" aria-label="${t(p.muted ? 'stage.unmute' : 'stage.mute')}" title="${t(p.muted ? 'stage.unmute' : 'stage.mute')}">${p.muted ? '🔇' : '🔊'}</button>
      <button class="icon-btn" data-act="pace" aria-label="${t('stage.pace')}" title="${t(p.pace === 'tap' ? 'stage.pace.tap' : 'stage.pace.auto')}">${p.pace === 'tap' ? '👆' : '⏩'}</button>
      <button class="icon-btn" data-act="log" aria-label="${t('stage.log')}" title="${t('stage.log')}">📜</button>
      ${p.hint ? `<button class="icon-btn" data-act="hint" aria-label="${t('battle.hint')}" title="${t('battle.hint')}">💡</button>` : ''}
      ${p.canLeave ? `<button class="icon-btn" data-act="leave" aria-label="${t('battle.leave')}" title="${t('battle.leave')}">🏳️</button>` : ''}
    </div>
    <div class="m-card">
      <div class="m-name"><b>${esc(m.name)}</b>${elite ? `<span class="round">${t('battle.round', { n: b.round })}</span>` : n > 1 ? `<span class="round">×${n}</span>` : `<span class="round">🛡️ ${monsterAc(b)}</span>`}</div>
      ${elite ? `${bar('monster', view.prevMhp, view.mhp, b.monsterMaxHp)}<div class="m-hp">${view.mhp} / ${b.monsterMaxHp}</div>` : ''}
    </div>
    ${intentHtml}
    <div class="m-fig ${monsterOut ? 'gone' : ''} ${fx.monster ?? (b.outcome === 'ongoing' && !p.busy ? 'm-idle' : '')}">
      <div class="m-emoji">${figs}</div>
      <div class="m-base"></div>
      ${floatHtml(floats.monster)}
    </div>
    <div class="h-row">${heroes}</div>
    <div class="dice-zone">${dice}${mroll}</div>
  </section>`;
}

/** Stretch the bars to their new size (called right after the page is drawn, so they slide). */
export function slideBars(root: ParentNode): void {
  const bars = [...root.querySelectorAll<HTMLElement>('.sbar > i[data-to]')];
  if (!bars.length) return;
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      for (const el of bars) el.style.width = el.dataset.to!;
    }),
  );
}

export const alive = (b: Battle) => b.heroes.filter(isUp);

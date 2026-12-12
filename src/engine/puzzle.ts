import type { Rng } from './rng';

/** Puzzle rooms: the kid thinks, the screen shows the picture, the grown-up reads the hints. */
export type PuzzleKind = 'shadow' | 'soup' | 'door' | 'pattern' | 'tracks' | 'scale' | 'echo' | 'mirrors' | 'alchemy' | 'stars' | 'riddle' | 'clocks' | 'prints';
/** Kinds that are "pick the right one of four". */
export const CHOICE_KINDS: PuzzleKind[] = ['shadow', 'pattern', 'tracks', 'mirrors', 'alchemy', 'stars', 'riddle', 'clocks', 'prints'];

export const SHADOW_THINGS = ['🫖', '🪖', '🦴', '🏮', '🗝️', '🍄', '🥄', '🕯️'];
export const SOUP_INGREDIENTS = [
  { emoji: '🌶️', pts: 3 },
  { emoji: '🍄', pts: 2 },
  { emoji: '🐀', pts: 1 },
];
export const STONE_SYMBOLS = ['🔴', '🔵', '🟡', '🟢', '🟣'];
export const TRACK_ANIMALS = [
  { id: 'fox', emoji: '🦊' },
  { id: 'bear', emoji: '🐻' },
  { id: 'deer', emoji: '🦌' },
  { id: 'rabbit', emoji: '🐇' },
  { id: 'owl', emoji: '🦉' },
  { id: 'squirrel', emoji: '🐿️' },
];
export const GEM_INGREDIENTS = [
  { emoji: '🔴', pts: 3 },
  { emoji: '🔵', pts: 2 },
  { emoji: '🟢', pts: 1 },
];
export const ECHO_NOTES = ['🔴', '🔵', '🟢', '🟡'];
export const STAR_SYMBOLS = ['⭐', '🌙', '☄️', '🪐', '✨'];
export const RIDDLES = [
  { id: 'wash', answer: '💧' },
  { id: 'egg', answer: '🥚' },
  { id: 'shadow', answer: '🌑' },
  { id: 'echo', answer: '🔊' },
  { id: 'clock', answer: '🕰️' },
  { id: 'candle', answer: '🕯️' },
];
export const CLOCK_FACES: Record<number, string> = { 1: '🕐', 2: '🕑', 3: '🕒', 4: '🕓', 5: '🕔', 6: '🕕', 7: '🕖', 8: '🕗', 9: '🕘', 10: '🕙', 11: '🕚', 12: '🕛' };
export const PRINT_SYMBOLS = ['🌀', '🔷', '⭕', '❇️', '🔶', '🔘'];
export const ARROWS = { N: '⬆️', E: '➡️', S: '⬇️', W: '⬅️' } as const;
/** A "/" mirror turns light like this; a "\\" mirror the other way. */
const SLASH: Record<string, string> = { E: 'N', N: 'E', W: 'S', S: 'W' };
const BACKSLASH: Record<string, string> = { E: 'S', S: 'E', W: 'N', N: 'W' };
export const MIX_COLORS = [
  { id: 'purple', mix: '🔴🔵' },
  { id: 'green', mix: '🔵🟡' },
  { id: 'orange', mix: '🔴🟡' },
];
export const MIX_WRONG = ['🔴🔴', '🔵🔵', '🟡🟡'];
export const DOOR_SYMBOLS = ['🌙', '⭐', '☀️', '🔥', '💧', '🍃'];
export const POT_MAX = 6;
export const MAX_HINTS = 3;

export interface ShadowData {
  options: string[];
  answer: number;
  /** Options the third hint crossed out. */
  out: number[];
  /** Pattern: the stones already shown (the answer is the next one). */
  prompt?: string[];
  /** Tracks: which animal's clue text to read out. */
  clue?: string;
}
export interface SoupData {
  target: number;
  pot: string[];
  solution: string[];
}
export interface EchoData {
  seq: string[];
  entered: string[];
  /** The crystals are glowing now (until the first tap, or always after the third hint). */
  show: boolean;
  pinned: boolean;
}
export interface DoorData {
  code: string[];
  symbols: string[];
  entered: string[];
  /** Which code symbols the party has already seen on a wall. */
  found: boolean[];
}

export interface Puzzle {
  kind: PuzzleKind;
  hints: number;
  wrong: number;
  /** Set after a wrong answer, until the next move. */
  lastWrong?: boolean;
  data: ShadowData | SoupData | DoorData | EchoData;
}

export function sumPot(pot: string[]): number {
  return pot.reduce((n, e) => n + ([...SOUP_INGREDIENTS, ...GEM_INGREDIENTS].find((i) => i.emoji === e)?.pts ?? 0), 0);
}

/** A way to make the target using the biggest ingredients first. */
export function soupSolution(target: number, list = SOUP_INGREDIENTS): string[] {
  const out: string[] = [];
  let left = target;
  for (const ing of list) while (left >= ing.pts) {
    out.push(ing.emoji);
    left -= ing.pts;
  }
  return out;
}

export function createPuzzle(kind: PuzzleKind, rng: Rng, door?: { code: string[]; found: boolean[] }): Puzzle {
  switch (kind) {
    case 'shadow': {
      const pool = [...SHADOW_THINGS];
      const options: string[] = [];
      while (options.length < 4) options.push(pool.splice(rng.int(0, pool.length - 1), 1)[0]);
      return { kind, hints: 0, wrong: 0, data: { options, answer: rng.int(0, 3), out: [] } satisfies ShadowData };
    }
    case 'pattern': {
      const syms = [...STONE_SYMBOLS].sort(() => rng.next() - 0.5);
      const unit = syms.slice(0, 3);
      const seq = [...unit, ...unit].slice(0, 5);
      const answer = unit[2];
      const options = [answer, ...syms.filter((s) => s !== answer).slice(0, 3)].sort(() => rng.next() - 0.5);
      return { kind, hints: 0, wrong: 0, data: { options, answer: options.indexOf(answer), out: [], prompt: seq } satisfies ShadowData };
    }
    case 'tracks': {
      const pool = [...TRACK_ANIMALS].sort(() => rng.next() - 0.5).slice(0, 4);
      const answer = rng.int(0, 3);
      return { kind, hints: 0, wrong: 0, data: { options: pool.map((a) => a.emoji), answer, out: [], clue: pool[answer].id } satisfies ShadowData };
    }
    case 'clocks': {
      const hours = [...Array(12).keys()].map((n) => n + 1).sort(() => rng.next() - 0.5).slice(0, 4);
      const answer = rng.int(0, 3);
      return { kind, hints: 0, wrong: 0, data: { options: hours.map((h) => CLOCK_FACES[h]), answer, out: [], clue: String(hours[answer]) } satisfies ShadowData };
    }
    case 'prints': {
      const syms = [...PRINT_SYMBOLS].sort(() => rng.next() - 0.5).slice(0, 4);
      const answer = rng.int(0, 3);
      return { kind, hints: 0, wrong: 0, data: { options: syms, answer, out: [], prompt: [syms[answer]] } satisfies ShadowData };
    }
    case 'stars': {
      const syms = [...STAR_SYMBOLS].sort(() => rng.next() - 0.5);
      const unit = syms.slice(0, 3);
      const seq = [...unit, ...unit].slice(0, 5);
      const answer = unit[2];
      const options = [answer, ...syms.filter((s) => s !== answer).slice(0, 3)].sort(() => rng.next() - 0.5);
      return { kind, hints: 0, wrong: 0, data: { options, answer: options.indexOf(answer), out: [], prompt: seq } satisfies ShadowData };
    }
    case 'riddle': {
      const r = RIDDLES[rng.int(0, RIDDLES.length - 1)];
      const options = [r.answer, ...RIDDLES.filter((x) => x.id !== r.id).sort(() => rng.next() - 0.5).slice(0, 3).map((x) => x.answer)].sort(() => rng.next() - 0.5);
      return { kind, hints: 0, wrong: 0, data: { options, answer: options.indexOf(r.answer), out: [], clue: r.id } satisfies ShadowData };
    }
    case 'mirrors': {
      const n = rng.int(2, 3);
      const mirrors = Array.from({ length: n }, () => (rng.next() < 0.5 ? '╱' : '╲'));
      let dir = 'E';
      for (const m of mirrors) dir = (m === '╱' ? SLASH : BACKSLASH)[dir];
      // Start with the beam going east; each mirror turns it. The picks are the four directions.
      const keys = ['N', 'E', 'S', 'W'] as const;
      const options = keys.map((k) => ARROWS[k]);
      return { kind, hints: 0, wrong: 0, data: { options, answer: keys.indexOf(dir as 'N'), out: [], prompt: ['💡', ARROWS.E, ...mirrors.map((m) => `🪞${m}`)] } satisfies ShadowData };
    }
    case 'alchemy': {
      const c = MIX_COLORS[rng.int(0, MIX_COLORS.length - 1)];
      const others = [...MIX_COLORS.filter((x) => x.id !== c.id).map((x) => x.mix), ...MIX_WRONG].sort(() => rng.next() - 0.5).slice(0, 3);
      const options = [c.mix, ...others].sort(() => rng.next() - 0.5);
      return { kind, hints: 0, wrong: 0, data: { options, answer: options.indexOf(c.mix), out: [], clue: c.id } satisfies ShadowData };
    }
    case 'scale': {
      const target = rng.int(5, 10);
      return { kind, hints: 0, wrong: 0, data: { target, pot: [], solution: soupSolution(target, GEM_INGREDIENTS) } satisfies SoupData };
    }
    case 'echo': {
      const seq = Array.from({ length: rng.int(3, 5) }, () => ECHO_NOTES[rng.int(0, 3)]);
      return { kind, hints: 0, wrong: 0, data: { seq, entered: [], show: true, pinned: false } satisfies EchoData };
    }
    case 'soup': {
      const target = rng.int(5, 9);
      return { kind, hints: 0, wrong: 0, data: { target, pot: [], solution: soupSolution(target) } satisfies SoupData };
    }
    case 'door': {
      const code = door?.code ?? [...DOOR_SYMBOLS].sort(() => rng.next() - 0.5).slice(0, 3);
      return { kind, hints: 0, wrong: 0, data: { code, symbols: DOOR_SYMBOLS, entered: [], found: door?.found ? [...door.found] : [false, false, false] } satisfies DoorData };
    }
  }
}

/** i18n key + params for hint number n (1-based). The third hint also changes the puzzle. */
export function hintFor(p: Puzzle, n: number): { key: string; params: Record<string, string | number> } {
  const key = `puzzle.${p.kind}.hint${n}`;
  if (p.kind === 'soup' || p.kind === 'scale') {
    const s = p.data as SoupData;
    return { key, params: { left: s.target - sumPot(s.pot), first: s.solution[0] } };
  }
  if (p.kind === 'door') {
    const d = p.data as DoorData;
    return { key, params: { n: d.found.filter(Boolean).length, first: d.code[0] } };
  }
  if (p.kind === 'clocks') return { key, params: { hour: (p.data as ShadowData).clue ?? '' } };
  if (p.kind === 'tracks' || p.kind === 'alchemy' || p.kind === 'riddle') return { key, params: { clue: (p.data as ShadowData).clue ?? '' } };
  return { key, params: {} };
}

/** Ask for the next hint. Returns false when all hints are used. */
export function useHint(p: Puzzle): boolean {
  if (p.hints >= MAX_HINTS) return false;
  p.hints++;
  if (p.hints === 3) {
    if (CHOICE_KINDS.includes(p.kind)) {
      const s = p.data as ShadowData;
      s.out = [0, 1, 2, 3].filter((i) => i !== s.answer).slice(0, 2);
    }
    if (p.kind === 'door') (p.data as DoorData).found[0] = true;
    if (p.kind === 'echo') {
      const e = p.data as EchoData;
      e.pinned = true;
      e.show = true;
    }
  }
  return true;
}

export const notesOpen = (p: Puzzle): boolean => p.kind === 'door' && p.hints >= 2;

/** Shadow: pick option i. */
export function pickShadow(p: Puzzle, i: number): boolean {
  const s = p.data as ShadowData;
  if (s.out.includes(i)) return false;
  const ok = i === s.answer;
  p.lastWrong = !ok;
  if (!ok) p.wrong++;
  return ok;
}

export function addToPot(p: Puzzle, emoji: string): void {
  const s = p.data as SoupData;
  if (s.pot.length < POT_MAX) s.pot.push(emoji);
  p.lastWrong = false;
}
export function clearPot(p: Puzzle): void {
  (p.data as SoupData).pot = [];
  p.lastWrong = false;
}
/** Serve the soup: true if the spice is exactly right. A wrong soup puffs smoke and empties the pot. */
export function serveSoup(p: Puzzle): boolean {
  const s = p.data as SoupData;
  const ok = sumPot(s.pot) === s.target;
  p.lastWrong = !ok;
  if (!ok) {
    p.wrong++;
    s.pot = [];
  }
  return ok;
}

/** Door: press a symbol. After three, the door checks. Returns 'more' | 'open' | 'wrong'. */
export function pressSymbol(p: Puzzle, sym: string): 'more' | 'open' | 'wrong' {
  const d = p.data as DoorData;
  p.lastWrong = false;
  if (d.entered.length >= 3) d.entered = [];
  d.entered.push(sym);
  if (d.entered.length < 3) return 'more';
  if (d.entered.every((s, i) => s === d.code[i])) return 'open';
  d.entered = [];
  p.wrong++;
  p.lastWrong = true;
  return 'wrong';
}
export function clearSymbols(p: Puzzle): void {
  (p.data as DoorData).entered = [];
  p.lastWrong = false;
}

/** Echo: tap a crystal. The glow hides after the first tap (unless pinned by the third hint). */
export function pressEcho(p: Puzzle, note: string): 'more' | 'open' | 'wrong' {
  const e = p.data as EchoData;
  p.lastWrong = false;
  if (!e.pinned) e.show = false;
  e.entered.push(note);
  const i = e.entered.length - 1;
  if (e.entered[i] !== e.seq[i]) {
    e.entered = [];
    e.show = true;
    p.wrong++;
    p.lastWrong = true;
    return 'wrong';
  }
  return e.entered.length === e.seq.length ? 'open' : 'more';
}
/** Play the crystals again from the start. */
export function replayEcho(p: Puzzle): void {
  const e = p.data as EchoData;
  e.entered = [];
  e.show = true;
  p.lastWrong = false;
}

import { afterAll, describe, expect, it } from 'vitest';
import { createHero } from '../src/engine/character';
import { CONTENT, DEFAULT_PACK, listPacks, usePack } from '../src/engine/data';
import { PUZZLE_BUTTONS, createDungeon, lootChoices, puzzleButton, takeLoot, type Dungeon } from '../src/engine/dungeon';
import { POT_MAX, createPuzzle, type PuzzleKind } from '../src/engine/puzzle';
import { Rng } from '../src/engine/rng';
import { dungeonScreen } from '../src/ui/dungeonView';

/**
 * Guards against "I press the button and nothing happens".
 * 1. Every button the screens draw (data-act) has a case in the app's click handler.
 * 2. Every puzzle room in every pack draws buttons that each do something when pressed.
 */

/** The UI source files, as text. */
const UI = import.meta.glob('../src/ui/*.ts', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>;
const read = (f: string) => UI[`../src/ui/${f}`];

/** Every data-act value the UI files can draw: literals, plus names passed to the small button helpers. */
function drawnActs(): Set<string> {
  const acts = new Set<string>();
  for (const src of Object.values(UI)) {
    for (const m of src.matchAll(/data-act="([a-z][a-z0-9-]*)"/g)) acts.add(m[1]);
    for (const m of src.matchAll(/\bbtn\('([a-z][a-z0-9-]*)'/g)) acts.add(m[1]);
    for (const m of src.matchAll(/\bpicker\([^,]+,\s*'([a-z][a-z0-9-]*)'/g)) acts.add(m[1]);
    for (const m of src.matchAll(/const close = [^;]*/g)) for (const n of m[0].matchAll(/'([a-z][a-z0-9-]*)'/g)) acts.add(n[1]);
  }
  return acts;
}

describe('every button has a handler', () => {
  it('each data-act drawn by the UI has a case in handleClick', () => {
    const app = read('app.ts');
    const handled = new Set([...app.matchAll(/case '([a-z][a-z0-9-]*)':/g)].map((m) => m[1]));
    const acts = drawnActs();
    expect(acts.size).toBeGreaterThan(40);
    const missing = [...acts].filter((a) => !handled.has(a));
    expect(missing).toEqual([]);
  });
});

/** The buttons in a rendered puzzle dialog. */
function puzzleButtons(html: string): { act: string; v: string; disabled: boolean }[] {
  const dialog = html.slice(html.indexOf('dialog event story puzzle'));
  return [...dialog.matchAll(/<button[^>]*data-act="([^"]+)"[^>]*>/g)].map((m) => ({
    act: m[1],
    v: /data-v="([^"]*)"/.exec(m[0])?.[1] ?? '',
    disabled: /\sdisabled/.test(m[0]),
  }));
}

const snap = (d: Dungeon) => JSON.stringify({ p: d.pending, log: d.log.length });

function withPuzzle(room: string, kind: PuzzleKind, seed: number): Dungeon {
  const rng = new Rng(seed);
  const hero = createHero({ name: 'Mia', speciesId: CONTENT.species[0].id, classId: CONTENT.classes[0].id, backgroundId: CONTENT.backgrounds[0].id });
  const chapter = CONTENT.chapters.find((c) => c.story.some((r) => r.id === room)) ?? CONTENT.chapters[0];
  const d = createDungeon(chapter, [hero], rng);
  d.pending = { type: 'puzzle', heroId: hero.id, room, pos: { ...d.pos[hero.id] }, puzzle: createPuzzle(kind, rng, d.door) };
  return d;
}

for (const pack of listPacks()) {
  describe(`puzzle rooms in ${pack.id}`, () => {
    usePack(pack.id);
    afterAll(() => void usePack(DEFAULT_PACK));
    const rooms: { room: string; kind: PuzzleKind }[] = [];
    for (const ch of CONTENT.chapters) {
      for (const r of ch.story) if (r.puzzle) rooms.push({ room: r.id, kind: r.puzzle as PuzzleKind });
      if (ch.door) rooms.push({ room: 'codeDoor', kind: 'door' });
    }

    it('has puzzle rooms', () => expect(rooms.length).toBeGreaterThan(0));

    for (const { room, kind } of rooms) {
      it(`${room} (${kind}): every button does something`, () => {
        usePack(pack.id);
        const fresh = withPuzzle(room, kind, 7);
        const buttons = puzzleButtons(dungeonScreen(fresh, ''));
        expect(buttons.length).toBeGreaterThan(3);
        for (const b of buttons) {
          if (b.disabled || b.act === 'pz-force') continue; // the force roll goes through the dice screen
          expect(PUZZLE_BUTTONS as readonly string[]).toContain(b.act);
          const d = structuredClone(fresh);
          // "Start over" only does something once there is something to start over.
          if (b.act === 'pz-clear') {
            const first = buttons.find((x) => x.act === 'pz-add' || x.act === 'pz-symbol');
            if (first) puzzleButton(d, first.act, first.v);
          }
          const before = snap(d);
          expect(puzzleButton(d, b.act, b.v)).toBe(true);
          expect(snap(d), `${b.act}:${b.v} did nothing`).not.toBe(before);
        }
      });
    }
  });
}

describe('a full pot', () => {
  for (const kind of ['soup', 'scale'] as const) {
    it(`${kind}: ingredient buttons turn off and the screen says what to do`, () => {
      const room = kind === 'soup' ? 'goblinSoup' : 'dwarfScale';
      const d = withPuzzle(room, kind, 3);
      const add = puzzleButtons(dungeonScreen(d, '')).find((b) => b.act === 'pz-add')!;
      for (let i = 0; i < POT_MAX; i++) puzzleButton(d, 'pz-add', add.v);
      const html = dungeonScreen(d, '');
      expect(html).toContain('pz-full');
      const after = puzzleButtons(html);
      expect(after.filter((b) => b.act === 'pz-add').every((b) => b.disabled)).toBe(true);
      expect(after.find((b) => b.act === 'pz-serve')!.disabled).toBe(false);
      expect(after.find((b) => b.act === 'pz-clear')!.disabled).toBe(false);
    });
  }
});

describe('treasure after a puzzle', () => {
  // Solving a puzzle opens the treasure screen. With a full backpack it offers swaps; that screen once crashed,
  // which left the puzzle frozen on screen so no button did anything.
  it('the treasure screen draws when the backpack is full (swap choices)', () => {
    const d = withPuzzle('goblinSoup', 'soup', 5);
    const hero = d.heroes[0];
    while (hero.items.length < 4) hero.items.push(CONTENT.items[0].id as never);
    while (hero.weapons.length < 3) hero.weapons.push(CONTENT.weapons.find((w) => !hero.weapons.includes(w.id))!.id);
    const weapon = CONTENT.weapons.find((w) => !hero.weapons.includes(w.id))!;
    const looks: [Parameters<typeof lootChoices>[1], string][] = [
      [{ type: 'weapon', id: weapon.id }, 'weapon'],
      [{ type: 'item', id: CONTENT.items[0].id as never }, 'item'],
    ];
    for (const [loot, what] of looks) {
      expect(lootChoices(hero, loot).some((c) => c.replace !== null), `${what} should need a swap`).toBe(true);
      d.pending = { type: 'loot', heroId: hero.id, loot, afterFight: false };
      const html = dungeonScreen(d, '');
      // One card per thing in the backpack (tap = leave that one behind), plus one for the new find (tap = leave the new one).
      const owned = what === 'weapon' ? hero.weapons.length : hero.items.length;
      expect(html.match(/data-act="d-take"/g)?.length).toBe(owned);
      expect(html.match(/data-act="d-leave-loot"/g)?.length).toBe(1);
      expect(html).toContain('drop-card new');
    }
  });

  it('tapping a backpack card drops that one and keeps the new find', () => {
    const d = withPuzzle('goblinSoup', 'soup', 5);
    const hero = d.heroes[0];
    while (hero.items.length < 4) hero.items.push(CONTENT.items[0].id as never);
    const fresh = CONTENT.items.find((it) => it.id !== CONTENT.items[0].id)!.id as never;
    hero.items[2] = CONTENT.items[1].id as never;
    d.pending = { type: 'loot', heroId: hero.id, loot: { type: 'item', id: fresh }, afterFight: false };
    const choice = lootChoices(hero, { type: 'item', id: fresh })[2];
    takeLoot(d, choice);
    expect(hero.items[2]).toBe(fresh);
    expect(hero.items.length).toBe(4);
  });
});

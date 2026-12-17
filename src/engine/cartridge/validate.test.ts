import { describe, expect, it } from 'vitest';
import { ENGINE_MAJOR, type Loose, loose, rawMini } from './testFixture';
import type { CartridgeError } from './types';
import { validateCartridge } from './validate';

function errorsFor(edit: (c: Loose) => void): CartridgeError[] {
  const raw = rawMini();
  edit(loose(raw));
  const res = validateCartridge(raw, ENGINE_MAJOR);
  if (res.ok) throw new Error('expected validation to fail');
  return res.errors;
}

function expectOne(errors: CartridgeError[], file: string, path: string, bad: string) {
  expect(errors).toHaveLength(1);
  expect(errors[0]?.file).toBe(file);
  expect(errors[0]?.path).toBe(path);
  expect(errors[0]?.message).toContain(bad);
}

describe('validateCartridge', () => {
  it('accepts test-mini', () => {
    expect(validateCartridge(rawMini(), ENGINE_MAJOR).ok).toBe(true);
  });

  it('requires miss narration on every monster', () => {
    const e = errorsFor((c) => {
      c.files.monsters[0].narration.miss = [];
    });
    expect(e.some((x) => x.file === 'monsters.json' && x.path.includes('narration.miss'))).toBe(
      true,
    );
    const unknown = errorsFor((c) => {
      c.files.monsters[0].narration.miss = ['narration.nowhere'];
    });
    expect(unknown[0]?.path).toBe('monsters[0].narration.miss[0]');
  });

  it('refuses an engine major mismatch with exactly one error', () => {
    const res = validateCartridge(rawMini(), 2);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.errors).toHaveLength(1);
  });

  it('reports manifest shape errors', () => {
    const e = errorsFor((c) => {
      c.manifest.theme.primary = 'blue';
    });
    expectOne(e, 'manifest.json', 'theme.primary', '"blue"');
  });

  it('requires chapters to be absent or empty', () => {
    const e = errorsFor((c) => {
      c.manifest.chapters = [{}];
    });
    expect(e[0]?.path).toBe('chapters');
  });

  it('collects shape errors from several files', () => {
    const e = errorsFor((c) => {
      c.files.monsters[0].evasion = 12;
      c.files.items[1].dodgeBonus = 9;
    });
    expect(e.map((x) => `${x.file}:${x.path}`).sort()).toEqual([
      'items.json:items[1].dodgeBonus',
      'monsters.json:monsters[0].evasion',
    ]);
  });

  it('reports a missing field by path', () => {
    const e = errorsFor((c) => {
      delete c.files.tiles.camp;
    });
    expectOne(e, 'tiles.json', 'camp', 'missing');
  });

  it('rejects an unknown intent', () => {
    const e = errorsFor((c) => {
      c.files.monsters[1].telegraph[0].type = 'slash';
    });
    expectOne(e, 'monsters.json', 'monsters[1].telegraph[0].type', '"slash" is not a known intent');
    expect(e[0]?.message).toContain('Use one of: attack, charge, guard, heal, special.');
  });

  it('rejects unknown trait, skill, targeting and puzzle type ids', () => {
    const e = errorsFor((c) => {
      c.files.races[0].trait.id = 'flying';
      c.files.archetypes[0].skill.id = 'dance';
      c.files.monsters[0].targeting = 'nearest';
      c.files.puzzles[0].type = 'riddle';
    });
    const byPath = Object.fromEntries(e.map((x) => [`${x.file}:${x.path}`, x.message]));
    expect(byPath['races.json:races[0].trait.id']).toContain('"flying"');
    expect(byPath['archetypes.json:archetypes[0].skill.id']).toContain('"dance"');
    expect(byPath['monsters.json:monsters[0].targeting']).toContain('"nearest"');
    expect(byPath['puzzles.json:puzzles[0].type']).toContain('"riddle"');
  });

  it('rejects duplicate ids', () => {
    const e = errorsFor((c) => {
      c.files.items[1].id = 'stick';
    });
    expectOne(e, 'items.json', 'items[1].id', '"stick"');
  });

  it('rejects text keys missing from en.json', () => {
    const e = errorsFor((c) => {
      c.files.races[0].name = 'race.missing';
    });
    expectOne(e, 'races.json', 'races[0].name', '"race.missing"');
  });

  it('rejects a missing manifest title key', () => {
    const e = errorsFor((c) => {
      c.manifest.title = 'no.title';
    });
    expectOne(e, 'manifest.json', 'title', '"no.title"');
  });

  it('rejects archetype stats that do not add up to 8', () => {
    const e = errorsFor((c) => {
      c.files.archetypes[1].stats = [4, 4, 4, 4];
    });
    expectOne(e, 'archetypes.json', 'archetypes[1].stats', '16');
  });

  it('rejects an unknown starting item', () => {
    const e = errorsFor((c) => {
      c.files.archetypes[0].startingItems = ['ghost-item'];
    });
    expectOne(e, 'archetypes.json', 'archetypes[0].startingItems[0]', '"ghost-item"');
  });

  it('requires weapon data on a weapon and use effects on a consumable', () => {
    const e = errorsFor((c) => {
      delete c.files.items[0].weapon;
      delete c.files.items[2].use;
    });
    expect(e.map((x) => x.path).sort()).toEqual(['items[0].weapon', 'items[2].use']);
  });

  it('rejects weapon data on a non-weapon', () => {
    const e = errorsFor((c) => {
      c.files.items[1].weapon = { stat: 0, damage: 1 };
    });
    expectOne(e, 'items.json', 'items[1].weapon', '"padded-vest"');
  });

  it('rejects an unknown damage type', () => {
    const e = errorsFor((c) => {
      c.files.monsters[1].damageType = 'fire';
      c.files.monsters[0].immuneTo = ['cold'];
    });
    expect(e.map((x) => x.path).sort()).toEqual([
      'monsters[0].immuneTo[0]',
      'monsters[1].damageType',
    ]);
  });

  it('rejects unknown loot, item effects and race conditions', () => {
    const e = errorsFor((c) => {
      c.files.monsters[0].loot = ['nothing'];
      c.files.puzzles[0].onSolve = [{ type: 'grantItem', item: 'missing-item' }];
      c.manifest.victory = [{ type: 'raceIs', race: 'ghost' }];
    });
    const byPath = Object.fromEntries(e.map((x) => [`${x.file}:${x.path}`, x.message]));
    expect(byPath['monsters.json:monsters[0].loot[0]']).toContain('"nothing"');
    expect(byPath['puzzles.json:puzzles[0].onSolve[0].item']).toContain('"missing-item"');
    expect(byPath['manifest.json:victory[0].race']).toContain('"ghost"');
  });

  it('rejects a story tile with an unknown encounter', () => {
    const e = errorsFor((c) => {
      c.files.tiles.story[1].encounter = 'enc-nowhere';
    });
    expectOne(e, 'tiles.json', 'story[1].encounter', '"enc-nowhere"');
  });

  it('rejects encounter refs that do not match the kind', () => {
    const e = errorsFor((c) => {
      c.files.encounters[0].ref = 'gate';
      c.files.encounters[2].ref = 'blob';
      delete c.files.encounters[4].ref;
    });
    expect(e.map((x) => x.path).sort()).toEqual([
      'encounters[0].ref',
      'encounters[2].ref',
      'encounters[4].ref',
    ]);
    expect(e.find((x) => x.path === 'encounters[0].ref')?.message).toContain('"gate"');
  });

  it('rejects an even map width or height', () => {
    const e = errorsFor((c) => {
      c.manifest.map.width = 8;
      c.manifest.map.height = 6;
    });
    expect(e.map((x) => x.path).sort()).toEqual(['map.height', 'map.width']);
    expect(e.find((x) => x.path === 'map.width')?.message).toContain('8');
  });

  it('requires an event to have a check or effects', () => {
    const e = errorsFor((c) => {
      delete c.files.events[0].effects;
    });
    expect(e[0]?.file).toBe('events.json');
    expect(e[0]?.path).toBe('events[0]');
  });
  it('rejects an unknown (misspelled) key', () => {
    const e = errorsFor((c) => {
      c.files.monsters[0].evasoin = 6;
    });
    expect(e[0]?.file).toBe('monsters.json');
    expect(e[0]?.path).toContain('monsters[0]');
    expect(e[0]?.message).toContain('"evasoin" is not a known field');
  });

  it('requires an encounter kind to match the monster tier', () => {
    const e = errorsFor((c) => {
      const enc = c.files.encounters.find((x: { ref?: string }) => x.ref === 'blob');
      enc.kind = 'elite';
    });
    expect(e).toHaveLength(1);
    expect(e[0]?.path).toMatch(/^encounters\[\d+\]\.kind$/);
    expect(e[0]?.message).toContain('"minion"');
  });

  it('checks references inside monster onDefeat effects', () => {
    const e = errorsFor((c) => {
      c.files.monsters[1].onDefeat = [{ type: 'grantItem', item: 'nothing-here' }];
    });
    expectOne(e, 'monsters.json', 'monsters[1].onDefeat[0].item', '"nothing-here"');
  });
  it('reserves the shape id "camp"', () => {
    const e = errorsFor((c) => {
      c.files.tiles.shapes[0].id = 'camp';
    });
    expectOne(e, 'tiles.json', 'shapes[0].id', '"camp"');
  });

  it('requires pacifyFail narration unless the monster is unpacifiable', () => {
    const missing = errorsFor((c) => {
      delete c.files.monsters[0].narration.pacifyFail;
    });
    expect(
      missing.some((x) => x.file === 'monsters.json' && x.message.includes('pacifyFail')),
    ).toBe(true);
    const unknown = errorsFor((c) => {
      c.files.monsters[0].narration.pacifyFail = ['narration.nowhere'];
    });
    expect(unknown[0]?.path).toBe('monsters[0].narration.pacifyFail[0]');
    const tooMany = errorsFor((c) => {
      c.files.monsters[0].narration.pacifyFail = Array(4).fill('narration.blob.pacify-fail');
    });
    expect(tooMany.length).toBeGreaterThan(0);
    const raw = rawMini();
    delete loose(raw).files.monsters[1].narration.pacifyFail;
    expect(validateCartridge(raw, ENGINE_MAJOR).ok).toBe(true);
  });

  it('requires failNarration on every event check', () => {
    const missing = errorsFor((c) => {
      delete c.files.events[1].check.failNarration;
    });
    expect(missing.some((x) => x.file === 'events.json' && x.path.includes('failNarration'))).toBe(
      true,
    );
    const unknown = errorsFor((c) => {
      c.files.events[1].check.failNarration = ['narration.nowhere'];
    });
    expectOne(unknown, 'events.json', 'events[1].check.failNarration[0]', 'narration.nowhere');
  });

  it('accepts a consumable reroll item without "use" effects', () => {
    const raw = rawMini();
    expect(loose(raw).files.items.find((i: { id: string }) => i.id === 'lucky-cookie').reroll).toBe(
      true,
    );
    expect(validateCartridge(raw, ENGINE_MAJOR).ok).toBe(true);
    const e = errorsFor((c) => {
      delete c.files.items[3].reroll;
    });
    expect(e[0]?.path).toBe('items[3].use');
  });

  it('checks the damageMonster amount', () => {
    const e = errorsFor((c) => {
      c.files.items[4].use = [{ type: 'damageMonster', amount: 0 }];
    });
    expect(e.some((x) => x.file === 'items.json')).toBe(true);
  });

  describe('archetype moves', () => {
    const move = { id: 'tap', name: 'archetype.scout', icon: '1', tier: 'light' };
    it('accepts moves', () => {
      const raw = rawMini();
      loose(raw).files.archetypes[0].moves = [move, { ...move, id: 'big', tier: 'heavy', stat: 2 }];
      expect(validateCartridge(raw, ENGINE_MAJOR).ok).toBe(true);
    });

    it('rejects an unknown text key', () => {
      const e = errorsFor((c) => {
        c.files.archetypes[0].moves = [{ ...move, name: 'move.ghost' }];
      });
      expectOne(e, 'archetypes.json', 'archetypes[0].moves[0].name', '"move.ghost"');
    });

    it('rejects a duplicate id within an archetype', () => {
      const e = errorsFor((c) => {
        c.files.archetypes[0].moves = [move, { ...move }];
      });
      expectOne(e, 'archetypes.json', 'archetypes[0].moves[1].id', '"tap"');
    });

    it('rejects a bad stat slot, a bad tier and more than four moves', () => {
      for (const bad of [{ stat: 4 }, { tier: 'epic' }]) {
        const e = errorsFor((c) => {
          c.files.archetypes[0].moves = [{ ...move, ...bad }];
        });
        expect(e.length).toBeGreaterThan(0);
        expect(e[0]?.file).toBe('archetypes.json');
        expect(e[0]?.path).toContain('moves[0]');
      }
      const e = errorsFor((c) => {
        c.files.archetypes[0].moves = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ ...move, id }));
      });
      expect(e[0]?.path).toContain('moves');
    });
  });
});

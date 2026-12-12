import { describe, expect, it } from 'vitest';
import { allData, buildContent, listPacks, DEFAULT_PACK } from '../src/engine/data';
import { validateContent, validatePack } from '../src/engine/validate';

describe('adventure packs (npm run validate-pack)', () => {
  it('finds at least one pack', () => {
    expect(listPacks().length).toBeGreaterThan(0);
  });
  for (const pack of listPacks()) {
    it(`${pack.id} is valid`, () => {
      const r = validatePack(allData, pack.id);
      if (r.warnings.length) console.warn(`[${pack.id}] warnings:\n - ${r.warnings.join('\n - ')}`);
      expect(r.errors, r.errors.join('\n')).toEqual([]);
    });
  }
});

describe('validate-pack catches mistakes', () => {
  const fresh = () => structuredClone(buildContent(allData, DEFAULT_PACK));
  it('flags missing references, bad traits and content-rule words', () => {
    const c = fresh();
    c.classes[0].kit.weapons.push('nope');
    c.species[0].effects.push({ id: 'fly', on: 'hover' as never, do: [{ fly: 1 } as never] });
    c.monsters[0].desc += ' covered in blood';
    c.chapters[0].boss = 'ghostly';
    c.chapters[0].zones.mouth.monsters.push('ufo');
    const e = validateContent(c).errors.join('\n');
    expect(e).toContain('kit weapon "nope"');
    expect(e).toContain('unknown trigger "hover"');
    expect(e).toContain('unknown action "fly"');
    expect(e).toContain('content rules');
    expect(e).toContain('boss "ghostly"');
    expect(e).toContain('unknown monster "ufo"');
  });
  it('flags a monster with no ending and a chapter count mismatch', () => {
    const c = fresh();
    delete c.monsters[0].endings;
    c.pack.chapters = 9;
    const e = validateContent(c).errors.join('\n');
    expect(e).toContain('"defeated" ending');
    expect(e).toContain("9 chapter(s)");
  });
});

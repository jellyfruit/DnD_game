import { describe, expect, it } from 'vitest';
import { loadCartridge } from './load';
import { ENGINE_MAJOR } from './testFixture';

const files = import.meta.glob('/public/modules/ember-trail/**/*.json', {
  eager: true,
  import: 'default',
}) as Record<string, unknown>;

async function fetchFromDisk(path: string): Promise<unknown> {
  const hit = files[`/public/${path}`];
  if (hit === undefined) throw new Error(`no such file: ${path}`);
  return hit;
}

describe('ember-trail cartridge', () => {
  it('loads and validates with zero errors', async () => {
    const res = await loadCartridge('ember-trail', fetchFromDisk, ENGINE_MAJOR);
    expect(res).toMatchObject({ ok: true });
    if (!res.ok) return;
    const c = res.value;
    expect(c.races).toHaveLength(3);
    expect(c.archetypes).toHaveLength(3);
    for (const a of c.archetypes) {
      expect(a.moves?.map((m) => m.tier)).toEqual(['light', 'normal', 'heavy']);
    }
    expect(c.monsters.filter((m) => m.tier === 'boss')).toHaveLength(1);
    expect(c.monsters.find((m) => m.tier === 'boss')?.targeting).toBe('focus');
    expect(c.manifest.map).toMatchObject({ width: 5, height: 5, storyAfterReveals: 6 });
    expect(c.tiles.story).toHaveLength(2);
    const cards = c.tiles.shapes.reduce((n, s) => n + s.count, 0);
    expect(cards).toBeGreaterThanOrEqual(9);
  });
});

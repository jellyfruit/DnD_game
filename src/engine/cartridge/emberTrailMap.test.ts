import { describe, expect, it } from 'vitest';
import { loadCartridge } from './load';
import { ENGINE_MAJOR } from './testFixture';

const files = import.meta.glob('/public/modules/ember-trail/**/*.json', {
  eager: true,
  import: 'default',
}) as Record<string, unknown>;

async function load() {
  const res = await loadCartridge(
    'ember-trail',
    async (path) => {
      const hit = files[`/public/${path}`];
      if (hit === undefined) throw new Error(`no such file: ${path}`);
      return hit;
    },
    ENGINE_MAJOR,
  );
  if (!res.ok) throw new Error(JSON.stringify(res.errors));
  return res.value;
}

/** Steps between two cells walking 4 ways over floor and doors. */
function steps(rows: string[], from: [number, number], to: [number, number]): number {
  const seen = new Map<string, number>([[`${from[0]},${from[1]}`, 0]]);
  const queue: [number, number][] = [from];
  while (queue.length > 0) {
    const [y, x] = queue.shift() as [number, number];
    const d = seen.get(`${y},${x}`) ?? 0;
    if (y === to[0] && x === to[1]) return d;
    for (const [dy, dx] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const ny = y + dy;
      const nx = x + dx;
      const ch = rows[ny]?.[nx];
      if (!ch || ch === '#' || seen.has(`${ny},${nx}`)) continue;
      seen.set(`${ny},${nx}`, d + 1);
      queue.push([ny, nx]);
    }
  }
  return Number.POSITIVE_INFINITY;
}

describe('ember-trail room map (W13)', () => {
  it('uses every fixed encounter once, with two camps and the chief behind a locked door', async () => {
    const c = await load();
    const map = c.map;
    expect(map).toBeDefined();
    if (!map) return;
    const used = map.things.flatMap((t) => ('encounter' in t ? [t.encounter] : []));
    for (const e of c.encounters.filter((x) => x.kind !== 'empty')) expect(used).toContain(e.id);
    expect(map.things.filter((t) => t.kind === 'camp')).toHaveLength(2);
    const door = map.things.find((t) => t.kind === 'door');
    expect(door).toMatchObject({ opensWhen: { type: 'hasFlag', flag: 'found-clue' } });
  });

  it('keeps the walk short: camp to the chief in at most 8 turns of walking (M13)', async () => {
    const c = await load();
    const map = c.map;
    if (!map) throw new Error('no map');
    const camp = map.things.find((t) => t.kind === 'camp');
    const chief = map.things.find((t) => t.id === 'chief');
    const clue = map.things.find((t) => t.id === 'torn-map');
    if (!camp || !chief || !clue) throw new Error('missing things');
    const toClue = steps(map.rows, [camp.y, camp.x], [clue.y, clue.x - 1]);
    const toChief = steps(map.rows, [clue.y, clue.x - 1], [chief.y, chief.x - 1]);
    expect(Math.ceil((toClue + toChief) / 4)).toBeLessThanOrEqual(8);
  });
});

import { describe, expect, it } from 'vitest';
import { loadCartridge } from './load';
import { ENGINE_MAJOR, fetchFromDisk, type Loose, loose, rawMini } from './testFixture';
import type { CartridgeError } from './types';
import { validateCartridge } from './validate';

function errorsFor(edit: (c: Loose) => void): CartridgeError[] {
  const raw = rawMini();
  edit(loose(raw));
  const res = validateCartridge(raw, ENGINE_MAJOR);
  if (res.ok) throw new Error('expected validation to fail');
  return res.errors;
}

function only(errors: CartridgeError[], path: string, bad: string) {
  expect(errors).toHaveLength(1);
  expect(errors[0]?.file).toBe('map.json');
  expect(errors[0]?.path).toBe(path);
  expect(errors[0]?.message).toContain(bad);
}

/** Index of the first thing of a kind in test-mini's map. */
const thingIndex = (c: Loose, kind: string): number =>
  c.files.map.things.findIndex((t: { kind: string }) => t.kind === kind);

describe('room map (map.json)', () => {
  it('loads test-mini with its map', async () => {
    const res = await loadCartridge('test-mini', fetchFromDisk, ENGINE_MAJOR);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const map = res.value.map;
    expect(map?.rows.length).toBeGreaterThanOrEqual(5);
    expect(map?.things.some((t) => t.kind === 'camp')).toBe(true);
  });

  it('is optional: a cartridge without files.map still loads', () => {
    const raw = rawMini();
    const c = loose(raw);
    delete c.manifest.files.map;
    delete c.files.map;
    const res = validateCartridge(raw, ENGINE_MAJOR);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.map).toBeUndefined();
  });

  it('needs every row the same length', () => {
    const e = errorsFor((c) => {
      c.files.map.rows[2] = `${c.files.map.rows[2]}#`;
    });
    only(e, 'rows[2]', 'long');
  });

  it('only allows # . + in rows', () => {
    const e = errorsFor((c) => {
      const r: string = c.files.map.rows[0];
      c.files.map.rows[0] = `${r.slice(0, 3)}x${r.slice(4)}`;
    });
    only(e, 'rows[0]', '"x"');
  });

  it('keeps the size between 5 and 32 cells', () => {
    const e = errorsFor((c) => {
      c.files.map.rows = c.files.map.rows.slice(0, 4);
    });
    expect(e[0]?.path).toBe('rows');
  });

  it('puts things on floor, and doors on door cells', () => {
    const onWall = errorsFor((c) => {
      const i = thingIndex(c, 'chest');
      c.files.map.things[i].x = 0;
      c.files.map.things[i].y = 0;
    });
    expect(onWall[0]?.path).toMatch(/^things\[\d+\]$/);
    expect(onWall[0]?.message).toContain('wall');
    const door = errorsFor((c) => {
      const i = thingIndex(c, 'door');
      c.files.map.things[i].x = 1;
      c.files.map.things[i].y = 1;
    });
    expect(door[0]?.message).toContain('"+"');
  });

  it('keeps things inside the map and one per cell', () => {
    const outside = errorsFor((c) => {
      c.files.map.things[thingIndex(c, 'random')].x = 99;
    });
    expect(outside[0]?.message).toContain('outside');
    const twice = errorsFor((c) => {
      const a = c.files.map.things[thingIndex(c, 'random')];
      const b = c.files.map.things[thingIndex(c, 'chest')];
      b.x = a.x;
      b.y = a.y;
    });
    expect(twice[0]?.message).toContain('same cell');
  });

  it('needs unique thing ids', () => {
    const e = errorsFor((c) => {
      c.files.map.things[1].id = c.files.map.things[0].id;
    });
    expect(e[0]?.path).toBe('things[1].id');
  });

  it('needs a camp', () => {
    const e = errorsFor((c) => {
      c.files.map.things = c.files.map.things.filter((t: { kind: string }) => t.kind !== 'camp');
    });
    only(e, 'things', 'camp');
  });

  it('reports floor that cannot be reached from the first camp', () => {
    const e = errorsFor((c) => {
      // Wall off the bottom hall: its doors become walls.
      c.files.map.rows[4] = '#'.repeat(c.files.map.rows[4].length);
    });
    expect(e.some((x) => x.path.startsWith('rows[') && x.message.includes('reached'))).toBe(true);
  });

  it('checks the encounter a thing points to, and its kind', () => {
    const unknown = errorsFor((c) => {
      c.files.map.things[thingIndex(c, 'chest')].encounter = 'enc-nowhere';
    });
    expect(unknown[0]?.message).toContain('"enc-nowhere"');
    const wrongKind = errorsFor((c) => {
      c.files.map.things[thingIndex(c, 'chest')].encounter = 'enc-blob';
    });
    expect(wrongKind[0]?.message).toContain('treasure');
  });

  it('checks text keys for rooms and notes', () => {
    const room = errorsFor((c) => {
      c.files.map.rooms[0].name = 'room.nowhere';
    });
    only(room, 'rooms[0].name', 'room.nowhere');
    const note = errorsFor((c) => {
      c.files.map.things[thingIndex(c, 'note')].text = 'note.nowhere';
    });
    expect(note[0]?.message).toContain('note.nowhere');
  });

  it('keeps rooms inside the map', () => {
    const e = errorsFor((c) => {
      c.files.map.rooms[0].w = 50;
    });
    only(e, 'rooms[0]', 'outside');
  });
});

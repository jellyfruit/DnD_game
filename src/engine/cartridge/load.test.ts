import { describe, expect, it } from 'vitest';
import { loadCartridge } from './load';
import { ENGINE_MAJOR, fetchFromDisk } from './testFixture';

describe('loadCartridge', () => {
  it('loads and validates test-mini with zero errors', async () => {
    const res = await loadCartridge('test-mini', fetchFromDisk, ENGINE_MAJOR);
    expect(res).toMatchObject({ ok: true });
    if (res.ok) {
      expect(res.value.byId.monsters['big-blob']?.tier).toBe('boss');
      expect(res.value.manifest.party.startingGold).toBe(3);
    }
  });

  it('turns a missing file into an error', async () => {
    const fetchJson = (p: string) =>
      p.endsWith('items.json') ? Promise.reject(new Error('404')) : fetchFromDisk(p);
    const res = await loadCartridge('test-mini', fetchJson, ENGINE_MAJOR);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors).toHaveLength(1);
      expect(res.errors[0]?.file).toBe('items.json');
      expect(res.errors[0]?.message).toContain('Could not load "items.json"');
    }
  });

  it('turns invalid JSON into an error', async () => {
    const fetchJson = (p: string) =>
      p.endsWith('monsters.json')
        ? Promise.resolve().then(() => JSON.parse('{ nope'))
        : fetchFromDisk(p);
    const res = await loadCartridge('test-mini', fetchJson, ENGINE_MAJOR);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.errors[0]?.file).toBe('monsters.json');
  });

  it('reports a missing manifest as an error', async () => {
    const res = await loadCartridge('nope', fetchFromDisk, ENGINE_MAJOR);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.errors[0]?.file).toBe('manifest.json');
  });
});

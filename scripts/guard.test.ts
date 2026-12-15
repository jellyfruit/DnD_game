import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs without types
import { scanRoot } from './guard.mjs';

const fx = (name: string) => join(__dirname, '__fixtures__', name);

describe('guard', () => {
  it('passes on a clean fixture', () => {
    expect(scanRoot(fx('clean'))).toEqual([]);
  });
  it('fails on Math.random in an engine file', () => {
    const v = scanRoot(fx('bad-random')) as string[];
    expect(v.some((m) => m.includes('roll.ts:1') && m.includes('Math.random'))).toBe(true);
  });
  it('fails on a genre word', () => {
    const v = scanRoot(fx('bad-word')) as string[];
    expect(v.some((m) => m.includes('name.ts:1') && m.includes('genre word'))).toBe(true);
  });
  it('fails on preact import and DOM use in engine', () => {
    const v = scanRoot(fx('bad-dom')) as string[];
    expect(v.length).toBe(2);
  });
  it('exits non-zero from the CLI on a bad fixture', () => {
    expect(() =>
      execFileSync('node', [join(__dirname, 'guard.mjs'), fx('bad-random')], { stdio: 'pipe' }),
    ).toThrow();
  });
});

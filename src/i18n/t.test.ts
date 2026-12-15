import { describe, expect, it } from 'vitest';
import { t } from './t';

describe('t', () => {
  it('returns text for a known key', () => {
    expect(t('app.title')).toBe('Adventure Engine');
  });
  it('returns the key for a missing key', () => {
    expect(t('no.such.key')).toBe('no.such.key');
  });
  it('fills params', () => {
    expect(t('app.engineVersion', { version: '1.2.3' })).toBe('Engine v1.2.3');
  });
});

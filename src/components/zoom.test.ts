import { describe, expect, it } from 'vitest';
import { zoomStep } from './zoom';

const a = { row: 1, col: 2 };

describe('zoomStep (map tile <-> encounter stage)', () => {
  it('zooms in when an encounter starts', () => {
    expect(zoomStep(null, a, false)).toEqual({ dir: 'in', cell: a });
  });

  it('zooms out to the same tile when it ends', () => {
    expect(zoomStep(a, null, false)).toEqual({ dir: 'out', cell: a });
  });

  it('does nothing while the encounter goes on, or with no encounter', () => {
    expect(zoomStep(a, { ...a }, false)).toBeNull();
    expect(zoomStep(null, null, false)).toBeNull();
  });

  it('never zooms with reduced motion: an instant cut', () => {
    expect(zoomStep(null, a, true)).toBeNull();
    expect(zoomStep(a, null, true)).toBeNull();
  });
});

import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Cell } from '../engine/core';
import { type Zoom, zoomStep } from './zoom';

const reducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The pending zoom between the map and the encounter stage; the zooming element clears it when its animation ends. */
export function useZoom(cell: Cell | null): [Zoom, () => void] {
  const prev = useRef<Cell | null>(cell);
  const [zoom, setZoom] = useState<Zoom>(null);
  useLayoutEffect(() => {
    const step = zoomStep(prev.current, cell, reducedMotion());
    prev.current = cell;
    if (step) setZoom(step);
  }, [cell?.row, cell?.col]);
  return [zoom, () => setZoom(null)];
}

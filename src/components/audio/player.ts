import { type Blip, blip, drumBlip } from './chip';
import type { Graph } from './ctx';
import { type Hit, stepSeconds, type Tune } from './sequencer';

const VOL = { pulse1: 0.16, pulse2: 0.09, tri: 0.22, noise: 0.1 } as const;

/** Turn one scheduled note into a blip of the chip. Null for an unknown drum name. */
export function hitToBlip(tune: Tune, h: Hit, at: number): Blip | null {
  const len = h.len * stepSeconds(tune.bpm) * 0.92;
  const vol = VOL[h.channel];
  if (h.channel === 'noise') {
    const d = drumBlip(h.note, len);
    return d ? { ...d, at, vol: h.note === 'k' ? vol * 2 : vol } : null;
  }
  if (h.channel === 'tri') return { wave: 'tri', f: h.note, at, len, vol };
  const duty = h.channel === 'pulse1' ? (tune.duty?.pulse1 ?? 0.5) : (tune.duty?.pulse2 ?? 0.25);
  return { wave: 'pulse', f: h.note, at, len, vol, duty };
}

/** Play the notes that start on one step; `time` is when that step begins. */
export function playHits(g: Graph, bus: AudioNode, tune: Tune, hits: Hit[], time: number): void {
  for (const h of hits) {
    const b = hitToBlip(tune, h, 0);
    if (b) blip(g, bus, b, time);
  }
}

/** Handheld-style effects, synthesized with WebAudio (no files). Every call fails silently. */
import { blip } from './chip';
import { type Graph, getGraph, isSfxMuted, setSfxMuted, unlock } from './ctx';
import { playHits } from './player';
import { buildSchedule, stepSeconds } from './sequencer';
import { BLIPS, type Sound } from './sfxData';
import { FANFARE } from './tunes';

export type { Sound } from './sfxData';
export { unlock };

export const setMuted = setSfxMuted;

/** The fanfare is a short tune played once. */
function fanfare(g: Graph): void {
  const start = g.ctx.currentTime + 0.03;
  const step = stepSeconds(FANFARE.bpm);
  for (const [at, hits] of buildSchedule(FANFARE)) {
    playHits(g, g.sfx, FANFARE, hits, start + at * step);
  }
}

export function play(name: Sound): void {
  const g = getGraph();
  if (isSfxMuted() || !g) return;
  try {
    if (name === 'victory') fanfare(g);
    else for (const b of BLIPS[name]) blip(g, g.sfx, b, g.ctx.currentTime);
  } catch {
    // audio unavailable: stay silent
  }
}

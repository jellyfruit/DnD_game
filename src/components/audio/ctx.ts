/** The shared audio context and its mixer. Created only from a user tap. */
export type Graph = {
  ctx: AudioContext;
  sfx: GainNode;
  music: GainNode;
  noise: AudioBuffer;
};

const MASTER_LEVEL = 0.5;
/** Music sits well under the effects. */
export const MUSIC_LEVEL = 0.25;
const CRUSH_LEVELS = 128;

let graph: Graph | null = null;
let sfxMuted = false;
const listeners: Array<(g: Graph) => void> = [];

/** A staircase curve: a light bit-crush so everything sounds a little like a small chip. */
function crushCurve(): Float32Array<ArrayBuffer> {
  const n = 1024;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.round(x * CRUSH_LEVELS) / CRUSH_LEVELS;
  }
  return curve;
}

/** One second of looped white noise. UI only: Math.random is fine here. */
function noiseBuffer(ctx: AudioContext): AudioBuffer {
  const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

function build(ctx: AudioContext): Graph {
  const master = ctx.createGain();
  master.gain.value = MASTER_LEVEL;
  const crush = ctx.createWaveShaper();
  crush.curve = crushCurve();
  const sfx = ctx.createGain();
  const music = ctx.createGain();
  music.gain.value = MUSIC_LEVEL;
  sfx.connect(master);
  music.connect(master);
  master.connect(crush).connect(ctx.destination);
  return { ctx, sfx, music, noise: noiseBuffer(ctx) };
}

export const getGraph = (): Graph | null => graph;

/** Run `fn` once the audio is unlocked (now, if it already is). */
export function whenReady(fn: (g: Graph) => void): void {
  if (graph) fn(graph);
  else listeners.push(fn);
}

function onVisibility(): void {
  const ctx = graph?.ctx;
  if (!ctx) return;
  if (document.hidden) void ctx.suspend();
  else void ctx.resume();
}

/** Create or resume the audio context. Must run from a user tap. */
export function unlock(): void {
  try {
    if (!graph) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      graph = build(new Ctor());
      document.addEventListener('visibilitychange', onVisibility);
      for (const fn of listeners.splice(0)) fn(graph);
    }
    if (graph.ctx.state === 'suspended' && !document.hidden) void graph.ctx.resume();
  } catch {
    graph = null;
  }
}

export const setSfxMuted = (m: boolean): void => {
  sfxMuted = m;
};
export const isSfxMuted = (): boolean => sfxMuted;

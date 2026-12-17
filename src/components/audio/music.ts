import { type Graph, getGraph, whenReady } from './ctx';
import { playHits } from './player';
import { advance, buildSchedule, stepTime, tuneLength } from './sequencer';
import { TUNES, type TuneName } from './tunes';

const LOOK_AHEAD = 0.1;
const TICK_MS = 25;
const FADE = 0.5;

/** One tune playing on its own bus, scheduled a little ahead of the audio clock. */
class Loop {
  private readonly bus: GainNode;
  private readonly timer: ReturnType<typeof setInterval>;
  private cursor: { step: number; loopStart: number };
  private readonly schedule;
  private readonly total;
  private readonly tune;

  constructor(
    private readonly g: Graph,
    name: TuneName,
  ) {
    this.tune = TUNES[name];
    this.schedule = buildSchedule(this.tune);
    this.total = tuneLength(this.tune) ?? 0;
    const now = g.ctx.currentTime;
    this.cursor = { step: 0, loopStart: now + 0.05 };
    this.bus = g.ctx.createGain();
    this.bus.gain.setValueAtTime(0, now);
    this.bus.gain.linearRampToValueAtTime(1, now + FADE);
    this.bus.connect(g.music);
    this.pump();
    this.timer = setInterval(() => this.pump(), TICK_MS);
  }

  private pump(): void {
    if (this.total === 0) return;
    const horizon = this.g.ctx.currentTime + LOOK_AHEAD;
    for (;;) {
      const at = stepTime(this.cursor.loopStart, this.cursor.step, this.tune.bpm);
      if (at >= horizon) return;
      const hits = this.schedule.get(this.cursor.step);
      if (hits) playHits(this.g, this.bus, this.tune, hits, at);
      this.cursor = advance(this.cursor, this.total, this.tune.bpm);
    }
  }

  /** Stop scheduling, fade out, and free the bus. */
  stop(fade = FADE): void {
    clearInterval(this.timer);
    const { currentTime: now } = this.g.ctx;
    this.bus.gain.cancelScheduledValues(now);
    this.bus.gain.setValueAtTime(this.bus.gain.value, now);
    this.bus.gain.linearRampToValueAtTime(0, now + fade);
    setTimeout(() => this.bus.disconnect(), (fade + 0.6) * 1000);
  }
}

let current: Loop | null = null;
let playing: TuneName | null = null;
let wanted: TuneName | null = null;
let enabled = true;

function sync(): void {
  const g = getGraph();
  const target = enabled ? wanted : null;
  if (!g || target === playing) return;
  current?.stop();
  current = target ? new Loop(g, target) : null;
  playing = target;
}

/** Ask for a tune (null for silence). It starts once the first tap has unlocked audio. */
export function setTune(name: TuneName | null): void {
  wanted = name;
  whenReady(sync);
  sync();
}

/** The music switch. Off fades the tune out; on brings back the wanted one. */
export function setMusicOn(on: boolean): void {
  enabled = on;
  sync();
}

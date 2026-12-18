import { type Step, stepsOf } from './notes';

export type ChannelName = 'pulse1' | 'pulse2' | 'tri' | 'noise';
export const CHANNELS: ChannelName[] = ['pulse1', 'pulse2', 'tri', 'noise'];

/** A tune is data: a tempo and note lists per channel. One step is a sixteenth note. */
export type Tune = {
  bpm: number;
  /** Pulse widths of the two pulse channels. Default 50% and 25%. */
  duty?: { pulse1?: number; pulse2?: number };
  channels: Partial<Record<ChannelName, Step[]>>;
};

export type TimedNote = { step: number; len: number; note: string };

/** Seconds in one step (a sixteenth note). */
export const stepSeconds = (bpm: number): number => 60 / bpm / 4;

/** Length of a tune in steps, or null when its channels do not line up. */
export function tuneLength(tune: Tune): number | null {
  const lengths = CHANNELS.map((c) => tune.channels[c]).flatMap((s) => (s ? [stepsOf(s)] : []));
  const first = lengths[0];
  return first !== undefined && lengths.every((n) => n === first) ? first : null;
}

/** Notes (rests dropped) with the step they start on. */
export function timeline(steps: Step[]): TimedNote[] {
  const out: TimedNote[] = [];
  let at = 0;
  for (const [note, len] of steps) {
    if (note !== null) out.push({ step: at, len, note });
    at += len;
  }
  return out;
}

/** Start time of a step, for a pass through the tune that began at `loopStart`. */
export const stepTime = (loopStart: number, step: number, bpm: number): number =>
  loopStart + step * stepSeconds(bpm);

/** Where the cursor goes after one step: the next step, wrapping to the loop start. */
export function advance(
  cursor: { step: number; loopStart: number },
  total: number,
  bpm: number,
): { step: number; loopStart: number } {
  const step = cursor.step + 1;
  if (step < total) return { step, loopStart: cursor.loopStart };
  return { step: 0, loopStart: stepTime(cursor.loopStart, total, bpm) };
}

export type Hit = { channel: ChannelName; note: string; len: number };

/** Every note of a tune, grouped by the step it starts on. */
export function buildSchedule(tune: Tune): Map<number, Hit[]> {
  const out = new Map<number, Hit[]>();
  for (const channel of CHANNELS) {
    for (const n of timeline(tune.channels[channel] ?? [])) {
      const list = out.get(n.step) ?? [];
      list.push({ channel, note: n.note, len: n.len });
      out.set(n.step, list);
    }
  }
  return out;
}

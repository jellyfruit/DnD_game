import type { GameEvent, LogEntry } from '../engine/core';

/** Lines in the story column: the newest large, the rest smaller and fading. */
export const STORY_LINES = 5;

export type StoryLine = { key: string; text: string };
export type Story<R> = { lines: StoryLine[]; roll: R | null };
type Read<R> = (ev: GameEvent) => { roll: R | null; text: string | null };

/**
 * The story so far: every earlier action, and of the latest one only the events already shown
 * (the beats reveal it a step at a time, so the story must not tell what comes next).
 */
export function storyEvents(log: LogEntry[], seq: number, shown: number): GameEvent[] {
  const latest = log.filter((e) => e.seq === seq).slice(0, shown);
  return [...log.filter((e) => e.seq < seq), ...latest].map((e) => e.event);
}

/** Newest lines first (at most STORY_LINES) and the most recent roll, from the events in order. */
export function storyOf<R>(events: GameEvent[], read: Read<R>): Story<R> {
  const lines: StoryLine[] = [];
  let roll: R | null = null;
  for (let i = events.length - 1; i >= 0 && (lines.length < STORY_LINES || roll === null); i--) {
    const ev = events[i];
    if (!ev) continue;
    const r = read(ev);
    if (roll === null && r.roll !== null) roll = r.roll;
    if (r.text && lines.length < STORY_LINES) lines.push({ key: `s${i}`, text: r.text });
  }
  return { lines, roll };
}

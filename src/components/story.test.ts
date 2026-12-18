import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../engine/core';
import { STORY_LINES, storyEvents, storyOf } from './story';

const ev = (type: string, extra: object = {}) => ({ type, ...extra }) as unknown as GameEvent;
const entry = (seq: number, event: GameEvent) => ({ seq, round: 1, playerId: null, event });

/** Fake reader: events named "roll*" carry a roll, every event but "quiet" has text. */
const read = (e: GameEvent) => ({
  roll: e.type.startsWith('roll') ? e.type : null,
  text: (e.type as string) === 'quiet' ? null : `say ${e.type}`,
});

describe('storyOf', () => {
  it('lists lines newest first, at most STORY_LINES', () => {
    const events = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((x) => ev(x));
    const s = storyOf(events, read);
    expect(s.lines.map((l) => l.text)).toEqual(['say g', 'say f', 'say e', 'say d', 'say c']);
    expect(s.lines).toHaveLength(STORY_LINES);
  });

  it('skips events with no text', () => {
    const s = storyOf([ev('a'), ev('quiet')], read);
    expect(s.lines.map((l) => l.text)).toEqual(['say a']);
  });

  it('keeps the most recent roll, even when newer lines have none', () => {
    const s = storyOf([ev('roll1'), ev('roll2'), ev('hit'), ev('hurt')], read);
    expect(s.roll).toBe('roll2');
  });

  it('has no roll and no lines for an empty story', () => {
    expect(storyOf([], read)).toEqual({ lines: [], roll: null });
  });

  it('gives each line a key that stays the same when newer lines arrive', () => {
    const first = storyOf([ev('a'), ev('b')], read);
    const later = storyOf([ev('a'), ev('b'), ev('c')], read);
    expect(later.lines[1]?.key).toBe(first.lines[0]?.key);
  });
});

describe('storyEvents', () => {
  const log = [entry(1, ev('a')), entry(2, ev('b')), entry(3, ev('c')), entry(3, ev('d'))];

  it('is the earlier actions plus the part of the latest one already shown', () => {
    expect(storyEvents(log, 3, 1).map((e) => e.type)).toEqual(['a', 'b', 'c']);
  });

  it('hides the latest action while none of it is shown yet', () => {
    expect(storyEvents(log, 3, 0).map((e) => e.type)).toEqual(['a', 'b']);
  });

  it('shows the whole latest action once all of it is shown', () => {
    expect(storyEvents(log, 3, 2).map((e) => e.type)).toEqual(['a', 'b', 'c', 'd']);
  });
});

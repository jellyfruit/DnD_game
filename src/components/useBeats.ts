import { useCallback, useState } from 'preact/hooks';
import type { GameEvent } from '../engine/core';
import type { Beat } from './beats';

/** Steps through the beats of the latest action; resets whenever a new feed arrives. */
export function useBeats(feed: GameEvent[], beats: Beat[]) {
  const [at, setAt] = useState<{ feed: GameEvent[]; i: number }>({ feed, i: 0 });
  const i = at.feed === feed ? at.i : 0;
  const next = useCallback(() => setAt({ feed, i: i + 1 }), [feed, i]);
  const beat = beats[i] ?? null;
  return { beat, index: i, next, done: beat === null };
}

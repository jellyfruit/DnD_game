import { useRef, useState } from 'preact/hooks';
import type { GameEvent, GameState } from '../engine/core';

export type Splash = { playerId: string; round: number };

/**
 * The turn splash: shown when a turn starts (after the beats of that action) and once
 * after a saved game loads. Never during setup or on the end screen.
 */
export function useSplash(feed: GameEvent[], state: GameState | null, waiting: boolean) {
  const first = useRef(feed);
  const [seen, setSeen] = useState<GameEvent[] | null>(null);
  const [loadSeen, setLoadSeen] = useState(false);
  const playing = state && !['BOOT', 'PARTY_SETUP', 'VICTORY', 'DEFEAT'].includes(state.phase);
  let splash: Splash | null = null;
  const turn = feed.find((e) => e.type === 'turnStarted');
  if (!state || !playing || waiting) splash = null;
  else if (turn?.type === 'turnStarted') {
    splash = seen === feed ? null : { playerId: turn.playerId, round: turn.round };
  } else if (feed === first.current && !loadSeen) {
    const p = state.players[state.turn.current];
    splash = p ? { playerId: p.id, round: state.turn.round } : null;
  }
  const dismiss = () => {
    setSeen(feed);
    setLoadSeen(true);
  };
  return { splash, dismiss };
}

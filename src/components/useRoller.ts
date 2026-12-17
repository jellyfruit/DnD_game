import { useCallback, useState } from 'preact/hooks';
import type { Action, GameState, ReduceResult } from '../engine/core';
import type { AvailableAction } from '../engine/core/available';
import { toAction } from './actions';

export type Pad = { action: Action; rolls: number[]; need?: number; forced?: boolean };

type Act = (action: Action) => ReduceResult | null;

/**
 * Runs available actions. In real-dice mode an action first goes to the engine without dice:
 * if the engine answers `needManualRoll` the number pad opens (one die, then a second one
 * when the engine asks for it again, e.g. advantage).
 */
export function useRoller(state: GameState | null, act: Act) {
  const [pad, setPad] = useState<Pad | null>(null);

  const run = useCallback(
    (a: AvailableAction) => {
      const action = toAction(a);
      if (!action) return;
      const res = act(action);
      if (res?.rejected?.code === 'needManualRoll') {
        setPad({ action, rolls: [], ...(a.need !== undefined ? { need: a.need } : {}) });
      }
    },
    [act],
  );

  const pick = useCallback(
    (value: number) => {
      const current = pad ?? pendingPad(state);
      if (!current) return;
      const rolls = [...current.rolls, value];
      const res = act({ ...current.action, rolls } as Action);
      if (res?.rejected?.code === 'needManualRoll') setPad({ ...current, rolls });
      else setPad(null);
    },
    [pad, state, act],
  );

  const cancel = useCallback(() => setPad(null), []);
  // A monster's attack in real-dice mode waits for the target's dodge roll.
  const open = pad ?? pendingPad(state);
  return { pad: open, run, pick, cancel };
}

function pendingPad(state: GameState | null): Pad | null {
  return state?.encounter?.pending
    ? { action: { type: 'submitRoll', rolls: [] }, rolls: [], forced: true }
    : null;
}

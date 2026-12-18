import type { Cell } from '../engine/core';
import type { AvailableAction } from '../engine/core/available';

const targets = (avail: AvailableAction[], type: AvailableAction['type']): Cell[] =>
  avail.flatMap((a) => (a.type === type && a.enabled && a.targetCell ? [a.targetCell] : []));

/** Tiles the active player can walk to this turn: the targets of the enabled move actions (ENGINE.md 2), nothing more. */
export const reachableCells = (avail: AvailableAction[]): Cell[] => targets(avail, 'move');

/** Fog next to the player that they can open now (enabled reveal actions). */
export const openableFog = (avail: AvailableAction[]): Cell[] => targets(avail, 'revealTile');

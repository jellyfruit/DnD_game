import type { AvailableAction } from '../engine/core/available';

/** Map taps, dice mode and puzzle answers are not tray buttons; cancelPreview is never enabled (a drawn tile must be placed). */
const NOT_IN_TRAY = [
  'move',
  'revealTile',
  'setDiceMode',
  'submitRoll',
  'cancelPreview',
  // a puzzle answer comes from the puzzle's own screen
  'submitAnswer',
];

const EXPLORE_ORDER = [
  'acknowledgeKo',
  'useThing',
  'openCamp',
  'rotatePreview',
  'placeTile',
  'redrawPreview',
  'breach',
  'engage',
  'retreat',
  'rescue',
  'useSkill',
];

const rank = (a: AvailableAction): number => {
  if (a.type === 'endTurn') return 100;
  const i = EXPLORE_ORDER.indexOf(a.type);
  return i < 0 ? 50 : i;
};

/**
 * The tray's buttons, the item uses that go behind the one Items button (D4), the gear
 * and giving (each behind one button), and the camp's shop and stash (each behind one button). Fights keep the engine order.
 */
export function trayActions(
  avail: AvailableAction[],
  mode: 'explore' | 'fight',
): {
  main: AvailableAction[];
  items: AvailableAction[];
  shop: AvailableAction[];
  stash: AvailableAction[];
  gear: AvailableAction[];
  give: AvailableAction[];
} {
  const shown = avail.filter((a) => !NOT_IN_TRAY.includes(a.type));
  const items = shown.filter((a) => a.type === 'useItem');
  const shop = shown.filter((a) => a.type === 'buy');
  const stash = shown.filter((a) => a.type === 'toStash' || a.type === 'fromStash');
  const gear = shown.filter((a) => a.type === 'equip' || a.type === 'unequip');
  const give = shown.filter((a) => a.type === 'give');
  const picked = [...items, ...shop, ...stash, ...gear, ...give];
  const rest = shown.filter((a) => !picked.includes(a));
  const main = mode === 'explore' ? [...rest].sort((x, y) => rank(x) - rank(y)) : rest;
  return { main, items, shop, stash, gear, give };
}

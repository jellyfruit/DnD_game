import type { GameState } from '../engine/core';
import type { AvailableAction } from '../engine/core/available';
import { t } from '../i18n/t';
import { ActionTray } from './ActionTray';
import type { Ctx } from './actions';
import { trayActions } from './tray';

type Props = {
  state: GameState;
  avail: AvailableAction[];
  c: Ctx;
  onRun: (a: AvailableAction) => void;
};

/** The tray while exploring: tile preview, dead-end breaches, skills, items and end turn in one place. */
export function ExploreTray({ state, avail, c, onRun }: Props) {
  const player = state.players[state.turn.current];
  const { main, items, gear, give } = trayActions(avail, 'explore');
  const ko = state.turn.koNotice && player?.ko;
  const hint = ko
    ? t('ko.notice', { name: player.name, n: player.ko?.turnsRemaining ?? 0 })
    : state.preview
      ? t('map.previewHint')
      : main.some((a) => a.type === 'breach')
        ? t('map.stuck')
        : t('tray.hint.explore');
  const steps = state.phase === 'EXPLORE' && !ko ? state.turn.movesLeft : undefined;
  return (
    <ActionTray
      player={player}
      hint={hint}
      steps={steps}
      main={main}
      items={items}
      gear={gear}
      give={give}
      c={c}
      onRun={onRun}
    />
  );
}

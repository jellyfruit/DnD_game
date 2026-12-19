import type { Cartridge } from '../engine/cartridge';
import type { GameState } from '../engine/core';
import type { AvailableAction } from '../engine/core/available';
import { t } from '../i18n/t';
import { ActionTray } from './ActionTray';
import type { Ctx } from './actions';
import { FightStage } from './FightStage';
import { PuzzleCard } from './PuzzleCard';
import { SummaryCard } from './SummaryCard';
import { trayActions } from './tray';
import type { Zoom } from './zoom';

type Props = {
  cart: Cartridge;
  state: GameState;
  c: Ctx;
  zoom: Zoom;
  onZoomEnd: () => void;
  onRun: (a: AvailableAction) => void;
  /** A beat card covers the stage: a puzzle waits before it shows anything. */
  waiting: boolean;
};

/** The stage area in an encounter: the summary when it is over, the puzzle screen, otherwise the Action Stage. The buttons live in the tray (FightTray). */
export function EncounterStage({ cart, state, c, zoom, onZoomEnd, onRun, waiting }: Props) {
  const enc = state.encounter;
  if (!enc) return null;
  if (enc.summary) {
    return (
      <section class="stage">
        <SummaryCard summary={enc.summary} cart={cart} c={c} />
      </section>
    );
  }
  if (enc.puzzle) return <PuzzleCard state={state} c={c} onRun={onRun} waiting={waiting} />;
  return <FightStage cart={cart} state={state} c={c} zoom={zoom} onZoomEnd={onZoomEnd} />;
}

/** The fight tray: the acting player's buttons, items behind one Items button. */
export function FightTray({
  state,
  avail,
  c,
  onRun,
}: {
  state: GameState;
  avail: AvailableAction[];
  c: Ctx;
  onRun: (a: AvailableAction) => void;
}) {
  const enc = state.encounter;
  const actor = state.players.find(
    (p) => p.id === (enc?.queue[0] ?? state.players[state.turn.current]?.id),
  );
  const { main, items } = trayActions(avail, 'fight');
  return (
    <ActionTray
      player={actor}
      hint={enc?.summary ? undefined : t(enc?.puzzle ? 'tray.hint.puzzle' : 'tray.hint.fight')}
      main={main}
      items={items}
      c={c}
      onRun={onRun}
    />
  );
}

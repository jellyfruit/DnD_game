import { useMemo, useRef } from 'preact/hooks';
import type { Cartridge } from '../engine/cartridge';
import type { GameEvent, GameState } from '../engine/core';
import type { AvailableAction } from '../engine/core/available';
import { cellKey } from '../engine/systems';
import { t } from '../i18n/t';
import type { Ctx } from './actions';
import { fightOf, MonsterCard } from './MonsterCard';
import { PuzzleCard } from './PuzzleCard';
import { RoomBoard } from './RoomBoard';
import { reactionsOf } from './reactions';
import { SummaryCard } from './SummaryCard';
import { ct } from './text';

type Props = {
  cart: Cartridge;
  state: GameState;
  avail: AvailableAction[];
  c: Ctx;
  onRun: (a: AvailableAction) => void;
  /** A beat card covers the stage: a puzzle waits before it shows anything. */
  waiting: boolean;
  /** Events of the last accepted action, for the reactions on the map (M15). */
  feed: GameEvent[];
};

/** The camp as a small card over the map (M6): the camp and the resting player's gold. */
function CampCard({ cart, state }: { cart: Cartridge; state: GameState }) {
  const p = state.players[state.turn.current];
  if (!p) return null;
  const { gold } = cart.labels;
  return (
    <section class="ncard room-card" aria-label={t('camp.title')}>
      <strong class="ncard-name">
        {t('icon.camp')} {t('camp.title')}
      </strong>
      <span
        class="cstage-gold"
        role="img"
        aria-label={t('camp.goldAria', { n: p.gold, label: ct(cart, gold.name) })}
      >
        <span aria-hidden="true">
          {gold.icon} {p.gold}
        </span>
      </span>
    </section>
  );
}

/** What sits over the map: the fight's monster card, an event's words, a puzzle, a summary or the camp. */
function Overlay({ cart, state, c, onRun, waiting }: Omit<Props, 'avail' | 'feed'>) {
  if (state.phase === 'CAMP') return <CampCard cart={cart} state={state} />;
  const enc = state.encounter;
  if (!enc) return null;
  if (enc.summary) {
    return (
      <div class="room-over">
        <SummaryCard summary={enc.summary} cart={cart} c={c} />
      </div>
    );
  }
  if (enc.puzzle) {
    return (
      <div class="room-over">
        <PuzzleCard state={state} c={c} onRun={onRun} waiting={waiting} />
      </div>
    );
  }
  if (fightOf(cart, state)) {
    return (
      <div class="room-card room-card-foe">
        <MonsterCard cart={cart} state={state} c={c} />
      </div>
    );
  }
  const narration = state.map.tiles[cellKey(enc.cell)]?.narration;
  return (
    <div class="ncard room-card">
      <p class="narration">{narration ? ct(cart, narration) : ''}</p>
    </div>
  );
}

/** The stage on the room map (M6): the map stays, a spotlight on the fight, cards over it. */
export function RoomStage(props: Props) {
  const { cart, state, avail, onRun, feed } = props;
  const count = useRef(0);
  const seq = useMemo(() => ++count.current, [feed]);
  // Reactions wait until the roll card is gone, so they play in sight (M15).
  const all = useMemo(() => reactionsOf(feed, state), [feed]);
  const reactions = props.waiting ? {} : all;
  return (
    <div class="room-stage">
      <Overlay {...props} />
      <RoomBoard
        cart={cart}
        state={state}
        avail={avail}
        onRun={onRun}
        focus={state.encounter && !state.encounter.summary ? state.encounter.cell : null}
        reactions={reactions}
        seq={seq}
      />
    </div>
  );
}

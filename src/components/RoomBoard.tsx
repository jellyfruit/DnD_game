import { useMemo, useRef, useState } from 'preact/hooks';
import type { Cartridge } from '../engine/cartridge';
import type { Cell, GameState, PlacedTile, Player } from '../engine/core';
import type { AvailableAction } from '../engine/core/available';
import { cellKey } from '../engine/systems';
import { chebyshev } from '../engine/systems/room/cells';
import { FIGHT_RANGE } from '../engine/systems/room/near';
import { visibleCells } from '../engine/systems/room/sight';
import { t } from '../i18n/t';
import type { Reaction, ReactionKind } from './reactions';
import { tileIcon } from './TileCell';
import { useFollow } from './useFollow';

type Props = {
  cart: Cartridge;
  state: GameState;
  avail: AvailableAction[];
  onRun: (a: AvailableAction) => void;
  /** A fight's cell: cells farther than the fight range are shaded (the spotlight, M6). */
  focus?: Cell | null;
  /** Reactions of the last action by cell (M15); `seq` changes with each action so they replay. */
  reactions?: Record<string, Reaction[]>;
  seq?: number;
};

const REACT_ICON: Partial<Record<ReactionKind, string>> = {
  defeat: 'icon.react.defeat',
  loot: 'icon.react.loot',
  door: 'icon.react.door',
  reveal: 'icon.react.reveal',
  note: 'icon.react.note',
  miss: 'icon.react.miss',
};

/** Floating numbers and pops over a cell; they never take taps. */
function Reactions({ list, seq }: { list: Reaction[]; seq: number }) {
  return (
    <span class="react-layer" aria-hidden="true">
      {list.map((r, i) => {
        const icon = REACT_ICON[r.kind];
        return (
          <span key={`${seq}-${i}`} class={`react react-${r.kind}`} style={{ '--i': i }}>
            {r.text || (icon ? t(icon) : '')}
          </span>
        );
      })}
    </span>
  );
}

const GROUND: Record<string, string> = { '#': 'wall', '.': 'floor', '+': 'door' };

/** What a thing shows on its cell; used things show nothing (a used chest stays open). */
function thingIcon(tile: PlacedTile, cart: Cartridge): string {
  if (tile.kind === 'camp') return t('icon.camp');
  if (tile.kind === 'door') return tile.resolved ? '' : t('icon.locked');
  if (tile.kind === 'note') return tile.resolved ? '' : t('icon.note');
  if (tile.kind === 'random') return '';
  if (tile.resolved) return tile.kind === 'chest' ? t('icon.chestOpen') : '';
  return tileIcon(tile, cart);
}

function Tokens({ here, activeId }: { here: Player[]; activeId: string | undefined }) {
  if (here.length === 0) return null;
  return (
    <span class="tokens">
      {here.map((p) => (
        <span
          key={p.id}
          class={`token ${p.id === activeId ? 'token-active' : ''} ${p.ko ? 'token-ko' : ''}`}
          style={{ background: p.color, '--pc': p.color }}
        >
          {p.name.slice(0, 1).toUpperCase()}
        </span>
      ))}
    </span>
  );
}

/** The room map (M1, M2, M12): seen cells drawn, cells seen now bright, things, players, walk and use taps. */
export function RoomBoard({
  cart,
  state,
  avail,
  onRun,
  focus = null,
  reactions = {},
  seq = 0,
}: Props) {
  const rows = cart.map?.rows ?? [];
  const width = rows[0]?.length ?? 0;
  const seen = useMemo(() => new Set(state.map.seen ?? []), [state.map.seen]);
  const lit = useMemo(() => visibleCells(state, cart), [state, cart]);
  const byCell = (type: string) => {
    const out: Record<string, AvailableAction> = {};
    for (const a of avail) if (a.type === type && a.targetCell) out[cellKey(a.targetCell)] = a;
    return out;
  };
  const moves = byCell('move');
  const uses = byCell('useThing');
  const active = state.players[state.turn.current];
  const ref = useRef<HTMLElement>(null);
  const [recenter, setRecenter] = useState(0);
  useFollow(
    ref,
    [
      active?.id,
      active && cellKey(active.position),
      Object.keys(moves).join(' '),
      recenter,
      focus && cellKey(focus),
    ].join('|'),
  );
  const cells = [];
  for (let row = 0; row < rows.length; row++) {
    for (let col = 0; col < width; col++) {
      const key = cellKey({ row, col });
      if (!seen.has(key)) {
        cells.push(<div key={key} class="rcell rcell-dark" />);
        continue;
      }
      const ground = GROUND[rows[row]?.[col] ?? '#'] ?? 'wall';
      const thing = state.map.tiles[key];
      const here = state.players.filter((p) => cellKey(p.position) === key);
      const tap = uses[key] ?? moves[key];
      const fight = thing?.monster && !thing.resolved ? thing.monster : null;
      const reacts = reactions[key] ?? [];
      const jolt = reacts.find((r) => ['hit', 'crit', 'hurt', 'miss'].includes(r.kind))?.kind;
      const cls = [
        'rcell',
        `rcell-${ground}`,
        lit.has(key) ? '' : 'rcell-dim',
        focus && chebyshev(focus, { row, col }) > FIGHT_RANGE ? 'rcell-shade' : '',
        focus && cellKey(focus) === key ? 'rcell-foe' : '',
        moves[key] ? 'cell-go' : '',
        uses[key] ? 'rcell-use' : '',
        here.some((p) => p.id === active?.id) ? 'tile-here' : '',
        jolt ? `rcell-${jolt}` : '',
      ].join(' ');
      const content = (
        <>
          {thing && <span class="rcell-icon">{thingIcon(thing, cart)}</span>}
          {fight && (
            <span class="tile-life" role="img" aria-label={`${fight.health}/${fight.maxHealth}`}>
              <span
                class="tile-life-fill"
                style={{ width: `${(100 * fight.health) / Math.max(1, fight.maxHealth)}%` }}
              />
            </span>
          )}
          <Tokens here={here} activeId={active?.id} />
          {reacts.length > 0 && <Reactions list={reacts} seq={seq} />}
        </>
      );
      cells.push(
        tap?.enabled ? (
          <button
            type="button"
            key={jolt ? `${key}-${seq}` : key}
            class={cls}
            style={{ '--pc': active?.color }}
            aria-label={t(uses[key] ? `act.use.${uses[key]?.thing ?? 'chest'}` : 'map.moveHere')}
            onClick={() => onRun(tap)}
          >
            {content}
          </button>
        ) : (
          <div key={jolt ? `${key}-${seq}` : key} class={cls} style={{ '--pc': active?.color }}>
            {content}
          </div>
        ),
      );
    }
  }
  return (
    <section class="board-wrap room-wrap" ref={ref}>
      <div class="room" style={{ gridTemplateColumns: `repeat(${width}, var(--touch-min))` }}>
        {cells}
      </div>
      <button type="button" class="btn room-me" onClick={() => setRecenter((n) => n + 1)}>
        {t('map.backToMe')}
      </button>
    </section>
  );
}

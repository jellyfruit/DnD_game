import { useRef } from 'preact/hooks';
import type { Cartridge } from '../engine/cartridge';
import type { GameState } from '../engine/core';
import type { AvailableAction } from '../engine/core/available';
import { cellKey } from '../engine/systems';
import { rotateBy } from '../engine/systems/grid';
import { t } from '../i18n/t';
import { openableFog, reachableCells } from './reach';
import { TileCell } from './TileCell';
import { useFollow } from './useFollow';

type Props = {
  cart: Cartridge;
  state: GameState;
  avail: AvailableAction[];
  onRun: (a: AvailableAction) => void;
};

export function MapBoard({ cart, state, avail, onRun }: Props) {
  const { width, height } = cart.manifest.map;
  const byCell = (type: string) => {
    const out: Record<string, AvailableAction> = {};
    for (const a of avail) if (a.type === type && a.targetCell) out[cellKey(a.targetCell)] = a;
    return out;
  };
  const moves = byCell('move');
  const reveals = byCell('revealTile');
  const glow = new Set(reachableCells(avail).map(cellKey));
  const openable = new Set(openableFog(avail).map(cellKey));
  const active = state.players[state.turn.current];
  const preview = state.preview;
  const ref = useRef<HTMLElement>(null);
  useFollow(
    ref,
    [
      active?.id,
      active && cellKey(active.position),
      [...glow, ...openable].join(' '),
      preview ? 'p' : '',
    ].join('|'),
  );
  const cells = [];
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const key = cellKey({ row, col });
      const tile = state.map.tiles[key];
      const here = state.players.filter((p) => cellKey(p.position) === key);
      const move = moves[key];
      const reveal = reveals[key];
      if (preview && cellKey(preview.tile.cell) === key) {
        cells.push(
          <TileCell
            key={key}
            tile={preview.tile}
            exits={rotateBy(preview.tile.exits, preview.rotation)}
            cart={cart}
            here={[]}
            activeId={active?.id}
            activeColor={active?.color}
            mode="preview"
          />,
        );
      } else if (tile) {
        cells.push(
          <TileCell
            key={key}
            tile={tile}
            exits={tile.exits}
            cart={cart}
            here={here}
            activeId={active?.id}
            activeColor={active?.color}
            mode={move && glow.has(key) ? 'move' : 'plain'}
            onTap={move?.enabled ? () => onRun(move) : undefined}
          />,
        );
      } else if (reveal) {
        cells.push(
          <button
            type="button"
            key={key}
            class={`cell fog ${openable.has(key) ? 'fog-go' : ''}`}
            disabled={!reveal.enabled}
            aria-label={t('map.reveal')}
            onClick={() => onRun(reveal)}
          >
            ?
          </button>,
        );
      } else {
        cells.push(<div key={key} class="cell fog" />);
      }
    }
  }
  return (
    <section class="board-wrap" ref={ref}>
      <div
        class="board"
        style={{
          gridTemplateColumns: `repeat(${width}, minmax(var(--touch-min), 1fr))`,
          '--cols': width,
        }}
      >
        {cells}
      </div>
    </section>
  );
}

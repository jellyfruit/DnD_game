import type { Cartridge } from '../engine/cartridge';
import type { Exits, PlacedTile, Player } from '../engine/core';
import { t } from '../i18n/t';

const KIND_ICON: Record<string, string> = {
  event: 'icon.event',
  treasure: 'icon.treasure',
  puzzle: 'icon.puzzle',
};

/** Icon for what waits on a tile (monster, event, camp), or empty. */
export function tileIcon(tile: PlacedTile, cart: Cartridge): string {
  if (tile.kind === 'camp') return t('icon.camp');
  const enc = tile.encounterId ? cart.byId.encounters[tile.encounterId] : undefined;
  if (!enc || tile.resolved) return '';
  if (enc.kind === 'minion' || enc.kind === 'elite' || enc.kind === 'boss') {
    return cart.byId.monsters[enc.ref ?? '']?.icon ?? t('icon.event');
  }
  const key = KIND_ICON[enc.kind];
  return key ? t(key) : '';
}

type Props = {
  tile: PlacedTile;
  exits: Exits;
  cart: Cartridge;
  here: Player[];
  activeId: string | undefined;
  mode: 'move' | 'preview' | 'plain';
  onTap?: (() => void) | undefined;
};

/** A revealed tile: open edges where exits are, an icon, and player tokens. */
export function TileCell({ tile, exits, cart, here, activeId, mode, onTap }: Props) {
  const edges = ['n', 'e', 's', 'w'].map((d, i) => (exits[i] ? `${d}-open` : '')).join(' ');
  const content = (
    <>
      <span class="tile-icon">{tileIcon(tile, cart)}</span>
      <span class="tokens">
        {here.map((p) => (
          <span
            key={p.id}
            class={`token ${p.id === activeId ? 'token-active' : ''}`}
            style={{ background: p.color }}
          >
            {p.name.slice(0, 1).toUpperCase()}
          </span>
        ))}
      </span>
    </>
  );
  const cls = `cell tile ${tile.kind} ${edges} ${mode === 'move' ? 'cell-go' : ''} ${mode === 'preview' ? 'cell-preview' : ''}`;
  return onTap ? (
    <button type="button" class={cls} onClick={onTap} aria-label={t('map.moveHere')}>
      {content}
    </button>
  ) : (
    <div class={cls}>{content}</div>
  );
}

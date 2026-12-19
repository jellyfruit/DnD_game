import type { Cartridge } from '../engine/cartridge';
import type { Exits, PlacedTile, Player } from '../engine/core';
import { t } from '../i18n/t';
import { TileArt } from './TileArt';

const KIND_ICON: Record<string, string> = {
  event: 'icon.event',
  treasure: 'icon.treasure',
  puzzle: 'icon.puzzle',
};

const MONSTER_KINDS = ['minion', 'elite', 'boss'];
const TODO_KINDS = ['event', 'treasure', 'puzzle'];

/** Icon for what waits on a tile (monster, event, camp), or empty. Faded ones are done. */
export function tileIcon(tile: PlacedTile, cart: Cartridge): string {
  if (tile.kind === 'camp') return t('icon.camp');
  const enc = tile.encounterId ? cart.byId.encounters[tile.encounterId] : undefined;
  if (!enc) return '';
  if (MONSTER_KINDS.includes(enc.kind)) {
    return cart.byId.monsters[enc.ref ?? '']?.icon ?? t('icon.event');
  }
  const key = KIND_ICON[enc.kind];
  return key ? t(key) : '';
}

/** Corner badge: fighting, cleared or still to do. */
function badgeOf(tile: PlacedTile, cart: Cartridge): { cls: string; icon: string } | null {
  const enc = tile.encounterId ? cart.byId.encounters[tile.encounterId] : undefined;
  if (!enc) return null;
  if (tile.resolved) return { cls: 'badge-done', icon: t('icon.cleared') };
  if (tile.monster) return { cls: 'badge-fight', icon: t('icon.fighting') };
  if (TODO_KINDS.includes(enc.kind)) return { cls: 'badge-todo', icon: t('icon.todo') };
  return null;
}

type Props = {
  tile: PlacedTile;
  exits: Exits;
  cart: Cartridge;
  here: Player[];
  activeId: string | undefined;
  activeColor?: string | undefined;
  mode: 'move' | 'preview' | 'plain';
  onTap?: (() => void) | undefined;
};

/** A revealed tile: road or room drawing, status badge, icon and player tokens. */
export function TileCell({ tile, exits, cart, here, activeId, activeColor, mode, onTap }: Props) {
  const badge = mode === 'preview' ? null : badgeOf(tile, cart);
  const standing = here.some((p) => p.id === activeId);
  const fight = tile.monster && !tile.resolved ? tile.monster : null;
  const content = (
    <>
      <TileArt kind={tileArtKind(tile.kind)} exits={exits} />
      <span class={`tile-icon ${tile.resolved && tile.encounterId ? 'tile-icon-done' : ''}`}>
        {tileIcon(tile, cart)}
      </span>
      {fight && (
        <span class="tile-life" role="img" aria-label={`${fight.health}/${fight.maxHealth}`}>
          <span
            class="tile-life-fill"
            style={{ width: `${(100 * fight.health) / Math.max(1, fight.maxHealth)}%` }}
          />
        </span>
      )}
      {badge && <span class={`badge ${badge.cls}`}>{badge.icon}</span>}
      <span class="tokens">
        {here.map((p) => (
          <span
            key={p.id}
            class={`token ${p.id === activeId ? 'token-active' : ''}`}
            style={{ background: p.color, '--pc': p.color }}
          >
            {p.name.slice(0, 1).toUpperCase()}
          </span>
        ))}
      </span>
    </>
  );
  const cls = `cell tile ${tile.kind} ${standing ? 'tile-here' : ''} ${mode === 'move' ? 'cell-go' : ''} ${mode === 'preview' ? 'cell-preview' : ''}`;
  const style = standing && activeColor ? { '--pc': activeColor } : undefined;
  return onTap ? (
    <button type="button" class={cls} style={style} onClick={onTap} aria-label={t('map.moveHere')}>
      {content}
    </button>
  ) : (
    <div class={cls} style={style}>
      {content}
    </div>
  );
}

const ART_KINDS = ['camp', 'corridor', 'room', 'story'] as const;
/** Tile map art only knows its four kinds; room-map things draw as rooms. */
function tileArtKind(kind: PlacedTile['kind']): (typeof ART_KINDS)[number] {
  return (ART_KINDS as readonly string[]).includes(kind)
    ? (kind as (typeof ART_KINDS)[number])
    : 'room';
}

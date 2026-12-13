import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  cellsOf, colsOf, flipCostOf, isSelectable, regionBonusOf, requiredCluesOf, rowsOf, sealOf, terrainRegions, tileById,
  type Cell, type Direction,
} from '../../engine/mapEngine';
import { placeholderColor, type AssetResolver } from '../../engine/moduleLoader';
import type {
  CartridgeManifest, CartridgeThemeConfig, HeroInstance, PathEventSpec, TileBoardSave, TileBoardState, TileDefinition, TileKind, TileStatus,
  UniversalStatKey,
} from '../../types/engine';
import { t } from '../../ui-text/en';
import '../../styles/map.css';

/** What a path tile said when it was flipped (store `pathBanner`). */
export interface PathBannerView {
  tileId: string;
  text: string;
  iconKey?: string;
  direction?: Direction | null;
}

/** SPEC §9.6 props, plus the display helpers the cartridge supplies (stat icons, asset lookup). */
export interface TileBoardProps {
  boardState: TileBoardState;
  /** CharacterState = HeroInstance in this codebase (DESIGN §12.1). */
  party: HeroInstance[];
  theme: CartridgeThemeConfig;
  /** Only passed when the board charges for flips (flipCost > 0). */
  expeditionResource?: { label: string; iconKey: string; current: number; max: number };
  selectedTileId: string | null;
  /** Tap 1: focuses the tile and fills the Storyteller banner. */
  onSelectTile: (tileId: string) => void;
  /** Tap 2 "Flip & Explore": moves the token and opens the encounter, the camp or the path event. */
  onConfirmFlip: (tileId: string) => void;
  /** The status-bar button: back to camp, or the Early Retreat question. */
  onRequestCampOrRetreat: () => void;

  /** What the status-bar button does here. Null hides it. */
  leaveMode?: 'camp' | 'retreat' | null;
  /** The cartridge's path events, to show the icon of a flipped path tile. */
  pathEvents?: PathEventSpec[];
  /** The last path event read on the board. */
  pathBanner?: PathBannerView | null;
  /** Stat icons (label, short code, colour) from the manifest. */
  stats: CartridgeManifest['stats'];
  assets: AssetResolver;
  /** The party token is still gliding; taps are ignored. */
  busy?: boolean;
  /** Extra buttons for the right end of the status bar (menu, album). */
  trailing?: ReactNode;
}

/** Plain symbols for each kind of place; they only show when the cartridge has no art for the tile. */
const KIND_GLYPH: Record<TileKind, string> = {
  start: '⚑', encounter: '⚔', puzzle_clue: '✦', treasure_boon: '★', camp_hub: '⌂', boss: '♛',
};

type Pt = { x: number; y: number };

export function TileBoard(props: TileBoardProps) {
  const { boardState: bs, party, theme, selectedTileId, assets, stats } = props;
  const board = bs.definition;
  const rows = rowsOf(board);
  const cols = colsOf(board);
  const cells = useMemo(() => cellsOf(board), [board]);
  const save: TileBoardSave = useMemo(() => ({ ...bs, boardId: board.id }), [bs, board.id]);
  const selectedCell = selectedTileId ? cells.find((c) => c.id === selectedTileId) : undefined;
  const needClues = requiredCluesOf(board);
  const eventById = useMemo(() => new Map((props.pathEvents ?? []).map((e) => [e.id, e])), [props.pathEvents]);

  /** Centre of a cell inside the field, in percent. */
  const where = (c: Cell): Pt => ({ x: (c.col + 0.5) * (100 / cols), y: (c.row + 0.5) * (100 / rows) });

  const here = cells.find((c) => c.id === bs.partyCurrentTileId);
  const trail = useTrail(here ? where(here) : { x: 0, y: 0 }, bs.partyCurrentTileId);
  const celebrating = useRegionWave(bs, terrainRegions(board));
  const arrow = useArrow(props.pathBanner);

  const style = { '--mb-accent': theme.accentColorHex, '--mb-second': theme.secondaryColorHex, '--mb-parchment': theme.parchmentTintHex, '--rows': rows, '--cols': cols } as CSSProperties;
  const bg = board.backgroundAssetKey ? assets.image(board.backgroundAssetKey) : undefined;
  const bgStyle: CSSProperties = bg?.kind === 'image' ? { backgroundImage: `url(${bg.url})`, backgroundSize: 'cover', backgroundPosition: 'center', borderRadius: 18 } : {};

  return (
    <section className="mapboard is-grid" style={style} data-testid="mapboard">
      <header className="mb-status">
        <h1 className="mb-title">{board.title}</h1>
        <div className="mb-party" aria-label={t.heroes}>
          {party.map((h) => <HeroBadge key={h.id} hero={h} theme={theme} />)}
        </div>
        <div className="mb-counters">
          {props.expeditionResource && (
            <span className="mb-counter" data-testid="mb-supply" title={props.expeditionResource.label}>
              <TileArt iconKey={props.expeditionResource.iconKey} fallback="◆" assets={assets} />
              <b>{props.expeditionResource.current}/{props.expeditionResource.max}</b> {props.expeditionResource.label}
            </span>
          )}
          {needClues > 0 && (
            <span className="mb-counter" data-testid="mb-clues"><span aria-hidden>✦</span> {t.cluesLabel} <b>{Math.min(bs.objectiveCluesFound, needClues)} / {needClues}</b></span>
          )}
        </div>
        {props.leaveMode && (
          <button className="mb-camp" onClick={props.onRequestCampOrRetreat} disabled={props.busy} data-testid="mb-camp">
            {props.leaveMode === 'retreat' ? t.retreat : theme.hubLabel}
          </button>
        )}
        {props.trailing}
      </header>

      <div className="mb-canvas">
        <div className="mb-field" style={bgStyle}>
          {cells.map((c) => {
            const status = bs.tileStatus[c.id] ?? 'locked';
            const pickable = isSelectable(board, save, c.id);
            const open = pickable && !props.busy;
            const seal = c.tile && status === 'locked' ? sealOf(board, save, c.tile) : null;
            const ev = c.tile ? undefined : eventById.get(bs.pathEvents[c.id] ?? '');
            return (
              <TileCard
                key={c.id} cell={c} status={status} assets={assets} stats={stats} theme={theme} selected={selectedTileId === c.id}
                pickable={open} sealed={!!seal} missing={seal?.cluesMissing ?? 0} here={c.id === bs.partyCurrentTileId}
                wave={celebrating.get(c.id)} pathIconKey={ev?.iconKey ?? board.pathBackIconKey}
                onTap={() => open && props.onSelectTile(c.id)}
              />
            );
          })}
          {trail.map((d) => <i key={d.key} className="mb-trail" style={{ left: `${d.x}%`, top: `${d.y}%`, animationDelay: `${d.delay}ms` }} aria-hidden />)}
          {here && <PartyToken at={where(here)} party={party} assets={assets} iconKey={board.partyTokenIconKey} moving={!!props.busy} />}
          {arrow && here && <span key={arrow.key} className="mb-arrow" style={{ left: `${where(here).x}%`, top: `${where(here).y}%` }} data-testid="mb-arrow" aria-hidden>{ARROWS[arrow.dir]}</span>}
          {celebrating.size > 0 && <div className="mb-celebrate" role="status">{t.regionDone} <small>{regionBonusText(board, theme)}</small></div>}
        </div>
      </div>

      <footer className="mb-banner" data-testid="mb-banner">
        {selectedCell ? (
          <Banner
            cell={selectedCell} board={board} save={save} stats={stats} assets={assets} supply={props.expeditionResource}
            sealed={!!selectedCell.tile && (bs.tileStatus[selectedCell.id] ?? 'locked') === 'locked'}
            busy={!!props.busy} onGo={() => props.onConfirmFlip(selectedCell.id)}
          />
        ) : props.pathBanner ? (
          <div className="mb-path-event" data-testid="mb-path-event">
            <TileArt iconKey={props.pathBanner.iconKey} fallback="✧" assets={assets} />
            <p>{props.pathBanner.text}</p>
          </div>
        ) : (
          <p className="mb-hint">{t.gridHint}</p>
        )}
      </footer>
    </section>
  );
}

const ARROWS: Record<Direction, string> = { up: '↑', down: '↓', left: '←', right: '→' };

function regionBonusText(board: TileBoardState['definition'], theme: CartridgeThemeConfig): string {
  const b = regionBonusOf(board);
  const parts: string[] = [];
  if (b.focus) parts.push(`+${b.focus} ${theme.focusPoolLabel}`);
  if (b.supply) parts.push(`+${b.supply} ${theme.supplyLabel}`);
  if (b.itemIds.length) parts.push('✦');
  return parts.join(', ');
}

// ───────────── Pieces ─────────────

function HeroBadge({ hero, theme }: { hero: HeroInstance; theme: CartridgeThemeConfig }) {
  return (
    <span className="mb-hero" style={{ borderColor: hero.visuals.primaryColorHex }} data-testid="mb-hero">
      <span className="mb-avatar" style={{ background: hero.visuals.primaryColorHex, color: hero.visuals.secondaryColorHex }} aria-hidden>{hero.name.slice(0, 1)}</span>
      <span className="mb-bars">
        <i className="bar hp" title={`${theme.vitalityLabel} ${hero.vitality}/${hero.maxVitality}`}><u style={{ width: `${(100 * hero.vitality) / Math.max(1, hero.maxVitality)}%` }} /></i>
        <i className="bar focus" title={`${theme.focusPoolLabel} ${hero.focusPool}/${hero.maxFocusPool}`}><u style={{ width: `${(100 * hero.focusPool) / Math.max(1, hero.maxFocusPool)}%` }} /></i>
      </span>
    </span>
  );
}

/** Cartridge art for an icon key; falls back to a plain symbol (never blank). */
function TileArt({ iconKey, fallback, assets }: { iconKey?: string; fallback: string; assets: AssetResolver }) {
  const a = iconKey ? assets.image(iconKey) : undefined;
  if (a?.kind === 'image') return <img className="mb-art" src={a.url} alt="" draggable={false} />;
  return <span className="mb-glyph" aria-hidden>{fallback}</span>;
}

function StatChip({ stat, stats, assets }: { stat: UniversalStatKey; stats: TileBoardProps['stats']; assets: AssetResolver }) {
  const d = stats[stat];
  return (
    <span className="mb-stat" style={{ background: d.colorHex }} title={d.label}>
      {assets.image(d.iconId).kind === 'image' ? <TileArt iconKey={d.iconId} fallback={d.shortCode} assets={assets} /> : d.shortCode}
    </span>
  );
}

interface TileViewProps {
  cell: Cell;
  status: TileStatus;
  assets: AssetResolver;
  stats: TileBoardProps['stats'];
  theme: CartridgeThemeConfig;
  selected: boolean;
  pickable: boolean;
  /** Story tile locked by `requires` or the boss clue gate. */
  sealed: boolean;
  missing: number;
  here: boolean;
  wave?: number;
  /** Path tile: icon for the back (cartridge) or the front (the drawn event's icon). */
  pathIconKey?: string;
  onTap: () => void;
}

/** Up to two small badges: what kind of place it is, then the stat that fits best (DESIGN §12.5). */
function Badges({ tile, stats, assets }: { tile: TileDefinition; stats: TileBoardProps['stats']; assets: AssetResolver }) {
  return (
    <span className="mb-badges">
      <span className="mb-kind" title={tile.kind}>{KIND_GLYPH[tile.kind]}</span>
      {tile.recommendedStats[0] && <StatChip stat={tile.recommendedStats[0]} stats={stats} assets={assets} />}
    </span>
  );
}

function TileCard(p: TileViewProps) {
  const { cell, status } = p;
  const tile = cell.tile;
  const faceUp = status === 'revealed' || status === 'cleared';
  const terrain = tile?.terrainTag ? placeholderColor(tile.terrainTag) : 'transparent';
  return (
    <div className="mb-cell" style={{ gridRow: cell.row + 1, gridColumn: cell.col + 1 }}>
      <button
        className={`mb-card ${status} ${faceUp ? 'up' : ''} ${p.selected ? 'selected' : ''} ${p.pickable ? 'pickable' : ''} ${p.sealed ? 'sealed' : ''} ${p.wave !== undefined ? 'wave' : ''}`}
        style={{ '--terrain': terrain, '--wave': `${(p.wave ?? 0) * 140}ms` } as CSSProperties}
        onClick={p.onTap}
        aria-disabled={!p.pickable}
        aria-label={faceUp ? (tile?.title ?? t.pathTitle) : (tile?.terrainTag ?? '').trim() || t.flipTile}
        data-testid={`tile-${cell.id}`}
        data-status={status}
      >
        <span className="mb-flip">
          <span className={`mb-face back ${tile ? '' : 'path'}`}>
            <span className="mb-hint-icon" style={{ background: terrain }}>
              <TileArt iconKey={tile ? tile.backHintIconKey : p.pathIconKey} fallback={tile ? (tile.terrainTag ?? '?').slice(0, 1).toUpperCase() : '·'} assets={p.assets} />
            </span>
            {p.sealed && <span className="mb-lock" aria-hidden>🔒</span>}
            {p.sealed && p.missing > 0 && <span className="mb-seal">{t.sealed} · {t.cluesMissing(p.missing)}</span>}
            {tile && p.pickable && !p.sealed && <Badges tile={tile} stats={p.stats} assets={p.assets} />}
          </span>
          <span className="mb-face front">
            <TileArt iconKey={tile ? tile.iconKey : p.pathIconKey} fallback={tile ? KIND_GLYPH[tile.kind] : '·'} assets={p.assets} />
            {tile && <span className="mb-tile-title">{tile.title}</span>}
            {status === 'cleared' && <span className="mb-stamp" aria-hidden>✓</span>}
          </span>
        </span>
      </button>
    </div>
  );
}

function PartyToken({ at, party, assets, iconKey, moving }: { at: Pt; party: HeroInstance[]; assets: AssetResolver; iconKey?: string; moving: boolean }) {
  const lead = party.find((h) => !h.isCompanion) ?? party[0];
  return (
    <span className={`mb-token ${moving ? 'moving' : ''}`} style={{ left: `${at.x}%`, top: `${at.y}%` }} data-testid="mb-token" aria-label={t.stayHere}>
      {iconKey && assets.image(iconKey).kind === 'image' ? (
        <TileArt iconKey={iconKey} fallback="●" assets={assets} />
      ) : (
        <span className="mb-pawn" style={lead ? { background: lead.visuals.primaryColorHex, color: lead.visuals.secondaryColorHex } : undefined}>{lead?.name.slice(0, 1) ?? '●'}</span>
      )}
    </span>
  );
}

function Banner(p: {
  cell: Cell; board: TileBoardState['definition']; save: TileBoardSave; stats: TileBoardProps['stats'];
  assets: AssetResolver; supply?: TileBoardProps['expeditionResource']; sealed: boolean; busy: boolean; onGo: () => void;
}) {
  const { cell } = p;
  const tile = cell.tile;
  if (!tile) {
    const cost = p.supply ? `−${flipCostOf(p.board)} ${p.supply.label}` : '';
    return (
      <div className="mb-banner-row">
        <div className="mb-banner-text">
          <h2>{t.pathTitle}</h2>
          <p className="mb-hook" data-testid="mb-hook">{p.board.pathHook ?? t.pathHook}</p>
        </div>
        <button className="mb-go primary big" onClick={p.onGo} disabled={p.busy} data-testid="mb-go">
          {t.flipExplore}
          {cost && <small>{cost}</small>}
        </button>
      </div>
    );
  }
  const seal = p.sealed ? sealOf(p.board, p.save, tile) : null;
  const faceDown = tile.kind !== 'camp_hub' && (p.save.tileStatus[tile.id] ?? 'locked') !== 'cleared';
  const label = tile.kind === 'camp_hub' ? t.enter : faceDown ? t.flipExplore : t.explore;
  const cost = faceDown && p.supply ? `−${flipCostOf(p.board)} ${p.supply.label}` : '';
  const why = seal && [
    ...seal.requires.map((id) => tileById(p.board, id)?.title ?? id),
    ...(seal.cluesMissing > 0 ? [t.cluesMissing(seal.cluesMissing)] : []),
  ].join(', ');
  return (
    <div className="mb-banner-row">
      <div className="mb-banner-text">
        <h2>{seal ? <><span aria-hidden>🔒</span> {tile.title}</> : tile.title}</h2>
        {seal ? <p className="mb-hook" data-testid="mb-sealed">{t.sealedUntil(why ?? '')}</p>
          : tile.storytellerHook && <p className="mb-hook" data-testid="mb-hook">{tile.storytellerHook}</p>}
      </div>
      {!seal && (
        <>
          <div className="mb-banner-stats">
            {tile.recommendedStats.slice(0, 2).map((s) => (
              <span key={s} className="mb-stat-big"><StatChip stat={s} stats={p.stats} assets={p.assets} /><small>{p.stats[s].label}</small></span>
            ))}
          </div>
          <button className="mb-go primary big" onClick={p.onGo} disabled={p.busy} data-testid="mb-go">
            {label}
            {cost && <small>{cost}</small>}
          </button>
        </>
      )}
    </div>
  );
}

// ───────────── Hooks ─────────────

/** Footprint dots from the old spot to the new one whenever the party moves. */
function useTrail(now: Pt, nodeId: string) {
  const prev = useRef<{ id: string; at: Pt } | null>(null);
  const [dots, setDots] = useState<{ key: string; x: number; y: number; delay: number }[]>([]);
  useEffect(() => {
    const before = prev.current;
    prev.current = { id: nodeId, at: now };
    if (!before || before.id === nodeId) return;
    const n = 6;
    setDots(Array.from({ length: n }, (_, i) => ({
      key: `${nodeId}-${i}-${Date.now()}`,
      x: before.at.x + ((now.x - before.at.x) * (i + 1)) / (n + 1),
      y: before.at.y + ((now.y - before.at.y) * (i + 1)) / (n + 1),
      delay: i * 50,
    })));
    const id = setTimeout(() => setDots([]), 1200);
    return () => clearTimeout(id);
  }, [nodeId]); // eslint-disable-line react-hooks/exhaustive-deps
  return dots;
}

/** When a region's bonus gets paid, ripple a wave across its tiles for ~2 s. Returns tile id -> wave order. */
function useRegionWave(bs: TileBoardState, regions: ReturnType<typeof terrainRegions>) {
  const seen = useRef(new Set(bs.completedRegionIds));
  const [wave, setWave] = useState<Map<string, number>>(new Map());
  useEffect(() => {
    const fresh = bs.completedRegionIds.filter((id) => !seen.current.has(id));
    bs.completedRegionIds.forEach((id) => seen.current.add(id));
    if (!fresh.length) return;
    const next = new Map<string, number>();
    for (const r of regions.filter((x) => fresh.includes(x.id))) r.tileIds.forEach((id, i) => next.set(id, i));
    setWave(next);
    const id = setTimeout(() => setWave(new Map()), 2200);
    return () => clearTimeout(id);
  }, [bs.completedRegionIds]); // eslint-disable-line react-hooks/exhaustive-deps
  return wave;
}


/** A direction arrow that flashes for ~2 s whenever a hint event is read. */
function useArrow(banner: PathBannerView | null | undefined) {
  const [arrow, setArrow] = useState<{ key: string; dir: Direction } | null>(null);
  useEffect(() => {
    if (!banner?.direction) return setArrow(null);
    setArrow({ key: `${banner.tileId}-${Date.now()}`, dir: banner.direction });
    const id = setTimeout(() => setArrow(null), 1900);
    return () => clearTimeout(id);
  }, [banner]);
  return arrow;
}

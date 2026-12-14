import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  cellsOf, colsOf, flipCostOf, isSelectable, regionBonusOf, requiredCluesOf, routesFrom, rowsOf, sealOf, stepsPerTurnOf, terrainRegions, WALK_STEP_MS,
  type Cell, type Direction, type Route,
} from '../../engine/mapEngine';
import { playSfx } from '../../engine/soundEngine';
import { placeholderColor, type AssetResolver } from '../../engine/moduleLoader';
import type {
  CartridgeManifest, CartridgeThemeConfig, HeroInstance, PathEventSpec, TileBoardSave, TileBoardState, TileKind, TileStatus,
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
  const save: TileBoardSave = useMemo(() => ({ ...bs, boardId: board.id }), [bs, board.id]);
  const cells = useMemo(() => cellsOf(board, save), [board, save]);
  const selectedCell = selectedTileId ? cells.find((c) => c.id === selectedTileId) : undefined;
  const needClues = requiredCluesOf(board);
  const eventById = useMemo(() => new Map((props.pathEvents ?? []).map((e) => [e.id, e])), [props.pathEvents]);

  /** Centre of a cell inside the field, in percent. */
  const where = (c: Cell): Pt => ({ x: (c.col + 0.5) * (100 / cols), y: (c.row + 0.5) * (100 / rows) });

  // DESIGN §14.10: one move is at most `stepsPerTurn` orthogonal steps over explored ground; flipping a tile ends it.
  const routes = useMemo(() => routesFrom(board, save), [board, save]);
  const budget = stepsPerTurnOf(board);
  const inReach = (id: string) => (routes.get(id)?.steps ?? Infinity) <= budget;
  const selectedRoute = selectedTileId ? routes.get(selectedTileId) : undefined;
  const ptOf = (id: string) => { const c = cells.find((x) => x.id === id); return c ? where(c) : { x: 0, y: 0 }; };
  const goingRef = useRef<string[] | null>(null);

  const here = cells.find((c) => c.id === bs.partyCurrentTileId);
  // Read during the render that moves the party, before useWalk's effect forgets the route.
  const walkMs = useMemo(() => Math.max(0, ((goingRef.current?.length ?? 1) - 1) * WALK_STEP_MS), [bs.partyCurrentTileId]);
  const walk = useWalk(bs.partyCurrentTileId, goingRef, ptOf);
  const tokenAt = walk.at ?? (here ? where(here) : { x: 0, y: 0 });
  const trail = useTrail(walk.trail);
  const celebrating = useRegionWave(bs, terrainRegions(board));
  const arrow = useArrow(props.pathBanner);
  const arrival = useArrival(bs, here?.tile?.kind, walkMs);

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
          <span className="mb-counter" data-testid="mb-steps" title={t.stepsLabel}><span aria-hidden>👣</span> <b>{budget}</b> {t.stepsLabel}</span>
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
            const reach = pickable && inReach(c.id);
            const seal = c.tile && status === 'locked' ? sealOf(board, save, c.tile) : null;
            // DESIGN §14.7: fog. Only tiles already visited, and the cells next to them, are drawn; everything else stays dark.
            if (status === 'locked' && !pickable) return <div key={c.id} className="mb-cell fog" style={{ gridRow: c.row + 1, gridColumn: c.col + 1 }} aria-hidden />;
            const ev = c.tile ? undefined : eventById.get(bs.pathEvents[c.id] ?? '');
            return (
              <TileCard
                key={c.id} cell={c} status={status} assets={assets} theme={theme} selected={selectedTileId === c.id}
                pickable={open} reach={reach} sealed={!!seal} walkMs={c.id === bs.partyCurrentTileId ? walkMs : 0} missing={seal?.cluesMissing ?? 0} wave={celebrating.get(c.id)}
                backIconKey={board.mode === 'expedition' ? c.tile?.backHintIconKey : board.tileBackIconKey}
                faceIconKey={ev?.iconKey ?? board.tileBackIconKey}
                onTap={() => open && props.onSelectTile(c.id)}
              />
            );
          })}
          {selectedRoute && !props.busy && (
            <svg className="mb-route" viewBox="0 0 100 100" preserveAspectRatio="none" data-testid="mb-route" aria-hidden>
              <polyline
                className={inReach(selectedTileId!) ? 'ok' : 'far'}
                points={[here ? where(here) : ptOf(selectedRoute.path[0]), ...selectedRoute.path.map(ptOf)].map((p) => `${p.x},${p.y}`).join(' ')}
              />
            </svg>
          )}
          {trail.map((d) => <i key={d.key} className="mb-trail" style={{ left: `${d.x}%`, top: `${d.y}%`, animationDelay: `${d.delay}ms` }} aria-hidden />)}
          {arrival.dust && here && [0, 1, 2, 3].map((i) => <i key={`${arrival.dust}-${i}`} className="mb-dust" style={{ left: `${where(here).x}%`, top: `${where(here).y}%`, '--i': i } as CSSProperties} aria-hidden />)}
          {arrival.burst && here && (
            <span key={arrival.burst} className={`mb-burst k-${here.tile?.kind ?? 'path'}`} style={{ left: `${where(here).x}%`, top: `${where(here).y}%` }} data-testid="mb-burst" aria-hidden>
              {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <i key={i} style={{ '--a': `${i * 45}deg` } as CSSProperties} />)}
            </span>
          )}
          {here && <PartyToken at={tokenAt} party={party} assets={assets} iconKey={board.partyTokenIconKey} moving={!!props.busy || walk.walking} stepping={walk.walking} />}
          {arrow && here && <span key={arrow.key} className="mb-arrow" style={{ left: `${where(here).x}%`, top: `${where(here).y}%` }} data-testid="mb-arrow" aria-hidden>{ARROWS[arrow.dir]}</span>}
          {celebrating.size > 0 && <div className="mb-celebrate" role="status">{t.regionDone} <small>{regionBonusText(board, theme)}</small></div>}
        </div>
      </div>

      <footer className="mb-banner" data-testid="mb-banner">
        {selectedCell ? (
          <Banner
            key={selectedCell.id}
            cell={selectedCell} board={board} save={save} stats={stats} assets={assets} supply={props.expeditionResource}
            route={selectedRoute} budget={budget}
            busy={!!props.busy || walk.walking}
            onGo={() => { goingRef.current = selectedRoute?.path ?? null; props.onConfirmFlip(selectedCell.id); }}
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
  theme: CartridgeThemeConfig;
  selected: boolean;
  pickable: boolean;
  /** Within this move's step budget (DESIGN §14.10); tappable cells outside it are drawn dimmer. */
  reach: boolean;
  /** The party is still walking here: the flip waits this long. */
  walkMs: number;
  /** A boss tile still waiting for objective clues. */
  sealed: boolean;
  missing: number;
  wave?: number;
  /** Icon on a face-down tile: the same on every campaign tile, a terrain hint in an expedition. */
  backIconKey?: string;
  /** Icon on a path tile once flipped (the drawn event's icon). */
  faceIconKey?: string;
  onTap: () => void;
}

function TileCard(p: TileViewProps) {
  const { cell, status } = p;
  const tile = cell.tile;
  const faceUp = status === 'revealed' || status === 'cleared';
  const terrain = tile?.terrainTag ? placeholderColor(tile.terrainTag) : 'transparent';
  return (
    <div className="mb-cell" style={{ gridRow: cell.row + 1, gridColumn: cell.col + 1 }}>
      <button
        className={`mb-card ${status} ${faceUp ? 'up' : ''} ${p.selected ? 'selected' : ''} ${p.pickable ? 'pickable' : ''} ${p.pickable && p.reach ? 'reach' : ''} ${p.pickable && !p.reach ? 'far' : ''} ${p.sealed ? 'sealed' : ''} ${p.wave !== undefined ? 'wave' : ''}`}
        style={{ '--terrain': terrain, '--wave': `${(p.wave ?? 0) * 140}ms`, '--walk': `${p.walkMs}ms` } as CSSProperties}
        onClick={p.onTap}
        aria-disabled={!p.pickable}
        aria-label={faceUp ? (tile?.title ?? t.pathTitle) : t.flipTile}
        data-testid={`tile-${cell.id}`}
        data-status={status}
      >
        <span className="mb-flip">
          <span className="mb-face back">
            <span className="mb-hint-icon" style={{ background: terrain }}>
              <TileArt iconKey={p.backIconKey} fallback={tile?.terrainTag ? tile.terrainTag.slice(0, 1).toUpperCase() : '?'} assets={p.assets} />
            </span>
            {p.sealed && p.missing > 0 && <span className="mb-seal">{t.sealed} · {t.cluesMissing(p.missing)}</span>}
          </span>
          <span className="mb-face front">
            <TileArt iconKey={tile ? tile.iconKey : p.faceIconKey} fallback={tile ? KIND_GLYPH[tile.kind] : '·'} assets={p.assets} />
            {tile && <span className="mb-tile-title">{tile.title}</span>}
            {status === 'cleared' && <span className="mb-stamp" aria-hidden>✓</span>}
          </span>
        </span>
      </button>
    </div>
  );
}

function PartyToken({ at, party, assets, iconKey, moving, stepping }: { at: Pt; party: HeroInstance[]; assets: AssetResolver; iconKey?: string; moving: boolean; stepping: boolean }) {
  const lead = party.find((h) => !h.isCompanion) ?? party[0];
  return (
    <span className={`mb-token ${moving ? 'moving' : ''} ${stepping ? 'stepping' : ''}`} style={{ left: `${at.x}%`, top: `${at.y}%` }} data-testid="mb-token" aria-label={t.stayHere}>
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
  assets: AssetResolver; supply?: TileBoardProps['expeditionResource']; busy: boolean; onGo: () => void;
  route?: Route; budget: number;
}) {
  const { cell } = p;
  const tile = cell.tile;
  const status = p.save.tileStatus[cell.id] ?? 'locked';
  // DESIGN §14.10: out of reach this move. Say how far it is; no button.
  const far = !p.route || p.route.steps > p.budget;
  const steps = p.route ? t.steps(p.route.steps) : '';
  const farText = p.route ? t.tooFar(p.route.steps, p.budget) : '';
  // DESIGN §14.7: a tile nobody has flipped yet is a mystery: only the generic hook, never the title or the stats.
  if (!tile && status === 'cleared' || tile && status === 'cleared' && !tile.revisitable) {
    return (
      <div className="mb-banner-row">
        <div className="mb-banner-text">
          <h2>{tile?.title ?? t.pathTitle}</h2>
          <p className="mb-hook" data-testid="mb-hook">{far ? farText : t.walkHook}</p>
        </div>
        {!far && (
          <button className="mb-go primary big" onClick={p.onGo} disabled={p.busy} data-testid="mb-go">
            {t.walkHere}
            <small>{steps}</small>
          </button>
        )}
      </div>
    );
  }
  if (!tile || status === 'available' || status === 'locked') {
    const seal = tile && status === 'locked' ? sealOf(p.board, p.save, tile) : null;
    const cost = p.supply && !seal ? `−${flipCostOf(p.board)} ${p.supply.label}` : '';
    const hook = seal ? t.cluesMissing(seal.cluesMissing) : far ? farText : (p.board.pathHook ?? t.pathHook);
    return (
      <div className="mb-banner-row">
        <div className="mb-banner-text">
          <h2>{t.pathTitle}</h2>
          <p className="mb-hook" data-testid="mb-hook">{hook}</p>
        </div>
        {!seal && !far && (
          <button className="mb-go primary big" onClick={p.onGo} disabled={p.busy} data-testid="mb-go">
            {t.flipExplore}
            <small>{[steps, cost].filter(Boolean).join(' · ')}</small>
          </button>
        )}
      </div>
    );
  }
  // A tile that is already open again (the camp).
  return (
    <div className="mb-banner-row">
      <div className="mb-banner-text">
        <h2>{tile.title}</h2>
        {(far ? farText : tile.storytellerHook) && <p className="mb-hook" data-testid="mb-hook">{far ? farText : tile.storytellerHook}</p>}
      </div>
      <div className="mb-banner-stats">
        {tile.recommendedStats.slice(0, 2).map((s) => (
          <span key={s} className="mb-stat-big"><StatChip stat={s} stats={p.stats} assets={p.assets} /><small>{p.stats[s].label}</small></span>
        ))}
      </div>
      {!far && (
        <button className="mb-go primary big" onClick={p.onGo} disabled={p.busy} data-testid="mb-go">
          {tile.kind === 'camp_hub' ? t.enter : t.explore}
          <small>{steps}</small>
        </button>
      )}
    </div>
  );
}

// ───────────── Hooks ─────────────

/**
 * Walks the token cell by cell along the route that was confirmed (`going`), instead of gliding straight across the fog.
 * Returns the token's spot while walking and the footprints left behind.
 */
function useWalk(nodeId: string, going: { current: string[] | null }, ptOf: (id: string) => Pt) {
  const prev = useRef(nodeId);
  const [state, setState] = useState<{ at: Pt | null; walking: boolean; trail: Pt[] }>({ at: null, walking: false, trail: [] });
  useEffect(() => {
    if (prev.current === nodeId) return;
    const from = ptOf(prev.current);
    prev.current = nodeId;
    const path = going.current;
    going.current = null;
    // Not a confirmed move (a reload, a new chapter, the camp button): the token simply glides there.
    if (!path || path.length < 2) return setState({ at: null, walking: false, trail: path ? [from, ptOf(nodeId)] : [] });
    // A story beat takes over the flipped cell under a new id, so the last waypoint is always where the party is now.
    const pts = [...path.slice(0, -1), nodeId].map(ptOf);
    const delay = (pts.length - 1) * WALK_STEP_MS;
    setState({ at: from, walking: true, trail: [from, ...pts] });
    const timers = pts.map((pt, i) => setTimeout(() => setState((s) => ({ ...s, at: pt })), i * WALK_STEP_MS + 16));
    timers.push(setTimeout(() => setState((s) => ({ ...s, at: null, walking: false })), pts.length * WALK_STEP_MS + 16));
    timers.push(setTimeout(() => setState((s) => ({ ...s, trail: [] })), delay + 1200));
    return () => timers.forEach(clearTimeout);
  }, [nodeId]); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}

/** Footprint dots on the cells the party just walked through. */
function useTrail(points: Pt[]) {
  return useMemo(() => {
    const stamp = Date.now();
    const dots: { key: string; x: number; y: number; delay: number }[] = [];
    for (let i = 0; i + 1 < points.length; i++) {
      for (let k = 0; k < 3; k++) {
        const f = (k + 1) / 4;
        dots.push({
          key: `${stamp}-${i}-${k}`,
          x: points[i].x + (points[i + 1].x - points[i].x) * f,
          y: points[i].y + (points[i + 1].y - points[i].y) * f,
          delay: (i * 3 + k) * 60,
        });
      }
    }
    return dots;
  }, [points]);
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

/**
 * game_feel_spec §2: the beats after Tap 2. Hop lands at 350ms (dust + flip sound), the flip runs 450ms, then a
 * reveal burst shows for the kind of place. All CSS timing lives in map.css; this only schedules sound and particles.
 */
function useArrival(bs: TileBoardState, kind: TileKind | undefined, walkMs = 0) {
  const up = (id: string) => bs.tileStatus[id] === 'revealed' || bs.tileStatus[id] === 'cleared';
  const known = useRef(new Set(Object.keys(bs.tileStatus).filter(up)));
  const prev = useRef(bs.partyCurrentTileId);
  const [fx, setFx] = useState<{ dust: number | null; burst: number | null }>({ dust: null, burst: null });
  useEffect(() => {
    const id = bs.partyCurrentTileId;
    if (prev.current === id) return;
    prev.current = id;
    const flipped = up(id) && !known.current.has(id);
    Object.keys(bs.tileStatus).filter(up).forEach((k) => known.current.add(k));
    const timers = [
      setTimeout(() => { setFx((f) => ({ ...f, dust: Date.now() })); if (flipped) playSfx('tile_flip'); }, walkMs + 350),
      setTimeout(() => setFx((f) => ({ ...f, burst: flipped && kind ? Date.now() : null })), walkMs + 800),
      setTimeout(() => setFx({ dust: null, burst: null }), walkMs + 1500),
    ];
    return () => timers.forEach(clearTimeout);
  }, [bs.partyCurrentTileId]); // eslint-disable-line react-hooks/exhaustive-deps
  return fx;
}

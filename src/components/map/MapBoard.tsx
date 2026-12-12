import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  DEFAULT_COLS, DEFAULT_ROWS, isSelectable, nodeById, reachableCamps, regionBonusOf, requiredCluesOf, terrainRegions,
} from '../../engine/mapEngine';
import { placeholderColor, type AssetResolver } from '../../engine/moduleLoader';
import type {
  CartridgeManifest, CartridgeThemeConfig, HeroInstance, MapBoardSave, MapBoardState, MapNodeDefinition, MapNodeKind, UniversalStatKey,
} from '../../types/engine';
import { t } from '../../ui-text/en';
import '../../styles/map.css';

/** SPEC §9.6 props, plus the display helpers the cartridge supplies (stat icons, asset lookup). */
export interface MapBoardProps {
  boardState: MapBoardState;
  /** CharacterState = HeroInstance in this codebase (DESIGN §12.1). */
  party: HeroInstance[];
  theme: CartridgeThemeConfig;
  expeditionResource?: { label: string; iconKey: string; current: number; max: number };
  selectedNodeId: string | null;
  /** First tap: focuses the node and fills the Storyteller banner. */
  onSelectNode: (nodeId: string) => void;
  /** "Explore / Enter / Flip Tile": moves the token and opens the encounter or camp. */
  onConfirmTravel: (nodeId: string) => void;
  /** Route: go to the camp. Grid: open the Early Retreat question. */
  onRequestCampOrRetreat: () => void;

  /** Stat icons (label, short code, colour) from the manifest. */
  stats: CartridgeManifest['stats'];
  assets: AssetResolver;
  /** The party token is still gliding; taps are ignored. */
  busy?: boolean;
  /** Extra buttons for the right end of the status bar (menu, album). */
  trailing?: ReactNode;
}

/** Plain symbols for each kind of place; they only show when the cartridge has no art for the node. */
const KIND_GLYPH: Record<MapNodeKind, string> = {
  start: '⚑', encounter: '⚔', puzzle_clue: '✦', treasure_boon: '★', camp_hub: '⌂', boss: '♛',
};

type Pt = { x: number; y: number };

export function MapBoard(props: MapBoardProps) {
  const { boardState: bs, party, theme, selectedNodeId, assets, stats } = props;
  const board = bs.definition;
  const grid = board.layoutType === 'grid';
  const rows = board.rows ?? DEFAULT_ROWS;
  const cols = board.cols ?? DEFAULT_COLS;
  const save: MapBoardSave = useMemo(() => ({ ...bs, boardId: board.id }), [bs, board.id]);
  const selected = selectedNodeId ? nodeById(board, selectedNodeId) : undefined;
  const needClues = requiredCluesOf(board);
  const campAvailable = grid || reachableCamps(board, save).length > 0;

  /** Centre of a node inside the field, in percent. */
  const where = (n: MapNodeDefinition): Pt =>
    grid ? { x: ((n.col ?? 0) + 0.5) * (100 / cols), y: ((n.row ?? 0) + 0.5) * (100 / rows) } : { x: n.x ?? 50, y: n.y ?? 50 };

  const here = nodeById(board, bs.partyCurrentNodeId);
  const trail = useTrail(here ? where(here) : { x: 0, y: 0 }, bs.partyCurrentNodeId);
  const celebrating = useRegionWave(bs, board.layoutType === 'grid' ? terrainRegions(board) : []);

  const style = { '--mb-accent': theme.accentColorHex, '--mb-second': theme.secondaryColorHex, '--mb-parchment': theme.parchmentTintHex } as CSSProperties;
  const bg = board.backgroundAssetKey ? assets.image(board.backgroundAssetKey) : undefined;

  return (
    <section className={`mapboard ${grid ? 'is-grid' : 'is-route'}`} style={style} data-testid="mapboard">
      <header className="mb-status">
        <h1 className="mb-title">{board.title}</h1>
        <div className="mb-party" aria-label={t.heroes}>
          {party.map((h) => <HeroBadge key={h.id} hero={h} theme={theme} />)}
        </div>
        <div className="mb-counters">
          {props.expeditionResource && (
            <span className="mb-counter" data-testid="mb-supply" title={props.expeditionResource.label}>
              <NodeArt iconKey={props.expeditionResource.iconKey} fallback="◆" assets={assets} />
              <b>{props.expeditionResource.current}/{props.expeditionResource.max}</b> {props.expeditionResource.label}
            </span>
          )}
          {needClues > 0 && (
            <span className="mb-counter" data-testid="mb-clues"><span aria-hidden>✦</span> {t.cluesLabel} <b>{Math.min(bs.objectiveCluesFound, needClues)} / {needClues}</b></span>
          )}
        </div>
        {campAvailable && (
          <button className="mb-camp" onClick={props.onRequestCampOrRetreat} disabled={props.busy} data-testid="mb-camp">
            {grid ? t.retreat : theme.hubLabel}
          </button>
        )}
        {props.trailing}
      </header>

      <div className="mb-canvas">
        <div
          className={`mb-field ${grid ? 'grid' : 'route'}`}
          style={grid ? ({ '--rows': rows, '--cols': cols } as CSSProperties) : undefined}
        >
          {!grid && (
            <>
              <div className="mb-bg" style={bg?.kind === 'image' ? { backgroundImage: `url(${bg.url})` } : undefined} />
              <svg className="mb-paths" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
                {board.nodes.flatMap((n) =>
                  (n.connections ?? []).map((to) => {
                    const a = where(n);
                    const target = nodeById(board, to);
                    if (!target) return null;
                    const b = where(target);
                    const walked = bs.nodeStatus[n.id] === 'cleared' && bs.nodeStatus[to] !== 'locked';
                    return <line key={`${n.id}-${to}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className={walked ? 'walked' : 'ahead'} vectorEffect="non-scaling-stroke" />;
                  }),
                )}
              </svg>
            </>
          )}
          {board.nodes.map((n) => {
            const status = bs.nodeStatus[n.id] ?? 'locked';
            const pickable = isSelectable(board, save, n.id);
            const open = pickable && !props.busy;
            const isSel = selectedNodeId === n.id;
            const common = {
              node: n, status, assets, stats, theme, selected: isSel, pickable: open,
              sealed: grid && n.kind === 'boss' && status === 'locked' && bs.objectiveCluesFound < needClues,
              missing: needClues - bs.objectiveCluesFound,
              here: n.id === bs.partyCurrentNodeId,
              wave: celebrating.get(n.id),
              onTap: () => open && props.onSelectNode(n.id),
            };
            return grid ? <TileCard key={n.id} {...common} /> : <RouteNode key={n.id} {...common} at={where(n)} />;
          })}
          {trail.map((d) => <i key={d.key} className="mb-trail" style={{ left: `${d.x}%`, top: `${d.y}%`, animationDelay: `${d.delay}ms` }} aria-hidden />)}
          {here && <PartyToken at={where(here)} party={party} assets={assets} iconKey={board.partyTokenIconKey} moving={!!props.busy} />}
          {celebrating.size > 0 && <div className="mb-celebrate" role="status">{t.regionDone} <small>{regionBonusText(board, theme)}</small></div>}
        </div>
      </div>

      <footer className="mb-banner" data-testid="mb-banner">
        {selected ? (
          <Banner node={selected} board={board} grid={grid} stats={stats} theme={theme} assets={assets} supply={props.expeditionResource} busy={!!props.busy} onGo={() => props.onConfirmTravel(selected.id)} />
        ) : (
          <p className="mb-hint">{grid ? t.gridHint : t.mapHint}</p>
        )}
      </footer>
    </section>
  );
}

function regionBonusText(board: MapBoardState['definition'], theme: CartridgeThemeConfig): string {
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
function NodeArt({ iconKey, fallback, assets }: { iconKey?: string; fallback: string; assets: AssetResolver }) {
  const a = iconKey ? assets.image(iconKey) : undefined;
  if (a?.kind === 'image') return <img className="mb-art" src={a.url} alt="" draggable={false} />;
  return <span className="mb-glyph" aria-hidden>{fallback}</span>;
}

function StatChip({ stat, stats, assets }: { stat: UniversalStatKey; stats: MapBoardProps['stats']; assets: AssetResolver }) {
  const d = stats[stat];
  return (
    <span className="mb-stat" style={{ background: d.colorHex }} title={d.label}>
      {assets.image(d.iconId).kind === 'image' ? <NodeArt iconKey={d.iconId} fallback={d.shortCode} assets={assets} /> : d.shortCode}
    </span>
  );
}

interface NodeViewProps {
  node: MapNodeDefinition;
  status: 'locked' | 'available' | 'revealed' | 'cleared';
  assets: AssetResolver;
  stats: MapBoardProps['stats'];
  theme: CartridgeThemeConfig;
  selected: boolean;
  pickable: boolean;
  sealed: boolean;
  missing: number;
  here: boolean;
  wave?: number;
  onTap: () => void;
}

/** Up to two small badges: what kind of place it is, then the stat that fits best (DESIGN §12.5). */
function Badges({ node, stats, assets }: Pick<NodeViewProps, 'node' | 'stats' | 'assets'>) {
  return (
    <span className="mb-badges">
      <span className="mb-kind" title={node.kind}>{KIND_GLYPH[node.kind]}</span>
      {node.recommendedStats[0] && <StatChip stat={node.recommendedStats[0]} stats={stats} assets={assets} />}
    </span>
  );
}

function RouteNode(p: NodeViewProps & { at: Pt }) {
  const { node, status } = p;
  return (
    <button
      className={`mb-node ${status} ${p.selected ? 'selected' : ''} ${p.pickable ? 'pickable' : ''} kind-${node.kind}`}
      style={{ left: `${p.at.x}%`, top: `${p.at.y}%` }}
      onClick={p.onTap}
      aria-disabled={!p.pickable}
      aria-label={`${node.title}${status === 'cleared' ? ' ✓' : ''}`}
      data-testid={`node-${node.id}`}
      data-status={status}
    >
      <span className="mb-disc">
        <NodeArt iconKey={node.iconKey} fallback={status === 'locked' ? '?' : KIND_GLYPH[node.kind]} assets={p.assets} />
        {status === 'locked' && <span className="mb-mist" aria-hidden />}
        {status === 'cleared' && <span className="mb-stamp" aria-hidden>✓</span>}
      </span>
      {p.pickable && <Badges node={node} stats={p.stats} assets={p.assets} />}
      <span className="mb-label">{status === 'locked' ? '' : node.title}</span>
    </button>
  );
}

function TileCard(p: NodeViewProps) {
  const { node, status } = p;
  const faceUp = status === 'revealed' || status === 'cleared';
  const terrain = node.terrainTag ? placeholderColor(node.terrainTag) : 'transparent';
  return (
    <div className="mb-cell" style={{ gridRow: (node.row ?? 0) + 1, gridColumn: (node.col ?? 0) + 1 }}>
      <button
        className={`mb-card ${status} ${faceUp ? 'up' : ''} ${p.selected ? 'selected' : ''} ${p.pickable ? 'pickable' : ''} ${p.wave !== undefined ? 'wave' : ''}`}
        style={{ '--terrain': terrain, '--wave': `${(p.wave ?? 0) * 140}ms` } as CSSProperties}
        onClick={p.onTap}
        aria-disabled={!p.pickable}
        aria-label={faceUp ? node.title : `${node.terrainTag ?? ''}`.trim() || t.flipTile}
        data-testid={`node-${node.id}`}
        data-status={status}
      >
        <span className="mb-flip">
          <span className="mb-face back">
            <span className="mb-hint-icon" style={{ background: terrain }}>
              <NodeArt iconKey={node.backHintIconKey} fallback={(node.terrainTag ?? '?').slice(0, 1).toUpperCase()} assets={p.assets} />
            </span>
            {p.sealed && <span className="mb-seal">{t.sealed} · {t.cluesMissing(p.missing)}</span>}
            {p.pickable && !p.sealed && <Badges node={node} stats={p.stats} assets={p.assets} />}
          </span>
          <span className="mb-face front">
            <NodeArt iconKey={node.iconKey} fallback={KIND_GLYPH[node.kind]} assets={p.assets} />
            <span className="mb-tile-title">{node.title}</span>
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
        <NodeArt iconKey={iconKey} fallback="●" assets={assets} />
      ) : (
        <span className="mb-pawn" style={lead ? { background: lead.visuals.primaryColorHex, color: lead.visuals.secondaryColorHex } : undefined}>{lead?.name.slice(0, 1) ?? '●'}</span>
      )}
    </span>
  );
}

function Banner(p: {
  node: MapNodeDefinition; board: MapBoardState['definition']; grid: boolean; stats: MapBoardProps['stats']; theme: CartridgeThemeConfig;
  assets: AssetResolver; supply?: MapBoardProps['expeditionResource']; busy: boolean; onGo: () => void;
}) {
  const { node } = p;
  const faceDown = p.grid && node.kind !== 'camp_hub';
  const label = node.kind === 'camp_hub' ? t.enter : faceDown ? t.flipTile : t.explore;
  const cost = faceDown && p.supply ? `−${p.board.flipCost ?? 1} ${p.supply.label}` : '';
  return (
    <div className="mb-banner-row">
      <div className="mb-banner-text">
        <h2>{node.title}</h2>
        {node.storytellerHook && <p className="mb-hook" data-testid="mb-hook">{node.storytellerHook}</p>}
      </div>
      <div className="mb-banner-stats">
        {node.recommendedStats.slice(0, 2).map((s) => (
          <span key={s} className="mb-stat-big"><StatChip stat={s} stats={p.stats} assets={p.assets} /><small>{p.stats[s].label}</small></span>
        ))}
      </div>
      <button className="mb-go primary big" onClick={p.onGo} disabled={p.busy} data-testid="mb-go">
        {label}
        {cost && <small>{cost}</small>}
      </button>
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
function useRegionWave(bs: MapBoardState, regions: ReturnType<typeof terrainRegions>) {
  const seen = useRef(new Set(bs.completedRegionIds));
  const [wave, setWave] = useState<Map<string, number>>(new Map());
  useEffect(() => {
    const fresh = bs.completedRegionIds.filter((id) => !seen.current.has(id));
    bs.completedRegionIds.forEach((id) => seen.current.add(id));
    if (!fresh.length) return;
    const next = new Map<string, number>();
    for (const r of regions.filter((x) => fresh.includes(x.id))) r.nodeIds.forEach((id, i) => next.set(id, i));
    setWave(next);
    const id = setTimeout(() => setWave(new Map()), 2200);
    return () => clearTimeout(id);
  }, [bs.completedRegionIds]); // eslint-disable-line react-hooks/exhaustive-deps
  return wave;
}


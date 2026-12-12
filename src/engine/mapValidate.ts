import type { MapBoardDefinition, MapNodeDefinition, MapNodeKind, SceneSpec, UniversalStatKey } from '../types/engine';
import { MAP_EXIT } from '../types/engine';
import { STAT_KEYS } from './diceEngine';
import { DEFAULT_COLS, DEFAULT_ROWS, ownedScenes, entrySceneId } from './mapEngine';

/** Where validation problems go (the loader's Collector, already pointed at campaign.json). */
export interface MapReport {
  error(path: string, message: string): void;
  warn(path: string, message: string): void;
  asset(path: string, id: unknown): void;
}

const NODE_KINDS: readonly MapNodeKind[] = ['start', 'encounter', 'puzzle_clue', 'treasure_boon', 'camp_hub', 'boss'];
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * Validates campaign.json `mapBoards` (DESIGN §12.2) and returns clean definitions.
 * Errors: broken references, missing coordinates, overlapping tiles, cycles (camps excepted),
 * a scene owned by two nodes, a chain that jumps to a node it is not connected to.
 */
export function validateMapBoards(rawBoards: unknown, scenes: Record<string, SceneSpec>, r: MapReport): MapBoardDefinition[] {
  if (rawBoards === undefined) return [];
  if (!Array.isArray(rawBoards)) {
    r.error('mapBoards', 'must be an array');
    return [];
  }
  const boards: MapBoardDefinition[] = [];
  const seenBoards = new Set<string>();
  rawBoards.forEach((raw, bi) => {
    const p = `mapBoards[${bi}]`;
    if (!isObj(raw)) return r.error(p, 'must be an object');
    const b = raw as unknown as MapBoardDefinition;
    if (!isStr(b.id)) r.error(`${p}.id`, 'required string');
    else if (seenBoards.has(b.id)) r.error(`${p}.id`, `duplicate id "${b.id}"`);
    else seenBoards.add(b.id);
    if (b.layoutType !== 'route' && b.layoutType !== 'grid') r.error(`${p}.layoutType`, 'must be "route" or "grid"');
    if (!isStr(b.title)) r.error(`${p}.title`, 'required string');
    for (const k of ['backgroundAssetKey', 'partyTokenIconKey', 'trailIconKey'] as const) if (b[k] !== undefined) r.asset(`${p}.${k}`, b[k]);
    if (!Array.isArray(b.nodes) || b.nodes.length === 0) {
      r.error(`${p}.nodes`, 'needs at least one node');
      b.nodes = [];
    }
    const grid = b.layoutType === 'grid';
    if (grid) {
      for (const k of ['rows', 'cols'] as const) {
        if (b[k] !== undefined && (!Number.isInteger(b[k]) || (b[k] as number) < 1)) r.error(`${p}.${k}`, 'must be a whole number ≥ 1');
      }
      if (b.flipCost !== undefined && (!isNum(b.flipCost) || b.flipCost < 0)) r.error(`${p}.flipCost`, 'must be a number ≥ 0');
      if (b.requiredClues !== undefined && (!isNum(b.requiredClues) || b.requiredClues < 0)) r.error(`${p}.requiredClues`, 'must be a number ≥ 0');
    }
    const rows = b.rows ?? DEFAULT_ROWS;
    const cols = b.cols ?? DEFAULT_COLS;
    const ids = new Set<string>();
    const cells = new Map<string, string>();
    b.nodes.forEach((n, i) => {
      const np = `${p}.nodes[${i}]`;
      if (!isObj(n)) return r.error(np, 'must be an object');
      if (!isStr(n.id)) r.error(`${np}.id`, 'required string');
      else if (ids.has(n.id)) r.error(`${np}.id`, `duplicate id "${n.id}"`);
      else ids.add(n.id);
      if (!NODE_KINDS.includes(n.kind)) r.error(`${np}.kind`, `must be one of ${NODE_KINDS.join(', ')}`);
      if (!isStr(n.title)) r.error(`${np}.title`, 'required string');
      if (typeof n.storytellerHook !== 'string') {
        r.warn(`${np}.storytellerHook`, 'missing; the preview banner will have no read-aloud line');
        n.storytellerHook = '';
      }
      n.recommendedStats = Array.isArray(n.recommendedStats) ? n.recommendedStats : [];
      for (const s of n.recommendedStats) if (!(STAT_KEYS as readonly string[]).includes(s)) r.error(`${np}.recommendedStats`, `"${s}" is not a universal stat key`);
      if (!isStr(n.iconKey)) {
        r.warn(`${np}.iconKey`, 'missing; a plain kind symbol will be shown');
        n.iconKey = '';
      } else r.asset(`${np}.iconKey`, n.iconKey);
      if (n.backHintIconKey !== undefined) r.asset(`${np}.backHintIconKey`, n.backHintIconKey);
      if (n.targetEncounterId !== undefined && !scenes[n.targetEncounterId]) r.error(`${np}.targetEncounterId`, `unknown scene "${n.targetEncounterId}"`);
      if (n.kind === 'camp_hub') {
        if (!isStr(n.campId)) r.error(`${np}.campId`, 'a camp_hub node needs campId (a hub checkpoint scene)');
        else if (!scenes[n.campId]) r.error(`${np}.campId`, `unknown scene "${n.campId}"`);
        else if (!scenes[n.campId].isHubCheckpoint) r.error(`${np}.campId`, `scene "${n.campId}" is not a hub checkpoint`);
      } else if (n.campId !== undefined) r.warn(`${np}.campId`, 'only used by camp_hub nodes');
      if (!grid && n.kind !== 'start' && n.kind !== 'camp_hub' && !n.targetEncounterId) r.error(`${np}.targetEncounterId`, 'a route node needs an entry scene');
      if (grid) {
        if (!Number.isInteger(n.row) || !Number.isInteger(n.col) || n.row! < 0 || n.col! < 0 || n.row! >= rows || n.col! >= cols) {
          r.error(np, `a grid tile needs whole-number row (0-${rows - 1}) and col (0-${cols - 1})`);
        } else {
          const key = `${n.row},${n.col}`;
          if (cells.has(key)) r.error(np, `overlaps tile "${cells.get(key)}" at row ${n.row}, col ${n.col}`);
          else cells.set(key, String(n.id));
        }
        if (n.kind === 'camp_hub') r.warn(np, 'camp tiles are unusual on a grid; use the retreat button');
      } else if (!isNum(n.x) || !isNum(n.y) || n.x < 0 || n.x > 100 || n.y < 0 || n.y > 100) {
        r.error(np, 'a route node needs x and y from 0 to 100');
      }
    });
    if (!ids.has(b.startNodeId)) r.error(`${p}.startNodeId`, `unknown node "${b.startNodeId}"`);
    else if (b.nodes.find((n) => n.id === b.startNodeId)?.kind !== 'start') r.warn(`${p}.startNodeId`, 'the start node should have kind "start"');
    if (grid && b.nodes.filter((n) => n.kind === 'boss').length > 1) r.warn(`${p}.nodes`, 'more than one boss tile; each is sealed by the same clue count');
    if (!grid) {
      b.nodes.forEach((n, i) => {
        n.connections = Array.isArray(n.connections) ? n.connections : [];
        for (const c of n.connections) if (!ids.has(c)) r.error(`${p}.nodes[${i}].connections`, `unknown node "${c}"`);
      });
      checkNoCycles(b, p, r);
    }
    const rb = b.regionBonus;
    if (rb !== undefined && !isObj(rb)) r.error(`${p}.regionBonus`, 'must be an object');
    boards.push(b);
  });

  checkChains(boards, scenes, r);
  return boards;
}

/** Route graphs may not loop, except through edges that leave a camp (revisiting a camp is allowed). */
function checkNoCycles(b: MapBoardDefinition, p: string, r: MapReport) {
  const state = new Map<string, 1 | 2>();
  const byId = new Map(b.nodes.map((n) => [n.id, n]));
  const visit = (id: string): boolean => {
    if (state.get(id) === 2) return false;
    if (state.get(id) === 1) return true;
    state.set(id, 1);
    const n = byId.get(id);
    if (n && n.kind !== 'camp_hub') for (const c of n.connections ?? []) if (byId.has(c) && visit(c)) return true;
    state.set(id, 2);
    return false;
  };
  for (const n of b.nodes) if (visit(n.id)) return void r.error(`${p}.nodes`, 'connections form a loop (only paths leaving a camp may loop back)');
}

/** DESIGN §12.2: each scene belongs to one node; chains end at "@map", a connected node's entry, a chapter start, or an ending. */
function checkChains(boards: MapBoardDefinition[], scenes: Record<string, SceneSpec>, r: MapReport) {
  const all = { mapBoards: boards, scenes };
  const entries = new Map<string, { board: MapBoardDefinition; node: MapNodeDefinition }>();
  boards.forEach((b, bi) =>
    b.nodes.forEach((n, ni) => {
      const e = entrySceneId(n);
      if (!e || !scenes[e]) return;
      const prev = entries.get(e);
      if (prev) r.error(`mapBoards[${bi}].nodes[${ni}]`, `entry scene "${e}" is already the entry of node "${prev.node.id}"`);
      else entries.set(e, { board: b, node: n });
    }),
  );
  const entrySet = new Set(entries.keys());
  const owner = new Map<string, string>();
  boards.forEach((b, bi) =>
    b.nodes.forEach((n, ni) => {
      const own = entrySceneId(n);
      if (!own || !scenes[own]) return;
      const path = `mapBoards[${bi}].nodes[${ni}]`;
      const chain = ownedScenes(all, n, entrySet);
      let exits = false;
      for (const sid of chain) {
        const key = `${b.id}/${n.id}`;
        const prev = owner.get(sid);
        if (prev && prev !== key) r.error(path, `scene "${sid}" is reachable from two nodes ("${prev}" and "${key}"); split the chains`);
        else owner.set(sid, key);
        const scene = scenes[sid];
        if (scene.choices.length === 0) exits = true;
        for (const c of scene.choices) {
          for (const target of [c.successNextSceneId, c.failNextSceneId]) {
            if (target === undefined) continue;
            if (target === MAP_EXIT) {
              exits = true;
              continue;
            }
            const hit = entries.get(target);
            if (!hit || target === own) continue;
            exits = true;
            if (hit.board.id === b.id) {
              if (b.layoutType === 'grid') r.error(`${path}`, `scene "${sid}" jumps straight to tile "${hit.node.id}"; a grid scene must leave with "${MAP_EXIT}"`);
              else if (!(n.connections ?? []).includes(hit.node.id)) r.error(path, `scene "${sid}" jumps to node "${hit.node.id}", which "${n.id}" does not connect to`);
            } else if (hit.node.id !== hit.board.startNodeId) {
              r.error(path, `scene "${sid}" enters board "${hit.board.id}" at "${hit.node.id}"; a chapter must be entered at its start node`);
            }
          }
        }
      }
      if (!exits) r.warn(path, 'no scene in this node leads out of it (no "@map", no other node entry, no ending)');
    }),
  );
}

/** Used by the loader's reachability hint: entries the party can open once `nodeKey` is finished. */
export function followUpEntries(board: MapBoardDefinition, node: MapNodeDefinition): string[] {
  const ids = board.layoutType === 'grid' ? board.nodes.map((n) => n.id) : (node.connections ?? []);
  return ids.map((id) => board.nodes.find((n) => n.id === id)).flatMap((n) => (n && entrySceneId(n) ? [entrySceneId(n)!] : []));
}

export type { UniversalStatKey };

import type { ItemDefinition, PathEventSpec, SceneSpec, TileBoardDefinition, TileDefinition, TileKind } from '../types/engine';
import { MAP_EXIT } from '../types/engine';
import { STAT_KEYS } from './diceEngine';
import { DEFAULT_COLS, DEFAULT_ROWS, ownedScenes, entrySceneId } from './mapEngine';

/** Where validation problems go (the loader's Collector, already pointed at campaign.json). */
export interface MapReport {
  error(path: string, message: string): void;
  warn(path: string, message: string): void;
  asset(path: string, id: unknown): void;
}

const TILE_KINDS: readonly TileKind[] = ['start', 'encounter', 'puzzle_clue', 'treasure_boon', 'camp_hub', 'boss'];
const EVENT_KINDS: readonly PathEventSpec['kind'][] = ['atmosphere', 'hint', 'search'];
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * Validates campaign.json `pathEvents` (DESIGN §14.3) and returns clean specs.
 * Errors: bad kind, missing text, unknown stat, search without a check, unknown reward item.
 */
export function validatePathEvents(raw: unknown, items: Pick<ItemDefinition, 'id'>[], r: MapReport): PathEventSpec[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    r.error('pathEvents', 'must be an array');
    return [];
  }
  const itemIds = new Set(items.map((i) => i.id));
  const seen = new Set<string>();
  const out: PathEventSpec[] = [];
  raw.forEach((e, i) => {
    const p = `pathEvents[${i}]`;
    if (!isObj(e)) return r.error(p, 'must be an object');
    const ev = e as unknown as PathEventSpec;
    if (!isStr(ev.id)) r.error(`${p}.id`, 'required string');
    else if (seen.has(ev.id)) r.error(`${p}.id`, `duplicate id "${ev.id}"`);
    else seen.add(ev.id);
    if (!EVENT_KINDS.includes(ev.kind)) r.error(`${p}.kind`, `must be one of ${EVENT_KINDS.join(', ')}`);
    if (!isStr(ev.text)) r.error(`${p}.text`, 'required string');
    if (ev.iconKey !== undefined) r.asset(`${p}.iconKey`, ev.iconKey);
    if (ev.weight !== undefined && (!isNum(ev.weight) || ev.weight <= 0)) r.error(`${p}.weight`, 'must be a number > 0');
    if (ev.kind === 'hint' && isStr(ev.text) && !ev.text.includes('{direction}')) r.warn(`${p}.text`, 'a hint should contain {direction}');
    if (ev.nearText !== undefined && (ev.kind !== 'hint' || !isStr(ev.nearText))) r.error(`${p}.nearText`, 'only a hint may have nearText, and it must be a string');
    if (ev.kind === 'search') {
      if (!isObj(ev.check) || !(STAT_KEYS as readonly string[]).includes(ev.check.stat as string) || !isNum(ev.check.dc)) {
        r.error(`${p}.check`, 'a search event needs check { stat, dc } with a universal stat key');
      }
      if (!isStr(ev.successText)) r.warn(`${p}.successText`, 'missing; the found scene will have no read-aloud line');
      if (!isStr(ev.failText)) r.warn(`${p}.failText`, 'missing; the nothing-found scene will have no read-aloud line');
      if (!Array.isArray(ev.rewardItemIds) || ev.rewardItemIds.length === 0) r.error(`${p}.rewardItemIds`, 'a search event needs at least one reward item');
      else for (const id of ev.rewardItemIds) if (!itemIds.has(id)) r.error(`${p}.rewardItemIds`, `unknown item "${id}"`);
    } else if (ev.check !== undefined || ev.rewardItemIds !== undefined) r.warn(p, 'check and rewardItemIds are only used by search events');
    out.push(ev);
  });
  return out;
}

/**
 * Validates campaign.json `tileBoards` (DESIGN §14) and returns clean definitions.
 * Errors: broken references, coordinates outside the board, overlapping tiles, bad `requires` (unknown, loop, on the start tile),
 * a scene owned by two tiles, a chain that jumps straight to another tile (it must leave with "@map").
 */
export function validateTileBoards(
  rawBoards: unknown,
  scenes: Record<string, SceneSpec>,
  events: PathEventSpec[],
  r: MapReport,
): TileBoardDefinition[] {
  if (rawBoards === undefined) return [];
  if (!Array.isArray(rawBoards)) {
    r.error('tileBoards', 'must be an array');
    return [];
  }
  const eventIds = new Set(events.map((e) => e.id));
  const boards: TileBoardDefinition[] = [];
  const seenBoards = new Set<string>();
  rawBoards.forEach((raw, bi) => {
    const p = `tileBoards[${bi}]`;
    if (!isObj(raw)) return r.error(p, 'must be an object');
    const b = raw as unknown as TileBoardDefinition;
    if (!isStr(b.id)) r.error(`${p}.id`, 'required string');
    else if (seenBoards.has(b.id)) r.error(`${p}.id`, `duplicate id "${b.id}"`);
    else seenBoards.add(b.id);
    if (b.mode !== 'campaign' && b.mode !== 'expedition') r.error(`${p}.mode`, 'must be "campaign" or "expedition"');
    if (!isStr(b.title)) r.error(`${p}.title`, 'required string');
    for (const k of ['backgroundAssetKey', 'partyTokenIconKey', 'trailIconKey', 'tileBackIconKey'] as const) if (b[k] !== undefined) r.asset(`${p}.${k}`, b[k]);
    if (!Array.isArray(b.tiles) || b.tiles.length === 0) {
      r.error(`${p}.tiles`, 'needs at least one tile');
      b.tiles = [];
    }
    for (const k of ['rows', 'cols'] as const) {
      if (b[k] !== undefined && (!Number.isInteger(b[k]) || (b[k] as number) < 1)) r.error(`${p}.${k}`, 'must be a whole number ≥ 1');
    }
    if (b.stepsPerTurn !== undefined && (!Number.isInteger(b.stepsPerTurn) || b.stepsPerTurn < 1)) r.error(`${p}.stepsPerTurn`, 'must be a whole number ≥ 1');
    if (b.storyFallbackFlips !== undefined && (!Number.isInteger(b.storyFallbackFlips) || b.storyFallbackFlips < 1)) r.error(`${p}.storyFallbackFlips`, 'must be a whole number ≥ 1');
    if (b.flipCost !== undefined && (!isNum(b.flipCost) || b.flipCost < 0)) r.error(`${p}.flipCost`, 'must be a number ≥ 0');
    if (b.requiredClues !== undefined && (!isNum(b.requiredClues) || b.requiredClues < 0)) r.error(`${p}.requiredClues`, 'must be a number ≥ 0');
    if (b.pathEventIds !== undefined) {
      if (!Array.isArray(b.pathEventIds)) r.error(`${p}.pathEventIds`, 'must be an array of event ids');
      else for (const id of b.pathEventIds) if (!eventIds.has(id)) r.error(`${p}.pathEventIds`, `unknown path event "${id}"`);
    }
    const rows = b.rows ?? DEFAULT_ROWS;
    const cols = b.cols ?? DEFAULT_COLS;
    const ids = new Set<string>();
    const cells = new Map<string, string>();
    b.tiles.forEach((t, i) => {
      const tp = `${p}.tiles[${i}]`;
      if (!isObj(t)) return r.error(tp, 'must be an object');
      if (!isStr(t.id)) r.error(`${tp}.id`, 'required string');
      else if (ids.has(t.id)) r.error(`${tp}.id`, `duplicate id "${t.id}"`);
      else if (/^p-r\d+c\d+$/.test(t.id)) r.error(`${tp}.id`, 'ids like "p-r1c2" are reserved for path tiles');
      else ids.add(t.id);
      if (!TILE_KINDS.includes(t.kind)) r.error(`${tp}.kind`, `must be one of ${TILE_KINDS.join(', ')}`);
      if (!isStr(t.title)) r.error(`${tp}.title`, 'required string');
      if (typeof t.storytellerHook !== 'string') {
        r.warn(`${tp}.storytellerHook`, 'missing; the preview banner will have no read-aloud line');
        t.storytellerHook = '';
      }
      t.recommendedStats = Array.isArray(t.recommendedStats) ? t.recommendedStats : [];
      for (const s of t.recommendedStats) if (!(STAT_KEYS as readonly string[]).includes(s)) r.error(`${tp}.recommendedStats`, `"${s}" is not a universal stat key`);
      if (!isStr(t.iconKey)) {
        r.warn(`${tp}.iconKey`, 'missing; a plain kind symbol will be shown');
        t.iconKey = '';
      } else r.asset(`${tp}.iconKey`, t.iconKey);
      if (t.backHintIconKey !== undefined) r.asset(`${tp}.backHintIconKey`, t.backHintIconKey);
      if (t.targetEncounterId !== undefined && !scenes[t.targetEncounterId]) r.error(`${tp}.targetEncounterId`, `unknown scene "${t.targetEncounterId}"`);
      if (t.kind === 'camp_hub') {
        if (!isStr(t.campId)) r.error(`${tp}.campId`, 'a camp_hub tile needs campId (a hub checkpoint scene)');
        else if (!scenes[t.campId]) r.error(`${tp}.campId`, `unknown scene "${t.campId}"`);
        else if (!scenes[t.campId].isHubCheckpoint) r.error(`${tp}.campId`, `scene "${t.campId}" is not a hub checkpoint`);
      } else if (t.campId !== undefined) r.warn(`${tp}.campId`, 'only used by camp_hub tiles');
      if (t.row === undefined && t.col === undefined) {
        if (b.mode === 'expedition' && t.id !== b.startTileId) r.error(tp, 'an expedition tile needs row and col');
      } else if (!Number.isInteger(t.row) || !Number.isInteger(t.col) || t.row! < 0 || t.col! < 0 || t.row! >= rows || t.col! >= cols) {
        r.error(tp, `needs whole-number row (0-${rows - 1}) and col (0-${cols - 1}) inside the board, or neither`);
      } else {
        const key = `${t.row},${t.col}`;
        if (cells.has(key)) r.error(tp, `overlaps tile "${cells.get(key)}" at row ${t.row}, col ${t.col}`);
        else cells.set(key, String(t.id));
      }
      if ((t as { requires?: unknown }).requires !== undefined) r.warn(`${tp}.requires`, 'no longer used; story order is the order of the tiles array');
    });
    if (!ids.has(b.startTileId)) r.error(`${p}.startTileId`, `unknown tile "${b.startTileId}"`);
    else if (b.tiles.find((t) => t.id === b.startTileId)?.kind !== 'start') r.warn(`${p}.startTileId`, 'the start tile should have kind "start"');
    if (b.tiles.filter((t) => t.kind === 'boss').length > 1) r.warn(`${p}.tiles`, 'more than one boss tile; each is sealed by the same clue count');
    checkOrder(b, ids, cells, rows, cols, p, r);
    if (b.mode === 'campaign' && b.tiles.length < rows * cols && events.length === 0) {
      r.warn(`${p}.tiles`, 'this board has path tiles but the cartridge has no pathEvents; they will be empty ground');
    }
    const rb = b.regionBonus;
    if (rb !== undefined && !isObj(rb)) r.error(`${p}.regionBonus`, 'must be an object');
    boards.push(b);
  });

  checkChains(boards, scenes, r);
  return boards;
}

/**
 * DESIGN §14.7: the tiles array is the story order: the start first, then the story beats, the boss, the camp last.
 * Tiles without row/col are placed by the engine, so the board needs room for them.
 */
function checkOrder(b: TileBoardDefinition, ids: Set<string>, cells: Map<string, string>, rows: number, cols: number, p: string, r: MapReport) {
  if (!ids.has(b.startTileId)) return;
  if (b.tiles[0]?.id !== b.startTileId) r.error(`${p}.tiles`, 'the start tile must be the first tile (the array order is the story order)');
  const loose = b.tiles.filter((t) => t.row === undefined && t.col === undefined && t.kind !== 'camp_hub');
  if (loose.length > rows * cols - cells.size) r.error(`${p}.tiles`, `${loose.length} tiles need a spot but the ${rows} × ${cols} board has no room`);
  b.tiles.forEach((t, i) => {
    if (t.kind === 'camp_hub' && t.row === undefined && i !== b.tiles.length - 1) r.error(`${p}.tiles[${i}]`, 'a camp tile without row/col must be the last tile (it takes the boss\'s cell)');
    if (t.kind === 'camp_hub' && t.row === undefined && !b.tiles.some((x) => x.kind === 'boss')) r.error(`${p}.tiles[${i}]`, 'a camp tile without row/col needs a boss tile to take the cell of');
    if (t.kind === 'boss' && t.row === undefined && i < b.tiles.length - 2 && b.tiles.slice(i + 1).some((x) => x.kind !== 'camp_hub')) r.warn(`${p}.tiles[${i}]`, 'the boss should come after every other story tile');
  });
}

/** DESIGN §12.2: each scene belongs to one tile; chains end at "@map", a chapter start, or an ending. */
function checkChains(boards: TileBoardDefinition[], scenes: Record<string, SceneSpec>, r: MapReport) {
  const all = { tileBoards: boards, scenes };
  const entries = new Map<string, { board: TileBoardDefinition; tile: TileDefinition }>();
  boards.forEach((b, bi) =>
    b.tiles.forEach((t, ti) => {
      const e = entrySceneId(t);
      if (!e || !scenes[e]) return;
      const prev = entries.get(e);
      if (prev) r.error(`tileBoards[${bi}].tiles[${ti}]`, `entry scene "${e}" is already the entry of tile "${prev.tile.id}"`);
      else entries.set(e, { board: b, tile: t });
    }),
  );
  const entrySet = new Set(entries.keys());
  const owner = new Map<string, string>();
  boards.forEach((b, bi) =>
    b.tiles.forEach((t, ti) => {
      const own = entrySceneId(t);
      if (!own || !scenes[own]) return;
      const path = `tileBoards[${bi}].tiles[${ti}]`;
      const chain = ownedScenes(all, t, entrySet);
      let exits = false;
      for (const sid of chain) {
        const key = `${b.id}/${t.id}`;
        const prev = owner.get(sid);
        if (prev && prev !== key) r.error(path, `scene "${sid}" is reachable from two tiles ("${prev}" and "${key}"); split the chains`);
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
            if (hit.board.id === b.id) r.error(path, `scene "${sid}" jumps straight to tile "${hit.tile.id}"; a tile scene must leave with "${MAP_EXIT}"`);
            else if (hit.tile.id !== hit.board.startTileId) r.error(path, `scene "${sid}" enters board "${hit.board.id}" at "${hit.tile.id}"; a chapter must be entered at its start tile`);
          }
        }
      }
      if (!exits) r.warn(path, 'no scene in this tile leads out of it (no "@map", no other tile entry, no ending)');
    }),
  );
}

/** Used by the loader's reachability hint: every entry on the board can open once a tile is finished. */
export function followUpEntries(board: TileBoardDefinition): string[] {
  return board.tiles.flatMap((t) => {
    const e = entrySceneId(t);
    return e ? [e] : [];
  });
}

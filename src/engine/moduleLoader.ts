import type {
  ArchetypePreset,
  CartridgeManifest,
  ChoiceSpec,
  EntityDefinition,
  ItemDefinition,
  OriginDefinition,
  PuppetMotionId,
  RoleDefinition,
  SceneSpec,
  ShieldLayerSpec,
  StickerDefinition,
  StoryCartridge,
  TileArchetype,
  VfxSpec,
  WorldModifierSpec,
  UnchartedKit,
} from '../types/engine';
import { STAT_KEYS } from './diceEngine';
import { sceneOwners } from './mapEngine';
import { followUpEntries, validatePathEvents, validateTileBoards } from './mapValidate';
import { MAP_EXIT } from '../types/engine';

// ───────────── Diagnostics ─────────────

export interface Diagnostic {
  severity: 'error' | 'warning';
  /** Which cartridge file, e.g. "campaign.json". */
  file: string;
  /** Dotted path inside the file, e.g. "scenes.s1.choices[0]". */
  path: string;
  message: string;
}

export interface LoadResult {
  /** Present only when there are no errors. */
  cartridge?: StoryCartridge;
  diagnostics: Diagnostic[];
  errors: Diagnostic[];
  warnings: Diagnostic[];
}

/** The six JSON files of a cartridge, exactly as parsed (SPEC §2.1, DESIGN §7). */
export interface RawCartridgeFiles {
  manifest: unknown;
  ruleset: unknown;
  entities: unknown;
  items: unknown;
  campaign: unknown;
  uncharted: unknown;
  /** Ids of art/audio files found in assets/. When given, referenced ids not in it raise warnings. */
  assetIds?: readonly string[];
}

export const TILE_ARCHETYPES: readonly TileArchetype[] = [
  'hub_start',
  'encounter_trial',
  'puzzle_shrine',
  'treasure_cache',
  'blessing_site',
  'relic_clue',
  'shortcut_portal',
  'guardian_boss',
];

const MOTIONS: readonly PuppetMotionId[] = [
  'idle', 'lunge', 'cast_channel', 'shield_up', 'sneak', 'investigate', 'celebrate', 'stumble',
];
const VFX_PRESETS = ['projectile_arc', 'radial_burst', 'status_float', 'screen_shake'];
const MOODS = ['hostile', 'wary', 'mysterious', 'friendly'];
const ENTITY_KINDS = ['enemy', 'npc', 'hazard', 'lock', 'mystery'];
const ITEM_CATEGORIES = ['weapon', 'gear', 'consumable', 'clue_item'];
const EQUIP_SLOTS = ['main_hand', 'off_hand', 'trinket'];
const HEX = /^#[0-9a-fA-F]{6}$/;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

class Collector {
  list: Diagnostic[] = [];
  constructor(public file = '') {}
  at(file: string) {
    this.file = file;
    return this;
  }
  error(path: string, message: string) {
    this.list.push({ severity: 'error', file: this.file, path, message });
  }
  warn(path: string, message: string) {
    this.list.push({ severity: 'warning', file: this.file, path, message });
  }
}

// ───────────── Loading and validation ─────────────

/**
 * Builds a StoryCartridge from raw JSON and validates every cross-reference (SPEC §2.2, §6.4).
 * Problems that would break play are errors (no cartridge is returned); missing optional pieces
 * are filled with safe placeholders and reported as warnings.
 */
export function loadCartridge(input: RawCartridgeFiles): LoadResult {
  const raw: RawCartridgeFiles = structuredClone(input); // never mutate the caller's data
  const d = new Collector();
  const assets = raw.assetIds ? new Set(raw.assetIds) : null;
  const checkAsset = (file: string, path: string, id: unknown) => {
    if (assets && isStr(id) && !assets.has(id)) d.at(file).warn(path, `asset "${id}" not found; a placeholder will be shown`);
  };

  // ── manifest.json ──
  d.at('manifest.json');
  const m = isObj(raw.manifest) ? raw.manifest : (d.error('', 'must be an object'), {} as Obj);
  for (const k of ['id', 'version', 'title', 'genreTag'] as const) if (!isStr(m[k])) d.error(k, 'required string');
  if (m.shortTitle !== undefined && !isStr(m.shortTitle)) d.error('shortTitle', 'must be a string');
  const theme = isObj(m.theme) ? m.theme : (d.error('theme', 'required object'), {} as Obj);
  for (const k of ['originLabel', 'roleLabel', 'vitalityLabel', 'focusPoolLabel', 'supplyLabel', 'hubLabel']) {
    if (!isStr(theme[k])) d.error(`theme.${k}`, 'required string');
  }
  for (const k of ['accentColorHex', 'secondaryColorHex', 'parchmentTintHex']) {
    if (typeof theme[k] !== 'string' || !HEX.test(theme[k] as string)) d.error(`theme.${k}`, 'must be a #rrggbb color');
  }
  const stats = isObj(m.stats) ? m.stats : (d.error('stats', 'required object with all six stat keys'), {} as Obj);
  for (const key of STAT_KEYS) {
    const s = stats[key];
    if (!isObj(s)) {
      d.error(`stats.${key}`, 'missing stat definition');
      continue;
    }
    if (s.key !== key) d.error(`stats.${key}.key`, `must equal "${key}"`);
    for (const f of ['label', 'shortCode', 'iconId']) if (!isStr(s[f])) d.error(`stats.${key}.${f}`, 'required string');
    if (typeof s.colorHex !== 'string' || !HEX.test(s.colorHex)) d.error(`stats.${key}.colorHex`, 'must be a #rrggbb color');
  }
  for (const k of Object.keys(stats)) if (!(STAT_KEYS as readonly string[]).includes(k)) d.error(`stats.${k}`, 'not a universal stat key');
  checkAsset('manifest.json', 'coverImageId', m.coverImageId);
  const manifest = m as unknown as CartridgeManifest;
  manifest.ageRecommendation = isStr(m.ageRecommendation) ? m.ageRecommendation : '7+';
  manifest.description = isStr(m.description) ? m.description : '';
  manifest.coverImageId = isStr(m.coverImageId) ? m.coverImageId : '';

  // ── ruleset.json ──
  d.at('ruleset.json');
  const rs = isObj(raw.ruleset) ? raw.ruleset : (d.error('', 'must be an object'), {} as Obj);
  const origins = arr(d, rs.origins, 'origins', true) as OriginDefinition[];
  const roles = arr(d, rs.roles, 'roles', true) as RoleDefinition[];
  const presets = arr(d, rs.presets, 'presets', false) as ArchetypePreset[];
  const namePool = strArr(d, rs.namePool, 'namePool');
  const quirkPool = strArr(d, rs.quirkPool, 'quirkPool');
  const originIds = uniqueIds(d, origins, 'origins');
  const roleIds = uniqueIds(d, roles, 'roles');
  uniqueIds(d, presets, 'presets');
  origins.forEach((o, i) => {
    const p = `origins[${i}]`;
    for (const f of ['name', 'summary', 'iconId']) if (!isStr(o[f as keyof OriginDefinition])) d.error(`${p}.${f}`, 'required string');
    o.statAdjustments = isObj(o.statAdjustments) ? o.statAdjustments : {};
    for (const [k, v] of Object.entries(o.statAdjustments)) {
      if (!(STAT_KEYS as readonly string[]).includes(k)) d.error(`${p}.statAdjustments.${k}`, 'not a universal stat key');
      else if (!isNum(v)) d.error(`${p}.statAdjustments.${k}`, 'must be a number');
    }
    o.grantedTags = Array.isArray(o.grantedTags) ? o.grantedTags : [];
    checkAsset('ruleset.json', `${p}.iconId`, o.iconId);
  });
  roles.forEach((r, i) => {
    const p = `roles[${i}]`;
    for (const f of ['name', 'summary', 'iconId']) if (!isStr(r[f as keyof RoleDefinition])) d.error(`${p}.${f}`, 'required string');
    const rec = isObj(r.recommendedStats) ? r.recommendedStats : (d.error(`${p}.recommendedStats`, 'required object'), {} as Obj);
    for (const k of STAT_KEYS) if (!isNum(rec[k])) d.error(`${p}.recommendedStats.${k}`, 'required number');
    if (!isNum(r.baseVitality) || r.baseVitality < 1) d.error(`${p}.baseVitality`, 'must be a number ≥ 1');
    if (r.baseFocusPool === undefined) r.baseFocusPool = 2; // DESIGN §4 default
    else if (!isNum(r.baseFocusPool) || r.baseFocusPool < 0) d.error(`${p}.baseFocusPool`, 'must be a number ≥ 0');
    r.grantedTags = Array.isArray(r.grantedTags) ? r.grantedTags : [];
    if (!MOTIONS.includes(r.defaultMotion)) {
      d.warn(`${p}.defaultMotion`, 'unknown motion; using "idle"');
      r.defaultMotion = 'idle';
    }
    checkAsset('ruleset.json', `${p}.iconId`, r.iconId);
  });
  presets.forEach((pr, i) => {
    const p = `presets[${i}]`;
    if (!isStr(pr.name)) d.error(`${p}.name`, 'required string');
    if (!originIds.has(pr.originId)) d.error(`${p}.originId`, `unknown origin "${pr.originId}"`);
    if (!roleIds.has(pr.roleId)) d.error(`${p}.roleId`, `unknown role "${pr.roleId}"`);
    pr.bonusAllocated = isObj(pr.bonusAllocated) ? pr.bonusAllocated : {};
    let total = 0;
    for (const [k, v] of Object.entries(pr.bonusAllocated)) {
      if (!(STAT_KEYS as readonly string[]).includes(k)) d.error(`${p}.bonusAllocated.${k}`, 'not a universal stat key');
      else if (!isNum(v) || v < 0) d.error(`${p}.bonusAllocated.${k}`, 'must be a number ≥ 0');
      else total += v;
    }
    if (total > 5) d.error(`${p}.bonusAllocated`, 'more than 5 bonus points');
    if (!isObj(pr.visuals)) {
      d.warn(`${p}.visuals`, 'missing; using cartridge theme colors');
      pr.visuals = {
        primaryColorHex: String(theme.accentColorHex ?? '#888888'),
        secondaryColorHex: String(theme.secondaryColorHex ?? '#444444'),
        crestId: '',
      };
    }
    pr.quirk = typeof pr.quirk === 'string' ? pr.quirk : '';
  });
  if (namePool.length === 0) d.warn('namePool', 'empty; the Random Name button will use "Hero"');

  // ── items.json ──
  d.at('items.json');
  const it = isObj(raw.items) ? raw.items : (d.error('', 'must be an object with items and stickers'), {} as Obj);
  const items = arr(d, it.items, 'items', false) as ItemDefinition[];
  const stickers = arr(d, it.stickers, 'stickers', false) as StickerDefinition[];
  const itemIds = uniqueIds(d, items, 'items');
  const stickerIds = uniqueIds(d, stickers, 'stickers');
  const clueIds = new Set(items.filter((x) => x.category === 'clue_item').map((x) => x.id));
  items.forEach((x, i) => {
    const p = `items[${i}]`;
    if (!isStr(x.name)) d.error(`${p}.name`, 'required string');
    if (!ITEM_CATEGORIES.includes(x.category)) d.error(`${p}.category`, `must be one of ${ITEM_CATEGORIES.join(', ')}`);
    if (x.equipSlot !== undefined && !EQUIP_SLOTS.includes(x.equipSlot)) d.error(`${p}.equipSlot`, 'invalid slot');
    x.description = typeof x.description === 'string' ? x.description : '';
    x.advantageTags = Array.isArray(x.advantageTags) ? x.advantageTags : undefined;
    for (const k of Object.keys(x.statBonuses ?? {})) {
      if (!(STAT_KEYS as readonly string[]).includes(k)) d.error(`${p}.statBonuses.${k}`, 'not a universal stat key');
    }
    checkAsset('items.json', `${p}.iconId`, x.iconId);
  });
  stickers.forEach((s, i) => {
    if (!isStr(s.title)) d.error(`stickers[${i}].title`, 'required string');
    s.description = typeof s.description === 'string' ? s.description : '';
    checkAsset('items.json', `stickers[${i}].iconId`, s.iconId);
  });

  // ── entities.json ──
  d.at('entities.json');
  const entities = arr(d, raw.entities, '', true) as EntityDefinition[];
  const entityById = new Map<string, EntityDefinition>();
  uniqueIds(d, entities, '').forEach((id) => entityById.set(id, entities.find((e) => e.id === id)!));
  entities.forEach((e, i) => {
    const p = `[${i}]`;
    if (!isStr(e.name)) d.error(`${p}.name`, 'required string');
    if (!ENTITY_KINDS.includes(e.kind)) d.error(`${p}.kind`, `must be one of ${ENTITY_KINDS.join(', ')}`);
    if (!isNum(e.maxVitality) || e.maxVitality < 1) d.error(`${p}.maxVitality`, 'must be a number ≥ 1');
    if (!MOODS.includes(e.mood)) d.error(`${p}.mood`, `must be one of ${MOODS.join(', ')}`);
    e.description = typeof e.description === 'string' ? e.description : '';
    checkAsset('entities.json', `${p}.visualId`, e.visualId);
    if (e.shieldLayers !== undefined) checkShieldLayers(d, e.shieldLayers, `${p}.shieldLayers`, false);
  });

  // ── uncharted.json ──
  d.at('uncharted.json');
  const un = isObj(raw.uncharted) ? raw.uncharted : (d.warn('', 'missing; Uncharted mode will use defaults'), {} as Obj);
  const cfg = isObj(un.config) ? un.config : {};
  const worldModifiers = arr(d, un.worldModifiers, 'worldModifiers', false) as WorldModifierSpec[];
  uniqueIds(d, worldModifiers, 'worldModifiers');
  worldModifiers.forEach((w, i) => {
    for (const k of Object.keys(w.statAdjustments ?? {})) {
      if (!(STAT_KEYS as readonly string[]).includes(k)) d.error(`worldModifiers[${i}].statAdjustments.${k}`, 'not a universal stat key');
    }
    for (const k of w.advantageStats ?? []) {
      if (!(STAT_KEYS as readonly string[]).includes(k)) d.error(`worldModifiers[${i}].advantageStats`, `"${k}" is not a universal stat key`);
    }
  });
  const prose = isObj(cfg.proseFragments) ? cfg.proseFragments : {};
  const details = (isObj(prose.encounterDetails) ? prose.encounterDetails : {}) as Obj;
  const encounterDetails = {} as Record<TileArchetype, string[]>;
  for (const a of TILE_ARCHETYPES) encounterDetails[a] = Array.isArray(details[a]) ? (details[a] as string[]) : [];
  const unchartedConfig: StoryCartridge['unchartedConfig'] = {
    rows: isNum(cfg.rows) ? cfg.rows : 4,
    cols: isNum(cfg.cols) ? cfg.cols : 6,
    relicsRequired: isNum(cfg.relicsRequired) ? cfg.relicsRequired : 2,
    startingSupply: isNum(cfg.startingSupply) ? cfg.startingSupply : 10,
    maxSupply: isNum(cfg.maxSupply) ? cfg.maxSupply : 10,
    regions: Array.isArray(cfg.regions) ? (cfg.regions as StoryCartridge['unchartedConfig']['regions']) : [],
    proseFragments: { encounterDetails, cues: Array.isArray(prose.cues) ? (prose.cues as string[]) : [] },
  };

  const unchartedKit = parseKit(d, cfg.kit, { entities: raw.entities, items: raw.items, stats: STAT_KEYS });

  // ── campaign.json ──
  d.at('campaign.json');
  const camp = isObj(raw.campaign) ? raw.campaign : (d.error('', 'must be an object with chapters and scenes'), {} as Obj);
  const chapters = arr(d, camp.chapters, 'chapters', true) as StoryCartridge['chapters'];
  const sceneList = (Array.isArray(camp.scenes) ? camp.scenes : isObj(camp.scenes) ? Object.values(camp.scenes) : []) as SceneSpec[];
  if (!Array.isArray(camp.scenes) && !isObj(camp.scenes)) d.error('scenes', 'required (array or object keyed by id)');
  const sceneIds = uniqueIds(d, sceneList, 'scenes');
  uniqueIds(d, chapters, 'chapters');
  if (chapters.length === 0) d.error('chapters', 'needs at least one chapter');
  const chapterIds = new Set(chapters.map((c) => c.id));
  chapters.forEach((c, i) => {
    if (!isStr(c.title)) d.error(`chapters[${i}].title`, 'required string');
    if (!Array.isArray(c.sceneIds) || c.sceneIds.length === 0) d.error(`chapters[${i}].sceneIds`, 'must list at least one scene');
    else
      for (const sid of c.sceneIds) {
        if (!sceneIds.has(sid)) d.error(`chapters[${i}].sceneIds`, `unknown scene "${sid}"`);
      }
  });
  const scenes: Record<string, SceneSpec> = {};
  const fallbackColor = typeof theme.accentColorHex === 'string' ? theme.accentColorHex : '#888888';
  sceneList.forEach((s) => {
    const p = `scenes.${s.id}`;
    if (!isStr(s.title)) d.error(`${p}.title`, 'required string');
    if (!chapterIds.has(s.chapterId)) d.error(`${p}.chapterId`, `unknown chapter "${s.chapterId}"`);
    else if (!chapters.find((c) => c.id === s.chapterId)?.sceneIds?.includes(s.id)) d.warn(`${p}.chapterId`, 'scene is not listed in its chapter');
    checkAsset('campaign.json', `${p}.backdropId`, s.backdropId);
    if (!Array.isArray(s.proseParagraphs)) {
      d.warn(`${p}.proseParagraphs`, 'missing; using an empty list');
      s.proseParagraphs = [];
    }
    s.cues = Array.isArray(s.cues) ? s.cues : [];
    s.hotspots = Array.isArray(s.hotspots) ? s.hotspots : [];
    s.choices = Array.isArray(s.choices) ? s.choices : [];
    s.hotspots.forEach((h, i) => {
      if (!isNum(h.xPercent) || !isNum(h.yPercent) || h.xPercent < 0 || h.xPercent > 100 || h.yPercent < 0 || h.yPercent > 100) {
        d.error(`${p}.hotspots[${i}]`, 'xPercent and yPercent must be numbers from 0 to 100');
      }
      normalizeMotionVfx(d, h as { motion: PuppetMotionId; vfx: VfxSpec }, `${p}.hotspots[${i}]`, fallbackColor);
    });
    if (s.clueMystery !== undefined) {
      const cm = s.clueMystery;
      if (!isNum(cm.cluesNeeded) || cm.cluesNeeded < 1) d.error(`${p}.clueMystery.cluesNeeded`, 'must be a number ≥ 1');
      else if (cm.cluesNeeded > clueIds.size) d.error(`${p}.clueMystery.cluesNeeded`, `needs ${cm.cluesNeeded} clues but the cartridge only has ${clueIds.size} clue items`);
      cm.discoveredClueIds = Array.isArray(cm.discoveredClueIds) ? cm.discoveredClueIds : [];
      for (const id of cm.discoveredClueIds) if (!clueIds.has(id)) d.error(`${p}.clueMystery.discoveredClueIds`, `"${id}" is not a clue_item`);
    }
    for (const id of s.grantsItemIds ?? []) if (!itemIds.has(id)) d.error(`${p}.grantsItemIds`, `unknown item "${id}"`);
    for (const id of s.grantsStickerIds ?? []) if (!stickerIds.has(id)) d.error(`${p}.grantsStickerIds`, `unknown sticker "${id}"`);

    // Encounter: DESIGN §7 — numbers come from entities.json.
    if (s.targetEntity !== undefined) {
      const ref = (s.targetEntity as { id?: string }).id;
      const ent = ref ? entityById.get(ref) : undefined;
      if (!ent) d.error(`${p}.targetEntity.id`, `unknown entity "${ref}"`);
      else {
        s.targetEntity = {
          id: ent.id, name: ent.name, visualId: ent.visualId,
          vitality: ent.maxVitality, maxVitality: ent.maxVitality, mood: ent.mood,
        };
        if (!s.shieldLayers && ent.shieldLayers?.length) {
          s.shieldLayers = ent.shieldLayers.map((l) => ({ ...l, hp: l.maxHp, isBroken: false }));
        }
      }
    }
    if (s.shieldLayers) checkShieldLayers(d, s.shieldLayers, `${p}.shieldLayers`, true);
    const layerIds = new Set((s.shieldLayers ?? []).map((l) => l.id));

    uniqueIds(d, s.choices, `${p}.choices`);
    s.choices.forEach((c, i) => {
      const cp = `${p}.choices[${i}]`;
      if (!isStr(c.label)) d.error(`${cp}.label`, 'required string');
      if (c.successNextSceneId !== MAP_EXIT && !sceneIds.has(c.successNextSceneId)) d.error(`${cp}.successNextSceneId`, `unknown scene "${c.successNextSceneId}"`);
      if (c.failNextSceneId !== undefined && c.failNextSceneId !== MAP_EXIT && !sceneIds.has(c.failNextSceneId)) d.error(`${cp}.failNextSceneId`, `unknown scene "${c.failNextSceneId}"`);
      if (c.stat !== undefined) {
        if (!(STAT_KEYS as readonly string[]).includes(c.stat)) d.error(`${cp}.stat`, `"${c.stat}" is not a universal stat key`);
        if (!isNum(c.dc)) d.error(`${cp}.dc`, 'a check needs a numeric dc (suggested 8, 11 or 14)');
      } else if (c.dc !== undefined) d.warn(`${cp}.dc`, 'dc is ignored without a stat');
      if (c.tags !== undefined && (!Array.isArray(c.tags) || c.tags.some((x) => typeof x !== 'string'))) d.error(`${cp}.tags`, 'must be an array of strings');
      if (c.grantsClueId !== undefined && !clueIds.has(c.grantsClueId)) d.error(`${cp}.grantsClueId`, `"${c.grantsClueId}" is not a clue_item in items.json`);
      if (c.requiresClues && !s.clueMystery) d.error(`${cp}.requiresClues`, 'only valid in a scene with clueMystery');
      if (c.damage !== undefined && (!isNum(c.damage) || c.damage < 0)) d.error(`${cp}.damage`, 'must be a number ≥ 0');
      if (c.breaksShieldLayerId !== undefined && !layerIds.has(c.breaksShieldLayerId)) {
        d.error(`${cp}.breaksShieldLayerId`, `scene has no shield layer "${c.breaksShieldLayerId}"`);
      }
      normalizeMotionVfx(d, c as ChoiceSpec, cp, fallbackColor);
    });
    scenes[s.id] = s;
  });

  // ── campfire intros (DESIGN §7) ──
  d.at('campaign.json');
  const campIntros = parseCampIntros(d, camp.campIntros, chapterIds);

  // ── tile boards and path events (DESIGN §14) ──
  d.at('campaign.json');
  const report = {
    error: (path: string, message: string) => d.at('campaign.json').error(path, message),
    warn: (path: string, message: string) => d.at('campaign.json').warn(path, message),
    asset: (path: string, id: unknown) => checkAsset('campaign.json', path, id),
  };
  const pathEvents = validatePathEvents(camp.pathEvents, items, report);
  const tileBoards = validateTileBoards(camp.tileBoards, scenes, pathEvents, report);
  const boardIds = new Set(tileBoards.map((b) => b.id));
  const chapterTileBoards: Record<string, string> = {};
  chapters.forEach((c, i) => {
    const id = (c as { tileBoardId?: unknown }).tileBoardId;
    if (id === undefined) return;
    if (typeof id !== 'string' || !boardIds.has(id)) d.error(`chapters[${i}].tileBoardId`, `unknown tile board "${String(id)}"`);
    else chapterTileBoards[c.id] = id;
  });
  const owners = sceneOwners({ tileBoards, scenes });
  for (const [cid, bid] of Object.entries(chapterTileBoards)) {
    const ch = chapters.find((c) => c.id === cid)!;
    for (const sid of ch.sceneIds) if (scenes[sid] && !owners.has(sid)) d.warn(`chapters.${cid}.sceneIds`, `scene "${sid}" is not on tile board "${bid}", so the board can never show it`);
  }

  // Reachability hint: scenes nobody links to. A finished tile also opens the other tiles of its board.
  const start = chapters[0]?.sceneIds?.[0];
  if (start && scenes[start]) {
    const seen = new Set<string>();
    const stack = [start];
    while (stack.length) {
      const id = stack.pop()!;
      if (seen.has(id) || !scenes[id]) continue;
      seen.add(id);
      for (const c of scenes[id].choices) stack.push(c.successNextSceneId, ...(c.failNextSceneId ? [c.failNextSceneId] : []));
      const own = owners.get(id);
      const board = own && tileBoards.find((b) => b.id === own.boardId);
      if (board) stack.push(...followUpEntries(board));
    }
    for (const sid of Object.keys(scenes)) if (!seen.has(sid)) d.at('campaign.json').warn(`scenes.${sid}`, 'cannot be reached from the first scene');
  }

  const errors = d.list.filter((x) => x.severity === 'error');
  const warnings = d.list.filter((x) => x.severity === 'warning');
  if (errors.length) return { diagnostics: d.list, errors, warnings };

  const cartridge: StoryCartridge = {
    manifest,
    origins,
    roles,
    items,
    stickers,
    worldModifiers,
    chapters,
    tileBoards,
    chapterTileBoards,
    pathEvents,
    ...(campIntros ? { campIntros } : {}),
    scenes,
    unchartedConfig,
    ...(unchartedKit ? { unchartedKit } : {}),
    entities,
    presets,
    namePool,
    quirkPool,
    ...(typeof rs.windedAfterActions === 'number' && rs.windedAfterActions >= 1 ? { windedAfterActions: Math.floor(rs.windedAfterActions) } : {}),
  };
  return { cartridge, diagnostics: d.list, errors, warnings };
}

/** First scene of the first chapter. */
export function startSceneId(cartridge: StoryCartridge): string {
  return cartridge.chapters[0].sceneIds[0];
}

// ───────────── helpers ─────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function arr(d: Collector, v: unknown, path: string, required: boolean): any[] {
  if (Array.isArray(v)) return v.filter((x) => isObj(x));
  if (v === undefined && !required) return [];
  d.error(path, 'must be an array');
  return [];
}

function strArr(d: Collector, v: unknown, path: string): string[] {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) {
    d.error(path, 'must be an array of strings');
    return [];
  }
  return v as string[];
}

function uniqueIds(d: Collector, list: readonly { id?: unknown }[], path: string): Set<string> {
  const seen = new Set<string>();
  list.forEach((x, i) => {
    const p = path ? `${path}[${i}]` : `[${i}]`;
    if (!isStr(x.id)) d.error(`${p}.id`, 'required string');
    else if (seen.has(x.id)) d.error(`${p}.id`, `duplicate id "${x.id}"`);
    else seen.add(x.id);
  });
  return seen;
}

function checkShieldLayers(
  d: Collector,
  layers: readonly Pick<ShieldLayerSpec, 'id' | 'name' | 'counterStats' | 'counterTags' | 'maxHp'>[],
  path: string,
  full: boolean,
) {
  if (!Array.isArray(layers)) return void d.error(path, 'must be an array');
  uniqueIds(d, layers, path);
  layers.forEach((l, i) => {
    const p = `${path}[${i}]`;
    if (!isStr(l.name)) d.error(`${p}.name`, 'required string');
    if (!isNum(l.maxHp) || l.maxHp < 1) d.error(`${p}.maxHp`, 'must be a number ≥ 1');
    const stats = Array.isArray(l.counterStats) ? l.counterStats : [];
    if (stats.length === 0 && !(l.counterTags?.length)) d.error(p, 'needs at least one counterStats entry or counterTags entry, or nothing can break it');
    for (const s of stats) if (!(STAT_KEYS as readonly string[]).includes(s)) d.error(`${p}.counterStats`, `"${s}" is not a universal stat key`);
    if (full) {
      const f = l as ShieldLayerSpec;
      if (f.hp === undefined) f.hp = f.maxHp;
      f.isBroken = false;
    }
  });
}

function normalizeMotionVfx(d: Collector, x: { motion: PuppetMotionId; vfx: VfxSpec }, path: string, fallbackColor: string) {
  if (!MOTIONS.includes(x.motion)) {
    d.warn(`${path}.motion`, `missing or unknown; using "idle"`);
    x.motion = 'idle';
  }
  if (!isObj(x.vfx) || !VFX_PRESETS.includes((x.vfx as VfxSpec).preset)) {
    d.warn(`${path}.vfx`, 'missing or unknown; using a plain radial_burst');
    x.vfx = { preset: 'radial_burst', colorHex: fallbackColor };
  }
}

// ───────────── Asset fallback helpers (SPEC §6.4) ─────────────

export type ResolvedAsset =
  | { kind: 'image'; url: string }
  | { kind: 'placeholder'; label: string; colorHex: string };

/** Stable pastel color from an id, so the same missing asset always gets the same placeholder. */
export function placeholderColor(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return `hsl(${h % 360} 45% 55%)`;
}

export interface AssetResolver {
  image(id: string | undefined): ResolvedAsset;
  /** URL of an audio cue, or null (callers silently skip null). */
  audio(id: string | undefined): string | null;
}

/** `urls` maps asset ids to URLs (built by the app from the cartridge's assets/ folder). */
export function createAssetResolver(
  urls: Readonly<Record<string, string>>,
  onMissing?: (id: string) => void,
): AssetResolver {
  const warned = new Set<string>();
  const note = (id: string) => {
    if (!warned.has(id)) {
      warned.add(id);
      onMissing?.(id);
    }
  };
  return {
    image(id) {
      if (id && urls[id]) return { kind: 'image', url: urls[id] };
      if (id) note(id);
      return { kind: 'placeholder', label: id ?? '?', colorHex: placeholderColor(id ?? '?') };
    },
    audio(id) {
      if (id && urls[id]) return urls[id];
      if (id) note(id);
      return null;
    },
  };
}

// ───────────── Registry (SPEC §2.2 discovery) ─────────────

export interface CartridgeSummary {
  id: string;
  title: string;
  /** Manifest `shortTitle` (DESIGN §7), else `title`. */
  shortTitle: string;
  genreTag: string;
  description: string;
  ageRecommendation: string;
  /** Manifest `coverImageId` (asset id); empty when absent. */
  coverImageId: string;
  version: string;
  /** Theme colours for the title screen; fall back to neutral greys when the manifest is broken. */
  accentColorHex: string;
  secondaryColorHex: string;
  parchmentTintHex: string;
  ok: boolean;
  diagnostics: Diagnostic[];
}

/** Holds every discovered cartridge. A broken cartridge is listed with its diagnostics and never crashes the app. */
export class CartridgeRegistry {
  private entries = new Map<string, { key: string; raw: RawCartridgeFiles; result: LoadResult }>();

  /** `key` is the cartridge folder name; it is used when the manifest is too broken to have an id. */
  register(key: string, raw: RawCartridgeFiles): LoadResult {
    const result = loadCartridge(raw);
    this.entries.set(result.cartridge?.manifest.id ?? key, { key, raw, result });
    return result;
  }

  list(): CartridgeSummary[] {
    return [...this.entries.entries()].map(([id, e]) => {
      const man = (isObj(e.raw.manifest) ? e.raw.manifest : {}) as Obj;
      const theme = (isObj(man.theme) ? man.theme : {}) as Obj;
      return {
        version: isStr(man.version) ? man.version : '',
        accentColorHex: isStr(theme.accentColorHex) ? theme.accentColorHex : '#8a8aa0',
        secondaryColorHex: isStr(theme.secondaryColorHex) ? theme.secondaryColorHex : '#4a4a6a',
        parchmentTintHex: isStr(theme.parchmentTintHex) ? theme.parchmentTintHex : '#2e2e45',
        id,
        title: isStr(man.title) ? man.title : e.key,
        shortTitle: isStr(man.shortTitle) && man.shortTitle.trim() ? man.shortTitle : isStr(man.title) ? man.title : e.key,
        genreTag: isStr(man.genreTag) ? man.genreTag : '',
        description: isStr(man.description) ? man.description : '',
        ageRecommendation: isStr(man.ageRecommendation) ? man.ageRecommendation : '',
        coverImageId: isStr(man.coverImageId) ? man.coverImageId : '',
        ok: !!e.result.cartridge,
        diagnostics: e.result.diagnostics,
      };
    });
  }

  /** The loaded cartridge, or undefined if unknown or invalid. Never mutates other cartridges. */
  get(id: string): StoryCartridge | undefined {
    return this.entries.get(id)?.result.cartridge;
  }

  diagnostics(id: string): Diagnostic[] {
    return this.entries.get(id)?.result.diagnostics ?? [];
  }
}


// ───────────── Uncharted kit (DESIGN §13.2) ─────────────

/** Validates uncharted.json `config.kit`. Returns undefined (no Uncharted mode) when the kit is absent or broken. */
function parseKit(d: Collector, rawKit: unknown, ctx: { entities: unknown; items: unknown; stats: readonly string[] }): UnchartedKit | undefined {
  d.at('uncharted.json');
  if (rawKit === undefined) return undefined;
  if (!isObj(rawKit)) return void d.error('config.kit', 'must be an object');
  const k = rawKit;
  const before = d.list.length;
  const entities = new Map(
    (isObj(ctx.entities) ? (ctx.entities.entities as unknown[]) ?? [] : Array.isArray(ctx.entities) ? ctx.entities : [])
      .filter(isObj).map((e) => [e.id as string, e as unknown as EntityDefinition]),
  );
  const itemList = (isObj(ctx.items) && Array.isArray(ctx.items.items) ? ctx.items.items : []).filter(isObj);
  const items = new Map(itemList.map((i) => [i.id as string, i]));
  if (!isStr(k.backdropId)) d.error('config.kit.backdropId', 'required string');
  const hub = isObj(k.hub) ? k.hub : (d.error('config.kit.hub', 'required object { title, prose[], leaveLabel }'), {} as Obj);
  if (!isStr(hub.title)) d.error('config.kit.hub.title', 'required string');
  if (!isStr(hub.leaveLabel)) d.error('config.kit.hub.leaveLabel', 'required string');
  if (!Array.isArray(hub.prose) || hub.prose.some((x) => typeof x !== 'string')) d.error('config.kit.hub.prose', 'must be an array of strings');
  for (const f of ['takeLabel', 'restLabel']) if (!isStr(k[f])) d.error(`config.kit.${f}`, 'required string');
  const actions = isObj(k.actions) ? k.actions : (d.error('config.kit.actions', 'required object: one verb per stat'), {} as Obj);
  for (const [stat, a] of Object.entries(actions)) {
    if (!ctx.stats.includes(stat)) d.error(`config.kit.actions.${stat}`, 'not a universal stat key');
    else if (!isObj(a) || !isStr(a.label) || !isStr(a.motion) || !isObj(a.vfx)) d.error(`config.kit.actions.${stat}`, 'needs label, motion and vfx');
    else {
      if (!MOTIONS.includes(a.motion as PuppetMotionId)) d.error(`config.kit.actions.${stat}.motion`, `unknown motion "${a.motion}"`);
      if (!VFX_PRESETS.includes((a.vfx as Obj).preset as string)) d.error(`config.kit.actions.${stat}.vfx.preset`, 'unknown vfx preset');
    }
  }
  if (Object.keys(actions).length < 3) d.error('config.kit.actions', 'give at least 3 stats an action (puzzles offer 3)');
  const idList = (field: string): string[] => {
    const v = k[field];
    if (!Array.isArray(v) || v.length === 0 || v.some((x) => typeof x !== 'string')) {
      d.error(`config.kit.${field}`, 'must be a non-empty array of ids');
      return [];
    }
    return v as string[];
  };
  const checkFight = (ids: string[], field: string, layers: number | null) => {
    ids.forEach((id, i) => {
      const e = entities.get(id);
      if (!e) return d.error(`config.kit.${field}[${i}]`, `unknown entity "${id}"`);
      const ls = e.shieldLayers ?? [];
      if (layers !== null && ls.length !== layers) d.error(`config.kit.${field}[${i}]`, `"${id}" must have exactly ${layers} shield layers`);
      for (const l of ls) {
        if (!l.counterStats.some((s) => isObj(actions[s]))) d.error(`config.kit.${field}[${i}]`, `shield layer "${l.id}" of "${id}" cannot be countered: add an action for one of ${l.counterStats.join(', ')}`);
      }
    });
  };
  checkFight(idList('encounterEntityIds'), 'encounterEntityIds', null);
  checkFight(idList('bossEntityIds'), 'bossEntityIds', 2);
  idList('treasureItemIds').forEach((id, i) => {
    const it = items.get(id);
    if (!it) d.error(`config.kit.treasureItemIds[${i}]`, `unknown item "${id}"`);
    else if (it.category === 'clue_item') d.error(`config.kit.treasureItemIds[${i}]`, 'clue items cannot be treasure');
  });
  const titles = isObj(k.titles) ? k.titles : {};
  for (const [a, v] of Object.entries(titles)) {
    if (!(TILE_ARCHETYPES as readonly string[]).includes(a)) d.error(`config.kit.titles.${a}`, 'unknown tile archetype');
    else if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) d.error(`config.kit.titles.${a}`, 'must be an array of strings');
  }
  if (k.victoryStickerId !== undefined) {
    const st = isObj(ctx.items) && Array.isArray(ctx.items.stickers) ? ctx.items.stickers.filter(isObj) : [];
    if (!st.some((s) => s.id === k.victoryStickerId)) d.error('config.kit.victoryStickerId', `unknown sticker "${String(k.victoryStickerId)}"`);
  }
  if (d.list.length > before && d.list.slice(before).some((x) => x.severity === 'error')) return undefined;
  return k as unknown as UnchartedKit;
}

const CUE_TYPES = ['tone', 'action_prompt', 'sound_effect'];

/** campaign.json `campIntros`: `{ [chapterId]: { proseParagraphs: string[], cues?: StoryCue[] } }`. Unknown chapter or bad shape is an error. */
function parseCampIntros(d: { error(path: string, message: string): void }, raw: unknown, chapterIds: Set<string>): StoryCartridge['campIntros'] | undefined {
  if (raw === undefined) return undefined;
  if (!isObj(raw)) return d.error('campIntros', 'must be an object keyed by chapter id'), undefined;
  const out: NonNullable<StoryCartridge['campIntros']> = {};
  for (const [cid, v] of Object.entries(raw)) {
    const p = `campIntros.${cid}`;
    if (!chapterIds.has(cid)) { d.error(p, `unknown chapter "${cid}"`); continue; }
    if (!isObj(v)) { d.error(p, 'must be an object with proseParagraphs'); continue; }
    const paras = v.proseParagraphs;
    if (!Array.isArray(paras) || paras.length === 0 || !paras.every((x) => isStr(x))) { d.error(`${p}.proseParagraphs`, 'must be a non-empty array of strings'); continue; }
    let cues: { type: 'tone' | 'action_prompt' | 'sound_effect'; text: string }[] | undefined;
    if (v.cues !== undefined) {
      if (!Array.isArray(v.cues) || !v.cues.every((c) => isObj(c) && CUE_TYPES.includes(c.type as string) && isStr(c.text))) { d.error(`${p}.cues`, 'must be an array of { type: tone | action_prompt | sound_effect, text }'); continue; }
      cues = v.cues as typeof cues;
    }
    out[cid] = { proseParagraphs: paras as string[], ...(cues ? { cues } : {}) };
  }
  return out;
}

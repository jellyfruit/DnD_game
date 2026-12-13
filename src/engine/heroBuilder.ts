import type {
  ArchetypePreset,
  HeroInstance,
  OriginDefinition,
  RoleDefinition,
  StatBlock,
  StoryCartridge,
  UniversalStatKey,
  MathAssistMode,
} from '../types/engine';
import { STAT_KEYS } from './diceEngine';
import { pick, shuffle, type Rng } from './rng';

export const BONUS_POINTS = 5;
export const STAT_CAP = 18;
export const BASELINE_MIN = 8;
export const BASELINE_MAX = 15;
export const PARTY_MIN = 1;
export const PARTY_MAX = 4;
export const MAX_COMPANIONS = 2;

export function emptyStatBlock(): StatBlock {
  return { might: 0, agility: 0, grit: 0, logic: 0, sense: 0, charm: 0 };
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** Role's recommended stats plus the origin's adjustments, clamped to 8–15 (SPEC §3.3). */
export function baselineStats(origin: OriginDefinition, role: RoleDefinition): StatBlock {
  const out = emptyStatBlock();
  for (const key of STAT_KEYS) {
    out[key] = clamp(role.recommendedStats[key] + (origin.statAdjustments[key] ?? 0), BASELINE_MIN, BASELINE_MAX);
  }
  return out;
}

export function bonusPointsUsed(bonus: Partial<StatBlock>): number {
  return STAT_KEYS.reduce((s, k) => s + (bonus[k] ?? 0), 0);
}

export function bonusPointsLeft(bonus: Partial<StatBlock>): number {
  return BONUS_POINTS - bonusPointsUsed(bonus);
}

/** True if one more point can go on `stat`: points left and the stat stays at or below 18. */
export function canAddBonus(baseline: StatBlock, bonus: Partial<StatBlock>, stat: UniversalStatKey): boolean {
  return bonusPointsLeft(bonus) > 0 && baseline[stat] + (bonus[stat] ?? 0) < STAT_CAP;
}

/** A stat can never go below its baseline, so bonus points cannot go below 0. */
export function canRemoveBonus(bonus: Partial<StatBlock>, stat: UniversalStatKey): boolean {
  return (bonus[stat] ?? 0) > 0;
}

export function adjustBonus(
  baseline: StatBlock,
  bonus: Partial<StatBlock>,
  stat: UniversalStatKey,
  delta: 1 | -1,
): StatBlock {
  const next = { ...emptyStatBlock(), ...bonus };
  if (delta === 1 && canAddBonus(baseline, bonus, stat)) next[stat] += 1;
  if (delta === -1 && canRemoveBonus(bonus, stat)) next[stat] -= 1;
  return next;
}

/** Validates a bonus allocation; returns an error string or null. */
export function validateBonus(baseline: StatBlock, bonus: Partial<StatBlock>): string | null {
  for (const key of STAT_KEYS) {
    const v = bonus[key] ?? 0;
    if (!Number.isInteger(v) || v < 0) return `bonus for ${key} must be a whole number ≥ 0`;
    if (baseline[key] + v > STAT_CAP) return `${key} would exceed ${STAT_CAP}`;
  }
  if (bonusPointsUsed(bonus) > BONUS_POINTS) return `more than ${BONUS_POINTS} bonus points`;
  return null;
}

export interface HeroSpec {
  id: string;
  name: string;
  originId: string;
  roleId: string;
  bonusAllocated?: Partial<StatBlock>;
  mathMode?: MathAssistMode;
  quirk?: string;
  isCompanion?: boolean;
  visuals?: HeroInstance['visuals'];
}

export const DEFAULT_MATH_MODE: MathAssistMode = 'math_quiz';

function findOrThrow<T extends { id: string }>(list: readonly T[], id: string, what: string): T {
  const found = list.find((x) => x.id === id);
  if (!found) throw new Error(`Unknown ${what} "${id}"`);
  return found;
}

export function createHero(cartridge: StoryCartridge, spec: HeroSpec): HeroInstance {
  const origin = findOrThrow(cartridge.origins, spec.originId, 'origin');
  const role = findOrThrow(cartridge.roles, spec.roleId, 'role');
  const baseStats = baselineStats(origin, role);
  const bonus: StatBlock = { ...emptyStatBlock(), ...spec.bonusAllocated };
  const err = validateBonus(baseStats, bonus);
  if (err) throw new Error(err);
  const theme = cartridge.manifest.theme;
  return {
    id: spec.id,
    sourceCartridgeId: cartridge.manifest.id,
    name: spec.name.trim() || 'Hero',
    originId: origin.id,
    roleId: role.id,
    isCompanion: spec.isCompanion ?? false,
    level: 1,
    xp: 0,
    baseStats,
    bonusAllocated: bonus,
    vitality: role.baseVitality,
    maxVitality: role.baseVitality,
    focusPool: role.baseFocusPool,
    maxFocusPool: role.baseFocusPool,
    consecutiveLeadTiles: 0,
    isWinded: false,
    tags: [...new Set([...origin.grantedTags, ...role.grantedTags])],
    quirk: spec.quirk ?? '',
    mathMode: spec.mathMode ?? DEFAULT_MATH_MODE,
    focusStars: 0,
    quickSlots: [],
    equipped: {},
    visuals: spec.visuals ?? {
      primaryColorHex: theme.accentColorHex,
      secondaryColorHex: theme.secondaryColorHex,
      crestId: role.iconId,
    },
  };
}

export function createHeroFromPreset(
  cartridge: StoryCartridge,
  preset: ArchetypePreset,
  id: string,
  extra: Pick<HeroSpec, 'isCompanion' | 'mathMode'> = {},
): HeroInstance {
  return createHero(cartridge, {
    id,
    name: preset.name,
    originId: preset.originId,
    roleId: preset.roleId,
    quirk: preset.quirk,
    bonusAllocated: preset.bonusAllocated,
    visuals: preset.visuals,
    ...extra,
  });
}

/** One-tap randomizer: random Origin + Role + Name + Quirk (SPEC §3.3). Bonus points stay unspent. */
export function randomHeroSpec(rng: Rng, cartridge: StoryCartridge, id: string): HeroSpec {
  return {
    id,
    name: cartridge.namePool.length ? pick(rng, cartridge.namePool) : 'Hero',
    originId: pick(rng, cartridge.origins).id,
    roleId: pick(rng, cartridge.roles).id,
    quirk: cartridge.quirkPool.length ? pick(rng, cartridge.quirkPool) : '',
  };
}

export function randomHero(rng: Rng, cartridge: StoryCartridge, id: string): HeroInstance {
  return createHero(cartridge, randomHeroSpec(rng, cartridge, id));
}

/** Random-name button. Avoids names already in use when the pool allows. */
export function randomName(rng: Rng, cartridge: StoryCartridge, taken: readonly string[] = []): string {
  const free = cartridge.namePool.filter((n) => !taken.includes(n));
  const pool = free.length ? free : cartridge.namePool;
  return pool.length ? pick(rng, pool) : 'Hero';
}

// ───────────── Party (1–4 heroes, DESIGN §3) ─────────────

export function playerHeroes(party: readonly HeroInstance[]): HeroInstance[] {
  return party.filter((h) => !h.isCompanion);
}

/**
 * Solo play: adds NPC companions from the cartridge presets, 1 or 2 (DESIGN §3).
 * Prefers presets whose role differs from the player's. Does nothing with 2+ player heroes.
 */
export function addSoloCompanions(
  rng: Rng,
  cartridge: StoryCartridge,
  party: readonly HeroInstance[],
  count: 1 | 2 = 1,
): HeroInstance[] {
  const players = playerHeroes(party);
  if (players.length !== 1) return [...party];
  const existing = party.filter((h) => h.isCompanion).length;
  const want = Math.max(0, Math.min(count, MAX_COMPANIONS) - existing);
  const usedRoles = new Set(party.map((h) => h.roleId));
  const usedNames = new Set(party.map((h) => h.name));
  const options = shuffle(rng, cartridge.presets.filter((p) => !usedNames.has(p.name)));
  options.sort((a, b) => Number(usedRoles.has(a.roleId)) - Number(usedRoles.has(b.roleId)));
  const chosen: HeroInstance[] = [];
  for (const preset of options) {
    if (chosen.length >= want) break;
    chosen.push(
      createHeroFromPreset(cartridge, preset, `companion-${preset.id}`, { isCompanion: true, mathMode: 'auto_calc' }),
    );
    usedRoles.add(preset.roleId);
  }
  return [...party, ...chosen];
}

export function validateParty(party: readonly HeroInstance[]): string | null {
  const players = playerHeroes(party);
  if (players.length < PARTY_MIN) return 'need at least 1 hero';
  if (party.length > PARTY_MAX) return `no more than ${PARTY_MAX} heroes`;
  const ids = new Set(party.map((h) => h.id));
  if (ids.size !== party.length) return 'duplicate hero ids';
  return null;
}

/** The first non-companion hero: companions can never be the active hero. */
export function firstActiveHeroId(party: readonly HeroInstance[]): string {
  const hero = playerHeroes(party)[0];
  if (!hero) throw new Error('party has no player hero');
  return hero.id;
}

// ───────────── Cross-cartridge traveler (SPEC §2.2, optional) ─────────────

/**
 * Brings a hero from another cartridge into this one. Keeps name, quirk, level, XP and all stats (base + bonus points);
 * the caller picks the new origin and role. Equipment and items do not travel. Vitality and focus reset to
 * the new role's base values plus the level-up gains from DESIGN §5 (+2 vitality per level, +1 focus per 2 levels).
 */
export function importTravelerHero(
  cartridge: StoryCartridge,
  hero: HeroInstance,
  originId: string,
  roleId: string,
  newId: string,
  /** Stickers earned in the hero's home cartridge, kept as cosmetic keepsakes (DESIGN §5.2). */
  souvenirs: NonNullable<HeroInstance['souvenirs']> = [],
): HeroInstance {
  const fresh = createHero(cartridge, { id: newId, name: hero.name, originId, roleId, quirk: hero.quirk, mathMode: hero.mathMode });
  const lvl = hero.level - 1;
  const maxVitality = fresh.maxVitality + 2 * lvl;
  const maxFocusPool = fresh.maxFocusPool + Math.floor(hero.level / 2);
  return {
    ...fresh,
    sourceCartridgeId: hero.sourceCartridgeId,
    level: hero.level,
    xp: hero.xp,
    baseStats: { ...hero.baseStats },
    bonusAllocated: { ...hero.bonusAllocated },
    maxVitality,
    vitality: maxVitality,
    maxFocusPool,
    focusPool: maxFocusPool,
    focusStars: hero.focusStars,
    souvenirs: [...(hero.souvenirs ?? []), ...souvenirs].slice(0, 12),
    visuals: { ...fresh.visuals, primaryColorHex: hero.visuals.primaryColorHex, secondaryColorHex: hero.visuals.secondaryColorHex },
  };
}

// ───────────── XP and level-up (DESIGN §5) ─────────────

export const XP_PER_LEVEL = 5;
export const MAX_LEVEL = 5;

/** Level a hero's XP has earned (1 + XP/5, max 5). Leveling itself only happens at a safe hub. */
export function earnedLevel(xp: number): number {
  return Math.min(MAX_LEVEL, 1 + Math.floor(Math.max(0, xp) / XP_PER_LEVEL));
}

export function canLevelUp(hero: Pick<HeroInstance, 'level' | 'xp'>): boolean {
  return hero.level < MAX_LEVEL && earnedLevel(hero.xp) > hero.level;
}

/** Whole party gains XP, absent heroes included. */
export function awardXp(party: readonly HeroInstance[], xp: number): HeroInstance[] {
  return party.map((h) => ({ ...h, xp: h.xp + Math.max(0, xp) }));
}

/**
 * One level: +1 to `stat` in baseStats (cap 18; bonusAllocated is untouched), +2 max vitality (and current),
 * +1 max focus on even levels. Returns null when not eligible or the stat is already 18.
 */
export function levelUp(hero: HeroInstance, stat: UniversalStatKey): HeroInstance | null {
  if (!canLevelUp(hero)) return null;
  if (hero.baseStats[stat] + (hero.bonusAllocated[stat] ?? 0) >= STAT_CAP) return null;
  const level = hero.level + 1;
  const focusGain = level % 2 === 0 ? 1 : 0;
  return {
    ...hero,
    level,
    baseStats: { ...hero.baseStats, [stat]: hero.baseStats[stat] + 1 },
    maxVitality: hero.maxVitality + 2,
    vitality: hero.vitality + 2,
    maxFocusPool: hero.maxFocusPool + focusGain,
    focusPool: hero.focusPool + focusGain,
  };
}

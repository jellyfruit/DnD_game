/** Engine primitive IDs (not display text). Cartridges reference these by ID. */
export const TRAIT_IDS = [
  'extra_energy',
  'puzzle_instinct',
  'stone_craft',
  'lucky_step',
  'dragon_flame',
] as const;
export const SKILL_IDS = [
  'stun_and_damage',
  'advantage_crit',
  'reroll_or_hint',
  'heal_ally',
  'steal_or_evade',
  'heavy_smash',
  'inspire_party',
] as const;
export const INTENT_IDS = ['attack', 'charge', 'guard', 'heal', 'special'] as const;
export const TARGETING_IDS = ['rotate', 'focus', 'weakest', 'revenge', 'random'] as const;
export const PUZZLE_TYPE_IDS = ['sequence_match', 'balance_scale'] as const;

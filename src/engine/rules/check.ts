import { type DiceError, type DiceSource, rollD10 } from './dice';

export type Modifier = {
  source: string;
  bonus?: number;
  advantage?: boolean;
  disadvantage?: boolean;
};

export type CheckInput = {
  dc: number;
  stat: number;
  /** Which stat slot `stat` came from, so the UI can name it. */
  statSlot?: 0 | 1 | 2 | 3;
  modifiers: Modifier[];
  critOn?: number[];
  canReroll?: boolean;
};

export type CheckMode = 'normal' | 'advantage' | 'disadvantage';

export type CheckResult = {
  rolls: number[];
  natural: number;
  mode: CheckMode;
  bonus: number;
  total: number;
  dc: number;
  success: boolean;
  crit: boolean;
  rerolled: boolean;
  breakdown: { source: string; value: number; slot?: 0 | 1 | 2 | 3 }[];
};

export type CheckError = DiceError | { error: 'rerollNotAllowed' };
export type CheckOutcome = { result: CheckResult; dice: DiceSource } | CheckError;

function modeOf(modifiers: Modifier[]): CheckMode {
  const adv = modifiers.some((m) => m.advantage);
  const dis = modifiers.some((m) => m.disadvantage);
  if (adv === dis) return 'normal';
  return adv ? 'advantage' : 'disadvantage';
}

/** Roll one die, or two for advantage/disadvantage, and keep the right one. */
function rollForMode(
  mode: CheckMode,
  dice: DiceSource,
): { rolls: number[]; kept: number; dice: DiceSource } | DiceError {
  const first = rollD10(dice);
  if (!Array.isArray(first)) return first;
  if (mode === 'normal') return { rolls: [first[0]], kept: first[0], dice: first[1] };
  const second = rollD10(first[1]);
  if (!Array.isArray(second)) return second;
  const pick = mode === 'advantage' ? Math.max : Math.min;
  return {
    rolls: [first[0], second[0]],
    kept: pick(first[0], second[0]),
    dice: second[1],
  };
}

function build(
  input: CheckInput,
  mode: CheckMode,
  rolls: number[],
  natural: number,
  rerolled: boolean,
): CheckResult {
  const bonuses = input.modifiers.filter((m) => m.bonus !== undefined);
  const bonus = input.stat + input.modifiers.reduce((sum, m) => sum + (m.bonus ?? 0), 0);
  const total = natural + bonus;
  return {
    rolls,
    natural,
    mode,
    bonus,
    total,
    dc: input.dc,
    success: total >= input.dc || natural === 10,
    crit: (input.critOn ?? [10]).includes(natural),
    rerolled,
    breakdown: [
      { source: 'die', value: natural },
      {
        source: 'stat',
        value: input.stat,
        ...(input.statSlot === undefined ? {} : { slot: input.statSlot }),
      },
      ...bonuses.map((m) => ({ source: m.source, value: m.bonus as number })),
    ],
  };
}

export function resolveCheck(input: CheckInput, dice: DiceSource): CheckOutcome {
  const mode = modeOf(input.modifiers);
  const rolled = rollForMode(mode, dice);
  if ('error' in rolled) return rolled;
  return {
    result: build(input, mode, rolled.rolls, rolled.kept, false),
    dice: rolled.dice,
  };
}

export function rerollCheck(prev: CheckResult, input: CheckInput, dice: DiceSource): CheckOutcome {
  if (!input.canReroll || prev.rerolled || prev.success) return { error: 'rerollNotAllowed' };
  const rolled = rollForMode(prev.mode, dice);
  if ('error' in rolled) return rolled;
  const natural = Math.max(prev.natural, rolled.kept);
  return {
    result: build(input, prev.mode, [...prev.rolls, ...rolled.rolls], natural, true),
    dice: rolled.dice,
  };
}

/** Die face needed to succeed: `dc - (stat + all modifier bonuses)`. UI: "always" if <= 1, "only 10" if >= 10. */
export function neededRoll(input: CheckInput): number {
  return input.dc - (input.stat + input.modifiers.reduce((sum, m) => sum + (m.bonus ?? 0), 0));
}

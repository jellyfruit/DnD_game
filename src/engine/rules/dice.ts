import { nextInt, type RngState } from './rng';

export type DiceSource = { kind: 'digital'; rng: RngState } | { kind: 'manual'; values: number[] };

export type DiceError = { error: 'needManualRoll' } | { error: 'invalidManualRoll'; value: number };

export function rollD10(source: DiceSource): [value: number, next: DiceSource] | DiceError {
  if (source.kind === 'digital') {
    const [value, rng] = nextInt(source.rng, 1, 10);
    return [value, { kind: 'digital', rng }];
  }
  const [value, ...rest] = source.values;
  if (value === undefined) return { error: 'needManualRoll' };
  if (!Number.isInteger(value) || value < 1 || value > 10) {
    return { error: 'invalidManualRoll', value };
  }
  return [value, { kind: 'manual', values: rest }];
}

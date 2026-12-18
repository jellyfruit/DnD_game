import type { Cartridge } from '../engine/cartridge';
import { t } from '../i18n/t';

/** Cartridge text (English). Unknown keys show as themselves. */
export const ct = (cart: Cartridge, key: string): string => cart.text.en?.[key] ?? key;

const lookup = (prefix: string, code: string | undefined): string => {
  if (!code) return '';
  const text = t(`${prefix}.${code}`);
  return text === `${prefix}.${code}` ? code : text;
};

/** Why a button is disabled. */
export const reasonText = (code: string | undefined): string => lookup('reason', code);

/** Why the engine refused an action. */
export const rejectText = (code: string): string => lookup('reject', code);

/** Small label for a roll breakdown source ("die", "stat", ...). */
export const srcLabel = (source: string): string => lookup('src', source);

type Part = { source: string; value: number; slot?: number };

/** "💪 Strength" for each stat slot, from the cartridge labels. */
export const statLabels = (cart: Cartridge): string[] =>
  cart.labels.stats.map((s) => `${s.icon} ${ct(cart, s.name)}`);

/** Label of one roll part: the cartridge stat name for a stat, else the generic source word. */
export const partLabel = (part: Part, stats: string[]): string =>
  (part.source === 'stat' && part.slot !== undefined ? stats[part.slot] : undefined) ??
  srcLabel(part.source);

import { en } from './en';
import { narrationEn, type Lines, type Tone } from './narration.en';

export type { Tone } from './narration.en';
export const TONES: Tone[] = ['cozy', 'adventurous', 'spooky'];

const tables: Record<string, Record<string, string>> = { en };
const narration: Record<string, Record<string, Lines>> = { en: narrationEn };
/** Text that comes with the current genre or pack (wording for rooms, features, story). It wins over the built-in text. */
export type PackText = Record<string, string | string[] | Partial<Record<Tone, string[]>>>;
let overlay: PackText = {};

/** Switch the genre/pack text (call with {} to clear). */
export function setPackText(text: PackText): void {
  overlay = text;
}

/** The current chapter's id: text keyed "<chapter>:<key>" wins over the plain key (chapter-specific room wording, drums, tiles...). */
let scope = '';
export function setScope(chapterId: string): void {
  scope = chapterId;
}

/** Rule tier (1-3): from tier 2 on, a key can have a ".t2" (or ".t3") version with the proper D&D name. */
let tier = 1;
export function setTier(n: number): void {
  tier = n;
}

let lang = 'en';
let tone: Tone = 'adventurous';

export function setLanguage(code: string): void {
  if (tables[code]) lang = code;
}

export function setTone(next: Tone): void {
  tone = next;
}

export function getTone(): Tone {
  return tone;
}

/** The narrator's lines for a key in the current tone (falls back to adventurous). */
function linesFor(key: string): string[] | undefined {
  const own = (scope ? overlay[`${scope}:${key}`] : undefined) ?? overlay[key];
  if (own !== undefined) {
    if (typeof own === 'string') return [own];
    if (Array.isArray(own)) return own;
    return own[tone] ?? own.adventurous ?? Object.values(own)[0];
  }
  const entry = narration[lang]?.[key] ?? narrationEn[key];
  if (!entry) return undefined;
  if (Array.isArray(entry)) return entry;
  return entry[tone] ?? entry.adventurous ?? Object.values(entry)[0];
}

/** Is there text for this key? */
export function has(key: string): boolean {
  if (scope && `${scope}:${key}` in overlay) return true;
  return !!linesFor(key) || key in tables[lang] || key in en;
}

/**
 * Translate a key, filling {param} placeholders. `variant` picks one of the narrator's lines.
 * A param named fooKey is itself translated and fills {foo} (e.g. dirKey: 'dir.N' fills {dir}).
 * Falls back to English, then the key itself.
 */
export function t(key: string, params?: Record<string, string | number>, variant = 0): string {
  for (let k = tier; k >= 2; k--) if (has(`${key}.t${k}`)) return t(`${key}.t${k}`, params, variant);
  const lines = linesFor(key);
  const text = lines ? lines[Math.abs(variant) % lines.length] : (tables[lang][key] ?? en[key] ?? key);
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (_, p: string) => {
    if (p in params) return String(params[p]);
    if (`${p}Key` in params) return t(String(params[`${p}Key`]));
    return `{${p}}`;
  });
}

import type { StorageLike } from '../engine/saveManager';
import type { MathAssistMode } from '../types/engine';

/** Table-wide shell settings (ui_layout_spec TITLE_VIEW corner menu). Stored in local storage; any failure falls back to defaults. */
export interface TableSettings {
  muted: boolean;
  /** "Lower sound while reading": Storyteller ducking. */
  duck: boolean;
  /** Default math mode for newly created hero drafts. */
  mathMode: MathAssistMode;
  /** Cartridge focused on the title screen last time. */
  focusedId: string | null;
}

export const SETTINGS_KEY = 'adv:settings';
export const DEFAULT_SETTINGS: TableSettings = { muted: false, duck: true, mathMode: 'math_quiz', focusedId: null };

export function loadSettings(storage: StorageLike): TableSettings {
  try {
    const raw = JSON.parse(storage.getItem(SETTINGS_KEY) ?? 'null') as Partial<TableSettings> | null;
    if (!raw || typeof raw !== 'object') return { ...DEFAULT_SETTINGS };
    return {
      muted: raw.muted === true,
      duck: raw.duck !== false,
      mathMode: raw.mathMode === 'auto_calc' ? 'auto_calc' : 'math_quiz',
      focusedId: typeof raw.focusedId === 'string' ? raw.focusedId : null,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(storage: StorageLike, s: TableSettings): void {
  try { storage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { /* blocked or full: the setting just does not persist */ }
}

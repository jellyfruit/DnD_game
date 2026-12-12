import type { Storage } from './campaign';

/**
 * The permanent collection: what has ever been found, in any campaign on this computer.
 * Which relics a hero wears belongs to the campaign save, not here.
 */
export interface Library {
  monsters: string[];
  relics: string[];
  friends: string[];
}

export const LIBRARY_KEY = 'quest-table-library';
const empty = (): Library => ({ monsters: [], relics: [], friends: [] });

export function loadLibrary(s: Storage): Library {
  try {
    const v = JSON.parse(s.getItem(LIBRARY_KEY) ?? 'null');
    if (!v || typeof v !== 'object') return empty();
    const list = (x: unknown): string[] => (Array.isArray(x) ? x.filter((i): i is string => typeof i === 'string') : []);
    return { monsters: list(v.monsters), relics: list(v.relics), friends: list(v.friends) };
  } catch {
    return empty();
  }
}

/** Add new finds; returns true if anything was new. Never removes anything. */
export function addToLibrary(s: Storage, found: Partial<Library>): boolean {
  const lib = loadLibrary(s);
  let changed = false;
  for (const kind of ['monsters', 'relics', 'friends'] as const) {
    for (const id of found[kind] ?? []) {
      if (!lib[kind].includes(id)) {
        lib[kind].push(id);
        changed = true;
      }
    }
  }
  if (changed) s.setItem(LIBRARY_KEY, JSON.stringify(lib));
  return changed;
}

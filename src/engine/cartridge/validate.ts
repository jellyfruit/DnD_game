import type * as v from 'valibot';
import { parseFile } from './issues';
import { checkReferences } from './refs';
import { Archetypes } from './schema/archetypes';
import { Encounters } from './schema/encounters';
import { Events } from './schema/events';
import { Items } from './schema/items';
import { Labels } from './schema/labels';
import { FILE_KEYS, Manifest } from './schema/manifest';
import { Monsters } from './schema/monsters';
import { Puzzles } from './schema/puzzles';
import { Races } from './schema/races';
import { RoomMap } from './schema/roomMap';
import { TextFile } from './schema/text';
import { Tiles } from './schema/tiles';
import type { Cartridge, CartridgeError, RawCartridge, Result } from './types';

const SCHEMAS = {
  labels: [Labels, undefined],
  races: [Races, 'races'],
  archetypes: [Archetypes, 'archetypes'],
  items: [Items, 'items'],
  monsters: [Monsters, 'monsters'],
  tiles: [Tiles, undefined],
  encounters: [Encounters, 'encounters'],
  events: [Events, 'events'],
  puzzles: [Puzzles, 'puzzles'],
} as const;

function indexById<T extends { id: string }>(list: readonly T[]): Record<string, T> {
  const out: Record<string, T> = {};
  for (const x of list) out[x.id] = x;
  return out;
}

export function validateCartridge(raw: RawCartridge, engineMajor: number): Result<Cartridge> {
  const m = parseFile(Manifest, 'manifest.json', raw.manifest);
  if (!m.ok) return m;
  const manifest = m.value;
  if (manifest.engine !== engineMajor) {
    return {
      ok: false,
      errors: [
        {
          file: 'manifest.json',
          path: 'engine',
          message: `engine: This cartridge needs engine version ${manifest.engine}, but this game runs engine version ${engineMajor}. Update the cartridge or the game.`,
        },
      ],
    };
  }

  const errors: CartridgeError[] = [];
  const parsed: Record<string, unknown> = {};
  for (const key of FILE_KEYS) {
    const [schema, arrayName] = SCHEMAS[key];
    const res = parseFile(
      schema as v.GenericSchema,
      manifest.files[key],
      raw.files[key],
      arrayName,
    );
    if (res.ok) parsed[key] = res.value;
    else errors.push(...res.errors);
  }
  const mapFile = manifest.files.map;
  if (mapFile !== undefined) {
    const res = parseFile(RoomMap, mapFile, raw.files.map);
    if (res.ok) parsed.map = res.value;
    else errors.push(...res.errors);
  }
  const text: Cartridge['text'] = {};
  for (const [lang, file] of Object.entries(manifest.text)) {
    const res = parseFile(TextFile, file, raw.text[lang]);
    if (res.ok) text[lang] = res.value;
    else errors.push(...res.errors);
  }
  if (errors.length > 0) return { ok: false, errors };

  const p = parsed as unknown as Omit<Cartridge, 'manifest' | 'text' | 'byId'>;
  const cart: Cartridge = {
    manifest,
    ...p,
    text,
    byId: {
      races: indexById(p.races),
      archetypes: indexById(p.archetypes),
      items: indexById(p.items),
      monsters: indexById(p.monsters),
      encounters: indexById(p.encounters),
      events: indexById(p.events),
      puzzles: indexById(p.puzzles),
    },
  };
  const refErrors = checkReferences(cart);
  return refErrors.length > 0 ? { ok: false, errors: refErrors } : { ok: true, value: cart };
}

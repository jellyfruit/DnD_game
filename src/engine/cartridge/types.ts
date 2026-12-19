import type * as v from 'valibot';
import type { Archetype, Move } from './schema/archetypes';
import type { Condition } from './schema/condition';
import type { Effect } from './schema/effect';
import type { Encounter } from './schema/encounters';
import type { GameEvent } from './schema/events';
import type { Item } from './schema/items';
import type { Labels } from './schema/labels';
import type { Manifest } from './schema/manifest';
import type { Intent, Monster } from './schema/monsters';
import type { Puzzle } from './schema/puzzles';
import type { Race } from './schema/races';
import type { RoomMap } from './schema/roomMap';
import type { TextFile } from './schema/text';
import type { Tiles } from './schema/tiles';

export type ManifestData = v.InferOutput<typeof Manifest>;
export type LabelsData = v.InferOutput<typeof Labels>;
export type RaceData = v.InferOutput<typeof Race>;
export type ArchetypeData = v.InferOutput<typeof Archetype>;
export type MoveData = v.InferOutput<typeof Move>;
export type ItemData = v.InferOutput<typeof Item>;
export type MonsterData = v.InferOutput<typeof Monster>;
export type IntentData = v.InferOutput<typeof Intent>;
export type TilesData = v.InferOutput<typeof Tiles>;
export type EncounterData = v.InferOutput<typeof Encounter>;
export type EventData = v.InferOutput<typeof GameEvent>;
export type PuzzleData = v.InferOutput<typeof Puzzle>;
export type ConditionData = v.InferOutput<typeof Condition>;
export type EffectData = v.InferOutput<typeof Effect>;
export type RoomMapData = v.InferOutput<typeof RoomMap>;
export type TextData = v.InferOutput<typeof TextFile>;

export type CartridgeError = { file: string; path: string; message: string };
export type Result<T> = { ok: true; value: T } | { ok: false; errors: CartridgeError[] };

export type RawCartridge = {
  manifest: unknown;
  files: Record<keyof ManifestData['files'], unknown>;
  text: Record<string, unknown>;
};

type ById<T> = Record<string, T>;

export type Cartridge = {
  manifest: ManifestData;
  labels: LabelsData;
  races: RaceData[];
  archetypes: ArchetypeData[];
  items: ItemData[];
  monsters: MonsterData[];
  tiles: TilesData;
  encounters: EncounterData[];
  events: EventData[];
  puzzles: PuzzleData[];
  /** The room map (`map.json`), when the cartridge has one. */
  map?: RoomMapData;
  text: Record<string, TextData>;
  byId: {
    races: ById<RaceData>;
    archetypes: ById<ArchetypeData>;
    items: ById<ItemData>;
    monsters: ById<MonsterData>;
    encounters: ById<EncounterData>;
    events: ById<EventData>;
    puzzles: ById<PuzzleData>;
  };
};

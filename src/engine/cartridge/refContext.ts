import { type KnownList, knownMessage } from './knownList';
import type { Cartridge, CartridgeError, ConditionData, EffectData } from './types';

/** Collects reference errors for one file. Messages read "<file> › <path>: ...". */
export class RefCheck {
  readonly errors: CartridgeError[] = [];
  constructor(
    readonly cart: Cartridge,
    readonly file: string,
  ) {}

  fail(path: string, message: string): void {
    this.errors.push({ file: this.file, path, message: `${path}: ${message}` });
  }

  text(path: string, key: string): void {
    if (this.cart.text.en?.[key] === undefined) {
      this.fail(path, `"${key}" is missing from text/en.json. Add it there.`);
    }
  }

  texts(path: string, keys: readonly string[]): void {
    keys.forEach((k, i) => {
      this.text(`${path}[${i}]`, k);
    });
  }

  known(path: string, value: string, noun: string, list: KnownList): void {
    if (!list.includes(value)) this.fail(path, knownMessage(value, noun, list));
  }

  ref(path: string, id: string, noun: string, table: Record<string, unknown>): void {
    if (table[id] === undefined) {
      this.fail(
        path,
        `"${id}" is not a known ${noun}. Check the id or add it to the ${noun} file.`,
      );
    }
  }

  damageType(path: string, id: string): void {
    this.ref(path, id, 'damage type', this.cart.labels.damageTypes);
  }

  condition(path: string, c: ConditionData): void {
    if (c.type === 'hasItem') this.ref(`${path}.item`, c.item, 'item', this.cart.byId.items);
    if (c.type === 'raceIs') this.ref(`${path}.race`, c.race, 'race', this.cart.byId.races);
  }

  effects(path: string, list: readonly EffectData[] | undefined): void {
    list?.forEach((e, i) => {
      if (e.type === 'grantItem' || e.type === 'removeItem') {
        this.ref(`${path}[${i}].item`, e.item, 'item', this.cart.byId.items);
      }
    });
  }

  duplicates(arrayName: string, ids: readonly string[]): void {
    const seen = new Set<string>();
    ids.forEach((id, i) => {
      if (seen.has(id))
        this.fail(`${arrayName}[${i}].id`, `"${id}" is used more than once. Ids must be unique.`);
      seen.add(id);
    });
  }
}

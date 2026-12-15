import type { GameState } from '../core/state';

export type KeyValueStore = {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
};

export type SaveEnvelope = {
  format: 1;
  engineVersion: string;
  cartridgeId: string;
  cartridgeVersion: string;
  savedAt: number;
  seq: number;
  summary: { names: string[]; round: number };
  state: GameState;
};

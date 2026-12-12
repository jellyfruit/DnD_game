import type { Hero, LogEvent } from './types';

/**
 * Chapter plugins: a small mechanic that belongs to one chapter (the lantern wick, rune gems...).
 * A plugin never touches the dungeon directly. It gets a small API: its own saved `state`, a log, and a way
 * to call the boss. The hooks are the only places the engine lets it act.
 */
export interface PluginApi {
  /** This plugin's own state. It is saved with the game. */
  state: Record<string, number | boolean | string>;
  /** Chapter options for this plugin, e.g. { wick: 12 }. */
  options: Record<string, unknown>;
  round: number;
  log(key: string, params?: Record<string, string | number>, tone?: LogEvent['tone']): void;
  /** The boss comes looking for the party (never a loss). */
  callBoss(): void;
}

export interface Plugin {
  id: string;
  /** Called when the chapter starts, to set up the plugin's state. */
  start?(api: PluginApi): void;
  /** Called after every full round of turns. */
  roundEnd?(api: PluginApi): void;
  /** Called when a hero stands at a campfire. */
  campfire?(api: PluginApi, hero: Hero): void;
}

export const WICK_SEGMENTS = 12;
export const CAMPFIRE_WICK = 3;

export interface WickState {
  left: number;
  max: number;
  surged: boolean;
}

/** The first plugin: a lantern wick burning one segment per round. At zero the shadows surge and the boss comes. */
export const lanternWick: Plugin = {
  id: 'lanternWick',
  start(api) {
    const max = typeof api.options.wick === 'number' ? api.options.wick : WICK_SEGMENTS;
    api.state.left = max;
    api.state.max = max;
    api.state.surged = false;
  },
  roundEnd(api) {
    const s = api.state as unknown as WickState;
    if (s.surged) return;
    s.left = Math.max(0, s.left - 1);
    if (s.left === 0) {
      s.surged = true;
      api.log('dlog.wickOut', {}, 'bad');
      api.callBoss();
    } else if (s.left === 3) api.log('dlog.wickLow', {}, 'info');
  },
  campfire(api) {
    const s = api.state as unknown as WickState;
    if (s.surged || s.left >= s.max) return;
    s.left = Math.min(s.max, s.left + CAMPFIRE_WICK);
    api.log('dlog.wickRelit', {}, 'good');
  },
};

export const PLUGINS: Record<string, Plugin> = { lanternWick };

export const wickOf = (d: { plugins?: Record<string, Record<string, unknown>> }): WickState | undefined => d.plugins?.lanternWick as unknown as WickState | undefined;

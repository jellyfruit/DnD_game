import { CartridgeRegistry, type RawCartridgeFiles } from '../engine/moduleLoader';

// Vite bundles every cartridge folder. Each cartridge needs only its own JSON files; nothing here is genre-specific.
const files = import.meta.glob('./*/*.json', { eager: true, import: 'default' }) as Record<string, unknown>;
const assets = import.meta.glob('./*/assets/*', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

/** Groups `./<id>/<file>.json` into one RawCartridgeFiles per cartridge folder. */
export function discoverCartridges(): Record<string, RawCartridgeFiles> {
  const byId: Record<string, Partial<RawCartridgeFiles>> = {};
  for (const [path, json] of Object.entries(files)) {
    const [, id, file] = path.match(/^\.\/([^/]+)\/([^/]+)\.json$/) ?? [];
    if (!id) continue;
    (byId[id] ??= {})[file as keyof RawCartridgeFiles] = json as never;
  }
  const result: Record<string, RawCartridgeFiles> = {};
  for (const [id, f] of Object.entries(byId)) {
    // No art yet: skip asset warnings and let the placeholder fallbacks do their job.
    const assetIds = Object.keys(assets)
      .filter((p) => p.startsWith(`./${id}/assets/`))
      .map((p) => p.replace(/^.*\/([^/]+?)\.[^.]+$/, '$1'));
    result[id] = { manifest: f.manifest, ruleset: f.ruleset, entities: f.entities, items: f.items, campaign: f.campaign, uncharted: f.uncharted, assetIds: assetIds.length ? assetIds : undefined };
  }
  return result;
}

export function createRegistry(): CartridgeRegistry {
  const registry = new CartridgeRegistry();
  for (const [id, raw] of Object.entries(discoverCartridges())) registry.register(id, raw);
  return registry;
}

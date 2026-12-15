import type { RawCartridge } from './types';

// The test cartridge is read from disk (public/modules/test-mini) at test time.
const files = import.meta.glob('/public/modules/test-mini/**/*.json', {
  eager: true,
  import: 'default',
}) as Record<string, unknown>;

export const ENGINE_MAJOR = 1;

export async function fetchFromDisk(path: string): Promise<unknown> {
  const hit = files[`/public/${path}`];
  if (hit === undefined) throw new Error(`no such file: ${path}`);
  return hit;
}

export function rawMini(): RawCartridge {
  const get = (name: string) => structuredClone(files[`/public/modules/test-mini/${name}`]);
  const manifest = get('manifest.json') as { files: Record<string, string> };
  const out: RawCartridge = {
    manifest,
    files: {} as RawCartridge['files'],
    text: { en: get('text/en.json') },
  };
  for (const [key, file] of Object.entries(manifest.files)) {
    (out.files as Record<string, unknown>)[key] = get(file);
  }
  return out;
}

/** Loose-typed access so tests can break a copy of the cartridge. */
// biome-ignore lint/suspicious/noExplicitAny: tests deliberately break the data
type Any = any;
export type Loose = {
  manifest: Any;
  files: Record<string, Any>;
  text: Record<string, Any>;
};
export const loose = (raw: RawCartridge): Loose => raw as unknown as Loose;

import { parseFile } from './issues';
import { FILE_KEYS, Manifest, OPTIONAL_FILE_KEYS } from './schema/manifest';
import type { Cartridge, CartridgeError, RawCartridge, Result } from './types';
import { validateCartridge } from './validate';

export type FetchJson = (path: string) => Promise<unknown>;

/** Reads one JSON file. A missing or unreadable file becomes an error, never a throw. */
async function tryFetch(fetchJson: FetchJson, base: string, file: string) {
  try {
    return { ok: true as const, value: await fetchJson(`${base}/${file}`) };
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    const error: CartridgeError = {
      file,
      path: '',
      message: `Could not load "${file}" (${why}). Check that the file exists and contains valid JSON.`,
    };
    return { ok: false as const, error };
  }
}

export async function loadCartridge(
  id: string,
  fetchJson: FetchJson,
  engineMajor: number,
): Promise<Result<Cartridge>> {
  const base = `modules/${id}`;
  const rawManifest = await tryFetch(fetchJson, base, 'manifest.json');
  if (!rawManifest.ok) return { ok: false, errors: [rawManifest.error] };
  const parsed = parseFile(Manifest, 'manifest.json', rawManifest.value);
  if (!parsed.ok) return parsed;
  const manifest = parsed.value;

  const jobs: { kind: 'files' | 'text'; key: string; file: string }[] = [
    ...FILE_KEYS.map((key) => ({
      kind: 'files' as const,
      key,
      file: manifest.files[key],
    })),
    ...OPTIONAL_FILE_KEYS.flatMap((key) => {
      const file = manifest.files[key];
      return file === undefined ? [] : [{ kind: 'files' as const, key, file }];
    }),
    ...Object.entries(manifest.text).map(([key, file]) => ({
      kind: 'text' as const,
      key,
      file,
    })),
  ];
  const results = await Promise.all(jobs.map((j) => tryFetch(fetchJson, base, j.file)));

  const raw = {
    manifest: rawManifest.value,
    files: {},
    text: {},
  } as RawCartridge;
  const errors: CartridgeError[] = [];
  results.forEach((res, i) => {
    const job = jobs[i];
    if (!job) return;
    if (!res.ok) errors.push(res.error);
    else (raw[job.kind] as Record<string, unknown>)[job.key] = res.value;
  });
  if (errors.length > 0) return { ok: false, errors };
  return validateCartridge(raw, engineMajor);
}

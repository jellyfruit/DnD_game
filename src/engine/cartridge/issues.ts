import * as v from 'valibot';
import type { CartridgeError } from './types';

type AnyIssue = v.BaseIssue<unknown>;

/** Turn a Valibot key path into "monsters[2].telegraph[0].type". */
export function formatPath(issue: AnyIssue, arrayName?: string): string {
  let out = '';
  for (const item of issue.path ?? []) {
    const key = item.key;
    out += typeof key === 'number' ? `[${key}]` : out === '' ? String(key) : `.${String(key)}`;
  }
  return arrayName !== undefined && out.startsWith('[') ? `${arrayName}${out}` : out;
}

function describe(issue: AnyIssue): string {
  if (issue.kind === 'validation' && issue.type === 'check') return issue.message;
  if (issue.expected === 'never') {
    const key = issue.path?.at(-1)?.key;
    return `"${String(key)}" is not a known field. Check the spelling or remove it.`;
  }
  if (issue.received === 'undefined') {
    return `is missing. Add a value (expected ${issue.expected}).`;
  }
  return `${issue.received} is not valid here. Expected ${issue.expected}.`;
}

export function toErrors(file: string, issues: AnyIssue[], arrayName?: string): CartridgeError[] {
  return issues.map((issue) => {
    const path = formatPath(issue, arrayName);
    const message = describe(issue);
    return {
      file,
      path,
      message: path === '' ? message : `${path}: ${message}`,
    };
  });
}

export function parseFile<T extends v.GenericSchema>(
  schema: T,
  file: string,
  raw: unknown,
  arrayName?: string,
): { ok: true; value: v.InferOutput<T> } | { ok: false; errors: CartridgeError[] } {
  const res = v.safeParse(schema, raw);
  if (res.success) return { ok: true, value: res.output };
  return { ok: false, errors: toErrors(file, res.issues, arrayName) };
}

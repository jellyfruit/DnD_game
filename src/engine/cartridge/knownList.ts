export type KnownList = readonly string[];

export function knownMessage(value: string, noun: string, list: KnownList): string {
  return `"${value}" is not a known ${noun}. Use one of: ${list.join(', ')}.`;
}

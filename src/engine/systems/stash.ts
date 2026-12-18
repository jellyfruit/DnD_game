/** Each item id once, in first-seen order (the stash list offers one button per kind). */
export const kinds = (items: readonly string[]): string[] => [...new Set(items)];

/** The list without the first copy of `id`. */
export function withoutOne(items: readonly string[], id: string): string[] {
  const i = items.indexOf(id);
  return i < 0 ? [...items] : [...items.slice(0, i), ...items.slice(i + 1)];
}

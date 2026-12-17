import type { Params } from './traits';

/** Read a numeric skill/trait param, falling back to its default. */
export const numParam = (params: Params | undefined, key: string, fallback: number): number => {
  const value = params?.[key];
  return typeof value === 'number' ? value : fallback;
};

export const strParam = (params: Params | undefined, key: string): string | undefined => {
  const value = params?.[key];
  return typeof value === 'string' ? value : undefined;
};

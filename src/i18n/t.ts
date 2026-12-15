import en from './en.json';

const strings: Record<string, string> = en;

export function t(key: string, params?: Record<string, string | number>): string {
  const text = strings[key];
  if (text === undefined) return key;
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return value === undefined ? match : String(value);
  });
}

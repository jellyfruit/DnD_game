/** Pure note helpers: names to frequencies, and a compact text form for note lists. */
export type Step = [note: string | null, len: number];

const SEMITONE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const NOTE_RE = /^([A-G])([#b]?)(-?\d)$/;

/** MIDI number of a note name such as "C4", "F#5" or "Bb3"; null when it is not a pitch. */
export function midiOf(name: string): number | null {
  const m = NOTE_RE.exec(name);
  if (!m) return null;
  const base = SEMITONE[m[1] ?? ''] ?? 0;
  const shift = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  return 12 * (Number(m[3]) + 1) + base + shift;
}

/** Equal-tempered frequency in Hz (A4 = 440), or null for a rest or a drum name. */
export function noteFreq(name: string | null): number | null {
  if (name === null) return null;
  const midi = midiOf(name);
  return midi === null ? null : 440 * 2 ** ((midi - 69) / 12);
}

/** "C5:2 E5:2 -:4" becomes [["C5",2],["E5",2],[null,4]]. "-" is a rest. */
export function seq(text: string): Step[] {
  return text
    .trim()
    .split(/\s+/)
    .map((tok) => {
      const [name = '-', len = '1'] = tok.split(':');
      return [name === '-' ? null : name, Number(len)] as Step;
    });
}

/** The same text repeated n times. */
export const rep = (text: string, n: number): Step[] => seq(Array(n).fill(text).join(' '));

/** Total length of a note list in steps. */
export const stepsOf = (steps: Step[]): number => steps.reduce((sum, [, len]) => sum + len, 0);

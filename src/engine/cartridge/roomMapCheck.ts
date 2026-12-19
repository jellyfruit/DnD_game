import { RefCheck } from './refContext';
import type { Cartridge, CartridgeError, RoomMapData } from './types';

export const MAP_MIN = 5;
export const MAP_MAX = 32;
const CELLS = new Set(['#', '.', '+']);

/** Which encounter kinds each map thing may point to (M4, M5). */
const ENCOUNTER_KINDS = {
  monster: ['minion', 'elite', 'boss'],
  chest: ['treasure'],
  event: ['event'],
  puzzle: ['puzzle'],
} as const;

const at = (rows: readonly string[], x: number, y: number): string | undefined => rows[y]?.[x];

/** Rows: same length, known characters, size limits. Returns false when the grid is unusable. */
function checkRows(r: RefCheck, rows: readonly string[]): boolean {
  const width = rows[0]?.length ?? 0;
  const before = r.errors.length;
  rows.forEach((row, y) => {
    if (row.length !== width)
      r.fail(
        `rows[${y}]`,
        `is ${row.length} cells ${row.length > width ? 'long' : 'short'}, but the first row has ${width}. Make every row the same length.`,
      );
    const bad = [...row].findIndex((ch) => !CELLS.has(ch));
    if (bad >= 0)
      r.fail(
        `rows[${y}]`,
        `"${row[bad]}" at column ${bad} is not a map cell. Use "#" (wall), "." (floor) or "+" (door).`,
      );
  });
  for (const [n, what] of [
    [rows.length, 'rows'],
    [width, 'columns'],
  ] as const) {
    if (n < MAP_MIN || n > MAP_MAX)
      r.fail('rows', `the map has ${n} ${what}. Use ${MAP_MIN} to ${MAP_MAX}.`);
  }
  return r.errors.length === before;
}

function checkThings(r: RefCheck, c: Cartridge, map: RoomMapData): void {
  const { rows, things } = map;
  r.duplicates(
    'things',
    things.map((t) => t.id),
  );
  const taken = new Map<string, number>();
  things.forEach((t, i) => {
    const p = `things[${i}]`;
    const cell = at(rows, t.x, t.y);
    if (cell === undefined) {
      r.fail(
        p,
        `(${t.x}, ${t.y}) is outside the map. Use x 0-${(rows[0]?.length ?? 1) - 1}, y 0-${rows.length - 1}.`,
      );
      return;
    }
    if (t.kind === 'door' && cell !== '+')
      r.fail(p, `a door must stand on a "+" cell, but (${t.x}, ${t.y}) is "${cell}".`);
    if (t.kind !== 'door' && cell !== '.')
      r.fail(
        p,
        `(${t.x}, ${t.y}) is ${cell === '#' ? 'a wall' : 'a door'}. Put the ${t.kind} on floor (".").`,
      );
    const key = `${t.x},${t.y}`;
    const other = taken.get(key);
    if (other !== undefined)
      r.fail(p, `is on the same cell as things[${other}]. Only one thing per cell.`);
    else taken.set(key, i);
    if (t.kind === 'note') {
      r.text(`${p}.text`, t.text);
      r.effects(`${p}.effects`, t.effects);
    } else if (t.kind === 'door') {
      if (t.opensWhen !== undefined) r.condition(`${p}.opensWhen`, t.opensWhen);
    } else if (t.kind in ENCOUNTER_KINDS && 'encounter' in t) {
      const enc = c.byId.encounters[t.encounter];
      const allowed: readonly string[] = ENCOUNTER_KINDS[t.kind];
      if (enc === undefined) r.ref(`${p}.encounter`, t.encounter, 'encounter', c.byId.encounters);
      else if (!allowed.includes(enc.kind))
        r.fail(
          `${p}.encounter`,
          `a ${t.kind} needs a ${allowed.join(' / ')} encounter, but "${t.encounter}" is "${enc.kind}".`,
        );
    }
  });
  if (!things.some((t) => t.kind === 'camp'))
    r.fail(
      'things',
      'the map has no camp. Add at least one thing with kind "camp"; the party starts at the first one.',
    );
}

/** Every floor and door cell must be reachable from the first camp, stepping N/E/S/W. */
function checkReach(r: RefCheck, map: RoomMapData): void {
  const camp = map.things.find((t) => t.kind === 'camp');
  if (camp === undefined || at(map.rows, camp.x, camp.y) !== '.') return;
  const seen = new Set([`${camp.x},${camp.y}`]);
  const queue = [[camp.x, camp.y] as const];
  for (let q = queue.shift(); q !== undefined; q = queue.shift()) {
    for (const [dx, dy] of [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ] as const) {
      const x = q[0] + dx;
      const y = q[1] + dy;
      const cell = at(map.rows, x, y);
      if ((cell === '.' || cell === '+') && !seen.has(`${x},${y}`)) {
        seen.add(`${x},${y}`);
        queue.push([x, y]);
      }
    }
  }
  map.rows.forEach((row, y) => {
    const lost = [...row].flatMap((ch, x) => (ch !== '#' && !seen.has(`${x},${y}`) ? [x] : []));
    if (lost.length > 0)
      r.fail(
        `rows[${y}]`,
        `column${lost.length > 1 ? 's' : ''} ${lost.join(', ')} cannot be reached from the first camp. Open a path or make ${lost.length > 1 ? 'them walls' : 'it a wall'}.`,
      );
  });
}

function checkRooms(r: RefCheck, map: RoomMapData): void {
  const width = map.rows[0]?.length ?? 0;
  r.duplicates(
    'rooms',
    map.rooms.map((x) => x.id),
  );
  map.rooms.forEach((room, i) => {
    r.text(`rooms[${i}].name`, room.name);
    if (room.x + room.w > width || room.y + room.h > map.rows.length)
      r.fail(
        `rooms[${i}]`,
        `reaches outside the ${width} x ${map.rows.length} map. Make it smaller or move it.`,
      );
  });
}

/** Map checks that need more than the schema: geometry and references (M1). */
export function checkRoomMap(c: Cartridge, file: string): CartridgeError[] {
  const map = c.map;
  if (map === undefined) return [];
  const r = new RefCheck(c, file);
  if (!checkRows(r, map.rows)) return r.errors;
  checkRooms(r, map);
  checkThings(r, c, map);
  if (r.errors.length === 0) checkReach(r, map);
  return r.errors;
}

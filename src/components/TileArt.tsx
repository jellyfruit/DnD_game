import type { Exits } from '../engine/core';

type Kind = 'camp' | 'corridor' | 'room' | 'story';

/** [x, y, w, h] of the path from the centre to each edge: north, east, south, west. */
const ARMS: [number, number, number, number][] = [
  [35, 0, 30, 50],
  [50, 35, 50, 30],
  [35, 50, 30, 50],
  [0, 35, 50, 30],
];

/** Door gap through the wall, with a stub of path out to the edge, per exit. */
const DOORS: [number, number, number, number][] = [
  [35, 0, 30, 16],
  [84, 35, 16, 30],
  [35, 84, 30, 16],
  [0, 35, 16, 30],
];

/** Road and room drawing for one tile; colours come from CSS variables. */
export function TileArt({ kind, exits }: { kind: Kind; exits: Exits }) {
  const open = ARMS.filter((_, i) => exits[i]);
  const doors = DOORS.filter((_, i) => exits[i]);
  const room = kind !== 'corridor';
  return (
    <svg class="tile-art" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <rect class="art-rock" x="0" y="0" width="100" height="100" />
      {room ? (
        <>
          <rect
            class={kind === 'camp' ? 'art-camp' : 'art-floor'}
            x="4"
            y="4"
            width="92"
            height="92"
          />
          <rect class="art-wall" x="4" y="4" width="92" height="92" />
          {doors.map(([x, y, w, h]) => (
            <rect key={`d${x}-${y}`} class="art-path" x={x} y={y} width={w} height={h} />
          ))}
        </>
      ) : (
        <>
          {open.map(([x, y, w, h]) => (
            <rect key={`${x}-${y}`} class="art-path" x={x} y={y} width={w} height={h} />
          ))}
          <rect class="art-path" x="35" y="35" width="30" height="30" rx="6" />
        </>
      )}
    </svg>
  );
}

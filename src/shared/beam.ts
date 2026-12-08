import type { Board, Dir, Mirror, Mirrors } from './coast.ts';
import { DIRS, STEP, cellXY } from './coast.ts';

// Where a beam travelling in `dir` goes after hitting a mirror.
// "/" runs from bottom-left to top-right; "\" from top-left to bottom-right.
const REFLECT: Readonly<Record<Mirror, Readonly<Record<Dir, Dir>>>> = {
  '/': { N: 'E', E: 'N', S: 'W', W: 'S' },
  '\\': { N: 'W', W: 'N', S: 'E', E: 'S' },
};

// A crystal sends the beam out both sides, at right angles to how it came in.
const SPLIT: Readonly<Record<Dir, readonly [Dir, Dir]>> = {
  N: ['W', 'E'],
  S: ['E', 'W'],
  E: ['N', 'S'],
  W: ['S', 'N'],
};

export const reflect = (mirror: Mirror, dir: Dir): Dir => REFLECT[mirror][dir];

// Half of a cell's beam: "in" runs from the edge the beam entered to the
// centre, "out" from the centre to the edge it leaves by. Drawing every half
// draws the whole beam.
export type BeamHalf = { cell: number; dir: Dir; part: 'in' | 'out' };

export type Trace = {
  halves: BeamHalf[];
  litShips: ReadonlySet<number>;
  // Pirate ships the beam reaches. While there is one, the coast is not solved.
  spotted: ReadonlySet<number>;
  // Water cells in the order the beam first reaches them. The solver uses this.
  waterOrder: number[];
  solved: boolean;
};

export const traceBeam = (board: Board, mirrors: Mirrors): Trace => {
  const { size, tiles, lighthouse } = board;
  const halves: BeamHalf[] = [];
  const litShips = new Set<number>();
  const spotted = new Set<number>();
  const waterOrder: number[] = [];
  const seenWater = new Set<number>();
  const visited = new Set<number>();

  // Each entry is a beam about to enter (x, y) travelling in `dir`.
  const queue: Array<[number, number, Dir]> = [];
  const send = (cell: number, dir: Dir) => {
    const [x, y] = cellXY(size, cell);
    const [dx, dy] = STEP[dir];
    halves.push({ cell, dir, part: 'out' });
    queue.push([x + dx, y + dy, dir]);
  };

  send(lighthouse.cell, lighthouse.facing);

  for (let head = 0; head < queue.length; head++) {
    const entry = queue[head];
    if (!entry) break;
    const [x, y, dir] = entry;
    if (x < 0 || y < 0 || x >= size || y >= size) continue;

    const cell = y * size + x;
    // A beam can loop between mirrors; each (cell, direction) is followed once.
    const key = cell * 4 + DIRS.indexOf(dir);
    if (visited.has(key)) continue;
    visited.add(key);

    const kind = tiles[cell];
    if (kind === 'rock' || kind === 'lighthouse') continue;

    halves.push({ cell, dir, part: 'in' });

    if (kind === 'ship') {
      litShips.add(cell);
      send(cell, dir);
    } else if (kind === 'pirate') {
      // The pirates see the light; it goes no further.
      spotted.add(cell);
    } else if (kind === 'crystal') {
      for (const out of SPLIT[dir]) send(cell, out);
    } else {
      if (!seenWater.has(cell)) {
        seenWater.add(cell);
        waterOrder.push(cell);
      }
      const mirror = mirrors.get(cell);
      send(cell, mirror ? reflect(mirror, dir) : dir);
    }
  }

  return {
    halves,
    litShips,
    spotted,
    waterOrder,
    solved: litShips.size === board.ships.length && spotted.size === 0,
  };
};

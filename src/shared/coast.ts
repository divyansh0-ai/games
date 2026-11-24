// A coast is one puzzle: a square grid of water with a lighthouse, ships to
// light, and rocks and crystals in the way.
//
// Coasts are written as rows of characters so they are easy to make by hand:
//
//   .  water (mirrors can go here)
//   #  rock (stops the beam)
//   *  crystal (splits the beam to both sides)
//   o  ship (lit when the beam crosses it; the beam carries on)
//   ^ > v <  the lighthouse, facing up, right, down or left

export type Dir = 'N' | 'E' | 'S' | 'W';

export const DIRS: readonly Dir[] = ['N', 'E', 'S', 'W'];

export const STEP: Readonly<Record<Dir, readonly [number, number]>> = {
  N: [0, -1],
  E: [1, 0],
  S: [0, 1],
  W: [-1, 0],
};

export type Mirror = '/' | '\\';

export type TileKind = 'water' | 'rock' | 'crystal' | 'ship' | 'lighthouse';

// Mirror placements, keyed by cell index (y * size + x).
export type Mirrors = ReadonlyMap<number, Mirror>;

export type CoastData = {
  id: string;
  name: string;
  // The fewest mirrors that light every ship. Checked by the solver in tests.
  par: number;
  map: readonly string[];
  hint?: string;
};

export type Board = {
  size: number;
  tiles: readonly TileKind[];
  lighthouse: { cell: number; facing: Dir };
  ships: readonly number[];
};

const FACING: Readonly<Record<string, Dir>> = {
  '^': 'N',
  '>': 'E',
  v: 'S',
  '<': 'W',
};

const KIND: Readonly<Record<string, TileKind>> = {
  '.': 'water',
  '#': 'rock',
  '*': 'crystal',
  o: 'ship',
};

export const parseCoast = (map: readonly string[]): Board => {
  const size = map.length;
  if (size < 3) throw new Error('A coast needs at least 3 rows');

  const tiles: TileKind[] = [];
  const ships: number[] = [];
  let lighthouse: Board['lighthouse'] | null = null;

  map.forEach((row, y) => {
    if (row.length !== size) {
      throw new Error(`Row ${y} has ${row.length} tiles; expected ${size}`);
    }
    [...row].forEach((ch, x) => {
      const cell = y * size + x;
      const facing = FACING[ch];
      if (facing) {
        if (lighthouse) throw new Error('A coast has only one lighthouse');
        lighthouse = { cell, facing };
        tiles.push('lighthouse');
        return;
      }
      const kind = KIND[ch];
      if (!kind) throw new Error(`Unknown tile "${ch}" at ${x},${y}`);
      if (kind === 'ship') ships.push(cell);
      tiles.push(kind);
    });
  });

  if (!lighthouse) throw new Error('A coast needs a lighthouse');
  if (ships.length === 0) throw new Error('A coast needs at least one ship');

  return { size, tiles, lighthouse, ships };
};

export const cellXY = (size: number, cell: number): [number, number] => [
  cell % size,
  Math.floor(cell / size),
];

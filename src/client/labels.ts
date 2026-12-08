import type { Board, Mirrors, TileKind } from '../shared/coast.ts';
import { cellXY } from '../shared/coast.ts';

const LABEL: Readonly<Record<TileKind, string>> = {
  water: 'Water',
  rock: 'Rock',
  crystal: 'Crystal',
  ship: 'Ship',
  pirate: 'Pirate ship',
  lighthouse: 'Lighthouse',
};

// What a screen reader says for a tile, the same on the flat and 3D boards:
// "Water 3,4, mirror /".
export const tileLabel = (board: Board, cell: number, mirrors: Mirrors): string => {
  const [x, y] = cellXY(board.size, cell);
  const kind = board.tiles[cell] ?? 'water';
  const mirror = mirrors.get(cell);
  return `${LABEL[kind]} ${x + 1},${y + 1}${mirror ? `, mirror ${mirror}` : ''}`;
};

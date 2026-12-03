import type { Board, Mirror } from '../shared/coast.ts';
import { traceBeam } from '../shared/beam.ts';
import { solve } from '../shared/solver.ts';

// The very first coast a player opens points at one good place for a mirror,
// so they learn by doing instead of reading.

const KEY = 'lightkeeper.guided.v1';

export const needsGuide = () => {
  try {
    return localStorage.getItem(KEY) !== '1';
  } catch {
    return false;
  }
};

export const markGuided = () => {
  try {
    localStorage.setItem(KEY, '1');
  } catch {
    // Without storage the pointer may show again next time; that is fine.
  }
};

// The first water tile on the beam's path where a best solution puts a
// mirror. Placing one there visibly bends the light.
export type Guide = { cell: number; mirror: Mirror };

export const guideFor = (board: Board): Guide | null => {
  const result = solve(board, { maxNodes: 60_000 });
  if (result.status !== 'solved') return null;
  const { mirrors } = result.solution;
  const path = traceBeam(board, new Map()).waterOrder;
  const cell = path.find((c) => mirrors.has(c));
  const mirror = cell === undefined ? undefined : mirrors.get(cell);
  return cell === undefined || !mirror ? null : { cell, mirror };
};

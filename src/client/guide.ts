import type { Board } from '../shared/coast.ts';
import { traceBeam } from '../shared/beam.ts';
import { solve } from '../shared/solver.ts';

// A first-time player sees a pointer on one tile of their first coast, until
// their first tap. The flag lives in this browser only.
const KEY = 'lightkeeper.guided.v1';

export const needsGuide = (): boolean => {
  try {
    return localStorage.getItem(KEY) !== '1';
  } catch {
    // Storage is blocked: show the pointer, and the first tap hides it.
    return true;
  }
};

export const markGuided = () => {
  try {
    localStorage.setItem(KEY, '1');
  } catch {
    // Not remembered; the pointer may show again next time.
  }
};

// Where to point: follow the beam with no mirrors placed, and stop at the
// first tile where the solver's solution has a mirror. Solutions always have
// one on that path (see the note in shared/solver.ts).
export const guideCell = (board: Board): number | null => {
  const result = solve(board, { maxNodes: 60_000 });
  if (result.status !== 'solved') return null;
  const { mirrors } = result.solution;
  return traceBeam(board, new Map()).waterOrder.find((cell) => mirrors.has(cell)) ?? null;
};

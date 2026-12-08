import type { Board, Mirror } from './coast.ts';
import { traceBeam } from './beam.ts';

export type Solution = { par: number; mirrors: Map<number, Mirror> };

export type SolveOptions = {
  // Give up above this many mirrors. Coasts are meant to be small.
  maxMirrors?: number;
  // Give up after this many searched positions, so the editor never hangs.
  maxNodes?: number;
};

export type SolveResult =
  | { status: 'solved'; solution: Solution }
  | { status: 'unsolvable'; maxMirrors: number }
  | { status: 'too-hard'; nodes: number };

class NodeLimit extends Error {}

const MIRRORS: readonly Mirror[] = ['/', '\\'];

// Finds the fewest mirrors that light every ship and leave every pirate dark
// (the coast's par).
//
// Why searching along the beam is enough: take any solution and follow the
// beam with none of its mirrors placed. The first solution mirror the beam
// reaches is on that path, and every water cell the beam crossed before it
// must be empty. So we try each cell on the current path as the next mirror,
// and lock the cells before it as empty. Iterative deepening on the mirror
// count makes the first solution found a minimal one. Pirates change nothing
// here: a mirror placed before the beam reaches one can still steer it away,
// so only the final check (no pirate in the light) needs to know about them.
export const solve = (board: Board, options: SolveOptions = {}): SolveResult => {
  const maxMirrors = options.maxMirrors ?? 8;
  const maxNodes = options.maxNodes ?? 500_000;
  let nodes = 0;

  const search = (
    mirrors: Map<number, Mirror>,
    lockedBefore: ReadonlySet<number>,
    budget: number
  ): Map<number, Mirror> | null => {
    nodes++;
    if (nodes > maxNodes) throw new NodeLimit();

    const trace = traceBeam(board, mirrors);
    if (trace.solved) return mirrors;
    if (budget === 0) return null;

    const locked = new Set(lockedBefore);
    for (const cell of trace.waterOrder) {
      if (mirrors.has(cell) || locked.has(cell)) continue;
      for (const mirror of MIRRORS) {
        const next = new Map(mirrors).set(cell, mirror);
        const found = search(next, locked, budget - 1);
        if (found) return found;
      }
      // Any later choice means this cell stayed empty.
      locked.add(cell);
    }
    return null;
  };

  try {
    for (let par = 0; par <= maxMirrors; par++) {
      const mirrors = search(new Map(), new Set(), par);
      if (mirrors) return { status: 'solved', solution: { par, mirrors } };
    }
  } catch (error) {
    if (error instanceof NodeLimit) return { status: 'too-hard', nodes };
    throw error;
  }
  return { status: 'unsolvable', maxMirrors };
};

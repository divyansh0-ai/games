import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Board, Mirror } from '../shared/coast.ts';
import { parseCoast } from '../shared/coast.ts';
import { reflect, traceBeam } from '../shared/beam.ts';
import { solve } from '../shared/solver.ts';
import { COASTS } from '../shared/coasts.ts';

const none = new Map<number, Mirror>();

describe('parseCoast', () => {
  it('reads tiles, ships and the lighthouse', () => {
    const board = parseCoast(['>.o', '.#.', '*..']);
    assert.equal(board.size, 3);
    assert.deepEqual(board.lighthouse, { cell: 0, facing: 'E' });
    assert.deepEqual(board.ships, [2]);
    assert.equal(board.tiles[4], 'rock');
    assert.equal(board.tiles[6], 'crystal');
  });

  it('rejects broken coasts', () => {
    assert.throws(() => parseCoast(['...', '...', '..o']), /lighthouse/);
    assert.throws(() => parseCoast(['>..', '...', '...']), /ship/);
    assert.throws(() => parseCoast(['>.o', '..', '...']), /Row 1/);
    assert.throws(() => parseCoast(['>.o', '.x.', '...']), /Unknown tile/);
    assert.throws(() => parseCoast(['>.o', '...', '..<']), /one lighthouse/);
  });
});

describe('pirates', () => {
  it('are read from the map', () => {
    const board = parseCoast(['>.p', '...', '..o']);
    assert.deepEqual(board.pirates, [2]);
    assert.equal(board.tiles[2], 'pirate');
  });

  it('stop the beam, and a pirate in the light means not solved', () => {
    const board = parseCoast(['>p.o', '....', '....', '....']);
    const trace = traceBeam(board, none);
    assert.deepEqual([...trace.spotted], [1]);
    assert.equal(trace.litShips.size, 0);
    assert.equal(trace.solved, false);
  });

  it('spoil a solve even when every ship is lit', () => {
    // The crystal sends light both ways: onto the ship and onto the pirate.
    const board = parseCoast(['...', 'p*o', '.^.']);
    const trace = traceBeam(board, none);
    assert.deepEqual([...trace.litShips], [5]);
    assert.deepEqual([...trace.spotted], [3]);
    assert.equal(trace.solved, false);
  });

  it('can be steered around', () => {
    const board = parseCoast(['>.p', '...', '.o.']);
    const trace = traceBeam(board, new Map<number, Mirror>([[1, '\\']]));
    assert.equal(trace.spotted.size, 0);
    assert.equal(trace.solved, true);
    const result = solve(board);
    assert.equal(result.status, 'solved');
    if (result.status === 'solved') assert.equal(result.solution.par, 1);
  });
});

describe('reflect', () => {
  it('bends the beam a quarter turn', () => {
    assert.equal(reflect('/', 'E'), 'N');
    assert.equal(reflect('/', 'S'), 'W');
    assert.equal(reflect('\\', 'E'), 'S');
    assert.equal(reflect('\\', 'N'), 'W');
  });
});

describe('traceBeam', () => {
  it('lights a ship in a straight line and passes through it', () => {
    const board = parseCoast(['>.o.', '....', '....', '....']);
    const trace = traceBeam(board, none);
    assert.equal(trace.solved, true);
    assert.deepEqual(trace.waterOrder, [1, 3]);
  });

  it('stops at rocks', () => {
    const board = parseCoast(['>#o', '...', '...']);
    assert.equal(traceBeam(board, none).solved, false);
  });

  it('follows mirrors', () => {
    const board = parseCoast(['...o', '....', '....', '>...']);
    const mirrors = new Map<number, Mirror>([[15, '/']]);
    assert.equal(traceBeam(board, mirrors).solved, true);
  });

  it('splits at crystals', () => {
    const board = parseCoast(['.o.', 'o*o', '.^.']);
    const trace = traceBeam(board, none);
    assert.deepEqual([...trace.litShips].sort(), [3, 5]);
  });

  it('ends when a split beam comes back round to its crystal', () => {
    // The left half of the split is mirrored back up into the crystal from
    // below, which splits it again onto paths already followed.
    const board = parseCoast(['..v..', '.....', '..*..', '.....', 'o....']);
    const mirrors = new Map<number, Mirror>([
      [11, '/'],
      [16, '\\'],
      [17, '/'],
    ]);
    const trace = traceBeam(board, mirrors);
    assert.equal(trace.solved, false);
    assert.ok(
      trace.halves.some((h) => h.cell === 12 && h.dir === 'N' && h.part === 'in'),
      'the beam should re-enter the crystal from below'
    );
  });
});

// Tries every mix of empty, "/" and "\" on every water cell.
const bruteForcePar = (board: Board): number | null => {
  const water = board.tiles.flatMap((kind, cell) => (kind === 'water' ? [cell] : []));
  let best: number | null = null;
  const options: Array<Mirror | null> = [null, '/', '\\'];
  const total = 3 ** water.length;
  for (let n = 0; n < total; n++) {
    const mirrors = new Map<number, Mirror>();
    let rest = n;
    for (const cell of water) {
      const option = options[rest % 3];
      rest = Math.floor(rest / 3);
      if (option) mirrors.set(cell, option);
    }
    if (best !== null && mirrors.size >= best) continue;
    if (traceBeam(board, mirrors).solved) best = mirrors.size;
  }
  return best;
};

// Small seeded random generator so failures can be replayed.
const random = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 2 ** 32;
  return seed / 2 ** 32;
};

// Builds small random coasts from `pick` and checks the solver's par against
// trying everything.
const checkAgainstBruteForce = (seed: number, pick: (r: number) => string, needs: string[]) => {
  const next = random(seed);
  let checked = 0;
  while (checked < 40) {
    const tiles = Array.from({ length: 16 }, () => pick(next()));
    const lighthouseAt = Math.floor(next() * 16);
    tiles[lighthouseAt] = '>v<^'[Math.floor(next() * 4)] ?? '>';
    if (!needs.every((tile) => tiles.includes(tile))) continue;
    const water = tiles.filter((t) => t === '.').length;
    if (water > 10) continue;
    const map = [0, 1, 2, 3].map((y) => tiles.slice(y * 4, y * 4 + 4).join(''));
    const board = parseCoast(map);

    const expected = bruteForcePar(board);
    const result = solve(board, { maxMirrors: 10 });
    if (expected === null) {
      assert.equal(result.status, 'unsolvable', map.join('/'));
    } else {
      assert.equal(result.status, 'solved', map.join('/'));
      if (result.status === 'solved') {
        assert.equal(result.solution.par, expected, map.join('/'));
        assert.equal(traceBeam(board, result.solution.mirrors).solved, true);
      }
    }
    checked++;
  }
};

describe('solve', () => {
  it('finds the same par as trying everything, on small random coasts', () => {
    checkAgainstBruteForce(7, (r) => (r < 0.12 ? '#' : r < 0.2 ? '*' : r < 0.32 ? 'o' : '.'), ['o']);
  });

  it('finds the same par as trying everything when pirates are about', () => {
    checkAgainstBruteForce(
      11,
      (r) => (r < 0.1 ? '#' : r < 0.17 ? '*' : r < 0.27 ? 'p' : r < 0.38 ? 'o' : '.'),
      ['o', 'p']
    );
  });

  it('reports a node limit instead of hanging', () => {
    const board = parseCoast(COASTS.find((coast) => coast.id === 'twin-crystals')?.map ?? []);
    const result = solve(board, { maxNodes: 10 });
    assert.equal(result.status, 'too-hard');
  });
});

describe('starter coasts', () => {
  for (const coast of COASTS) {
    it(`${coast.name} has par ${coast.par}`, () => {
      const result = solve(parseCoast(coast.map));
      assert.equal(result.status, 'solved');
      if (result.status === 'solved') assert.equal(result.solution.par, coast.par);
    });
  }

  it('have unique ids', () => {
    const ids = COASTS.map((coast) => coast.id);
    assert.equal(new Set(ids).size, ids.length);
  });
});

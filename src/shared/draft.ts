import type { CoastData, Mirror } from './coast.ts';
import { parseCoast } from './coast.ts';
import { solve } from './solver.ts';

// Rules for coasts players build in the editor. The client runs these for
// instant feedback; the server runs them again before publishing anything.

export const EDITOR_SIZE = 7;
export const NAME_MAX = 32;
export const MAX_SHIPS = 8;
export const MAX_PAR = 8;
// Enough for any reasonable 7×7 coast, small enough to stay quick on a phone.
export const DRAFT_MAX_NODES = 150_000;

export const emptyDraft = (): string[] =>
  Array.from({ length: EDITOR_SIZE }, () => '.'.repeat(EDITOR_SIZE));

const ALLOWED = /^[.#*op^>v<]+$/;

export const cleanName = (raw: unknown): string | null => {
  if (typeof raw !== 'string') return null;
  // Collapse whitespace and drop control characters.
  const name = raw.replace(/\p{Cc}/gu, '').replace(/\s+/g, ' ').trim();
  if (name.length === 0 || name.length > NAME_MAX) return null;
  return name;
};

export type DraftCheck =
  | { ok: true; coast: CoastData; solution: Map<number, Mirror> }
  | { ok: false; problem: string; solution: Map<number, Mirror> | null };

const problem = (text: string, solution: Map<number, Mirror> | null = null): DraftCheck => ({
  ok: false,
  problem: text,
  solution,
});

// Checks the board first, then the name, so the editor shows board problems
// while the player is still building.
export const checkDraft = (name: unknown, map: unknown): DraftCheck => {
  if (
    !Array.isArray(map) ||
    map.length !== EDITOR_SIZE ||
    !map.every(
      (row): row is string =>
        typeof row === 'string' && row.length === EDITOR_SIZE && ALLOWED.test(row)
    )
  ) {
    return problem(`A coast is ${EDITOR_SIZE} rows of ${EDITOR_SIZE} tiles.`);
  }

  let board;
  try {
    board = parseCoast(map);
  } catch (error) {
    return problem(error instanceof Error ? `${error.message}.` : 'This coast is not valid.');
  }
  if (board.ships.length > MAX_SHIPS) return problem(`Use at most ${MAX_SHIPS} ships.`);

  const result = solve(board, { maxMirrors: MAX_PAR, maxNodes: DRAFT_MAX_NODES });
  if (result.status === 'too-hard') {
    return problem('Too tangled for the checker. Try fewer crystals or less open water.');
  }
  if (result.status === 'unsolvable') {
    const dark = board.pirates.length > 0 ? ' and keep the pirates dark' : '';
    return problem(`No way to light every ship${dark} with ${MAX_PAR} mirrors or fewer.`);
  }
  const { par, mirrors } = result.solution;
  if (par === 0) {
    return problem('The light already reaches every ship. Make the keeper work for it.', mirrors);
  }

  const cleaned = cleanName(name);
  if (!cleaned) return problem(`Give your coast a name (up to ${NAME_MAX} characters).`, mirrors);

  return { ok: true, coast: { id: 'draft', name: cleaned, par, map: [...map] }, solution: mirrors };
};

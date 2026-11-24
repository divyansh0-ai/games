import type { ReactNode } from 'react';
import { useMemo, useState } from 'react';
import type { CoastData, Mirror, Mirrors } from '../shared/coast.ts';
import { parseCoast } from '../shared/coast.ts';
import { traceBeam } from '../shared/beam.ts';
import { CoastBoard } from './CoastBoard.tsx';

// Each tap cycles a water tile: empty, "/", "\", empty.
const NEXT: Readonly<Record<Mirror, Mirror | null>> = { '/': '\\', '\\': null };

export const WIDTH = 'w-full max-w-[min(92vw,64vh)]';

export const PRIMARY =
  'h-10 rounded-full bg-[#ffd66e] text-[#1b1606] font-semibold cursor-pointer hover:bg-[#ffe08d] disabled:opacity-40 disabled:cursor-default';
export const QUIET =
  'h-10 rounded-full text-[#b7c6d9] hover:bg-white/10 cursor-pointer';
export const PILL =
  'h-9 px-4 rounded-full border border-[#2a4468] text-sm text-[#b7c6d9] hover:bg-white/10 cursor-pointer disabled:opacity-30 disabled:cursor-default';
export const ROUND =
  'w-9 h-9 rounded-full text-lg text-[#9fb3cc] hover:bg-white/10 disabled:opacity-30 cursor-pointer';

const verdict = (used: number, par: number) => {
  if (used <= par) return 'Perfect. You matched par.';
  return `${used - par} over par. Can it be done with ${par}?`;
};

type Props = {
  coast: CoastData;
  // Small line above the coast's name.
  kicker: string;
  left: ReactNode;
  right: ReactNode;
  best: number | null;
  // Other players' mirror counts per cell, offered once this player has a best.
  heat: Readonly<Record<string, number>> | null;
  onSolved: (mirrors: Mirrors) => void;
  // Extra content and buttons on the "All ships lit" card.
  summary: ReactNode;
  cardActions: ReactNode;
  footerActions: ReactNode;
};

export const PlayView = (props: Props) => {
  const { coast, kicker, left, right, best, heat, onSolved, summary, cardActions } = props;
  const [mirrors, setMirrors] = useState<Mirrors>(new Map());
  const [cardOpen, setCardOpen] = useState(false);
  const [showHeat, setShowHeat] = useState(false);

  const board = useMemo(() => parseCoast(coast.map), [coast]);
  const trace = useMemo(() => traceBeam(board, mirrors), [board, mirrors]);
  const canShowHeat = heat !== null && best !== null;

  const tap = (cell: number) => {
    const current = mirrors.get(cell);
    const nextMirror = current ? NEXT[current] : '/';
    const next = new Map(mirrors);
    if (nextMirror) next.set(cell, nextMirror);
    else next.delete(cell);
    setMirrors(next);

    if (!traceBeam(board, next).solved) return;
    // Report and show the card when the coast first lights up, or when a
    // mirror is taken away and it still does (a cheaper solution).
    if (!trace.solved || next.size < mirrors.size) {
      setShowHeat(false);
      setCardOpen(true);
      onSolved(next);
    }
  };

  return (
    <div className="flex flex-col items-center h-full min-h-screen bg-[#0a1424] text-[#e8eef7] px-4 py-3 gap-3 overflow-hidden">
      <header className={`${WIDTH} flex items-center justify-between gap-2`}>
        <div className="w-9 shrink-0">{left}</div>
        <div className="text-center min-w-0">
          <p className="text-[11px] uppercase tracking-[0.18em] text-[#7f93ad] truncate">{kicker}</p>
          <h1 className="text-lg font-semibold truncate">{coast.name}</h1>
        </div>
        <div className="w-9 shrink-0 flex justify-end">{right}</div>
      </header>

      <div className={`${WIDTH} flex justify-between text-sm text-[#b7c6d9]`}>
        <span>
          Ships lit{' '}
          <strong className="text-[#ffd66e]">
            {trace.litShips.size}/{board.ships.length}
          </strong>
        </span>
        <span>
          Mirrors <strong className="text-white">{mirrors.size}</strong>
          <span className="text-[#7f93ad]"> · par {coast.par}</span>
          {best !== null && <span className="text-[#7f93ad]"> · best {best}</span>}
        </span>
      </div>

      <main className={`relative ${WIDTH} aspect-square`}>
        <CoastBoard
          board={board}
          trace={trace}
          mirrors={mirrors}
          onTap={tap}
          heat={showHeat ? heat : null}
          editing={false}
        />

        {cardOpen && (
          <div
            className="absolute inset-0 flex items-center justify-center bg-[#0a1424]/70 backdrop-blur-[2px] rounded-xl"
            role="dialog"
            aria-label="Coast lit"
          >
            <div className="w-[86%] rounded-2xl bg-[#13233b] border border-[#2a4468] p-5 text-center shadow-2xl">
              <p className="text-[11px] uppercase tracking-[0.18em] text-[#ffd66e]">All ships lit</p>
              <p className="mt-2 text-3xl font-semibold">
                {mirrors.size}{' '}
                <span className="text-base font-normal text-[#9fb3cc]">
                  {mirrors.size === 1 ? 'mirror' : 'mirrors'}
                </span>
              </p>
              <p className="mt-1 text-sm text-[#b7c6d9]">{verdict(mirrors.size, coast.par)}</p>
              {summary}
              <div className="mt-4 flex flex-col gap-2">
                {cardActions}
                {canShowHeat && (
                  <button
                    className={PRIMARY}
                    onClick={() => {
                      setShowHeat(true);
                      setCardOpen(false);
                    }}
                  >
                    See where others put mirrors
                  </button>
                )}
                <button className={QUIET} onClick={() => setCardOpen(false)}>
                  {mirrors.size > coast.par ? 'Try for par' : 'Back to the coast'}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      <footer className={`${WIDTH} flex items-center justify-between gap-3`}>
        <p className="text-sm text-[#9fb3cc] min-h-[1.25rem]">
          {showHeat ? 'Brighter tiles held more players’ mirrors.' : (coast.hint ?? '')}
        </p>
        <div className="flex shrink-0 gap-2">
          {canShowHeat && !cardOpen && (
            <button className={PILL} onClick={() => setShowHeat((on) => !on)} aria-pressed={showHeat}>
              {showHeat ? 'Hide others' : 'Others'}
            </button>
          )}
          {props.footerActions}
          <button
            className={PILL}
            onClick={() => {
              setMirrors(new Map());
              setCardOpen(false);
            }}
            disabled={mirrors.size === 0}
          >
            Clear
          </button>
        </div>
      </footer>
    </div>
  );
};

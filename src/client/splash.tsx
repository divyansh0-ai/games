import './index.css';

import { requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { PuzzleResponse } from '../shared/api.ts';
import type { Board } from '../shared/coast.ts';
import { STEP, cellXY, parseCoast } from '../shared/coast.ts';
import { dayNumber, formatDay } from '../shared/daily.ts';
import type { Sky } from '../shared/sky.ts';
import { skyFor } from '../shared/sky.ts';
import { liveName, liveStyle } from '../shared/skies.ts';
import { readFixedHour } from './clock.ts';
import { fetchPuzzle } from './api.ts';

// The small view shown in the feed. It loads the post's coast to show what
// tonight's puzzle looks like and how others did, but none of the game: the
// 3D coast only loads once the player opens it.

type State = { status: 'loading' } | { status: 'ready'; puzzle: PuzzleResponse } | { status: 'offline' };

const COLORS = {
  water: '#14294a',
  lighthouse: '#ffd66e',
  beam: '#ffe9a3',
  rock: '#5d6878',
  crystal: '#8fe9ff',
  ship: '#e8eef7',
  pirateSail: '#1e2027',
  pirateHem: '#8a93a6',
  pirateHull: '#6a3a2c',
};

// The coast in miniature: where the lighthouse, rocks, crystals and ships
// are, and which way the light starts. No mirrors, so nothing is given away.
const CoastMap = ({ board, sky }: { board: Board; sky: Sky }) => {
  const { size, tiles, lighthouse } = board;
  const tile = liveStyle(sky, new Date()).tile;
  const water = typeof tile === 'string' ? tile : COLORS.water;
  const [lx, ly] = cellXY(size, lighthouse.cell);
  const [dx, dy] = STEP[lighthouse.facing];
  return (
    <svg
      viewBox={`-0.1 -0.1 ${size + 0.2} ${size + 0.2}`}
      className="w-28 h-28 shrink-0 drop-shadow-[0_0_18px_rgba(255,214,110,0.12)]"
      role="img"
      aria-label="A map of the coast"
    >
      {tiles.map((kind, cell) => {
        const [x, y] = cellXY(size, cell);
        return (
          <g key={cell} transform={`translate(${x + 0.5} ${y + 0.5})`}>
            <rect x={-0.45} y={-0.45} width={0.9} height={0.9} rx={0.16} fill={water} />
            {kind === 'rock' && (
              <polygon points="-0.3,0.18 -0.12,-0.28 0.2,-0.24 0.32,0.16 0.04,0.3" fill={COLORS.rock} />
            )}
            {kind === 'crystal' && (
              <polygon points="0,-0.34 0.22,0 0,0.34 -0.22,0" fill={COLORS.crystal} />
            )}
            {kind === 'pirate' && (
              <>
                <rect
                  x={-0.22}
                  y={-0.34}
                  width={0.44}
                  height={0.38}
                  rx={0.04}
                  fill={COLORS.pirateSail}
                  stroke={COLORS.pirateHem}
                  strokeWidth={0.05}
                />
                <circle cx={0} cy={-0.17} r={0.08} fill={COLORS.ship} />
                <path d="M-0.32 0.12 H0.34 L0.24 0.3 H-0.22 Z" fill={COLORS.pirateHull} />
              </>
            )}
            {kind === 'ship' && (
              <>
                <polygon points="0.02,-0.34 0.02,0.1 0.28,0.1" fill={COLORS.ship} />
                <polygon points="-0.04,-0.24 -0.04,0.1 -0.24,0.1" fill={COLORS.ship} opacity={0.75} />
                <path d="M-0.32 0.16 H0.34 L0.24 0.3 H-0.22 Z" fill="#8a6a4a" />
              </>
            )}
          </g>
        );
      })}
      {lighthouse.cell >= 0 && (
        <>
          <line
            x1={lx + 0.5}
            y1={ly + 0.5}
            x2={lx + 0.5 + dx * 1.3}
            y2={ly + 0.5 + dy * 1.3}
            stroke={COLORS.beam}
            strokeWidth={0.16}
            strokeLinecap="round"
            opacity={0.7}
          />
          <circle cx={lx + 0.5} cy={ly + 0.5} r={0.3} fill={COLORS.lighthouse} />
          <circle cx={lx + 0.5} cy={ly + 0.5} r={0.13} fill="#fff6d8" />
        </>
      )}
    </svg>
  );
};

const Lighthouse = () => (
  <svg viewBox="0 0 120 80" className="w-36 h-auto" aria-hidden="true">
    <polygon points="60,14 120,0 120,28" fill="#ffe9a3" opacity="0.25" />
    <polygon points="52,76 68,76 64,26 56,26" fill="#e8e2d4" />
    <polygon points="54,60 66,60 65,50 55,50" fill="#c2453b" />
    <rect x="55" y="14" width="10" height="11" rx="2" fill="#ffe9a3" />
    <polygon points="53,14 67,14 60,7" fill="#c2453b" />
    <path d="M0 74 Q 15 70 30 74 T 60 74 T 90 74 T 120 74 V80 H0 Z" fill="#10223b" />
  </svg>
);

const BUTTON =
  'h-10 px-6 rounded-full bg-[#ffd66e] text-[#1b1606] font-semibold cursor-pointer hover:bg-[#ffe08d] shadow-[0_0_24px_rgba(255,214,110,0.25)]';

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

const kicker = (puzzle: PuzzleResponse) => {
  if (puzzle.kind === 'community') return `A coast by u/${puzzle.author ?? 'someone'}`;
  if (!puzzle.day) return "Tonight's coast";
  const number = dayNumber(puzzle.day) + 1;
  const label = puzzle.isToday ? "Tonight's coast" : 'Coast';
  return number > 0
    ? `${label} #${number} · ${formatDay(puzzle.day)}`
    : `${label} · ${formatDay(puzzle.day)}`;
};

const play = (event: MouseEvent) => {
  try {
    requestExpandedMode(event, 'game');
  } catch (error) {
    console.warn('Could not open the game:', error);
  }
};

const Live = ({ puzzle, sky }: { puzzle: PuzzleResponse; sky: Sky }) => {
  const board = parseCoast(puzzle.coast.map);
  const { solvers, atPar } = puzzle.stats;
  const played = puzzle.best !== null;
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-4 animate-fade-in">
      <CoastMap board={board} sky={sky} />
      <div className="flex flex-col items-center sm:items-start text-center sm:text-left gap-1 min-w-0 max-w-64">
        <p className="text-[11px] uppercase tracking-[0.18em] text-[#7f93ad]">{kicker(puzzle)}</p>
        <h1 className="text-2xl font-semibold leading-tight">{puzzle.coast.name}</h1>
        <p className="text-sm text-[#b7c6d9]">
          {liveName(sky, new Date())} · par {puzzle.coast.par} ·{' '}
          {solvers === 0
            ? 'be the first to light it'
            : `${plural(solvers, 'keeper', 'keepers')} lit it, ${atPar} at par`}
        </p>
        {(played || puzzle.streak > 0) && (
          <p className="text-sm text-[#ffd66e]">
            {played && `Your best: ${plural(puzzle.best ?? 0, 'mirror', 'mirrors')}`}
            {played && puzzle.streak > 0 && ' · '}
            {puzzle.streak > 0 && `${plural(puzzle.streak, 'night', 'nights')} in a row`}
          </p>
        )}
        <button className={`${BUTTON} mt-2`} onClick={(e) => play(e.nativeEvent)}>
          {played ? 'Back to the coast' : 'Light the coast'}
        </button>
      </div>
    </div>
  );
};

const Offline = () => (
  <>
    <Lighthouse />
    <div className="text-center">
      <h1 className="text-2xl font-semibold">Lightkeeper</h1>
      <p className="mt-1 text-sm text-[#9fb3cc]">Bend the light. Bring every ship home.</p>
    </div>
    <button className={BUTTON} onClick={(e) => play(e.nativeEvent)}>
      Light the coast
    </button>
  </>
);

export const Splash = () => {
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    let live = true;
    fetchPuzzle()
      .then((puzzle) => {
        if (live) setState({ status: 'ready', puzzle });
      })
      .catch(() => {
        if (live) setState({ status: 'offline' });
      });
    return () => {
      live = false;
    };
  }, []);

  // The card takes the colours of the coast's sky.
  const sky = state.status === 'ready' ? skyFor(state.puzzle.coast) : 'night';
  const { glow, page } = liveStyle(sky, new Date());

  return (
    <div
      className="flex flex-col justify-center items-center min-h-screen gap-4 px-4 py-4 text-[#e8eef7]"
      style={{ background: `radial-gradient(ellipse at top, ${glow} 0%, ${page} 70%)` }}
    >
      {state.status === 'ready' ? (
        <Live puzzle={state.puzzle} sky={sky} />
      ) : state.status === 'offline' ? (
        <Offline />
      ) : (
        <p className="text-sm text-[#7f93ad]">Lighting the lamp…</p>
      )}
    </div>
  );
};

readFixedHour();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);

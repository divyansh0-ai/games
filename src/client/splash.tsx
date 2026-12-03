import './index.css';

import { requestExpandedMode } from '@devvit/web/client';
import type { MouseEvent } from 'react';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { PuzzleResponse } from '../shared/api.ts';
import { formatDay } from '../shared/daily.ts';
import { fetchPuzzle } from './api.ts';

// The small view shown in the feed. It stays light: no 3D or game code here,
// only the coast's outline and tonight's numbers.

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

const kicker = (puzzle: PuzzleResponse) => {
  if (puzzle.kind === 'community') return `A coast by u/${puzzle.author ?? 'someone'}`;
  if (puzzle.day && puzzle.isToday) return `Tonight's coast · ${formatDay(puzzle.day)}`;
  if (puzzle.day) return `The coast of ${formatDay(puzzle.day)}`;
  return "Tonight's coast";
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

// The coast in miniature: where the lighthouse, ships, rocks and crystals sit.
const CoastOutline = ({ map }: { map: readonly string[] }) => {
  const size = map.length;
  return (
    <svg
      viewBox={`-0.15 -0.15 ${size + 0.3} ${size + 0.3}`}
      className="w-28 h-28 drop-shadow-[0_0_18px_rgba(95,180,255,0.18)]"
      aria-hidden="true"
    >
      <rect x={-0.15} y={-0.15} width={size + 0.3} height={size + 0.3} rx={0.5} fill="#0d2643" />
      {map.flatMap((row, y) =>
        [...row].map((char, x) => {
          const key = `${x},${y}`;
          const cx = x + 0.5;
          const cy = y + 0.5;
          if (char === '#') {
            return <rect key={key} x={x + 0.2} y={y + 0.25} width={0.6} height={0.5} rx={0.18} fill="#4d5868" />;
          }
          if (char === '*') {
            return (
              <polygon
                key={key}
                points={`${cx},${cy - 0.33} ${cx + 0.25},${cy} ${cx},${cy + 0.33} ${cx - 0.25},${cy}`}
                fill="#8fe9ff"
              />
            );
          }
          if (char === 'o') return <circle key={key} cx={cx} cy={cy} r={0.24} fill="#ffd66e" opacity={0.85} />;
          if ('^>v<'.includes(char)) {
            return <circle key={key} cx={cx} cy={cy} r={0.3} fill="#fff3c4" stroke="#c2453b" strokeWidth={0.12} />;
          }
          return <circle key={key} cx={cx} cy={cy} r={0.05} fill="#1c4069" />;
        })
      )}
    </svg>
  );
};

export const Splash = () => {
  const [puzzle, setPuzzle] = useState<PuzzleResponse | null>(null);

  useEffect(() => {
    let live = true;
    fetchPuzzle()
      .then((data) => {
        if (live) setPuzzle(data);
      })
      .catch(() => {
        // Keep the plain splash; the game itself still loads.
      });
    return () => {
      live = false;
    };
  }, []);

  const open = (event: MouseEvent) => requestExpandedMode(event.nativeEvent, 'game');

  if (!puzzle) {
    return (
      <div className="flex flex-col justify-center items-center min-h-screen gap-3 px-4 bg-[radial-gradient(ellipse_at_top,#0d2240_0%,#050c18_70%)] text-[#e8eef7]">
        <Lighthouse />
        <div className="text-center">
          <h1 className="text-2xl font-semibold">Lightkeeper</h1>
          <p className="mt-1 text-sm text-[#9fb3cc]">Bend the light. Bring every ship home.</p>
        </div>
        <button
          className="h-11 px-7 rounded-full bg-[#ffd66e] text-[#1b1606] font-semibold cursor-pointer hover:bg-[#ffe08d] shadow-[0_0_24px_rgba(255,214,110,0.35)]"
          onClick={open}
        >
          Light the coast
        </button>
      </div>
    );
  }

  const { coast, stats, best, streak } = puzzle;
  const share = stats.solvers > 0 ? Math.round((stats.atPar / stats.solvers) * 100) : 0;
  const status =
    best !== null
      ? `You lit it with ${plural(best, 'mirror', 'mirrors')}${best <= coast.par ? ', right on par' : ''}.`
      : streak > 0
        ? `Your streak: ${plural(streak, 'night', 'nights')}. Keep the lamp burning.`
        : 'Bend the light. Bring every ship home.';

  return (
    <div className="flex flex-col justify-center items-center min-h-screen gap-3 px-4 py-3 bg-[radial-gradient(ellipse_at_top,#0d2240_0%,#050c18_70%)] text-[#e8eef7]">
      <p className="text-[11px] uppercase tracking-[0.2em] text-[#8ea6c4]">{kicker(puzzle)}</p>
      <div className="flex items-center gap-4">
        <CoastOutline map={coast.map} />
        <div className="text-left max-w-[12rem]">
          <h1 className="text-xl font-semibold leading-tight [text-shadow:0_0_18px_rgba(255,214,110,0.35)]">
            {coast.name}
          </h1>
          <p className="mt-1 text-sm text-[#b7c6d9]">Par {coast.par}</p>
          <p className="mt-1 text-xs text-[#8ea6c4]">
            {stats.solvers > 0
              ? `${plural(stats.solvers, 'keeper has', 'keepers have')} lit it · ${share}% at par`
              : 'Be the first keeper to light it.'}
          </p>
        </div>
      </div>
      <p className="text-sm text-[#ffe9a3] text-center">{status}</p>
      <button
        className="h-11 px-7 rounded-full bg-[#ffd66e] text-[#1b1606] font-semibold cursor-pointer hover:bg-[#ffe08d] shadow-[0_0_24px_rgba(255,214,110,0.35)]"
        onClick={open}
      >
        {best !== null ? 'Play again' : 'Light the coast'}
      </button>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);

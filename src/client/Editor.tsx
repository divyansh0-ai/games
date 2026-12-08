import { useMemo, useState } from 'react';
import { navigateTo } from '@devvit/web/client';
import type { Board, CoastData, Dir, Mirrors, TileKind } from '../shared/coast.ts';
import { EDITOR_SIZE, NAME_MAX, checkDraft, emptyDraft } from '../shared/draft.ts';
import type { Trace } from '../shared/beam.ts';
import { traceBeam } from '../shared/beam.ts';
import { CoastScene } from './scene/CoastScene.tsx';
import { publishCoast } from './api.ts';
import { MuteButton, PILL, PRIMARY, ROUND, WIDTH } from './PlayView.tsx';
import { buzz, playClick, unlockAudio } from './sound.ts';

export type Draft = { name: string; map: string[] };

type Tool = 'lighthouse' | 'ship' | 'pirate' | 'rock' | 'crystal' | 'erase';

const TOOLS: ReadonlyArray<{ tool: Tool; label: string; char: string }> = [
  { tool: 'lighthouse', label: 'Lighthouse', char: '>' },
  { tool: 'ship', label: 'Ship', char: 'o' },
  { tool: 'pirate', label: 'Pirate', char: 'p' },
  { tool: 'rock', label: 'Rock', char: '#' },
  { tool: 'crystal', label: 'Crystal', char: '*' },
  { tool: 'erase', label: 'Erase', char: '.' },
];

// Tapping the lighthouse again with the lighthouse tool turns it.
const TURN: Readonly<Record<string, string>> = { '^': '>', '>': 'v', v: '<', '<': '^' };

const KIND: Readonly<Record<string, TileKind>> = {
  '.': 'water',
  '#': 'rock',
  '*': 'crystal',
  o: 'ship',
  p: 'pirate',
  '^': 'lighthouse',
  '>': 'lighthouse',
  v: 'lighthouse',
  '<': 'lighthouse',
};

const FACING: Readonly<Record<string, Dir>> = { '^': 'N', '>': 'E', v: 'S', '<': 'W' };

const NO_TRACE: Trace = {
  halves: [],
  litShips: new Set(),
  spotted: new Set(),
  waterOrder: [],
  solved: false,
};
const NO_MIRRORS: Mirrors = new Map();

const charAt = (map: readonly string[], cell: number) =>
  map[Math.floor(cell / EDITOR_SIZE)]?.[cell % EDITOR_SIZE] ?? '.';

const withChar = (map: readonly string[], cell: number, char: string): string[] =>
  map.map((row, y) =>
    y === Math.floor(cell / EDITOR_SIZE)
      ? row.slice(0, cell % EDITOR_SIZE) + char + row.slice((cell % EDITOR_SIZE) + 1)
      : row
  );

// Like parseCoast, but never throws, so a half-built coast still draws (with
// its beam as soon as there is a lighthouse).
const preview = (map: readonly string[], mirrors: Mirrors): { board: Board; trace: Trace } => {
  const chars = map.join('');
  const tiles = [...chars].map((char) => KIND[char] ?? 'water');
  const ships = tiles.flatMap((kind, cell) => (kind === 'ship' ? [cell] : []));
  const pirates = tiles.flatMap((kind, cell) => (kind === 'pirate' ? [cell] : []));
  const cell = tiles.indexOf('lighthouse');
  const facing = FACING[chars[cell] ?? ''] ?? 'E';
  const board: Board = { size: EDITOR_SIZE, tiles, lighthouse: { cell, facing }, ships, pirates };
  return { board, trace: cell === -1 ? NO_TRACE : traceBeam(board, mirrors) };
};

type Publishing =
  | { status: 'idle' }
  | { status: 'publishing' }
  | { status: 'failed'; message: string }
  | { status: 'done'; url: string };

type Props = {
  draft: Draft;
  onChange: (draft: Draft) => void;
  onBack: () => void;
  onTest: (coast: CoastData) => void;
  // Publishing needs the Reddit server; local previews can only build and test.
  canPublish: boolean;
};

export const Editor = ({ draft, onChange, onBack, onTest, canPublish }: Props) => {
  const [tool, setTool] = useState<Tool>('lighthouse');
  const [showSolution, setShowSolution] = useState(false);
  const [publishing, setPublishing] = useState<Publishing>({ status: 'idle' });

  const check = useMemo(() => checkDraft(draft.name, draft.map), [draft]);
  const solution = check.solution;
  const shownMirrors = showSolution && solution ? solution : NO_MIRRORS;
  const { board, trace } = useMemo(
    () => preview(draft.map, shownMirrors),
    [draft.map, shownMirrors]
  );

  const change = (next: Draft) => {
    onChange(next);
    if (publishing.status !== 'publishing') setPublishing({ status: 'idle' });
  };

  const tap = (cell: number) => {
    const current = charAt(draft.map, cell);
    let map = draft.map;
    let next: string;
    if (tool === 'lighthouse') {
      if (KIND[current] === 'lighthouse') {
        next = TURN[current] ?? '>';
      } else {
        // Only one lighthouse: move it here.
        const old = map.join('').search(/[\^>v<]/);
        if (old !== -1) map = withChar(map, old, '.');
        next = '>';
      }
    } else {
      const char = TOOLS.find((t) => t.tool === tool)?.char ?? '.';
      next = current === char ? '.' : char;
    }
    unlockAudio();
    buzz(8);
    playClick(next === '.' ? 'remove' : KIND[current] === 'lighthouse' && tool === 'lighthouse' ? 'flip' : 'place');
    setShowSolution(false);
    change({ ...draft, map: withChar(map, cell, next) });
  };

  const publish = () => {
    if (!check.ok) return;
    setPublishing({ status: 'publishing' });
    publishCoast({ name: check.coast.name, map: [...check.coast.map] })
      .then(({ url }) => {
        setPublishing({ status: 'done', url });
        setShowSolution(false);
        onChange({ name: '', map: emptyDraft() });
        try {
          navigateTo(url);
        } catch {
          // Outside Reddit there is nowhere to go; the link stays on screen.
        }
      })
      .catch((error: unknown) =>
        setPublishing({
          status: 'failed',
          message: error instanceof Error ? error.message : 'Could not publish',
        })
      );
  };

  const status = check.ok
    ? `Par ${check.coast.par}. ${canPublish ? 'Ready to publish.' : 'Ready to play.'}`
    : check.problem;

  return (
    <div className="flex flex-col items-center justify-center h-full min-h-screen bg-[#0a1424] text-[#e8eef7] py-3 gap-3 overflow-x-hidden">
      <header className={`${WIDTH} flex items-center justify-between gap-2`}>
        <button className={ROUND} onClick={onBack} aria-label="Back to the game">
          ‹
        </button>
        <div className="text-center min-w-0">
          <p className="text-[11px] uppercase tracking-[0.18em] text-[#7f93ad]">Build a coast</p>
          <input
            className="w-full bg-transparent text-center text-lg font-semibold outline-none border-b border-transparent focus:border-[#2a4468] placeholder:text-[#4f6482]"
            value={draft.name}
            maxLength={NAME_MAX}
            placeholder="Name your coast"
            aria-label="Coast name"
            onChange={(e) => change({ ...draft, name: e.target.value })}
          />
        </div>
        <MuteButton />
      </header>

      <div className={`${WIDTH} grid grid-cols-3 min-[480px]:grid-cols-6 gap-1.5`} role="toolbar" aria-label="Tiles">
        {TOOLS.map(({ tool: t, label }) => (
          <button
            key={t}
            className={`h-9 rounded-full text-xs cursor-pointer border ${
              tool === t
                ? 'bg-[#ffd66e] text-[#1b1606] border-[#ffd66e] font-semibold'
                : 'border-[#2a4468] text-[#b7c6d9] hover:bg-white/10'
            }`}
            onClick={() => setTool(t)}
            aria-pressed={tool === t}
          >
            {label}
          </button>
        ))}
      </div>

      <main className="relative w-full flex-1 min-h-64 max-h-[min(112vw,64vh)]">
        <CoastScene
          board={board}
          trace={trace}
          mirrors={shownMirrors}
          onTap={tap}
          heat={null}
          editing={true}
        />
      </main>

      <div className={`${WIDTH} flex flex-col gap-2`}>
        <p
          className={`text-sm min-h-[1.25rem] ${check.ok ? 'text-[#ffd66e]' : 'text-[#9fb3cc]'}`}
          role="status"
        >
          {tool === 'lighthouse' && !check.ok && board.lighthouse.cell !== -1
            ? `${status} Tap the lighthouse to turn it.`
            : status}
        </p>

        <div className="flex gap-2">
          <button
            className={PILL}
            onClick={() => setShowSolution((on) => !on)}
            disabled={!solution}
            aria-pressed={showSolution}
          >
            {showSolution ? 'Hide solution' : 'Show a solution'}
          </button>
          <button
            className={PILL}
            onClick={() => check.ok && onTest(check.coast)}
            disabled={!check.ok}
          >
            Play it
          </button>
          <button
            className={`${PILL} ml-auto`}
            onClick={() => {
              setShowSolution(false);
              change({ ...draft, map: emptyDraft() });
            }}
          >
            Clear
          </button>
        </div>

        {canPublish ? (
          <button
            className={PRIMARY}
            onClick={publish}
            disabled={!check.ok || publishing.status === 'publishing'}
          >
            {publishing.status === 'publishing' ? 'Publishing…' : 'Publish as a new post'}
          </button>
        ) : (
          <p className="text-xs text-[#7f93ad]">Publishing works inside Reddit.</p>
        )}
        {publishing.status === 'failed' && (
          <p className="text-xs text-[#ff9b8a]">{publishing.message}</p>
        )}
        {publishing.status === 'done' && (
          <p className="text-xs text-[#ffd66e]">
            Published.{' '}
            <a className="underline" href={publishing.url} target="_blank" rel="noreferrer">
              Open your coast
            </a>
          </p>
        )}
      </div>
    </div>
  );
};

import { useEffect, useRef, useState } from 'react';
import type { Board, Mirrors, TileKind } from '../../shared/coast.ts';
import type { Trace } from '../../shared/beam.ts';
import { CoastBoard } from '../CoastBoard.tsx';
import { CoastWorld } from './engine.ts';

type Props = {
  board: Board;
  trace: Trace;
  mirrors: Mirrors;
  onTap: (cell: number) => void;
  heat: Readonly<Record<string, number>> | null;
  // In the editor every tile can be tapped, not just water.
  editing: boolean;
  guide: number | null;
  onShipLit: ((cell: number) => void) | null;
  onAllLit: (() => void) | null;
};

const LABEL: Readonly<Record<TileKind, string>> = {
  water: 'Water',
  rock: 'Rock',
  crystal: 'Crystal',
  ship: 'Ship',
  lighthouse: 'Lighthouse',
};

const canUseWebGL = () => {
  try {
    const canvas = document.createElement('canvas');
    return !!(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
};

// Taps that move further than this are drags, not taps.
const TAP_SLOP = 12;

export const CoastScene = (props: Props) => {
  const { board, trace, mirrors, onTap, heat, editing, guide, onShipLit, onAllLit } = props;
  const [webgl] = useState(canUseWebGL);
  const host = useRef<HTMLDivElement>(null);
  const world = useRef<CoastWorld | null>(null);
  const down = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const element = host.current;
    if (!webgl || !element) return;
    let created: CoastWorld;
    try {
      created = new CoastWorld(element);
    } catch (error) {
      console.warn('3D coast unavailable:', error);
      return;
    }
    world.current = created;
    const observer = new ResizeObserver(() => created.resize());
    observer.observe(element);
    return () => {
      observer.disconnect();
      created.dispose();
      world.current = null;
    };
  }, [webgl]);

  useEffect(() => {
    world.current?.setEvents({ onShipLit, onAllLit });
  });

  useEffect(() => {
    world.current?.update({ board, trace, mirrors, heat, guide });
  }, [board, trace, mirrors, heat, guide, webgl]);

  if (!webgl) {
    return (
      <CoastBoard board={board} trace={trace} mirrors={mirrors} onTap={onTap} heat={heat} editing={editing} />
    );
  }

  const tappable = (cell: number) => editing || board.tiles[cell] === 'water';

  const cellAt = (x: number, y: number) => {
    const picked = world.current?.pick(x, y);
    if (!picked) return null;
    if (picked.object !== null && tappable(picked.object)) return picked.object;
    if (picked.water !== null && tappable(picked.water)) return picked.water;
    return null;
  };

  return (
    <div
      ref={host}
      className="relative w-full h-full select-none touch-manipulation"
      onPointerDown={(e) => {
        down.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerUp={(e) => {
        const start = down.current;
        down.current = null;
        if (!start || Math.hypot(e.clientX - start.x, e.clientY - start.y) > TAP_SLOP) return;
        const cell = cellAt(e.clientX, e.clientY);
        if (cell !== null) onTap(cell);
      }}
      onPointerMove={(e) => {
        if (e.pointerType !== 'mouse') return;
        const cell = cellAt(e.clientX, e.clientY);
        world.current?.setHover(cell);
        e.currentTarget.style.cursor = cell === null ? 'default' : 'pointer';
      }}
      onPointerLeave={() => world.current?.setHover(null)}
    >
      {/* Keyboard and screen-reader players use these; the 3D view follows focus. */}
      <div className="sr-only" role="grid" aria-label="The coast">
        {board.tiles.map((kind, cell) =>
          tappable(cell) ? (
            <button
              key={cell}
              type="button"
              aria-label={`${LABEL[kind]} ${(cell % board.size) + 1},${Math.floor(cell / board.size) + 1}${
                mirrors.get(cell) ? `, mirror ${mirrors.get(cell)}` : ''
              }${trace.litShips.has(cell) ? ', lit' : ''}`}
              onClick={() => onTap(cell)}
              onFocus={() => world.current?.setHover(cell)}
              onBlur={() => world.current?.setHover(null)}
            />
          ) : null
        )}
      </div>
    </div>
  );
};

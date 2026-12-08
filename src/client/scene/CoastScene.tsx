import type { KeyboardEvent, PointerEvent } from 'react';
import { useEffect, useRef, useState } from 'react';
import type { Board, Mirrors } from '../../shared/coast.ts';
import { cellXY } from '../../shared/coast.ts';
import type { Trace } from '../../shared/beam.ts';
import type { Sky } from '../../shared/sky.ts';
import { CoastBoard } from '../CoastBoard.tsx';
import { tileLabel } from '../labels.ts';
import { CoastEngine, webglAvailable } from './engine.ts';

type Props = {
  board: Board;
  trace: Trace;
  mirrors: Mirrors;
  onTap: (cell: number) => void;
  // When set, shades each cell by how many players put a mirror there.
  heat: Readonly<Record<string, number>> | null;
  // In the editor every tile can be tapped, not just water.
  editing: boolean;
  // A tile to point at for a first-time player.
  guide?: number | null;
  // The beam has just reached a ship.
  onShipLit?: (cell: number) => void;
  // The beam has reached every ship.
  onAllLit?: () => void;
  // The beam has just reached a pirate ship.
  onPirateSpotted?: (cell: number) => void;
  // The time of day and weather (a moonlit night if not given).
  sky?: Sky;
  // Follow the player's clock rather than the coast's own sky.
  clock?: boolean;
  // Lightning has struck; time for thunder.
  onLightning?: () => void;
  // The solve's celebration is over (in 3D, the ships have sailed home).
  onCelebrationEnd?: () => void;
  // Bars over the top and bottom of the scene (CSS pixels): the board fits
  // between them.
  insets?: { top: number; bottom: number };
};

// A press that moves further than this is a drag (such as a scroll), not a tap.
const DRAG_PX = 10;

const ARROWS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
};

type Press = { id: number; x: number; y: number };

// The coast in 3D. Taps on the canvas pick a tile; a grid of hidden buttons
// with the same labels as the flat board serves keyboards and screen readers,
// and moves the 3D highlight as it takes focus. Without WebGL, or if WebGL
// stops working, the flat board takes over.
export const CoastScene = (props: Props) => {
  const { board, trace, mirrors, onTap, heat, editing } = props;
  const guide = props.guide ?? null;
  const sky = props.sky ?? 'night';
  const clock = props.clock ?? true;
  const insetTop = props.insets?.top ?? 0;
  const insetBottom = props.insets?.bottom ?? 0;
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<CoastEngine | null>(null);
  const buttons = useRef(new Map<number, HTMLButtonElement>());
  const press = useRef<Press | null>(null);
  const focused = useRef<number | null>(null);
  const latest = useRef(props);
  const announced = useRef<{
    lit: ReadonlySet<number>;
    spotted: ReadonlySet<number>;
    solved: boolean;
  } | null>(null);
  const [mode, setMode] = useState<'3d' | 'flat'>(() => (webglAvailable() ? '3d' : 'flat'));
  const [pointing, setPointing] = useState(false);

  useEffect(() => {
    latest.current = props;
  });

  useEffect(() => {
    if (mode !== '3d') return;
    const host = hostRef.current;
    if (!host) return;
    let engine: CoastEngine;
    try {
      engine = new CoastEngine(host, {
        onShipLit: (cell) => latest.current.onShipLit?.(cell),
        onAllLit: () => latest.current.onAllLit?.(),
        onPirateSpotted: (cell) => latest.current.onPirateSpotted?.(cell),
        onLightning: () => latest.current.onLightning?.(),
        onCelebrationEnd: () => latest.current.onCelebrationEnd?.(),
        onLost: () => setMode('flat'),
      });
    } catch (error) {
      console.warn('No 3D coast on this device; drawing the flat one.', error);
      queueMicrotask(() => setMode('flat'));
      return;
    }
    engineRef.current = engine;
    return () => {
      engineRef.current = null;
      engine.dispose();
    };
  }, [mode]);

  useEffect(() => {
    engineRef.current?.setInsets(insetTop, insetBottom);
  }, [insetTop, insetBottom, mode]);

  useEffect(() => {
    engineRef.current?.update({ board, trace, mirrors, heat, editing, guide, sky, clock });
  }, [board, trace, mirrors, heat, editing, guide, sky, clock, mode]);

  // The flat board has no beam to follow, so it reports lit ships (and
  // spotted pirates) at once.
  useEffect(() => {
    if (mode !== 'flat') {
      announced.current = null;
      return;
    }
    const before = announced.current;
    announced.current = { lit: trace.litShips, spotted: trace.spotted, solved: trace.solved };
    if (!before || editing) return;
    for (const cell of trace.litShips) {
      if (!before.lit.has(cell)) latest.current.onShipLit?.(cell);
    }
    for (const cell of trace.spotted) {
      if (!before.spotted.has(cell)) latest.current.onPirateSpotted?.(cell);
    }
    if (trace.solved && !before.solved) {
      latest.current.onAllLit?.();
      latest.current.onCelebrationEnd?.();
    }
  }, [trace, mode, editing]);

  if (mode === 'flat') {
    return (
      <div className="w-full h-full" style={{ paddingTop: insetTop, paddingBottom: insetBottom }}>
      <CoastBoard
        board={board}
        trace={trace}
        mirrors={mirrors}
        onTap={onTap}
        heat={heat}
        editing={editing}
        guide={guide}
      />
      </div>
    );
  }

  const canTap = (cell: number) => editing || board.tiles[cell] === 'water';

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    press.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const start = press.current;
    press.current = null;
    if (!start || start.id !== event.pointerId) return;
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > DRAG_PX) return;
    const cell = engineRef.current?.cellAt(event.clientX, event.clientY) ?? null;
    if (cell !== null) onTap(cell);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse') return;
    const engine = engineRef.current;
    if (!engine) return;
    const cell = engine.cellAt(event.clientX, event.clientY);
    engine.setHover(cell ?? focused.current);
    setPointing(cell !== null);
  };

  const onPointerLeave = () => {
    press.current = null;
    engineRef.current?.setHover(focused.current);
    setPointing(false);
  };

  // Arrow keys move to the next tile that can be tapped in that direction.
  const onKeyDown = (cell: number) => (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = ARROWS[event.key];
    if (!step) return;
    event.preventDefault();
    let [x, y] = cellXY(board.size, cell);
    for (;;) {
      x += step[0];
      y += step[1];
      if (x < 0 || y < 0 || x >= board.size || y >= board.size) return;
      const next = buttons.current.get(y * board.size + x);
      if (next) {
        next.focus();
        return;
      }
    }
  };

  const rows = Array.from({ length: board.size }, (_, y) =>
    Array.from({ length: board.size }, (_, x) => y * board.size + x)
  );

  return (
    <div className="relative w-full h-full rounded-xl focus-within:outline-2 focus-within:outline-[#ffd66e]/50">
      <div
        ref={hostRef}
        className={`absolute inset-0 overflow-hidden rounded-xl select-none touch-manipulation ${
          pointing ? 'cursor-pointer' : ''
        }`}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          press.current = null;
        }}
        onPointerMove={onPointerMove}
        onPointerLeave={onPointerLeave}
      />
      <div role="grid" aria-label="The coast" className="sr-only">
        {rows.map((row, y) => (
          <div role="row" key={y}>
            {row.map((cell) => (
              <div role="gridcell" key={cell}>
                {canTap(cell) ? (
                  <button
                    type="button"
                    aria-label={tileLabel(board, cell, mirrors)}
                    ref={(element) => {
                      if (element) buttons.current.set(cell, element);
                      else buttons.current.delete(cell);
                    }}
                    onClick={() => onTap(cell)}
                    onKeyDown={onKeyDown(cell)}
                    onFocus={() => {
                      focused.current = cell;
                      engineRef.current?.setHover(cell);
                    }}
                    onBlur={() => {
                      focused.current = null;
                      engineRef.current?.setHover(null);
                    }}
                  />
                ) : (
                  <span>
                    {tileLabel(board, cell, mirrors)}
                    {board.tiles[cell] === 'ship' && trace.litShips.has(cell) ? ', lit' : ''}
                    {trace.spotted.has(cell) ? ', in the light' : ''}
                  </span>
                )}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
};

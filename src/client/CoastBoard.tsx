import type { KeyboardEvent } from 'react';
import type { Board, Mirrors } from '../shared/coast.ts';
import { STEP, cellXY } from '../shared/coast.ts';
import type { Trace } from '../shared/beam.ts';
import { tileLabel } from './labels.ts';

// The flat (SVG) board. The 3D coast in scene/CoastScene.tsx falls back to it
// when WebGL is not available.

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
};

const COLORS = {
  water: '#10223b',
  waterLine: '#1b3354',
  rock: '#46505f',
  rockEdge: '#2a313c',
  crystal: '#8fe9ff',
  hull: '#7d8796',
  hullLit: '#ffd66e',
  sail: '#aab3bf',
  sailLit: '#fff3c4',
  pirateHull: '#4a3227',
  pirateSail: '#1e2027',
  pirateHem: '#6a7182',
  bone: '#ece6d8',
  alarm: '#ff4836',
  tower: '#e8e2d4',
  towerBand: '#c2453b',
  beam: '#ffe9a3',
  mirror: '#dfe9f6',
  heat: '#ff9f43',
  heatText: '#ffe2c2',
};

export const CoastBoard = ({ board, trace, mirrors, onTap, heat, editing, guide }: Props) => {
  const { size, tiles } = board;
  const guideAt = guide === null || guide === undefined ? null : cellXY(size, guide);
  const hottest = heat ? Math.max(1, ...Object.values(heat)) : 1;

  const onKey = (cell: number) => (event: KeyboardEvent) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onTap(cell);
    }
  };

  // The same half can be crossed twice (a beam from two sides); draw it once.
  const halves = [
    ...new Map(trace.halves.map((h) => [`${h.cell}${h.dir}${h.part}`, h])).values(),
  ];

  return (
    <svg
      viewBox={`-0.08 -0.08 ${size + 0.16} ${size + 0.16}`}
      className="w-full h-full select-none touch-manipulation"
      role="grid"
      aria-label="The coast"
    >
      <defs>
        <filter
          id="glow"
          filterUnits="userSpaceOnUse"
          x={-1}
          y={-1}
          width={size + 2}
          height={size + 2}
        >
          <feGaussianBlur stdDeviation="0.09" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <radialGradient id="pirateGlow">
          <stop offset="0%" stopColor={COLORS.alarm} stopOpacity="0.6" />
          <stop offset="100%" stopColor={COLORS.alarm} stopOpacity="0" />
        </radialGradient>
        <radialGradient id="shipGlow">
          <stop offset="0%" stopColor={COLORS.hullLit} stopOpacity="0.55" />
          <stop offset="100%" stopColor={COLORS.hullLit} stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect
        x={-0.08}
        y={-0.08}
        width={size + 0.16}
        height={size + 0.16}
        rx={0.18}
        fill={COLORS.waterLine}
      />

      {tiles.map((kind, cell) => {
        const [x, y] = cellXY(size, cell);
        const lit = trace.litShips.has(cell);
        const mirror = mirrors.get(cell);
        const tappable = editing || kind === 'water';
        return (
          <g
            key={cell}
            transform={`translate(${x} ${y})`}
            {...(tappable
              ? {
                  role: 'gridcell',
                  tabIndex: 0,
                  'aria-label': tileLabel(board, cell, mirrors),
                  onClick: () => onTap(cell),
                  onKeyDown: onKey(cell),
                  className: 'cursor-pointer outline-none focus-visible:opacity-80',
                }
              : {})}
          >
            <rect
              x={0.04}
              y={0.04}
              width={0.92}
              height={0.92}
              rx={0.12}
              fill={COLORS.water}
            />
            {heat?.[cell] !== undefined && (
              <g pointerEvents="none">
                <rect
                  x={0.04}
                  y={0.04}
                  width={0.92}
                  height={0.92}
                  rx={0.12}
                  fill={COLORS.heat}
                  fillOpacity={0.12 + (0.55 * (heat[cell] ?? 0)) / hottest}
                />
                <text
                  x={0.88}
                  y={0.9}
                  textAnchor="end"
                  fontSize={0.22}
                  fill={COLORS.heatText}
                >
                  {heat[cell]}
                </text>
              </g>
            )}
            {kind === 'rock' && (
              <polygon
                points="0.16,0.72 0.3,0.32 0.55,0.2 0.8,0.38 0.86,0.74 0.52,0.86"
                fill={COLORS.rock}
                stroke={COLORS.rockEdge}
                strokeWidth={0.04}
              />
            )}
            {kind === 'crystal' && (
              <g>
                <polygon
                  points="0.5,0.14 0.8,0.5 0.5,0.86 0.2,0.5"
                  fill={COLORS.crystal}
                  fillOpacity={0.35}
                  stroke={COLORS.crystal}
                  strokeWidth={0.04}
                />
                <line x1={0.2} y1={0.5} x2={0.8} y2={0.5} stroke={COLORS.crystal} strokeWidth={0.02} />
              </g>
            )}
            {kind === 'ship' && (
              <g>
                {lit && <circle cx={0.5} cy={0.55} r={0.5} fill="url(#shipGlow)" />}
                <line x1={0.5} y1={0.22} x2={0.5} y2={0.62} stroke={lit ? COLORS.hullLit : COLORS.sail} strokeWidth={0.035} />
                <polygon points="0.53,0.25 0.53,0.58 0.76,0.58" fill={lit ? COLORS.sailLit : COLORS.sail} />
                <polygon points="0.47,0.3 0.47,0.58 0.3,0.58" fill={lit ? COLORS.sailLit : COLORS.sail} fillOpacity={0.8} />
                <polygon points="0.18,0.64 0.82,0.64 0.7,0.8 0.3,0.8" fill={lit ? COLORS.hullLit : COLORS.hull} />
              </g>
            )}
            {kind === 'pirate' && (
              <g>
                {trace.spotted.has(cell) && <circle cx={0.5} cy={0.55} r={0.5} fill="url(#pirateGlow)" />}
                <line x1={0.5} y1={0.16} x2={0.5} y2={0.64} stroke={COLORS.pirateHem} strokeWidth={0.035} />
                <rect
                  x={0.27}
                  y={0.26}
                  width={0.46}
                  height={0.34}
                  rx={0.03}
                  fill={COLORS.pirateSail}
                  stroke={COLORS.pirateHem}
                  strokeWidth={0.03}
                />
                <circle cx={0.5} cy={0.39} r={0.075} fill={COLORS.bone} />
                <line x1={0.4} y1={0.45} x2={0.6} y2={0.54} stroke={COLORS.bone} strokeWidth={0.035} strokeLinecap="round" />
                <line x1={0.6} y1={0.45} x2={0.4} y2={0.54} stroke={COLORS.bone} strokeWidth={0.035} strokeLinecap="round" />
                <polygon points="0.18,0.66 0.82,0.66 0.7,0.82 0.3,0.82" fill={COLORS.pirateHull} />
                <circle cx={0.78} cy={0.62} r={0.045} fill={COLORS.alarm} opacity={trace.spotted.has(cell) ? 1 : 0.55} />
                {trace.spotted.has(cell) && (
                  <g>
                    <circle cx={0.82} cy={0.18} r={0.13} fill={COLORS.alarm} />
                    <rect x={0.805} y={0.1} width={0.03} height={0.1} fill="#ffffff" />
                    <circle cx={0.82} cy={0.235} r={0.018} fill="#ffffff" />
                  </g>
                )}
              </g>
            )}
            {kind === 'lighthouse' && (
              <g>
                <polygon points="0.36,0.88 0.64,0.88 0.57,0.34 0.43,0.34" fill={COLORS.tower} />
                <polygon points="0.385,0.7 0.615,0.7 0.6,0.58 0.4,0.58" fill={COLORS.towerBand} />
                <rect x={0.4} y={0.2} width={0.2} height={0.15} rx={0.03} fill={COLORS.beam} filter="url(#glow)" />
                <polygon points="0.36,0.2 0.64,0.2 0.5,0.1" fill={COLORS.towerBand} />
              </g>
            )}
            {mirror && (
              <g>
                <line
                  x1={0.18}
                  y1={mirror === '/' ? 0.82 : 0.18}
                  x2={0.82}
                  y2={mirror === '/' ? 0.18 : 0.82}
                  stroke={COLORS.mirror}
                  strokeWidth={0.09}
                  strokeLinecap="round"
                />
                <circle cx={0.18} cy={mirror === '/' ? 0.82 : 0.18} r={0.05} fill={COLORS.mirror} />
                <circle cx={0.82} cy={mirror === '/' ? 0.18 : 0.82} r={0.05} fill={COLORS.mirror} />
              </g>
            )}
          </g>
        );
      })}

      {guideAt && (
        <circle
          cx={guideAt[0] + 0.5}
          cy={guideAt[1] + 0.5}
          r={0.3}
          fill="none"
          stroke={COLORS.beam}
          strokeWidth={0.05}
          pointerEvents="none"
        >
          <animate attributeName="r" values="0.12;0.46" dur="1.2s" repeatCount="indefinite" />
          <animate attributeName="opacity" values="1;0" dur="1.2s" repeatCount="indefinite" />
        </circle>
      )}

      <g
        stroke={COLORS.beam}
        strokeWidth={0.07}
        strokeLinecap="round"
        filter="url(#glow)"
        pointerEvents="none"
      >
        {halves.map((h) => {
          const [x, y] = cellXY(size, h.cell);
          const [dx, dy] = STEP[h.dir];
          const cx = x + 0.5;
          const cy = y + 0.5;
          // "in" ends at the centre, coming from the side it entered by.
          const [x1, y1, x2, y2] =
            h.part === 'in'
              ? [cx - dx * 0.5, cy - dy * 0.5, cx, cy]
              : [cx, cy, cx + dx * 0.5, cy + dy * 0.5];
          return (
            <line key={`${h.cell}${h.dir}${h.part}`} x1={x1} y1={y1} x2={x2} y2={y2} />
          );
        })}
      </g>
    </svg>
  );
};

import type { ReactNode } from 'react';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { CoastData, Mirror, Mirrors } from '../shared/coast.ts';
import { parseCoast } from '../shared/coast.ts';
import { skyFor } from '../shared/sky.ts';
import { liveName, liveStyle } from '../shared/skies.ts';
import { traceBeam } from '../shared/beam.ts';
import { CoastScene } from './scene/CoastScene.tsx';
import { guideCell, markGuided, needsGuide } from './guide.ts';
import {
  buzz,
  isMuted,
  playCannon,
  playChime,
  playClick,
  playHorn,
  playThunder,
  setMuted,
  setWeather,
  subscribeMuted,
  unlockAudio,
} from './sound.ts';

// Each tap cycles a water tile: empty, "/", "\", empty.
const NEXT: Readonly<Record<Mirror, Mirror | null>> = { '/': '\\', '\\': null };

// Long enough to watch the light reach the last ship before the card opens.
const CARD_DELAY_MS = 1100;

export const WIDTH = 'w-full max-w-[min(92vw,64vh)]';
// The 3D coast runs edge to edge and takes the height left over: more sea
// above and below the board on tall screens, and to its sides on wide ones.
export const SCENE = 'w-full flex-1 min-h-64 max-h-[min(150vw,76vh)]';

export const PRIMARY =
  'min-h-10 px-4 py-1.5 leading-tight rounded-full bg-[#ffd66e] text-[#1b1606] font-semibold cursor-pointer hover:bg-[#ffe08d] disabled:opacity-40 disabled:cursor-default';
export const SECONDARY =
  'min-h-10 px-4 py-1.5 leading-tight rounded-full border border-[#ffd66e]/60 text-[#ffe9a3] font-semibold cursor-pointer hover:bg-[#ffd66e]/10 disabled:opacity-50 disabled:cursor-default';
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

const SoundIcon = ({ on }: { on: boolean }) => (
  <svg viewBox="0 0 24 24" className="w-5 h-5 mx-auto" aria-hidden="true">
    <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
    {on ? (
      <path
        d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    ) : (
      <path d="M16 9.5l5 5m0-5l-5 5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    )}
  </svg>
);

// The sound toggle in the header; the choice is kept in this browser.
export const MuteButton = () => {
  const muted = useSyncExternalStore(subscribeMuted, isMuted);
  return (
    <button
      type="button"
      className={ROUND}
      onClick={() => setMuted(!muted)}
      aria-label="Mute sounds"
      aria-pressed={muted}
      title={muted ? 'Sound is off' : 'Sound is on'}
    >
      <SoundIcon on={!muted} />
    </button>
  );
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
  // Counts solves; each one opens the card a moment later. 0 means none due.
  const [cardDue, setCardDue] = useState(0);
  const [showHeat, setShowHeat] = useState(false);

  const board = useMemo(() => parseCoast(coast.map), [coast]);
  const sky = skyFor(coast);
  // The sky follows the player's clock (see skies.ts); check it each minute.
  const [clock, setClock] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const trace = useMemo(() => traceBeam(board, mirrors), [board, mirrors]);
  // On the first coast a player ever opens, point at a good first tile.
  const [guide, setGuide] = useState<number | null>(() => (needsGuide() ? guideCell(board) : null));
  const canShowHeat = heat !== null && best !== null;

  useEffect(() => {
    if (cardDue === 0) return;
    const timer = window.setTimeout(() => setCardOpen(true), CARD_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [cardDue]);

  // Rain falls on stormy coasts (heard once the audio starts).
  useEffect(() => {
    setWeather(sky === 'storm');
    return () => setWeather(false);
  }, [sky]);

  // Escape closes the card, as a tap outside it does.
  useEffect(() => {
    if (!cardOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setCardOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cardOpen]);

  const tap = (cell: number) => {
    unlockAudio();
    buzz(8);
    if (guide !== null) {
      setGuide(null);
      markGuided();
    }

    const current = mirrors.get(cell);
    const nextMirror = current ? NEXT[current] : '/';
    playClick(current === undefined ? 'place' : nextMirror ? 'flip' : 'remove');
    const next = new Map(mirrors);
    if (nextMirror) next.set(cell, nextMirror);
    else next.delete(cell);
    setMirrors(next);

    if (!traceBeam(board, next).solved) {
      // No card for a solve the player has already undone.
      setCardDue(0);
      return;
    }
    // Report and show the card when the coast first lights up, or when a
    // mirror is taken away and it still does (a cheaper solution).
    if (!trace.solved || next.size < mirrors.size) {
      setShowHeat(false);
      setCardOpen(false);
      setCardDue((due) => due + 1);
      onSolved(next);
    }
  };

  return (
    <div
      className="flex flex-col items-center justify-center h-full min-h-screen bg-[#0a1424] text-[#e8eef7] py-3 gap-3 overflow-hidden transition-colors duration-700"
      style={{ backgroundColor: liveStyle(sky, clock).page }}
    >
      {/* Above the card's backdrop, so sound can be muted while it is open. */}
      <header className={`${WIDTH} relative z-30 grid grid-cols-[4.75rem_1fr_4.75rem] items-center gap-1`}>
        <div className="flex items-center gap-1">{left}</div>
        <div className="text-center min-w-0">
          <p className="text-[11px] uppercase tracking-[0.12em] text-[#7f93ad] truncate">
            {kicker} · {liveName(sky, clock)}
          </p>
          <h1 className="text-lg font-semibold truncate">{coast.name}</h1>
        </div>
        <div className="flex items-center justify-end gap-1">
          {right}
          <MuteButton />
        </div>
      </header>

      <div className={`${WIDTH} flex justify-between text-sm text-[#b7c6d9]`}>
        <span aria-live="polite">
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

      <main className={`relative ${SCENE}`}>
        <CoastScene
          board={board}
          trace={trace}
          mirrors={mirrors}
          onTap={tap}
          heat={showHeat ? heat : null}
          editing={false}
          guide={guide}
          onShipLit={(cell) => playHorn(Math.max(0, board.ships.indexOf(cell)))}
          onAllLit={() => {
            playChime();
            buzz([12, 50, 22]);
          }}
          onPirateSpotted={() => {
            playCannon();
            buzz([40, 60, 40]);
          }}
          sky={sky}
          onLightning={playThunder}
        />
      </main>

      <footer className={`${WIDTH} flex flex-col gap-2`}>
        {trace.spotted.size > 0 ? (
          <p className="text-sm text-[#ff8a7a] text-center min-h-[1.25rem]" role="status">
            Arr! Pirates see your light. Steer it away.
          </p>
        ) : (
          <p className="text-sm text-[#9fb3cc] text-center min-h-[1.25rem]">
            {showHeat
              ? 'Brighter tiles held more players’ mirrors.'
              : guide !== null
                ? 'Tap the glowing tile to place a mirror.'
                : (coast.hint ?? '')}
          </p>
        )}
        <div className="flex justify-center gap-2">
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
              setCardDue(0);
            }}
            disabled={mirrors.size === 0}
          >
            Clear
          </button>
        </div>
      </footer>
      {cardOpen && (
        <div
          className="fixed inset-0 z-20 flex items-end sm:items-center justify-center bg-linear-to-b from-transparent via-[#0a1424]/35 to-[#0a1424]/85 px-3 pt-16 pb-3 sm:px-6 sm:pb-6 animate-fade-in"
          role="dialog"
          aria-label="Coast lit"
          onClick={(event) => {
            // A tap on the backdrop, outside the card, closes it.
            if (event.target === event.currentTarget) setCardOpen(false);
          }}
        >
          <div className="w-full max-w-[400px] max-h-[min(78vh,100%)] overflow-y-auto rounded-2xl bg-[#13233b]/95 border border-[#2a4468] p-5 text-center shadow-2xl animate-card-in">
            <p className="text-[11px] uppercase tracking-[0.18em] text-[#ffd66e]">All ships lit</p>
            <p className="mt-2 text-3xl font-semibold">
              {mirrors.size}{' '}
              <span className="text-base font-normal text-[#9fb3cc]">
                {mirrors.size === 1 ? 'mirror' : 'mirrors'}
              </span>
            </p>
            <p className="mt-1 text-sm text-[#b7c6d9]">{verdict(mirrors.size, coast.par)}</p>
            {board.pirates.length > 0 && (
              <p className="mt-1 text-xs text-[#7f93ad]">
                {board.pirates.length === 1 ? 'The pirates never saw a thing.' : 'Not one pirate ship saw a thing.'}
              </p>
            )}
            {summary}
            <div className="mt-4 flex flex-col gap-2">
              {cardActions}
              {canShowHeat && (
                <button
                  className={SECONDARY}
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
    </div>
  );
};

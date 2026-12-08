import type { ReactNode } from 'react';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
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

// Mirrors are limited: two more than par. With none left, one must be taken
// up before another goes down.
const mirrorSupply = (par: number) => par + 2;
const NEXT: Readonly<Record<Mirror, Mirror | null>> = { '/': '\\', '\\': null };

// The card opens when the celebration is over (the ships have sailed home);
// this is only a fallback if that never comes.
const CARD_FALLBACK_MS = 6000;

export const WIDTH = 'w-full max-w-[min(92vw,64vh)]';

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

// A small skull and crossbones, for the pirates' warning.
const SkullIcon = () => (
  <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
    <path d="M5 18.5l14-5M5 13.5l14 5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    <circle cx="12" cy="9" r="6" fill="currentColor" />
    <rect x="9" y="12" width="6" height="4" rx="1" fill="currentColor" />
    <circle cx="9.7" cy="9" r="1.6" fill="#1b0d0d" />
    <circle cx="14.3" cy="9" r="1.6" fill="#1b0d0d" />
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
  // Today's coast follows the player's clock; other coasts keep their own sky.
  clock?: boolean;
};

export const PlayView = (props: Props) => {
  const { coast, kicker, left, right, best, heat, onSolved, summary, cardActions } = props;
  const [mirrors, setMirrors] = useState<Mirrors>(new Map());
  const [cardOpen, setCardOpen] = useState(false);
  // Counts solves; each one opens the card a moment later. 0 means none due.
  const [cardDue, setCardDue] = useState(0);
  const [showHeat, setShowHeat] = useState(false);
  // Set for a moment after a tap with no mirrors left.
  const [outOfMirrors, setOutOfMirrors] = useState(false);
  const supply = mirrorSupply(coast.par);
  useEffect(() => {
    if (!outOfMirrors) return;
    const timer = window.setTimeout(() => setOutOfMirrors(false), 2600);
    return () => window.clearTimeout(timer);
  }, [outOfMirrors]);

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
    const timer = window.setTimeout(() => setCardOpen(true), CARD_FALLBACK_MS);
    return () => window.clearTimeout(timer);
  }, [cardDue]);

  // The coast fills the screen; the header and footer are glass bars over it,
  // and the board fits between them.
  const topBar = useRef<HTMLDivElement>(null);
  const bottomBar = useRef<HTMLElement>(null);
  const [insets, setInsets] = useState({ top: 0, bottom: 0 });
  useEffect(() => {
    const measure = () =>
      setInsets({
        top: Math.round(topBar.current?.getBoundingClientRect().height ?? 0),
        bottom: Math.round(bottomBar.current?.getBoundingClientRect().height ?? 0),
      });
    const observer = new ResizeObserver(measure);
    for (const bar of [topBar.current, bottomBar.current]) if (bar) observer.observe(bar);
    measure();
    return () => observer.disconnect();
  }, []);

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
    if (current === undefined && mirrors.size >= supply) {
      setOutOfMirrors(true);
      buzz([20, 40, 20]);
      return;
    }
    setOutOfMirrors(false);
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

  const followClock = props.clock ?? false;
  const page = liveStyle(sky, clock, followClock).page;
  // Frosted glass tinted with the sky's own colour.
  const glass = { backgroundColor: `${page}66` };
  const spotted = trace.spotted.size > 0;

  return (
    <div
      className="relative h-full min-h-screen overflow-hidden text-[#e8eef7] transition-colors duration-700"
      style={{ backgroundColor: page }}
    >
      <main className="absolute inset-0">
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
          onCelebrationEnd={() => {
            if (cardDue > 0) setCardOpen(true);
          }}
          sky={sky}
          clock={followClock}
          onLightning={playThunder}
          insets={insets}
        />
      </main>

      {/* Danger: red at the edges of the screen while pirates see the light. */}
      {spotted && <div className="pointer-events-none absolute inset-0 z-10 danger-glow animate-danger" />}

      {/* Above the card's backdrop, so sound can be muted while it is open. */}
      <div
        ref={topBar}
        className="absolute inset-x-0 top-0 z-30 flex flex-col items-center gap-2 pt-3 pb-2.5 px-3 backdrop-blur-sm border-b border-white/10 shadow-[0_8px_24px_rgba(0,0,0,0.18)]"
        style={glass}
      >
        <header className={`${WIDTH} grid grid-cols-[4.75rem_1fr_4.75rem] items-center gap-1`}>
          <div className="flex items-center gap-1">{left}</div>
          <div className="text-center min-w-0">
            <p className="text-[11px] uppercase tracking-[0.12em] text-[#b7c6d9] truncate">
              {kicker} · {liveName(sky, clock, followClock)}
            </p>
            <h1 className="text-lg font-semibold truncate drop-shadow">{coast.name}</h1>
          </div>
          <div className="flex items-center justify-end gap-1">
            {right}
            <MuteButton />
          </div>
        </header>

        <div className={`${WIDTH} flex justify-between text-sm text-[#d4deea]`}>
          <span aria-live="polite">
            Ships lit{' '}
            <strong className="text-[#ffd66e]">
              {trace.litShips.size}/{board.ships.length}
            </strong>
          </span>
          <span>
            Mirrors{' '}
            <strong className={mirrors.size >= supply ? 'text-[#ffb36b]' : 'text-white'}>
              {mirrors.size}/{supply}
            </strong>
            <span className="text-[#b7c6d9]"> · par {coast.par}</span>
            {best !== null && <span className="text-[#b7c6d9]"> · best {best}</span>}
          </span>
        </div>
      </div>

      <footer
        ref={bottomBar}
        className="absolute inset-x-0 bottom-0 z-10 flex flex-col items-center gap-2 pt-2.5 pb-3 px-3 backdrop-blur-sm border-t border-white/10"
        style={glass}
      >
        <div className={`${WIDTH} flex flex-col gap-2`}>
          {outOfMirrors ? (
            <p className="text-sm font-semibold text-[#ffb36b] text-center min-h-[1.25rem]" role="status">
              No mirrors left. Tap one until it lifts, then place it again.
            </p>
          ) : spotted ? (
            <p className="flex items-center justify-center gap-1.5 text-sm font-semibold text-[#ff8a7a] text-center min-h-[1.25rem]" role="status">
              <SkullIcon />
              Arr! Pirates see your light. Steer it away.
            </p>
          ) : (
            <p className="text-sm text-[#d4deea] text-center min-h-[1.25rem]">
              {showHeat
                ? 'Brighter tiles held more players’ mirrors.'
                : guide !== null
                  ? 'Tap the glowing tile to place a mirror.'
                  : (coast.hint ?? '')}
            </p>
          )}
          <div className="flex flex-wrap justify-center gap-2">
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

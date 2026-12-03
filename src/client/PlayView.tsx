import type { ReactNode } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CoastData, Mirror, Mirrors } from '../shared/coast.ts';
import { parseCoast } from '../shared/coast.ts';
import { traceBeam } from '../shared/beam.ts';
import { CoastScene } from './scene/CoastScene.tsx';
import { guideFor, markGuided, needsGuide } from './guide.ts';
import { isMuted, setMuted, sfx } from './sound.ts';

// Each tap cycles a water tile: empty, "/", "\", empty.
const NEXT: Readonly<Record<Mirror, Mirror | null>> = { '/': '\\', '\\': null };

// Long enough to watch the light reach the last ship before the card opens.
const CARD_DELAY = 1150;

export const WIDTH = 'w-full max-w-[min(94vw,62vh)]';

export const PRIMARY =
  'min-h-11 px-4 py-2 rounded-full bg-[#ffd66e] text-[#1b1606] font-semibold cursor-pointer hover:bg-[#ffe08d] active:scale-[0.98] transition disabled:opacity-40 disabled:cursor-default';
export const SECONDARY =
  'min-h-11 px-4 py-2 rounded-full border border-[#ffd66e]/60 text-[#ffe9a3] font-medium cursor-pointer hover:bg-[#ffd66e]/10 active:scale-[0.98] transition disabled:opacity-50 disabled:cursor-default';
export const QUIET = 'h-10 rounded-full text-[#b7c6d9] hover:bg-white/10 cursor-pointer';
export const PILL =
  'h-9 px-4 rounded-full border border-[#2a4468] bg-[#0d1b2e]/60 text-sm text-[#b7c6d9] hover:bg-white/10 cursor-pointer active:scale-[0.97] transition disabled:opacity-30 disabled:cursor-default';
export const ROUND =
  'w-9 h-9 rounded-full text-lg text-[#9fb3cc] hover:bg-white/10 disabled:opacity-30 cursor-pointer';

const verdict = (used: number, par: number) => {
  if (used <= par) return 'Perfect. You matched par.';
  return `${used - par} over par. Can it be done with ${par}?`;
};

export const SoundButton = () => {
  const [muted, setMutedState] = useState(isMuted);
  return (
    <button
      className={ROUND}
      onClick={() => {
        setMuted(!muted);
        setMutedState(!muted);
        if (muted) sfx.build();
      }}
      aria-label={muted ? 'Turn sound on' : 'Turn sound off'}
      aria-pressed={!muted}
      title={muted ? 'Sound off' : 'Sound on'}
    >
      <svg viewBox="0 0 24 24" className="w-5 h-5 mx-auto" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" stroke="none" />
        {muted ? (
          <path d="M16 9l5 6M21 9l-5 6" strokeLinecap="round" />
        ) : (
          <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" strokeLinecap="round" />
        )}
      </svg>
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
  const [showHeat, setShowHeat] = useState(false);

  const board = useMemo(() => parseCoast(coast.map), [coast]);
  const trace = useMemo(() => traceBeam(board, mirrors), [board, mirrors]);
  const [guide, setGuide] = useState(() => (needsGuide() ? guideFor(board) : null));
  // A one-off nudge after the first guided tap, if that mirror needs turning.
  const [coach, setCoach] = useState<string | null>(null);
  const canShowHeat = heat !== null && best !== null;
  const cardTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(cardTimer.current), []);

  const tap = (cell: number) => {
    setCoach(
      guide !== null && cell === guide.cell && guide.mirror !== '/'
        ? 'Nice. Tap the mirror again to turn it.'
        : null
    );
    if (guide !== null) {
      setGuide(null);
      markGuided();
    }
    const current = mirrors.get(cell);
    const nextMirror = current ? NEXT[current] : '/';
    const next = new Map(mirrors);
    if (nextMirror) next.set(cell, nextMirror);
    else next.delete(cell);
    setMirrors(next);
    if (!current) sfx.place();
    else if (nextMirror) sfx.flip();
    else sfx.remove();

    window.clearTimeout(cardTimer.current);
    if (!traceBeam(board, next).solved) {
      setCardOpen(false);
      return;
    }
    // Report and show the card when the coast first lights up, or when a
    // mirror is taken away and it still does (a cheaper solution).
    if (!trace.solved || next.size < mirrors.size) {
      setShowHeat(false);
      onSolved(next);
      cardTimer.current = window.setTimeout(() => setCardOpen(true), CARD_DELAY);
    }
  };

  const hint =
    guide !== null ? 'Tap the glowing tile to place a mirror.' : (coach ?? coast.hint ?? '');

  return (
    <div className="relative flex flex-col items-center justify-center h-full min-h-screen bg-[radial-gradient(ellipse_at_top,#0d2240_0%,#050c18_65%)] text-[#e8eef7] px-3 py-3 gap-2 overflow-hidden">
      <header className={`${WIDTH} flex items-center justify-between gap-2`}>
        <div className="w-9 shrink-0">{left}</div>
        <div className="text-center min-w-0">
          <p className="text-[11px] uppercase tracking-[0.2em] text-[#8ea6c4] truncate">{kicker}</p>
          <h1 className="text-xl font-semibold tracking-tight truncate [text-shadow:0_0_18px_rgba(255,214,110,0.35)]">
            {coast.name}
          </h1>
        </div>
        <div className="shrink-0 flex items-center justify-end gap-1">
          {right}
          <SoundButton />
        </div>
      </header>

      <div className={`${WIDTH} flex justify-between items-center text-sm text-[#b7c6d9]`}>
        <span className="flex items-center gap-1.5">
          <span className="text-[#8ea6c4]">Ships lit</span>
          {board.ships.map((ship) => (
            <span
              key={ship}
              className={`inline-block w-2.5 h-2.5 rounded-full transition ${
                trace.litShips.has(ship) ? 'bg-[#ffd66e] shadow-[0_0_8px_#ffd66e]' : 'bg-[#23385a]'
              }`}
            />
          ))}
        </span>
        <span>
          <span className="text-[#8ea6c4]">Mirrors</span> <strong className="text-white">{mirrors.size}</strong>
          <span className="text-[#8ea6c4]"> · par {coast.par}</span>
          {best !== null && <span className="text-[#8ea6c4]"> · best {best}</span>}
        </span>
      </div>

      <main className={`relative ${WIDTH} aspect-square`}>
        <CoastScene
          board={board}
          trace={trace}
          mirrors={mirrors}
          onTap={tap}
          heat={showHeat ? heat : null}
          editing={false}
          guide={guide?.cell ?? null}
          onShipLit={() => sfx.horn()}
          onAllLit={() => sfx.solved(mirrors.size <= coast.par)}
        />
      </main>

      <footer className={`${WIDTH} flex items-center justify-between gap-3`}>
        <p className="text-sm text-[#9fb3cc] min-h-[1.25rem]">
          {showHeat ? 'Brighter tiles held more players’ mirrors.' : hint}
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
              window.clearTimeout(cardTimer.current);
              setMirrors(new Map());
              setCardOpen(false);
              sfx.remove();
            }}
            disabled={mirrors.size === 0}
          >
            Clear
          </button>
        </div>
      </footer>

      {cardOpen && (
        <div
          className="fixed inset-0 z-10 flex items-center justify-center bg-[#050c18]/60 backdrop-blur-[3px] p-4 animate-[fade_200ms_ease-out]"
          role="dialog"
          aria-label="Coast lit"
        >
          <div className="w-full max-w-sm max-h-full overflow-y-auto rounded-3xl bg-[linear-gradient(180deg,#16294a_0%,#0f1d33_100%)] border border-[#ffd66e]/25 p-5 text-center shadow-[0_20px_60px_rgba(0,0,0,0.5),0_0_40px_rgba(255,214,110,0.12)] animate-[rise_320ms_cubic-bezier(0.2,1.4,0.4,1)]">
            <p className="text-[11px] uppercase tracking-[0.2em] text-[#ffd66e]">All ships lit</p>
            <p className="mt-2 text-4xl font-semibold">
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

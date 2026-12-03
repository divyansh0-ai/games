import './index.css';

import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { CoastData, Mirrors } from '../shared/coast.ts';
import { COASTS } from '../shared/coasts.ts';
import { formatDay } from '../shared/daily.ts';
import { emptyDraft } from '../shared/draft.ts';
import type { PuzzleResponse, SolveResponse } from '../shared/api.ts';
import { fetchPuzzle, joinSubreddit, shareResult, submitSolution } from './api.ts';
import type { Draft } from './Editor.tsx';
import { Editor } from './Editor.tsx';
import { PILL, PRIMARY, PlayView, ROUND, SECONDARY } from './PlayView.tsx';
import type { Best } from './progress.ts';
import { loadBest, saveBest } from './progress.ts';

// "daily" plays the post's coast (a daily or a community coast) and saves to
// the server. "practice" walks through the starter coasts with scores kept in
// the browser; it is what you get when the server can't be reached, such as
// in a local preview.
type Mode =
  | { kind: 'loading' }
  | { kind: 'post'; puzzle: PuzzleResponse }
  | { kind: 'practice' };

type View = { screen: 'play' } | { screen: 'editor' } | { screen: 'test'; coast: CoastData };

type Saving =
  | { status: 'idle' }
  | { status: 'saving' }
  | { status: 'saved'; response: SolveResponse }
  | { status: 'failed'; message: string };

const starterCoast = (index: number): CoastData => {
  const coast = COASTS[index];
  if (!coast) throw new Error(`No coast at ${index}`);
  return coast;
};

const firstUnsolved = (best: Best) => {
  const index = COASTS.findIndex((coast) => best[coast.id] === undefined);
  return index === -1 ? 0 : index;
};

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

const kicker = (puzzle: PuzzleResponse) => {
  if (puzzle.kind === 'community') return `A coast by u/${puzzle.author ?? 'someone'}`;
  if (!puzzle.day) return "Today's coast";
  if (puzzle.isToday) return `Tonight's coast · ${formatDay(puzzle.day)}`;
  return `The coast of ${formatDay(puzzle.day)}`;
};

export const App = () => {
  const [mode, setMode] = useState<Mode>({ kind: 'loading' });
  const [view, setView] = useState<View>({ screen: 'play' });
  const [draft, setDraft] = useState<Draft>(() => ({ name: '', map: emptyDraft() }));
  const [localBest, setLocalBest] = useState<Best>(loadBest);
  const [practiceIndex, setPracticeIndex] = useState(() => firstUnsolved(localBest));
  const [saving, setSaving] = useState<Saving>({ status: 'idle' });

  useEffect(() => {
    let live = true;
    fetchPuzzle()
      .then((puzzle) => {
        if (live) setMode({ kind: 'post', puzzle });
      })
      .catch((error: unknown) => {
        console.warn('No coast from the server, playing practice coasts instead:', error);
        if (live) setMode({ kind: 'practice' });
      });
    return () => {
      live = false;
    };
  }, []);

  if (mode.kind === 'loading') {
    return (
      <div className="flex items-center justify-center h-full min-h-screen bg-[#050c18] text-[#9fb3cc] text-sm animate-[drift_2s_ease-in-out_infinite]">
        Lighting the lamp…
      </div>
    );
  }

  const buildButton = (
    <button className={PILL} onClick={() => setView({ screen: 'editor' })}>
      Build
    </button>
  );

  if (view.screen === 'editor') {
    return (
      <Editor
        draft={draft}
        onChange={setDraft}
        onBack={() => setView({ screen: 'play' })}
        onTest={(coast) => setView({ screen: 'test', coast })}
        canPublish={mode.kind === 'post'}
      />
    );
  }

  if (view.screen === 'test') {
    const back = () => setView({ screen: 'editor' });
    return (
      <PlayView
        key={`test-${view.coast.map.join('')}`}
        coast={view.coast}
        kicker="Testing your coast"
        left={
          <button className={ROUND} onClick={back} aria-label="Back to the editor">
            ‹
          </button>
        }
        right={null}
        best={null}
        heat={null}
        onSolved={() => {}}
        summary={<p className="mt-3 text-xs text-[#7f93ad]">Nothing is saved while testing.</p>}
        cardActions={
          <button className={PRIMARY} onClick={back}>
            Back to the editor
          </button>
        }
        footerActions={null}
      />
    );
  }

  if (mode.kind === 'post') {
    const { puzzle } = mode;
    const save = (solution: Mirrors) => {
      setSaving({ status: 'saving' });
      submitSolution(solution)
        .then((response) => {
          setSaving({ status: 'saved', response });
          setMode({
            kind: 'post',
            puzzle: {
              ...puzzle,
              best: response.best,
              streak: response.streak,
              longestStreak: response.longestStreak,
              stats: response.stats,
            },
          });
        })
        .catch((error: unknown) => {
          setSaving({
            status: 'failed',
            message: error instanceof Error ? error.message : 'Could not save',
          });
        });
    };
    return (
      <PlayView
        key={`post-${puzzle.coast.id}`}
        coast={puzzle.coast}
        kicker={kicker(puzzle)}
        left={null}
        right={
          puzzle.streak > 0 ? (
            <span className="text-xs text-[#ffd66e]" title="Streak">
              {puzzle.streak}★
            </span>
          ) : null
        }
        best={puzzle.best}
        heat={puzzle.stats.solvers > 0 ? puzzle.stats.heat : null}
        onSolved={save}
        summary={
          <PostSummary
            saving={saving}
            isToday={puzzle.kind === 'daily' && puzzle.isToday}
          />
        }
        cardActions={
          saving.status === 'saved' && saving.response.saved ? (
            <CommunityActions subredditName={puzzle.subredditName} />
          ) : null
        }
        footerActions={buildButton}
      />
    );
  }

  const coast = starterCoast(practiceIndex);
  const isLast = practiceIndex === COASTS.length - 1;
  const goTo = (index: number) => setPracticeIndex(index);
  return (
    <PlayView
      key={`practice-${coast.id}`}
      coast={coast}
      kicker={`Practice ${practiceIndex + 1} of ${COASTS.length}`}
      left={
        <button
          className={ROUND}
          onClick={() => goTo(practiceIndex - 1)}
          disabled={practiceIndex === 0}
          aria-label="Previous coast"
        >
          ‹
        </button>
      }
      right={
        <button
          className={ROUND}
          onClick={() => goTo(practiceIndex + 1)}
          disabled={isLast}
          aria-label="Next coast"
        >
          ›
        </button>
      }
      best={localBest[coast.id] ?? null}
      heat={null}
      onSolved={(solution) => {
        const previous = localBest[coast.id];
        if (previous === undefined || solution.size < previous) {
          const updated = { ...localBest, [coast.id]: solution.size };
          setLocalBest(updated);
          saveBest(updated);
        }
      }}
      summary={null}
      cardActions={
        isLast ? null : (
          <button className={PRIMARY} onClick={() => goTo(practiceIndex + 1)}>
            Next coast
          </button>
        )
      }
      footerActions={buildButton}
    />
  );
};

type Ask = { status: 'idle' | 'busy' | 'done' } | { status: 'failed'; message: string };

const failed = (error: unknown): Ask => ({
  status: 'failed',
  message: error instanceof Error ? error.message : 'Something went wrong',
});

// The next step after solving: talk about it in the thread, and come back
// tomorrow.
const CommunityActions = ({ subredditName }: { subredditName: string | null }) => {
  const [share, setShare] = useState<Ask>({ status: 'idle' });
  const [join, setJoin] = useState<Ask>({ status: 'idle' });

  return (
    <>
      <button
        className={PRIMARY}
        disabled={share.status === 'busy' || share.status === 'done'}
        onClick={() => {
          setShare({ status: 'busy' });
          shareResult()
            .then(() => setShare({ status: 'done' }))
            .catch((error: unknown) => setShare(failed(error)));
        }}
      >
        {share.status === 'done'
          ? 'Shared in the comments'
          : share.status === 'busy'
            ? 'Posting…'
            : 'Share your result in the comments'}
      </button>
      {share.status === 'failed' && <p className="text-xs text-[#ff9b8a]">{share.message}</p>}
      {subredditName && (
        <button
          className={SECONDARY}
          disabled={join.status === 'busy' || join.status === 'done'}
          onClick={() => {
            setJoin({ status: 'busy' });
            joinSubreddit()
              .then(() => setJoin({ status: 'done' }))
              .catch((error: unknown) => setJoin(failed(error)));
          }}
        >
          {join.status === 'done'
            ? 'Joined. See you tomorrow night.'
            : `Join r/${subredditName} for tomorrow's coast`}
        </button>
      )}
      {join.status === 'failed' && <p className="text-xs text-[#ff9b8a]">{join.message}</p>}
    </>
  );
};

const PostSummary = ({ saving, isToday }: { saving: Saving; isToday: boolean }) => {
  if (saving.status === 'idle') return null;
  if (saving.status === 'saving') {
    return <p className="mt-3 text-xs text-[#7f93ad]">Saving…</p>;
  }
  if (saving.status === 'failed') {
    return (
      <p className="mt-3 text-xs text-[#ff9b8a]">
        Couldn’t save this one ({saving.message}). Your mirrors are still here.
      </p>
    );
  }
  const { stats, saved, streak, longestStreak } = saving.response;
  const share = stats.solvers > 0 ? Math.round((stats.atPar / stats.solvers) * 100) : 0;
  return (
    <div className="mt-3 flex flex-col gap-1 text-xs text-[#b7c6d9]">
      <p>
        {plural(stats.solvers, 'keeper has', 'keepers have')} lit this coast · {share}% at par
      </p>
      {saved ? (
        streak > 0 && (
          <p className="text-[#ffd66e]">
            Streak: {plural(streak, 'night', 'nights')}
            {longestStreak > streak && (
              <span className="text-[#7f93ad]"> · longest {longestStreak}</span>
            )}
          </p>
        )
      ) : (
        <p className="text-[#7f93ad]">Log in to Reddit to keep your score and streak.</p>
      )}
      {isToday && <p className="text-[#7f93ad]">A new coast comes in at midnight UTC.</p>}
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

import './index.css';

import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { showToast } from '@devvit/web/client';
import type { CoastData, Mirrors } from '../shared/coast.ts';
import { COASTS } from '../shared/coasts.ts';
import { formatDay } from '../shared/daily.ts';
import { emptyDraft } from '../shared/draft.ts';
import type { PuzzleResponse, SolveResponse } from '../shared/api.ts';
import { shareLine } from '../shared/share.ts';
import { readFixedHour } from './clock.ts';
import { fetchPuzzle, joinSubreddit, postComment, submitSolution } from './api.ts';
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

// "practice" on a post plays the starter coasts, then returns to the post.
type View =
  | { screen: 'play' }
  | { screen: 'practice' }
  | { screen: 'editor' }
  | { screen: 'test'; coast: CoastData };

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

// Changes the post's puzzle from its latest state, so answers that arrive
// out of order never undo each other.
const updatePuzzle =
  (change: Partial<PuzzleResponse>) =>
  (mode: Mode): Mode =>
    mode.kind === 'post' ? { kind: 'post', puzzle: { ...mode.puzzle, ...change } } : mode;

const firstUnsolved = (best: Best) => {
  const index = COASTS.findIndex((coast) => best[coast.id] === undefined);
  return index === -1 ? 0 : index;
};

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong');

const toast = (text: string, success = false) => {
  try {
    showToast({ text, appearance: success ? 'success' : 'neutral' });
  } catch {
    // Outside Reddit there is nowhere to show it.
  }
};

// Short, to fit above the coast's name on a phone.
const kicker = (puzzle: PuzzleResponse) => {
  if (puzzle.kind === 'community') return `By u/${puzzle.author ?? 'someone'}`;
  if (!puzzle.day) return 'Tonight';
  if (puzzle.isToday) return formatDay(puzzle.day);
  return `From ${formatDay(puzzle.day)}`;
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
      <div className="flex items-center justify-center h-full min-h-screen bg-[#0a1424] text-[#9fb3cc] text-sm">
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

  if (mode.kind === 'post' && view.screen !== 'practice') {
    const { puzzle } = mode;
    const save = (solution: Mirrors) => {
      setSaving({ status: 'saving' });
      submitSolution(solution)
        .then((response) => {
          setSaving({ status: 'saved', response });
          setMode(
            updatePuzzle({
              best: response.best,
              streak: response.streak,
              longestStreak: response.longestStreak,
              stats: response.stats,
            })
          );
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
          <>
            <ShareActions
              puzzle={puzzle}
              saving={saving}
              onShared={() => setMode(updatePuzzle({ commented: true }))}
              onJoined={() => setMode(updatePuzzle({ joined: true }))}
            />
            <button className={SECONDARY} onClick={() => setView({ screen: 'practice' })}>
              Play more coasts
            </button>
          </>
        }
        footerActions={
          <>
            <button className={PILL} onClick={() => setView({ screen: 'practice' })}>
              More coasts
            </button>
            {buildButton}
          </>
        }
        clock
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
      kicker={`Practice ${practiceIndex + 1}/${COASTS.length}`}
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
      footerActions={
        mode.kind === 'post' ? (
          <>
            <button className={PILL} onClick={() => setView({ screen: 'play' })}>
              Today’s coast
            </button>
            {buildButton}
          </>
        ) : (
          buildButton
        )
      }
    />
  );
};

type ShareProps = {
  puzzle: PuzzleResponse;
  saving: Saving;
  onShared: () => void;
  onJoined: () => void;
};

// The comment's markdown has the coast's name in bold; show it that way.
const Preview = ({ line }: { line: string }) => (
  <>
    {line.split('**').map((part, i) => (i % 2 === 1 ? <strong key={i}>{part}</strong> : part))}
  </>
);

// On a post, the card offers to share the result in the comments (from the
// player's account) and to join the subreddit for tomorrow's coast. Logged-out
// players get neither.
const ShareActions = ({ puzzle, saving, onShared, onJoined }: ShareProps) => {
  const [busy, setBusy] = useState<'share' | 'join' | null>(null);
  const [joinedNow, setJoinedNow] = useState(false);
  if (puzzle.username === null) return null;

  const result = saving.status === 'saved' && saving.response.saved ? saving.response : null;
  const line = result
    ? shareLine({
        coastName: puzzle.coast.name,
        best: result.best,
        par: result.par,
        streak: result.streak,
      })
    : null;

  const share = () => {
    setBusy('share');
    postComment()
      .then(({ status }) => {
        onShared();
        if (status === 'posted') toast('Shared in the comments', true);
        else toast('You already shared this coast');
      })
      .catch((error: unknown) => toast(`Couldn’t share: ${messageOf(error)}`))
      .finally(() => setBusy(null));
  };

  const join = () => {
    setBusy('join');
    joinSubreddit()
      .then(() => {
        setJoinedNow(true);
        onJoined();
        toast(`Joined r/${puzzle.subredditName}. Tomorrow’s coast will be in your feed.`, true);
      })
      .catch((error: unknown) => toast(`Couldn’t join: ${messageOf(error)}`))
      .finally(() => setBusy(null));
  };

  return (
    <>
      {line && !puzzle.commented && (
        <p className="rounded-xl bg-[#0a1424]/70 border border-[#2a4468] px-3 py-2 text-left text-xs text-[#b7c6d9]">
          <span className="block text-[10px] uppercase tracking-[0.14em] text-[#7f93ad]">
            Your comment
          </span>
          <Preview line={line} />
        </p>
      )}
      {line && (
        <button
          className={PRIMARY}
          onClick={share}
          disabled={puzzle.commented || busy === 'share'}
        >
          {puzzle.commented
            ? 'Shared in the comments ✓'
            : busy === 'share'
              ? 'Sharing…'
              : 'Share in the comments'}
        </button>
      )}
      {puzzle.subredditName && (!puzzle.joined || joinedNow) && (
        <button className={SECONDARY} onClick={join} disabled={joinedNow || busy === 'join'}>
          {joinedNow
            ? `Joined r/${puzzle.subredditName} ✓`
            : busy === 'join'
              ? 'Joining…'
              : `Join r/${puzzle.subredditName} for tomorrow’s coast`}
        </button>
      )}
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

readFixedHour();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

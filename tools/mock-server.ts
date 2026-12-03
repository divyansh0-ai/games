// A stand-in for the Reddit server, to try the post screens outside Reddit:
// it serves the built client (dist/client) and answers /api with the same
// game code the real server uses, keeping everything in memory.
//
//   npm run mock                     # a daily post, logged in as "keeper"
//   npm run mock -- --logged-out     # as a logged-out visitor
//   npm run mock -- --community      # a player-made coast
//   npm run mock -- --fresh          # nobody has played yet
//   npm run mock -- --coast=the-reef --port=4180
//
// Then open http://localhost:4174/ for the game, or /splash.html for the
// feed view. Comments and subscriptions are printed here instead of posted.

import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import type {
  CommentResponse,
  ErrorResponse,
  PublishResponse,
  PuzzleResponse,
  SolveResponse,
  Stats,
  SubscribeResponse,
} from '../src/shared/api.ts';
import { readMirrors } from '../src/shared/api.ts';
import type { CoastData } from '../src/shared/coast.ts';
import { parseCoast } from '../src/shared/coast.ts';
import { traceBeam } from '../src/shared/beam.ts';
import { solve } from '../src/shared/solver.ts';
import { checkDraft } from '../src/shared/draft.ts';
import type { Streak } from '../src/shared/daily.ts';
import { addDays, advanceStreak, coastById, coastForDay, dayOf, liveStreak } from '../src/shared/daily.ts';
import { shareLine } from '../src/shared/share.ts';

const args = new Map(
  process.argv.slice(2).map((arg) => {
    const [key = '', value = 'true'] = arg.replace(/^--/, '').split('=');
    return [key, value];
  })
);

const port = Number(args.get('port') ?? 4174);
const loggedIn = !args.has('logged-out');
const community = args.has('community');
const fresh = args.has('fresh');
const username = 'keeper';
const subredditName = 'lightkeeper_dev';

const today = dayOf(new Date());
const chosen = coastById(args.get('coast') ?? '');
// A player-made coast, with its par worked out by the solver as the real
// server does when one is published.
const communityCoast = (): CoastData => {
  const map = ['o..#...', '.......', '...*...', '.......', '#.....o', '.......', '...^...'];
  const result = solve(parseCoast(map));
  if (result.status !== 'solved') throw new Error('The mock community coast has no solution');
  return { id: 'u-mock', name: 'Gull Rock Run', par: result.solution.par, map };
};
const coast: CoastData = community ? communityCoast() : (chosen ?? coastForDay(today));
const board = parseCoast(coast.map);

// Other players: a few dozen, most of them on a par solution.
const stats: Stats = { solvers: 0, atPar: 0, heat: {} };
if (!fresh) {
  const result = solve(board);
  const cells = result.status === 'solved' ? [...result.solution.mirrors.keys()] : [];
  stats.solvers = 23;
  stats.atPar = 9;
  for (const cell of cells) stats.heat[String(cell)] = 9;
  const water = board.tiles.flatMap((kind, cell) => (kind === 'water' ? [cell] : []));
  water.slice(0, 14).forEach((cell, i) => {
    if (!cells.includes(cell) && i % 3 === 0) stats.heat[String(cell)] = 1 + (i % 4);
  });
}

let best: number | null = null;
let layout: number[] = [];
// Two nights in a row so far: lighting today's coast makes it three.
let streak: Streak = fresh
  ? { lastDay: null, current: 0, longest: 0 }
  : { lastDay: addDays(today, -1), current: 2, longest: 5 };
let commented = false;
let joined = false;

const puzzle = (): PuzzleResponse => ({
  type: 'puzzle',
  kind: community ? 'community' : 'daily',
  author: community ? 'harbourmaster' : null,
  day: community ? null : today,
  isToday: !community,
  coast,
  username: loggedIn ? username : null,
  subredditName,
  best,
  streak: liveStreak(streak, today),
  longestStreak: streak.longest,
  stats,
  commented,
  joined,
});

const send = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
};

const fail = (res: ServerResponse, message: string, status = 400) =>
  send(res, status, { status: 'error', message } satisfies ErrorResponse);

const readBody = async (req: IncomingMessage): Promise<unknown> => {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk));
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return null;
  }
};

const solveRoute = async (req: IncomingMessage, res: ServerResponse) => {
  const body = await readBody(req);
  const mirrors = readMirrors(
    board,
    body && typeof body === 'object' && 'mirrors' in body ? body.mirrors : undefined
  );
  if (typeof mirrors === 'string') return fail(res, mirrors);
  if (!traceBeam(board, mirrors).solved) return fail(res, 'Not every ship is lit');
  const used = mirrors.size;
  if (!loggedIn) {
    const response: SolveResponse = {
      type: 'solve',
      used,
      par: coast.par,
      best: used,
      improved: false,
      saved: false,
      streak: 0,
      longestStreak: 0,
      stats,
    };
    return send(res, 200, response);
  }
  const previous = best;
  const improved = previous === null || used < previous;
  if (improved) {
    for (const cell of layout) stats.heat[String(cell)] = (stats.heat[String(cell)] ?? 1) - 1;
    layout = [...mirrors.keys()];
    for (const cell of layout) stats.heat[String(cell)] = (stats.heat[String(cell)] ?? 0) + 1;
    best = used;
    if (previous === null) stats.solvers += 1;
    if (used <= coast.par && (previous === null || previous > coast.par)) stats.atPar += 1;
  }
  if (!community) streak = advanceStreak(streak, today);
  const response: SolveResponse = {
    type: 'solve',
    used,
    par: coast.par,
    best: best ?? used,
    improved,
    saved: true,
    streak: liveStreak(streak, today),
    longestStreak: streak.longest,
    stats,
  };
  return send(res, 200, response);
};

const api = async (req: IncomingMessage, res: ServerResponse, path: string) => {
  if (req.method === 'GET' && path === '/api/puzzle') return send(res, 200, puzzle());
  if (req.method !== 'POST') return fail(res, 'Not found', 404);
  if (path === '/api/solve') return solveRoute(req, res);

  if (path === '/api/comment') {
    if (!loggedIn) return fail(res, 'Log in to Reddit to comment', 401);
    if (best === null) return fail(res, 'Light every ship first');
    if (commented) {
      return send(res, 200, { type: 'comment', status: 'already' } satisfies CommentResponse);
    }
    commented = true;
    const text = shareLine({ coastName: coast.name, best, par: coast.par, streak: liveStreak(streak, today) });
    console.log(`[comment as u/${username}] ${text}`);
    return send(res, 200, { type: 'comment', status: 'posted' } satisfies CommentResponse);
  }

  if (path === '/api/subscribe') {
    if (!loggedIn) return fail(res, 'Log in to Reddit to join', 401);
    joined = true;
    console.log(`[subscribe] u/${username} joined r/${subredditName}`);
    return send(res, 200, { type: 'subscribe' } satisfies SubscribeResponse);
  }

  if (path === '/api/coasts') {
    if (!loggedIn) return fail(res, 'Log in to Reddit to publish a coast');
    const body = await readBody(req);
    const isObject = !!body && typeof body === 'object';
    const check = checkDraft(
      isObject && 'name' in body ? body.name : undefined,
      isObject && 'map' in body ? body.map : undefined
    );
    if (!check.ok) return fail(res, check.problem);
    console.log(`[publish] "${check.coast.name}" par ${check.coast.par}`);
    const response: PublishResponse = {
      type: 'publish',
      postId: 't3_mock',
      url: `https://www.reddit.com/r/${subredditName}/comments/mock/`,
    };
    return send(res, 200, response);
  }
  return fail(res, 'Not found', 404);
};

const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.map': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};

const root = normalize(join(import.meta.dirname, '..', 'dist', 'client'));

const serveFile = async (res: ServerResponse, path: string) => {
  const file = normalize(join(root, path === '/' ? 'game.html' : path));
  if (!file.startsWith(root + sep)) return fail(res, 'Not found', 404);
  try {
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(data);
  } catch {
    fail(res, 'Not found (run "npm run build" first?)', 404);
  }
};

createServer((req, res) => {
  const path = new URL(req.url ?? '/', 'http://localhost').pathname;
  const handle = path.startsWith('/api/') ? api(req, res, path) : serveFile(res, path);
  handle.catch((error: unknown) => {
    console.error(error);
    fail(res, 'Mock server error', 500);
  });
}).listen(port, () => {
  console.log(
    `Mock Lightkeeper on http://localhost:${port}/ (splash: /splash.html) · ` +
      `${community ? 'community' : 'daily'} coast "${coast.name}" · ` +
      `${loggedIn ? `logged in as u/${username}` : 'logged out'}${fresh ? ' · fresh' : ''}`
  );
});

# Lightkeeper

A daily light-bending puzzle that runs inside a Reddit post.

You keep a lighthouse on a foggy coast. Ships are stranded in the dark, and you
place mirrors on the water to bounce your beam onto every one of them. A new
coast arrives every night, and players can build coasts of their own.

> Status: the 3D coast, daily posts, saved scores, streaks, streak flair, the
> "where others put mirrors" map, sharing to the comments and the level editor
> are built and tested in a browser against a stand-in server. None of it has
> run on Reddit yet. See [DESIGN.md](DESIGN.md) for the plan.

## How to play

1. The beam leaves the lighthouse in a straight line.
2. Tap a water tile to place a mirror. Tap again to flip it, and a third time to
   remove it.
3. Rocks stop the beam. Crystals split it in two.
4. Light every ship to win.
5. Use as few mirrors as you can. Matching **par** (the fewest possible) counts
   as a perfect solve.

The coast is a small 3D night sea. The beam sweeps out from the lamp, each
ship lights its lantern and sounds its horn when the light reaches it, and
when every ship is lit the coast glows gold and lanterns float up. Sound can
be turned off with the speaker button. On your very first coast a glowing
tile shows where to put your first mirror.

After you solve tonight's coast you see how you did against par, how many
players have lit it and how many matched par, and your streak. From there you
can share your result as a comment (it never gives the answer away), join
the subreddit for tomorrow's coast, and see where other players put their
mirrors.

A new coast is posted every day at midnight UTC. Solving a coast on its own day
keeps your streak going, and your streak shows as flair ("Keeper · 3 nights")
unless you have chosen flair of your own.

## Build your own coast

Tap **Build** under any coast to open the editor. Pick a tile (lighthouse, ship,
rock, crystal or erase) and tap the board; tap the lighthouse again to turn it.
As you build, a solver checks the coast and tells you its par, or what is wrong:
no lighthouse, no ship, no way to light every ship with 8 mirrors or fewer, or
nothing to do because the light already reaches every ship.

You can show a solution, play your coast before publishing, and then publish it
as its own post titled with its name, your username and its par. The server
checks the coast again before posting, and each player can publish once a
minute.

## Development

Needs Node 24 or newer.

```bash
npm install
npm run login      # sign the Devvit CLI in to your Reddit account (once)
npm run dev        # build, upload and playtest live on a test subreddit
```

Other commands:

| Command | What it does |
|---|---|
| `npm run build` | Build the client and server into `dist/` |
| `npm run test:types` | Type check |
| `npm run lint` | Lint `src/` |
| `npm run test:unit` | Run `src/**/*.test.ts` with Node's test runner |
| `npm run deploy` | Type check, lint, then upload a new version |

Do **not** run `npm run launch` during the hackathon. It submits the app for
publishing, and the hackathon asks entrants to upload and playtest only.

## Project layout

- `src/client/` runs in the post's iframe. `splash.html` is the small view in the
  feed; `game.html` is the full game.
- `src/server/` runs on Devvit's servers (Hono). Redis and the Reddit API are
  available here through `@devvit/web/server`.
- `src/server/routes/api.ts` serves `GET /api/puzzle`, `POST /api/solve`,
  `POST /api/coasts` (publish), `POST /api/share` (posts the player's result
  as a comment from their account, once per post) and `POST /api/join`
  (joins the subreddit). The server re-traces every submitted solution
  and re-checks every published coast.
- `src/client/` has `PlayView.tsx` (the play screen, used for posts, practice
  and testing), `Editor.tsx` (the level editor), `scene/` (the 3D coast:
  `engine.ts` is the Three.js scene, `CoastScene.tsx` its React wrapper),
  `sound.ts` (sounds made with Web Audio), `guide.ts` (the first-coast
  pointer) and `CoastBoard.tsx` (the flat drawing used when a device has no
  WebGL).
- `src/shared/draft.ts` holds the rules for player-made coasts, shared by the
  editor and the server.
- `src/server/core/post.ts` creates the daily post. It runs from the midnight
  UTC schedule, when the app is installed, and from the moderator menu item
  "Lightkeeper: post today's coast". Each day is posted only once.
- `src/shared/` holds code used by both sides: `coast.ts` (coast format and
  parsing), `beam.ts` (tracing the light), `solver.ts` (finding par),
  `coasts.ts` (the starter coasts), `daily.ts` (days, the coast for each day,
  streaks) and `api.ts` (request and response types, input checks).
- If the client can't reach the server it falls back to a practice mode that
  walks through the starter coasts, with bests kept in the browser.
- `src/tests/` holds unit tests. They check every starter coast's par and
  compare the solver against trying every possible mirror layout.
- `devvit.json` registers the post entry points, menu items and triggers.

Built from Reddit's [devvit-template-react](https://github.com/reddit/devvit-template-react).

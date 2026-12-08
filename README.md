# Lightkeeper

A daily light-bending puzzle that runs inside a Reddit post.

You keep a lighthouse on a foggy coast. Ships are stranded in the dark, and you
place mirrors on the water to bounce your beam onto every one of them, while
keeping it off the pirate ships lurking nearby. A new coast arrives every
night, and players can build coasts of their own.

**Play it:** open a Lightkeeper post on Reddit (desktop or the Reddit app)
and tap **Light the coast**. Built for Reddit's Game of the Day Hackathon
with Devvit Web.

**Highlights**
- A new coast every day, with par worked out by a solver, streaks shown as
  flair, and spoiler-free sharing to the comments.
- A 3D night sea with islands, galleons and ocean liners, pirate ships to keep
  in the dark, and a sky that follows your clock from sunrise to starry night.
- Ten more coasts to play after the daily one, each under its own sky.
- A level editor: players build coasts, the solver checks them, and each one
  becomes its own post.

## How to play

1. The beam leaves the lighthouse in a straight line.
2. Tap a water tile to place a mirror. Tap again to flip it, and a third time to
   remove it.
3. Rocks stop the beam. Crystals split it in two.
4. Pirate ships (black sails with a skull) must stay in the dark. If the beam
   touches one, it stops there, the pirates sound the alarm, and the coast
   doesn't count until you steer the light away.
5. Light every ship, with no pirate in the light, to win.
6. Use as few mirrors as you can. Matching **par** (the fewest possible) counts
   as a perfect solve. Mirrors are limited: each coast gives you par + 2
   ("Mirrors 3/4"). With none left, lift one before placing another.

When every ship is lit, they sail home to the lighthouse and the camera
follows one of them in, then the result card opens. The header and footer
are frosted glass over the coast, which fills the screen. While a pirate
sees your light, the screen's edges glow red and a skull marks the ship.

The coast is drawn in 3D: a sea with islands, wooded hills and mountains
around the board, a lighthouse whose beam travels out tile by tile, ships
whose lanterns and sails light up as the beam reaches them, pirate ships
with a smouldering red lantern that fire a cannon when the light finds them,
and a burst of gold when every ship is lit. Each ship sounds its horn, the
coast chimes when it is solved, and taps click (the speaker button in the
corner mutes it all).

The sky follows your own clock, like the real world: a starry night with the
Milky Way and shooting stars after midnight, a **sunrise** with gulls and a
golden path on the water, bright **day** over a turquoise sea, a
pink-and-orange **evening**, then a **moonlit night**. The light changes
gradually as time passes, even while you play, and the header says which
part of the day it is. That is today's coast; the extra coasts (**More coasts** on a post) each keep their own sky, so every level looks different. Stormy coasts are the exception: they keep their
**thunderstorm**, with rain, lightning and thunder, at any hour. The board is
the same sea as everything around it, with only a faint grid, so it feels
part of the scene. To see another hour, set localStorage `lightkeeper.hour`
(for example `19.5`) and reload. Keyboard and screen reader players move between tiles
with the arrow keys and press Enter to place a mirror.

After you solve tonight's coast you see how you did against par, how many
players have lit it and how many matched par, and your streak. From there
you can:

- **Share in the comments**: posts one spoiler-free line from your account,
  such as "Lit every ship on **Harbour Mouth** with 2 mirrors, matching par
  ⭐ · 🔥 4-night streak". It never says where the mirrors go.
- **Join the subreddit** so tomorrow's coast shows up in your feed.
- **See where others put mirrors**, as glowing tiles with counts.

The post in the feed shows tonight's coast before you open it: its number,
name, a small map, par, how many keepers lit it, and your best and streak.

A new coast is posted every day at midnight UTC. Solving a coast on its own day
keeps your streak going, and your streak shows as flair ("Keeper · 3 nights")
unless you have chosen flair of your own.

## Build your own coast

Tap **Build** under any coast to open the editor. Pick a tile (lighthouse, ship,
pirate, rock, crystal or erase) and tap the board; tap the lighthouse again to
turn it. As you build, a solver checks the coast and tells you its par, or what
is wrong: no lighthouse, no ship, no way to light every ship (and keep the
pirates dark) with 8 mirrors or fewer, or nothing to do because the light
already reaches every ship.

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
| `npm run mock` | Build, then serve the game with a stand-in server (see below) |
| `npm run test:types` | Type check |
| `npm run lint` | Lint `src/` |
| `npm run test:unit` | Run `src/**/*.test.ts` with Node's test runner |
| `npm run deploy` | Type check, lint, then upload a new version |

### Trying it without Reddit

`npm run mock` serves the built game on http://localhost:4174/ with an
in-memory `/api` that runs the same game code as the real server, so the post
screens (scores, streaks, others' mirrors, sharing, joining) work in a normal
browser. `/splash.html` is the feed view. Comments and subscriptions are
printed in the terminal instead of being posted. Add flags after `--`:

```bash
npm run mock -- --logged-out           # a visitor who isn't logged in
npm run mock -- --community            # a player-made coast
npm run mock -- --fresh --coast=the-reef   # nobody has played yet
```

Any other static server on `dist/client` (no `/api`) shows practice mode,
which walks through the starter coasts.

The 3D coast lowers its resolution, then turns off its glow, on devices that
can't keep up. To keep full quality while testing, run
`localStorage.setItem('lightkeeper.quality', 'high')` in the console.

Do **not** run `npm run launch` during the hackathon. It submits the app for
publishing, and the hackathon asks entrants to upload and playtest only.

## Notes for testing on Reddit

The game has been played in a headless browser at phone and desktop sizes,
in practice mode and against the mock server, but not yet inside Reddit, and
sound and vibration can't be heard or felt there. After `npm run login` and
`npm run dev`, check:

1. **The 3D coast** opens in the expanded view on desktop and in the iOS and
   Android apps. If a device has no WebGL 2, the flat board appears instead;
   note which you see. Check it stays smooth on a mid-range phone, and that
   taps land on the tile under your finger.
2. **Sound** starts on the first tap. On iPhones check it plays with the
   silent switch both ways, that the mute button works and is remembered,
   and that the sea stops when you leave the post.
3. **Share in the comments** posts the line as you (`runAs: 'USER'`, with
   `SUBMIT_COMMENT` in `devvit.json`), only once per player per post, and the
   toast shows. If Reddit refuses, the server log says why
   ("Comment failed for ..."). User actions may need Reddit's approval
   before they work for players other than you.
4. **Join r/...** subscribes you (`SUBSCRIBE_TO_SUBREDDIT`).
5. **The feed splash** loads tonight's coast inline, fits the post's height,
   and its button opens the game.
6. **The loading background**: `devvit.json` sets each view's
   `styles.backgroundColor` to the game's dark blue (an experimental option in
   this Devvit version). If `devvit upload` rejects it, delete the two
   `styles` blocks.
7. **Load time**: the game's script is about 670 KB (Three.js) plus 230 KB
   shared with the splash. Check how long the expanded view takes to appear
   on a phone.
8. **Vibration** on tap works on Android (iOS doesn't support it).

## Project layout

- `src/client/` runs in the post's iframe. `splash.html` is the small view in the
  feed; `game.html` is the full game.
- `src/server/` runs on Devvit's servers (Hono). Redis and the Reddit API are
  available here through `@devvit/web/server`.
- `src/server/routes/api.ts` serves `GET /api/puzzle`, `POST /api/solve`,
  `POST /api/coasts` (publish), `POST /api/comment` (share a result) and
  `POST /api/subscribe` (join). The server re-traces every submitted
  solution, re-checks every published coast, and writes shared comments from
  the saved score rather than anything the client sends.
- `src/client/` has `PlayView.tsx` (the play screen, used for posts, practice
  and testing), `Editor.tsx` (the level editor), `sound.ts` (Web Audio
  sounds, made in code), `guide.ts` (the first-tap pointer) and
  `CoastBoard.tsx` (the flat board, used when WebGL isn't available).
- `src/client/scene/` is the 3D coast, made with Three.js: `CoastScene.tsx`
  (the React side: taps, hover, the hidden tile buttons for keyboards and
  screen readers), `engine.ts` (renderer, camera, lights, animation),
  `models.ts`, `water.ts` (the sea shader), `beam.ts`, `effects.ts`
  (ripples and sparkles) and `textures.ts`.
- `src/client/splash.tsx` is the feed view. It loads no 3D code.
- `src/shared/draft.ts` holds the rules for player-made coasts, shared by the
  editor and the server.
- `src/server/core/post.ts` creates the daily post. It runs from the midnight
  UTC schedule, when the app is installed, and from the moderator menu item
  "Lightkeeper: post today's coast". Each day is posted only once.
- `src/shared/` holds code used by both sides: `coast.ts` (coast format and
  parsing), `beam.ts` (tracing the light), `solver.ts` (finding par),
  `coasts.ts` (the starter coasts), `daily.ts` (days, the coast for each day,
  streaks), `share.ts` (the shared comment's text) and `api.ts` (request and
  response types, input checks).
- `tools/mock-server.ts` is the stand-in server for `npm run mock`.
- If the client can't reach the server it falls back to a practice mode that
  walks through the starter coasts, with bests kept in the browser.
- `src/tests/` holds unit tests. They check every starter coast's par and
  compare the solver against trying every possible mirror layout.
- `devvit.json` registers the post entry points, menu items and triggers.

Built from Reddit's [devvit-template-react](https://github.com/reddit/devvit-template-react).

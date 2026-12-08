# Lightkeeper design notes

Entry for Reddit's Game of the Day Hackathon (Devpost). Submissions close
**Tuesday 8 December 2026, 6:00 pm Pacific** (7:30 am 9 December, India).
Target: submit on 7 December and keep the 8th spare.

## Why this game

Earlier Reddit hackathon winners share two traits:

- **Players make content.** BridgeDit (Best Daily Game, Reddit Daily Games
  Hackathon 2026) built a level editor for its own daily puzzles, then opened it
  to players. Oneline, krawlings, TinTen and Sketchy Solutions won on player-made
  content too.
- **Small, tactile puzzles with one clear daily set** do well (Hexaword,
  SerpenTiles, Quipit, Fully Packed).

Judges play the demo post in a subreddit of under 200 members, so the game must
be fun alone. The community features make it better but must never be required.

Avoid: word games (already won many times), anything that copies a past winner
(past winners are ineligible and clones score low), Reddit-themed jokes.

## Rules

- Grid: 7×7, so it fits a phone.
- Tiles: water (empty), rock (blocks the beam), crystal (splits the beam into
  the straight-on and reflected directions), ship (target), pirate ship (must
  stay dark: the beam stops at it), lighthouse (source, with a facing
  direction). Maps write a pirate as `p`.
- The player places mirrors on water tiles. Each tap cycles
  empty → `/` → `\` → empty.
- Win when every ship is lit and no pirate ship is. The solver needs no
  change for pirates beyond that final check: a mirror placed before the beam
  reaches a pirate can still steer it away, so searching along the beam still
  finds every minimal solution (the unit tests check it against brute force
  on random coasts with pirates).
- Mirrors are limited to par + 2 per coast (shown as "Mirrors 3/4"); with
  none left a tap on empty water is refused with a message.
- Score is the number of mirrors used. **Par** is the minimum, worked out by the
  solver. Matching par is a perfect solve.

## Daily loop

Built (24 Nov). Not yet tried on Reddit.

- A scheduled job posts "Tonight's Coast" each day at midnight UTC. For now it
  rotates through the starter coasts (`coastForDay` in `src/shared/daily.ts`);
  replace that with a list of made dailies.
- Redis keys, per subreddit: `daily:{day}` (post id), `best:{postId}` and
  `layout:{postId}` (per player), `stats:{postId}` (solvers, atPar),
  `heat:{postId}` (players per cell), `streak:{userId}`, `comment:{postId}`
  (the comment each player shared) and `joined` (players who joined from the
  game).
- The heat map only appears after you have solved the coast, so it never
  spoils it.
- Result card after solving: mirrors used against par, the share of players who
  hit par, current streak, and a heatmap of where other players put mirrors.
  It opens about a second after the solve, as a sheet over the coast, so the
  celebration is seen first. A tap outside it or Escape closes it, and the
  header (with the mute button) stays usable above it.
- "Share in the comments" posts a spoiler-free line as the player
  (`submitComment` with `runAs: 'USER'`): the coast's name, mirrors against
  par and the streak, never positions, so the comments become a scoreboard
  without spoiling anything. The server writes it from the saved best and
  streak (`src/shared/share.ts`, which also strips links, mentions and
  formatting from player-made coast names), once per player per post: it
  claims `comment:{postId}` for the player with `hSetNX` before posting and
  releases it if posting fails.
- "Join r/<sub> for tomorrow's coast" calls `subscribeToCurrentSubreddit()`;
  the `joined` hash remembers it so the button doesn't come back.
- Streak shown as user flair, for example "Keeper · 7 nights".
- The feed splash fetches `/api/puzzle` and shows the coast's number, name, a
  spoiler-free map (no mirrors), par, players and the player's best and
  streak, so the post sells itself in the feed. It loads no 3D code.

## Level editor

Built (24 Nov), except featuring community coasts as dailies. Not yet tried on
Reddit.

- Community posts carry the whole coast in postData
  (`{ kind: 'community', author, coast }`) and are listed in the Redis sorted
  set `community` by publish time. Play, scores and the heat map work on them
  as on dailies; they don't count toward streaks.
- Still to do: a way to pick top-voted community coasts as future dailies (for
  example a moderator menu item that adds a community post's coast to the
  daily schedule), and the "Featured Keeper" flair.
- Coast names go to Reddit as `userGeneratedContent` so its safety checks see
  them; there is no other name filter yet.

- Place the lighthouse, ships, rocks and crystals.
- The solver must prove a coast solvable and compute its par before it can be
  published. Unsolvable coasts cannot go out.
- Each published coast becomes its own post. The top-voted ones become future
  dailies, and their makers get a "Featured Keeper" flair.
- The same editor is used to make the first 2–3 weeks of dailies, so the game
  never depends on players during judging.

## Onboarding

The first three coasts teach by playing: one mirror, then a rock, then a crystal.
Black Flag Bay (practice 6) brings in pirate ships: the straight beam runs into
one, so the first thing a player learns is to go around it. No wall of
instructions. Contextual hints only when the player is stuck, and a red line
("Arr! Pirates see your light. Steer it away.") while a pirate is in the
light.

Pirate coasts added on 8 December: Black Flag Bay (par 2), Cutlass Cove (par
3, one solution), Smugglers' Run (par 4) and Cannon Point (par 5). The pirates
are original: generic black sails and a skull and crossbones, not characters
from any series.

On the first coast a player ever opens (a flag in localStorage), a gold arrow
bobs over one tile and the tile throbs: the first tile on the beam's path
where the solver's solution puts a mirror. It goes at the first tap.

## Look and feel

Rebuilt in 3D on 3 December, with the same rules.

- **Scene.** Three.js, one canvas. A night coast seen from about 56° above,
  fitted to the screen whatever its shape: on a tall phone there is sea above
  and below, on a wide screen to the sides, and the edges fade into the
  page's colour. Moonlight from behind, a softer light from the player's side
  and a warm light at the lamp.
- **Sea.** One shader: small waves, a faint tile grid, the sky's reflection,
  the sun's or moon's path past the far edge with a few twinkling glints,
  the beam's light on the water, the hover and first-tap highlights, and on a
  solve a gold wave out from the lighthouse after which the grid lines stay
  gold. Far from the board it fades into the sky's haze.
- **Skies** (added 8 December). Each coast has one: night, dawn, sunset,
  storm or galaxy (`sky` in `src/shared/coasts.ts`, two of each; a coast
  without one gets one from its id, `skyFor` in `src/shared/sky.ts`). The
  sky is plain data in `src/client/scene/skies.ts`: colours of the page, sea,
  tiles, haze and reflected sky, the sun's or moon's path, wave height and
  speed, the lights, exposure and bloom, and its weather. Dawn has a golden
  path and gulls; sunset an orange path and birds; the storm rough water,
  rain (streaks over the coast and rings on the water, and its sound) and
  lightning every 5 to 12 seconds: a bolt beyond the board, a flash and a
  flicker, and thunder a moment later. The galaxy night has a glassy sea
  reflecting stars, the Milky Way and now and then a shooting star. The feed
  splash takes the sky's colours and names it ("Thunderstorm · par 4").
- **The real day** (8 December). Except on stormy coasts, the sky follows
  the player's local clock (`liveStyle` in `src/shared/skies.ts`): galaxy
  night after midnight, night at 5, dawn at 6:12, full day from 8:30 to
  16:18, sunset at 18:24, night at 20:00, galaxy again from 22:30. Between
  these the styles blend (colours, light, haze, waves), eased so each part of
  the day lingers; the engine repaints every two seconds and swaps the
  weather (birds by day, shooting stars at night) when it changes. The page
  colour, the header ("Practice 4/10 · Evening") and the feed splash follow
  too. A coast's own `sky` now only matters for storms. localStorage
  `lightkeeper.hour` fixes the hour for testing.
- **Ships sail home** (8 December). On a solve the lit ships sail to moorings
  round the lighthouse (2.6 s) while the camera comes down behind the ship
  with the longest way home and follows it, then pulls back; the ships pop
  back onto their tiles and the result card opens (an engine event,
  `onCelebrationEnd`, with a 6 s fallback). Reduced motion skips it.
- **Glass bars.** The coast fills the screen; the header and footer are
  frosted glass tinted with the sky's colour, and the engine fits the board
  between them (`setInsets`).
- **Pirate danger.** A pirate in the light gets a red badge with a skull and
  crossbones over it, the screen's edges pulse red, and the warning line
  shows a skull.
- **Board in the sea.** The board is drawn as the same water as the open
  sea, a little lighter in each tile's middle, with soft edges and thin grid
  lines (slightly darker than the water with a faint light edge, so they
  read in daylight and at night).
- **Scenery.** Islands made in code around the board, never on it: wooded
  islands at the far corners with open sea and a sea stack between them,
  low hills further back fading into the haze, hills at the sides for wide
  screens and low islets at the near corners, so nothing tall stands between
  the camera and the board. Each has a sandy shore, foam that follows it,
  pale shallows and pines (instanced), snow on high peaks on cold skies. The
  layout comes from the coast's tiles, so a coast always looks the same.
- **Models.** Low-poly and made in code: lighthouse with red bands and a
  glowing lamp, rocks with foam, floating crystals that brighten when hit,
  ships of three designs that bob and light up when the beam reaches them (a
  sloop, an old three-masted galleon with square sails and a high stern, and
  a modern ocean liner with red funnels and rows of windows that glow; a
  coast's ships take turns through the designs), pirate ships coming
  bow-on with black square sails, a skull and crossbones and a red lantern,
  and mirrors as upright panels on buoys that pop in, spin when flipped and
  sink when removed.
- **Beam.** Revealed half a tile at a time from the lamp (about 18 ms each),
  so the light visibly travels; changing a mirror only replays the beam from
  that point on. It dims where it passes a ship or crystal so they show
  through. A ship lit for the first time gets a gold ripple, sparkles and its
  horn. At a pirate ship the beam stops at the bow; the ship jolts with a
  cannon shot, smoke, a red ring on the water and a red "!" badge, and its
  lantern blazes. All ships lit gets rings, sparkles, a lamp flare, a small
  camera swing and a chime, and the card says the pirates never saw a thing.
  Bloom makes the light glow, kept gentle (8 December) so the beam is bright
  but easy on the eyes over a long session.
- **Sound.** All Web Audio, no files: a glassy click to place, a swish to
  flip, a plop to remove, a horn per ship on a pentatonic scale (several
  ships lit at once make a chord), a cannon and a low two-note warning when
  a pirate sees the light, a bell chord on a solve and a quiet sea.
  Starts on the first tap; a mute button in the header is remembered.
- **Feel.** A short vibration per tap where supported.
- **Fallbacks.** No WebGL 2, or a lost GPU context, switches to the flat SVG
  board. Slow devices drop resolution, then bloom. Reduced motion calms the
  bobbing and the camera swing, thins the rain, and turns off lightning
  (which flashes) and shooting stars.
- **Access.** A hidden grid of buttons mirrors the tiles with the same labels
  as the flat board ("Water 3,4, mirror /"); arrow keys move between them and
  the focused tile lights up in 3D.

## Solver sketch

Trace the beam from the lighthouse. Mirrors only matter on tiles the beam
crosses, so search depth-first along the beam: at each water tile it enters,
try no mirror, `/` and `\`. Crystals branch the trace. Track visited
(tile, direction) pairs to stop loops. Iterative deepening on mirror count gives
par directly. A 7×7 grid with par of 6 or less should solve in milliseconds;
keep the solver in `src/shared/` so both the client (editor) and server
(publish check) can run it, and unit-test it with `npm run test:unit`.

## Plan

| Dates | Goal |
|---|---|
| 24–25 Nov | Devvit login and a test post running on Reddit |
| 26–28 Nov | Core puzzle: beam tracing, mirrors, rocks, crystals, win check, touch controls |
| 29–30 Nov | Solver and par; make about 15 dailies in the editor |
| 1–2 Dec | Daily post schedule, scores in Redis, result card, streaks, flair |
| 3–4 Dec | Open the editor to players; publish coasts as posts (done early); 3D rebuild, sound, feed splash, sharing to the comments |
| 5–6 Dec | Try it all on Reddit (see README, "Check on Reddit"); polish, phone testing |
| 7 Dec | Demo subreddit, README, video under 1 minute, submit |

**Checkpoint, 28 November:** five coasts playable. Watch two or three people
play on a phone. If they don't ask for a sixth, change the mechanic before
building anything else.

## Later, only if there is time

- Fog that hides tiles until the beam reveals them.
- A harbour that fills with the ships you have saved.

## Submission checklist

- [ ] App uploaded (not published): link from developers.reddit.com/apps/lightkeeper
- [ ] Public demo subreddit under 200 members, with a post running the game
- [ ] Detailed README.md (how to play)
- [ ] Text description for Devpost
- [ ] Optional: video under 1 minute on YouTube, public repo link
- [ ] Optional: developer feedback survey (Feedback Award)

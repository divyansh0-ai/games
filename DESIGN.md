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
  the straight-on and reflected directions), ship (target), lighthouse (source,
  with a facing direction).
- The player places mirrors on water tiles. Each tap cycles
  empty → `/` → `\` → empty.
- Win when every ship is lit.
- Score is the number of mirrors used. **Par** is the minimum, worked out by the
  solver. Matching par is a perfect solve.

## Daily loop

Built (24 Nov). Not yet tried on Reddit.

- A scheduled job posts "Tonight's Coast" each day at midnight UTC. For now it
  rotates through the starter coasts (`coastForDay` in `src/shared/daily.ts`);
  replace that with a list of made dailies.
- Redis keys, per subreddit: `daily:{day}` (post id), `best:{postId}` and
  `layout:{postId}` (per player), `stats:{postId}` (solvers, atPar),
  `heat:{postId}` (players per cell), `streak:{userId}`.
- The heat map only appears after you have solved the coast, so it never
  spoils it.
- Result card after solving: mirrors used against par, the share of players who
  hit par, current streak, and a heatmap of where other players put mirrors.
- A prompt to post your solution as a spoiler comment.
- Streak shown as user flair, for example "Keeper · 7 nights".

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

## Look and feel

Built (3 Dec), checked in a browser at phone size. Not yet tried on Reddit.

- The board is a Three.js scene (`src/client/scene/engine.ts`): a tilted
  night sea with moving water, a lighthouse, rocks, floating crystals and
  bobbing ships. Bloom makes the beam, lamp and lanterns glow. Everything is
  built from code, so there are no assets to download.
- The beam travels out from the lamp. When the board changes, only the part
  of the beam after the change animates again.
- A ship lights its lantern, ripples and sounds its horn when the beam
  reaches it. Solving brings a gold wash over the water, floating lanterns, a
  lamp flash and a small camera swing, then the result card.
- Sounds are made with Web Audio (`src/client/sound.ts`) and can be muted.
- Without WebGL the old flat board (`CoastBoard.tsx`) is drawn instead.
- The splash in the feed shows the date, the coast's outline, its par, how
  many keepers lit it and your streak or best.
- The result card offers "Share your result in the comments" (posted as the
  player, once per post; Redis key `shared:{postId}`) and "Join r/... for
  tomorrow's coast". Both need `permissions.reddit` in `devvit.json`.
- Check on Reddit: speed on a mid-range phone, sharing and joining (they run
  as the user), and that Redis is on (it is now enabled in `devvit.json`; it
  was off before, which would have broken saving).

## Onboarding

The first three coasts teach by playing: one mirror, then a rock, then a crystal.
No wall of instructions. On a player's very first coast a glowing tile points
to the first mirror of a best solution; if that mirror needs turning, the hint
says to tap it again.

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
| 3–4 Dec | Open the editor to players; publish coasts as posts |
| 5–6 Dec | Polish: visuals, heatmap, onboarding, phone testing |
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

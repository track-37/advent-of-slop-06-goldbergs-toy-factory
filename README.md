# Goldberg's Toy Factory

One small web page, made for day 6 of [Advent of AI Slop](https://advent-of-slop.quesma.com):
*"Santa let his friend Goldberg build a toy factory. Decide how overcomplicated it is, and where
to draw inspiration from: video games, physical contraptions, or internet memes?"*

This entry is all three: a **wooden-panel Rube Goldberg board** (top two thirds) above a
**gnome assembly line** (bottom third). You build the machine out of planks, marbles, dominoes,
hinged sticks, bounce pads, tip buckets, magnet launchers and pulley lifts; then the single
marble runs it and must drop into six factory cups **in order** — body placed, bottom painted,
nose attached, hat placed, shoes attached, finished. Out-of-order or too-quick cups get a
comedic honk and a puff of steam, never a fail state: every station simply waits.

- **Build mode**: pick a part on the left rail, click the board to place, drag to move,
  wheel / `R` to rotate, right-click / `Del` to remove. Magnet arrows aim the launch.
- **Run mode**: the marble drops from the hopper; cups are sensor triggers.
- **Reset factory** restarts the line without touching your board. **Load demo machine**
  builds a working six-magnet solution on solved ballistic arcs, so the puzzle is provably
  solvable and there is something to dissect.
- Desktop only, by design.

## Tech

No runtime dependencies and no assets: one canvas, a custom 2D rigid-body engine
(`src/physics.ts` — circles + oriented boxes, sequential impulses, vertex-containment
manifolds, revolute joints, kinematic scripting, trigger sensors at 240 Hz substeps),
procedural wood/paint/brass art, and all-synth WebAudio (clacks, dings, honks, whistle).
`window.factory` / `window.game` expose state, part placement and a press log for the
headless probes that verify the physics, the error paths and the demo machine.

## Sources

No external data, pictures or sounds are used. Design research behind the look and feel:

- Rube Goldberg machine (definition, history, competitions): https://en.wikipedia.org/wiki/Rube_Goldberg_machine
- Game feel / "juice" (Swink's polish types; Jonasson & Purho, *Juice it or lose it*):
  https://en.wikipedia.org/wiki/Game_feel
- The 12 principles of animation (squash & stretch, anticipation, slow in/out, follow-through):
  https://en.wikipedia.org/wiki/Twelve_basic_principles_of_animation
- Why chain reactions read as "satisfying" (symmetry, pattern, completion, material behaviour):
  https://en.wikipedia.org/wiki/Oddly_satisfying_videos

## How it was made

- Model: Qwen 4 (via OpenCode). Agent: OpenCode.
- Built in five pushed rounds: board + factory line; physics engine + build/run modes;
  mechanisms + juice + demo machine; help/interaction probes; preview + README.
- Tokens for the session, as of the round-8 push: 929,893 in / 132,081 out / 207,100 reasoning /
  63,484,994 cache-read.
- Verification: headless Chromium probes (`window.factory` / `window.game`) covering press
  order, both error paths, every mechanism, the build loop, resize, and the demo machine
  end-to-end (six in-order presses, finished gnome).

## Commands

```sh
pnpm install
pnpm dev      # http://localhost:5173/
pnpm build    # typecheck and build to dist/; must pass before a push
```

## Publishing

Push to `main`; the page lands at https://track-37.github.io/advent-of-slop-06-goldbergs-toy-factory/.
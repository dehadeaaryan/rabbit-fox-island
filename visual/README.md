# Rabbit Fox Island in 3D

**[Launch the live 3D simulation](https://mann1562.github.io/rabbit-fox-island/)** in a browser with WebGL 2. Reload the page to start a fresh run.

## Run on macOS

Install [Node.js LTS](https://nodejs.org/en/download) with npm (Node.js 22.12 or a newer LTS release). For a fresh checkout, see the [Mac setup instructions](../README.md#run-the-3d-island-on-a-mac). Open Terminal in this `visual` folder and run the following commands.

```sh
npm ci
npm run dev -- --open
```

Use the Local URL printed by Vite if a browser doesn't open. The 3D view needs WebGL 2. Press **Control+C** in Terminal to stop the server. For later runs, repeat only the second command unless the lockfile changed.

## Run on Windows

With Node.js installed, double-click **Launch Island.cmd**. The first launch installs the locked dependencies if needed. Keep its terminal open while exploring and use Ctrl+C to stop the local server.

## Test and build

Run `npm test` and `npm run build` in the `visual` folder. Run `npm run preview` to serve the compiled version locally. All models, textures, fonts and icons are bundled with the app.

## Host on GitHub Pages

GitHub serves the files in `visual/dist`. Each visitor's browser runs its own simulation and starts a new run on reload.

1. A repository maintainer or admin selects **Settings → Pages → Build and deployment → Source → GitHub Actions**. See [GitHub's Pages guide](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).
2. In **Actions → Island visualizer**, choose **Run workflow**, select `main`, and run it once. The deployment job links to the published site.
3. After Pages is enabled, subsequent changes to the visualizer on `main` trigger a new deployment. Pull requests only test and build the app.

## Exploring a run

- The menu under the title switches between the three initial populations in Project A. Each selection starts a fresh run with seed 42.
- Drag to orbit. Scroll or pinch to zoom. Right-drag or use two fingers to pan. The frame button restores the opening view.
- Click any square to see its exact counts. Press **G** to mark the 8 × 8 grid. A1 and H8 are opposite corners.
- **Space** pauses or resumes playback. The step button pauses and advances by one full day. At 1× a day lasts eight seconds. The sun and moon button switches from automatic lighting to fixed moonlight, fixed daylight and back to automatic.
- The sky starts in daylight and moves through sunset, night and dawn. At 1× the light follows the simulated day. At higher speeds the sky keeps its eight-second loop to avoid flashing. Pausing freezes the sky, and stepping one full day keeps the same lighting phase.
- The chart beside the population totals shows up to 360 daily snapshots. Day 1 opens on the initial conditions. Events from the end of each day appear with the following day's starting state.

### Reading the animals on screen

The totals at the top are exact. The 3D animals are a sample. Open the chart to see the current sample size and approximate group sizes. Use its scale buttons or press **R** to change views without restarting.

- **Proportional** uses one group size for both species. Case 1 starts with 50 rabbits and one fox, each representing 128 animals. Group size adjusts as the population changes. Counts round to whole animals, with at least one of each surviving species.
- **Balanced** scales each species separately using half the square root of its population, rounded to whole animals. Case 1 starts with 40 rabbits and six foxes. This view makes it easier to follow several hunts at once.

The scene allows up to 56 rabbits and 18 foxes, with room for up to three rabbits and two foxes assigned to each square. The animation follows sampled migration paths. An animal can cross a square while chasing or fleeing, so use the grid for exact local counts.

Some recorded catches trigger a short pursuit and pounce. A death can appear as an animal folding its legs, falling onto its side and fading into golden flecks. New animals from litters appear small and grow. These sequences illustrate events reported by the model. Changing the scale never changes a population or creates a death.

## Relationship to the semester project

This version implements Project A on pages 3–5 of [the course assignment](../hpc_semesterproject.pdf) in JavaScript. The original C/OpenMP source and its saved runs stay in [the original source directory](../src/). The browser runs its own model. Its results and timing are independent of the C executable.

Each web worker reads a frozen-in-time view of the island and computes a disjoint range of source squares. The main thread merges all migrations once before starting the next day. The number of workers scales up to four. A serial path runs the same logic if workers are unavailable. Per-day, per-square random streams make a seeded run independent of worker scheduling.

The simulation uses a continuous day counter. Rabbit and fox pairs breed every 63 and 180 days respectively. The vegetation update uses the starting rabbit count once, bounded to 10–100%. Foxes start opposite the large rabbit population in Case 2. Case 3 stays predator-free. These choices follow the assignment where the legacy implementation differs.

### Model assumptions

- A month has 30 days. The run ends after 100 years or when both species die out.
- Natural mortality uses the reciprocal of each mean lifespan as a daily probability. The unspecified vegetation interval from 0.30 up to 0.35 uses a 12-month rabbit lifespan.
- Births use the starting population and food supply. Newborns join surviving animals before migration and start feeding the next day.
- Shore squares exchange animals with other land squares. Diagonals count as adjacent. Rabbits migrate to an adjacent square with stochastic rounding of the 20% total. Each fox picks a uniformly random square up to two steps away, including its current square.
- The island-wide vegetation readout is the arithmetic mean across all 64 cells.

The simulation tests cover the three starting cases, reproduction, plant growth, hunting, mortality, population conservation, migration bounds, worker partitioning and reproducibility. Visual tests also check both population scales, migration, growth, falls, pausing and resets.

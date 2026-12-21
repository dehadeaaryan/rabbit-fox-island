# Rabbit Fox Island

**[Launch the live 3D simulation](https://mann1562.github.io/rabbit-fox-island/)** · No installation required. Each browser runs its own island.

A predator–prey simulation built for COSC 40703, High Performance and Parallel Computing. Explore an 8 × 8 island where rabbits graze, foxes hunt, and both populations move between squares.

The [3D visualizer](visual/) runs in a browser with Three.js and parallel Web Workers. The [original C/OpenMP program](src/) runs in a terminal. Both draw on [Project A in the assignment](hpc_semesterproject.pdf#page=3).

## Run the 3D island on a Mac

1. Install the [Node.js LTS macOS package](https://nodejs.org/en/download) with npm. Use Node.js 22.12 or a newer LTS release. The same commands work on Apple Silicon and Intel Macs.
2. Open **Terminal**. For a fresh copy, run the following commands. If you already have the project, open its folder in Terminal and skip this step.

   ```sh
   git clone https://github.com/dehadeaaryan/rabbit-fox-island.git
   cd rabbit-fox-island
   ```

   If macOS prompts you to install Command Line Tools for Git, finish the installation and retry the clone. You can also use **Code → Download ZIP** on GitHub and open the extracted folder in Terminal.

3. From the project folder, install the locked dependencies and start the visualizer.

   ```sh
   cd visual
   npm ci
   npm run dev -- --open
   ```

The island opens in your browser. If it doesn't open automatically, visit the **Local** URL printed in Terminal, usually `http://127.0.0.1:5173/`. Use a browser with WebGL 2 enabled. Keep Terminal open during the simulation and press **Control+C** to stop it.

For later runs, open Terminal in the `visual` folder and run `npm run dev -- --open`. Repeat `npm ci` after the lockfile changes. The visualizer needs no C compiler.

## Run the 3D island on Windows

Install [Node.js LTS](https://nodejs.org/en/download) and double-click [Launch Island.cmd](visual/Launch%20Island.cmd) inside the `visual` folder. The launcher installs dependencies on the first run.

## Explore the island

- Drag to orbit, pinch or scroll to zoom, and use two fingers or right-drag to pan.
- Press **Space** to pause. Press **G** to show the grid, then select a square for its exact counts. Each animated animal represents a group.
- Change the starting case under the title. Use the chart button to compare population histories and see how many animals each model represents.
- Press **R** to switch between **Proportional** and **Balanced**. The first view opens with 50 rabbits and one fox in Case 1, matching the 6,400 to 128 ratio. Balanced makes the foxes easier to follow.
- Watch for a fox pouncing, a fallen animal fading into golden flecks, and young animals growing after a litter arrives.
- The lighting button switches between the automatic day and night cycle, moonlight and daylight.

See the [visual simulation guide](visual/README.md) for the model assumptions, parallel implementation, tests and build commands.

## Original C/OpenMP simulation

The original terminal version uses the Makefile in `src/`. On a Mac with [Homebrew](https://brew.sh/), install [GNU GCC](https://formulae.brew.sh/formula/gcc) for OpenMP support. From the repository root, run the following commands in the default macOS shell.

```sh
brew install gcc
build_dir="$(mktemp -d)"
"$(brew --prefix gcc)/bin"/gcc-[0-9]* -std=c99 -O2 -fopenmp src/rabbitfox.c src/events.c -o "$build_dir/rabbitfox"
"$build_dir/rabbitfox"
```

Choose case 1, 2 or 3 when prompted. The executable already present in `src/` was built for Linux. The browser version implements the assignment rules independently, so the results can differ.

## Authors

- [Aaryan Dehade](https://github.com/dehadeaaryan)
- [Mann Patel](https://github.com/Mann1562)

## License

[MIT](LICENSE)

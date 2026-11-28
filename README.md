# Gravity Simulation

A small browser-based N-body gravity sandbox: suns, planets and optional black holes on an HTML canvas. Plain HTML, CSS and JavaScript, with no build step and no dependencies.

## Run

Live at https://url42.github.io/solar/.

Locally, serve the folder rather than opening `index.html` directly, because
browsers block ES modules on `file://`:

```sh
npm run serve        # python3 -m http.server 8000, then open http://localhost:8000
```

## Test

```sh
npm test             # node --test: physics tests, no dependencies
```

Known bugs that aren't fixed yet can be recorded as `todo` tests: they run, but don't fail the suite.

## Controls

- **Number of Suns:** 1, 2 (circular binary) or 3 (the figure-eight three-body orbit)
- **Planets:** 1–4, each with its own colour, mass, starting distance and orbit shape
  (launch speed as a multiple of circular-orbit speed: 1 = circle, below or above 1 =
  ellipse, about 1.41 or more = escape)
- **Enable Black Hole:** makes each sun 10× heavier and turns it into a black hole. Its
  size is its event horizon, and anything whose centre crosses that is swallowed.
- **Relativistic** (with black holes): Paczyński–Wiita gravity near the holes. Orbits
  closer than 3 horizon radii are unstable, and slow orbits plunge.
- **White Tracer Lines:** longer white trails instead of short coloured ones
- **Time speed:** 0.1×–10×; the simulation runs at the same rate on any display
- **Pause/Resume:** while paused, drag a body to move it
- **Camera:** drag to pan, scroll to zoom around the cursor

Changing a planet's colour, the tracer style or the time speed takes effect
immediately. Changing suns, black hole, relativistic, planet count, mass, proximity or
orbit shape restarts the simulation.

The **Diagnostics** panel shows total energy, momentum and angular momentum, plus how
far each has drifted since the last reset, merge or drag. Merges and drags change the
real totals, so the drift shown is the integrator's error alone.

## Physics

- Leapfrog (kick-drift-kick) integration with a fixed timestep, independent of frame rate.
- Each step is split into more substeps during close encounters.
- Plummer-softened gravity; each pair's force is computed once.
- Bodies have constant density (radius ∝ mass^(1/3)) and are drawn at a minimum size
  so small planets stay visible.
- Collisions are perfectly inelastic: mass, momentum and centre of mass are conserved.
- Black holes have an event horizon `r_s = 2GM/c²`, with c = 60 so horizons are visible
  at this scale. Relativistic mode uses the Paczyński–Wiita potential `−GMm/(r − r_s)`,
  which reproduces the innermost stable circular orbit at 3 r_s.
- Each preset starts in its centre-of-mass frame, with speeds derived from its masses
  (circular binary, the Chenciner–Montgomery figure-eight, circular planet orbits).

## Files

- `index.html`, `style.css`: page layout, controls and styling
- `src/config.js`: simulation constants (G, timestep, softening, radius scale, substep accuracy,
  speed of light)
- `src/clock.js`: turns real time into fixed simulation steps
- `src/physics.js`: pure simulation core (vectors, bodies, forces, collisions,
  conserved quantities), with no DOM access
- `src/presets.js`: builds the starting bodies from the settings
- `src/render.js`: canvas drawing and trails
- `src/ui.js`: controls, camera and mouse input
- `src/main.js`: state and the animation loop
- `tests/`: `node --test` suites
- `docs/plans/`: roadmap and stage plans

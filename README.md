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

Tests marked `todo` are known bugs that are planned for a fix. See `docs/plans/`.

## Controls

- **Number of Suns:** 1 (fixed centre), 2 (binary pair) or 3 (figure-eight attempt)
- **Planets:** 1–4, each with its own colour, mass, starting distance and starting speed
- **Enable Black Hole:** makes each sun 10× heavier and draws it as a black hole
- **Tracers:** longer white trails, or horizontal lines that plot each body's x-position
- **Pause/Resume:** while paused, drag a body to move it
- **Camera:** drag to pan, scroll to zoom

Bodies that touch merge into one, keeping their combined mass and momentum.

## Files

- `index.html`, `style.css`: page layout, controls and styling
- `src/config.js`: simulation constants (G, timestep, minimum distance)
- `src/physics.js`: pure simulation core (vectors, bodies, forces, collisions,
  conserved quantities), with no DOM access
- `src/presets.js`: builds the starting bodies from the settings
- `src/render.js`: canvas drawing and trails
- `src/ui.js`: controls, camera and mouse input
- `src/main.js`: state and the animation loop
- `tests/`: `node --test` suites
- `docs/plans/`: roadmap and stage plans

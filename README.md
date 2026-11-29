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

The canvas fills the window, with panels floating over it:

- **Bodies** (top left): each body's name, mass `m`, speed `v`, and distance `r` from
  the centre of mass. Narrow screens show names only. Click a row (or the body itself)
  to select it and open the **inspector**:
  - **Edit:** mass, speed and heading.
  - **Orbit:** the body's primary (whatever pulls on it hardest), the distance to it,
    and its two-body orbital period and eccentricity, or "unbound".
  - **Follow:** keeps the body centred on screen. Panning stops following.
  - **Delete:** removes the body.
- **Physics** (bottom left, collapsible; hidden on screens narrower than 1000 px): total energy, angular momentum and momentum,
  with how far each has drifted since the last reset, merge or drag. Merges and drags
  change the real totals, so the drift shown is the integrator's error alone.
- **Play bar** (bottom centre):
  - Reverse: runs time backwards, and orbits retrace their paths. Merges stay merged.
  - Pause/play.
  - Step once.
  - Throw mode (see Canvas).
  - Reset.
  - Time speed, 0.1×–10×. The simulation runs at the same rate on any display.
  - Simulation time.
- **Controls** (right; below 1000 px wide, a bottom sheet above the play bar, starting collapsed):
  - **Scenario:** Custom (the settings below) or a ready-made scene. Each has a
    caption saying what to look for. Changing a custom setting switches back to
    Custom.
  - **Copy share link** (or `L`): copies a link that reproduces the current setup.
    The link also goes in the address bar.
    - It stores every body's exact state, the settings, the camera, the time, and
      whether the run is paused. A paused moment opens paused, exactly as it was.
    - A link to a particle scenario (Trojans, black hole feeding, galaxies) opens
      that scenario from its start, because its thousands of particles aren't stored.
    - The link lives in the URL's `#` part, so it works on GitHub Pages without a
      server.
    - **Three bodies:**
      - Figure-eight.
      - Lagrange's equilateral triangle and Euler's collinear solution. Both are
        unstable, so you can watch them break up.
      - Random triple: three stars of random mass (1,000–5,000) dropped at rest.
        With no angular momentum they usually tangle for a while (about 1 in 6
        end in one close pass within 1.5 s) until one is flung out and the other
        two pair up; the panel names the escaper, its speed and the binary's orbit,
        and keeps a session tally (runs changed by hand aren't counted). The lightest star usually goes (78 of the 96
        breakups in seeds 1–100). **New random triple** (or `N`) re-rolls; share
        links carry the seed.
      - Lagrange points: a sun, a planet of 1/500 of its mass, and two light bodies,
        one on a tadpole orbit round L4 and one on a horseshoe orbit, seen in the
        rotating frame with the Lagrange landscape on.
      - The Pythagorean problem. It reaches the textbook ending: masses 4 and 5
        pair up and mass 3 is ejected.
    - **Periodic orbits:** eleven from Šuvakov & Dmitrašinović (2013): Butterfly
      I–III, Moth I–III, Bumblebee, Goggles, Dragonfly and Yin-yang I (a, b).
      Butterfly IV, Yarn and Yin-yang II are left out: their published starting
      values (5 digits) aren't precise enough for such unstable orbits.

      The three-body scenarios use point masses (no merging), tiny softening and
      adaptive substeps. Each periodic orbit closes to within 1% of its size after
      one period.
    - **Systems:**
      - The inner Solar System, at true relative distances and eccentricities,
        with periods to scale.
      - Earth–Moon, with the camera following Earth.
      - Tatooine: a planet orbiting a tight binary.
      - Trojans at L4 and L5, opening in the rotating frame.
    - **Black holes:** a hole feeding on gas clouds, and a tidal disruption.
    - **Galaxies:** two black-hole cores with 4,000-particle disks on an eccentric
      orbit. Each close pass pulls out tidal tails and a bridge.
  - **Scene:**
    - **Suns:** 1, 2 (circular binary) or 3 (the figure-eight three-body orbit).
    - **Black holes:** makes each sun 10× heavier and turns it into a black hole. Its
      size is its event horizon, and anything whose centre crosses that is swallowed.
      Each hole is drawn face-on: a black shadow (about 2.6 horizon radii), a photon
      ring at its edge, and an accretion disk from the innermost stable orbit
      (3 radii) outward. The disk's particles orbit at circular-orbit speed (Keplerian,
      or Paczyński–Wiita in relativistic mode), coloured by temperature, and are motion-blurred by how far they moved each frame.
    - **Sensitivity ghost:** runs a faint copy of the system with one body nudged
      by a millionth of the system's size. In a chaotic system (try Pythagorean)
      the copies soon part. Physics shows how far apart they are (Ghost Δ).
      - **Chaos meter:** with the ghost on, a graph under the switch plots the gap
        (as a fraction of the system's size) on a log scale. Exponential growth is a
        straight line, and its slope gives the **Lyapunov time**: the time over which
        errors grow e-fold. The Pythagorean problem measures about 0.5 s,
        Lagrange's triangle about 0.9 s. Regular systems (the figure-eight, the
        Solar System) grow only like a power of time, and the meter says so.
    - **Tidal disruption** (on by default): a planet that passes inside the Roche
      limit of a body at least 10× heavier is torn into a stream of particles. The
      Roche limit is `2.44 · R · (M/m)^(1/3)`.
    - **Relativistic** (with black holes): Paczyński–Wiita gravity near the holes.
      Orbits closer than 3 horizon radii are unstable, and slow orbits plunge.
  - **Planets:** 1–4, each with its own colour, mass, starting distance and orbit shape
    (launch speed as a multiple of circular-orbit speed: 1 = circle, below or above
    1 = ellipse, about 1.41 or more = escape).
  - **Display:**
    - **Starfield:** on by default.
    - **Lensing:** on by default (needs WebGL2). Black holes bend the starlight
      behind them, using the thin-lens equation, so stars near a hole stretch into
      arcs around an Einstein ring.
    - **Trails:** length in simulation steps (0–400), so a trail covers the same arc
      of an orbit at any time speed.
    - **Frame:**
      - **Inertial:** the normal view.
      - **Rotating:** the view turns with the two heaviest bodies, so they hold
        still. Trails then show paths as that frame sees them, such as tadpole and
        horseshoe orbits around L4 and L5.
    - **Trail colour:** Body, White, or Speed (cool blue for slow, hot red for fast,
      on a log scale).
    - **Overlays** (all off by default):
      - **Velocity arrows:** where each body will be about 10 steps from now.
      - **Acceleration arrows:** the net gravitational pull, on a log scale.
      - **Potential:** a heatmap of the gravitational potential, using the same
        formula as the physics (including relativistic mode). Contour lines mark
        equal potential; each pair of lines is twice as deep as the last.
        - **In the rotating frame** it shows the **Lagrange landscape** instead: the
          effective potential of the two heaviest bodies (gravity plus the frame's
          spin). The hills round L4 and L5 glow brightest, and L1–L5 are marked.
          Select a light body to hatch the region its Jacobi constant forbids it to
          enter. This is the restricted three-body picture, so it's shown only while
          everything else weighs under 1% of the pair; it's exact only for a
          circular pair, and a note under Frame says so when it isn't.
      - **Spacetime grid:** the "rubber sheet" picture. It's a visual metaphor, not a
        measurement.
- **Canvas:** works with mouse or touch.
  - Drag to pan.
  - Scroll or pinch to zoom.
  - Click a body to select it.
  - While paused, drag a body to move it.
  - **Throw** a new body: turn on Throw mode (`T`, or the play-bar button), or hold
    Shift, then drag.
    - The body appears where you press and leaves in the direction you drag. The
      further you drag, the faster it goes.
    - While you aim, a dashed line shows its predicted path, about 10 s ahead. The
      line ends in a cross if the body would hit something.
    - The prediction runs the real physics on a copy of the system, so it's exact
      unless something else changes before you let go.
    - Choose Moon, Planet, Star or Black hole under **Controls → Throw**.
- **Keyboard:**
  - `Space` pause/play
  - `.` step once
  - `,` reverse
  - `R` reset
  - `[` / `]` slower/faster
  - `T` throw mode
  - `L` copy a share link
  - `F` follow the selected body
  - `N` new random triple (in the Random triple scenario)
  - `Esc` deselect

Collisions flash and throw up a short fountain of debris particles. A body swallowed
by a black hole spirals in as a fading streak while the photon ring flares.

Changing a planet's colour, the trails or the time speed takes effect immediately.
Changing suns, black holes, relativistic, planet count, mass, distance or orbit shape
restarts the simulation.

## Physics

- Leapfrog (kick-drift-kick) integration with a fixed timestep, independent of frame rate.
- The substep count for each step comes from each pair's closest approach during
  the step (predicted from straight-line motion), so encounters that peak mid-step
  are resolved.
- The exact three-body scenarios re-choose the substep length every substep instead.
  That handles the extreme encounters of the Pythagorean problem (up to ~6,000
  substeps in one step), but reverse playback is then only approximate.
- Reverse playback runs the same integrator with a negative timestep. Leapfrog is
  time-symmetric, and each step replays the substep count it used going forwards, so
  the path is retraced exactly (to rounding). This holds back to the last reset,
  drag, edit or merge.
- Each step is split into more substeps during close encounters.
- Plummer-softened gravity; each pair's force is computed once.
- Bodies have constant density (radius ∝ mass^(1/3)) and are drawn at a minimum size
  so small planets stay visible.
- Collisions are perfectly inelastic: mass, momentum and centre of mass are conserved.
- **Test particles** (debris, shredded planets) are massless:
  - They feel every body's gravity but pull on nothing, so thousands are cheap.
  - They're stepped with the same leapfrog and substeps as the bodies.
  - They're removed when they hit a body.
  - A shredded planet's mass leaves the simulation, so the diagnostics re-baseline.
- Black holes have an event horizon `r_s = 2GM/c²`, with c = 60 so horizons are visible
  at this scale. Relativistic mode uses the Paczyński–Wiita potential `−GMm/(r − r_s)`,
  which reproduces the innermost stable circular orbit at 3 r_s.
- Suns are coloured by temperature, using the main-sequence relation `T ∝ M^0.5`
  (calibrated so 5000 mass = 5800 K) and blackbody colours. Heavier merged stars get
  hotter and bluer.
- Each preset starts in its centre-of-mass frame, with speeds derived from its masses
  (circular binary, the Chenciner–Montgomery figure-eight, circular planet orbits).

## Files

- `index.html`, `style.css`: page layout, controls and styling
- `src/config.js`: simulation constants (G, timestep, softening, radius scale, substep accuracy,
  speed of light)
- `src/clock.js`: turns real time into fixed simulation steps
- `src/physics.js`: pure simulation core (vectors, bodies, forces, collisions,
  conserved quantities), with no DOM access
- `src/presets.js`: builds the starting bodies from the settings, and thrown bodies
- `src/predict.js`: predicted path for a body being thrown
- `src/particles.js`: massless test particles, merge debris and tidal disruption
- `src/scenarios.js`: the ready-made scenarios (Scenario menu)
- `src/triple.js`: random triples and their break-up (escape detection)
- `src/lagrange.js`: the restricted three-body problem (effective potential, Lagrange points, Jacobi constant)
- `src/chaos.js`, `src/chaos-graph.js`: the chaos meter (ghost gap log, Lyapunov fit, graph)
- `src/camera.js`: the world ↔ screen transform, including the rotating frame
- `src/share.js`: share links (encode, and validated decode)
- `src/render.js`: frame drawing (background, trails, bodies)
- `src/trails.js`: trail recording and smooth (Hermite) trail drawing
- `src/overlays.js`: velocity/acceleration arrows, potential heatmap and contours, spacetime grid
- `src/effects.js`: merge flashes, and the streak and photon-ring flare when a black hole swallows a body
- `src/sky.js`: WebGL2 starfield with gravitational lensing (falls back to the 2D starfield)
- `src/blackhole-render.js`: black-hole shadow, photon ring and accretion disk (visual only)
- `src/star-render.js`: star colour from temperature (main sequence, blackbody) and star drawing
- `src/starfield.js`: procedural three-layer parallax starfield
- `src/ui.js`: controls, camera and mouse input
- `src/main.js`: state and the animation loop
- `tests/`: `node --test` suites
- `docs/plans/`: roadmap and stage plans

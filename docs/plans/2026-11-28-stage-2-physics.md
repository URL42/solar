# Stage 2: Physics accuracy, detailed plan

Status: approved 2026-11-28 (split into 2a/2b; physical vs drawn radius; c = 60; Orbit shape slider)
Parent: [roadmap](2026-11-28-roadmap.md), Stage 2

## Proposed split

The roadmap's Stage 2 is too big for one reviewable PR. Proposal:

- **2a: core physics** (roadmap items 1–7): timestep, integrator, softening,
  pair forces, starting conditions, radius, diagnostics.
- **2b: black-hole physics** (item 8, first part): event horizon, optional
  Paczyński–Wiita mode.
- **Deferred to the backlog:** tidal disruption (item 8) and merge debris
  (item 6). Both spawn particles and belong with Stage 4's test-particle work,
  so the particle machinery is built once.

## Measured starting point

| Quantity | Now | Correct | Effect today |
|---|---|---|---|
| Figure-eight velocity scale | 2 | √(G·m/L) = 3.162 | No figure-eight; the suns fall together |
| Binary sun speed | 2.2 | √(G·m/4d) = 2.236 | Slightly eccentric binary |
| Planet default speed at 200 px | 1.5 | Circular speed 3.54 | Planets plunge into the sun |
| Black-hole mode | Mass ×10 *after* speeds are set | Speeds computed from final mass | Black-hole presets start far from equilibrium |

## 2a: Core physics

### 1. Fixed timestep, independent of frame rate (`src/clock.js`, new)
- Simulation time is counted in steps of `SIM.dt = 1`. At 1× speed, 60 steps run
  per real second, which matches today's feel on a 60 Hz screen.
- **Accumulator:** each frame adds `elapsedSeconds × 60 × speed` to an
  accumulator and runs whole steps out of it. The cap is 240 steps per frame, so
  a backgrounded tab doesn't trigger a huge catch-up (the "spiral of death").
- This is pure code, so frame-rate independence gets tested directly: feeding
  60 Hz or 144 Hz frame times for the same total time must give identical states.
- **UI:** a time-speed slider (0.1×–10×, logarithmic) and a simulation-time readout.

### 2. Leapfrog integrator (kick-drift-kick), with adaptive substeps
- Each step: `v += a·h/2`, then `x += v·h`, then recompute `a`, then `v += a·h/2`.
  Acceleration is cached on each body, so it's computed once per substep.
- **Substeps:** each step is split into `n` substeps, so `h = dt/n`. `n` comes from
  the closest encounter: `n = ceil(dt / (η · min over pairs of √(r³ / G(m₁+m₂))))`,
  with η = 0.05 and a cap of 64. Wide orbits run 1 substep; close passes get more.
  - Trade-off: varying `n` makes the scheme slightly less than exactly
    time-reversible. That's acceptable; Stage 4's reverse mode can fix `n` if needed.

### 3. Plummer softening
- Force uses `r² + ε²` in place of the 10 px clamp, so energy has a matching
  smooth potential `−G·m₁·m₂ / √(r² + ε²)`. `SIM.softening = 2` px replaces
  `SIM.minDistance`.

### 4. Pair forces computed once
- Loop over `i < j`, applying `+F/mᵢ` and `−F/mⱼ`. Half the work, and momentum
  is conserved exactly by construction.

### 5. Starting conditions (`presets.js`)
- **Black-hole mass first:** apply the ×10 mass before computing any speed.
- **Binary:** exact circular speed `√(G·m/4d)`.
- **Figure-eight:** scale velocities by `√(G·m/L)`. It should close after about
  300 steps.
- **Planets:** speed = `shape × √(G·M_suns / r)` around the suns' centre of mass.
  - The Speed slider becomes "Orbit shape", 0.5–1.5×, default 1.0 (circular).
    Below 1 the orbit becomes an ellipse with the planet starting at its farthest
    point; above 1, an ellipse starting at its nearest point; at √2 or more it escapes.
  - The info panel still shows raw velocity.
- **Centre-of-mass frame:** after building, subtract the centre-of-mass position
  and velocity, so the system doesn't drift off screen.

### 6. Radius: physical vs drawn
- **Physical radius**, used for collisions: `k · m^(1/3)` with `k = 0.585`, so a
  5000-mass sun is 10 px. Planets become about 1–3 px, so planet–planet
  collisions get rare, which is realistic.
- **Drawn radius:** `max(physical, 2.5 px on screen)`, so small bodies stay
  visible at any zoom. Picking a body up uses the drawn radius.
- **Merges** place the survivor at the centre of mass (momentum was already
  conserved; now position is too).
- Removes Stage 1's interim `minRadius` floor.

### 7. Diagnostics panel
- Shows total energy, momentum and angular momentum, each with its % drift.
- **Baseline:** set at reset, and again after any merge. Merges are inelastic and
  lose energy on purpose, so the drift shown measures only integrator error.
- Shown in the side panel as HTML, not drawn on the canvas.

### Tests (2a)
- Energy drift over 10 circular orbits: tighten the limit from 1e-3 to 1e-5.
- Frame-rate independence through the clock, as in item 1.
- The figure-eight returns close to its start after one period.
- A preset's total momentum is about 0 (centre-of-mass frame).
- A planet at shape 1.0 keeps its radius within 1% for 10 orbits.
- A merge conserves mass, momentum and centre-of-mass position.
- A close encounter gets more than one substep and still conserves energy better
  than a fixed step.

## 2b: Black-hole physics

1. **Event horizon:** `r_s = 2GM/c²`. Choose `SIM.c = 60`, so the horizons for the
   preset black holes are 8–14 px.
   - Trade-off: real `c` makes horizons invisible at this scale. Orbit speeds are
     3–15, well below 60, so physics far from the hole stays Newtonian.
   - A black hole's physical radius becomes `r_s`. A body is absorbed when its
     centre crosses `r_s`.
2. **Optional "relativistic" toggle (Paczyński–Wiita):** for pairs involving a
   black hole, use the potential `−GMm/(r − r_s)`. It reproduces the innermost
   stable circular orbit (ISCO) at `3 r_s` (25–42 px here) and the plunging
   orbits inside it. Energy diagnostics use the same potential, so drift stays
   meaningful.
3. **Tests:**
   - With the toggle on, a circular orbit at `4 r_s` is stable and one at `2.5 r_s`
     plunges.
   - With it off, both are stable.
   - A body crossing `r_s` is absorbed.

## Visible changes for the user
- **Default planets orbit instead of plunging.** The Speed slider becomes "Orbit
  shape" (1.0 = circular).
- **Bodies change size:** planets draw at a minimum size, suns about 15% bigger,
  black holes at their horizon size.
- **New controls:** a time-speed control and a diagnostics readout.
- **The 3-sun preset finally traces a figure eight.** The planets (default mass
  10) disturb it slightly.

## Process
- Two PRs (2a, then 2b), each reviewed by a fresh subagent against this plan.
- Tidal disruption and merge debris go to the backlog when this plan is approved.

## 2a implementation notes (2026-11-28)

- **η changed from 0.05 to 0.01.** With a varying number of substeps, leapfrog is
  no longer exactly energy-preserving, and the error *builds up* over orbits
  instead of recovering. Measured on a shape-0.45 orbit over about 41 orbits:
  4.6% drift at η = 0.05, 0.73% at 0.02, 0.18% at 0.01 (error ∝ η²). At
  η = 0.01, a circular orbit still runs 1–2 substeps, so the cost is negligible
  at this body count.
- **Measured results:**
  - Circular-orbit energy drift is 8.8e-9 over 10 orbits (3e-4 with the old
    integrator).
  - The figure-eight closes to within 0.7 px (1.0 px with black holes).
  - A planet at shape 1.0 holds its radius to within 0.36%.
  - With one fixed substep, a shape-0.3 orbit jumps *through* the sun with a
    488% energy error. With adaptive substeps it collides, which is correct.
- **`substepCount` uses the softened distance**, `(r² + ε²)^{3/2}`, where the
  plan says `r³`. It stays finite as r → 0 and matches the softened force.
- `step()` now returns `{ bodies, substeps }`. The substep count is shown in
  the diagnostics panel.
- **Trails are recorded once per simulation step**, not per frame. A trail is
  then the same path through the orbit at any time speed or frame rate.
- **The diagnostics baseline is also re-taken when a dragged body is dropped**,
  since moving a body changes the true energy, just as a merge does.
- **Removed:** `gravitationalForce`, `applyGravity`, `drift`,
  `Vector.direction`, and `SIM.minDistance` / `SIM.minRadius`. They are replaced
  or no longer used.
- **Planets around 2 or 3 suns at the default 200 px are unstable and usually
  crash.** That's real physics: a planet orbiting a pair of suns is only stable
  beyond roughly 2–3× the distance between them. A stable two-sun system belongs
  to Stage 4's "Tatooine" preset.

## 2b implementation notes (2026-11-28)

- **One potential for both modes:** `Φ = −G·m₁·m₂ / √((r − r_s)² + ε²)`.
  - With `r_s = 0` it's exactly the Plummer-softened Newtonian potential from 2a.
    The 2a tests pass unchanged, and a test checks that relativistic mode leaves
    pairs without a black hole bit-identical.
  - With `r_s > 0` it's Paczyński–Wiita, softened the same way, so the force,
    the energy calculation and the substep count all stay consistent.
  - Inside the horizon the pull is cut to zero rather than reversed; the body is
    absorbed there anyway.
- **Pairs PW applies to:** only a black hole paired with an ordinary body. Pairs
  of two black holes stay Newtonian, since PW models a light body near a single
  hole.
- **Absorption:** a body falls in when its *centre* crosses the hole's `r_s`.
  Black-hole pairs merge when their horizons overlap. A black hole's radius is
  now `r_s` (8.3–13.9 px for the presets), replacing the cube-root radius.
- **Toggle:** "Relativistic" is enabled only when black holes are. It restarts
  the run, because the circular-orbit launch speed changes to
  `√(G·M·r) / (r − r_s)`.
  - `r_s` there is a *single* hole's horizon, even with 2 or 3 holes, because the
    force uses each hole's own `r_s`. Review caught the first version using the
    combined-mass horizon. That launched planets 6–10% too fast at 200 px, and
    flung a planet at 400 px out to about 37,000 px in the 3-hole case.
- **Softening near the horizon:** the PW pull peaks about ε/√2 ≈ 1.4 px outside
  `r_s` and fades to zero at it, so it fades over the last couple of pixels
  *outside* the horizon too. Force and potential stay continuous, and an
  infalling body carries enough momentum to cross.
- **A heavy star meeting a light hole almost never merges**, because only the
  hole's tiny `r_s` counts. The UI can't create that case (presets are all stars
  or all holes); revisit if Stage 4 lets you place bodies freely.
- **Measured, single hole (M = 50000, r_s = 13.9, ISCO = 41.7 px):**
  - A circular orbit at 4 r_s is stable (4.00–4.08 r_s).
  - An orbit 1% below circular speed at 2.5 r_s plunges in relativistic mode and
    stays bound under Newtonian gravity.
  - An orbit 3% below circular speed at 4 r_s plunges too: L² falls below the
    6.75·G·M·r_s minimum that any circular orbit needs.
  - With the PW code disabled, the 4 behaviour tests fail.
- **Orbits within a few r_s are fast**, about 12 steps per orbit at 4 r_s, and run
  at the 64-substep cap. Energy drift there is still 1e-6 to 1e-3.
- **Visual note for Stage 3:** trail points are recorded once per step, so very
  fast orbits near a hole draw as visible polygons. Sampling per substep or
  interpolating would fix it.

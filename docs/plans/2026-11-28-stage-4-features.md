# Stage 4: Features

Follows the [roadmap](2026-11-28-roadmap.md#stage-4-features-what-a-simulator-like-this-should-do).
Stage 3 is merged, so the screen, the renderer and the physics are ready for these
features. Stage 4 is split into five PRs, like Stage 3. Each is small enough to
review on its own, and each builds on the one before it.

| PR | Contents | Why this order |
|---|---|---|
| **4a** | Time controls (step, reverse), pointer input (touch), selection, body inspector, follow camera | Everything after this needs selection and touch input |
| **4b** | Slingshot spawning with a predicted-path preview | Uses the new pointer input; the preview reuses `step()` |
| **4c** | Massless test particles, merge debris, tidal disruption | The galaxy, Trojan and disruption presets need particles |
| **4d** | Presets menu and the rotating frame | Built from everything above; the rotating frame is what makes the Trojans visible |
| **4e** | Share a setup by link | Last, because it has to encode everything the earlier PRs added |

## 4a: Time, selection, inspector, follow

1. **Single step:** a ⏭ button and the `.` key. Each press runs one step and pauses.
2. **Reverse:** a ◀ / ▶ direction toggle beside Pause, and the `,` key.
   - Leapfrog is time-symmetric, so running it with `dt → −dt` retraces the path
     almost exactly. Adaptive substeps make that slightly inexact, and merges can't
     be undone. See decision 1.
   - Trails then record points with decreasing `t`. Drawing switches from
     "`t ≥ now − length`" to "`|t − now| ≤ length`". Changing direction clears trails,
     so old and new points are never joined.
   - Clock: `time` counts down while reversing, and the readout shows it.
3. **Pointer events:** replace the mouse handlers with pointer events, so touch
   works. Two-finger pinch zooms; one finger pans.
4. **Selection:** a click (press and release without moving) on a body selects it,
   whether or not the simulation is paused. The selected body gets a thin ring, and
   Escape clears the selection. Dragging a body still moves it, but only while paused,
   as now.
5. **Body inspector:** a floating panel for the selected body.
   - Read-only: speed, distance, orbital period and eccentricity. The orbit is
     computed against the body's primary, which is the body pulling on it
     hardest, as a two-body orbit. If the body isn't bound to its primary, the panel
     shows "unbound" instead.
   - Editable:
     - **Mass.** The radius follows the mass, and the diagnostics baseline is re-taken.
     - **Velocity** as speed and direction. Also re-takes the baseline.
   - Buttons: **Follow** and **Delete**.
6. **Follow camera:** the camera keeps the followed body centred, using its
   interpolated position each frame. Panning stops following. The "Follow" button
   becomes "Unfollow".
7. **Tests:** reversal returns a two-body orbit to its start (positions within
   1e-6 after 500 steps forward and 500 back). Orbital-element helper: a circular
   orbit gives e ≈ 0 and Kepler's period. An eccentric launch gives the expected e.

## 4b: Slingshot spawning

1. **Throw mode:** a "Throw" toggle button (and the `T` key; holding Shift does the
   same while dragging).
   - In Throw mode, pressing on empty space places a new body.
   - Dragging sets its velocity, and releasing launches it.
   - See decision 2 for which way the drag points.
2. **New body settings:**
   - **Mass:** a small segmented control with Moon / Planet / Star / Black hole presets.
   - **Colour:** cycles through a palette.
3. **Live preview:** while dragging, copy the bodies and the would-be body.
   - Run `step()` on the copy for about 600 steps (10 s of sim time) and draw the
     predicted path as a dashed line.
   - The path fades with time, and stops where the body would merge or hit a horizon.
   - With 7 bodies, that's well under 2 ms. The step count is capped by a time
     budget, so heavy scenes shorten the preview rather than drop frames.
4. **Tests:** the preview's prediction matches the real run step for step, as long
   as nothing changes in between.

## 4c: Test particles, debris, tidal disruption

1. **Particles:** a separate structure-of-arrays store using `Float64Array` x, y,
   vx, vy.
   - Particles feel every body but exert no force. One substep costs
     O(particles × bodies), not O(N²).
   - They're stepped with the same kick-drift-kick and substeps as the bodies.
   - Particles inside a body's radius, or inside a horizon, are removed.
   - Target: 10k particles at 60 fps with a few bodies.
2. **Drawing:** Canvas 2D, one small additive dot per particle, coloured per
   particle. Each particle gets one fillRect and no per-particle paths. If 10k
   particles turn out too slow, switch to `ImageData` before considering WebGL.
3. **Debris bursts:** a merge sprays 20–60 particles from the contact point.
   - They carry the merged body's velocity plus a spread that's under the escape
     speed, so most fall back.
   - They're cosmetic, so the merged body keeps all the mass.
4. **Tidal disruption:** a non-star body that comes within the Roche limit of a
   much heavier body breaks up into particles. The Roche limit is
   d < 2.44 · R_body · (M/m)^(1/3).
   - Each particle gets the body's velocity plus its own position offset, so the
     debris stretches into a stream on its own.
   - Particles are massless, so the disrupted mass leaves the dynamics. See
     decision 5. The diagnostics re-take their baseline when that happens.
   - A toggle, "Tidal disruption", sits under Scene. It's on by default.
5. **Tests:**
   - A particle on a circular orbit around a fixed mass stays on it.
   - Particles exert no force.
   - Disruption triggers inside the limit and not outside it.

## 4d: Presets and the rotating frame

1. **Preset menu:** a "Scenario" select at the top of the controls.
   - **Custom** is today's controls, unchanged.
   - Choosing anything else builds that scene and greys out the Custom controls.
     Changing any Custom control switches the menu back to Custom.

   | Preset | Setup |
   |---|---|
   | **Inner Solar System** | Sun plus Mercury, Venus, Earth and Mars at true relative distances, masses and eccentricities. Periods are to scale (1 AU = 150 units; a year is about 4 s at 1×). |
   | **Earth–Moon** | Earth–Moon mass ratio 81:1, the pair orbiting a distant Sun, and the follow camera locked on Earth |
   | **Tatooine** | A tight binary, plus a circumbinary planet outside the stability limit (more than 2.5 separations out) |
   | **Trojans** | A Sun–Jupiter pair (mass ratio 1000:1) with particle swarms at L4 and L5. Opens in the rotating frame. |
   | **Figure-eight** | Today's 3-sun case |
   | **Pythagorean three-body** | Masses 3, 4 and 5 at rest on a 3-4-5 triangle. Chaotic. See risk below. |
   | **Black hole feeding** | A black hole with a lumpy gas cloud of particles spiralling in |
   | **Tidal disruption** | A planet on a plunging orbit past a black hole |
   | **Galaxy collision** | Two cores, each with a 4,000-particle disk, on a parabolic pass. Toomre-style tails form. |

2. **Rotating frame:** a "Frame" switch with two settings, **Inertial** and
   **Rotating**.
   - In Rotating mode, the view turns at the angular speed Ω of the two heaviest
     bodies, measured when the frame is switched on.
   - Implemented as one camera transform, with `worldToScreen` and `screenToWorld`
     in a new `camera.js`. Rendering, input, the heatmap sampling, the starfield and
     the lensing hole positions all go through it.
   - Trails are rotated by the angle at their own recorded time, so they show the
     rotating-frame path. That path is the tadpole and horseshoe orbits around
     L4 and L5.
   - Turning Rotating mode off clears its trails.
3. **Tests:**
   - Every preset builds without errors and starts with zero total momentum.
   - The Solar System periods match Kepler's law to within 1%.
   - Trojans stay within 15° of L4 for 10 orbits.
   - `worldToScreen` and `screenToWorld` round-trip.

**Three-body focus (added 2026-11-28, at the user's request):** visualising the
three-body problem is a central goal of the project, so 4d gives it its own group in
the menu instead of just two entries.

- **Periodic orbits:**
  - Figure-eight.
  - Lagrange's equilateral triangle: three equal masses rotating rigidly. It's
    unstable, so small errors grow and visibly break it apart.
  - Euler's collinear solution.
  - A few of the Šuvakov–Dmitrašinović 2013 families: butterfly, moth and
    yin-yang. They use published initial conditions, scaled like the figure-eight.
- **Chaos:**
  - Pythagorean three-body.
  - **"Sensitivity" mode:** a ghost copy of the same system, nudged by 1e-6, runs
    alongside the real one, drawn faint. The two visibly diverge, which shows chaos
    directly. A readout shows how far apart the copies have drifted.
- **Exactness:** every three-body preset uses point masses (no merging) and minimal
  softening, so the published orbits close and the Pythagorean case comes as near
  as the integrator allows to its textbook ending.

**Risk:** the real Pythagorean problem passes through extremely close encounters.
Softening (ε = 2) and finite radii (merging) change the outcome. The preset will
look chaotic and correct in character, but it won't reproduce the textbook ending
(a binary plus an ejected body). For this preset only, I'd shrink radii and
softening so the outcome comes as close as the integrator allows. The preset's
caption will say so.

## 4e: Share by link

1. **Copy link** button (and the `L` key). It writes the state into the URL hash
   (`#s=…`) and copies the URL.
2. **What's encoded:**
   - All bodies: mass, position, velocity, colour, black hole flag and name.
   - Time speed, display options and the frame.
   - Particle clouds as their preset id plus a seed, not 10k coordinates.
   - Compact JSON, base64url-encoded. Typical size is a few hundred characters.
   - Version field `v:1`, so later formats can still read old links.
3. **Loading:** a hash present at load time builds the state from it. A bad or
   unknown hash falls back to the default scene and shows a short notice. No
   server is needed, so it works on GitHub Pages.
4. **Tests:** encoding and decoding round-trip exactly. A malformed hash doesn't throw.

## Decisions needed

| # | Question | Options | My recommendation |
|---|---|---|---|
| 1 | How reverse works | (a) Integrate with −dt (true time reversal, approximate after merges) / (b) Snapshot history and rewind (exact, but only as far back as stored) | **(a)**: it shows the physics is time-symmetric, costs no memory, and runs back indefinitely. Merges stay merged; I'll note that in the UI hint. |
| 2 | Slingshot direction | (a) Pull back: drag away, launch the opposite way, like a catapult / (b) Push: drag the way it should go | **(b) Push**: with the predicted path shown live, "drag where you want it to go" reads instantly. The arrow is the velocity. |
| 3 | Gestures on the canvas | (a) A Throw mode button / (b) Modifier keys only | **(a)** plus Shift as a shortcut: buttons work on touch, keys don't |
| 4 | Share-link contents | (a) Full body state / (b) Only the control settings | **(a)**: then thrown bodies and inspector edits survive sharing, which is the point |
| 5 | Mass of disrupted planets | (a) Massless debris (mass leaves the dynamics) / (b) Keep a massive core plus massless debris | **(a)**: planets are tiny next to what disrupts them. The effect on orbits is negligible, and it's much simpler. Diagnostics re-baseline. |
| 6 | Particle renderer | Canvas 2D vs WebGL points | **Canvas 2D** first. Move to WebGL only if 10k particles miss 60 fps. |

## Process

- Same as Stage 3: one branch and PR per letter, each with a fresh reviewer subagent
  before merging, and verification in headless Chrome.
- One look checkpoint at the end, with screenshots in `review-screenshots/`. That's
  unless you'd rather check in after each PR.
- Backlog items are ticked as each PR merges. Barnes–Hut and Web Workers stay
  deferred unless 4c's particle target fails.

## 4a implementation notes (2026-11-28)

- **Exact reverse:** backwards steps first ran with their own substep counts, and that
  wasn't exact. An eccentric orbit drifted by about 0.1 units in 500 steps forward
  and 500 back, and by 11 units over 5000 steps.
  - The count is picked from the state at the start of a step, and that state
    differs between the two directions.
  - Fix: `main.js` keeps a stack of forward substep counts, and reverse pops them.
    `step()` takes an optional count.
  - Result: retracing is exact to about 1e-11.
  - The stack is cleared on reset, drag, edit, delete or merge. Past that point,
    reverse falls back to computed counts, which are approximate.
- **Inspector location:** it lives inside the top-left HUD, not a separate panel.
  Clicking a body's row also selects it. On phones the list hides while the
  inspector is open.
- **Selection after a reset:** selection and follow are restored by body name, since
  the sliders reset the run constantly. If a selected body is merged away, the
  selection passes to the survivor nearest to it.
- **Review fixes:**
  - Dragging a body you were following made it run away, because the camera
    re-centred on every move. Following now pauses while you drag.
  - Lifting a third finger now restarts the pinch instead of switching to a
    jittery pan.
  - A pinch that only zooms no longer stops following.
  - A rejected value in the inspector (mass ≤ 0, negative speed) is replaced by
    the body's actual value.

## 4b implementation notes (2026-11-28)

- **The preview** is `predictPath()` in `src/predict.js`. It runs the real `step()`
  on copies (`cloneBodies()`) and is recomputed every frame while you aim.
  - The rest of the system keeps moving during the aim, so the path is always
    current.
  - Each run stops at 600 steps, at a 4 ms budget (checked every 4 steps), or when
    the thrown body is absorbed. If absorbed, the path ends in a cross.
  - Measured: with 8 bodies, the full 600 steps take about 1.3 ms. With 12 bodies,
    the budget trims the run to about 490 steps.
  - For 4c, particles must stay out of the clone.
- **Speed:** the launch speed is the drag in screen px × 0.03, so 100 px is about
  a circular orbit at 200. It's capped at 30.
- **Thrown bodies** are named "Moon n", "New planet n", "New star n" and "New hole n".
  Those names never clash with names a reset creates, since selection is restored
  by name.
- **Review fixes:**
  - In Throw mode, pressing on a body selects or drags it. Throws start only on
    empty space.
  - Escape cancels an aim in progress. It backs out one level at a time: aim, then
    Throw mode, then the selection.
  - Colours advance only on a real throw.
  - The ghost body stays under the press point if the camera moves.
  - Dashes keep an even rhythm across fade chunks.
  - The launch arrow is capped like the velocity overlay.

## 4c implementation notes (2026-11-28)

- **`Particles`** (`src/particles.js`) is a structure-of-arrays store, with a cap of
  20,000.
  - `step()` drives it through four hooks (`accelerate`, `kick`, `drift`, `absorb`)
    plus `disrupt`. These run inside each substep, so particles use the same
    leapfrog and substeps as the bodies.
  - Measured: 10,000 particles around a binary take 0.36 ms per step.
- **Drawing:** particles are 1.6 px additive squares, drawn before the black holes,
  so a hole's shadow hides them.
- **Diagnostics:** the Physics panel shows the particle count.
- **Debris:** the plan said "under the escape speed, so most fall back". Escape
  speed from the sun's surface is about 22, roughly 6× orbital speed.
  - Debris launched well under escape speed fell back within ~0.3 s. Debris well
    over it left the screen as fast. Either way it was invisible.
  - Fix: 88–102% of escape speed. That gives a short visible fountain, mostly
    falling back, with the rest fading.
  - There are 40–90 particles per merge, lasting 300–800 steps. A black hole
    absorbing something sprays none.
- **Tidal disruption** applies to planets only (not stars or holes), and only near
  a body at least 10× heavier.
  - With uniform density the Roche limit depends only on the heavier mass: about
    24 for a sun, and 53 for a 10× black hole (whose shadow is 36).
  - A planet launched at 0.5× orbit speed around a black hole is now shredded at
    pericentre.
  - Removing the shredded planet clears the selection rather than passing it on.
  - The throw preview predicts shredding too.
- **Review fixes:**
  - Particles are drawn in (colour, opacity) buckets using a counting sort each
    frame, and off-screen particles are skipped. Measured in Chrome on a Retina
    canvas: 2.0 ms per frame for 10k particles, 2.5 ms for 20k.
  - `clear()` resets the colour palette, so a long session can't fill its 256
    slots.
  - Debris from a star uses the star's drawn (temperature) colour.
  - The throw preview reuses one scratch particle store.
  - The debris seed resets with the run.
  - A planet shredded in this substep can't shred another.

## 4d implementation notes (2026-11-28)

- **Every substep count now uses closest approach.** The count is based on each
  pair's closest approach during the step, predicted from straight-line motion,
  rather than the separation at the step's start. The three-body tests showed
  encounters peaking mid-step and blowing up the butterfly orbit. This applies to
  every scene, not just the presets.
- **Exact three-body presets:** softening 0.01, η = 0.003, no collisions, and
  `adaptive` substeps.
  - In adaptive mode each substep's length is re-chosen from the current state,
    using the shorter of the dynamical and crossing times. Exact reverse replay
    doesn't apply in this mode.
  - Closure after one period: figure-eight 0.17, butterfly 0.34, moth 0.05 and
    yin-yang 0.07 units. All are out of a scale of 100. With fixed per-step
    substeps the butterfly missed by 3.4, and earlier it blew up.
- **Pythagorean:** energy is conserved to ~2e-4. It reaches the textbook ending,
  where masses 4 and 5 form a binary and mass 3 escapes.
  - The ending is sensitive. With ε = 0.003 it comes out differently, and the
    caption says so and suggests the ghost.
  - The ghost separation stays around 1e-4 for 5 s, then jumps to 3 and then to
    hundreds.
- **Šuvakov–Dmitrašinović orbits:** five-digit initial conditions for butterfly I,
  moth I and yin-yang I(a). Yin-yang I(b) also closes, but it's left out to keep
  the menu short.
- **Galaxy collision:** the plan's parabolic pass sent both galaxies off screen
  within ~2 s. It's now a bound eccentric orbit (apocentre 640, pericentre 120),
  so they keep coming back. Particles use softening 6 and at least 4 substeps.
- **Trojans:** the swarm has ±1% radial and ±6° angular spread. With ±3% the swarm
  centre wandered 22° from L4 in 10 orbits, because many particles were on wide
  tadpole or horseshoe orbits.
- **Rotating frame:**
  - `camera.js` holds the one transform that drawing, input, the heatmap, the grid,
    particle culling and the lensing holes all go through.
  - Trails and the throw preview are re-rotated per recorded time (`framePoint`),
    including the rotating-frame velocity, so the Hermite curves stay smooth.
  - The starfield isn't rotated.
  - Velocity arrows still show inertial velocity.
  - The plan said turning Rotating off clears trails. It doesn't need to, because
    trails are stored inertial.
  - A throw in the rotating frame sets the velocity relative to that frame.
- **Earth–Moon:** the plan said the Moon's orbit should be visible. At real mass
  ratios the Moon's Hill sphere is only ~4 px at this scale, so Earth is heavier
  relative to the Sun (60 vs 5000), and the caption says so.
- **Measured:** every scenario holds 60 fps in headless Chrome, including the galaxy
  collision with 7k–8k particles.
- **Tidal disruption scenario:** the planned parabolic plunge shredded the planet
  22 steps in, and the debris left the screen within a second (pericentre speed
  ~40 per step). It's now an eccentric orbit (pericentre 30, apocentre 370) opening
  at 0.3× speed. The stream wraps round the hole, and the caption notes that real
  disruptions are usually parabolic.
- **Review fixes:**
  - The Relativistic switch moved into the dimmed custom settings, and changing it
    switches to Custom. It was silently ignored inside scenarios.
  - The Scenario menu always starts at Custom (`autocomplete="off"`), since
    browsers restore a script-filled `<select>` unreliably. 4e's links restore
    setups instead.
  - Black-hole feeding and tidal disruption run at least 4 substeps, so their
    particle streams are resolved.
  - Choosing Custom returns to the inertial frame.
  - The ghost's substep history is trimmed like the main one.
  - `adaptiveStep` warns if it hits its substep cap.
  - The substep-symmetry test now checks a non-circular, approaching orbit.

## 4e implementation notes (2026-11-28)

- **Format:** see `src/share.js`.
  - The link is JSON, base64url-encoded, version 1.
  - Numbers are written at full precision (JSON round-trips doubles), so a custom
    setup reopens bit for bit.
  - A typical link is about 1.2 KB.
- **Particle scenarios** are shared as "this scenario from its start". The plan
  said "preset id plus a seed", and the seed is already fixed per scenario.
  Thrown bodies in those scenarios aren't kept. The copy notice says so.
- **Extras beyond the plan:**
  - The link records whether the run was paused, so a paused moment opens paused.
  - It also carries the custom-scene settings, so R afterwards resets to the same
    starting setup.
  - A link pasted into an open tab only changes the hash, which doesn't reload the
    page, so the app also applies links on `hashchange`.
- **Security:** a link is untrusted input.
  - Decoding validates every field: names and colours against strict patterns,
    numbers finite and in range, and options from fixed lists. Bodies must be unique
    and at most 64. The link is limited to 20,000 characters.
  - The HUD and inspector also escape names and colours before building HTML.
  - Tested with an `<img onerror>` name: it's rejected, and nothing runs.
- **Clipboard:** if copying fails (no permission, or headless Chrome), the notice
  points to the address bar, which already holds the link.
- **Review fixes (hardening):**
  - **Range limits.** A crafted link with huge masses and speeds could make one step
    take 2.7 s, freezing the tab on every reload. Links are now limited to ranges a
    little beyond what the app produces: mass ≤ 1e6, |position| ≤ 1e6,
    |speed| ≤ 1e3, zoom 0.01–100.
  - **Frame budget.** A frame's steps stop after 50 ms and the clock winds back to
    match, so a heavy scene slows down instead of freezing.
  - **Adaptive substeps.** The cap is down to 20,000 (the Pythagorean problem peaks
    near 6,000).
  - **Zoom.** The UI clamps it to 0.01–100.
  - **Spacetime grid.** It gives up rather than loop when floating-point precision
    runs out far from the origin.
  - **Body cap.** The share limit is 200 bodies, and Copy refuses beyond that rather
    than produce a link that won't open.
  - **Custom settings.** Planet settings in a link must be values the controls can
    hold (#rrggbb colours, values on the slider steps), so R after opening a link
    matches.
  - **Notices.** They mention when debris particles aren't stored. A bad link pasted
    into an open tab no longer claims the default scene is shown.
  - **Scenario params.** They're read straight from the scenario table instead of
    building the whole scenario.

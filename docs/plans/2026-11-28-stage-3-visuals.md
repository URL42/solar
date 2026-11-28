# Stage 3: Visuals, detailed plan (first part: UI design pass and black-hole look)

Status: approved 2026-11-28 (all four recommendations: floating panels, compact HUD, particle disk, system fonts)
Parent: [roadmap](2026-11-28-roadmap.md), Stage 3 items 1 and 7

## Scope and split

- **3a: UI design pass** (roadmap item 7): restyle the page around the simulation.
- **3b: black-hole look** (roadmap item 1, without lensing): shadow, photon ring
  and accretion disk.
- **Later Stage 3 parts**, planned separately once 3a/3b land:
  - Sun glow and temperature colour.
  - Starfield.
  - Trail improvements, including smoothing for very fast orbits (backlog).
  - Overlays.
  - Merge flashes.
  - WebGL lensing (it needs the starfield to bend, so it comes after).

Each part is its own PR. Physics is untouched: `physics.js`, `presets.js`, `clock.js`
and every test stay as they are. Visual changes get a screenshot checkpoint
(the user approves the look) before review and commit.

## 3a: UI design pass

### Layout
The canvas fills the whole window. Controls float over it as translucent dark panels:

```
┌──────────────────────────────────────────────────────────────┐
│ Gravity Sim                                   ┌────────────┐ │
│ ┌──────────────┐                              │ Scene    ▾ │ │
│ │ ● Sun  5000  │                              │ Suns [1|2|3]│ │
│ │ ● P1   r 200 │            · ─ ─ ·           │ ◐ Black hole│ │
│ │ ● P2   r 180 │          ·    ●    ·         │ ◐ Relativ.  │ │
│ └──────────────┘            · ─ ─ ·           │ Planets  ▾ │ │
│                                               │ [1|2|3|4]   │ │
│                                               │ ● P1 ⋯      │ │
│ ┌──────────────┐                              │ Display  ▾ │ │
│ │ Physics    ▾ │                              └────────────┘ │
│ │ E  −250.9 …  │   ┌──────────────────────────┐              │
│ └──────────────┘   │ ⏸  ↺   0.1× ──●── 10×  t 449 │          │
│                    └──────────────────────────┘              │
└──────────────────────────────────────────────────────────────┘
```

- **Top left: HUD (heads-up display).** HTML, replacing the text drawn on the
  canvas. One compact row per body: a colour dot, its name, mass, speed `|v|`,
  and distance `r` from the centre of mass. Raw position/velocity vectors move
  to Stage 4's body inspector.
- **Bottom left: Physics panel.** Today's diagnostics, collapsible, collapsed by
  default.
- **Bottom centre: transport bar.** Play/pause, reset, the time-speed slider and
  the simulation time.
- **Right: control panel.** Collapsible sections:
  - **Scene:** a 1/2/3 segmented control for suns, plus toggle switches for Black
    hole and Relativistic.
  - **Planets:** a 1–4 segmented control, then one compact card per planet with a
    colour swatch and its mass, distance and orbit-shape sliders.
  - **Display:** White trails.
  - The whole panel collapses to an icon button.
- **Narrow screens (≤ 700 px):** the control panel becomes a bottom sheet, the HUD
  shrinks to names only, and the Physics panel stays collapsed.

### Visual language
- Dark theme only (it's a space scene), defined as CSS custom properties: near-black
  background, panels at about 70% opacity with `backdrop-filter: blur`, one accent
  colour, and muted secondary text.
- **System font stack** (`-apple-system, system-ui, …`) plus `ui-monospace` with
  tabular figures for numbers. No web fonts, so the page has no network
  dependency.
- Custom-styled range sliders, toggle switches and segmented controls in plain
  CSS, with visible focus rings and proper labels.

### Keyboard
- `Space`: pause/resume.
- `R`: reset.
- `[` / `]`: slower/faster.
- Ignored while typing in an input.

### Code
- `index.html` and `style.css` are rewritten.
- `ui.js` is largely rewritten; the same functions it exposes to `main.js` stay
  where possible.
- The HUD and Physics readouts update every 10 frames, as diagnostics do today.
- `render.js` loses `drawInformation`.

### Verification
- Behaviour checks in headless Chrome, driven through the DevTools protocol. The
  existing checks get new element IDs: no reset on display changes, live
  recolour, pick-up/drag, and the relativistic toggle gating.
- New checks: keyboard shortcuts, collapsing panels, and the segmented controls
  firing a reset.
- Screenshots at desktop, high-DPI and narrow widths for the look checkpoint.

## 3b: Black-hole look

We look straight down onto the orbital plane, so the disk is seen **face-on**. The
familiar Interstellar image is an edge-on view distorted by lensing; that's not
this view, and lensing is deferred.

| Feature | Radius | Notes |
|---|---|---|
| Shadow | ≈ 2.6 r_s (√27/2) | Pure black disk: light can't escape from inside it |
| Photon ring | at the shadow edge | Thin, bright, slightly blurred |
| Accretion disk | 3 r_s (innermost stable orbit) to about 7 r_s | Visual particles, see below |
| Halo | to about 10 r_s | Faint additive glow |

- **Disk particles:** about 400 per hole, visual only and never part of the
  physics.
  - They orbit at Keplerian angular speed `ω ∝ r^(−3/2)`, so the inner edge
    visibly spins faster.
  - Each particle has a short arc streak.
  - Colour follows the thin-disk temperature profile `T ∝ r^(−3/4)`: white-blue
    inside, orange-red outside.
  - Drawn with additive blending (`lighter`).
- **Driven by simulation time**, so the disk pauses with the simulation and speeds
  up with the time-speed control.
- **Merges:** when black holes merge, the survivor's disk is rebuilt for its new
  size.
- **Planets are drawn on top of the shadow.** Orbits between 2.6 and 3 r_s would
  otherwise disappear, but in relativistic mode they're unstable anyway.
- **Code:** `src/blackhole-render.js` (new) holds the particle state (keyed by
  body, like trails) and the drawing. `render.js` calls it in place of the interim
  `drawBlackHole`.
- **Verification:** screenshots of 1, 2 and 3 holes, zoomed in and out. A frame-time
  check with 3 holes (1200 particles) should stay well under 16 ms on this Mac.

## Decisions needed

| # | Question | Options | My recommendation |
|---|---|---|---|
| 1 | Layout | Floating panels over a full-window canvas vs a dark-themed fixed sidebar | Floating panels: the simulation gets the whole screen |
| 2 | HUD contents | Compact (name, mass, `|v|`, `r`) vs today's full position and velocity | Compact; full vectors in Stage 4's inspector |
| 3 | Accretion disk | Particles (moving, physically motivated) vs rotating pre-rendered rings (cheaper, smoother) | Particles: they show differential rotation, and cost is fine at 3 holes |
| 4 | Fonts | System stack vs a Google font (e.g. Inter) | System stack: no network dependency, looks native |

## 3a implementation notes (2026-11-28)

- **Collapsible panels** use native `<details>`/`<summary>`, and the picker buttons
  use hidden radio inputs. Keyboard and screen-reader behaviour come from the
  browser, with no extra JS.
- **Time readout:** simulation time moved from the Physics panel to the play bar.
  The Physics panel shows energy, angular momentum, momentum and substeps.
- **New Reset button** in the play bar. Before this, the run could only be restarted
  by changing a setting.
- **Keyboard:** Space is ignored when a control has focus, because Space already
  activates buttons, toggles and summaries natively and would otherwise toggle
  twice. `R`, `[` and `]` always work, since the page has no text fields. Holding
  `[` / `]` repeats; holding Space or R doesn't.
- **Narrow screens (≤ 700 px at the time; see review fixes), found at the look checkpoint:**
  - The play bar spans the bottom edge, with the controls sheet just above it. A
    play bar at the top-right overlapped the body list.
  - The sheet starts collapsed; open, it covered the system.
  - The first view zooms out to `min(1, shortest side / 520)`, so the default
    200 px orbits fit on a phone. Desktop stays at zoom 1.
- **Review fixes:**
  - Space pauses even when a control still has focus from a mouse click.
    Previously Space re-toggled the switch just clicked; for example, clicking
    Black holes and then pressing Space restarted the run. Only a control reached
    by keyboard keeps its native Space.
    - **The review's suggested `:focus-visible` check doesn't work.** Chrome turns
      `:focus-visible` on for the focused element as soon as any key is pressed,
      so the check was already true at the Space keydown, even after a mouse
      click. Found with real CDP input.
    - Instead, the UI tracks whether the last input before each `focusin` was a
      pointer or a navigation key (Tab, arrows, Home, End).
    - Checked with real mouse/key input in headless Chrome:
      - Space pauses after clicking a switch, Reset or the slider, without
        re-toggling or re-pressing it.
      - A Tab-focused switch still toggles with Space.
  - The stacked layout now starts at 1000 px, not 700 px. Between 700 and 1000 px
    the right panel, play bar and Physics panel overlapped (e.g. iPad portrait).
    The "start collapsed" rule uses the same breakpoint.
  - The Physics panel and the HUD's m/v/r columns are hidden below 1000 px. That
    is deliberate and now documented in the README.
  - HUD rows are rebuilt only when the set of bodies changes; otherwise only the
    numbers update, so hover tooltips survive the refresh.
  - The faint text colour was raised to ≥ 4.5:1 contrast.
  - Smaller fixes: a scroll fallback on `#controls`, a positioned container for
    the hidden radios, `role="group"` on the play bar, and two unused CSS tokens
    removed.
- **Look approved** by the user from screenshots and the live server, 2026-11-28.
- **Checks:** 17 UI behaviours in headless Chrome driven through DevTools:
  - Display changes don't restart the run, and a colour change applies live.
  - The pickers restart the run, and the planet count builds its cards.
  - Relativistic is only available with black holes.
  - Every keyboard shortcut works, including Space on a focused button.
  - The Pause, Reset and collapse controls work.
  - No console errors.

## 3b implementation notes (2026-11-28)

- **Motion blur from physics:** each frame, a particle advances by `ω·Δt`, with
  `ω = √(G·M / r³)` and `Δt` the simulation time since the last frame. The angle
  it swept is drawn as its arc (capped at 0.9 rad, with a short minimum).
  - The inner edge streaks, the outer edge shows separate particles, and pausing
    sharpens every particle to a dot.
  - At 10× speed the disk blurs into rings.
  - No separate animation clock: the disk follows pause, reset and time speed for
    free.
- **Drawing:** particles are batched into 8 temperature bands, each drawn as one
  path, so a hole costs about 8 strokes rather than 400.
- **Brightness:** opacity per band is `0.25 + 0.75·T⁴`, after emitted flux ∝ T⁴.
- **Draw order:**
  - Halo, disk and photon ring use additive (`lighter`) blending.
  - The shadow is drawn normally, so it stays pure black.
  - Black holes are drawn before all other bodies, so planets always appear on top.
- **Rotation direction:** the disk turns the same way as the planets, clockwise on
  screen because canvas y points down.
- **Merges:** a disk is rebuilt when its hole's horizon changes.
- **Measured:** three holes (1,200 particles) at DPR 2 take 0.60 ms median and
  1.30 ms at the 95th percentile per frame.
- **Look approved** by the user from screenshots, 2026-11-28: single hole
  (relativistic, zoomed), paused, binary, and the figure-eight of holes.
- **Review fixes:**
  - A rounding edge put about 0.09% of particles into band −1 (stored as 255), so
    they were never drawn. The band floor is now the exact outer-edge temperature,
    with a clamp.
  - When a hole swallows a planet its disk is scaled to the new horizon, not
    rebuilt at random, which made the whole disk visibly jump.
  - In relativistic mode the disk uses the PW circular speed
    `√(G·M·r) / (r·(r − r_s))`, up to 1.5× the Keplerian speed at 3 r_s. It now
    matches the orbits the physics produces.
  - A black hole is picked at its shadow radius, so what you see is what you can
    grab. Before, only the much smaller horizon could be clicked.
- **Still to do:** polygonal trails on very fast inner orbits are in the backlog
  for the trail work later in Stage 3.

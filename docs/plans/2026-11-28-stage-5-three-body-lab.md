# Stage 5: three-body lab

Goal: deepen the three-body side of the simulator (a core aim of the project) with
things you can see and measure. Four parts, each a PR, merged after a fresh reviewer
passes; one look checkpoint at the end. Video export (5e) is dropped for now.

Order: 5c → 5b → 5a → 5d (smallest and most self-contained first).

## 5c: more periodic orbits

- Add the rest of Šuvakov & Dmitrašinović's (2013) equal-mass, zero-angular-momentum
  families, which use the same initial-condition form as butterfly/moth/yin-yang
  (`suvakov(p1, p2)`): Butterfly II–IV, Moth II–III, Bumblebee, Goggles, Dragonfly,
  Yarn, Yin-yang Ib and II. Values (p₁, p₂, period T) from the paper's table.
- The scenario menu gets a "Periodic orbits" group so the "Three bodies" group stays
  short (figure-eight, Lagrange, Euler, Pythagorean, random — 5d).
- Each caption gives the family and the period in seconds at 1×.
- **Test:** the existing "closes after one period" test is extended to every orbit
  (each period is in the table). An orbit that won't close to the 1.5% bound with our
  integrator (the long, unstable ones like Bumblebee may not) is dropped rather than
  loosening the bound. I'll say which, if any.
- Li–Liao (2017+) orbits: only if I can source their initial conditions exactly; I
  won't type 15-digit values from memory. Otherwise left out and noted.

## 5b: chaos meter

- New pure module `src/chaos.js`:
  - `ChaosLog`: records (time, Δ/size) samples from the ghost each frame (Δ = the
    existing ghost separation, size = the system's extent at seeding). Bounded length;
    running backwards drops samples later than the current time; re-seeding clears it.
  - `lyapunovFit(samples)`: least-squares line through log Δ vs t over the window where
    Δ/size is between 1e-5 and 1e-2 (the exponential phase: above the starting nudge,
    below saturation). Returns λ, the Lyapunov time 1/λ, and the fit quality. Reports
    "no exponential growth" when the window spans less than ~1.5 decades or the fit is
    poor (regular orbits drift roughly linearly, not exponentially).
- UI: when the ghost is on, a small log-scale graph (canvas, ~220×90) in the panel
  under the ghost switch: Δ against time, the fitted line, and the readout
  "Lyapunov time ≈ 1.1 s (errors ×e every 1.1 s)" or "regular so far".
- **Tests:** the fit recovers λ from a synthetic exponential with noise; reports no
  growth for linear drift; the Pythagorean problem gives a finite Lyapunov time and the
  figure-eight (stable) doesn't over its first few periods.

## 5a: Lagrange "hills" (effective potential) in the rotating frame

Physics: in a frame turning at Ω with the two heaviest bodies (the restricted three-body
problem), a light body feels Φ_eff = Φ − ½Ω²|r − c|² (c = the pair's barycentre). For a
circular pair this landscape is fixed, and a light body's Jacobi constant
C = ½|v_rot|² + Φ_eff is conserved, so it can never enter where Φ_eff > C.

- **Overlay:** when the Potential overlay is on in the rotating frame, the heatmap and
  contours show Φ_eff of the pair (not of every body) instead of Φ. Φ_eff runs from −∞
  at the bodies to −∞ far out, so the colour scale is set from Φ_eff at L1 and L4
  rather than the log scale used for Φ. The caption/legend says it's the pair's
  landscape.
- **Lagrange points:** L1–L5 drawn as small labelled markers. L4/L5 exactly (the
  equilateral points); L1–L3 by root-finding ∂Φ_eff/∂x = 0 on the line through the
  pair (bisection, softening included).
- **Forbidden region:** with a light body selected (inspector), its zero-velocity curve
  Φ_eff = C is drawn and the region it can't enter is lightly hatched. Selecting a Trojan
  shows its tadpole; a heavy or merged body shows nothing.
- Honest limit: this is exact only for a circular pair and a light third body. When the
  pair is eccentric or the other bodies are heavy (e.g. equal-mass triples) the
  landscape moves, so the forbidden-region outline is only drawn when the third body is
  < 1% of the pair's mass, and the panel says so otherwise.
- Pure code in a new `src/lagrange.js` (`effectivePotential`, `lagrangePoints`,
  `jacobiConstant`); overlays.js uses it.
- **Tests:** ∇Φ_eff ≈ 0 at all five points; L1 distance matches the Hill-radius
  approximation r ≈ a·(μ/3)^(1/3) for small μ; L4/L5 form equilateral triangles; a
  Trojan's Jacobi constant stays within 1% over 20 orbits.
- Possibly a new scenario, "Horseshoe orbit" (a co-orbital body that turns back at
  each end), if it fits naturally; otherwise noted for later.

## 5d: random triples and how they end

- New scenario "Random triple": three stars at rest at random positions in a disc
  (scale like the Pythagorean problem), masses 1–5 ×1000, EXACT params. A seed makes it
  reproducible; a "New random triple" button (and key) re-rolls it. Starting at rest
  means zero angular momentum, which (almost always) ends in one star escaping.
- Share links: the seed goes in a new optional field `r` (version stays 1: older links
  simply have no seed). Validated as an integer.
- **Outcome detection** (new pure function in `src/chaos.js` or `src/outcome.js`): a
  star has escaped when, relative to the centre of mass of the other two, it is moving
  away, its energy is positive, and it is farther than 5× the pair's separation; the
  pair must be bound. Then the panel shows: which star escaped, at what time, its
  escape speed, and the binary's semi-major axis and eccentricity (from
  `orbitalElements`).
- Session tally: "the lightest star escaped in 7 of 10 runs" — the known statistical
  tendency (the lightest usually leaves), visible by re-rolling. In memory only.
- **Tests:** the Pythagorean problem is detected as Mass 3 escaping with 4 and 5 bound;
  synthetic cases for bound triples (no false escape) and a fly-by; same seed → same
  bodies.

## Implementation notes

- **5c:** the closure test ends on a fractional step (a period isn't a whole number of
  steps); measured misses 0.01–0.32 (scale 100), bound tightened to 1. Dropped
  Butterfly IV, Yarn, Yin-yang II (a, b): misses of 4–1700 that don't change with
  integrator accuracy (η 0.003 vs 0.001), so the 5-digit published values are too
  coarse for those unstable orbits. Li–Liao: no exact source in hand, left out.
- **5b:** changes to the fit as planned. (1) λ is the average growth rate across the
  window, ln(r_end/r_start)/(t_end − t_start), not the least-squares slope: the
  Pythagorean gap grows in bursts at close encounters, and the slope through a burst
  depended on the time speed (1.5 s at 1×, 1.1 s at 10×; review finding). The end-to-end
  rate gives 0.54–0.58 s at either. The least-squares fits are kept to choose
  exponential vs power law (their residuals are the "fit quality"; no R² is shown).
  (2) "Regular" is decided by a power-law fit over the whole run once it's 20× longer
  than the 0.5 s transient, and only if a power law fits better than an exponential:
  regular orbits grow too slowly (~1 decade a minute) to cross the window. (3) A
  "saturated" verdict for copies that fully parted without a clean exponential phase,
  and a closed chaotic verdict is kept (no flip-flopping). Measured (1×): Pythagorean
  0.54 s, Lagrange 0.88 s, Goggles 1.9 s, Butterfly I ~7 s (regular for its first ~35 s);
  figure-eight, Moth I and the Solar System regular (t^1.0). 2 significant figures shown.
- **5a:** the plan's "Horseshoe orbit" scenario became **Lagrange points** (Three
  bodies group), because the Trojans are particles and can't be selected: a 5000 sun,
  a planet of 10 (μ ≈ 0.002) at 200, and two 0.01 bodies on circular orbits. Found by
  simulation: with μ = 0.01 a body 1–4% inside the orbit passes the planet or is
  flung out; with μ = 0.002, 2% inside gives a horseshoe turning 15°–21° from the
  planet (cycle ~6000 steps, so the scenario opens at 4×), and starting 90° ahead a
  tadpole librating 39°–90°. The landscape's colour runs from Φ_eff(L1) (dim) to the
  hilltops (bright); contours at the L1–L3 levels are brighter. The forbidden region
  is hatched by compositing a hatch pattern into a smoothed cell mask; it costs
  nothing measurable (60 fps at DPR 2). The landscape is shown only while all other
  bodies weigh < 1% of the pair (otherwise the ordinary potential, with a note), and a
  note flags a non-circular pair (|Ω_now/Ω − 1| > 5%). Tadpoles aren't confined by
  their Jacobi constant (only the hilltops are forbidden to them), horseshoes are
  (the whole banana) — visible when switching selection.
- **5d:** as planned, with measured choices. Stars start on a roughly even triangle
  (shortest side ≥ half the longest, longest ≥ 0.8 × the 150 px radius): with any
  three points, many triples nearly collided on the first infall and ejected a star
  within 0.3 s (real physics, energy conserved to 1e-5, but over before you see it).
  That made them rarer, not gone: 17 of seeds 1–100 still end within 1.5 s in a single
  near-collision (e ≈ 0.99 binaries); the caption says so.
  The escape test uses 10 binary semi-major axes rather than 5 separations (a
  separation can be tiny at pericentre). Over seeds 1–100: 96 broke up within 2
  minutes, median 9.3 s; the lightest escaped in 78 (81%). Picking the scenario from
  the menu draws a fresh random seed; the tally counts each seed once, and skips runs
  changed by hand. The code went in `src/triple.js` (not chaos.js), and the binary's
  eccentricity is computed directly from the pair rather than via `orbitalElements`,
  whose primary could be the wrong partner. Review fixes: outcome text for a run that's
  no longer three stars, for a link opened after the break-up ("had broken free by"),
  "clear of the other two" (detection lags the ejection), speed stated as relative to
  the pair, "e > 0.99" rather than a rounded 1.00, and letter shortcuts ignored while
  the scenario menu has focus.

## Not in scope

Video export; Li–Liao orbits unless sourced exactly; unequal-mass periodic orbits; 3D.

// Entry point: owns the simulation state and the animation loop, wires UI to it.
import { Clock } from './clock.js';
import { SIM } from './config.js';
import {
    Body, Vector, centreOfMass, cloneBodies, computeAccelerations, orbitalElements, radiusFor, step, totalAngularMomentum,
    totalEnergy, totalMomentum,
} from './physics.js';
import { createBodies, makeThrownBody } from './presets.js';
import { SCENARIOS, buildScenario } from './scenarios.js';
import { placeAt } from './camera.js';
import { MAX_SHARED_BODIES, decodeShare, encodeShare, packBodies } from './share.js';
import { predictPath } from './predict.js';
import { Particles, sprayDebris } from './particles.js';
import { drawFrame } from './render.js';
import { bodyColor } from './star-render.js';
import { clearAllTrails, clearTrail, recordTrails } from './trails.js';
import { clearEffects, detectMerges } from './effects.js';
import { createSky } from './sky.js';
import {
    attachCanvasControls, attachHudSelect, attachInspector, attachKeyboard, buildPlanetControls, elements,
    readDisplayOptions, readFrame, readGhost, readRelativistic, readSettings, readThrowKind, readTidal,
    readTimeSpeed, setLensingSupported, setTimeSpeed, applyCustomSettings, applyDisplay, readShareDisplay, showNotice, showChaos, showDiagnostics, showFrameHint, showOutcome, showDirection, showFrame, showHud, showInspector, showPaused,
    showScenario, showThrowMode, showTime,
} from './ui.js';
import { ChaosLog, lyapunovFit } from './chaos.js';
import { tripleOutcome } from './triple.js';

const canvas = document.getElementById('simulation');
const ctx = canvas.getContext('2d');
const skyCanvas = document.getElementById('sky');
const sky = createSky(skyCanvas); // null without WebGL2: the 2D starfield is used instead
setLensingSupported(Boolean(sky));

const READOUTS_EVERY = 10; // frames between HUD/diagnostics updates (DOM writes are slow)

const state = {
    bodies: [],
    particles: new Particles(), // massless: debris, shredded planets
    // angle and pivot are only non-zero in the rotating frame (see camera.js).
    camera: { x: 0, y: 0, zoom: 1, angle: 0, pivot: { x: 0, y: 0 } },
    scenario: 'custom',
    frame: null,     // rotating frame: { a, b, omega, t0 } (the pair it turns with), or null
    ghost: null,     // sensitivity ghost: { bodies, history, particles, size, t0, log }, or null
    seed: 1,         // random scenarios' seed (see triple.js); re-rolled by "New random triple"
    outcome: null,   // how the random triple ended: tripleOutcome() plus { time, lightest, fromLink }, or null
    edited: false,   // the run was changed by hand since its reset (dragged, edited, thrown into, deleted from)
    fromLink: false, // the run was opened from a share link and hasn't been checked for an outcome yet
    hills: null,     // the Lagrange landscape last drawn ({ points, jacobi, forbidden } or { reason }), or null
    isPaused: false,
    dragging: null,  // body being dragged (while paused)
    selected: null,  // body shown in the inspector
    following: null, // body the camera keeps centred
    stepRequested: false,
    throwMode: false,
    aim: null,       // { body, points, end } while aiming a throw: the would-be body and its predicted path
    // Substep count of each forwards step, newest last. Reverse playback replays them
    // so it retraces the path exactly (see step() in physics.js). Anything that
    // changes the state by hand (reset, drag, edit, delete, merge) clears it.
    substepHistory: [],
    lastSubsteps: 1,
    baseline: { energy: 0, angular: 0 }, // conserved quantities to measure drift against
    params: SIM, // SIM plus the run's settings (relativistic mode, a scenario's overrides)
};

const clock = new Clock(SIM);

// Canvas size in CSS pixels, plus the device pixel ratio for sharp drawing.
const view = { width: 0, height: 0, dpr: 1 };

// The canvas fills its CSS box; its backing store is sized in device pixels.
// The camera shifts by half the size change so the view stays centred.
function resize() {
    const { width, height } = canvas.getBoundingClientRect();
    state.camera.x += (width - view.width) / 2;
    state.camera.y += (height - view.height) / 2;
    view.width = width;
    view.height = height;
    view.dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * view.dpr);
    canvas.height = Math.round(height * view.dpr);
    sky?.resize(view);
}

const MAX_HISTORY = 1_000_000; // steps (~28 min at 10×); older ones are dropped

// Drift is measured from here. Reset, merges and drags all change the true energy,
// so they re-take the baseline; what remains is integrator error. They also break
// exact reversibility, so the substep history goes too.
function takeBaseline() {
    state.substepHistory = [];
    state.baseline = {
        energy: totalEnergy(state.bodies, state.params),
        angular: totalAngularMomentum(state.bodies),
    };
}

// Relativistic mode changes both the forces and the circular-orbit launch speeds,
// so toggling it restarts the run like any other initial condition.
// Selection and follow survive a reset by name (sliders reset the run constantly).
// shared: bodies and time from a share link, used instead of building the scene.
function reset(shared = null) {
    const byName = (body) => (body ? state.bodies.find((b) => b.name === body.name) ?? null : null);
    const previousSelected = state.selected;
    let previousFollowing = state.following;
    state.particles.clear();
    if (shared) {
        state.params = state.scenario === 'custom'
            ? { ...SIM, relativistic: readRelativistic() }
            : { ...SIM, relativistic: false, ...(SCENARIOS[state.scenario].params ?? {}) };
        state.bodies = shared.bodies.map((e) => {
            const b = new Body(e.mass, new Vector(e.x, e.y), new Vector(e.vx, e.vy), e.color, e.isBlackHole);
            b.radius = radiusFor(e.mass, e.isBlackHole, state.params);
            b.name = e.name;
            b.isStar = e.isStar;
            if (e.planetIndex !== undefined) b.planetIndex = e.planetIndex;
            return b;
        });
        previousFollowing = shared.follow ? { name: shared.follow } : null;
    } else if (state.scenario === 'custom') {
        state.params = { ...SIM, relativistic: readRelativistic() };
        state.bodies = createBodies(readSettings(), state.params);
    } else {
        const built = buildScenario(state.scenario, { ...SIM, relativistic: false }, state.seed);
        state.params = built.params;
        state.bodies = built.bodies;
        for (const p of built.particles) state.particles.add(p.x, p.y, p.vx, p.vy, p.color);
        const s = SCENARIOS[state.scenario];
        if (s.follow) previousFollowing = { name: s.follow };
    }
    computeAccelerations(state.bodies, state.params); // so arrows show before the first step
    debrisSeed = 0; // the same run sprays the same debris
    state.outcome = null;
    state.edited = false;
    state.fromLink = Boolean(shared);
    clock.reset();
    if (shared) clock.time = shared.time;
    showDirection(false);
    clearAllTrails();
    clearEffects();
    takeBaseline();
    state.selected = byName(previousSelected);
    state.following = byName(previousFollowing);
    setFrame(readFrame());
    seedGhost();
    updateReadouts();
}

// --- Share links ---

// Everything a link needs to reproduce the current setup (format in share.js).
// Particle scenarios are shared from their start: their particles aren't stored.
function snapshot() {
    const s = state.scenario;
    const out = {
        s,
        t: clock.time,
        d: readShareDisplay(),
        cam: [state.camera.x - view.width / 2, state.camera.y - view.height / 2, state.camera.zoom],
        f: state.following?.name ?? null,
        p: state.isPaused,
    };
    if (s === 'custom') out.c = { ...readSettings(), relativistic: elements.relativistic.checked };
    else if (SCENARIOS[s].random) out.r = state.seed;
    if (s === 'custom' || !SCENARIOS[s].particles) out.b = packBodies(state.bodies);
    else out.t = 0;
    return out;
}

async function copyShareLink() {
    if (state.bodies.length > MAX_SHARED_BODIES) {
        showNotice(`Too many bodies to share (${state.bodies.length}; the limit is ${MAX_SHARED_BODIES}).`);
        return;
    }
    const url = `${location.origin}${location.pathname}#s=${encodeShare(snapshot())}`;
    history.replaceState(null, '', url); // the address bar holds the link too
    let note = 'It reproduces this exact moment.';
    if (state.scenario !== 'custom' && SCENARIOS[state.scenario].particles) {
        note = 'It opens this scenario from the start (its particles aren\'t stored).';
    } else if (state.particles.count) {
        note = 'It reproduces the bodies exactly; debris particles aren\'t stored.';
    }
    try {
        await navigator.clipboard.writeText(url);
        showNotice(`Link copied. ${note}`);
    } catch {
        showNotice(`Copy failed: the link is in the address bar. ${note}`);
    }
}

// Applies a share link from the URL hash, if there is one. Returns whether it did.
// atStartup: a bad link then means the default scene is shown instead; later (a link
// pasted into this tab) the current scene simply carries on.
function loadShareFromHash(atStartup = false) {
    const match = location.hash.match(/^#s=(.+)$/);
    if (!match) return false;
    let snap;
    try {
        snap = decodeShare(match[1]);
    } catch (err) {
        showNotice(`That link couldn't be read (${err.message})${atStartup ? ', so the default scene is shown' : ''}.`);
        return false;
    }
    applyDisplay(snap.d);
    if (snap.c) applyCustomSettings(snap.c, planetHandlers);
    state.scenario = snap.s;
    if (snap.r !== undefined) state.seed = snap.r;
    showScenario(snap.s);
    state.selected = null;
    state.following = null;
    state.camera.angle = 0;
    state.camera.zoom = snap.cam[2];
    state.camera.x = view.width / 2 + snap.cam[0];
    state.camera.y = view.height / 2 + snap.cam[1];
    reset(snap.b ? { bodies: snap.b, time: snap.t, follow: snap.f } : null);
    if (!snap.b && snap.f) state.following = state.bodies.find((b) => b.name === snap.f) ?? null;
    if (state.isPaused !== snap.p) togglePause();
    return true;
}

// --- Scenarios ---

// Picking a scenario builds it, sets its frame and tidal switch, and fits it on screen.
function chooseScenario(id) {
    state.scenario = id;
    showScenario(id);
    if (id !== 'custom') {
        const s = SCENARIOS[id];
        if (s.random) state.seed = randomSeed();
        showFrame(s.frame ?? 'inertial');
        if (s.tidal) elements.tidal.checked = true;
        if (s.potential) elements.overlayPotential.checked = true;
        setTimeSpeed(s.timeSpeed ?? 1);
        // reset() picks bodies back up by name.
        state.selected = s.select ? { name: s.select } : null;
        state.following = null;
        state.camera.zoom = Math.min(view.width, view.height) / (2 * s.extent);
    } else {
        showFrame('inertial');
        // Zoomed out on small screens so the default 200 px orbits fit (1 on desktop).
        state.camera.zoom = Math.min(1, Math.min(view.width, view.height) / 520);
    }
    state.camera.angle = 0;
    state.camera.x = view.width / 2;
    state.camera.y = view.height / 2;
    reset();
}

// A custom setting changed: back to the custom system it describes.
function customChanged() {
    if (state.scenario !== 'custom') {
        state.scenario = 'custom';
        showScenario('custom');
    }
    reset();
}

// --- Random triples ---

const randomSeed = () => Math.floor(Math.random() * 2 ** 31);

// "New random triple": the same scenario with a new seed.
function reroll() {
    if (state.scenario === 'custom' || !SCENARIOS[state.scenario].random) return;
    state.seed = randomSeed();
    reset();
}

// The session's tally of finished triples, counted once per seed.
const tally = { seeds: new Set(), lightest: 0 };

// Watches a random triple for its break-up (see triple.js), and describes it. Runs
// changed by hand aren't counted in the tally.
function updateOutcome() {
    if (state.scenario === 'custom' || !SCENARIOS[state.scenario].random) return;
    // Run backwards to before the escape: it hasn't happened (yet).
    if (state.outcome && clock.time < state.outcome.time) state.outcome = null;
    // A link opened after the break-up: it happened before the link's moment, not at it.
    const fromLink = state.fromLink;
    state.fromLink = false;
    if (!state.outcome) {
        const o = tripleOutcome(state.bodies, state.params.G);
        if (o) {
            const lightest = o.pair.every((b) => o.escaper.mass < b.mass);
            state.outcome = { ...o, lightest, fromLink, time: clock.time };
            if (!state.edited && !tally.seeds.has(state.seed)) {
                tally.seeds.add(state.seed);
                if (lightest) tally.lightest++;
            }
        }
    }
    const runs = tally.seeds.size;
    const count = (runs ? ` This session, the lightest star escaped in ${tally.lightest} of ${runs} triple${runs === 1 ? '' : 's'}.` : '')
        + (state.edited ? ' (This run was changed by hand, so it isn\'t counted.)' : '');
    const o = state.outcome;
    if (!o) {
        showOutcome(state.bodies.length === 3
            ? `No escape yet: the three are still tangled.${count}`
            : `Not three stars any more, so there's no break-up to watch.${count}`);
        return;
    }
    const mass = (b) => b.mass.toLocaleString('en');
    const [a, b] = o.pair;
    // The time is when the escaper was clearly gone (10 binary sizes away), which can be
    // a few seconds after the close pass that threw it out.
    const when = `${o.fromLink ? 'had broken free by' : 'was clear of the other two after'} ${(o.time / SIM.stepsPerSecond).toFixed(1)} s at 1×`;
    const e = o.eccentricity > 0.99 ? 'e > 0.99' : `e = ${o.eccentricity.toFixed(2)}`;
    showOutcome(`${o.escaper.name} (mass ${mass(o.escaper)})${o.lightest ? ', the lightest,' : ''} ${when}, `
        + `heading out at ${o.speed.toFixed(2)} px/step relative to them. `
        + `${a.name} (${mass(a)}) and ${b.name} (${mass(b)}) remain a binary: a = ${o.semiMajor.toFixed(1)} px, ${e}.${count}`);
}

// --- Rotating frame ---

// Rotating: the view turns at the angular speed of the two heaviest bodies (measured
// now), about their barycentre, so they hold still on screen. Inertial: no rotation.
function setFrame(mode) {
    state.frame = null;
    state.camera.angle = 0;
    if (mode !== 'rotating') return;
    const [a, b] = [...state.bodies].sort((p, q) => q.mass - p.mass);
    if (!b) { showFrame('inertial'); return; }
    const rx = b.position.x - a.position.x;
    const ry = b.position.y - a.position.y;
    const vx = b.velocity.x - a.velocity.x;
    const vy = b.velocity.y - a.velocity.y;
    // Ω = (r × v) / |r|², the pair's current angular speed (signed).
    state.frame = { a, b, omega: (rx * vy - ry * vx) / (rx * rx + ry * ry), t0: clock.time };
    updateFrame();
}

// Each frame: the pivot follows the pair's barycentre, and the angle grows as Ω·t.
function updateFrame() {
    const f = state.frame;
    if (!f) return;
    if (!state.bodies.includes(f.a) || !state.bodies.includes(f.b)) {
        // The pair merged (or one was deleted): nothing left to turn with.
        showFrame('inertial');
        setFrame('inertial');
        return;
    }
    state.camera.pivot = centreOfMass([f.a, f.b]).position;
    state.camera.angle = f.omega * (clock.time - f.t0);
}

const frameInfo = () => (state.frame
    ? { omega: state.frame.omega, pivot: state.camera.pivot, time: clock.time, pair: [state.frame.a, state.frame.b] }
    : null);

// The note under the Frame control: what the Potential overlay shows in the rotating
// frame (the Lagrange landscape, see overlays.js), and its limits.
function frameHint(options) {
    const f = state.frame;
    if (!f) return null;
    if (!options.overlays.potential) return 'Turn on the Potential overlay to see the Lagrange points.';
    const pair = `${f.a.name ?? 'the heaviest body'} and ${f.b.name ?? 'the next'}`;
    if (state.hills?.reason === 'heavy') {
        return `The other bodies are too heavy for the Lagrange picture (it needs them under 1% of the mass of ${pair}), so this is the ordinary potential.`;
    }
    if (!state.hills?.points) {
        return `${pair} aren't orbiting each other in a way that has Lagrange points (not turning, or the lighter is smaller than the softening length), so this is the ordinary potential.`;
    }
    let text = `The effective potential of ${pair}: gravity plus the frame's spin. L1–L5 are its balance points; the hills round L4 and L5 are where Trojans gather.`;
    const s = state.selected;
    if (s && s !== f.a && s !== f.b) {
        text += state.hills.forbidden
            ? ` Hatched: where ${s.name} can never go (its Jacobi constant forbids it).`
            : ` ${s.name} has enough energy to go anywhere.`;
    } else {
        text += ' Select a light body to see where it can never go.';
    }
    // Exact only for a circular pair: compare its angular speed now with the frame's.
    const rx = f.b.position.x - f.a.position.x;
    const ry = f.b.position.y - f.a.position.y;
    const omegaNow = (rx * (f.b.velocity.y - f.a.velocity.y) - ry * (f.b.velocity.x - f.a.velocity.x)) / (rx * rx + ry * ry);
    if (Math.abs(omegaNow / f.omega - 1) > 0.05) text += ' Their orbit isn\'t circular, so the landscape shifts as they move: approximate.';
    return text;
}

// --- Sensitivity ghost ---

// A copy of the system with the first body nudged by a millionth of the system's size.
// Re-seeded whenever the real system is changed by hand; merges don't re-seed it (the
// ghost has its own merges, and may not have merged yet).
function seedGhost() {
    if (!readGhost() || !state.bodies.length) { state.ghost = null; return; }
    const bodies = [...cloneBodies(state.bodies).values()];
    const com = centreOfMass(bodies).position;
    const size = Math.max(...bodies.map((b) => b.position.subtract(com).magnitude), 1);
    bodies[0].position = bodies[0].position.add(new Vector(size * 1e-6, 0));
    computeAccelerations(bodies, state.params);
    const scratch = new Particles(); // only so tidal disruption happens in the ghost too
    // size and t0 scale the chaos meter's samples: the gap over the system's size,
    // against the time since seeding.
    state.ghost = { bodies, history: [], particles: scratch, size, t0: clock.time, log: new ChaosLog() };
}

function stepGhost(params) {
    const g = state.ghost;
    if (!g) return;
    g.particles.tidal = state.particles.tidal;
    const result = step(g.bodies, params, params.dt < 0 ? g.history.pop() : undefined, g.particles);
    if (params.dt > 0) {
        g.history.push(result.substeps);
        if (g.history.length > MAX_HISTORY) g.history.splice(0, MAX_HISTORY / 2);
    }
    g.particles.count = 0;
    g.bodies = result.bodies;
}

// The largest distance between a body and its ghost (matched by name).
function ghostSeparation() {
    if (!state.ghost) return null;
    let worst = 0;
    for (const g of state.ghost.bodies) {
        const b = state.bodies.find((x) => x.name === g.name);
        if (b) worst = Math.max(worst, b.position.subtract(g.position).magnitude);
    }
    return worst;
}

// Adds this frame's gap to the chaos meter. Running backwards drops the samples from
// after the current time.
function recordChaos() {
    const g = state.ghost;
    if (!g) return;
    const elapsed = clock.time - g.t0;
    g.log.trim(elapsed);
    if (elapsed > 0) g.log.add(elapsed, ghostSeparation() / g.size); // not before the seeding
}

// --- Time controls ---

function reverse() {
    clock.direction = -clock.direction;
    // Old points run the other way in time; joining them to new ones would draw a
    // spike, so trails restart.
    clearAllTrails();
    showDirection(clock.direction < 0);
}

// Runs exactly one step (in the current direction) and leaves the run paused.
function stepOnce() {
    if (!state.isPaused) togglePause();
    state.stepRequested = true;
}

// Runs `steps` steps ending at clock.time (which already includes them).
// If a frame's steps take longer than FRAME_BUDGET_MS (a heavy scene at high speed),
// the rest are dropped and the clock is wound back to match, so the page slows down
// instead of freezing.
const FRAME_BUDGET_MS = 50;
function runSteps(steps) {
    const dt = state.params.dt * clock.direction;
    const params = { ...state.params, dt };
    const frameStart = clock.time - steps * dt;
    const started = performance.now();
    for (let i = 0; i < steps; i++) {
        if (i > 0 && performance.now() - started > FRAME_BUDGET_MS) {
            clock.time = frameStart + i * dt;
            clock.accumulator = 0;
            break;
        }
        recordTrails(state.bodies, frameStart + i * dt);
        if (state.ghost) {
            recordTrails(state.ghost.bodies, frameStart + i * dt);
            stepGhost(params);
        }
        // Masses before the step, so merges (a survivor gaining mass) can be found.
        const before = state.bodies.map((body) => ({ body, mass: body.mass }));
        const history = state.substepHistory;
        const result = step(state.bodies, params, dt < 0 ? history.pop() : undefined, state.particles);
        if (dt > 0) {
            history.push(result.substeps);
            if (history.length > MAX_HISTORY) history.splice(0, MAX_HISTORY / 2);
        }
        state.bodies = result.bodies;
        state.lastSubsteps = result.substeps;
        if (state.bodies.length !== before.length) {
            // Shredded planets are gone, not merged: they take the selection with them.
            const shredded = new Set(state.particles.takeDisrupted().map((d) => d.body));
            if (shredded.has(state.selected)) state.selected = null;
            if (shredded.has(state.following)) state.following = null;
            const merges = detectMerges(before.filter(({ body }) => !shredded.has(body)), state.bodies);
            for (const { absorber, body } of merges) {
                sprayDebris(state.particles, absorber, body, state.params, ++debrisSeed, bodyColor(body));
            }
            takeBaseline();
            state.selected = successor(state.selected);
            state.following = successor(state.following);
        }
    }
}

let debrisSeed = 0; // varies each merge's spray

// A merged-away body is replaced by the survivor that absorbed it (the nearest one),
// so the inspector and follow camera stay on the merged body.
function successor(body) {
    if (!body || state.bodies.includes(body)) return body;
    let best = null;
    let bestDist = Infinity;
    for (const b of state.bodies) {
        const d = b.position.subtract(body.position).magnitude;
        if (d < bestDist) { bestDist = d; best = b; }
    }
    return best;
}

// --- Throwing (slingshot) ---

function toggleThrowMode() {
    state.throwMode = !state.throwMode;
    showThrowMode(state.throwMode);
}

// Called while aiming (null cancels). The predicted path is recomputed every frame in
// animate(), since the rest of the system keeps moving while you aim.
function setAim(aim) {
    if (!aim) { state.aim = null; return; }
    if (state.aim) {
        state.aim.body.position = aim.position;
        state.aim.body.velocity = aim.velocity;
    } else {
        const body = makeThrownBody(readThrowKind(), aim.position, aim.velocity, state.bodies, throwCount);
        state.aim = { body, points: [], end: 'steps' };
    }
}

let throwCount = 0; // for cycling thrown bodies' colours

function throwBody() {
    if (!state.aim) return; // cancelled (e.g. Escape) while aiming
    throwCount++;
    state.edited = true;
    const body = state.aim.body;
    state.aim = null;
    if (state.frame) {
        // The drag set the velocity relative to the rotating frame: add the frame's own
        // motion at that point (Ω × r) to get the real one.
        const r = body.position.subtract(state.camera.pivot);
        body.velocity = body.velocity.add(new Vector(-state.frame.omega * r.y, state.frame.omega * r.x));
    }
    state.bodies = [...state.bodies, body];
    computeAccelerations(state.bodies, state.params);
    takeBaseline();
    seedGhost();
    updateReadouts();
}

function predictAim() {
    const params = { ...state.params, dt: state.params.dt * clock.direction };
    // In the rotating frame, the preview starts from the velocity the throw will have.
    const thrown = state.aim.body;
    let saved = null;
    if (state.frame) {
        saved = thrown.velocity;
        const r = thrown.position.subtract(state.camera.pivot);
        thrown.velocity = saved.add(new Vector(-state.frame.omega * r.y, state.frame.omega * r.x));
    }
    Object.assign(state.aim, predictPath(state.bodies, thrown, params, { tidal: state.particles.tidal }));
    if (saved) thrown.velocity = saved;
    for (const p of state.aim.points) p.t += clock.time; // offsets → absolute times
}

// --- Selection, inspector, follow ---

function select(body) {
    state.selected = body;
    updateReadouts();
}

function toggleFollow() {
    if (!state.selected) return;
    state.following = state.following === state.selected ? null : state.selected;
    updateReadouts();
}

// Editing a body changes the system's energy, so the baseline is re-taken.
function editSelected({ mass, speed, heading }) {
    const body = state.selected;
    if (!body) return;
    state.edited = true;
    if (mass !== undefined && mass > 0) {
        body.mass = mass;
        body.radius = radiusFor(mass, body.isBlackHole, state.params);
    }
    if ((speed !== undefined && speed >= 0) || heading !== undefined) {
        const v = body.velocity;
        const s = speed ?? v.magnitude;
        const h = heading !== undefined ? (heading * Math.PI) / 180 : Math.atan2(v.y, v.x);
        body.velocity = new Vector(s * Math.cos(h), s * Math.sin(h));
    }
    computeAccelerations(state.bodies, state.params);
    takeBaseline();
    seedGhost();
    updateReadouts();
}

function deleteSelected() {
    const body = state.selected;
    if (!body) return;
    state.edited = true;
    state.bodies = state.bodies.filter((b) => b !== body);
    if (state.following === body) state.following = null;
    state.selected = null;
    clearTrail(body);
    computeAccelerations(state.bodies, state.params);
    takeBaseline();
    seedGhost();
    updateReadouts();
}

function recolorPlanet(planetIndex, color) {
    for (const body of state.bodies) {
        if (body.planetIndex === planetIndex && !body.isBlackHole) body.color = color;
    }
}

function togglePause() {
    state.isPaused = !state.isPaused;
    showPaused(state.isPaused);
}

function updateReadouts() {
    showHud(state.bodies, state.selected);
    showInspector(state.selected,
        state.selected ? orbitalElements(state.selected, state.bodies, state.params) : null,
        Boolean(state.following && state.following === state.selected));
    showTime(clock.time);
    showDiagnostics({
        substeps: state.lastSubsteps,
        energy: totalEnergy(state.bodies, state.params),
        energy0: state.baseline.energy,
        momentum: totalMomentum(state.bodies).magnitude,
        angular: totalAngularMomentum(state.bodies),
        angular0: state.baseline.angular,
        particles: state.particles.count,
        ghost: ghostSeparation(),
    });
    showChaos(state.ghost?.log ?? null, state.ghost ? lyapunovFit(state.ghost.log) : null);
}

let lastTime = null;
let frame = 0;
function animate(now) {
    const elapsed = lastTime === null ? 0 : (now - lastTime) / 1000;
    lastTime = now;
    const options = readDisplayOptions();
    clock.speed = readTimeSpeed();
    state.particles.tidal = readTidal(); // takes effect at once, without a restart

    if (state.isPaused) {
        if (state.stepRequested) {
            state.stepRequested = false;
            runSteps(clock.single());
            updateReadouts();
        }
        // Keep accelerations current while paused (dragging moves bodies), so the
        // acceleration arrows stay right. step() recomputes them anyway when running.
        computeAccelerations(state.bodies, state.params);
    } else {
        // clock.time already includes this frame's steps; each is recorded at its own time.
        runSteps(clock.advance(elapsed));
    }
    recordChaos();
    updateFrame();
    if (state.aim) predictAim();
    // Not while dragging: the drag places the body under the pointer using the camera,
    // so re-centring on it each frame would make it run away from the pointer.
    if (state.following && !state.dragging) {
        placeAt(state.camera, state.following.position.x, state.following.position.y, view.width / 2, view.height / 2);
    }
    const skyBelow = Boolean(sky?.usable() && options.starfield && options.lensing);
    if (skyBelow) sky.draw(state.bodies, state.camera, view);
    skyCanvas.style.visibility = skyBelow ? 'visible' : 'hidden';
    state.hills = drawFrame(ctx, {
        bodies: state.bodies,
        particles: state.particles,
        camera: state.camera,
        time: clock.time,
        params: state.params,
        skyBelow,
        selected: state.selected,
        aim: state.aim,
        frame: frameInfo(),
        ghost: state.ghost?.bodies ?? null,
    }, options, view).hills;
    if (frame++ % READOUTS_EVERY === 0) {
        updateReadouts();
        showFrameHint(frameHint(options));
        updateOutcome();
    }
    requestAnimationFrame(animate);
}

const planetHandlers = { onReset: customChanged, onColor: recolorPlanet };

// ResizeObserver misses a DPR-only change (moving to another monitor), so watch that too.
function watchPixelRatio() {
    matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`)
        .addEventListener('change', () => { resize(); watchPixelRatio(); }, { once: true });
}

new ResizeObserver(resize).observe(canvas);
resize();
watchPixelRatio();
attachCanvasControls(canvas, state, {
    onSelect: select,
    onBodyPicked: clearTrail,
    onBodyDropped: () => { state.edited = true; takeBaseline(); seedGhost(); },
    onPan: () => {
        if (state.following) { state.following = null; updateReadouts(); }
    },
    onAim: setAim,
    onThrow: throwBody,
});
attachHudSelect(select);
attachInspector({ onEdit: editSelected, onClose: () => select(null), onFollow: toggleFollow, onDelete: deleteSelected });

// Suns, planet count, black holes and relativistic mode set initial conditions,
// so they restart the run.
// Display options (starfield, trails) and time speed are read each frame and don't.
// Changing one while a scenario runs switches back to Custom.
elements.suns.addEventListener('change', customChanged);
elements.numPlanets.addEventListener('change', () => {
    buildPlanetControls(planetHandlers);
    customChanged();
});
elements.blackHole.addEventListener('change', customChanged);
elements.relativistic.addEventListener('change', customChanged);
elements.scenario.addEventListener('change', () => chooseScenario(elements.scenario.value));
elements.frame.addEventListener('change', () => setFrame(readFrame()));
elements.ghost.addEventListener('change', seedGhost);
elements.pause.addEventListener('click', togglePause);
elements.reset.addEventListener('click', reset);
elements.direction.addEventListener('click', reverse);
elements.stepOnce.addEventListener('click', stepOnce);
elements.throw.addEventListener('click', toggleThrowMode);
attachKeyboard({
    onTogglePause: togglePause,
    onReset: reset,
    onStep: stepOnce,
    onReverse: reverse,
    onFollow: toggleFollow,
    // Escape backs out one level: a throw being aimed, then throw mode, then the selection.
    onEscape: () => {
        if (state.aim) state.aim = null;
        else if (state.throwMode) toggleThrowMode();
        else select(null);
    },
    onThrowMode: toggleThrowMode,
    onShare: copyShareLink,
    onReroll: reroll,
});
elements.reroll.addEventListener('click', reroll);
elements.share.addEventListener('click', copyShareLink);

buildPlanetControls(planetHandlers);
if (!loadShareFromHash(true)) chooseScenario('custom');
// A link pasted into this tab changes only the hash, which doesn't reload the page.
// (Our own replaceState when copying doesn't fire this.)
window.addEventListener('hashchange', () => loadShareFromHash(false));
requestAnimationFrame(animate);

// Entry point: owns the simulation state and the animation loop, wires UI to it.
import { Clock } from './clock.js';
import { SIM } from './config.js';
import {
    Vector, computeAccelerations, orbitalElements, radiusFor, step, totalAngularMomentum, totalEnergy, totalMomentum,
} from './physics.js';
import { createBodies, makeThrownBody } from './presets.js';
import { predictPath } from './predict.js';
import { Particles, sprayDebris } from './particles.js';
import { drawFrame } from './render.js';
import { bodyColor } from './star-render.js';
import { clearAllTrails, clearTrail, recordTrails } from './trails.js';
import { clearEffects, detectMerges } from './effects.js';
import { createSky } from './sky.js';
import {
    attachCanvasControls, attachHudSelect, attachInspector, attachKeyboard, buildPlanetControls, elements,
    readDisplayOptions, readRelativistic, readSettings, readThrowKind, readTidal, readTimeSpeed, setLensingSupported,
    showDiagnostics, showDirection, showHud, showInspector, showPaused, showThrowMode, showTime,
} from './ui.js';

const canvas = document.getElementById('simulation');
const ctx = canvas.getContext('2d');
const skyCanvas = document.getElementById('sky');
const sky = createSky(skyCanvas); // null without WebGL2: the 2D starfield is used instead
setLensingSupported(Boolean(sky));

const READOUTS_EVERY = 10; // frames between HUD/diagnostics updates (DOM writes are slow)

const state = {
    bodies: [],
    particles: new Particles(), // massless: debris, shredded planets
    camera: { x: 0, y: 0, zoom: 1 },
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
    params: SIM, // SIM plus the run's relativistic setting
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
function reset() {
    const byName = (body) => (body ? state.bodies.find((b) => b.name === body.name) ?? null : null);
    const previousSelected = state.selected;
    const previousFollowing = state.following;
    state.params = { ...SIM, relativistic: readRelativistic() };
    state.bodies = createBodies(readSettings(), state.params);
    computeAccelerations(state.bodies, state.params); // so arrows show before the first step
    state.particles.clear();
    debrisSeed = 0; // the same run sprays the same debris
    clock.reset();
    showDirection(false);
    clearAllTrails();
    clearEffects();
    takeBaseline();
    state.selected = byName(previousSelected);
    state.following = byName(previousFollowing);
    updateReadouts();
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
function runSteps(steps) {
    const dt = state.params.dt * clock.direction;
    const params = { ...state.params, dt };
    const frameStart = clock.time - steps * dt;
    for (let i = 0; i < steps; i++) {
        recordTrails(state.bodies, frameStart + i * dt);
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
    const body = state.aim.body;
    state.aim = null;
    state.bodies = [...state.bodies, body];
    computeAccelerations(state.bodies, state.params);
    takeBaseline();
    updateReadouts();
}

function predictAim() {
    const params = { ...state.params, dt: state.params.dt * clock.direction };
    Object.assign(state.aim, predictPath(state.bodies, state.aim.body, params, { tidal: state.particles.tidal }));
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
    updateReadouts();
}

function deleteSelected() {
    const body = state.selected;
    if (!body) return;
    state.bodies = state.bodies.filter((b) => b !== body);
    if (state.following === body) state.following = null;
    state.selected = null;
    clearTrail(body);
    computeAccelerations(state.bodies, state.params);
    takeBaseline();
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
    });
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
    if (state.aim) predictAim();
    // Not while dragging: the drag places the body under the pointer using the camera,
    // so re-centring on it each frame would make it run away from the pointer.
    if (state.following && !state.dragging) {
        state.camera.x = view.width / 2 - state.following.position.x * state.camera.zoom;
        state.camera.y = view.height / 2 - state.following.position.y * state.camera.zoom;
    }
    const skyBelow = Boolean(sky?.usable() && options.starfield && options.lensing);
    if (skyBelow) sky.draw(state.bodies, state.camera, view);
    skyCanvas.style.visibility = skyBelow ? 'visible' : 'hidden';
    drawFrame(ctx, {
        bodies: state.bodies,
        particles: state.particles,
        camera: state.camera,
        time: clock.time,
        relativistic: state.params.relativistic,
        skyBelow,
        selected: state.selected,
        aim: state.aim,
    }, options, view);
    if (frame++ % READOUTS_EVERY === 0) updateReadouts();
    requestAnimationFrame(animate);
}

const planetHandlers = { onReset: reset, onColor: recolorPlanet };

// ResizeObserver misses a DPR-only change (moving to another monitor), so watch that too.
function watchPixelRatio() {
    matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`)
        .addEventListener('change', () => { resize(); watchPixelRatio(); }, { once: true });
}

new ResizeObserver(resize).observe(canvas);
resize();
watchPixelRatio();
// Start zoomed out on small screens so the default 200 px orbits fit (zoom 1 on desktop).
state.camera.zoom = Math.min(1, Math.min(view.width, view.height) / 520);
attachCanvasControls(canvas, state, {
    onSelect: select,
    onBodyPicked: clearTrail,
    onBodyDropped: takeBaseline,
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
elements.suns.addEventListener('change', reset);
elements.numPlanets.addEventListener('change', () => {
    buildPlanetControls(planetHandlers);
    reset();
});
elements.blackHole.addEventListener('change', reset);
elements.relativistic.addEventListener('change', reset);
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
});

buildPlanetControls(planetHandlers);
reset();
requestAnimationFrame(animate);

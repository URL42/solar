// Entry point: owns the simulation state and the animation loop, wires UI to it.
import { Clock } from './clock.js';
import { SIM } from './config.js';
import { computeAccelerations, step, totalAngularMomentum, totalEnergy, totalMomentum } from './physics.js';
import { createBodies } from './presets.js';
import { drawFrame } from './render.js';
import { clearTrail, recordTrails } from './trails.js';
import { clearEffects, detectMerges } from './effects.js';
import { createSky } from './sky.js';
import {
    attachCanvasControls, attachKeyboard, buildPlanetControls, elements, readDisplayOptions,
    readRelativistic, readSettings, readTimeSpeed, setLensingSupported, showDiagnostics, showHud, showPaused,
    showTime,
} from './ui.js';

const canvas = document.getElementById('simulation');
const ctx = canvas.getContext('2d');
const skyCanvas = document.getElementById('sky');
const sky = createSky(skyCanvas); // null without WebGL2: the 2D starfield is used instead
setLensingSupported(Boolean(sky));

const READOUTS_EVERY = 10; // frames between HUD/diagnostics updates (DOM writes are slow)

const state = {
    bodies: [],
    camera: { x: 0, y: 0, zoom: 1 },
    isPaused: false,
    selectedBody: null,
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

// Drift is measured from here. Reset, merges and drags all change the true energy,
// so they re-take the baseline; what remains is integrator error.
function takeBaseline() {
    state.baseline = {
        energy: totalEnergy(state.bodies, state.params),
        angular: totalAngularMomentum(state.bodies),
    };
}

// Relativistic mode changes both the forces and the circular-orbit launch speeds,
// so toggling it restarts the run like any other initial condition.
function reset() {
    state.params = { ...SIM, relativistic: readRelativistic() };
    state.bodies = createBodies(readSettings(), state.params);
    computeAccelerations(state.bodies, state.params); // so arrows show before the first step
    clock.reset();
    clearEffects();
    takeBaseline();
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
    showHud(state.bodies);
    showTime(clock.time);
    showDiagnostics({
        substeps: state.lastSubsteps,
        energy: totalEnergy(state.bodies, state.params),
        energy0: state.baseline.energy,
        momentum: totalMomentum(state.bodies).magnitude,
        angular: totalAngularMomentum(state.bodies),
        angular0: state.baseline.angular,
    });
}

let lastTime = null;
let frame = 0;
function animate(now) {
    const elapsed = lastTime === null ? 0 : (now - lastTime) / 1000;
    lastTime = now;
    const options = readDisplayOptions();
    clock.speed = readTimeSpeed();

    if (state.isPaused) {
        // Keep accelerations current while paused (dragging moves bodies), so the
        // acceleration arrows stay right. step() recomputes them anyway when running.
        computeAccelerations(state.bodies, state.params);
    } else {
        const steps = clock.advance(elapsed);
        // clock.time already includes this frame's steps; record each at its own time.
        const frameStart = clock.time - steps * SIM.dt;
        for (let i = 0; i < steps; i++) {
            recordTrails(state.bodies, frameStart + i * SIM.dt);
            // Masses before the step, so merges (a survivor gaining mass) can be found.
            const before = state.bodies.map((body) => ({ body, mass: body.mass }));
            const result = step(state.bodies, state.params);
            state.bodies = result.bodies;
            state.lastSubsteps = result.substeps;
            if (state.bodies.length !== before.length) {
                detectMerges(before, state.bodies);
                takeBaseline();
            }
        }
    }
    const skyBelow = Boolean(sky?.usable() && options.starfield && options.lensing);
    if (skyBelow) sky.draw(state.bodies, state.camera, view);
    skyCanvas.style.visibility = skyBelow ? 'visible' : 'hidden';
    drawFrame(ctx, state.bodies, state.camera, options, view, clock.time, state.params.relativistic, skyBelow);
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
attachCanvasControls(canvas, state, { onBodyPicked: clearTrail, onBodyDropped: takeBaseline });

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
attachKeyboard({ onTogglePause: togglePause, onReset: reset });

buildPlanetControls(planetHandlers);
reset();
requestAnimationFrame(animate);

// Entry point: owns the simulation state and the animation loop, wires UI to it.
import { Clock } from './clock.js';
import { SIM } from './config.js';
import { step, totalAngularMomentum, totalEnergy, totalMomentum } from './physics.js';
import { createBodies } from './presets.js';
import { clearTrail, drawFrame, recordTrails } from './render.js';
import {
    attachCanvasControls, buildPlanetControls, elements, readDisplayOptions, readSettings,
    readRelativistic, readTimeSpeed, showDiagnostics,
} from './ui.js';

const canvas = document.getElementById('simulation');
const ctx = canvas.getContext('2d');

const DIAGNOSTICS_EVERY = 10; // frames between diagnostics updates (DOM writes are slow)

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
    clock.reset();
    takeBaseline();
}

function recolorPlanet(planetIndex, color) {
    for (const body of state.bodies) {
        if (body.planetIndex === planetIndex && !body.isBlackHole) body.color = color;
    }
}

function updateDiagnostics() {
    showDiagnostics({
        time: clock.time,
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

    if (!state.isPaused) {
        const steps = clock.advance(elapsed);
        for (let i = 0; i < steps; i++) {
            recordTrails(state.bodies, options);
            const before = state.bodies.length;
            const result = step(state.bodies, state.params);
            state.bodies = result.bodies;
            state.lastSubsteps = result.substeps;
            if (state.bodies.length !== before) takeBaseline();
        }
    }
    drawFrame(ctx, state.bodies, state.camera, options, view);
    if (frame++ % DIAGNOSTICS_EVERY === 0) updateDiagnostics();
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
attachCanvasControls(canvas, state, { onBodyPicked: clearTrail, onBodyDropped: takeBaseline });

// Suns, planet count, black holes and relativistic mode set initial conditions,
// so they restart the run.
// Display options (tracers) and time speed are read each frame and don't.
elements.suns.addEventListener('change', reset);
elements.numPlanets.addEventListener('input', () => {
    buildPlanetControls(planetHandlers);
    reset();
});
elements.blackHole.addEventListener('change', reset);
elements.relativistic.addEventListener('change', reset);
elements.pause.addEventListener('click', () => {
    state.isPaused = !state.isPaused;
});

buildPlanetControls(planetHandlers);
reset();
requestAnimationFrame(animate);

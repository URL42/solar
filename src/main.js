// Entry point: owns the simulation state and the animation loop, wires UI to it.
import { SIM } from './config.js';
import { step } from './physics.js';
import { createBodies } from './presets.js';
import { clearTrail, drawFrame, recordTrails } from './render.js';
import {
    attachCanvasControls, buildPlanetControls, elements, readDisplayOptions, readSettings,
} from './ui.js';

const canvas = document.getElementById('simulation');
const ctx = canvas.getContext('2d');

const state = {
    bodies: [],
    camera: { x: 0, y: 0, zoom: 1 },
    isPaused: false,
    selectedBody: null,
};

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

function reset() {
    state.bodies = createBodies(readSettings());
}

function recolorPlanet(planetIndex, color) {
    for (const body of state.bodies) {
        if (body.planetIndex === planetIndex && !body.isBlackHole) body.color = color;
    }
}

function animate() {
    const options = readDisplayOptions();
    if (!state.isPaused) {
        recordTrails(state.bodies, options);
        state.bodies = step(state.bodies, SIM);
    }
    drawFrame(ctx, state.bodies, state.camera, options, view);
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
attachCanvasControls(canvas, state, { onBodyPicked: clearTrail });

// Suns, planet count and black holes set initial conditions, so they restart the run.
// Display options (tracers) are read each frame and don't.
elements.suns.addEventListener('change', reset);
elements.numPlanets.addEventListener('input', () => {
    buildPlanetControls(planetHandlers);
    reset();
});
elements.blackHole.addEventListener('change', reset);
elements.pause.addEventListener('click', () => {
    state.isPaused = !state.isPaused;
});

buildPlanetControls(planetHandlers);
reset();
animate();

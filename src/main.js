// Entry point: owns the simulation state and the animation loop, wires UI to it.
import { SIM } from './config.js';
import { step } from './physics.js';
import { createBodies } from './presets.js';
import { drawFrame, recordTrails } from './render.js';
import {
    attachCanvasControls, buildPlanetControls, elements, readDisplayOptions, readSettings,
} from './ui.js';

const canvas = document.getElementById('simulation');
const ctx = canvas.getContext('2d');
canvas.width = 800;
canvas.height = 600;

const state = {
    bodies: [],
    camera: { x: 0, y: 0, zoom: 1 },
    isPaused: false,
    selectedBody: null,
};

function reset() {
    state.bodies = createBodies(readSettings(), { width: canvas.width, height: canvas.height });
}

function animate() {
    const options = readDisplayOptions();
    if (!state.isPaused) {
        recordTrails(state.bodies, options);
        state.bodies = step(state.bodies, SIM);
    }
    drawFrame(ctx, state.bodies, state.camera, options);
    requestAnimationFrame(animate);
}

attachCanvasControls(canvas, state);

elements.suns.addEventListener('change', reset);
elements.numPlanets.addEventListener('input', () => {
    buildPlanetControls(reset);
    reset();
});
// Known bug (Stage 1): display toggles shouldn't restart the simulation.
elements.whiteTracers.addEventListener('change', reset);
elements.horizontalTracers.addEventListener('change', reset);
elements.blackHole.addEventListener('change', reset);
elements.pause.addEventListener('click', () => {
    state.isPaused = !state.isPaused;
});

buildPlanetControls(reset);
reset();
animate();

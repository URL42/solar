// DOM controls: reading settings, building planet controls, mouse/camera input,
// and the diagnostics readout.
import { Vector } from './physics.js';
import { drawnRadius } from './render.js';

const $ = (id) => document.getElementById(id);

export const elements = {
    numPlanets: $('numPlanets'),
    numPlanetsValue: $('numPlanetsValue'),
    planetControls: $('planet-controls'),
    suns: $('bodies'),
    blackHole: $('blackHole'),
    relativistic: $('relativistic'),
    whiteTracers: $('whiteTracers'),
    pause: $('pause'),
    timeSpeed: $('timeSpeed'),
    timeSpeedValue: $('timeSpeedValue'),
    diagnostics: $('diagnostics'),
};

// The time-speed slider is logarithmic: -1..1 maps to 0.1x..10x.
export function readTimeSpeed() {
    return 10 ** parseFloat(elements.timeSpeed.value);
}

elements.timeSpeed.addEventListener('input', () => {
    const speed = readTimeSpeed();
    elements.timeSpeedValue.textContent = `${speed < 1 ? speed.toFixed(2) : speed.toFixed(1)}×`;
});

// Rebuilds the per-planet controls.
// onReset fires when a slider changes (they set initial conditions, so the run restarts);
// onColor(planetIndex, color) fires on colour changes, which only affect drawing.
export function buildPlanetControls({ onReset, onColor }) {
    const numPlanets = parseInt(elements.numPlanets.value);
    elements.numPlanetsValue.textContent = numPlanets;
    elements.planetControls.innerHTML = '';

    for (let i = 1; i <= numPlanets; i++) {
        const group = document.createElement('div');
        group.className = 'planet-control-group';
        group.innerHTML = `
            <h4>Planet ${i}</h4>
            <div class="control-group">
                <label for="planetColor${i}">Color:</label>
                <input type="color" id="planetColor${i}" value="#ffffff">
            </div>
            <div class="control-group">
                <label for="planetMass${i}">Mass:</label>
                <input type="range" id="planetMass${i}" min="1" max="100" value="10" step="1">
                <span id="planetMassValue${i}">10</span> mass units
            </div>
            <div class="control-group">
                <label for="proximity${i}">Proximity:</label>
                <input type="range" id="proximity${i}" min="50" max="400" value="200" step="10">
                <span id="proximityValue${i}">200</span> px
            </div>
            <div class="control-group">
                <label for="shape${i}" title="Launch speed as a multiple of circular-orbit speed: 1 = circle, below 1 = ellipse starting at its far point, above 1 = ellipse starting at its near point, about 1.41 or more = escape">Orbit shape:</label>
                <input type="range" id="shape${i}" min="0.5" max="1.5" value="1" step="0.05">
                <span id="shapeValue${i}">1</span>× circular
            </div>
        `;
        elements.planetControls.appendChild(group);

        $(`planetColor${i}`).addEventListener('input', (e) => onColor(i - 1, e.target.value));
        for (const [sliderId, labelId] of [
            [`planetMass${i}`, `planetMassValue${i}`],
            [`proximity${i}`, `proximityValue${i}`],
            [`shape${i}`, `shapeValue${i}`],
        ]) {
            $(sliderId).addEventListener('input', (e) => {
                $(labelId).textContent = e.target.value;
                onReset();
            });
        }
    }
}

// Relativistic mode only matters with black holes, so it's only on (and enabled) with them.
export function readRelativistic() {
    elements.relativistic.disabled = !elements.blackHole.checked;
    return elements.blackHole.checked && elements.relativistic.checked;
}

export function readSettings() {
    const numPlanets = parseInt(elements.numPlanets.value);
    const planets = [];
    for (let i = 1; i <= numPlanets; i++) {
        planets.push({
            color: $(`planetColor${i}`).value,
            mass: parseFloat($(`planetMass${i}`).value),
            proximity: parseFloat($(`proximity${i}`).value),
            shape: parseFloat($(`shape${i}`).value),
        });
    }
    return {
        numSuns: parseInt(elements.suns.value),
        planets,
        blackHole: elements.blackHole.checked,
    };
}

export function readDisplayOptions() {
    return {
        whiteTracers: elements.whiteTracers.checked,
    };
}

// Relative drift as a %, or the absolute change when the baseline is ~0
// (e.g. momentum in the centre-of-mass frame, or the figure-eight's zero angular momentum).
function drift(now, base) {
    if (Math.abs(base) < 1e-6) return `Δ ${(now - base).toExponential(1)}`;
    return `${(((now - base) / Math.abs(base)) * 100).toExponential(1)}%`;
}

// d: { time, substeps, energy, energy0, momentum, angular, angular0 }
export function showDiagnostics(d) {
    elements.diagnostics.innerHTML = `
        <div>Time: ${Math.round(d.time)} steps · substeps ${d.substeps}</div>
        <div>Energy: ${d.energy.toFixed(1)} <span class="drift">(${drift(d.energy, d.energy0)})</span></div>
        <div>|Momentum|: ${d.momentum.toExponential(1)}</div>
        <div>Ang. momentum: ${d.angular.toFixed(0)} <span class="drift">(${drift(d.angular, d.angular0)})</span></div>
    `;
}

// Pan (drag), zoom (wheel, centred on the cursor), and drag-a-body-while-paused.
// state: { bodies, camera, isPaused, selectedBody }, read live on each event.
// onBodyPicked(body) fires when a body is picked up, so its old trail can be cleared;
// onBodyDropped(body) when it's released, since moving it changed the system's energy.
export function attachCanvasControls(canvas, state, { onBodyPicked, onBodyDropped }) {
    const mouse = { x: 0, y: 0, isDown: false };
    const toWorld = (e) => new Vector(
        (e.offsetX - state.camera.x) / state.camera.zoom,
        (e.offsetY - state.camera.y) / state.camera.zoom,
    );

    canvas.addEventListener('mousedown', (e) => {
        mouse.isDown = true;
        mouse.x = e.offsetX;
        mouse.y = e.offsetY;

        if (state.isPaused) {
            const mousePos = toWorld(e);
            for (const body of state.bodies) {
                if (mousePos.subtract(body.position).magnitude < drawnRadius(body, state.camera.zoom)) {
                    state.selectedBody = body;
                    onBodyPicked(body);
                    mouse.isDown = false; // don't pan the camera
                    return;
                }
            }
        }
    });

    canvas.addEventListener('mouseup', () => {
        mouse.isDown = false;
        if (state.selectedBody) onBodyDropped(state.selectedBody);
        state.selectedBody = null;
    });

    canvas.addEventListener('mousemove', (e) => {
        if (state.selectedBody && state.isPaused) {
            state.selectedBody.position = toWorld(e);
        } else if (mouse.isDown) {
            state.camera.x += e.offsetX - mouse.x;
            state.camera.y += e.offsetY - mouse.y;
            mouse.x = e.offsetX;
            mouse.y = e.offsetY;
        }
    });

    canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        // Scale the camera offset about the cursor so the point under it stays put.
        const factor = e.deltaY > 0 ? 0.9 : 1.1;
        state.camera.x = e.offsetX - (e.offsetX - state.camera.x) * factor;
        state.camera.y = e.offsetY - (e.offsetY - state.camera.y) * factor;
        state.camera.zoom *= factor;
    });
}

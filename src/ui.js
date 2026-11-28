// DOM controls: reading settings, building planet controls, mouse/camera input.
import { Vector } from './physics.js';

const $ = (id) => document.getElementById(id);

export const elements = {
    numPlanets: $('numPlanets'),
    numPlanetsValue: $('numPlanetsValue'),
    planetControls: $('planet-controls'),
    suns: $('bodies'),
    blackHole: $('blackHole'),
    whiteTracers: $('whiteTracers'),
    horizontalTracers: $('horizontalTracers'),
    pause: $('pause'),
};

// Rebuilds the per-planet controls; onChange fires whenever any of them changes.
export function buildPlanetControls(onChange) {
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
                <label for="speed${i}">Speed:</label>
                <input type="range" id="speed${i}" min="0.1" max="5" value="1.5" step="0.1">
                <span id="speedValue${i}">1.5</span> px/frame
            </div>
        `;
        elements.planetControls.appendChild(group);

        $(`planetColor${i}`).addEventListener('input', onChange);
        for (const [sliderId, labelId] of [
            [`planetMass${i}`, `planetMassValue${i}`],
            [`proximity${i}`, `proximityValue${i}`],
            [`speed${i}`, `speedValue${i}`],
        ]) {
            $(sliderId).addEventListener('input', (e) => {
                $(labelId).textContent = e.target.value;
                onChange();
            });
        }
    }
}

export function readSettings() {
    const numPlanets = parseInt(elements.numPlanets.value);
    const planets = [];
    for (let i = 1; i <= numPlanets; i++) {
        planets.push({
            color: $(`planetColor${i}`).value,
            mass: parseFloat($(`planetMass${i}`).value),
            proximity: parseFloat($(`proximity${i}`).value),
            speed: parseFloat($(`speed${i}`).value),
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
        horizontalTracers: elements.horizontalTracers.checked,
    };
}

// Pan (drag), zoom (wheel), and drag-a-body-while-paused.
// state: { bodies, camera, isPaused, selectedBody }, read live on each event.
export function attachCanvasControls(canvas, state) {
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
                if (mousePos.subtract(body.position).magnitude < body.radius) {
                    state.selectedBody = body;
                    mouse.isDown = false; // don't pan the camera
                    return;
                }
            }
        }
    });

    canvas.addEventListener('mouseup', () => {
        mouse.isDown = false;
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
        state.camera.zoom *= e.deltaY > 0 ? 0.9 : 1.1;
    });
}

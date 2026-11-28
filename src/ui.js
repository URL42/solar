// DOM controls: reading settings, planet cards, HUD and diagnostics readouts,
// transport and keyboard, and mouse/camera input on the canvas.
import { Vector, centreOfMass } from './physics.js';
import { drawnRadius } from './render.js';
import { bodyColor } from './star-render.js';

const $ = (id) => document.getElementById(id);

export const elements = {
    suns: $('suns'),             // radio group container; 'change' bubbles from its radios
    numPlanets: $('numPlanets'), // radio group container
    planetControls: $('planet-controls'),
    blackHole: $('blackHole'),
    relativistic: $('relativistic'),
    trailLength: $('trailLength'),
    trailLengthValue: $('trailLengthValue'),
    trailColor: $('trailColor'), // radio group container
    starfield: $('starfield'),
    lensing: $('lensing'),
    overlayVelocity: $('overlayVelocity'),
    overlayAcceleration: $('overlayAcceleration'),
    overlayPotential: $('overlayPotential'),
    overlayGrid: $('overlayGrid'),
    pause: $('pause'),
    reset: $('reset'),
    timeSpeed: $('timeSpeed'),
    timeSpeedValue: $('timeSpeedValue'),
    simTime: $('simTime'),
    bodyList: $('bodyList'),
    diagnostics: $('diagnostics'),
};

const checkedValue = (group) => parseInt(group.querySelector('input:checked').value);

// On narrow screens (same breakpoint as style.css) the controls are a bottom sheet;
// start it collapsed so the simulation is visible first.
if (matchMedia('(max-width: 1000px)').matches) $('controls').open = false;

// --- Time speed ---

// The time-speed slider is logarithmic: -1..1 maps to 0.1x..10x.
export function readTimeSpeed() {
    return 10 ** parseFloat(elements.timeSpeed.value);
}

function showTimeSpeed() {
    const speed = readTimeSpeed();
    elements.timeSpeedValue.textContent = `${speed < 1 ? speed.toFixed(2) : speed.toFixed(1)}×`;
}

elements.timeSpeed.addEventListener('input', showTimeSpeed);

// Lensing bends the starfield, so it needs the starfield on, and WebGL2.
let lensingSupported = true;
function syncLensingSwitch() {
    elements.lensing.disabled = !lensingSupported || !elements.starfield.checked;
}
elements.starfield.addEventListener('change', syncLensingSwitch);
export function setLensingSupported(supported) {
    lensingSupported = supported;
    if (!supported) elements.lensing.closest('label').title = 'Gravitational lensing needs WebGL2, which this browser does not provide.';
    syncLensingSwitch();
}

function showTrailLength() {
    elements.trailLengthValue.textContent = elements.trailLength.value;
}
elements.trailLength.addEventListener('input', showTrailLength);

// Browsers (e.g. Firefox) restore slider positions on reload, so sync the labels once.
showTimeSpeed();
showTrailLength();

// Nudges the speed by one keyboard step (a factor of 10^0.1 ≈ 1.26).
function nudgeTimeSpeed(direction) {
    const s = elements.timeSpeed;
    s.value = Math.min(Math.max(parseFloat(s.value) + direction * 0.1, -1), 1);
    showTimeSpeed();
}

// --- Planet cards ---

const PLANET_SLIDERS = [
    { key: 'planetMass', label: 'Mass', min: 1, max: 100, step: 1, value: 10, format: (v) => v },
    { key: 'proximity', label: 'Distance', min: 50, max: 400, step: 10, value: 200, format: (v) => `${v} px` },
    {
        key: 'shape', label: 'Orbit', min: 0.5, max: 1.5, step: 0.05, value: 1, format: (v) => `${v}×`,
        title: 'Launch speed as a multiple of circular-orbit speed: 1 = circle, below 1 = ellipse starting at its far point, above 1 = ellipse starting at its near point, about 1.41 or more = escape',
    },
];

// Rebuilds the per-planet cards.
// onReset fires when a slider changes (they set initial conditions, so the run restarts);
// onColor(planetIndex, color) fires on colour changes, which only affect drawing.
export function buildPlanetControls({ onReset, onColor }) {
    const numPlanets = checkedValue(elements.numPlanets);
    elements.planetControls.innerHTML = '';

    for (let i = 1; i <= numPlanets; i++) {
        const card = document.createElement('div');
        card.className = 'planet-card';
        card.innerHTML = `
            <div class="planet-head">
                <input type="color" class="swatch" id="planetColor${i}" value="#ffffff" aria-label="Planet ${i} colour">
                <span>Planet ${i}</span>
            </div>
            ${PLANET_SLIDERS.map((s) => `
                <label class="slider-row"${s.title ? ` title="${s.title}"` : ''}>
                    <span>${s.label}</span>
                    <input type="range" id="${s.key}${i}" aria-label="Planet ${i} ${s.label.toLowerCase()}" min="${s.min}" max="${s.max}" step="${s.step}" value="${s.value}">
                    <output id="${s.key}Value${i}" for="${s.key}${i}">${s.format(s.value)}</output>
                </label>`).join('')}
        `;
        elements.planetControls.appendChild(card);

        $(`planetColor${i}`).addEventListener('input', (e) => onColor(i - 1, e.target.value));
        for (const s of PLANET_SLIDERS) {
            $(`${s.key}${i}`).addEventListener('input', (e) => {
                $(`${s.key}Value${i}`).textContent = s.format(e.target.value);
                onReset();
            });
        }
    }
}

// --- Reading settings ---

// Relativistic mode only matters with black holes, so it's only on (and enabled) with them.
export function readRelativistic() {
    elements.relativistic.disabled = !elements.blackHole.checked;
    return elements.blackHole.checked && elements.relativistic.checked;
}

export function readSettings() {
    const numPlanets = checkedValue(elements.numPlanets);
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
        numSuns: checkedValue(elements.suns),
        planets,
        blackHole: elements.blackHole.checked,
    };
}

export function readDisplayOptions() {
    return {
        starfield: elements.starfield.checked,
        lensing: elements.lensing.checked && !elements.lensing.disabled,
        overlays: {
            velocity: elements.overlayVelocity.checked,
            acceleration: elements.overlayAcceleration.checked,
            potential: elements.overlayPotential.checked,
            grid: elements.overlayGrid.checked,
        },
        trailLength: parseFloat(elements.trailLength.value),
        trailColor: elements.trailColor.querySelector('input:checked').value,
    };
}

// --- Readouts ---

const fmt = (x, digits = 0) => x.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits });

// One row per body: colour dot, name, mass, speed and distance from the centre of mass.
// Rows are rebuilt only when the set of bodies (or a colour) changes; otherwise just
// the numbers update, so hover tooltips survive the 10-frame refresh.
export function showHud(bodies) {
    const list = elements.bodyList;
    const key = bodies.map((b) => `${b.name}|${bodyColor(b)}|${b.isBlackHole}`).join(',');
    if (list.dataset.key !== key) {
        list.dataset.key = key;
        list.innerHTML = bodies.map((b, index) => {
            const dot = b.isBlackHole
                ? '<span class="dot hole"></span>'
                : `<span class="dot" style="background:${bodyColor(b)};color:${bodyColor(b)}"></span>`;
            return `<li>${dot}<span class="name">${b.name ?? `Body ${index + 1}`}</span>`
                + '<span class="num" title="Mass"><b>m</b><span data-f="m"></span></span>'
                + '<span class="num" title="Speed"><b>v</b><span data-f="v"></span></span>'
                + '<span class="num" title="Distance from the centre of mass"><b>r</b><span data-f="r"></span></span></li>';
        }).join('');
    }
    if (!bodies.length) return;
    const com = centreOfMass(bodies);
    bodies.forEach((b, i) => {
        const li = list.children[i];
        li.querySelector('[data-f="m"]').textContent = fmt(b.mass);
        li.querySelector('[data-f="v"]').textContent = fmt(b.velocity.magnitude, 2);
        li.querySelector('[data-f="r"]').textContent = fmt(b.position.subtract(com.position).magnitude);
    });
}

export function showTime(time) {
    elements.simTime.textContent = `t ${fmt(Math.round(time))}`;
}

// Relative drift as a %, or the absolute change when the baseline is ~0
// (e.g. momentum in the centre-of-mass frame, or the figure-eight's zero angular momentum).
function drift(now, base) {
    if (Math.abs(base) < 1e-6) return `Δ ${(now - base).toExponential(1)}`;
    return `${(((now - base) / Math.abs(base)) * 100).toExponential(1)}%`;
}

// d: { substeps, energy, energy0, momentum, angular, angular0 }
export function showDiagnostics(d) {
    const row = (label, value, extra = '') =>
        `<div class="row"><span class="label">${label}</span><span>${value}${extra ? ` <span class="drift">${extra}</span>` : ''}</span></div>`;
    elements.diagnostics.innerHTML =
        row('Energy', fmt(d.energy, 1), drift(d.energy, d.energy0))
        + row('Ang. momentum', fmt(d.angular), drift(d.angular, d.angular0))
        + row('|Momentum|', d.momentum.toExponential(1))
        + row('Substeps', d.substeps);
}

// --- Transport and keyboard ---

export function showPaused(isPaused) {
    elements.pause.classList.toggle('paused', isPaused);
    elements.pause.setAttribute('aria-label', isPaused ? 'Play' : 'Pause');
    elements.pause.title = isPaused ? 'Play (Space)' : 'Pause (Space)';
}

// Space: pause/resume · R: reset · [ / ]: slower/faster.
// Space normally pauses, even when a control still has focus from a mouse click
// (otherwise it would re-toggle the switch or re-press the button just clicked).
// Only a control reached by keyboard keeps Space, so keyboard users can still
// activate it. The page has no text fields, so the other keys always work.
//
// How a control got focus is tracked by hand: :focus-visible can't tell, because
// browsers turn it on for the focused element as soon as any key is pressed.
const CONTROLS = 'input, select, textarea, button, summary';
const NAVIGATION_KEYS = new Set(['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End']);
export function attachKeyboard({ onTogglePause, onReset }) {
    let lastInput = 'pointer';
    let focusedByKeyboard = false;
    document.addEventListener('pointerdown', () => { lastInput = 'pointer'; }, true);
    document.addEventListener('keydown', (e) => {
        if (NAVIGATION_KEYS.has(e.key)) lastInput = 'keyboard';
    }, true);
    document.addEventListener('focusin', () => { focusedByKeyboard = lastInput === 'keyboard'; });

    document.addEventListener('keydown', (e) => {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.code === 'Space') {
            if (e.repeat) return;
            if (e.target.closest(CONTROLS) && focusedByKeyboard) return;
            e.preventDefault(); // also stops the native toggle/press on a mouse-focused control
            onTogglePause();
        } else if ((e.key === 'r' || e.key === 'R') && !e.repeat) {
            onReset();
        } else if (e.key === '[') {
            nudgeTimeSpeed(-1);
        } else if (e.key === ']') {
            nudgeTimeSpeed(1);
        }
    });
}

// --- Canvas: pan, zoom, drag ---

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

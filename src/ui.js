// DOM controls: reading settings, planet cards, HUD, inspector and diagnostics
// readouts, transport and keyboard, and pointer/camera input on the canvas.
import { Vector, centreOfMass } from './physics.js';
import { screenToWorld } from './camera.js';
import { SCENARIOS } from './scenarios.js';
import { drawnRadius } from './render.js';
import { bodyColor } from './star-render.js';
import { chaosText, drawChaosGraph } from './chaos-graph.js';

const $ = (id) => document.getElementById(id);

export const elements = {
    suns: $('suns'),             // radio group container; 'change' bubbles from its radios
    numPlanets: $('numPlanets'), // radio group container
    planetControls: $('planet-controls'),
    blackHole: $('blackHole'),
    relativistic: $('relativistic'),
    tidal: $('tidal'),
    ghost: $('ghost'),
    scenario: $('scenario'),
    scenarioCaption: $('scenarioCaption'),
    frameHint: $('frameHint'),
    outcome: $('outcome'),
    reroll: $('reroll'),
    chaos: $('chaos'),
    chaosGraph: $('chaosGraph'),
    chaosText: $('chaosText'),
    share: $('share'),
    notice: $('notice'),
    customScene: $('customScene'),
    planetsSection: $('planetsSection'),
    frame: $('frame'), // radio group container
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
    direction: $('direction'),
    stepOnce: $('stepOnce'),
    throw: $('throw'),
    throwKind: $('throwKind'), // radio group container
    inspector: $('inspector'),
    inspectorDot: $('inspectorDot'),
    inspectorName: $('inspectorName'),
    inspectorClose: $('inspectorClose'),
    inspectMass: $('inspectMass'),
    inspectSpeed: $('inspectSpeed'),
    inspectHeading: $('inspectHeading'),
    inspectOrbit: $('inspectOrbit'),
    inspectFollow: $('inspectFollow'),
    inspectDelete: $('inspectDelete'),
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

export function setTimeSpeed(speed) {
    elements.timeSpeed.value = Math.log10(speed);
    showTimeSpeed();
}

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

// --- Scenarios and frame ---

// Fills the Scenario menu: Custom first, then the scenarios by group.
(function buildScenarioMenu() {
    const groups = new Map();
    for (const [id, s] of Object.entries(SCENARIOS)) {
        if (!groups.has(s.group)) groups.set(s.group, []);
        groups.get(s.group).push(`<option value="${id}">${s.label}</option>`);
    }
    elements.scenario.innerHTML = '<option value="custom">Custom (the settings below)</option>'
        + [...groups].map(([g, opts]) => `<optgroup label="${g}">${opts.join('')}</optgroup>`).join('');
})();

export function readScenario() {
    return elements.scenario.value;
}

// Shows the scenario's caption, and dims the custom settings unless it's Custom.
export function showScenario(id) {
    elements.scenario.value = id;
    const custom = id === 'custom';
    elements.scenarioCaption.textContent = custom
        ? 'Build your own system with the settings below, or pick a ready-made scenario.'
        : SCENARIOS[id].caption;
    elements.customScene.classList.toggle('inactive', !custom);
    elements.planetsSection.classList.toggle('inactive', !custom);
    elements.reroll.hidden = custom || !SCENARIOS[id].random;
    if (elements.reroll.hidden) showOutcome(null);
}

// How a random triple is going (plain text), or null to hide it.
export function showOutcome(text) {
    elements.outcome.hidden = !text;
    if (text && elements.outcome.textContent !== text) elements.outcome.textContent = text;
}

export function readFrame() {
    return elements.frame.querySelector('input:checked').value;
}

export function showFrame(mode) {
    elements.frame.querySelector(`input[value="${mode}"]`).checked = true;
}

// The note under the Frame control (plain text), or null to hide it.
export function showFrameHint(text) {
    elements.frameHint.hidden = !text;
    if (text && elements.frameHint.textContent !== text) elements.frameHint.textContent = text;
}

// --- Share links: reading and applying settings ---

// The display settings a share link carries (see share.js).
export function readShareDisplay() {
    const d = readDisplayOptions();
    return {
        starfield: d.starfield,
        lensing: elements.lensing.checked,
        trailLength: d.trailLength,
        trailColor: d.trailColor,
        overlays: [d.overlays.velocity, d.overlays.acceleration, d.overlays.potential, d.overlays.grid],
        frame: readFrame(),
        ghost: readGhost(),
        tidal: readTidal(),
        timeSpeed: readTimeSpeed(),
    };
}

export function applyDisplay(d) {
    elements.starfield.checked = d.starfield;
    elements.lensing.checked = d.lensing;
    syncLensingSwitch();
    elements.trailLength.value = d.trailLength;
    showTrailLength();
    elements.trailColor.querySelector(`input[value="${d.trailColor}"]`).checked = true;
    [elements.overlayVelocity, elements.overlayAcceleration, elements.overlayPotential, elements.overlayGrid]
        .forEach((el, i) => { el.checked = d.overlays[i]; });
    showFrame(d.frame);
    elements.ghost.checked = d.ghost;
    elements.tidal.checked = d.tidal;
    setTimeSpeed(d.timeSpeed);
}

// Sets the custom-scene controls (suns, black holes, planet cards) from a share link.
export function applyCustomSettings(c, handlers) {
    elements.suns.querySelector(`input[value="${c.numSuns}"]`).checked = true;
    elements.numPlanets.querySelector(`input[value="${c.planets.length}"]`).checked = true;
    elements.blackHole.checked = c.blackHole;
    elements.relativistic.checked = c.relativistic;
    buildPlanetControls(handlers);
    c.planets.forEach((p, idx) => {
        const i = idx + 1;
        $(`planetColor${i}`).value = p.color;
        for (const s of PLANET_SLIDERS) {
            const value = { planetMass: p.mass, proximity: p.proximity, shape: p.shape }[s.key];
            $(`${s.key}${i}`).value = value;
            $(`${s.key}Value${i}`).textContent = s.format($(`${s.key}${i}`).value);
        }
    });
}

let noticeTimer = null;
export function showNotice(text) {
    elements.notice.textContent = text;
    elements.notice.hidden = false;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => { elements.notice.hidden = true; }, 4000);
}

export function readGhost() {
    return elements.ghost.checked;
}

export function readTidal() {
    return elements.tidal.checked;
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

// Names and colours can come from a share link: never put them into markup raw.
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const fmt = (x, digits = 0) => x.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits });

const dotHtml = (b) => (b.isBlackHole
    ? '<span class="dot hole"></span>'
    : `<span class="dot" style="background:${escapeHtml(bodyColor(b))};color:${escapeHtml(bodyColor(b))}"></span>`);

// Clicking a row selects its body. The rows are indexed into the bodies last shown.
let hudBodies = [];
export function attachHudSelect(onSelect) {
    elements.bodyList.addEventListener('click', (e) => {
        const li = e.target.closest('li');
        if (li) onSelect(hudBodies[[...elements.bodyList.children].indexOf(li)] ?? null);
    });
}

// One row per body: colour dot, name, mass, speed and distance from the centre of mass.
// Rows are rebuilt only when the set of bodies (or a colour) changes; otherwise just
// the numbers update, so hover tooltips survive the 10-frame refresh.
export function showHud(bodies, selected = null) {
    hudBodies = bodies;
    const list = elements.bodyList;
    const key = bodies.map((b) => `${b.name}|${bodyColor(b)}|${b.isBlackHole}`).join(',');
    if (list.dataset.key !== key) {
        list.dataset.key = key;
        list.innerHTML = bodies.map((b, index) => {
            const dot = dotHtml(b);
            return `<li title="Click to inspect">${dot}<span class="name">${escapeHtml(b.name ?? `Body ${index + 1}`)}</span>`
                + '<span class="num" title="Mass"><b>m</b><span data-f="m"></span></span>'
                + '<span class="num" title="Speed"><b>v</b><span data-f="v"></span></span>'
                + '<span class="num" title="Distance from the centre of mass"><b>r</b><span data-f="r"></span></span></li>';
        }).join('');
    }
    if (!bodies.length) return;
    const com = centreOfMass(bodies);
    bodies.forEach((b, i) => {
        const li = list.children[i];
        li.classList.toggle('selected', b === selected);
        // Small masses (the real planets are ~1e-3) keep two significant figures.
        li.querySelector('[data-f="m"]').textContent = b.mass >= 10 ? fmt(b.mass) : String(Number(b.mass.toPrecision(2)));
        li.querySelector('[data-f="v"]').textContent = fmt(b.velocity.magnitude, 2);
        li.querySelector('[data-f="r"]').textContent = fmt(b.position.subtract(com.position).magnitude);
    });
}

// --- Inspector ---

const RAD = 180 / Math.PI;

// Shows the selected body (or hides the panel for null). orbit is orbitalElements(),
// or null. Fields being edited (focused) are left alone so typing isn't overwritten.
export function showInspector(body, orbit, following) {
    const el = elements;
    el.inspector.hidden = !body;
    if (!body) return;
    el.inspectorDot.className = body.isBlackHole ? 'dot hole' : 'dot';
    el.inspectorDot.style.background = body.isBlackHole ? '' : bodyColor(body);
    el.inspectorDot.style.color = body.isBlackHole ? '' : bodyColor(body);
    el.inspectorName.textContent = body.name ?? 'Body';
    // A field just committed (Enter) still has focus but gets the applied value back,
    // so a rejected entry (e.g. mass 0) doesn't stay on screen.
    const set = (input, value) => {
        if (document.activeElement !== input || input.dataset.committed) {
            input.value = String(Number(value.toPrecision(4)));
            delete input.dataset.committed;
        }
    };
    set(el.inspectMass, body.mass);
    set(el.inspectSpeed, body.velocity.magnitude);
    // Screen y points down, so atan2 gives degrees clockwise from the +x axis.
    set(el.inspectHeading, ((Math.atan2(body.velocity.y, body.velocity.x) * RAD) + 360) % 360);

    const row = (label, value) => `<div class="row"><span class="label">${label}</span><span>${value}</span></div>`;
    if (!orbit) {
        el.inspectOrbit.innerHTML = row('Orbit', 'alone');
    } else {
        const name = escapeHtml(orbit.primary.name ?? 'body');
        el.inspectOrbit.innerHTML = row('Primary', name)
            + row('Distance', fmt(orbit.distance))
            + (orbit.bound
                ? row('Period', `${fmt(orbit.period)} steps`)
                    + row('Eccentricity', fmt(orbit.eccentricity, 3))
                : row('Orbit', 'unbound'));
    }
    el.inspectFollow.textContent = following ? 'Unfollow' : 'Follow';
    el.inspectFollow.setAttribute('aria-pressed', String(following));
}

// onEdit({ mass } | { speed } | { heading }) with the new number (heading in degrees);
// onClose(), onFollow() (toggles), onDelete().
export function attachInspector({ onEdit, onClose, onFollow, onDelete }) {
    const el = elements;
    // Mass must be positive and speed non-negative; anything else is ignored, and the
    // field shows the body's actual value again.
    const edit = (input, key) => input.addEventListener('change', () => {
        const v = parseFloat(input.value);
        input.dataset.committed = '1';
        if (Number.isFinite(v)) onEdit({ [key]: v });
        else onEdit({});
    });
    edit(el.inspectMass, 'mass');
    edit(el.inspectSpeed, 'speed');
    edit(el.inspectHeading, 'heading');
    el.inspectorClose.addEventListener('click', onClose);
    el.inspectFollow.addEventListener('click', onFollow);
    el.inspectDelete.addEventListener('click', onDelete);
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

// d: { substeps, energy, energy0, momentum, angular, angular0, particles, ghost }
//   ghost: the sensitivity ghost's largest separation from the real system, or null.
export function showDiagnostics(d) {
    const row = (label, value, extra = '') =>
        `<div class="row"><span class="label">${label}</span><span>${value}${extra ? ` <span class="drift">${extra}</span>` : ''}</span></div>`;
    elements.diagnostics.innerHTML =
        row('Energy', fmt(d.energy, 1), drift(d.energy, d.energy0))
        + row('Ang. momentum', fmt(d.angular), drift(d.angular, d.angular0))
        + row('|Momentum|', d.momentum.toExponential(1))
        + row('Substeps', d.substeps)
        + row('Particles', fmt(d.particles))
        + (d.ghost === null ? '' : row('Ghost Δ', d.ghost < 0.01 ? d.ghost.toExponential(1) : fmt(d.ghost, 2)));
}

// The chaos meter (log: a ChaosLog, or null when the ghost is off; fit: lyapunovFit).
export function showChaos(log, fit) {
    elements.chaos.hidden = !log;
    if (!log) return;
    drawChaosGraph(elements.chaosGraph, log, fit);
    const text = chaosText(fit);
    if (elements.chaosText.textContent !== text) elements.chaosText.textContent = text;
}

// --- Transport and keyboard ---

export function showPaused(isPaused) {
    elements.pause.classList.toggle('paused', isPaused);
    elements.pause.setAttribute('aria-label', isPaused ? 'Play' : 'Pause');
    elements.pause.title = isPaused ? 'Play (Space)' : 'Pause (Space)';
}

export function readThrowKind() {
    return elements.throwKind.querySelector('input:checked').value;
}

export function showThrowMode(on) {
    elements.throw.setAttribute('aria-pressed', String(on));
    document.getElementById('simulation').classList.toggle('throwing', on);
}

export function showDirection(reversed) {
    elements.direction.setAttribute('aria-pressed', String(reversed));
    elements.direction.setAttribute('aria-label', reversed ? 'Run forwards' : 'Run backwards');
    elements.direction.title = reversed ? 'Run forwards (,)' : 'Reverse time (,)';
}

// Space: pause/resume · . step · , reverse · R: reset · [ / ]: slower/faster ·
// T: throw mode · L: copy a share link · F: follow the selected body · N: new random
// triple · Escape: clear the selection.
// Space normally pauses, even when a control still has focus from a mouse click
// (otherwise it would re-toggle the switch or re-press the button just clicked).
// Only a control reached by keyboard keeps Space, so keyboard users can still
// activate it. In the inspector's number fields, keys type as normal; Escape leaves
// the field.
//
// How a control got focus is tracked by hand: :focus-visible can't tell, because
// browsers turn it on for the focused element as soon as any key is pressed.
const CONTROLS = 'input, select, textarea, button, summary';
const NAVIGATION_KEYS = new Set(['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End']);
export function attachKeyboard({ onTogglePause, onReset, onStep, onReverse, onFollow, onEscape, onThrowMode, onShare, onReroll }) {
    let lastInput = 'pointer';
    let focusedByKeyboard = false;
    document.addEventListener('pointerdown', () => { lastInput = 'pointer'; }, true);
    document.addEventListener('keydown', (e) => {
        if (NAVIGATION_KEYS.has(e.key)) lastInput = 'keyboard';
    }, true);
    document.addEventListener('focusin', () => { focusedByKeyboard = lastInput === 'keyboard'; });

    document.addEventListener('keydown', (e) => {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.target.matches?.('input[type="number"], input[type="text"]')) {
            if (e.key === 'Escape') e.target.blur();
            return;
        }
        // In a focused menu, letters jump to options (type-ahead): don't also act on them.
        if (e.target.matches?.('select') && /^[a-z]$/i.test(e.key)) return;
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
        } else if (e.key === '.') {
            onStep();
        } else if (e.key === ',' && !e.repeat) {
            onReverse();
        } else if ((e.key === 'l' || e.key === 'L') && !e.repeat) {
            onShare();
        } else if ((e.key === 't' || e.key === 'T') && !e.repeat) {
            onThrowMode();
        } else if ((e.key === 'f' || e.key === 'F') && !e.repeat) {
            onFollow();
        } else if ((e.key === 'n' || e.key === 'N') && !e.repeat) {
            onReroll();
        } else if (e.key === 'Escape') {
            onEscape();
        }
    });
}

// --- Canvas: pan, zoom, pinch, select, drag ---

export const MIN_ZOOM = 0.01;
export const MAX_ZOOM = 100;
const CLICK_SLOP = 4;   // px a press can move and still count as a click
const THROW_PER_PX = 0.03; // launch speed per screen px dragged (100 px ≈ a circular orbit at 200)
const MAX_THROW_SPEED = 30;
const PICK_SLOP = 6;    // extra px around a body that still picks it (fingers are blunt)

// Pointer input (mouse, pen and touch) on the canvas:
// - drag empty space (or anything while running) to pan; two fingers pinch-zoom;
// - wheel zooms about the cursor;
// - a click (press and release without moving) selects the body under it, or clears;
// - while paused, dragging a body moves it;
// - in throw mode (or with Shift held), a drag launches a new body: it appears where
//   the press started and leaves in the direction dragged, faster the further.
// state: { bodies, camera, isPaused, dragging, throwMode }, read live on each event.
// Callbacks: onSelect(body | null); onBodyPicked(body) when a drag starts (its old
// trail is cleared); onBodyDropped(body) at release (moving it changed the energy);
// onPan() when the user pans (which stops following a body);
// onAim({ position, velocity }) while aiming a throw (world units), onThrow() on
// release, and onAim(null) if the throw is cancelled.
export function attachCanvasControls(canvas, state, { onSelect, onBodyPicked, onBodyDropped, onPan, onAim, onThrow }) {
    const pointers = new Map(); // pointerId -> { x, y } in CSS px
    let gesture = null;
    const cam = state.camera;
    const toWorld = (x, y) => {
        const p = screenToWorld(cam, x, y);
        return new Vector(p.x, p.y);
    };

    // The nearest body whose drawn disc (plus a little slop) contains the point.
    function bodyAt(x, y) {
        const p = toWorld(x, y);
        let found = null;
        let best = Infinity;
        for (const body of state.bodies) {
            const d = p.subtract(body.position).magnitude;
            if (d < drawnRadius(body, cam.zoom) + PICK_SLOP / cam.zoom && d < best) {
                best = d;
                found = body;
            }
        }
        return found;
    }

    // Scales the camera about a screen point, so the world point under it stays put.
    // Zoom stays within MIN_ZOOM–MAX_ZOOM.
    function zoomAbout(x, y, factor) {
        factor = Math.min(Math.max(cam.zoom * factor, MIN_ZOOM), MAX_ZOOM) / cam.zoom;
        cam.x = x - (x - cam.x) * factor;
        cam.y = y - (y - cam.y) * factor;
        cam.zoom *= factor;
    }

    const pinchOf = () => {
        const [a, b] = [...pointers.values()];
        return { dist: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    };

    // Aim from the press point; the drag vector (screen px) sets the velocity.
    function aim(x, y) {
        let vx = (x - gesture.startX) * THROW_PER_PX;
        let vy = (y - gesture.startY) * THROW_PER_PX;
        const speed = Math.hypot(vx, vy);
        if (speed > MAX_THROW_SPEED) { vx *= MAX_THROW_SPEED / speed; vy *= MAX_THROW_SPEED / speed; }
        // The body stays under the press point on screen, even if the camera has moved
        // since (following a body, or zooming mid-aim). The drag is on screen; in the
        // rotating frame, turn it into world axes (main adds the frame's own motion).
        const c = Math.cos(cam.angle);
        const s = Math.sin(cam.angle);
        onAim({ position: toWorld(gesture.startX, gesture.startY), velocity: new Vector(c * vx - s * vy, s * vx + c * vy) });
    }

    function endDrag() {
        if (gesture?.kind === 'drag') {
            state.dragging = null;
            if (gesture.moved) onBodyDropped(gesture.body);
        }
    }

    canvas.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        canvas.setPointerCapture(e.pointerId);
        pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
        if (pointers.size === 2) {
            endDrag();
            if (gesture?.kind === 'throw') onAim(null); // a second finger cancels the throw
            gesture = { kind: 'pinch', travel: 0, ...pinchOf() };
            return;
        }
        if (pointers.size > 2) return;
        const body = bodyAt(e.offsetX, e.offsetY);
        // Throws start on empty space; pressing a body still selects or drags it.
        if ((state.throwMode || e.shiftKey) && !body) {
            gesture = { kind: 'throw', startX: e.offsetX, startY: e.offsetY };
            aim(e.offsetX, e.offsetY);
            return;
        }
        gesture = {
            kind: body && state.isPaused ? 'drag' : 'pan',
            body,
            startX: e.offsetX,
            startY: e.offsetY,
            lastX: e.offsetX,
            lastY: e.offsetY,
            moved: false,
        };
        if (gesture.kind === 'drag') {
            // Keep the grab point under the pointer (no jump to the body's centre).
            gesture.offset = body.position.subtract(toWorld(e.offsetX, e.offsetY));
        }
    });

    canvas.addEventListener('pointermove', (e) => {
        const p = pointers.get(e.pointerId);
        if (!p || !gesture) return;
        p.x = e.offsetX;
        p.y = e.offsetY;

        if (gesture.kind === 'pinch') {
            if (pointers.size !== 2) return;
            const now = pinchOf();
            if (gesture.dist > 0) zoomAbout(now.x, now.y, now.dist / gesture.dist);
            cam.x += now.x - gesture.x;
            cam.y += now.y - gesture.y;
            // A pure zoom keeps following (like the wheel); moving the fingers pans.
            gesture.travel += Math.hypot(now.x - gesture.x, now.y - gesture.y);
            if (gesture.travel > CLICK_SLOP) onPan();
            Object.assign(gesture, now);
            return;
        }

        if (gesture.kind === 'throw') {
            aim(e.offsetX, e.offsetY);
            return;
        }

        if (!gesture.moved && Math.hypot(e.offsetX - gesture.startX, e.offsetY - gesture.startY) > CLICK_SLOP) {
            gesture.moved = true;
            if (gesture.kind === 'drag') {
                state.dragging = gesture.body;
                onBodyPicked(gesture.body);
            }
        }
        if (gesture.kind === 'drag') {
            if (gesture.moved && state.isPaused) {
                gesture.body.position = toWorld(e.offsetX, e.offsetY).add(gesture.offset);
            }
        } else {
            cam.x += e.offsetX - gesture.lastX;
            cam.y += e.offsetY - gesture.lastY;
            if (gesture.moved) onPan();
        }
        gesture.lastX = e.offsetX;
        gesture.lastY = e.offsetY;
    });

    function release(e, cancelled) {
        if (!pointers.delete(e.pointerId) || !gesture) return;
        if (gesture.kind === 'pinch') {
            if (pointers.size >= 2) {
                // A third finger lifted: restart the pinch from the two still down.
                if (pointers.size === 2) gesture = { kind: 'pinch', travel: gesture.travel, ...pinchOf() };
                return;
            }
            // Lifting one finger of a pinch carries on as a pan with the other one.
            const rest = [...pointers.values()][0];
            gesture = rest ? { kind: 'pan', lastX: rest.x, lastY: rest.y, moved: true } : null;
            return;
        }
        if (gesture.kind === 'throw') {
            if (cancelled) onAim(null); else onThrow();
            gesture = null;
            return;
        }
        if (!gesture.moved && !cancelled) onSelect(gesture.body);
        endDrag();
        gesture = null;
    }
    canvas.addEventListener('pointerup', (e) => release(e, false));
    canvas.addEventListener('pointercancel', (e) => release(e, true));

    canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        zoomAbout(e.offsetX, e.offsetY, e.deltaY > 0 ? 0.9 : 1.1);
    }, { passive: false });
}

// Trails: recorded once per simulation step (position, velocity, time), drawn as smooth
// curves. Visual state only, kept here keyed by body rather than on the physics objects.
import { framePoint } from './camera.js';
import { bodyColor } from './star-render.js';

const MAX_LENGTH = 400;            // steps of history kept (the slider's maximum)
const BLACK_HOLE_TRAIL = 'rgb(255, 150, 60)';

// body -> [{ x, y, vx, vy, t }], oldest first. In reverse playback t decreases along
// the list; trails are cleared when the direction changes, so a list never mixes both.
let trails = new WeakMap();

function trailFor(body) {
    let t = trails.get(body);
    if (!t) {
        t = [];
        trails.set(body, t);
    }
    return t;
}

// Records each body's state at simulation time `time`. Call once per step, before it.
export function recordTrails(bodies, time) {
    for (const body of bodies) {
        const t = trailFor(body);
        t.push({ x: body.position.x, y: body.position.y, vx: body.velocity.x, vy: body.velocity.y, t: time });
        while (t.length && Math.abs(time - t[0].t) > MAX_LENGTH) t.shift();
    }
}

// The recorded points for a body (oldest first), e.g. for the swallow effect.
export function trailPoints(body) {
    return trails.get(body) ?? [];
}

export function clearTrail(body) {
    trails.delete(body);
}

export function clearAllTrails() {
    trails = new WeakMap();
}

// Speed colour: log scale from cool blue (≈0.5) through green and yellow to hot red (≈30),
// absolute rather than per-trail so a circular orbit stays one colour.
const SPEED_RANGE = [Math.log(0.5), Math.log(30)];
const SPEED_RAMP = [
    [0, [70, 110, 255]],
    [0.3, [60, 200, 255]],
    [0.5, [90, 230, 120]],
    [0.7, [255, 220, 70]],
    [1, [255, 70, 50]],
];
function speedColor(speed) {
    const f = Math.min(1, Math.max(0, (Math.log(Math.max(speed, 1e-6)) - SPEED_RANGE[0]) / (SPEED_RANGE[1] - SPEED_RANGE[0])));
    for (let i = 1; i < SPEED_RAMP.length; i++) {
        const [f1, c1] = SPEED_RAMP[i];
        const [f0, c0] = SPEED_RAMP[i - 1];
        if (f <= f1) {
            const k = (f - f0) / (f1 - f0);
            const [r, g, b] = c0.map((c, j) => Math.round(c + (c1[j] - c) * k));
            return `rgb(${r}, ${g}, ${b})`;
        }
    }
    return 'rgb(255, 70, 50)';
}

function fixedColor(body, mode) {
    if (mode === 'white') return 'white';
    return body.isBlackHole ? BLACK_HOLE_TRAIL : bodyColor(body);
}

// Draws one trail as cubic Hermite segments: each segment passes through the recorded
// positions with the recorded velocities (Bézier controls P₀ + v₀·h/3 and P₁ − v₁·h/3),
// so even an orbit only ~12 steps long draws as a smooth curve. The last segment runs
// to the body's current state, closing the gap to the body. Older segments fade.
// Works in either time direction: in reverse, h is negative, which correctly puts
// the Bézier controls behind each point along the (backwards) path.
function drawTrail(ctx, body, options, time, frame) {
    const length = options.trailLength;
    const age = (p) => Math.abs(time - p.t);
    const recorded = trailFor(body);
    let start = recorded.length;
    while (start > 0 && age(recorded[start - 1]) <= length) start--;
    // In the rotating frame, each point is shown where that frame saw it (camera.js).
    const points = recorded.slice(start).map((p) => framePoint(frame, p));
    if (!points.length) return;
    points.push(framePoint(frame, { x: body.position.x, y: body.position.y, vx: body.velocity.x, vy: body.velocity.y, t: time }));

    const fixed = options.trailColor === 'speed' ? null : fixedColor(body, options.trailColor);
    ctx.save();
    if (fixed) ctx.strokeStyle = fixed;
    for (let i = 1; i < points.length; i++) {
        const p0 = points[i - 1];
        const p1 = points[i];
        const h = (p1.t - p0.t) / 3;
        if (h === 0) continue;
        ctx.globalAlpha = (options.alpha ?? 1) * Math.min(1, Math.max(0, 1 - age(p1) / length));
        if (!fixed) ctx.strokeStyle = speedColor(Math.hypot(p0.vx + p1.vx, p0.vy + p1.vy) / 2);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.bezierCurveTo(p0.x + p0.vx * h, p0.y + p0.vy * h, p1.x - p1.vx * h, p1.y - p1.vy * h, p1.x, p1.y);
        ctx.stroke();
    }
    ctx.restore();
}

// options: { trailLength (steps), trailColor: 'body' | 'white' | 'speed', alpha? }
// frame: the rotating frame ({ omega, pivot, time }), or null for inertial.
export function drawTrails(ctx, bodies, options, time, frame = null) {
    if (options.trailLength <= 0) return;
    for (const body of bodies) drawTrail(ctx, body, options, time, frame);
}

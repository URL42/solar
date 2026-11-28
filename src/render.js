// Drawing and trail bookkeeping. Trails are visual state, so they live here
// (keyed by body) rather than on the physics objects.
import { SHADOW, drawBlackHole } from './blackhole-render.js';
import { bodyColor, drawStar } from './star-render.js';
import { drawStarfield } from './starfield.js';

const TRAIL_LENGTH = { normal: 50, white: 200 };
const BLACK_HOLE_TRAIL = 'rgb(255, 150, 60)';

const trails = new WeakMap(); // body -> [{x, y}], oldest first

function trailFor(body) {
    let t = trails.get(body);
    if (!t) {
        t = [];
        trails.set(body, t);
    }
    return t;
}

// Records each body's current position. Call once per simulation step, before moving.
export function recordTrails(bodies, options) {
    const maxLength = options.whiteTracers ? TRAIL_LENGTH.white : TRAIL_LENGTH.normal;
    for (const body of bodies) {
        const t = trailFor(body);
        t.push({ x: body.position.x, y: body.position.y });
        while (t.length > maxLength) t.shift();
    }
}

export function clearTrail(body) {
    trails.delete(body);
}

function trailColor(body, options) {
    if (options.whiteTracers) return 'white';
    if (body.isBlackHole) return BLACK_HOLE_TRAIL;
    return bodyColor(body);
}

// Draws the trail segment by segment, fading from transparent (oldest) to opaque.
function drawTrail(ctx, body, options) {
    const t = trailFor(body);
    if (t.length < 2) return;
    ctx.save();
    ctx.strokeStyle = trailColor(body, options);
    for (let i = 1; i < t.length; i++) {
        ctx.globalAlpha = i / t.length;
        ctx.beginPath();
        ctx.moveTo(t[i - 1].x, t[i - 1].y);
        ctx.lineTo(t[i].x, t[i].y);
        ctx.stroke();
    }
    ctx.restore();
}

const MIN_SCREEN_RADIUS = 2.5; // px on screen, at any zoom

// Bodies are drawn at their physical radius, but never smaller than a few screen
// pixels: a mass-10 planet is physically ~1.3 px across. A black hole looks as big as
// its shadow (≈ 2.6 horizon radii). Also used for picking, so what you see is what
// you can grab.
export function drawnRadius(body, zoom) {
    const visible = body.isBlackHole ? body.radius * SHADOW : body.radius;
    return Math.max(visible, MIN_SCREEN_RADIUS / zoom);
}

function drawBody(ctx, body, zoom) {
    if (body.isStar) {
        drawStar(ctx, body, drawnRadius(body, zoom), zoom);
        return;
    }
    ctx.beginPath();
    ctx.arc(body.position.x, body.position.y, drawnRadius(body, zoom), 0, Math.PI * 2);
    ctx.fillStyle = body.color;
    ctx.fill();
}

// view: { width, height, dpr }; width/height in CSS pixels.
// time: simulation time in steps, which drives black-hole accretion disks.
// relativistic: whether the run uses Paczyński–Wiita gravity (sets disk orbital speed).
export function drawFrame(ctx, bodies, camera, options, view, time, relativistic) {
    // Map CSS pixels to device pixels so drawing is sharp on high-DPI screens.
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.fillStyle = 'black';
    ctx.fillRect(0, 0, view.width, view.height);
    if (options.starfield) drawStarfield(ctx, camera, view);

    ctx.save();
    ctx.translate(camera.x, camera.y);
    ctx.scale(camera.zoom, camera.zoom);
    for (const body of bodies) drawTrail(ctx, body, options);
    // Black holes (with their disks) first, so other bodies always draw on top.
    for (const body of bodies) if (body.isBlackHole) drawBlackHole(ctx, body, camera.zoom, time, relativistic);
    for (const body of bodies) if (!body.isBlackHole) drawBody(ctx, body, camera.zoom);
    ctx.restore();
}

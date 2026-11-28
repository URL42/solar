// Short visual effects for merges: a flash and expanding ring when bodies collide, and
// a spiralling streak plus a brightened photon ring when a black hole swallows a body.
// Effects run on real time (they're for the viewer), and never touch the physics.
import { SHADOW } from './blackhole-render.js';
import { bodyColor } from './star-render.js';
import { trailPoints } from './trails.js';

const COLLISION_MS = 800;
const SWALLOW_MS = 1100;
const STREAK_POINTS = 40;  // how much of the swallowed body's trail becomes the streak
const SPIRAL = 1.4;        // radians the streak winds while falling in

let effects = [];

export function clearEffects() {
    effects = [];
}

// Compares the bodies before a step (with their masses then) with the survivors after
// it. Each body that vanished was absorbed by a survivor that gained mass; the nearest
// such survivor is taken as the absorber. Starts each merge's effect, and returns the
// merges as [{ absorber, body }] (e.g. for debris). Leave out of `before` any body
// that vanished another way (tidal disruption).
export function detectMerges(before, survivors) {
    const merges = [];
    const alive = new Set(survivors);
    const grew = before.filter(({ body, mass }) => alive.has(body) && body.mass > mass).map(({ body }) => body);
    if (!grew.length) return merges;
    const now = performance.now();
    for (const { body } of before) {
        if (alive.has(body)) continue;
        let absorber = grew[0];
        let best = Infinity;
        for (const g of grew) {
            const dist = Math.hypot(g.position.x - body.position.x, g.position.y - body.position.y);
            if (dist < best) { best = dist; absorber = g; }
        }
        merges.push({ absorber, body });
        const color = body.isBlackHole ? 'rgb(255, 150, 60)' : bodyColor(body);
        if (absorber.isBlackHole && !body.isBlackHole) {
            const trail = trailPoints(body).slice(-STREAK_POINTS).map((p) => [p.x, p.y]);
            trail.push([body.position.x, body.position.y]);
            effects.push({ kind: 'swallow', start: now, hole: absorber, trail, color });
        } else {
            effects.push({ kind: 'collision', start: now, at: absorber, mass: body.mass, color });
        }
    }
    return merges;
}

function drawCollision(ctx, e, p, zoom) {
    const { x, y } = e.at.position;
    // Size grows gently with the absorbed mass, with a minimum on screen.
    const r0 = Math.max(4 / zoom, 1.5 * Math.cbrt(e.mass));
    const flash = r0 * (1 + 3 * p);
    // White-hot flash; the expanding ring carries the absorbed body's colour.
    const g = ctx.createRadialGradient(x, y, 0, x, y, flash);
    g.addColorStop(0, `rgba(255, 255, 255, ${0.9 * (1 - p) ** 2})`);
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, flash, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.85 * (1 - p);
    ctx.strokeStyle = e.color;
    ctx.lineWidth = 2 / zoom;
    ctx.beginPath();
    ctx.arc(x, y, r0 * (1 + 7 * p), 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
}

// The infalling streak. Drawn before black holes, so the shadow hides whatever is
// inside it: no light comes back out from there.
function drawStreak(ctx, e, p, zoom) {
    const { x: hx, y: hy } = e.hole.position;
    // Each streak point falls towards the hole (radius shrinks) while winding around it
    // in the orbital sense, so the streak spirals in and fades.
    const shrink = (1 - p) ** 1.5;
    const turn = SPIRAL * p;
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    ctx.globalAlpha = (1 - p) * 0.9;
    ctx.strokeStyle = e.color;
    ctx.lineWidth = 2 / zoom;
    ctx.lineCap = 'round';
    ctx.beginPath();
    e.trail.forEach(([px, py], i) => {
        const dx = (px - hx) * shrink;
        const dy = (py - hy) * shrink;
        const sx = hx + dx * cos - dy * sin;
        const sy = hy + dx * sin + dy * cos;
        if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
    });
    ctx.stroke();
    ctx.globalAlpha = 1;
}

// The photon ring flares as the matter crosses in (drawn over the hole).
function drawFlare(ctx, e, p, zoom) {
    const { x: hx, y: hy } = e.hole.position;
    const ring = SHADOW * e.hole.radius;
    ctx.globalAlpha = Math.sin(Math.PI * p) * 0.9;
    ctx.strokeStyle = 'rgb(255, 240, 220)';
    ctx.lineWidth = Math.max(e.hole.radius * 0.4, 3 / zoom);
    ctx.beginPath();
    ctx.arc(hx, hy, ring, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
}

const duration = (e) => (e.kind === 'swallow' ? SWALLOW_MS : COLLISION_MS);

// Draws active effects in world space (call inside the camera transform), in two
// layers: 'under' before black holes are drawn, 'over' after all bodies. Effects
// attached to a body that no longer exists (a hole that was itself swallowed) end.
export function drawEffects(ctx, zoom, layer, bodies) {
    if (!effects.length) return;
    const alive = new Set(bodies);
    effects = effects.filter((e) => alive.has(e.kind === 'swallow' ? e.hole : e.at));
    const now = performance.now();
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const e of effects) {
        const p = (now - e.start) / duration(e);
        if (p < 0 || p >= 1) continue;
        if (layer === 'under') {
            if (e.kind === 'swallow') drawStreak(ctx, e, p, zoom);
        } else if (e.kind === 'swallow') {
            drawFlare(ctx, e, p, zoom);
        } else {
            drawCollision(ctx, e, p, zoom);
        }
    }
    ctx.restore();
    if (layer === 'over') effects = effects.filter((e) => now - e.start < duration(e));
}

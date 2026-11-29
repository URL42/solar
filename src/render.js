// Frame drawing: background, trails, black holes, stars and planets.
import { SHADOW, drawBlackHole } from './blackhole-render.js';
import { bodyColor, drawStar } from './star-render.js';
import { drawEffects } from './effects.js';
import { drawArrows, drawEffectivePotential, drawPotential, drawSpacetimeGrid } from './overlays.js';
import { drawStarfield } from './starfield.js';
import { drawTrails } from './trails.js';
import { applyCamera, framePoint, visibleBounds } from './camera.js';

const MIN_SCREEN_RADIUS = 2.5; // px on screen, at any zoom
const MAX_AIM_ARROW_PX = 160;  // same cap as the velocity overlay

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

// A thin dashed ring around the selected body, a fixed few pixels outside it.
function drawSelection(ctx, body, zoom) {
    ctx.save();
    ctx.strokeStyle = 'rgba(143, 179, 255, 0.9)';
    ctx.lineWidth = 1.5 / zoom;
    ctx.setLineDash([4 / zoom, 4 / zoom]);
    ctx.beginPath();
    ctx.arc(body.position.x, body.position.y, drawnRadius(body, zoom) + 6 / zoom, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
}

// The throw being aimed: the predicted path as a dashed line that fades with time
// (ending in a small cross if the body would hit something), the would-be body as a
// translucent ghost, and its launch velocity as a line from it.
function drawAim(ctx, aim, zoom, frame) {
    const { body } = aim;
    // Predicted points carry their time, so the rotating frame can show its own path.
    const points = frame ? aim.points.map((p) => framePoint(frame, { vx: 0, vy: 0, ...p })) : aim.points;
    const { end } = aim;
    ctx.save();
    ctx.lineWidth = 1.5 / zoom;
    ctx.setLineDash([6 / zoom, 5 / zoom]);
    const color = body.isBlackHole ? '255, 150, 60' : '220, 230, 255';
    const n = points.length;
    const CHUNK = 20; // fade in chunks: one path per chunk, not per point
    let travelled = 0; // carried into each chunk's dash offset, so dashes run on evenly
    for (let i = 0; i < n - 1; i += CHUNK) {
        ctx.strokeStyle = `rgba(${color}, ${0.85 * (1 - i / Math.max(n, 600))})`;
        ctx.lineDashOffset = travelled;
        ctx.beginPath();
        ctx.moveTo(points[i].x, points[i].y);
        for (let j = i + 1; j <= Math.min(i + CHUNK, n - 1); j++) {
            ctx.lineTo(points[j].x, points[j].y);
            travelled += Math.hypot(points[j].x - points[j - 1].x, points[j].y - points[j - 1].y);
        }
        ctx.stroke();
    }
    ctx.setLineDash([]);
    if (end === 'merged' && n) {
        const { x, y } = points[n - 1];
        const k = 5 / zoom;
        ctx.strokeStyle = 'rgba(255, 120, 100, 0.95)';
        ctx.beginPath();
        ctx.moveTo(x - k, y - k); ctx.lineTo(x + k, y + k);
        ctx.moveTo(x + k, y - k); ctx.lineTo(x - k, y + k);
        ctx.stroke();
    }
    // Launch velocity, drawn 10 steps long like the velocity overlay (and capped the same).
    const { x, y } = body.position;
    const speed = body.velocity.magnitude;
    const len = speed > 0 ? Math.min(speed * 10, MAX_AIM_ARROW_PX / zoom) / speed : 0;
    ctx.strokeStyle = 'rgba(143, 179, 255, 0.9)';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + body.velocity.x * len, y + body.velocity.y * len);
    ctx.stroke();
    ctx.globalAlpha = 0.6;
    if (body.isBlackHole) {
        ctx.fillStyle = 'black';
        ctx.strokeStyle = 'rgba(255, 150, 60, 0.9)';
        ctx.beginPath();
        ctx.arc(x, y, drawnRadius(body, zoom), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
    } else {
        drawBody(ctx, body, zoom);
    }
    ctx.restore();
}

// Test particles as small additive squares, a fixed ~1.6 screen px across. Debris
// fades out over its lifetime in 8 steps; permanent particles are fully opaque.
// Particles are bucketed by (colour, opacity) with a counting sort each frame, so
// fillStyle and globalAlpha change once per bucket rather than per particle (the
// store's swap-removes leave colours interleaved). Off-screen particles are skipped.
const ALPHA_LEVELS = 8;
let order = new Int32Array(0);
let keys = new Uint16Array(0);
function drawParticles(ctx, particles, camera, view) {
    const n = particles.count;
    if (!n) return;
    const { x, y, life, maxLife, color, palette } = particles;
    const zoom = camera.zoom;
    const size = 1.6 / zoom;
    const half = size / 2;
    // Visible world rectangle, padded by a particle.
    const box = visibleBounds(camera, view);
    const x0 = box.x0 - size;
    const y0 = box.y0 - size;
    const x1 = box.x1 + size;
    const y1 = box.y1 + size;
    if (order.length < n) {
        order = new Int32Array(particles.capacity);
        keys = new Uint16Array(particles.capacity);
    }
    const buckets = palette.length * (ALPHA_LEVELS + 1);
    const counts = new Uint32Array(buckets + 1);
    let visible = 0;
    for (let i = 0; i < n; i++) {
        if (x[i] < x0 || x[i] > x1 || y[i] < y0 || y[i] > y1) { keys[i] = 0xffff; continue; }
        const level = life[i] === Infinity ? ALPHA_LEVELS : Math.ceil((life[i] / maxLife[i]) * ALPHA_LEVELS);
        const key = color[i] * (ALPHA_LEVELS + 1) + level;
        keys[i] = key;
        counts[key + 1]++;
        visible++;
    }
    for (let k = 1; k <= buckets; k++) counts[k] += counts[k - 1]; // bucket start offsets
    for (let i = 0; i < n; i++) if (keys[i] !== 0xffff) order[counts[keys[i]]++] = i;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    let currentKey = -1;
    for (let j = 0; j < visible; j++) {
        const i = order[j];
        if (keys[i] !== currentKey) {
            currentKey = keys[i];
            ctx.fillStyle = palette[color[i]];
            ctx.globalAlpha = (0.85 * (currentKey % (ALPHA_LEVELS + 1))) / ALPHA_LEVELS;
        }
        ctx.fillRect(x[i] - half, y[i] - half, size, size);
    }
    ctx.restore();
}

// The sensitivity ghost: a copy of the system nudged by a millionth, drawn as faint
// trails and hollow rings, so chaos shows as the two copies drifting apart.
function drawGhost(ctx, ghost, options, time, frame, zoom) {
    drawTrails(ctx, ghost, { ...options, alpha: 0.45 }, time, frame);
    ctx.save();
    ctx.lineWidth = 1.2 / zoom;
    ctx.globalAlpha = 0.7;
    for (const b of ghost) {
        ctx.strokeStyle = b.isBlackHole ? 'rgb(255, 150, 60)' : bodyColor(b);
        ctx.beginPath();
        ctx.arc(b.position.x, b.position.y, drawnRadius(b, zoom) + 2 / zoom, 0, Math.PI * 2);
        ctx.stroke();
    }
    ctx.restore();
}

// scene: { bodies, particles, camera, time, params, skyBelow, selected, aim, frame, ghost }
//   time: simulation time in steps, which drives trails and black-hole disks.
//   relativistic: whether the run uses Paczyński–Wiita gravity (sets disk orbital speed).
//   skyBelow: the lensed WebGL sky is drawn underneath, so leave the background clear.
//   selected: the body to ring, or null.
//   particles: the Particles store (particles.js), or null.
//   params: the run's simulation parameters (relativistic mode, softening).
//   frame: the rotating frame ({ omega, pivot, time, pair: [a, b] }), or null.
//   ghost: the sensitivity ghost's bodies, or null.
//   aim: the throw being aimed ({ body, points, end }), or null.
// view: { width, height, dpr }; width/height in CSS pixels.
// Returns { hills }: what drawEffectivePotential returned (the Potential overlay in the
// rotating frame; { reason } if it fell back to the ordinary potential), or null.
export function drawFrame(ctx, scene, options, view) {
    const { bodies, particles, camera, time, params, skyBelow, selected, aim, frame, ghost } = scene;
    const relativistic = params.relativistic;
    // Map CSS pixels to device pixels so drawing is sharp on high-DPI screens.
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    if (skyBelow) {
        ctx.clearRect(0, 0, view.width, view.height);
    } else {
        ctx.fillStyle = 'black';
        ctx.fillRect(0, 0, view.width, view.height);
        if (options.starfield) drawStarfield(ctx, camera, view);
    }
    const overlays = options.overlays;
    // In the rotating frame the Potential overlay shows the pair's effective potential
    // (the Lagrange landscape), unless the other bodies are too heavy for it.
    const hills = overlays.potential && frame && bodies.length
        ? drawEffectivePotential(ctx, bodies, camera, view, params, frame, selected) : null;
    if (!hills?.points) drawPotential(ctx, bodies, camera, view, params, { heatmap: overlays.potential, contours: overlays.potential });

    ctx.save();
    applyCamera(ctx, camera);
    if (overlays.grid) drawSpacetimeGrid(ctx, bodies, camera, view);
    if (ghost) drawGhost(ctx, ghost, options, time, frame, camera.zoom);
    drawTrails(ctx, bodies, options, time, frame);
    drawEffects(ctx, camera.zoom, 'under', bodies);
    // Before black holes, so a hole's shadow hides particles between its horizon and
    // the shadow's edge (no light comes back out from there).
    if (particles) drawParticles(ctx, particles, camera, view);
    // Black holes (with their disks) first, so other bodies always draw on top.
    for (const body of bodies) if (body.isBlackHole) drawBlackHole(ctx, body, camera.zoom, time, relativistic);
    for (const body of bodies) if (!body.isBlackHole) drawBody(ctx, body, camera.zoom);
    drawEffects(ctx, camera.zoom, 'over', bodies);
    drawArrows(ctx, bodies, camera.zoom, overlays);
    if (selected) drawSelection(ctx, selected, camera.zoom);
    if (aim) drawAim(ctx, aim, camera.zoom, frame);
    ctx.restore();
    return { hills };
}

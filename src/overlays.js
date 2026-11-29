// Overlays: velocity and acceleration arrows, a potential heatmap with equipotential
// contours, and a "rubber sheet" spacetime grid. All read the simulation; none change it.
import { SIM } from './config.js';
import { screenToWorld, visibleBounds, worldToScreen } from './camera.js';
import { effectivePotential, jacobiConstant, lagrangePoints, pairSystem } from './lagrange.js';
import { potentialAt } from './physics.js';

// --- Potential heatmap and contours (screen space) ---

const CELL = 8; // CSS px per heatmap sample
// Magma-like ramp: transparent black → purple → pink → pale yellow.
const HEAT_RAMP = [
    [0, [0, 0, 4]],
    [0.25, [59, 15, 112]],
    [0.5, [140, 41, 129]],
    [0.75, [222, 73, 104]],
    [1, [252, 253, 191]],
];

let heat = { cols: 0, rows: 0, values: null, canvas: null, image: null, pixels: null };

function heatColor(f) {
    for (let i = 1; i < HEAT_RAMP.length; i++) {
        const [f1, c1] = HEAT_RAMP[i];
        const [f0, c0] = HEAT_RAMP[i - 1];
        if (f <= f1) {
            const k = (f - f0) / (f1 - f0);
            return c0.map((c, j) => c + (c1[j] - c) * k);
        }
    }
    return HEAT_RAMP[HEAT_RAMP.length - 1][1];
}

// 256-entry lookup of packed RGBA (premixed with the see-through alpha), so each frame
// writes one 32-bit value per cell instead of building colours. Byte order is RGBA in
// memory, i.e. ABGR as a little-endian Uint32 (every platform browsers run on).
const HEAT_LUT = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
    const f = i / 255;
    const [r, g, b] = heatColor(f).map(Math.round);
    const a = Math.round(140 * f ** 0.7); // far space stays see-through
    HEAT_LUT[i] = ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
}

// Samples value(x, y) (world coordinates) on a coarse screen grid, into heat.values.
function sampleGrid(camera, view, value) {
    const cols = Math.ceil(view.width / CELL) + 1;
    const rows = Math.ceil(view.height / CELL) + 1;
    if (heat.cols !== cols || heat.rows !== rows) {
        const canvas = document.createElement('canvas');
        canvas.width = cols;
        canvas.height = rows;
        const image = canvas.getContext('2d').createImageData(cols, rows);
        heat = { cols, rows, values: new Float32Array(cols * rows), canvas, image, pixels: new Uint32Array(image.data.buffer) };
    }
    // World position of each sample: one corner plus a step per column and per row
    // (the transform is affine, so this is exact, even in the rotating frame).
    const o = screenToWorld(camera, 0, 0);
    const ex = screenToWorld(camera, CELL, 0);
    const ey = screenToWorld(camera, 0, CELL);
    const cx = { x: ex.x - o.x, y: ex.y - o.y };
    const cy = { x: ey.x - o.x, y: ey.y - o.y };
    for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
            const wx = o.x + i * cx.x + j * cy.x;
            const wy = o.y + i * cx.y + j * cy.y;
            heat.values[j * cols + i] = value(wx, wy);
        }
    }
}

// Samples the depth −Φ (> 0). Depth is shown as log(Φ / Φ_ref), where Φ_ref is the
// potential 400 px from all the mass, so the scale adapts to the system's mass.
function samplePotential(bodies, camera, view, params) {
    sampleGrid(camera, view, (x, y) => -potentialAt(x, y, bodies, params));
    const totalMass = bodies.reduce((m, b) => m + b.mass, 0);
    return (params.G * totalMass) / 400;
}

// Colours each cell by unit(value) ∈ [0, 1] (0: see-through, 1: brightest).
function drawHeatmap(ctx, view, unit) {
    const { cols, rows, values, pixels } = heat;
    for (let k = 0; k < cols * rows; k++) {
        const f = unit(values[k]);
        pixels[k] = HEAT_LUT[f <= 0 ? 0 : f >= 1 ? 255 : (f * 255) | 0];
    }
    blitCells(ctx, heat.image, heat.canvas, cols, rows);
}

// Draws a cols × rows image stretched over the screen, one pixel per cell.
function blitCells(ctx, image, canvas, cols, rows) {
    canvas.getContext('2d').putImageData(image, 0, 0);
    ctx.save();
    // Default (bilinear) smoothing: with 8 px cells it looks the same as 'high', which
    // cost ~5 ms per frame on a Retina canvas. Samples were taken at cell corners
    // (i·CELL), but a stretched pixel shows its value at its centre, so shift by half a
    // cell to line the heatmap up with the bodies and the contours.
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(canvas, -CELL / 2, -CELL / 2, cols * CELL, rows * CELL);
    ctx.restore();
}

// Contour lines of heat.values by marching squares, at each of `levels`, in one stroke.
// Corners: a = top-left (8), b = top-right (4), c = bottom-right (2), d = bottom-left (1).
// Only the edges a case needs are computed, and nothing is allocated per cell.
function drawContours(ctx, levels, strokeStyle, lineWidth = 1) {
    const { cols, rows, values } = heat;
    const seg = (x1, y1, x2, y2) => { ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); };
    ctx.save();
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    for (const L of levels) {
        for (let j = 0; j < rows - 1; j++) {
            for (let i = 0; i < cols - 1; i++) {
                const a = values[j * cols + i];
                const b = values[j * cols + i + 1];
                const c = values[(j + 1) * cols + i + 1];
                const d = values[(j + 1) * cols + i];
                const index = (a > L ? 8 : 0) | (b > L ? 4 : 0) | (c > L ? 2 : 0) | (d > L ? 1 : 0);
                if (index === 0 || index === 15) continue;
                const x = i * CELL;
                const y = j * CELL;
                // Crossing points on each edge, by linear interpolation. Each is used only
                // when its two corners straddle L, so the divisor is never zero.
                const topX = () => x + (CELL * (L - a)) / (b - a);
                const rightY = () => y + (CELL * (L - b)) / (c - b);
                const bottomX = () => x + (CELL * (L - d)) / (c - d);
                const leftY = () => y + (CELL * (L - a)) / (d - a);
                switch (index) {
                    case 1: case 14: seg(x, leftY(), bottomX(), y + CELL); break;
                    case 2: case 13: seg(bottomX(), y + CELL, x + CELL, rightY()); break;
                    case 3: case 12: seg(x, leftY(), x + CELL, rightY()); break;
                    case 4: case 11: seg(topX(), y, x + CELL, rightY()); break;
                    case 6: case 9: seg(topX(), y, bottomX(), y + CELL); break;
                    case 7: case 8: seg(x, leftY(), topX(), y); break;
                    case 5: case 10: {
                        // Saddle: the cell's average decides which diagonal is connected.
                        const highCentre = (a + b + c + d) / 4 > L;
                        if ((index === 5) === highCentre) {
                            seg(x, leftY(), topX(), y); seg(bottomX(), y + CELL, x + CELL, rightY());
                        } else {
                            seg(topX(), y, x + CELL, rightY()); seg(x, leftY(), bottomX(), y + CELL);
                        }
                        break;
                    }
                }
            }
        }
    }
    ctx.stroke();
    ctx.restore();
}

// Draws the heatmap and/or contours in screen space (before the camera transform).
// params: the run's parameters (softening and relativistic mode shape the potential).
export function drawPotential(ctx, bodies, camera, view, params, { heatmap, contours }) {
    if (!bodies.length || (!heatmap && !contours)) return;
    const ref = samplePotential(bodies, camera, view, params);
    const logRef = Math.log(ref);
    if (heatmap) drawHeatmap(ctx, view, (v) => (Math.log(v) - logRef + 1.5) / 6);
    // Equipotentials at depths ref × 2^(k/2): every second line is twice as deep.
    if (contours) drawContours(ctx, Array.from({ length: 15 }, (_, k) => ref * 2 ** (k / 2)), 'rgba(255, 255, 255, 0.2)');
}

// --- Effective potential in the rotating frame (screen space) ---

// The restricted three-body picture holds only while everything but the pair is light:
// at most this fraction of the pair's mass. Heavier, and the ordinary potential is shown.
export const RESTRICTED_MAX_RATIO = 0.01;

let forbiddenCache = { cols: 0, rows: 0, canvas: null, image: null, pixels: null, hatch: null, pattern: null };

// The diagonal hatching of a forbidden region.
function hatchPattern(ctx) {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 8;
    const t = tile.getContext('2d');
    t.fillStyle = 'rgba(4, 5, 10, 0.45)';
    t.fillRect(0, 0, 8, 8);
    t.strokeStyle = 'rgba(143, 179, 255, 0.35)';
    t.lineWidth = 1;
    t.beginPath();
    t.moveTo(-2, 10); t.lineTo(10, -2);
    t.moveTo(-2, 2); t.lineTo(2, -2);
    t.moveTo(6, 10); t.lineTo(10, 6);
    t.stroke();
    return ctx.createPattern(tile, 'repeat');
}

// Hatches the cells where heat.values > level (the selected body's forbidden region).
function drawForbidden(ctx, view, level) {
    const { cols, rows, values } = heat;
    const cache = forbiddenCache;
    if (cache.cols !== cols || cache.rows !== rows) {
        const canvas = document.createElement('canvas');
        canvas.width = cols;
        canvas.height = rows;
        const image = canvas.getContext('2d').createImageData(cols, rows);
        Object.assign(cache, { cols, rows, canvas, image, pixels: new Uint32Array(image.data.buffer) });
    }
    for (let k = 0; k < cols * rows; k++) cache.pixels[k] = values[k] > level ? 0xffffffff : 0;
    const w = Math.round(view.width * view.dpr);
    const h = Math.round(view.height * view.dpr);
    cache.hatch ??= document.createElement('canvas');
    const hatch = cache.hatch;
    if (hatch.width !== w || hatch.height !== h) { hatch.width = w; hatch.height = h; }
    const hctx = hatch.getContext('2d');
    cache.pattern ??= hatchPattern(hctx);
    hctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    hctx.globalCompositeOperation = 'source-over';
    hctx.clearRect(0, 0, view.width, view.height);
    // The mask, smoothed over the cells, then the hatching kept only where it's opaque.
    blitCells(hctx, cache.image, cache.canvas, cols, rows);
    hctx.globalCompositeOperation = 'source-in';
    hctx.fillStyle = cache.pattern;
    hctx.fillRect(0, 0, view.width, view.height);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(hatch, 0, 0);
    ctx.restore();
}

// Draws the effective potential Φ_eff of the frame's pair (see lagrange.js) as a
// landscape: the hills around L4 and L5 brightest, the saddles L1–L3 where the contour
// lines cross, the wells round the bodies and the far outside fading out. Marks the
// Lagrange points, and, with a light body selected, hatches where its Jacobi constant
// forbids it to go. Draws nothing and returns { reason } if there's no landscape to
// show: 'heavy' (the other bodies weigh more than RESTRICTED_MAX_RATIO of the pair) or
// 'degenerate' (the pair isn't turning, or the lighter body is so small against the
// softening length that L1/L2 don't exist). Otherwise returns { points, jacobi,
// forbidden } (jacobi: the selected body's, or null; forbidden: whether any region is
// forbidden to it).
// frame: { omega, pair: [a, b] }.
export function drawEffectivePotential(ctx, bodies, camera, view, params, frame, selected) {
    // Heavier first (masses can be edited after the frame was set).
    const [a, b] = frame.pair[0].mass >= frame.pair[1].mass ? frame.pair : [frame.pair[1], frame.pair[0]];
    const pairMass = a.mass + b.mass;
    const rest = bodies.reduce((m, x) => (x === a || x === b ? m : m + x.mass), 0);
    if (rest > RESTRICTED_MAX_RATIO * pairMass) return { reason: 'heavy' };
    const d = Math.hypot(b.position.x - a.position.x, b.position.y - a.position.y);
    const kepler = Math.sqrt((params.G * pairMass) / d ** 3);
    if (!(Math.abs(frame.omega) > 0.05 * kepler)) return { reason: 'degenerate' };
    const sys = pairSystem(a, b, frame.omega, params);
    const points = lagrangePoints(sys);
    if (points.length !== 5) return { reason: 'degenerate' };
    const at = (name) => points.find((p) => p.name === name).phi;
    const l1 = at('L1');
    const top = Math.max(at('L4'), at('L5'));
    const span = top - l1;
    if (!(span > 0)) return { reason: 'degenerate' };

    sampleGrid(camera, view, (x, y) => effectivePotential(x, y, sys));
    // L1's height → 0.3, the hilltops → 1; below L1 fades out over 0.4 of the span.
    drawHeatmap(ctx, view, (v) => 0.3 + (0.7 * (v - l1)) / span);
    // Contours: the critical levels through L1, L2 and L3 (these separate the regions a
    // body can be confined to) brighter, and a few more above and below.
    const critical = ['L1', 'L2', 'L3'].map(at).filter((v) => v !== undefined);
    const others = [];
    for (let k = 1; k <= 6; k++) others.push(l1 - k * 0.5 * span);
    for (const f of [0.35, 0.7]) others.push(at('L3') + f * (top - at('L3')));
    drawContours(ctx, others, 'rgba(255, 255, 255, 0.16)');
    drawContours(ctx, critical, 'rgba(255, 255, 255, 0.42)');

    let jacobi = null;
    let forbidden = false;
    if (selected && selected !== a && selected !== b && bodies.includes(selected)) {
        jacobi = jacobiConstant(selected, sys);
        forbidden = jacobi < top; // above every hilltop, nothing is forbidden
        if (forbidden) {
            drawForbidden(ctx, view, jacobi);
            drawContours(ctx, [jacobi], 'rgba(143, 179, 255, 0.9)', 1.5);
        }
    }

    // The Lagrange points: a small cross and a label each.
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.lineWidth = 1.2;
    ctx.font = '11px ui-monospace, Menlo, monospace';
    ctx.textBaseline = 'bottom';
    ctx.beginPath();
    for (const p of points) {
        const sp = worldToScreen(camera, p.x, p.y);
        ctx.moveTo(sp.x - 4, sp.y); ctx.lineTo(sp.x + 4, sp.y);
        ctx.moveTo(sp.x, sp.y - 4); ctx.lineTo(sp.x, sp.y + 4);
        ctx.fillText(p.name, sp.x + 5, sp.y - 3);
    }
    ctx.stroke();
    ctx.restore();
    return { points, jacobi, forbidden };
}

// --- Spacetime grid (world space) ---

const GRID_SCREEN_SPACING = 44; // px between grid lines on screen
const SAG = 0.18;               // how strongly points are pulled into wells
const MAX_PULL = 0.7;           // never pull a point more than 70% of the way to a mass

// A visual metaphor (the "rubber sheet"), not a measurement: each grid point is pulled
// towards every mass by SAG × G·m / (r + 1), clamped so lines never cross a mass.
function sag(x, y, bodies) {
    let dx = 0;
    let dy = 0;
    for (const b of bodies) {
        const ox = b.position.x - x;
        const oy = b.position.y - y;
        const r = Math.hypot(ox, oy);
        if (r < 1e-6) continue;
        const pull = Math.min((SAG * SIM.G * b.mass) / (r + 1), MAX_PULL * r);
        dx += (ox / r) * pull;
        dy += (oy / r) * pull;
    }
    return [x + dx, y + dy];
}

export function drawSpacetimeGrid(ctx, bodies, camera, view) {
    const z = camera.zoom;
    const spacing = GRID_SCREEN_SPACING / z;
    const step = spacing / 4;
    const box = visibleBounds(camera, view);
    const x0 = Math.floor(box.x0 / spacing) * spacing - spacing;
    const y0 = Math.floor(box.y0 / spacing) * spacing - spacing;
    const x1 = box.x1 + spacing;
    const y1 = box.y1 + spacing;
    // Guard: far from the origin at high zoom, adding `step` can stop changing the
    // coordinate (floating-point precision), and the loops below would never end.
    if (x0 + step === x0 || y0 + step === y0 || (x1 - x0) / step > 4000 || (y1 - y0) / step > 4000) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(120, 160, 255, 0.22)';
    ctx.lineWidth = 1 / z;
    ctx.beginPath();
    for (let x = x0; x <= x1; x += spacing) {
        for (let y = y0; y <= y1; y += step) {
            const [px, py] = sag(x, y, bodies);
            if (y === y0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
    }
    for (let y = y0; y <= y1; y += spacing) {
        for (let x = x0; x <= x1; x += step) {
            const [px, py] = sag(x, y, bodies);
            if (x === x0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
    }
    ctx.stroke();
    ctx.restore();
}

// --- Arrows (world space) ---

const VELOCITY_STEPS = 10;  // a velocity arrow points to where the body will be ~10 steps on
const MAX_ARROW_PX = 160;
const ACCEL_REF = 0.002;    // accelerations are log-scaled relative to this
const ACCEL_PX = 20;        // screen px per decade of acceleration

function arrow(ctx, x, y, dx, dy, zoom) {
    const len = Math.hypot(dx, dy);
    if (len * zoom < 3) return;
    const ux = dx / len;
    const uy = dy / len;
    const head = 6 / zoom;
    const ex = x + dx;
    const ey = y + dy;
    ctx.moveTo(x, y);
    ctx.lineTo(ex, ey);
    ctx.moveTo(ex - ux * head - uy * head * 0.5, ey - uy * head + ux * head * 0.5);
    ctx.lineTo(ex, ey);
    ctx.lineTo(ex - ux * head + uy * head * 0.5, ey - uy * head - ux * head * 0.5);
}

export function drawArrows(ctx, bodies, zoom, { velocity, acceleration }) {
    ctx.save();
    ctx.lineWidth = 1.5 / zoom;
    ctx.lineCap = 'round';
    if (velocity) {
        ctx.strokeStyle = 'rgba(120, 220, 255, 0.9)';
        ctx.beginPath();
        for (const b of bodies) {
            const v = b.velocity;
            const len = Math.min(v.magnitude * VELOCITY_STEPS, MAX_ARROW_PX / zoom);
            const s = v.magnitude > 0 ? len / v.magnitude : 0;
            arrow(ctx, b.position.x, b.position.y, v.x * s, v.y * s, zoom);
        }
        ctx.stroke();
    }
    if (acceleration) {
        ctx.strokeStyle = 'rgba(255, 140, 90, 0.9)';
        ctx.beginPath();
        for (const b of bodies) {
            const a = b.acceleration;
            const mag = a.magnitude;
            if (mag === 0) continue;
            const len = Math.min(ACCEL_PX * Math.log10(1 + mag / ACCEL_REF), MAX_ARROW_PX) / zoom;
            arrow(ctx, b.position.x, b.position.y, (a.x / mag) * len, (a.y / mag) * len, zoom);
        }
        ctx.stroke();
    }
    ctx.restore();
}

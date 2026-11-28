// Overlays: velocity and acceleration arrows, a potential heatmap with equipotential
// contours, and a "rubber sheet" spacetime grid. All read the simulation; none change it.
import { SIM } from './config.js';
import { screenToWorld, visibleBounds } from './camera.js';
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

// Samples Φ on a coarse screen grid. Depth is shown as log(Φ / Φ_ref), where Φ_ref is
// the potential 400 px from all the mass, so the scale adapts to the system's mass.
function samplePotential(bodies, camera, view, params) {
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
            heat.values[j * cols + i] = -potentialAt(wx, wy, bodies, params); // depth, > 0
        }
    }
    const totalMass = bodies.reduce((m, b) => m + b.mass, 0);
    return (params.G * totalMass) / 400;
}

function drawHeatmap(ctx, view, ref) {
    const { cols, rows, values, image, pixels } = heat;
    const logRef = Math.log(ref);
    for (let k = 0; k < cols * rows; k++) {
        const f = (Math.log(values[k]) - logRef + 1.5) / 6;
        pixels[k] = HEAT_LUT[f <= 0 ? 0 : f >= 1 ? 255 : (f * 255) | 0];
    }
    heat.canvas.getContext('2d').putImageData(image, 0, 0);
    ctx.save();
    // Default (bilinear) smoothing: with 8 px cells it looks the same as 'high', which
    // cost ~5 ms per frame on a Retina canvas. Samples were taken at cell corners
    // (i·CELL), but a stretched pixel shows its value at its centre, so shift by half a
    // cell to line the heatmap up with the bodies and the contours.
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(heat.canvas, -CELL / 2, -CELL / 2, cols * CELL, rows * CELL);
    ctx.restore();
}

// Equipotential lines by marching squares, at depths ref × 2^(k/2): every second line
// is twice as deep as the one before. Corners: a = top-left (8), b = top-right (4),
// c = bottom-right (2), d = bottom-left (1). Only the edges a case needs are computed,
// and nothing is allocated per cell.
function drawContours(ctx, ref) {
    const { cols, rows, values } = heat;
    const seg = (x1, y1, x2, y2) => { ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); };
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let level = 0; level <= 14; level++) {
        const L = ref * 2 ** (level / 2);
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
    if (heatmap) drawHeatmap(ctx, view, ref);
    if (contours) drawContours(ctx, ref);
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

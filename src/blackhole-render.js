// Face-on black hole: halo, accretion disk, shadow and photon ring.
// We look straight down on the orbital plane, so the disk is seen face-on (not the
// lensed, edge-on look from films). Radii are in units of the horizon r_s.
// The disk is purely visual: its particles never enter the physics.
import { SIM } from './config.js';

export const SHADOW = Math.sqrt(27) / 2; // ≈ 2.6 r_s: the photon sphere's apparent size
const DISK_INNER = 3;             // innermost stable circular orbit
const DISK_OUTER = 7;
const HALO = 10;
const PARTICLES = 400;
const COLOR_BANDS = 8;            // particles are batched into bands of similar temperature
const MAX_ARC = 0.9;              // radians; longest motion streak
// Temperature at the outer edge, relative to the inner edge: T ∝ r^(−3/4).
const T_OUTER = (DISK_INNER / DISK_OUTER) ** 0.75; // ≈ 0.53

// Colour ramp for thin-disk temperature T ∝ r^(−3/4), normalised so T = 1 at the
// inner edge and T_OUTER ≈ 0.53 at the outer edge: hot blue-white inside, orange-red outside.
const RAMP = [
    [0.53, [255, 96, 32]],
    [0.65, [255, 168, 80]],
    [0.8, [255, 226, 180]],
    [1.0, [210, 228, 255]],
];

function rampColor(t) {
    for (let i = 1; i < RAMP.length; i++) {
        const [t1, c1] = RAMP[i];
        const [t0, c0] = RAMP[i - 1];
        if (t <= t1) {
            const f = Math.max(0, (t - t0) / (t1 - t0));
            return c0.map((c, k) => Math.round(c + (c1[k] - c) * f));
        }
    }
    return RAMP[RAMP.length - 1][1];
}

const disks = new WeakMap(); // body -> disk state

// Builds a disk sized to the hole's current horizon. More particles sit near the
// inner edge, where a real disk is densest and brightest.
function buildDisk(body) {
    const r = new Float32Array(PARTICLES);
    const angle = new Float32Array(PARTICLES);
    const band = new Uint8Array(PARTICLES);
    for (let i = 0; i < PARTICLES; i++) {
        const u = Math.random() ** 1.6; // bias toward the inner edge
        const rr = DISK_INNER + (DISK_OUTER - DISK_INNER) * u;
        r[i] = rr * body.radius;
        angle[i] = Math.random() * Math.PI * 2;
        const t = (rr / DISK_INNER) ** -0.75;
        const b = Math.floor(((t - T_OUTER) / (1 - T_OUTER)) * COLOR_BANDS);
        band[i] = Math.min(COLOR_BANDS - 1, Math.max(0, b));
    }
    // Per-band colour and opacity: emitted flux ∝ T⁴, so the inner bands dominate.
    const styles = [];
    for (let b = 0; b < COLOR_BANDS; b++) {
        const t = T_OUTER + ((b + 0.5) / COLOR_BANDS) * (1 - T_OUTER);
        const [cr, cg, cb] = rampColor(t);
        styles.push({ color: `rgb(${cr}, ${cg}, ${cb})`, alpha: 0.25 + 0.75 * t ** 4 });
    }
    return { rs: body.radius, r, angle, band, styles, lastTime: null, lastArc: new Float32Array(PARTICLES) };
}

// A body gets a disk the first time it's drawn as a hole (including a body that
// became one by merging). When its horizon grows (it swallowed something), the
// existing disk is scaled rather than rebuilt, so particles don't jump.
function diskFor(body) {
    let disk = disks.get(body);
    if (!disk) {
        disk = buildDisk(body);
        disks.set(body, disk);
    } else if (disk.rs !== body.radius) {
        const scale = body.radius / disk.rs;
        for (let i = 0; i < disk.r.length; i++) disk.r[i] *= scale;
        disk.rs = body.radius;
    }
    return disk;
}

// Advances particles by the simulation time since the last frame, at the circular-
// orbit angular speed of the gravity in use: ω = √(G·M·r) / (r·(r − r_s)), which is
// Keplerian √(G·M / r³) with r_s = 0 and Paczyński–Wiita in relativistic mode (up to
// 1.5× faster at the inner edge). The angle swept this frame becomes the particle's
// streak, so motion blur is physical: long at the fast inner edge, a dot when paused.
function advance(disk, body, time, relativistic) {
    const dt = disk.lastTime === null || time < disk.lastTime ? 0 : time - disk.lastTime;
    disk.lastTime = time;
    const gm = SIM.G * body.mass;
    const rs = relativistic ? disk.rs : 0;
    for (let i = 0; i < disk.r.length; i++) {
        const r = disk.r[i];
        const sweep = (Math.sqrt(gm * r) / (r * (r - rs))) * dt;
        disk.angle[i] = (disk.angle[i] + sweep) % (Math.PI * 2);
        disk.lastArc[i] = Math.min(sweep, MAX_ARC);
    }
}

function drawDisk(ctx, disk, x, y, zoom) {
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(disk.rs * 0.09, 1.2 / zoom);
    for (let b = 0; b < COLOR_BANDS; b++) {
        ctx.beginPath();
        for (let i = 0; i < disk.r.length; i++) {
            if (disk.band[i] !== b) continue;
            const r = disk.r[i];
            // Arc trails behind the particle. Angle increases along the orbit, the same
            // sense as the planets (clockwise on screen, since canvas y points down).
            // A minimum length keeps paused particles visible.
            const end = disk.angle[i];
            const start = end - Math.max(disk.lastArc[i], 0.02);
            ctx.moveTo(x + r * Math.cos(start), y + r * Math.sin(start));
            ctx.arc(x, y, r, start, end);
        }
        ctx.globalAlpha = disk.styles[b].alpha;
        ctx.strokeStyle = disk.styles[b].color;
        ctx.stroke();
    }
    ctx.globalAlpha = 1;
}

// Draws one black hole. `time` is the simulation time (in steps), which drives the
// disk; `relativistic` picks the matching orbital speed.
export function drawBlackHole(ctx, body, zoom, time, relativistic) {
    const { x, y } = body.position;
    const rs = body.radius;
    const disk = diskFor(body);
    advance(disk, body, time, relativistic);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter'; // light adds up, like real emission

    // Faint warm halo: scattered light around the disk.
    const halo = ctx.createRadialGradient(x, y, SHADOW * rs, x, y, HALO * rs);
    halo.addColorStop(0, 'rgba(255, 150, 70, 0.22)');
    halo.addColorStop(0.35, 'rgba(255, 110, 40, 0.08)');
    halo.addColorStop(1, 'rgba(255, 90, 30, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y, HALO * rs, 0, Math.PI * 2);
    ctx.fill();

    drawDisk(ctx, disk, x, y, zoom);

    // Shadow: nothing escapes from inside it, so it's pure black over everything.
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.arc(x, y, SHADOW * rs, 0, Math.PI * 2);
    ctx.fill();

    // Photon ring: light orbiting at the shadow's edge. A soft wide stroke under a
    // thin bright one reads as a slightly blurred ring.
    ctx.globalCompositeOperation = 'lighter';
    ctx.beginPath();
    ctx.arc(x, y, SHADOW * rs, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 190, 120, 0.25)';
    ctx.lineWidth = Math.max(rs * 0.35, 2 / zoom);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 236, 210, 0.95)';
    ctx.lineWidth = Math.max(rs * 0.08, 1 / zoom);
    ctx.stroke();

    ctx.restore();
}

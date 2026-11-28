// Drawing and trail bookkeeping. Trails are visual state, so they live here
// (keyed by body) rather than on the physics objects.

const TRAIL_LENGTH = { normal: 50, white: 200 };
const BLACK_HOLE_GLOW = '255, 150, 60'; // rgb, interim look until Stage 3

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
    if (body.isBlackHole) return `rgb(${BLACK_HOLE_GLOW})`;
    return body.color;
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
// pixels: a mass-10 planet is physically ~1.3 px across. Also used for picking.
export function drawnRadius(body, zoom) {
    return Math.max(body.radius, MIN_SCREEN_RADIUS / zoom);
}

// Interim black-hole look: warm halo, black disk, thin bright rim.
function drawBlackHole(ctx, body, zoom) {
    const { x, y } = body.position;
    const r = drawnRadius(body, zoom);
    const halo = ctx.createRadialGradient(x, y, r * 0.8, x, y, r * 3);
    halo.addColorStop(0, `rgba(${BLACK_HOLE_GLOW}, 0.7)`);
    halo.addColorStop(1, `rgba(${BLACK_HOLE_GLOW}, 0)`);
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y, r * 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = 'black';
    ctx.fill();
    ctx.strokeStyle = `rgba(${BLACK_HOLE_GLOW}, 0.9)`;
    ctx.stroke();
}

function drawBody(ctx, body, zoom) {
    if (body.isBlackHole) {
        drawBlackHole(ctx, body, zoom);
        return;
    }
    ctx.beginPath();
    ctx.arc(body.position.x, body.position.y, drawnRadius(body, zoom), 0, Math.PI * 2);
    ctx.fillStyle = body.color;
    ctx.fill();
}

function drawInformation(ctx, bodies) {
    ctx.font = '12px Arial';
    let y = 20;
    bodies.forEach((body, index) => {
        ctx.fillStyle = body.isBlackHole ? `rgb(${BLACK_HOLE_GLOW})` : body.color;
        ctx.fillText(`${body.name ?? `Body ${index + 1}`}:`, 10, y);
        ctx.fillStyle = 'white';
        ctx.fillText(`Mass: ${body.mass.toFixed(2)}`, 20, y + 15);
        ctx.fillText(`Vel: (${body.velocity.x.toFixed(2)}, ${body.velocity.y.toFixed(2)})`, 20, y + 30);
        ctx.fillText(`Pos: (${body.position.x.toFixed(2)}, ${body.position.y.toFixed(2)})`, 20, y + 45);
        y += 60;
    });
}

// view: { width, height, dpr }; width/height in CSS pixels.
export function drawFrame(ctx, bodies, camera, options, view) {
    // Map CSS pixels to device pixels so drawing is sharp on high-DPI screens.
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.fillStyle = 'black';
    ctx.fillRect(0, 0, view.width, view.height);

    ctx.save();
    ctx.translate(camera.x, camera.y);
    ctx.scale(camera.zoom, camera.zoom);
    for (const body of bodies) drawTrail(ctx, body, options);
    for (const body of bodies) drawBody(ctx, body, camera.zoom);
    ctx.restore();

    drawInformation(ctx, bodies);
}

// Drawing and trail bookkeeping. Trails are visual state, so they live here
// (keyed by body) rather than on the physics objects.

const TRAIL_LENGTH = { normal: 50, white: 200 };
const HORIZONTAL_TRAIL_LENGTH = 500;

const trails = new WeakMap(); // body -> { points: [{x, y}], xs: [x] }

function trailFor(body) {
    let t = trails.get(body);
    if (!t) {
        t = { points: [], xs: [] };
        trails.set(body, t);
    }
    return t;
}

// Records each body's current position. Call once per simulation step, before moving.
export function recordTrails(bodies, options) {
    const maxLength = options.whiteTracers ? TRAIL_LENGTH.white : TRAIL_LENGTH.normal;
    for (const body of bodies) {
        const t = trailFor(body);
        t.points.push({ x: body.position.x, y: body.position.y });
        if (t.points.length > maxLength) t.points.shift();
        t.xs.push(body.position.x);
        if (t.xs.length > HORIZONTAL_TRAIL_LENGTH) t.xs.shift();
    }
}

function drawBody(ctx, body, index, options) {
    const t = trailFor(body);

    if (t.points.length > 0) {
        ctx.beginPath();
        ctx.moveTo(t.points[0].x, t.points[0].y);
        for (const pos of t.points) ctx.lineTo(pos.x, pos.y);
        ctx.strokeStyle = options.whiteTracers ? 'white' : body.color;
        ctx.stroke();
    }

    if (options.horizontalTracers && t.xs.length > 0) {
        ctx.beginPath();
        const y = (index + 1) * 20;
        ctx.moveTo(t.xs[0], y);
        for (let i = 1; i < t.xs.length; i++) ctx.lineTo(t.xs[i], y);
        ctx.strokeStyle = body.color;
        ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(body.position.x, body.position.y, body.radius, 0, Math.PI * 2);
    ctx.fillStyle = body.isBlackHole ? 'black' : body.color;
    ctx.fill();
}

function drawInformation(ctx, bodies) {
    ctx.font = '12px Arial';
    let y = 20;
    bodies.forEach((body, index) => {
        if (body.isBlackHole) return;
        ctx.fillStyle = body.color;
        ctx.fillText(`Body ${index + 1}:`, 10, y);
        ctx.fillStyle = 'white';
        ctx.fillText(`Mass: ${body.mass.toFixed(2)}`, 20, y + 15);
        ctx.fillText(`Vel: (${body.velocity.x.toFixed(2)}, ${body.velocity.y.toFixed(2)})`, 20, y + 30);
        ctx.fillText(`Pos: (${body.position.x.toFixed(2)}, ${body.position.y.toFixed(2)})`, 20, y + 45);
        y += 60;
    });
}

export function drawFrame(ctx, bodies, camera, options) {
    const { width, height } = ctx.canvas;
    ctx.fillStyle = options.whiteTracers ? 'rgba(0, 0, 0, 0.1)' : 'rgba(0, 0, 0, 0.2)';
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.translate(camera.x, camera.y);
    ctx.scale(camera.zoom, camera.zoom);
    bodies.forEach((body, index) => drawBody(ctx, body, index, options));
    ctx.restore();

    drawInformation(ctx, bodies);
}

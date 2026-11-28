// The view transform between world and screen (CSS px), shared by drawing, input,
// overlays and the lensing sky.
//
// camera: { x, y, zoom, angle, pivot: { x, y } }
//   screen = (x, y) + zoom · (pivot + R(−angle) · (p − pivot))
// With angle 0 this is the plain screen = (x, y) + zoom · p used before. In the
// rotating frame, angle grows as Ω·t and pivot is the barycentre of the pair being
// followed, so that pair holds still on screen.

export function worldToScreen(camera, x, y) {
    const { pivot, zoom } = camera;
    const c = Math.cos(camera.angle);
    const s = Math.sin(camera.angle);
    const dx = x - pivot.x;
    const dy = y - pivot.y;
    // R(−a) = [[c, s], [−s, c]]
    return {
        x: camera.x + zoom * (pivot.x + c * dx + s * dy),
        y: camera.y + zoom * (pivot.y - s * dx + c * dy),
    };
}

export function screenToWorld(camera, x, y) {
    const { pivot, zoom } = camera;
    const c = Math.cos(camera.angle);
    const s = Math.sin(camera.angle);
    const qx = (x - camera.x) / zoom - pivot.x;
    const qy = (y - camera.y) / zoom - pivot.y;
    // R(a) = [[c, −s], [s, c]]
    return { x: pivot.x + c * qx - s * qy, y: pivot.y + s * qx + c * qy };
}

// Sets up a 2D context (already scaled for the device pixel ratio) to draw in world
// coordinates.
export function applyCamera(ctx, camera) {
    ctx.translate(camera.x, camera.y);
    ctx.scale(camera.zoom, camera.zoom);
    if (camera.angle) {
        ctx.translate(camera.pivot.x, camera.pivot.y);
        ctx.rotate(-camera.angle);
        ctx.translate(-camera.pivot.x, -camera.pivot.y);
    }
}

// The world-space bounding box of the screen (which is rotated in the rotating frame).
export function visibleBounds(camera, view) {
    const corners = [[0, 0], [view.width, 0], [0, view.height], [view.width, view.height]]
        .map(([x, y]) => screenToWorld(camera, x, y));
    return {
        x0: Math.min(...corners.map((p) => p.x)),
        y0: Math.min(...corners.map((p) => p.y)),
        x1: Math.max(...corners.map((p) => p.x)),
        y1: Math.max(...corners.map((p) => p.y)),
    };
}

// Moves the camera so world point (x, y) lands at screen point (sx, sy).
export function placeAt(camera, x, y, sx, sy) {
    const now = worldToScreen(camera, x, y);
    camera.x += sx - now.x;
    camera.y += sy - now.y;
}

// The rotating frame's view of a recorded point (trails, predicted paths): a point
// from time t is rotated about the pivot by Ω·(now − t), so that drawn under the
// current camera it sits where the rotating frame saw it. Its velocity becomes the
// rotating-frame velocity, R(Δ)·(v − Ω × (p − pivot)), so Hermite curves stay smooth.
// frame: { omega, pivot, time } or null (inertial: points unchanged).
export function framePoint(frame, p) {
    if (!frame) return p;
    const d = frame.omega * (frame.time - p.t);
    const c = Math.cos(d);
    const s = Math.sin(d);
    const rx = p.x - frame.pivot.x;
    const ry = p.y - frame.pivot.y;
    // Velocity relative to the rotating frame (Ω × r = (−Ω·ry, Ω·rx)).
    const ux = p.vx + frame.omega * ry;
    const uy = p.vy - frame.omega * rx;
    return {
        x: frame.pivot.x + c * rx - s * ry,
        y: frame.pivot.y + s * rx + c * ry,
        vx: c * ux - s * uy,
        vy: s * ux + c * uy,
        t: p.t,
    };
}

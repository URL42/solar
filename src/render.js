// Frame drawing: background, trails, black holes, stars and planets.
import { SHADOW, drawBlackHole } from './blackhole-render.js';
import { drawStar } from './star-render.js';
import { drawEffects } from './effects.js';
import { drawArrows, drawPotential, drawSpacetimeGrid } from './overlays.js';
import { drawStarfield } from './starfield.js';
import { drawTrails } from './trails.js';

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
// skyBelow: the lensed WebGL sky is drawn underneath, so leave the background clear.
export function drawFrame(ctx, bodies, camera, options, view, time, relativistic, skyBelow) {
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
    drawPotential(ctx, bodies, camera, view, relativistic, { heatmap: overlays.potential, contours: overlays.potential });

    ctx.save();
    ctx.translate(camera.x, camera.y);
    ctx.scale(camera.zoom, camera.zoom);
    if (overlays.grid) drawSpacetimeGrid(ctx, bodies, camera, view);
    drawTrails(ctx, bodies, options, time);
    drawEffects(ctx, camera.zoom, 'under', bodies);
    // Black holes (with their disks) first, so other bodies always draw on top.
    for (const body of bodies) if (body.isBlackHole) drawBlackHole(ctx, body, camera.zoom, time, relativistic);
    for (const body of bodies) if (!body.isBlackHole) drawBody(ctx, body, camera.zoom);
    drawEffects(ctx, camera.zoom, 'over', bodies);
    drawArrows(ctx, bodies, camera.zoom, overlays);
    ctx.restore();
}

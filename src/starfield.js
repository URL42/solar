// Procedural background stars in three parallax layers. Each layer is rendered once
// into a tile and drawn as a repeating pattern, so a frame costs three fills.
import { kelvinToRgb } from './star-render.js';

// Each layer gets a different tile size (CSS px) that doesn't divide into the others,
// so the repeats never line up across layers and the tiling doesn't read as a grid.
export const LAYERS = [
    // depth: how much the layer follows camera pans (0 = fixed at infinity)
    { depth: 0.02, tile: 512, count: 260, size: [0.35, 0.8], alpha: [0.25, 0.6], seed: 11 },
    { depth: 0.05, tile: 797, count: 220, size: [0.5, 1.1], alpha: [0.35, 0.8], seed: 23 },
    { depth: 0.1, tile: 1231, count: 160, size: [0.8, 1.5], alpha: [0.6, 1.0], seed: 37 },
];
export const ZOOM_PARALLAX = 0.15; // fraction of a layer's depth applied to zoom
// Tiles are rendered at most at 2× resolution: the stars are sub-pixel points, and at
// 3× the largest tile alone would be ~55 MB.

// Small deterministic PRNG (mulberry32), so the sky is the same on every load.
function rng(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// Mostly white to yellow-white (70% at 4500–7500 K), some orange-red (15%) and a few
// hot blue-white stars (15%), like a real sky seen by eye.
function randomTemperature(rand) {
    const u = rand();
    return u < 0.15 ? 3200 + rand() * 1300 : u < 0.85 ? 4500 + rand() * 3000 : 7500 + rand() * 12000;
}

export function buildTile(layer, dpr) {
    const TILE = layer.tile;
    const tile = document.createElement('canvas');
    tile.width = tile.height = Math.round(TILE * dpr);
    const c = tile.getContext('2d');
    // Scale by the exact pixel/CSS ratio (not dpr), so the wrap point lands on the
    // tile's real edge even when TILE × dpr isn't a whole number (e.g. DPR 1.5).
    const k = tile.width / TILE;
    c.scale(k, k);
    const rand = rng(layer.seed);
    const lerp = ([a, b], f) => a + (b - a) * f;
    for (let i = 0; i < layer.count; i++) {
        const x = rand() * TILE;
        const y = rand() * TILE;
        const size = lerp(layer.size, rand() ** 2);
        const alpha = lerp(layer.alpha, rand());
        const [r, g, b] = kelvinToRgb(randomTemperature(rand));
        // Draw wrapped copies near the edges so the tile repeats seamlessly.
        for (const dx of [-TILE, 0, TILE]) {
            for (const dy of [-TILE, 0, TILE]) {
                const px = x + dx;
                const py = y + dy;
                const reach = size * 3 + 1; // star plus its halo
                if (px < -reach || px > TILE + reach || py < -reach || py > TILE + reach) continue;
                if (size > 1.2) {
                    // Brighter stars get a faint halo.
                    const halo = c.createRadialGradient(px, py, 0, px, py, size * 3);
                    halo.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${alpha * 0.35})`);
                    halo.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
                    c.fillStyle = halo;
                    c.fillRect(px - size * 3, py - size * 3, size * 6, size * 6);
                }
                c.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha})`;
                c.beginPath();
                c.arc(px, py, size, 0, Math.PI * 2);
                c.fill();
            }
        }
    }
    return tile;
}

let cache = { dpr: 0, ctx: null, patterns: [] };

// Where a layer's tile pattern sits on screen: origin (CSS px) and how many CSS px one
// tile spans. Shared with the WebGL sky (sky.js) so both draw the identical sky.
export function layerPlacement(layer, camera, view) {
    const cx = view.width / 2;
    const cy = view.height / 2;
    const s = camera.zoom ** (layer.depth * ZOOM_PARALLAX);
    return {
        x: cx + (camera.x - cx) * layer.depth,
        y: cy + (camera.y - cy) * layer.depth,
        span: s * layer.tile,
    };
}

// Draws the starfield in screen space (call before the camera transform).
export function drawStarfield(ctx, camera, view) {
    const tileDpr = Math.min(view.dpr, 2);
    if (cache.dpr !== tileDpr || cache.ctx !== ctx) {
        // Patterns are built once per resolution; each frame only moves them.
        cache = {
            dpr: tileDpr,
            ctx,
            patterns: LAYERS.map((l) => {
                const tile = buildTile(l, tileDpr);
                return { pattern: ctx.createPattern(tile, 'repeat'), toCss: l.tile / tile.width };
            }),
        };
    }
    LAYERS.forEach((layer, i) => {
        const { pattern, toCss } = cache.patterns[i];
        // Pan by a fraction of the camera offset; zoom a tiny amount about the centre.
        const place = layerPlacement(layer, camera, view);
        const m = new DOMMatrix()
            .translate(place.x, place.y)
            .scale((place.span / layer.tile) * toCss);
        pattern.setTransform(m);
        ctx.fillStyle = pattern;
        ctx.fillRect(0, 0, view.width, view.height);
    });
}

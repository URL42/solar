// Stars: colour from temperature, and how a star is drawn (limb-darkened disk plus
// a corona glow). Planets keep the colour the user picked.

const SUN_MASS = 5000;   // the 1-sun preset's mass, calibrated to our Sun
const SUN_TEMP = 5800;   // K
const SATURATION = 1.7;  // display boost: true blackbody colours look washed out on screen

// Main-sequence stars: surface temperature T ∝ M^0.5 (so 3000 → 4490 K, 4000 → 5190 K),
// and luminosity L ∝ M^3.5, which sets how far the glow reaches.
export const starTemperature = (mass) => SUN_TEMP * (mass / SUN_MASS) ** 0.5;
const relativeLuminosity = (mass) => (mass / SUN_MASS) ** 3.5;

// RGB for a blackbody at `kelvin` (Tanner Helland's fit to CIE data, 1000–40000 K).
export function kelvinToRgb(kelvin) {
    const t = kelvin / 100;
    const r = t <= 66 ? 255 : 329.698727446 * (t - 60) ** -0.1332047592;
    const g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * (t - 60) ** -0.0755148492;
    const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
    return [r, g, b].map((c) => Math.min(255, Math.max(0, c)));
}

// Pushes a colour away from its grey value (luma), then clamps.
function saturate([r, g, b], amount) {
    const grey = 0.299 * r + 0.587 * g + 0.114 * b;
    return [r, g, b].map((c) => Math.round(Math.min(255, Math.max(0, grey + (c - grey) * amount))));
}

const colorCache = new Map(); // rounded mass -> [r, g, b]
function starRgb(mass) {
    const key = Math.round(mass);
    let rgb = colorCache.get(key);
    if (!rgb) {
        rgb = saturate(kelvinToRgb(starTemperature(mass)), SATURATION);
        colorCache.set(key, rgb);
    }
    return rgb;
}

const rgbString = ([r, g, b], a = 1) => `rgba(${r}, ${g}, ${b}, ${a})`;

// The colour to show for any non-hole body: temperature colour for stars, the user's
// choice for planets. Used by the HUD and trails as well, so everything agrees.
export function bodyColor(body) {
    return body.isStar ? rgbString(starRgb(body.mass)) : body.color;
}

const MIN_GLOW_PX = 14; // corona never shrinks below this on screen

// Draws a star at radius r (already the on-screen-safe drawn radius, in world units).
export function drawStar(ctx, body, r, zoom) {
    const { x, y } = body.position;
    const rgb = starRgb(body.mass);
    const white = [255, 255, 255];
    const mix = (a, b, f) => a.map((c, i) => Math.round(c + (b[i] - c) * f));

    // Corona: additive glow whose reach grows with luminosity (∝ L^0.25 keeps it sane).
    const glow = Math.max(r * 5 * relativeLuminosity(body.mass) ** 0.25, MIN_GLOW_PX / zoom);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const corona = ctx.createRadialGradient(x, y, r * 0.8, x, y, glow);
    corona.addColorStop(0, rgbString(rgb, 0.55));
    corona.addColorStop(0.25, rgbString(rgb, 0.18));
    corona.addColorStop(1, rgbString(rgb, 0));
    ctx.fillStyle = corona;
    ctx.beginPath();
    ctx.arc(x, y, glow, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Disk with limb darkening: the edge looks dimmer and redder, because we see
    // cooler, higher layers there.
    const disk = ctx.createRadialGradient(x, y, 0, x, y, r);
    disk.addColorStop(0, rgbString(mix(rgb, white, 0.6)));
    disk.addColorStop(0.6, rgbString(mix(rgb, white, 0.2)));
    disk.addColorStop(1, rgbString(mix(rgb, [120, 40, 0], 0.35)));
    ctx.fillStyle = disk;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
}

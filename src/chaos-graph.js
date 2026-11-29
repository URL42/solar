// The chaos meter's graph: the ghost's gap (as a fraction of the system's size) against
// time, on a log scale, with the fitted growth drawn over it. See chaos.js.
import { SIM } from './config.js';
import { FIT_HIGH, FIT_LOW } from './chaos.js';

const Y_MIN = -7; // log10 of the gap's range shown: 1e-7 … 1e1
const Y_MAX = 1;
const PAD = { left: 30, right: 6, top: 6, bottom: 16 };
const MIN_SPAN = 10 * SIM.stepsPerSecond; // the time axis shows at least 10 s

// Reads a CSS custom property, so the graph follows the page's theme.
const token = (el, name) => getComputedStyle(el).getPropertyValue(name).trim();

// canvas: the graph's <canvas> (sized here to its CSS box × device pixels).
// log: a ChaosLog; fit: lyapunovFit(log).
export function drawChaosGraph(canvas, log, fit) {
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return; // hidden
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const colors = {
        grid: token(canvas, '--border-strong'),
        text: token(canvas, '--faint'),
        line: token(canvas, '--accent'),
        band: token(canvas, '--accent-soft'),
        fit: token(canvas, '--glow'),
    };
    const tMax = Math.max(MIN_SPAN, log.length ? log.t[log.length - 1] : 0);
    const x = (t) => PAD.left + (t / tMax) * (w - PAD.left - PAD.right);
    const y = (lg) => PAD.top + ((Y_MAX - Math.min(Y_MAX, Math.max(Y_MIN, lg))) / (Y_MAX - Y_MIN)) * (h - PAD.top - PAD.bottom);

    // The band where the exponential phase is measured.
    ctx.fillStyle = colors.band;
    ctx.fillRect(PAD.left, y(Math.log10(FIT_HIGH)), w - PAD.left - PAD.right, y(Math.log10(FIT_LOW)) - y(Math.log10(FIT_HIGH)));

    // Decade lines, labelled every other decade.
    ctx.font = '10px ui-monospace, Menlo, monospace';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    ctx.strokeStyle = colors.grid;
    ctx.fillStyle = colors.text;
    ctx.lineWidth = 1;
    for (let d = Y_MIN; d <= Y_MAX; d++) {
        const yy = Math.round(y(d)) + 0.5;
        ctx.globalAlpha = d % 2 === 0 ? 0.9 : 0.4;
        ctx.beginPath();
        ctx.moveTo(PAD.left, yy);
        ctx.lineTo(w - PAD.right, yy);
        ctx.stroke();
        ctx.globalAlpha = 1;
        if (d % 2 === 0) ctx.fillText(d === 0 ? '1' : `1e${d}`, PAD.left - 4, yy);
    }
    // Time axis: the end time in seconds at 1×.
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(`${(tMax / SIM.stepsPerSecond).toFixed(0)} s`, w - PAD.right, h - 3);
    ctx.textAlign = 'left';
    ctx.fillText('0', PAD.left, h - 3);

    // The gap.
    ctx.strokeStyle = colors.line;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    const step = Math.max(1, Math.floor(log.length / (w * 2))); // ≤ 2 points per pixel
    for (let i = 0; i < log.length; i += step) {
        const px = x(log.t[i]);
        const py = y(Math.log10(log.r[i]));
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // The fitted growth over its window: a straight line for the exponential, a curve
    // (straight in log–log) for a power of t.
    if (fit.kind === 'chaotic' || fit.kind === 'regular') {
        const at = (t) => (fit.kind === 'chaotic' ? fit.a + fit.lambda * t : fit.a + fit.power * Math.log(t)) / Math.LN10;
        ctx.strokeStyle = colors.fit;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        const n = 24;
        for (let k = 0; k <= n; k++) {
            const t = fit.t0 + ((fit.t1 - fit.t0) * k) / n;
            if (k === 0) ctx.moveTo(x(t), y(at(t)));
            else ctx.lineTo(x(t), y(at(t)));
        }
        ctx.stroke();
        ctx.setLineDash([]);
    }
}

// The readout under the graph.
export function chaosText(fit) {
    // Two significant figures: growth comes in bursts at close encounters, so the
    // exponent is an average, not a precise constant.
    const s = (steps) => Number((steps / SIM.stepsPerSecond).toPrecision(2)).toString();
    switch (fit.kind) {
    case 'chaotic':
        return `Chaotic. Lyapunov time ≈ ${s(fit.lyapunovTime)} s: the gap grows ×e (2.7×) every ${s(fit.lyapunovTime)} s at 1×, `
            + `so ×10 every ${s(fit.lyapunovTime * Math.LN10)} s.`;
    case 'regular':
        return fit.power < 0.2
            ? 'Regular so far: the gap isn\'t growing.'
            : `Regular so far: the gap grows like t^${fit.power.toFixed(1)}, not exponentially.`;
    case 'saturated':
        return 'The copies have fully parted, but the growth wasn\'t cleanly exponential, so there\'s no Lyapunov time to read off.';
    default:
        return 'Measuring how fast the ghost parts from the real system…';
    }
}

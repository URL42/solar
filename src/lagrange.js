// The restricted three-body problem: a light body moving under a pair of heavy bodies
// that circle each other. In a frame turning with the pair at Ω (about its barycentre
// c), the pair holds still and the light body feels the effective potential
//   Φ_eff(r) = Φ_pair(r) − ½·Ω²·|r − c|²
// (gravity plus the centrifugal term). Its five equilibria are the Lagrange points:
// L1–L3 on the line through the pair (saddles), L4 and L5 at the tips of the two
// equilateral triangles (hilltops). A light body's Jacobi constant
//   C = ½·|v_rot|² + Φ_eff(r)   (v_rot: its velocity in the rotating frame)
// is conserved, and as ½|v_rot|² ≥ 0 it can never go where Φ_eff > C: the boundary
// Φ_eff = C is its zero-velocity curve.
//
// Exact for a circular pair and a massless third body; approximate otherwise. Uses the
// run's softened Newtonian gravity (not the relativistic option). Pure, for the tests.

// The pair's rotating frame, from its two bodies (a: the heavier) and the frame's Ω:
// { ax, ay, ma, bx, by, mb, cx, cy, cvx, cvy, omega, G, eps2 }.
export function pairSystem(a, b, omega, params) {
    const m = a.mass + b.mass;
    return {
        ax: a.position.x, ay: a.position.y, ma: a.mass,
        bx: b.position.x, by: b.position.y, mb: b.mass,
        cx: (a.mass * a.position.x + b.mass * b.position.x) / m,
        cy: (a.mass * a.position.y + b.mass * b.position.y) / m,
        cvx: (a.mass * a.velocity.x + b.mass * b.velocity.x) / m,
        cvy: (a.mass * a.velocity.y + b.mass * b.velocity.y) / m,
        omega,
        G: params.G,
        eps2: params.softening ** 2,
    };
}

export function effectivePotential(x, y, s) {
    const dax = x - s.ax, day = y - s.ay;
    const dbx = x - s.bx, dby = y - s.by;
    const rx = x - s.cx, ry = y - s.cy;
    return -s.G * s.ma / Math.sqrt(dax * dax + day * day + s.eps2)
        - s.G * s.mb / Math.sqrt(dbx * dbx + dby * dby + s.eps2)
        - 0.5 * s.omega * s.omega * (rx * rx + ry * ry);
}

// ∇Φ_eff, for the tests.
export function effectiveGradient(x, y, s) {
    const term = (dx, dy, m) => s.G * m / (dx * dx + dy * dy + s.eps2) ** 1.5;
    const ka = term(x - s.ax, y - s.ay, s.ma);
    const kb = term(x - s.bx, y - s.by, s.mb);
    const w2 = s.omega * s.omega;
    return {
        x: ka * (x - s.ax) + kb * (x - s.bx) - w2 * (x - s.cx),
        y: ka * (y - s.ay) + kb * (y - s.by) - w2 * (y - s.cy),
    };
}

// Bisection for a sign change of f on [lo, hi]; null if there's none.
function bisect(f, lo, hi) {
    let flo = f(lo);
    if (flo * f(hi) > 0) return null;
    for (let i = 0; i < 80; i++) {
        const mid = (lo + hi) / 2;
        const fm = f(mid);
        if (fm * flo > 0) { lo = mid; flo = fm; } else hi = mid;
    }
    return (lo + hi) / 2;
}

// The five Lagrange points: [{ name, x, y, phi }] (phi: Φ_eff there). L1 lies between
// the bodies, L2 beyond the lighter one, L3 beyond the heavier; L4 leads the lighter
// body by 60° in its orbit, L5 trails it.
export function lagrangePoints(s) {
    const dx = s.bx - s.ax;
    const dy = s.by - s.ay;
    const d = Math.hypot(dx, dy);
    if (!(d > 0)) return [];
    const ex = dx / d, ey = dy / d;
    // Distances along the line from the barycentre; the gradient's component along it.
    const sa = (s.ax - s.cx) * ex + (s.ay - s.cy) * ey;
    const sb = sa + d;
    const at = (u) => ({ x: s.cx + u * ex, y: s.cy + u * ey });
    const slope = (u) => { const p = at(u); const g = effectiveGradient(p.x, p.y, s); return g.x * ex + g.y * ey; };
    // Brackets start just off each body: the softened pull peaks ε/√2 from it.
    const off = Math.max(Math.sqrt(s.eps2), d * 1e-6);
    const points = [];
    const push = (name, u) => {
        if (u === null) return;
        const p = at(u);
        points.push({ name, ...p, phi: effectivePotential(p.x, p.y, s) });
    };
    push('L1', bisect(slope, sa + off, sb - off));
    push('L2', bisect(slope, sb + off, sb + 3 * d));
    push('L3', bisect(slope, sa - 3 * d, sa - off));
    // L4/L5: the equilateral points (exact for a circular pair), on the side the
    // lighter body is heading (Ω > 0: anticlockwise in world coordinates) for L4.
    const sign = s.omega >= 0 ? 1 : -1;
    for (const [name, k] of [['L4', sign], ['L5', -sign]]) {
        const c = 0.5, sn = (k * Math.sqrt(3)) / 2;
        const x = s.ax + c * dx - sn * dy;
        const y = s.ay + sn * dx + c * dy;
        points.push({ name, x, y, phi: effectivePotential(x, y, s) });
    }
    return points;
}

// The Jacobi constant of a body in the pair's frame.
export function jacobiConstant(body, s) {
    const rx = body.position.x - s.cx;
    const ry = body.position.y - s.cy;
    // Velocity relative to the turning frame: v − v_c − Ω × r, Ω × r = (−Ω·ry, Ω·rx).
    const ux = body.velocity.x - s.cvx + s.omega * ry;
    const uy = body.velocity.y - s.cvy - s.omega * rx;
    return 0.5 * (ux * ux + uy * uy) + effectivePotential(body.position.x, body.position.y, s);
}

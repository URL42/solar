// Builds the initial bodies from the current settings.
import { Body, Vector, radiusFor } from './physics.js';

// settings: { numSuns, planets: [{ color, mass, proximity, speed }], blackHole }
// size: { width, height } of the world area to centre the system in.
export function createBodies(settings, size) {
    const { numSuns, planets, blackHole } = settings;
    const cx = size.width / 2;
    const cy = size.height / 2;
    const bodies = [];

    switch (numSuns) {
        case 1:
            bodies.push(new Body(5000, new Vector(cx, cy), new Vector(0, 0), 'yellow'));
            break;
        case 2:
            bodies.push(
                new Body(4000, new Vector(cx - 100, cy), new Vector(0, -2.2), 'yellow'),
                new Body(4000, new Vector(cx + 100, cy), new Vector(0, 2.2), 'orange'),
            );
            break;
        case 3: {
            // Figure-eight initial conditions (Chenciner–Montgomery).
            const mass = 3000;
            const posScale = 150;
            const velScale = 2;
            bodies.push(
                new Body(mass, new Vector(cx - 0.97000436 * posScale, cy + 0.24308753 * posScale), new Vector(0.46620368 * velScale, 0.43236573 * velScale), 'yellow'),
                new Body(mass, new Vector(cx + 0.97000436 * posScale, cy - 0.24308753 * posScale), new Vector(0.46620368 * velScale, 0.43236573 * velScale), 'orange'),
                new Body(mass, new Vector(cx, cy), new Vector(-0.93240737 * velScale, -0.86473146 * velScale), 'red'),
            );
            break;
        }
    }

    planets.forEach((p, idx) => {
        const angle = idx * (2 * Math.PI / planets.length);
        const position = new Vector(cx + p.proximity * Math.cos(angle), cy + p.proximity * Math.sin(angle));
        const velocity = new Vector(-p.speed * Math.sin(angle), p.speed * Math.cos(angle));
        bodies.push(new Body(p.mass, position, velocity, p.color));
    });

    if (blackHole) {
        for (let i = 0; i < numSuns; i++) {
            bodies[i].mass *= 10; // black holes are 10x more massive
            bodies[i].isBlackHole = true;
            bodies[i].color = 'black';
            bodies[i].radius = radiusFor(bodies[i].mass, true);
        }
    }

    return bodies;
}

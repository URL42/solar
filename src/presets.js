// Builds the initial bodies from the current settings.
import { Body, Vector, radiusFor } from './physics.js';

// settings: { numSuns, planets: [{ color, mass, proximity, speed }], blackHole }
// The system is centred on the world origin; the camera decides where that is on screen.
// Each body gets a display `name`; planets also get `planetIndex` (0-based) so UI changes
// such as colour can find them later, even after merges reorder the list.
export function createBodies(settings) {
    const { numSuns, planets, blackHole } = settings;
    const bodies = [];

    switch (numSuns) {
        case 1:
            bodies.push(new Body(5000, new Vector(0, 0), new Vector(0, 0), 'yellow'));
            break;
        case 2:
            bodies.push(
                new Body(4000, new Vector(-100, 0), new Vector(0, -2.2), 'yellow'),
                new Body(4000, new Vector(100, 0), new Vector(0, 2.2), 'orange'),
            );
            break;
        case 3: {
            // Figure-eight initial conditions (Chenciner–Montgomery).
            const mass = 3000;
            const posScale = 150;
            const velScale = 2;
            bodies.push(
                new Body(mass, new Vector(-0.97000436 * posScale, 0.24308753 * posScale), new Vector(0.46620368 * velScale, 0.43236573 * velScale), 'yellow'),
                new Body(mass, new Vector(0.97000436 * posScale, -0.24308753 * posScale), new Vector(0.46620368 * velScale, 0.43236573 * velScale), 'orange'),
                new Body(mass, new Vector(0, 0), new Vector(-0.93240737 * velScale, -0.86473146 * velScale), 'red'),
            );
            break;
        }
    }

    planets.forEach((p, idx) => {
        const angle = idx * (2 * Math.PI / planets.length);
        const position = new Vector(p.proximity * Math.cos(angle), p.proximity * Math.sin(angle));
        const velocity = new Vector(-p.speed * Math.sin(angle), p.speed * Math.cos(angle));
        const planet = new Body(p.mass, position, velocity, p.color);
        planet.name = `Planet ${idx + 1}`;
        planet.planetIndex = idx;
        bodies.push(planet);
    });

    for (let i = 0; i < numSuns; i++) {
        bodies[i].name = numSuns === 1 ? 'Sun' : `Sun ${i + 1}`;
    }

    if (blackHole) {
        for (let i = 0; i < numSuns; i++) {
            bodies[i].name = numSuns === 1 ? 'Black hole' : `Black hole ${i + 1}`;
            bodies[i].mass *= 10; // black holes are 10x more massive
            bodies[i].isBlackHole = true;
            bodies[i].color = 'black';
            bodies[i].radius = radiusFor(bodies[i].mass, true);
        }
    }

    return bodies;
}

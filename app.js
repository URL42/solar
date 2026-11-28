const canvas = document.getElementById('simulation');
const ctx = canvas.getContext('2d');

canvas.width = 800;
canvas.height = 600;

const G = 0.5; // Gravitational constant

// Camera properties
let camera = {
    x: 0,
    y: 0,
    zoom: 1
};

// Mouse properties
let mouse = {
    x: 0,
    y: 0,
    isDown: false
};

// Simulation state
let isPaused = false;
let selectedBody = null;

// Slider controls
const numPlanetsSlider = document.getElementById('numPlanets');
const numPlanetsValue = document.getElementById('numPlanetsValue');
const planetControlsContainer = document.getElementById('planet-controls');

const whiteTracersCheckbox = document.getElementById('whiteTracers');
const horizontalTracersCheckbox = document.getElementById('horizontalTracers');
const blackHoleCheckbox = document.getElementById('blackHole');
const pauseBtn = document.getElementById('pause');


function updatePlanetControls() {
    const numPlanets = parseInt(numPlanetsSlider.value);
    numPlanetsValue.textContent = numPlanets;
    planetControlsContainer.innerHTML = '';

    for (let i = 1; i <= numPlanets; i++) {
        const planetControl = document.createElement('div');
        planetControl.className = 'planet-control-group';
        planetControl.innerHTML = `
            <h4>Planet ${i}</h4>
            <div class="control-group">
                <label for="planetColor${i}">Color:</label>
                <input type="color" id="planetColor${i}" value="#ffffff">
            </div>
            <div class="control-group">
                <label for="planetMass${i}">Mass:</label>
                <input type="range" id="planetMass${i}" min="1" max="100" value="10" step="1">
                <span id="planetMassValue${i}">10</span> mass units
            </div>
            <div class="control-group">
                <label for="proximity${i}">Proximity:</label>
                <input type="range" id="proximity${i}" min="50" max="400" value="200" step="10">
                <span id="proximityValue${i}">200</span> px
            </div>
            <div class="control-group">
                <label for="speed${i}">Speed:</label>
                <input type="range" id="speed${i}" min="0.1" max="5" value="1.5" step="0.1">
                <span id="speedValue${i}">1.5</span> px/frame
            </div>
        `;
        planetControlsContainer.appendChild(planetControl);

        // Add event listeners to the new controls
        document.getElementById(`planetColor${i}`).addEventListener('input', setupSimulation);

        const massSlider = document.getElementById(`planetMass${i}`);
        const massValue = document.getElementById(`planetMassValue${i}`);
        massSlider.addEventListener('input', (e) => {
            massValue.textContent = e.target.value;
            setupSimulation();
        });

        const proximitySlider = document.getElementById(`proximity${i}`);
        const proximityValue = document.getElementById(`proximityValue${i}`);
        proximitySlider.addEventListener('input', (e) => {
            proximityValue.textContent = e.target.value;
            setupSimulation();
        });

        const speedSlider = document.getElementById(`speed${i}`);
        const speedValue = document.getElementById(`speedValue${i}`);
        speedSlider.addEventListener('input', (e) => {
            speedValue.textContent = e.target.value;
            setupSimulation();
        });
    }
}

// --- Event Listeners ---
canvas.addEventListener('mousedown', (e) => {
    mouse.isDown = true;
    mouse.x = e.offsetX;
    mouse.y = e.offsetY;

    if (isPaused) {
        const mousePos = new Vector(
            (e.offsetX - camera.x) / camera.zoom,
            (e.offsetY - camera.y) / camera.zoom
        );
        for (const body of bodies) {
            const distance = mousePos.subtract(body.position).magnitude;
            if (distance < body.radius) {
                selectedBody = body;
                mouse.isDown = false; // Don't pan the camera
                return;
            }
        }
    }
});

canvas.addEventListener('mouseup', () => {
    mouse.isDown = false;
    selectedBody = null;
});

canvas.addEventListener('mousemove', (e) => {
    if (selectedBody && isPaused) {
        selectedBody.position.x = (e.offsetX - camera.x) / camera.zoom;
        selectedBody.position.y = (e.offsetY - camera.y) / camera.zoom;
    } else if (mouse.isDown) {
        camera.x += (e.offsetX - mouse.x);
        camera.y += (e.offsetY - mouse.y);
        mouse.x = e.offsetX;
        mouse.y = e.offsetY;
    }
});

canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    let zoomFactor = e.deltaY > 0 ? 0.9 : 1.1;
    camera.zoom *= zoomFactor;
});

class Vector {
    constructor(x, y) {
        this.x = x;
        this.y = y;
    }

    add(v) {
        return new Vector(this.x + v.x, this.y + v.y);
    }

    subtract(v) {
        return new Vector(this.x - v.x, this.y - v.y);
    }

    multiply(s) {
        return new Vector(this.x * s, this.y * s);
    }

    get magnitude() {
        return Math.sqrt(this.x ** 2 + this.y ** 2);
    }

    get direction() {
        return Math.atan2(this.y, this.x);
    }
}

class Body {
    constructor(mass, position, velocity, color = 'white', isBlackHole = false) {
        this.mass = mass;
        this.position = position;
        this.velocity = velocity;
        this.color = color;
        this.isBlackHole = isBlackHole;
        this.radius = isBlackHole ? Math.log(mass) * 2 : Math.log(mass);
        this.trail = [];
        this.horizontalTrail = [];
    }

    applyForce(force) {
        let acceleration = force.multiply(1 / this.mass);
        this.velocity = this.velocity.add(acceleration);
    }

    update() {
        if (!isPaused) {
            this.trail.push(new Vector(this.position.x, this.position.y));
            const trailLength = whiteTracersCheckbox.checked ? 200 : 50;
            if (this.trail.length > trailLength) {
                this.trail.shift();
            }

            this.horizontalTrail.push(this.position.x);
            if (this.horizontalTrail.length > 500) {
                this.horizontalTrail.shift();
            }

            this.position = this.position.add(this.velocity);
        }
    }

    merge(other) {
        // a simple inelastic collision
        let newMass = this.mass + other.mass;
        this.velocity = this.velocity.multiply(this.mass).add(other.velocity.multiply(other.mass)).multiply(1 / newMass);
        this.mass = newMass;
        this.radius = this.isBlackHole ? Math.log(this.mass) * 2 : Math.log(this.mass);
        if (other.isBlackHole) {
            this.isBlackHole = true;
            this.color = 'black';
        }
    }

    draw() {
        // Draw the trail
        ctx.beginPath();
        if (this.trail.length > 0) {
            ctx.moveTo(this.trail[0].x, this.trail[0].y);
            for (const pos of this.trail) {
                ctx.lineTo(pos.x, pos.y);
            }
            ctx.strokeStyle = whiteTracersCheckbox.checked ? 'white' : this.color;
            ctx.stroke();
        }


        // Draw horizontal trail
        if (horizontalTracersCheckbox.checked) {
            ctx.beginPath();
            const y = (bodies.indexOf(this) + 1) * 20;
            ctx.moveTo(this.horizontalTrail[0], y);
            for (let i = 1; i < this.horizontalTrail.length; i++) {
                ctx.lineTo(this.horizontalTrail[i], y);
            }
            ctx.strokeStyle = this.color;
            ctx.stroke();
        }

        // Draw the body
        ctx.beginPath();
        ctx.arc(this.position.x, this.position.y, this.radius, 0, Math.PI * 2);
        ctx.fillStyle = this.isBlackHole ? 'black' : this.color;
        ctx.fill();
    }
}

let bodies = [];

function drawInformation() {
    ctx.fillStyle = 'white';
    ctx.font = '12px Arial';
    let y = 20;
    for (const body of bodies) {
        if (!body.isBlackHole) {
            ctx.fillStyle = body.color;
            ctx.fillText(`Body ${bodies.indexOf(body) + 1}:`, 10, y);
            ctx.fillStyle = 'white';
            ctx.fillText(`Mass: ${body.mass.toFixed(2)}`, 20, y + 15);
            ctx.fillText(`Vel: (${body.velocity.x.toFixed(2)}, ${body.velocity.y.toFixed(2)})`, 20, y + 30);
            ctx.fillText(`Pos: (${body.position.x.toFixed(2)}, ${body.position.y.toFixed(2)})`, 20, y + 45);
            y += 60;
        }
    }
}


function setupSimulation() {
    let numSuns = parseInt(document.getElementById('bodies').value);
    const numPlanets = parseInt(numPlanetsSlider.value);

    bodies = [];

    switch (numSuns) {
        case 1:
            // 1 Sun simulation
            let sun = new Body(5000, new Vector(canvas.width / 2, canvas.height / 2), new Vector(0, 0), 'yellow');
            bodies.push(sun);
            break;
        case 2:
            // 2 Sun simulation
            let sun1 = new Body(4000, new Vector(canvas.width / 2 - 100, canvas.height / 2), new Vector(0, -2.2), 'yellow');
            let sun2 = new Body(4000, new Vector(canvas.width / 2 + 100, canvas.height / 2), new Vector(0, 2.2), 'orange');
            bodies.push(sun1, sun2);
            break;
        case 3:
            // 3 Sun simulation (figure-eight)
            const mass = 3000;
            const posScale = 150;
            const velScale = 2;

            let sun3_1 = new Body(mass, new Vector(canvas.width / 2 - 0.97000436 * posScale, canvas.height / 2 + 0.24308753 * posScale), new Vector(0.46620368 * velScale, 0.43236573 * velScale), 'yellow');
            let sun3_2 = new Body(mass, new Vector(canvas.width / 2 + 0.97000436 * posScale, canvas.height / 2 - 0.24308753 * posScale), new Vector(0.46620368 * velScale, 0.43236573 * velScale), 'orange');
            let sun3_3 = new Body(mass, new Vector(canvas.width / 2, canvas.height / 2), new Vector(-0.93240737 * velScale, -0.86473146 * velScale), 'red');
            bodies.push(sun3_1, sun3_2, sun3_3);
            break;
    }

    for (let i = 1; i <= numPlanets; i++) {
        const color = document.getElementById(`planetColor${i}`).value;
        const mass = parseFloat(document.getElementById(`planetMass${i}`).value);
        const proximity = parseFloat(document.getElementById(`proximity${i}`).value);
        const speed = parseFloat(document.getElementById(`speed${i}`).value);

        const angle = (i - 1) * (2 * Math.PI / numPlanets);
        const position = new Vector(
            canvas.width / 2 + proximity * Math.cos(angle),
            canvas.height / 2 + proximity * Math.sin(angle)
        );
        const velocity = new Vector(
            -speed * Math.sin(angle),
            speed * Math.cos(angle)
        );

        const planet = new Body(mass, position, velocity, color);
        bodies.push(planet);
    }


    if (blackHoleCheckbox.checked) {
        for (let i = 0; i < numSuns; i++) {
            bodies[i].mass *= 10; // Make black holes 10x more massive
            bodies[i].isBlackHole = true;
            bodies[i].color = 'black';
            bodies[i].radius = Math.log(bodies[i].mass) * 2;
        }
    }
}


function animate() {
    ctx.fillStyle = whiteTracersCheckbox.checked ? 'rgba(0, 0, 0, 0.1)' : 'rgba(0, 0, 0, 0.2)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.translate(camera.x, camera.y);
    ctx.scale(camera.zoom, camera.zoom);

    if (!isPaused) {
        // Collision detection
        let removed = new Set();
        for (let i = 0; i < bodies.length; i++) {
            for (let j = i + 1; j < bodies.length; j++) {
                const body1 = bodies[i];
                const body2 = bodies[j];
                const distance = body1.position.subtract(body2.position).magnitude;
                if (distance < body1.radius + body2.radius) {
                    // Collision detected
                    if (body1.mass > body2.mass) {
                        body1.merge(body2);
                        removed.add(body2);
                    } else {
                        body2.merge(body1);
                        removed.add(body1);
                    }
                }
            }
        }
        bodies = bodies.filter(body => !removed.has(body));


        for (let i = 0; i < bodies.length; i++) {
            for (let j = 0; j < bodies.length; j++) {
                if (i !== j) {
                    let force = calculateGravitationalForce(bodies[i], bodies[j]);
                    bodies[i].applyForce(force);
                }
            }
        }
    }


    for (const body of bodies) {
        body.update();
        body.draw();
    }

    ctx.restore();

    drawInformation();

    requestAnimationFrame(animate);
}

function calculateGravitationalForce(body1, body2) {
    let r = body2.position.subtract(body1.position);
    let distance = r.magnitude;
    if (distance < 10) distance = 10; // Prevent extreme forces at very close distances
    let forceMagnitude = (G * body1.mass * body2.mass) / (distance * distance);
    let forceDirection = r.multiply(1 / distance);
    return forceDirection.multiply(forceMagnitude);
}


const bodiesSelect = document.getElementById('bodies');
bodiesSelect.addEventListener('change', setupSimulation);
numPlanetsSlider.addEventListener('input', () => {
    updatePlanetControls();
    setupSimulation();
});
whiteTracersCheckbox.addEventListener('change', setupSimulation);
horizontalTracersCheckbox.addEventListener('change', setupSimulation);
blackHoleCheckbox.addEventListener('change', setupSimulation);
pauseBtn.addEventListener('click', () => {
    isPaused = !isPaused;
});


// Initial setup
updatePlanetControls();
setupSimulation();
animate();

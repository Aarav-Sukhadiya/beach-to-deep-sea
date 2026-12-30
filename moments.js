// Moments (experimental): when the camera settles at a viewpoint, the animals, plants and light nearby come
// together for a few seconds as if by chance, then go back to what they were doing.
// Nothing jumps: a moment only pulls things from their usual path onto another one, and lets go again.
import * as THREE from 'three';
import { floorHeight, random, between } from './world.js';
import { shared } from './water.js';

// ---------- Settings ----------
const ON = true;
const REST = 28;                       // seconds before a moment comes round again for someone who stays
const GATHER = 5, LET_GO = 7;          // seconds to come together and to drift apart

const { smoothstep, clamp } = THREE.MathUtils, TURN = Math.PI * 2;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ---------- Spray thrown up by a breaching whale ----------
function makeSplash(uScale) {
  const COUNT = 5000, fling = new Float32Array(COUNT * 3), size = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i++) {
    const a = random() * TURN, out = between(0.5, 5.5) * Math.sqrt(random());
    fling.set([Math.cos(a) * out * 1.5, between(1.5, 10) * (1 - out / 9), Math.sin(a) * out], i * 3);
    size[i] = 0.07 + 0.5 * random() ** 6;
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(fling, 3)).setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  const splash = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { uScale, uAge: { value: 0 }, uForce: { value: 1 } }, transparent: true, depthWrite: false,
    vertexShader: `attribute float aSize; uniform float uScale, uAge, uForce; varying float vA;
      void main() {
        vec3 p = position * uForce * uAge; p.y -= 2.6 * uAge * uAge; p.xz += normalize(position.xz) * 2.0 * uForce;
        vA = smoothstep(-0.4, 0.3, p.y) * smoothstep(4.2, 1.6, uAge) * smoothstep(0.0, 0.15, uAge);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = vA > 0.0 ? uScale * aSize * (1.0 + uAge * 0.7) * uForce / -mv.z : 0.0;
      }`,
    fragmentShader: 'varying float vA; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(0.86, 0.93, 0.97), smoothstep(1.0, 0.0, r) * vA * 0.5); }',
  }));
  splash.frustumCulled = splash.visible = false;
  return splash;
}

// schools: in the order main.js adds them. The rest are the moving things details.js and beyond.js look after.
export function makeMoments({ scene, uScale, schools, gulls, turtles, whales, jellies }) {
  const [reefA, reefB, , , blueFish, kelpShoal, blueShoal, lightFish, wreckFish, gardenFish, templeFish] = schools;
  const path = (...points) => { const c = new THREE.CatmullRomCurve3(points.map(p => V(...p))); return (u, out) => c.getPoint(clamp(u, 0, 1), out); };
  const hub = V(0, 0, 0), along = V(0, 0, 0);

  // Shapes for a school. u: seconds into the moment, f: the fish, i of n.
  const spread = (i, n) => i / n * TURN;
  const spiral = (x, y, z, r, height, speed) => (u, f, i, n, out) => {      // a turning column, wider in the middle
    const t = i / n, a = t * TURN * 5 + u * speed, wide = r * (0.45 + 0.55 * Math.sin(t * Math.PI)) + f.side * 0.25;
    return out.set(x + Math.cos(a) * wide, y + t * height + f.up * 0.15, z + Math.sin(a) * wide);
  };
  const lap = (x, y, z, rx, ry, rz, speed) => (u, f, i, n, out) => {         // a river running round an ellipse
    const a = spread(i, n) + u * speed;
    return out.set(x + Math.sin(a) * rx + f.side * 0.45, y + Math.sin(a) * ry + f.up * 0.4, z + Math.cos(a) * rz + f.side * 0.4);
  };
  const halo = (centre, r, speed) => (u, f, i, n, out) => {                  // a ring facing the viewer
    const a = spread(i, n) + u * speed, wide = r + f.side * 0.3;
    centre(u, out);
    return out.set(out.x + Math.cos(a) * wide, out.y + Math.sin(a) * wide, out.z + f.up * 0.5);
  };

  const beacon = shared.uBeacon.value;
  const turtleGlide = path([11, -4.6, -47], [7, -4.2, -42.5], [2, -3.6, -40.5], [-4, -3.2, -43], [-8, -3, -49]);
  const turtleVisit = path([-6, -7.5, -70], [-4, -7.4, -64], [0, -7.2, -60.5], [4.5, -6.4, -62], [6, -5.4, -69]);
  const whaleTurn = path([10, -42, -166], [9, -36, -149], [6, -29.5, -132], [-1, -27, -126], [-11, -29, -129], [-20.8, -34, -143]);
  const ribs = floorHeight(0, -291), garden = floorHeight(0, -368);
  const formation = (g, i) => u => {                                         // gulls in a V
    const row = Math.ceil(i / 2), s = i % 2 ? 1 : -1;
    return V(-24 + u * 3.6 - row * 1.7, 9.6 + Math.sin(u * 0.5 + i) * 0.35 + row * 0.2, 17 - u * 0.5 + s * row * 1.8);
  };
  const above = (g, i) => u => V(-8 + Math.cos(i * 1.3 + u * 0.45) * (6 + i % 3 * 2), 9 + i % 4 * 1.4, -50 + Math.sin(i * 1.3 + u * 0.45) * 7);
  const flock = make => gulls.map((g, i) => { const at = make(g, i); return [g, (u, out) => out.copy(at(u))]; });

  // One for each viewpoint. shoals and cast: who takes part, and where they go. dim: how much the lamp fades,
  // rays: extra sunlight, wake: rouses the pearl from afar, pulses: [second, x, y, z], a wave of light through
  // everything that glows. gust: wind in the palms. gather: seconds to come together, for those with far to go. breaches: [second, x, z, size].
  const CUES = [
    { length: 15, gust: 1, cast: flock(formation) },
    { length: 17, gust: 0.4, cast: flock(above), breaches: [[4.5, -13, -50, 1.45], [9.5, -2, -58, 0.85]] },
    { length: 18, rays: 1.5, cast: [[turtles[0], (u, out) => turtleGlide(u / 18, out)]],
      shoals: [[reefA, spiral(5.5, -7.6, -44, 3.6, 4.6, 0.7)], [reefB, spiral(5.5, -7, -44, 5, 4.4, 0.55)]] },
    { length: 20, rays: 1.3, cast: [[turtles[1], (u, out) => turtleVisit(u / 20, out)]],
      shoals: [[kelpShoal, halo((u, out) => turtleVisit(u / 20, out), 3.1, 0.5)]] },
    { length: 26, rays: 1.2, sight: 0,
      cast: [[whales[0], (u, out) => whaleTurn(u / 26, out)], [whales[1], (u, out) => whaleTurn((u - 2.4) / 26, out).add(along.set(1.5, -4.2, -2))]],
      shoals: [[blueFish, halo((u, out) => out.set(0, -27.5, -131), 9.5, 0.3)], [blueShoal, halo((u, out) => out.set(0, -27.5, -129), 11.5, -0.25)]],
      after() { rejoin(whales[0]); rejoin(whales[1]); } },
    { length: 20, dim: 0.85, pulses: [[4, 0, -66, -168], [9, 0, -66, -168], [14, 0, -66, -168]], shoals: [[lightFish, spiral(1, -68, -174, 5, 15, 0.6)]] },
    { length: 20, dim: 0.4, pulses: [[5, 4.6, -77, -219], [11, 4.6, -77, -219]], shoals: [[wreckFish, spiral(2, -76, -231, 7, 17, 0.5)]] },
    { length: 28, gather: 11, dim: 0.35, pulses: [[8, 0, ribs, -276], [16, 0, ribs, -276]], shoals: [[wreckFish, lap(0, ribs + 6.2, -290, 0.6, 0, 17, 0.42)]] },
    { length: 24, dim: 0.85, pulses: [4, 9, 14, 19].map(at => [at, 0, garden, -356]),
      cast: jellies.map((j, i) => [j, (u, out) => { const a = spread(i, jellies.length) + u * 0.09; return out.set(Math.cos(a) * 11, garden + 11 + Math.sin(a * 2 + u * 0.4) * 1.6, -368 + Math.sin(a) * 9); }]),
      shoals: [[gardenFish, spiral(0, garden + 3, -368, 5, 15, 0.7)]] },
    { length: 22, dim: 0.5, wake: 1, pulses: [[5, beacon.x, beacon.y, beacon.z], [12, beacon.x, beacon.y, beacon.z]],
      shoals: [[templeFish, lap(0, beacon.y + 5, -496, 8, 1.2, 21, -0.35)]] },
    { length: 24, wake: 1.05, pulses: [[4, beacon.x, beacon.y, beacon.z], [11, beacon.x, beacon.y, beacon.z], [18, beacon.x, beacon.y, beacon.z]],
      shoals: [[templeFish, halo((u, out) => out.set(0, beacon.y + 2.85, beacon.z - 6.5), 4.7, 0.45)]] },
  ];
  // The ribs' river runs in through the chest and back over the spine.
  CUES[7].shoals[0][1] = (u, f, i, n, out) => { const a = spread(i, n) + u * 0.42; return out.set(f.side * 0.45, ribs + 5.8 - Math.cos(a) * 3.6 + f.up * 0.3, -291 - Math.sin(a) * 17); };

  // Moves a circling animal's usual place on its circle to where it is now, so it doesn't have to hurry back.
  function rejoin(c) { c.start = Math.atan2(c.mesh.position.z - c.z, c.mesh.position.x - c.x) - now * c.speed; }

  const divers = [0, 1].map(() => {
    const mesh = new THREE.Mesh(whales[0].mesh.geometry, whales[0].mesh.material), splashes = [makeSplash(uScale), makeSplash(uScale)];
    mesh.visible = mesh.frustumCulled = false;
    scene.add(mesh, ...splashes);
    return { mesh, splashes };
  });
  function breach({ mesh, splashes }, [when, x, z, size], u, live) {
    const t = u - when;
    mesh.visible = live && t > 0 && t < 5.2;
    if (mesh.visible) {
      const pitch = THREE.MathUtils.lerp(1.25, -0.45, smoothstep(t, 0.9, 4.2));
      mesh.position.set(x + t * 1.7, size * (-9 + 11 * t - 2.4 * t * t), z);
      mesh.scale.setScalar(size);
      mesh.lookAt(hub.set(Math.cos(pitch) * 0.93, Math.sin(pitch), Math.cos(pitch) * 0.36).add(mesh.position));
      mesh.rotateZ(t * 0.42);
    }
    [[0.45, 0.75], [3.7, 1.25]].forEach(([at, force], i) => {
      const age = t - at, s = splashes[i];
      s.visible = live && age > 0 && age < 4.2;
      s.position.set(x + at * 1.7 + i * 2, 0, z);
      s.material.uniforms.uAge.value = age;
      s.material.uniforms.uForce.value = force * size;
    });
  }

  // Moments overlap: one can still be letting go while the next, further along, is already gathering.
  let now = 0;
  const runs = [], rested = new Map();             // rested: when each viewpoint's moment last ended
  const state = { gust: 0, dim: 0, wake: 0, sight: null };

  function start(index, time) {
    const cue = CUES[index], run = { index, cue, begun: time, finish: time + cue.length, done: false, guided: [] };
    run.strength = t => smoothstep(t, run.begun, run.begun + (cue.gather ?? GATHER)) * (1 - smoothstep(t, run.finish, run.finish + LET_GO));
    for (const [who, place] of [...cue.cast ?? [], ...cue.shoals ?? []]) {
      const own = { weight: run.strength, place: (t, ...rest) => place(t - time, ...rest) }, old = who.lead;
      run.guided.push([who, own]);
      if (!old) { who.lead = own; continue; }
      // Still on its way back from the last moment: slide from that path onto this one.
      own.over = old;
      const before = V(0, 0, 0);
      who.lead = {
        own, weight: t => 1 - (1 - old.weight(t)) * (1 - own.weight(t)),
        place: (t, ...rest) => {
          const out = rest.at(-1), a = old.weight(t) * (1 - own.weight(t)), b = own.weight(t);
          before.copy(old.place(t, ...rest));
          return own.place(t, ...rest) && out.lerp(before, a / Math.max(a + b, 1e-6));
        },
      };
    }
    runs.push(run);
  }
  function end(run, time) {
    for (const [who, own] of run.guided) {
      if (who.lead === own) who.lead = null;
      else if (who.lead?.own && own.weight(time) === 0 && who.lead.own.weight(time) > 0) who.lead = who.lead.own;     // only the newer one is left
      else if (who.lead?.own === own) who.lead = null;
    }
    rested.set(run.index, time);
    runs.splice(runs.indexOf(run), 1);
  }

  return (tour, time) => {
    now = time;
    if (!ON || !time) return state;
    for (const run of [...runs]) {
      if (run.finish > time && (tour.index !== run.index || tour.hold < 0.35)) run.finish = time;       // the visitor moved on
      else if (run.finish <= time && !run.done) { run.done = true; if (time - run.begun > run.cue.length - 1) run.cue.after?.(); }
      if (time > run.finish + LET_GO + 1.6) end(run, time);
    }
    if (tour.hold > 0.6 && !runs.some(run => run.index === tour.index) && time - (rested.get(tour.index) ?? -1e9) > REST) start(tour.index, time);

    state.gust = state.dim = state.wake = 0;
    state.sight = null;
    shared.uRays.value = 1;
    shared.uPulsePower.value = 0;
    let shore = null;
    for (const run of runs) {
      const { cue } = run, w = run.strength(time), u = time - run.begun;
      state.gust = Math.max(state.gust, (cue.gust ?? 0) * w);
      state.dim = Math.max(state.dim, (cue.dim ?? 0) * w);
      state.wake = Math.max(state.wake, (cue.wake ?? 0) * w);
      shared.uRays.value += (cue.rays ?? 0) * w;
      if (cue.sight !== undefined && w > 0.05 && run.finish > time) state.sight = cue.cast[cue.sight][0].mesh.position;
      const pulse = cue.pulses?.findLast(p => p[0] <= u);
      if (pulse) {
        shared.uPulsePower.value = w * smoothstep(u - pulse[0], 0, 0.6) * (1 - smoothstep(u - pulse[0], 3, 5));
        shared.uPulse.value.set(pulse[1], pulse[2], pulse[3], (u - pulse[0]) * 9);
      }
      if (cue.breaches) shore = run;
    }
    divers.forEach((d, i) => {
      const b = CUES[1].breaches[i], u = shore ? time - shore.begun : 0;
      breach(d, b, u, !!shore && shore.begun + b[0] < shore.finish);      // a leap that has begun is always finished
    });
    return state;
  };
}

// Puts a creature between its usual place and where a moment wants it, facing the way it really moves.
const next = V(0, 0, 0), wantedAt = V(0, 0, 0), aim = new THREE.Object3D();
export function follow(who, mesh, time, usual, bank = 0) {
  const { lead } = who, w = lead ? lead.weight(time) : 0;
  if (!w) { who.facing = null; return; }
  const place = (t, out) => usual(t, out).lerp(lead.place(t, wantedAt), lead.weight(t));
  who.facing ??= mesh.quaternion.clone();
  place(time, mesh.position);
  place(time + 0.12, next);
  if (next.distanceToSquared(mesh.position) > 1e-6) {
    aim.position.copy(mesh.position);
    aim.lookAt(next);
    aim.rotateZ(bank);
    who.facing.slerp(aim.quaternion, 0.05);
  }
  mesh.quaternion.slerp(who.facing, Math.min(1, w * 12));
}

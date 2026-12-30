// Past the wreck: a whale skeleton to swim through, a garden of giant glowing plants and a drowned temple.
// main.js calls addBeyond() after everything else, so its random numbers don't move anything placed earlier.
import * as THREE from 'three';
import { between, floorHeight, noise, random } from './world.js';
import { shared, wet } from './water.js';
import * as life from './life.js';
import { paint, makeJelly } from './life.js';
import { fade } from './lod.js';
import { ball, glowMaterial, join, loft, polyps, seaPen, tint, tubeWorms } from './details.js';

// ---------- Settings ----------
const GIANT_PENS = 54, GIANT_POLYPS = 60, SMALL_GLOW = 900, GARDEN_JELLIES = 14, SPARK_FISH = 260;
const NEON = [0x2fd8ff, 0x7a5cff, 0xff4fa8, 0x3dffb0];

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const many = (count, make) => Array.from({ length: count }, (_, i) => make(i));
const side = () => random() < 0.5 ? -1 : 1;

// ---------- Whale skeleton: runs along z from 0 (neck) to -30 (tail), backbone on top ----------
function skeleton() {
  const parts = [], spine = z => 6.3 - 0.0052 * (z + 9) ** 2;
  for (let i = 0; i < 27; i++) {
    const z = -i * 1.15, y = spine(z), s = 1.05 - Math.max(0, i - 12) * 0.05;
    parts.push(new THREE.CylinderGeometry(0.34 * s, 0.34 * s, 0.8, 14, 2).rotateX(Math.PI / 2).translate(0, y, z));
    parts.push(ball(0, y + 0.62 * s, z - 0.1, 0.07, 0.55 * s, 0.24 * s, 8), ball(0, y, z, 0.95 * s, 0.07, 0.2 * s, 10));
  }
  for (let i = 0; i < 13; i++) for (const s of [-1, 1]) {
    const z = -0.8 - i * 1.5, size = 0.68 + 0.34 * Math.sin((i + 1.5) / 14 * Math.PI), y = spine(z), w = 3.7 * size, broken = random() < 0.12;
    const curve = new THREE.CatmullRomCurve3([V(s * 0.3, y, z), V(s * w * 0.72, y - 0.35, z - 0.15), V(s * w, y - 2.3, z - 0.5), V(s * w * 0.93, y - 4.6, z - 0.9), V(s * w * 0.62, -1.8, z - 1.1)]);
    const g = new THREE.TubeGeometry(broken ? new THREE.CatmullRomCurve3(curve.getPoints(20).slice(0, 11)) : curve, 34, 0.15 * size, 9);
    parts.push(g);
  }
  return join(parts);
}
function skull() {
  const parts = [], rings = many(22, i => {
    const t = i / 21, w = 0.16 + 1.35 * THREE.MathUtils.smoothstep(t, 0.35, 0.85) * (1 - 0.45 * THREE.MathUtils.smoothstep(t, 0.88, 1)) + 0.25 * t, h = 0.14 + 0.85 * THREE.MathUtils.smoothstep(t, 0.4, 0.9);
    return many(19, j => { const a = -j / 18 * Math.PI * 2; return [Math.sin(a) * w, Math.cos(a) * h + 0.9 + Math.sin(t * 2.6) * 0.8, 3.2 - t * 6]; });
  });
  parts.push(loft(rings));
  for (const s of [-1, 1]) parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(s * 1.3, 0.7, -2.4), V(s * 1.9, 0.3, -0.4), V(s * 1.5, 0.2, 1.8), V(s * 0.25, 0.4, 3.6)]), 30, 0.17, 9));
  return join(parts);
}
const bone = (v, c) => c.setRGB(0.15, 0.143, 0.12).multiplyScalar(0.8 + 0.35 * noise(v.x * 1.7, v.y * 1.7, v.z * 1.7) + 0.2 * noise(v.x * 7, v.y * 7, v.z * 7));

// ---------- Temple ----------
function column(height, broken) {
  const R = 0.62, shaft = new THREE.CylinderGeometry(R * 0.84, R, height, 80, 24, false).translate(0, height / 2 + 0.5, 0), p = shaft.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), flute = 1 - 0.07 * Math.abs(Math.cos(a * 10)) + 0.03 * noise(x * 2, y * 1.5, z * 2);
    const jag = broken && y > height ? noise(x * 2.2, z * 2.2, height) * 1.1 : 0;
    p.setXYZ(i, x * flute, y + jag, z * flute);
  }
  shaft.computeVertexNormals();
  const parts = [shaft, new THREE.BoxGeometry(1.7, 0.3, 1.7).translate(0, 0.15, 0), new THREE.CylinderGeometry(0.68, 0.8, 0.25, 32).translate(0, 0.42, 0)];
  if (!broken) parts.push(new THREE.CylinderGeometry(0.86, 0.54, 0.45, 32).translate(0, height + 0.7, 0), new THREE.BoxGeometry(1.8, 0.32, 1.8).translate(0, height + 1.06, 0));
  return join(parts);
}
function temple() {
  const parts = [], box = (w, h, d, x, y, z) => parts.push(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z));
  box(34, 4, 26, 0, -3.4, 0); box(31.5, 0.6, 23.5, 0, 0.6, 0); box(29, 0.6, 21, 0, 1.2, 0);
  box(27.6, 1.1, 1.9, 0, 12.42, 8.6);                                          // beam over the front row
  box(1.9, 1.1, 17, -12.7, 12.42, -0.6); box(1.9, 1.1, 9, 12.7, 12.42, 3.4);   // the right side has partly fallen
  const gable = new THREE.Shape([[-14.4, 0], [14.4, 0], [0, 4.6]].map(q => new THREE.Vector2(...q)));
  gable.holes.push(new THREE.Path([[-10.6, 0.7], [10.6, 0.7], [0, 3.9]].map(q => new THREE.Vector2(...q))));
  parts.push(new THREE.ExtrudeGeometry(gable, { depth: 1.6, bevelEnabled: false }).translate(0, 13.5, 7.8));
  // Altar: a round step, a fluted drum and a broad dish.
  const drum = new THREE.CylinderGeometry(1.35, 1.5, 1.5, 120, 1, true).translate(0, 2.85, 0), p = drum.attributes.position;
  for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), f = 1 - 0.06 * Math.abs(Math.cos(a * 12)); p.setXYZ(i, p.getX(i) * f, p.getY(i), p.getZ(i) * f); }
  drum.computeVertexNormals();
  const dish = new THREE.LatheGeometry([[0, 3.6], [1.5, 3.6], [1.75, 3.7], [2.05, 3.95], [2.1, 4.08], [1.95, 4.1], [1.5, 3.98], [0, 3.95]].map(q => new THREE.Vector2(...q)), 90);
  parts.push(new THREE.CylinderGeometry(2.5, 2.6, 0.3, 80).translate(0, 1.95, 0), drum, dish);
  return join(parts);
}

// ---------- Giant clam holding a pearl ----------
// Half a clam, hinged at the origin and opening towards +z. from, to: how far out from the hinge it reaches (0 to 1).
function valve(from, to, inset = 0) {
  const ACROSS = 200, OUT = 44, rings = [];
  for (let i = 0; i <= OUT; i++) {
    const v = from + (to - from) * i / OUT;
    rings.push(Array.from({ length: ACROSS + 1 }, (_, j) => {
      const u = j / ACROSS * Math.PI, fold = Math.cos(u * 10), edge = 1 + 0.07 * fold * v * v;
      const y = -0.72 * Math.sin(Math.PI * Math.min(1, v * 0.97 + 0.015)) ** 0.75 + 0.17 * fold * v ** 2.5 + inset;
      const scales = 0.02 * Math.max(0, Math.sin(v * 46)) * v;                                  // growth ridges
      return [-Math.cos(u) * 1.55 * v ** 0.8 * edge, y - scales, Math.sin(u) ** 0.85 * 1.5 * v * edge];
    }));
  }
  return loft(rings);
}
function makeClam(detail) {
  const clam = new THREE.Group(), open = -1.02;
  const shellMaterial = wet(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }), { detail });
  const nacre = wet(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, side: THREE.DoubleSide }), {});
  // The soft frilled lip, with the bright spots real giant clams have.
  const mantle = wet(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, side: THREE.DoubleSide }), { extra: shader => {
    shader.vertexShader = 'varying vec3 vLip;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vLip = position;
      transformed.y += 0.025 * sin(uTime * 0.9 + position.x * 5.0) + 0.012 * sin(uTime * 1.7 + position.z * 9.0);`);
    shader.fragmentShader = 'varying vec3 vLip;\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>', `
      float wavy = sin(vLip.x * 9.0 + 2.0 * sin(vLip.z * 7.0)) * sin(vLip.z * 11.0 + 2.0 * sin(vLip.x * 6.0));
      vec2 cell = fract(vLip.xz * 13.0 + wavy * 0.35) - 0.5;
      float spot = smoothstep(0.30, 0.10, length(cell));
      vec3 lip = mix(vec3(0.03, 0.10, 0.34), vec3(0.02, 0.30, 0.34), 0.5 + 0.5 * wavy);
      diffuseColor.rgb = lip * 1.4;
      totalEmissiveRadiance += lip * 0.55 + vec3(0.10, 0.75, 0.80) * spot * (0.55 + 0.25 * sin(uTime * 0.8 + vLip.x * 4.0));`);
  } });
  const chalk = (v, c) => c.setRGB(0.46, 0.44, 0.38).multiplyScalar(0.72 + 0.35 * noise(v.x * 3, v.y * 3, v.z * 3) + 0.2 * Math.hypot(v.x, v.z));
  const pearly = (v, c) => c.setRGB(0.62 + 0.08 * Math.sin(v.x * 4), 0.62, 0.62 + 0.08 * Math.sin(v.z * 5));
  const outside = paint(valve(0.02, 1), chalk), inside = paint(valve(0.04, 0.985, 0.035), pearly), lip = paint(valve(0.7, 0.95, 0.075), new THREE.Color(1, 1, 1));
  for (const upper of [false, true]) {
    const half = new THREE.Group();
    half.add(new THREE.Mesh(outside, shellMaterial), new THREE.Mesh(inside, nacre), new THREE.Mesh(lip, mantle));
    if (upper) { half.scale.y = -1; half.rotation.x = open; half.position.y = 0.04; clam.userData.lid = half; }
    clam.add(half);
  }
  // The pearl: soft bands of colour that shift as you move, brightest at the heart.
  const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.44, 72, 48), wet(new THREE.MeshStandardMaterial({ color: 0xb8b4ac, roughness: 0.18 }), { extra: shader => {
    shader.vertexShader = 'varying vec3 vBall;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vBall = position / 0.44;');
    shader.fragmentShader = 'varying vec3 vBall;\n' + shader.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>')
      .replace('#include <emissivemap_fragment>', `
        float facing = clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0);
        float swirl = sin(vBall.y * 5.0 + 1.6 * sin(vBall.x * 3.0 + uTime * 0.12) + 1.3 * sin(vBall.z * 4.0 - uTime * 0.09));
        vec3 sheen = 0.5 + 0.5 * cos(6.2831 * (facing * 0.9 + swirl * 0.10 + vec3(0.02, 0.30, 0.58)));
        vec3 body = mix(vec3(0.95, 0.86, 0.80), sheen, 0.38);
        totalEmissiveRadiance += body * (0.45 + 0.95 * facing * facing) * (0.94 + 0.06 * sin(uTime * 0.7));`);
  } }));
  pearl.position.set(0, -0.06, 0.84);
  clam.add(pearl);
  return clam;
}

export function addBeyond({ scene, matrix, instanced, scatterModel, unit, addSchool, models, coralRock, crowd, grain }) {
  const standard = (options, effects) => wet(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide, ...options }), effects);
  const ground = (x, z, size, sink = 0.03, tilt = 0.12) => matrix(x, floorHeight(x, z) - size * sink, z, size, random() * 6.28, between(-tilt, tilt), between(-tilt, tilt));
  const off = (inner, outer) => side() * between(inner, outer);

  // ----- Whale fall -----
  const boneMaterial = standard({}, { detail: { map: grain.skin, scale: 0.45, strength: 0.7, bump: 0.03 } }), neck = -277, base = (floorHeight(0, -280) + floorHeight(0, -290) + floorHeight(0, -300)) / 3;
  const bones = new THREE.Mesh(paint(skeleton(), bone), boneMaterial);
  bones.position.set(0, base, neck);
  const head = new THREE.Mesh(paint(skull(), bone), boneMaterial);
  head.position.set(6.6, floorHeight(6.6, -274) - 0.3, -274);
  head.rotation.set(0.05, -0.55, 0.12);
  head.scale.setScalar(1.25);
  scene.add(fade(bones, 34), fade(head, 6));
  const around = many(70, () => { const x = off(3.4, 8.5), z = between(-308, -272); return ground(x, z, between(0.5, 1.2)); });
  instanced(tubeWorms(), standard({ roughness: 0.5 }, { sway: 0.03 }), around, null, false);

  // ----- Glowing garden -----
  const pens = many(GIANT_PENS, () => { const z = between(-398, -345), x = off(4.5, 27); return ground(x, z, between(3.5, 5) + Math.abs(x) * between(0.05, 0.3), 0.02, 0.08); });
  instanced(seaPen(), glowMaterial(0.9, 0.05), pens, pens.map(() => tint(NEON)), false);
  const stands = many(GIANT_POLYPS, () => ground(off(3.6, 24), between(-400, -336), between(1.8, 5), 0.02, 0.08));
  instanced(polyps(), glowMaterial(0.9, 0.05), stands, stands.map(() => tint(NEON)), false);
  const beds = many(46, () => [off(2.4, 20), between(-500, -246)]);
  for (const shape of [seaPen(), polyps()]) {
    const spots = [];
    while (spots.length < SMALL_GLOW / 2) {
      const bed = beds[Math.floor(random() * beds.length)], x = bed[0] + between(-2.8, 2.8), z = bed[1] + between(-2.8, 2.8);
      if (Math.abs(x) > 1.8) spots.push(ground(x, z, between(0.35, 1.3)));
    }
    instanced(shape, glowMaterial(1.3, 0.12), spots, spots.map(() => tint(NEON)), false);
  }
  const jellies = many(GARDEN_JELLIES, i => {
    const jelly = makeJelly(NEON[i % 4]), x = (i % 2 ? 1 : -1) * between(4, 16), z = -350 - i * 4.2, y = floorHeight(x, z) + between(10, 17);
    jelly.scale.setScalar(between(0.8, 1.9));
    jelly.rotation.set(between(-0.2, 0.2), random() * 6.28, between(-0.2, 0.2));
    jelly.position.set(x, y, z);
    scene.add(fade(jelly, 10));
    return { jelly, y };
  });

  // ----- Temple -----
  const stone = standard({}, { detail: { map: grain.marble, scale: 0.26, strength: 0.8, bump: 0.05 } });
  const marble = (v, c) => c.setRGB(0.42, 0.43, 0.4).multiplyScalar(0.85 + 0.3 * noise(v.x * 0.6, v.y * 0.6, v.z * 0.6));
  const at = V(0, floorHeight(0, -500) + 0.4, -512);
  const hall = new THREE.Mesh(paint(temple(), marble), stone);
  hall.position.copy(at);
  scene.add(fade(hall, 20));
  const whole = [], broken = [], onSteps = (x, z) => matrix(at.x + x, at.y + 1.8, at.z + z, 1, random() * 6.28);
  for (let i = 0; i < 6; i++) whole.push(onSteps(-12.7 + i * 5.08, 8.6));
  for (const z of [3.4, -2, -7.4]) { whole.push(onSteps(-12.7, z)); (z > 0 ? whole : broken).push(onSteps(12.7, z)); }
  for (let i = 1; i < 5; i++) (i % 2 ? broken : whole).push(onSteps(-12.7 + i * 5.08, -7.4));
  for (let i = 0; i < 7; i++) for (const s of [-1, 1]) {                       // the avenue leading to it
    const x = s * 7.5, z = -434 - i * 8.5, m = matrix(x, floorHeight(x, z) - 0.35, z, 1, random() * 6.28, between(-0.06, 0.06), between(-0.06, 0.06));
    (random() < 0.42 ? broken : whole).push(m);
  }
  for (const [x, z, turn] of [[11.5, -452, 0.5], [-11, -470, 2.2], [13, -488, 1.1]]) whole.push(matrix(x, floorHeight(x, z) + 0.45, z, 1, turn, Math.PI / 2 - 0.04));
  instanced(paint(column(9.4, false), marble), stone, whole);
  instanced(paint(column(4.2, true), marble), stone, broken);
  scatterModel(unit(models.rock), many(220, () => ground(off(1.5, 24), between(-505, -245), between(0.15, 1.1), 0.2, 0.4)));
  scatterModel({ ...unit(models.boulder), material: standard({ ...coralRock, vertexColors: false, side: THREE.FrontSide, color: 0xa89a8e, roughness: 1 }, { rock: true }) },
    many(46, i => { const z = -246 - i * 5.4, size = between(4, 13), x = (i % 2 ? 1 : -1) * between(size * 0.5 + 13, size * 0.5 + 26); return matrix(x, floorHeight(x, z) - size * 0.1, z, [size, size * between(1, 2.4), size], random() * 6.28); }));

  // The light on the altar really lights what is around it: see uBeacon in water.js.
  const clam = makeClam({ map: grain.rock, scale: 0.55, strength: 0.7, bump: 0.03 }), dish = at.y + 4;
  clam.position.set(at.x, dish + 0.92, at.z - 0.75);
  clam.scale.setScalar(1.25);
  scene.add(fade(clam, 4));
  shared.uBeacon.value.set(at.x, dish + 1.25, at.z + 0.75);
  // Living things that have settled on and around the altar.
  const ringed = (count, near, far, y, low, high) => many(count, i => { const a = (i + random() * 0.7) / count * 6.28, d = between(near, far); return matrix(at.x + Math.cos(a) * d, y, at.z + Math.sin(a) * d, between(low, high), random() * 6.28, between(-0.15, 0.15), between(-0.15, 0.15)); });
  const reefTints = [0xc98a4b, 0xc46a86, 0x7f8fd6, 0xd9b36a], growing = standard({ roughness: 0.8 }, { sway: 0.12 });
  const soft = [...ringed(13, 1.65, 1.95, dish + 0.02, 0.35, 0.6), ...ringed(16, 2.1, 3.3, at.y + 1.8, 0.6, 1.1)];
  instanced(life.anemone(), growing, soft, soft.map(() => tint([0xc79a6a, 0x9fae6a, 0xc98aa8])), false);
  const hard = [...ringed(9, 1.7, 1.95, dish, 0.22, 0.4), ...ringed(12, 2.7, 3.8, at.y + 1.8, 0.4, 0.85)];
  instanced(life.staghorn(), standard(), hard, hard.map(() => tint(reefTints)), false);
  const lights = [...ringed(10, 1.7, 2, dish, 0.25, 0.45), ...ringed(22, 2.8, 4.6, at.y + 1.8, 0.4, 0.9)];
  instanced(polyps(), glowMaterial(0.8, 0.08), lights, lights.map(() => tint([0x2fd8ff, 0x3dffb0, 0x7a5cff])), false);

  const sparks = crowd(new THREE.OctahedronGeometry(1).scale(0.16, 0.2, 0.55), wet(new THREE.MeshStandardMaterial({ color: 0x224455, emissive: 0x3fd0ff, emissiveIntensity: 0.9 }), { swim: 0.06 }));
  const half = Math.floor(SPARK_FISH / 2);
  addSchool(sparks, 0, half, { x: 0, y: floorHeight(0, -372) + 12, z: -372, rx: 12, rz: 11, speed: 0.1, spread: 5, size: 0.2 });
  addSchool(sparks, half, SPARK_FISH - half, { x: 0, y: at.y + 8.5, z: at.z, rx: 8, rz: 8, speed: -0.14, spread: 4, size: 0.2 });

  return (time, cameraZ) => {
    if (cameraZ > -130) return;          // nothing here can be seen from further up
    jellies.forEach(({ jelly, y }, i) => { jelly.position.y = y + Math.sin(time * 0.35 + i * 1.7) * 0.8; });
    clam.userData.lid.rotation.x = -1.02 + 0.05 * Math.sin(time * 0.45);          // breathes slowly
  };
}

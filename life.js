// Shapes made in code: palms, corals, plants, jellyfish, mantas and small fish.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { between, noise, random } from './world.js';
import { shared, waterGLSL, wet } from './water.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export function paint(geometry, color) {      // color: a Color, or a function of the vertex position
  const p = geometry.attributes.position, out = new Float32Array(p.count * 3), v = V(), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    (typeof color === 'function' ? color(v, c) : c.copy(color)).toArray(out, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(out, 3));
  return geometry;
}

// ---------- Palm tree ----------
export function makePalm(height, lean, bark) {
  const palm = new THREE.Group();
  const curve = new THREE.QuadraticBezierCurve3(V(0, -0.5, 0), V(lean * 0.25, height * 0.55, 0), V(lean, height, 0));
  const trunk = new THREE.TubeGeometry(curve, 40, 0.17, 14);
  const p = trunk.attributes.position, centre = V();
  for (let i = 0; i < p.count; i++) {  // wider base, slight rings
    const t = Math.floor(i / 15) / 40;
    curve.getPointAt(t, centre);
    const width = 1 + 1.1 * Math.exp(-t * 14) - t * 0.25 + 0.03 * Math.sin(t * height * 22);
    p.setXYZ(i, centre.x + (p.getX(i) - centre.x) * width, p.getY(i), centre.z + (p.getZ(i) - centre.z) * width);
  }
  trunk.computeVertexNormals();
  palm.add(new THREE.Mesh(trunk, bark));

  const fronds = [];
  for (let f = 0; f < 26; f++) {
    const age = f / 26, length = between(2.9, 3.7), lift = 1.25 - age * 1.9 + between(-0.1, 0.1);
    const spine = new THREE.QuadraticBezierCurve3(V(0, 0, 0), V(length * 0.5 * Math.cos(lift * 0.8), length * 0.55 * Math.sin(lift), 0),
      V(length * (0.92 - Math.max(0, -lift) * 0.4), length * (Math.sin(lift) * 0.55 - 0.45), 0));
    const green = new THREE.Color().setHSL(0.24 - age * 0.05, 0.55 - age * 0.1, 0.17 + random() * 0.05);
    if (age > 0.9) green.setHSL(0.1, 0.4, 0.22);        // a few dry, hanging fronds
    const pos = [], col = [], centreAt = V(), along = V();
    const vertex = (v, shade) => { pos.push(v.x, v.y, v.z); col.push(green.r * shade, green.g * shade, green.b * shade); };
    const N = 52;
    for (let i = 3; i < N; i++) for (const side of [-1, 1]) {
      const t = i / N;
      spine.getPointAt(t, centreAt);
      spine.getTangentAt(t, along);
      const size = 0.78 * Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.12)) ** 0.7 * between(0.85, 1.1);
      const out = V(along.x * 0.75, along.y * 0.75 - 0.1, side).normalize();
      const mid = centreAt.clone().addScaledVector(out, size * 0.5).add(V(0, 0.05, 0));
      const tip = centreAt.clone().addScaledVector(out, size).add(V(0, -0.24 * size - 0.06, 0));
      const w = along.clone().multiplyScalar(0.024);
      const a = centreAt.clone().sub(w), b = centreAt.clone().add(w), c = mid.clone().sub(w), d = mid.clone().add(w);
      for (const [q, s] of [[a, 0.75], [b, 0.75], [d, 1.05], [a, 0.75], [d, 1.05], [c, 1.05], [c, 1.05], [d, 1.05], [tip, 1.3]]) vertex(q, s);
    }
    const leaf = new THREE.BufferGeometry();
    leaf.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    leaf.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    leaf.computeVertexNormals();
    const stem = new THREE.TubeGeometry(spine, 10, 0.018, 5).toNonIndexed();
    stem.deleteAttribute('uv');
    paint(stem, green.clone().multiplyScalar(1.5));
    fronds.push(mergeGeometries([leaf, stem]).rotateY(f * 2.39996));
  }
  const crown = new THREE.Mesh(mergeGeometries(fronds), wet(new THREE.MeshStandardMaterial({
    vertexColors: true, side: THREE.DoubleSide, roughness: 0.5, emissive: 0x1a2a05, emissiveIntensity: 0.25,
  })));
  crown.position.set(lean, height - 0.05, 0);
  palm.add(crown);
  const nuts = Array.from({ length: 6 }, (_, i) => new THREE.SphereGeometry(0.14, 14, 10).scale(1, 1.2, 1).translate(lean + Math.cos(i * 1.05) * 0.22, height - 0.25, Math.sin(i * 1.05) * 0.22));
  palm.add(new THREE.Mesh(mergeGeometries(nuts), wet(new THREE.MeshStandardMaterial({ color: 0x5a4a1c, roughness: 0.7 }))));
  palm.traverse(o => { o.castShadow = o.receiveShadow = true; });
  palm.userData.crown = crown;
  return palm;
}

// ---------- Corals ----------
function branch(parts, from, dir, length, radius, level, spread, flat) {
  const to = from.clone().addScaledVector(dir, length);
  const piece = new THREE.CylinderGeometry(radius * 0.72, radius, length * 1.06, level > 1 ? 7 : 5, 3, level > 0);
  piece.translate(0, length / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir)).translate(from.x, from.y, from.z);
  parts.push(piece);
  if (!level) return;
  const count = random() < 0.45 ? 3 : 2;
  for (let i = 0; i < count; i++) {
    const next = dir.clone().add(V(between(-1, 1) * spread, between(0.05, 0.5), between(-1, 1) * spread * (flat ? 0.08 : 1))).normalize();
    branch(parts, to, next, length * between(0.68, 0.95), radius * 0.72, level - 1, spread, flat);
  }
}
const tips = (low, high) => {          // pale growing tips
  const a = new THREE.Color(low), b = new THREE.Color(high);
  return (v, c) => c.copy(a).lerp(b, THREE.MathUtils.smoothstep(v.length(), 0.35, 1.05));
};
export function staghorn() {
  const parts = [];
  for (let i = 0; i < 9; i++) branch(parts, V(0, 0, 0), V(between(-1, 1), between(0.4, 1), between(-1, 1)).normalize(), 0.3, 0.048, 3, 0.75);
  return paint(mergeGeometries(parts), tips(0x8a8a8a, 0xffffff));
}
export function seaFan() {
  const parts = [];
  for (let i = 0; i < 5; i++) branch(parts, V(0, 0, 0), V((i - 2) * 0.33, 1, 0).normalize(), 0.27, 0.017, 5, 0.6, true);
  return paint(mergeGeometries(parts), tips(0xaaaaaa, 0xffffff));
}
export function brainCoral() {
  const g = new THREE.SphereGeometry(1, 150, 80, 0, Math.PI * 2, 0, Math.PI * 0.62), p = g.attributes.position, v = V();
  const shade = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const warp = noise(v.x * 2.2, v.y * 2.2, v.z * 2.2) * 5 + noise(v.x * 5 + 9, v.y * 5, v.z * 5) * 2.2;
    const ridge = Math.abs(Math.sin(warp * 2.6 + v.x * 3));
    shade.fill(0.35 + ridge * 0.65, i * 3, i * 3 + 3);
    v.multiplyScalar(1 + ridge * 0.045 + noise(v.x, v.y, v.z) * 0.13);
    p.setXYZ(i, v.x, v.y * 0.75, v.z);
  }
  g.setAttribute('color', new THREE.BufferAttribute(shade, 3));
  g.computeVertexNormals();
  return g;
}
export function tableCoral() {
  const top = new THREE.CylinderGeometry(1, 0.25, 0.3, 72, 14, false), p = top.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z), a = Math.atan2(z, x);
    const edge = 1 + 0.16 * noise(Math.cos(a) * 1.6, Math.sin(a) * 1.6, 3) + 0.05 * Math.sin(a * 23);
    p.setXYZ(i, x * edge, p.getY(i) + 0.75 + noise(x * 9, z * 9, 1) * 0.035 + r * r * 0.1, z * edge);
  }
  top.computeVertexNormals();
  const stalk = new THREE.CylinderGeometry(0.22, 0.34, 0.8, 16, 3).translate(0, 0.3, 0);
  return paint(mergeGeometries([top, stalk]), (v, c) => c.setScalar(0.45 + 0.55 * THREE.MathUtils.smoothstep(Math.hypot(v.x, v.z), 0.4, 1)));
}
export function tubeSponge() {
  const parts = [];
  for (let i = 0; i < 7; i++) {
    const h = between(0.45, 1.1), r = between(0.09, 0.15);
    const outline = [[r * 0.6, 0], [r * 0.95, h * 0.3], [r * 1.1, h * 0.7], [r * 1.05, h * 0.96], [r * 0.88, h], [r * 0.7, h * 0.95], [r * 0.6, h * 0.5]].map(q => new THREE.Vector2(...q));
    parts.push(new THREE.LatheGeometry(new THREE.SplineCurve(outline).getPoints(18), 18)
      .rotateZ(between(-0.25, 0.25)).rotateX(between(-0.25, 0.25)).translate(between(-0.25, 0.25), 0, between(-0.25, 0.25)));
  }
  return paint(mergeGeometries(parts), (v, c) => c.setScalar(0.4 + 0.6 * Math.min(1, v.y)));
}
export function anemone() {
  const parts = [];
  for (let i = 0; i < 90; i++) {
    const r = Math.sqrt(random()) * 0.32, a = random() * 6.283, h = between(0.3, 0.5);
    const curve = new THREE.QuadraticBezierCurve3(V(0, 0, 0), V(r * 0.3, h * 0.6, 0), V(r * 0.9, h, 0));
    parts.push(new THREE.TubeGeometry(curve, 6, 0.015, 5).rotateY(a).translate(Math.cos(a) * r, 0, -Math.sin(a) * r));
  }
  return paint(mergeGeometries(parts), (v, c) => c.setScalar(0.25 + 1.6 * Math.max(0, v.y)));
}
export function seagrass() {
  const pos = [], col = [];
  for (let i = 0; i < 38; i++) {
    const x = between(-0.45, 0.45), z = between(-0.45, 0.45), a = random() * 6.283, h = between(0.45, 1.15), w = 0.013;
    const dx = Math.cos(a) * w, dz = Math.sin(a) * w, lean = between(0, 0.22);
    for (let s = 0; s < 5; s++) {
      const at = q => [x - dz / w * lean * q * q, h * q, z + dx / w * lean * q * q, 1 - q * 0.75];
      const [ax, ay, az, aw] = at(s / 5), [bx, by, bz, bw] = at((s + 1) / 5);
      for (const [px, py, pz, pw, side] of [[ax, ay, az, aw, -1], [ax, ay, az, aw, 1], [bx, by, bz, bw, 1], [ax, ay, az, aw, -1], [bx, by, bz, bw, 1], [bx, by, bz, bw, -1]]) {
        pos.push(px + dx * side * pw, py, pz + dz * side * pw);
        const shade = 0.3 + py * 0.8;
        col.push(shade, shade, shade);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

// ---------- Small silver fish for big shoals (swims towards +z) ----------
export function smallFish() {
  const body = new THREE.SphereGeometry(0.5, 14, 10), p = body.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i), slim = z < 0 ? 1 - Math.abs(z) * 0.9 : 1;
    p.setXYZ(i, p.getX(i) * 0.2 * slim, p.getY(i) * 0.42 * slim, z);
  }
  body.computeVertexNormals();
  body.deleteAttribute('uv');
  const fins = new THREE.BufferGeometry();
  const tri = [[0, 0, -0.42], [0, 0.17, -0.66], [0, 0.02, -0.55], [0, 0, -0.42], [0, 0.02, -0.55], [0, -0.17, -0.66], [0, 0.19, 0.08], [0, 0.29, -0.12], [0, 0.13, -0.22]];
  fins.setAttribute('position', new THREE.Float32BufferAttribute(tri.flat(), 3));
  fins.setAttribute('normal', new THREE.Float32BufferAttribute(tri.flatMap(() => [1, 0, 0]), 3));
  return paint(mergeGeometries([body.toNonIndexed(), fins]), (v, c) => v.y > 0.07 ? c.setRGB(0.12, 0.2, 0.26) : c.setRGB(0.85, 0.9, 0.92));
}

// ---------- Manta ray (swims towards +z) ----------
export function makeManta() {
  const SPAN = 60, CHORD = 24, shapes = [];
  for (const side of [1, -1]) {        // back, then belly
    const pos = [], col = [], index = [];
    for (let i = 0; i <= SPAN; i++) for (let j = 0; j <= CHORD; j++) {
      const s = i / SPAN * 2 - 1, a = Math.abs(s), t = j / CHORD;
      const front = 0.62 - 0.75 * a ** 1.7 + (a < 0.17 ? 0.03 : 0), back = -0.75 + 0.42 * a ** 0.75 - 0.05 * a;
      const z = back + (front - back) * t;
      const thick = 0.2 * (1 - a) ** 2.2 * Math.sin(Math.PI * t) ** 0.7 + 0.012 * Math.sin(Math.PI * t);
      pos.push(s * 1.9, thick * side, z);
      const patch = noise(s * 3, z * 3, 2);
      if (side > 0) { const d = 0.035 + 0.12 * THREE.MathUtils.smoothstep(patch, 0, 0.6); col.push(d, d * 1.05, d * 1.15); }
      else { const d = patch > 0.45 ? 0.15 : 0.75 - a * 0.35; col.push(d, d, d); }
      if (i < SPAN && j < CHORD) {
        const q = i * (CHORD + 1) + j, r = q + CHORD + 1;
        index.push(...(side > 0 ? [q, q + 1, r, r, q + 1, r + 1] : [q, r, q + 1, r, r + 1, q + 1]));
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(index);
    shapes.push(g);
  }
  const dark = new THREE.Color(0x0b0d10);
  const add = g => { g.deleteAttribute('uv'); g.deleteAttribute('normal'); shapes.push(paint(g, dark)); };
  add(new THREE.CylinderGeometry(0.004, 0.022, 1.7, 6).rotateX(-Math.PI / 2).translate(0, 0, -1.55));
  for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.06, 10, 8).scale(0.6, 1, 3).rotateY(-s * 0.2).translate(s * 0.26, -0.02, 0.72));
  const g = mergeGeometries(shapes);
  g.computeVertexNormals();
  const material = wet(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide }), {
    extra: shader => {
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float wing = abs(position.x) / 1.9;
        transformed.y += wing * wing * 0.75 * sin(uTime * 1.5 - wing * 1.3 + position.z * 0.5);`);
    },
  });
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  return mesh;
}

// ---------- Jellyfish ----------
export function makeJelly(color) {
  const uniforms = { ...shared, uColor: { value: new THREE.Color(color) }, uPhase: { value: random() * 6.28 } };
  const material = trailing => new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      uniform float uTime, uPhase; varying vec3 vN, vP, vL;
      void main() {
        vec3 p = position; vL = position;
        float beat = uTime * 1.8 + uPhase;
        ${trailing
          ? `float d = -p.y; p.xz *= 1.0 + 0.10 * sin(beat);
             p.x += sin(d * 1.6 - uTime * 1.3 + uPhase + position.z * 3.0) * 0.10 * d;
             p.z += cos(d * 1.3 - uTime * 1.1 + position.x * 3.0) * 0.10 * d;`
          : `float rim = 1.0 - smoothstep(-0.1, 0.9, p.y);
             p.xz *= 1.0 + rim * 0.17 * sin(beat); p.y += rim * 0.10 * sin(beat + 1.2);`}
        vec4 w = modelMatrix * vec4(p, 1.0);
        vP = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vN, vP, vL; uniform vec3 uColor;
      ${waterGLSL}
      void main() {
        vec3 V = normalize(cameraPosition - vP);
        float rim = pow(1.0 - abs(dot(normalize(vN), V)), 2.0);
        float a = atan(vL.z, vL.x);
        ${trailing
          ? 'float g = 0.42 * exp(vL.y * 0.42);'
          : `float ribs = pow(abs(sin(a * 8.0)), 14.0) * (1.0 - vL.y);
             float heart = smoothstep(0.55, 0.0, length(vL.xz)) * (0.5 + 0.5 * pow(abs(sin(a * 2.0)), 3.0));
             float g = 0.05 + rim * 0.75 + ribs * 0.22 + heart * 0.4 + smoothstep(0.1, 0.0, vL.y) * 0.5;`}
        float dist = distance(cameraPosition, vP);
        gl_FragColor = vec4(mix(uColor, vec3(1.0), rim * 0.25) * g * exp(-dist * 0.045) * 1.3 * pulseAt(vP), 1.0);
      }`,
  });
  const jelly = new THREE.Group();
  const outline = [];
  for (let i = 0; i <= 26; i++) { const t = i / 26 * 1.72; outline.push(new THREE.Vector2(Math.sin(t) * (1 - 0.06 * Math.max(0, t - 1.4)), Math.cos(t) * 0.82)); }
  jelly.add(new THREE.Mesh(new THREE.LatheGeometry(outline, 64), material(false)));
  const parts = [];
  for (let i = 0; i < 28; i++) {
    const a = i / 28 * 6.283, h = between(3, 6);
    parts.push(new THREE.CylinderGeometry(0.009, 0.004, h, 4, 24).translate(Math.cos(a) * 0.95, -h / 2, Math.sin(a) * 0.95));
  }
  for (let i = 0; i < 5; i++) {        // frilly arms in the middle
    const h = between(2, 3.2), arm = new THREE.PlaneGeometry(0.34, h, 6, 50), p = arm.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const y = p.getY(k) - h / 2, edge = Math.abs(p.getX(k)) / 0.17;
      p.setXYZ(k, p.getX(k) * (1 + y / h * 0.7), y + 0.3, edge * 0.09 * Math.sin(y * 13 + i) + 0.12);
    }
    parts.push(arm.rotateY(i * 1.257));
  }
  parts.forEach(g => g.computeVertexNormals());
  jelly.add(new THREE.Mesh(mergeGeometries(parts), material(true)));
  jelly.traverse(o => { o.frustumCulled = false; });
  return jelly;
}

// ---------- Drifting specks that always surround the camera ----------
export function makeSpecks(count) {
  const pos = new Float32Array(count * 3).map(() => random() * 40);
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mesh = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { ...shared, uScale: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      uniform float uTime, uScale; varying float vFade, vGlow; varying vec3 vP;
      void main() {
        vec3 p = position + vec3(sin(uTime * 0.2 + position.y), -uTime * 0.13, cos(uTime * 0.17 + position.x));
        p = cameraPosition + mod(p - cameraPosition, 40.0) - 20.0;
        vP = p;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        float d = -mv.z;
        vFade = smoothstep(20.0, 6.0, d) * smoothstep(0.4, 1.6, d) * step(p.y, -0.3);
        vGlow = step(0.93, fract(position.x * 7.13)) * smoothstep(-32.0, -58.0, p.y) * (0.5 + 0.5 * sin(uTime * 1.5 + position.z * 9.0));
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uScale * (0.012 + 0.02 * fract(position.z * 3.7) + vGlow * 0.05) / max(d, 0.1);
      }`,
    fragmentShader: /* glsl */`
      varying float vFade, vGlow; varying vec3 vP;
      ${waterGLSL}
      void main() {
        float soft = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
        float beam = smoothstep(0.80, 0.985, dot(normalize(vP - cameraPosition), uLook)) * uLamp;
        vec3 c = vec3(0.35, 0.5, 0.5) * daylight(-vP.y) + vec3(0.30, 0.28, 0.25) * beam + vec3(0.1, 0.9, 1.0) * vGlow * 2.0;
        gl_FragColor = vec4(c * soft * vFade, 1.0);
      }`,
  }));
  mesh.frustumCulled = false;
  return mesh;
}

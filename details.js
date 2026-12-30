// Extra scenery that fills the empty stretches: beach plants, kelp, sea stacks, glowing deep-sea life, wreckage.
// main.js calls addDetails() last, so its random numbers don't move anything placed earlier.
import * as THREE from 'three';
import { follow } from './moments.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { between, floorHeight, noise, random } from './world.js';
import { shared, waterGLSL, wet } from './water.js';
import * as life from './life.js';
import { fade } from './lod.js';

// ---------- Settings ----------
const DUNE_GRASS = 760, SHRUBS = 46, BEACH_BITS = 420, GULLS = 7;
const REEF_FLOOR_CORAL = 300, RUBBLE = 420, STARFISH = 90, URCHINS = 110, KELP = 130, TURTLES = 4;
const SEA_STACKS = 34, WALL_FANS = 420, GLOW_PLANTS = 520, LANTERN_FISH = 220, WRECK_BITS = 46;

const { paint } = life;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const pick = list => list[Math.floor(random() * list.length)];
const side = () => random() < 0.5 ? -1 : 1;
export const tint = (list, low = 0.8, high = 1.2) => new THREE.Color(pick(list)).multiplyScalar(between(low, high));
export const join = parts => mergeGeometries(parts.map(p => {
  const g = p.index ? p.toNonIndexed() : p;
  g.deleteAttribute('uv');
  return g;
}));
export const ball = (x, y, z, sx, sy, sz, detail = 12) => new THREE.SphereGeometry(1, detail, Math.ceil(detail * 0.7)).scale(sx, sy, sz).translate(x, y, z);

// ---------- Shapes ----------
// A bunch of arching leaves: thin for grass, broad for shrubs.
function tuft({ blades, length, width, arch, spread = 0.15, broad = false, base = () => [0, 0, 0] }) {
  const pos = [], col = [], SEG = 6;
  for (let i = 0; i < blades; i++) {
    const a = random() * 6.283, L = between(...length), bend = arch * between(0.5, 1.2), [bx, by, bz] = base(i);
    const ox = bx + Math.cos(a) * random() * spread, oz = bz + Math.sin(a) * random() * spread, shade = between(0.7, 1.1);
    const at = (q, s) => {
      const out = L * bend * q * q, w = width * (broad ? Math.sin(Math.PI * (q * 0.88 + 0.1)) : 1 - q * 0.92) * s;
      return [ox + Math.cos(a) * out - Math.sin(a) * w, by + L * (q - 0.5 * bend * q * q) + Math.abs(s) * width * (broad ? 0.25 : 0), oz + Math.sin(a) * out + Math.cos(a) * w];
    };
    for (let k = 0; k < SEG; k++) for (const s of broad ? [-1, 1] : [0]) {
      const q = k / SEG, r = (k + 1) / SEG, [l, m] = broad ? (s < 0 ? [-1, 0] : [0, 1]) : [-1, 1];
      for (const [t, e] of [[q, l], [q, m], [r, m], [q, l], [r, m], [r, l]]) {
        pos.push(...at(t, e));
        const c = shade * (0.45 + 0.55 * t);
        col.push(c, c, c);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return leafy(g);
}
const shrub = () => tuft({
  blades: 230, length: [0.22, 0.42], width: 0.055, arch: 0.8, spread: 0.05, broad: true,
  base: () => { const a = random() * 6.283, r = Math.sqrt(random()); return [Math.cos(a) * r * 0.75, 0.55 * Math.sqrt(1 - r * r) * between(0.3, 1), Math.sin(a) * r * 0.75]; },
});

// Leaves are lit as if they faced mostly upwards, on both sides; otherwise half of them turn black.
export function leafy(g) {
  const n = g.attributes.normal, v = V();
  for (let i = 0; i < n.count; i++) {
    v.fromBufferAttribute(n, i);
    if (v.y < 0) v.negate();
    v.multiplyScalar(0.55).add(V(0, 0.8, 0)).normalize().toArray(n.array, i * 3);
  }
  return g;
}
export const bothSides = shader => {
  shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
};

// Skin stretched over a row of rings; each ring is a list of points.
export function loft(rings) {
  const n = rings[0].length, index = [];
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < n - 1; j++) {
    const q = i * n + j, r = q + n;
    index.push(q, q + 1, r, r, q + 1, r + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(rings.flat(2), 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function rowBoat() {
  const hull = shrink => {
    const rings = [];
    for (let i = 0; i <= 28; i++) {
      const t = i / 28 * 2 - 1, wide = (0.72 * (1 - Math.abs(t) ** 2.6) + 0.02) * shrink, rim = 0.62 + 0.28 * t * t, keel = 0.3 * Math.abs(t) ** 3 + (1 - shrink) * 0.6;
      rings.push(Array.from({ length: 15 }, (_, j) => { const a = j / 14 * Math.PI; return [-Math.cos(a) * wide, rim - (rim - keel) * Math.sin(a) ** 0.7, t * 2.1 * shrink]; }));
    }
    return loft(rings);
  };
  const wood = new THREE.Color(0x9a7650), parts = [
    paint(hull(1), (v, c) => c.set(v.y > 0.5 ? 0xe9e2d2 : 0x2f7f8c).multiplyScalar(0.85 + 0.15 * Math.sin(v.y * 60))),
    paint(hull(0.95), wood),
  ];
  for (const z of [-0.95, 0.1, 1.05]) parts.push(paint(new THREE.BoxGeometry(1.22 - Math.abs(z) * 0.22, 0.05, 0.26).translate(0, 0.5, z), wood));
  for (const s of [-1, 1]) {
    parts.push(paint(new THREE.CylinderGeometry(0.025, 0.025, 2.3, 8).rotateX(Math.PI / 2).translate(s * 0.25, 0.56, 0), wood));
    parts.push(paint(new THREE.BoxGeometry(0.16, 0.025, 0.5).translate(s * 0.25, 0.56, 1.3), wood));
  }
  return join(parts);
}

function starfish() {
  const g = new THREE.SphereGeometry(1, 60, 12), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i)), r = Math.hypot(p.getX(i), p.getZ(i)), arm = 0.32 + 0.68 * Math.abs(Math.cos(a * 2.5)) ** 2.4;
    p.setXYZ(i, p.getX(i) * arm, p.getY(i) * 0.2 * (1.15 - r * 0.7), p.getZ(i) * arm);
  }
  g.computeVertexNormals();
  return paint(g, (v, c) => c.setScalar(0.75 + 0.3 * noise(v.x * 9, v.z * 9)));
}
function urchin() {
  const parts = [ball(0, 0.2, 0, 0.28, 0.22, 0.28)];
  for (let i = 0; i < 90; i++) {
    const dir = V(between(-1, 1), between(-0.15, 1), between(-1, 1)).normalize();
    parts.push(new THREE.ConeGeometry(0.014, 0.6, 4).translate(0, 0.45, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir)).translate(0, 0.2, 0));
  }
  return paint(join(parts), (v, c) => c.setScalar(0.4 + v.length() * 0.7));
}
function crab() {
  const parts = [ball(0, 0.13, 0, 0.17, 0.08, 0.12)];
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const z = (i - 1.5) * 0.06;
      parts.push(new THREE.CylinderGeometry(0.012, 0.012, 0.17, 5).rotateZ(-s * 1.1).translate(s * 0.21, 0.16, z * 1.4));
      parts.push(new THREE.CylinderGeometry(0.011, 0.004, 0.2, 5).rotateZ(s * 0.35).translate(s * 0.31, 0.1, z * 1.7));
    }
    parts.push(ball(s * 0.17, 0.13, 0.17, 0.045, 0.04, 0.075, 8), new THREE.CylinderGeometry(0.008, 0.008, 0.07, 5).translate(s * 0.05, 0.22, 0.09), ball(s * 0.05, 0.26, 0.09, 0.016, 0.016, 0.016, 6));
  }
  return paint(join(parts), (v, c) => v.y > 0.24 ? c.set(0x111111) : c.set(0xc4552c).multiplyScalar(0.6 + v.y * 2.5));
}

// Kelp: one unit tall, scaled up when planted.
function kelp() {
  const parts = [], green = new THREE.Color();
  for (let s = 0; s < 4; s++) {
    const a = s * 1.57 + between(-0.5, 0.5), top = between(0.65, 1), ox = Math.cos(a) * 0.05, oz = Math.sin(a) * 0.05;
    const curve = new THREE.CatmullRomCurve3([V(ox * 0.3, 0, oz * 0.3), V(ox, top * 0.35, oz), V(ox * 1.6 + 0.02, top * 0.7, oz * 1.2), V(ox * 1.2, top, oz * 2)]);
    parts.push(new THREE.TubeGeometry(curve, 20, 0.0022, 5));
    for (let i = 1; i < 26; i++) {
      const at = curve.getPoint(i / 26), blade = new THREE.PlaneGeometry(0.017, between(0.09, 0.15), 2, 5), p = blade.attributes.position;
      for (let k = 0; k < p.count; k++) {
        const y = p.getY(k) / 0.12 + 0.5, w = Math.max(0.08, Math.sin(Math.PI * Math.min(1, y * 0.9 + 0.08)));
        p.setXYZ(k, p.getX(k) * w, p.getY(k) + 0.06, 0.006 * Math.sin(y * 9));
      }
      parts.push(blade.rotateX(between(0.7, 1.3)).rotateY(i * 2.4 + s).translate(at.x, at.y, at.z));
    }
  }
  const g = join(parts);
  g.computeVertexNormals();
  return paint(leafy(g), (v, c) => c.copy(green.setHSL(0.115 + v.y * 0.035, 0.6, 0.12 + v.y * 0.15)));
}

// Swimmers face +z. Flippers are separate meshes so they can paddle.
function makeTurtle(detail) {
  const turtle = new THREE.Group(), skin = wet(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }), { detail });
  const shell = new THREE.SphereGeometry(1, 60, 36), p = shell.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    p.setXYZ(i, x * 0.52 * (1 + z * 0.14), y > 0 ? y * 0.27 : y * 0.12, z * 0.66);
  }
  shell.computeVertexNormals();
  const spotted = (v, c) => c.set(noise(v.x * 16, v.y * 16, v.z * 16) > -0.1 ? 0x4a5236 : 0xb5ad7c);
  const plates = (v, c) => {
    if (v.y < 0) return c.set(0xd8cb95);
    const seam = Math.min(Math.abs(Math.sin(v.z * 7.5 + Math.abs(v.x) * 2)), Math.abs(Math.sin(v.x * 8.5 + 1.57)));
    return c.set(0x6b4a26).lerp(new THREE.Color(0xc09a55), 0.5 + 0.5 * noise(v.x * 9, v.z * 9)).multiplyScalar(seam < 0.16 ? 0.35 : 1);
  };
  const add = (g, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(g, skin); m.position.set(x, y, z); turtle.add(m); return m; };
  add(join([paint(shell, plates), paint(ball(0, 0.03, 0.8, 0.13, 0.12, 0.2), spotted), paint(ball(0, 0, 0.64, 0.12, 0.1, 0.16), spotted)]));
  turtle.userData.flippers = [];
  for (const s of [-1, 1]) {
    turtle.userData.flippers.push([add(paint(ball(0, 0, 0, 0.42, 0.028, 0.13, 16).translate(s * 0.36, 0, 0).rotateY(s * 0.55), spotted), s * 0.36, 0, 0.42), s, 1]);
    turtle.userData.flippers.push([add(paint(ball(0, 0, 0, 0.2, 0.025, 0.1, 12).translate(s * 0.15, 0, 0).rotateY(s * 0.9), spotted), s * 0.3, 0, -0.5), s, 0.4]);
  }
  return turtle;
}
// A smooth line through [x, y] points.
const through = points => x => {
  let i = 0;
  while (i < points.length - 2 && x > points[i + 1][0]) i++;
  const slope = k => { const l = points[Math.max(0, k - 1)], m = points[Math.min(points.length - 1, k + 1)]; return (m[1] - l[1]) / (m[0] - l[0]); };
  const [x1, y1] = points[i], [x2, y2] = points[i + 1], w = x2 - x1, t = THREE.MathUtils.clamp((x - x1) / w, 0, 1);
  return (2 * t ** 3 - 3 * t * t + 1) * y1 + (t ** 3 - 2 * t * t + t) * w * slope(i) + (3 * t * t - 2 * t ** 3) * y2 + (t ** 3 - t * t) * w * slope(i + 1);
};
// A fin lying flat, growing out along +x (s = 1) or -x. front, back, lift: lines giving its edges and height along its length.
function fin(length, s, thick, front, back, lift) {
  const rings = Array.from({ length: 41 }, (_, i) => {
    const t = i / 40, f = front(t), b = back(t);
    return Array.from({ length: 21 }, (_, j) => {
      const a = j / 20 * Math.PI * 2 * s, along = 0.5 + 0.5 * Math.cos(a);
      return [s * t * length, lift(t) + Math.sin(a) * thick * (1 - t * 0.85) * along ** 0.4 * (f - b), b + (f - b) * along];
    });
  });
  return loft(rings);
}
// Humpback whale, 11 units long, nose towards +z. Its markings, throat grooves and mouth are drawn in whaleSkin.
const whaleShape = {
  wide: through([[0, 0.07], [0.1, 0.14], [0.3, 0.55], [0.5, 0.98], [0.65, 1.1], [0.78, 1.04], [0.9, 0.76], [0.97, 0.42], [1, 0.03]]),
  top: through([[0, 0.15], [0.1, 0.24], [0.3, 0.62], [0.5, 0.95], [0.65, 0.95], [0.78, 0.74], [0.9, 0.42], [0.97, 0.2], [1, 0.02]]),
  bottom: through([[0, 0.15], [0.1, 0.24], [0.3, 0.6], [0.5, 1.02], [0.65, 1.22], [0.78, 1.18], [0.9, 0.82], [0.97, 0.42], [1, 0.03]]),
};
function whale() {
  const RINGS = 170, ROUND = 84;
  const body = loft(Array.from({ length: RINGS + 1 }, (_, i) => {
    const x = 1 - (1 - i / RINGS) ** 1.25, w = whaleShape.wide(x), t = whaleShape.top(x), b = whaleShape.bottom(x);
    return Array.from({ length: ROUND + 1 }, (_, j) => {
      const a = -j / ROUND * Math.PI * 2, c = Math.cos(a);
      return [Math.sin(a) * w, (c > 0 ? c * t : c * b) - 0.12 * x, x * 11 - 5.5];
    });
  }));
  const n = body.attributes.normal, one = V(), two = V();
  for (let i = 0; i <= RINGS; i++) {               // hide the seam along the back
    const q = i * (ROUND + 1), p = q + ROUND;
    one.fromBufferAttribute(n, q).add(two.fromBufferAttribute(n, p)).normalize();
    n.setXYZ(q, one.x, one.y, one.z); n.setXYZ(p, one.x, one.y, one.z);
  }
  const parts = [body];
  // Low, hooked fin on the back.
  parts.push(fin(0.62, 1, 0.09, through([[0, 0.55], [0.4, 0.2], [0.8, -0.18], [1, -0.42]]), through([[0, -0.6], [0.4, -0.38], [0.8, -0.42], [1, -0.46]]), () => 0).rotateZ(Math.PI / 2).translate(0, 0.62, -1.9));
  for (const s of [-1, 1]) {
    parts.push(fin(1.95, s, 0.1, through([[0, 0.5], [0.3, 0.42], [0.7, 0.02], [1, -0.52]]), through([[0, -0.32], [0.25, -0.5], [0.6, -0.45], [0.9, -0.52], [1, -0.56]]), t => 0.1 * t * t).translate(0, 0, -5.35));
    const knobs = t => 0.035 * Math.abs(Math.sin(t * 27)) * (1 - t * 0.5);
    parts.push(fin(3.3, s, 0.13, t => through([[0, 0.42], [0.25, 0.44], [0.6, 0.2], [0.9, -0.2], [1, -0.45]])(t) + knobs(t), through([[0, -0.38], [0.3, -0.42], [0.7, -0.45], [1, -0.5]]), t => -0.25 * Math.sin(t * 2.2))
      .rotateY(s * 0.42).rotateZ(-s * 0.32).translate(s * 0.82, -0.62, 1.75));
    const x = 0.79, a = 1.86;
    parts.push(ball(s * Math.sin(a) * whaleShape.wide(x) * 0.985, Math.cos(a) * whaleShape.bottom(x) - 0.12 * x, x * 11 - 5.5, 0.05, 0.062, 0.075, 14));
    parts.push(ball(s * 0.09, 0.79, 2.55, 0.05, 0.05, 0.2, 10));                                        // blowholes
  }
  for (let i = 0; i < 26; i++) {                    // bumps on the snout
    const x = 0.83 + (i % 9) * 0.017, a = (Math.floor(i / 9) - 1) * 0.62 + (i % 2) * 0.12;
    parts.push(ball(Math.sin(a) * whaleShape.wide(x), Math.cos(a) * whaleShape.top(x) - 0.12 * x, x * 11 - 5.5, 0.045, 0.035, 0.045, 8));
  }
  return paint(join(parts), new THREE.Color(1, 1, 1));
}
const whaleSkin = shader => {
  shader.vertexShader = 'varying vec3 vBody;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    vBody = position;
    float stroke = smoothstep(2.0, -5.5, position.z);
    transformed.y += 0.6 * stroke * sin(uTime * 0.9 + position.z * 0.45);
    float reach = max(abs(position.x) - 1.0, 0.0) * smoothstep(-2.5, 0.0, position.z);
    transformed.y += reach * 0.2 * sin(uTime * 0.9 + 1.2);`);
  shader.fragmentShader = 'varying vec3 vBody;\n' + shader.fragmentShader
    .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 bodyN = normalize(vDetailN);
      float cloud = texture2D(uDetail, vBody.zy * 0.11).g + 0.6 * texture2D(uDetail, vBody.zx * 0.31 + 0.3).g;
      cloud /= 1.6 * textureLod(uDetail, vec2(0.5), 12.0).g;                                  // about 1 on average
      float mouth = -0.36 - 0.42 * smoothstep(5.2, 2.9, vBody.z) + 0.12 * smoothstep(3.6, 2.9, vBody.z);
      float isFin = smoothstep(1.12, 1.3, abs(vBody.x));
      float pale = smoothstep(-0.55, -0.95, vBody.y + (cloud - 1.0) * 0.9) * smoothstep(-4.5, -1.0, vBody.z) * (1.0 - isFin);
      pale = max(pale, isFin * smoothstep(0.35, -0.45, bodyN.y + (cloud - 1.0) * 1.6));
      vec3 slate = vec3(0.13, 0.17, 0.21) * (0.7 + 0.45 * cloud);
      vec3 skin = mix(slate, vec3(0.66, 0.68, 0.66), pale);
      // Throat grooves, running from the chin back to the belly.
      float around = atan(vBody.x, -(vBody.y + 0.1));
      float throat = smoothstep(mouth - 0.02, mouth - 0.2, vBody.y) * smoothstep(-0.9, 0.6, vBody.z) * smoothstep(5.35, 4.7, vBody.z) * (1.0 - isFin);
      float groove = pow(0.5 + 0.5 * cos(around * 44.0), 5.0) * throat;
      skin *= 1.0 - 0.62 * groove;
      float lips = smoothstep(0.045, 0.012, abs(vBody.y - mouth)) * smoothstep(2.75, 3.1, vBody.z) * (1.0 - isFin);
      skin *= 1.0 - 0.75 * lips;
      // Old scars and barnacle patches.
      float scars = smoothstep(0.985, 1.0, sin(vBody.z * 5.0 + vBody.y * 11.0 + cloud * 5.0)) * smoothstep(1.05, 1.3, cloud);
      float barnacles = smoothstep(1.25, 1.45, cloud) * smoothstep(3.4, 4.8, vBody.z);
      skin = mix(skin, vec3(0.55, 0.56, 0.52), max(scars * 0.5, barnacles * 0.7));
      float eye = step(length(vec2(vBody.z - 3.19, (vBody.y + 0.095 + 0.337) * 1.2)), 0.07) * step(0.7, abs(vBody.x));
      skin = mix(skin, vec3(0.01), eye);
      diffuseColor.rgb = skin;
      float bodyH = -0.03 * groove - 0.03 * lips + 0.012 * barnacles;`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px);
        float k = dot(px, r1) * faceDirection;
        normal = normalize(abs(k) * normal - sign(k) * (dFdx(bodyH) * r1 + dFdy(bodyH) * r2)); }`);
};
function makeGull() {
  const gull = new THREE.Group(), material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide, emissive: 0x6a7480, emissiveIntensity: 0.6 });
  const white = new THREE.Color(0xf4f4f0);
  gull.add(new THREE.Mesh(join([
    paint(ball(0, 0, 0, 0.09, 0.085, 0.27), white), paint(ball(0, 0.05, 0.27, 0.06, 0.06, 0.08), white),
    paint(new THREE.ConeGeometry(0.018, 0.1, 6).rotateX(Math.PI / 2).translate(0, 0.04, 0.38), new THREE.Color(0xe8a020)),
    paint(ball(0, 0.01, -0.32, 0.08, 0.012, 0.13), white),
  ]), material));
  gull.userData.wings = [-1, 1].map(s => {
    const wing = loft(Array.from({ length: 9 }, (_, i) => {
      const t = i / 8, x = s * t * 0.78, y = 0.12 * Math.sin(t * Math.PI), front = 0.1 + 0.1 * Math.sin(t * 3) - t * t * 0.22;
      return [[x, y, front], [x, y, front - 0.24 * (1 - t ** 2.5) - 0.01]];
    }));
    const mesh = new THREE.Mesh(paint(join([wing]), (v, c) => c.set(Math.abs(v.x) > 0.62 ? 0x222428 : 0xb9c0c6)), material);
    gull.add(mesh);
    return [mesh, s];
  });
  return gull;
}

// Deep-sea plants, dark at the foot with glowing tips.
const glowing = (g, foot = 0.1) => paint(g, (v, c) => c.setScalar(0.02 + THREE.MathUtils.smoothstep(v.y, foot, 0.95)));
export function seaPen() {
  const parts = [new THREE.CylinderGeometry(0.012, 0.025, 1, 6).translate(0, 0.5, 0)];
  for (let i = 0; i < 20; i++) for (const s of [-1, 1]) {
    const t = i / 20, L = 0.2 * Math.sin(Math.PI * (t * 0.85 + 0.12));
    parts.push(new THREE.CylinderGeometry(0.004, 0.01, L, 4).translate(0, L / 2, 0).rotateZ(-s * 1).translate(0, 0.28 + t * 0.7, 0), ball(s * L * 0.84, 0.28 + t * 0.7 + L * 0.54, 0, 0.014, 0.014, 0.014, 5));
  }
  return glowing(join(parts));
}
export function polyps() {
  const parts = [];
  for (let i = 0; i < 16; i++) {
    const h = between(0.3, 1), x = between(-0.35, 0.35), z = between(-0.35, 0.35);
    parts.push(new THREE.CylinderGeometry(0.01, 0.016, h, 5).translate(x, h / 2, z), ball(x, h, z, 0.05, 0.035, 0.05, 8));
  }
  return glowing(join(parts));
}
export function tubeWorms() {
  const parts = [];
  for (let i = 0; i < 26; i++) {
    const h = between(0.45, 1), a = random() * 6.283, r = Math.sqrt(random()) * 0.35, lean = r * 0.6;
    const place = g => g.rotateZ(-lean).rotateY(-a).translate(Math.cos(a) * r, 0, Math.sin(a) * r);
    parts.push(paint(place(new THREE.CylinderGeometry(0.03, 0.026, h, 8).translate(0, h / 2, 0)), new THREE.Color(0xcfc6b4)));
    parts.push(paint(place(ball(0, h + 0.06, 0, 0.036, 0.1, 0.036, 8)), new THREE.Color(0xe0231a)));
  }
  return join(parts);
}
function chimney() {
  const parts = [];
  for (let i = 0; i < 4; i++) {
    const h = i ? between(0.35, 0.7) : 1, a = i * 2.1, g = new THREE.CylinderGeometry(0.06, 0.17, h, 22, 30, true).translate(0, h / 2, 0), p = g.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k), y = p.getY(k), z = p.getZ(k), n = 1 + 0.45 * noise(x * 7 + i * 5, y * 6, z * 7) + 0.2 * noise(x * 20, y * 20, z * 20);
      p.setXYZ(k, x * n, y, z * n);
    }
    g.computeVertexNormals();
    parts.push(g.translate(i ? Math.cos(a) * 0.2 : 0, 0, i ? Math.sin(a) * 0.2 : 0));
  }
  return paint(join(parts), (v, c) => c.setRGB(0.3, 0.25, 0.21).lerp(new THREE.Color(0.8, 0.55, 0.25), THREE.MathUtils.smoothstep(noise(v.x * 6, v.y * 6, v.z * 6), 0.1, 0.6)));
}

// Wreckage; about one unit in size.
function jar() {
  const outline = [[0, 0], [0.08, 0.02], [0.24, 0.35], [0.27, 0.6], [0.2, 0.78], [0.08, 0.86], [0.08, 1], [0.12, 1.03]].map(q => new THREE.Vector2(...q));
  const parts = [new THREE.LatheGeometry(new THREE.SplineCurve(outline).getPoints(26), 26)];
  for (const s of [-1, 1]) parts.push(new THREE.TorusGeometry(0.12, 0.022, 6, 14, Math.PI).rotateZ(-s * Math.PI / 2).translate(s * 0.09, 0.86, 0));
  return paint(join(parts), new THREE.Color(0xb06a42));
}
function anchor() {
  const parts = [new THREE.CylinderGeometry(0.06, 0.09, 2.4, 10).translate(0, 1.3, 0), new THREE.TorusGeometry(0.2, 0.04, 8, 20).translate(0, 2.7, 0),
    new THREE.CylinderGeometry(0.06, 0.06, 1.5, 8).rotateX(Math.PI / 2).translate(0, 2.3, 0), new THREE.TorusGeometry(0.95, 0.085, 8, 26, 2.3).rotateZ(Math.PI + 0.42).translate(0, 1.05, 0)];
  for (const s of [-1, 1]) parts.push(new THREE.ConeGeometry(0.2, 0.45, 4).rotateZ(-s * 0.35).translate(s * 0.93, 0.72, 0));
  return paint(join(parts), (v, c) => c.setRGB(0.36, 0.24, 0.17).multiplyScalar(1 + 0.6 * noise(v.x * 5, v.y * 5, v.z * 5)));
}

function island(width, height) {
  const g = new THREE.PlaneGeometry(2, 2, 90, 60).rotateX(-Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z), n = noise(x * 2.3, z * 2.3, height) * 0.5 + noise(x * 6, z * 6, height) * 0.2 + noise(x * 15, z * 15, height) * 0.08;
    p.setXYZ(i, x * width, Math.max(-0.05, Math.max(0, 1 - r * r) ** 1.6 * (0.62 + n * 1.3)) * height - 2, z * width * 0.45);
  }
  g.computeVertexNormals();
  return paint(g, (v, c) => c.set(v.y < 3 ? 0xcdb68a : 0x35542a).multiplyScalar(1 + 0.5 * noise(v.x * 0.12, v.y * 0.12, v.z * 0.12)));
}

// Rising columns of bubbles: [x, y, z, height, radius].
function makeBubbles(streams, each, uScale) {
  const pos = [], more = [];
  for (const [x, y, z, height, radius] of streams) for (let i = 0; i < each; i++) {
    pos.push(x + between(-radius, radius), y, z + between(-radius, radius));
    more.push(random(), height, between(0.015, 0.06));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aMore', new THREE.Float32BufferAttribute(more, 3));
  const mesh = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { ...shared, uScale }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      attribute vec3 aMore; uniform float uTime, uScale; varying vec3 vP; varying float vFade;
      void main() {
        float t = fract(aMore.x + uTime * 1.1 / aMore.y);
        vec3 p = position + vec3(sin(t * 30.0 + aMore.x * 40.0) * 0.12, t * aMore.y, cos(t * 26.0 + aMore.x * 70.0) * 0.12) ;
        p.xz += (vec2(fract(aMore.x * 91.0), fract(aMore.x * 57.0)) - 0.5) * t * 1.6;
        vP = p;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        vFade = smoothstep(0.0, 0.04, t) * smoothstep(1.0, 0.85, t) * exp(mv.z * 0.055);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uScale * aMore.z * (0.7 + t) * 1.8 / max(-mv.z, 0.3);
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vP; varying float vFade;
      ${waterGLSL}
      void main() {
        vec2 q = gl_PointCoord * 2.0 - 1.0;
        float r = length(q);
        float shape = smoothstep(1.0, 0.85, r) * (0.12 + 0.75 * pow(r, 4.0)) + smoothstep(0.32, 0.0, length(q - vec2(-0.35, -0.4)));
        float beam = smoothstep(0.80, 0.985, dot(normalize(vP - cameraPosition), uLook)) * uLamp;
        gl_FragColor = vec4(shape * vFade * uUnder * (vec3(0.8, 1.0, 1.0) * daylight(-vP.y) + vec3(0.35, 0.4, 0.4) * beam), 1.0);
      }`,
  }));
  mesh.frustumCulled = false;
  return mesh;
}

// Glows in its own colour. sway: as for wet().
export const glowMaterial = (strength, sway = 0.12) => wet(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }), { sway, extra: shader => {
  shader.uniforms.uGlow = { value: strength };
  shader.fragmentShader = 'uniform float uGlow;\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>', `
    totalEmissiveRadiance += diffuseColor.rgb * uGlow * (0.7 + 0.3 * sin(uTime * 0.9 + vWorldP.x * 1.3 + vWorldP.z));`);
} });

// ---------- Placing everything. Returns a function that animates it. ----------
export function addDetails({ scene, matrix, instanced, scatterModel, unit, addSchool, models, coralRock, uScale, crowd, grain, whole }) {
  const standard = (options = {}, effects) => wet(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide, ...options }), effects);
  const ground = (x, z, size, sink = 0.05, tilt = 0.15) => matrix(x, floorHeight(x, z) - size * sink, z, size, random() * 6.28, between(-tilt, tilt), between(-tilt, tilt));
  const many = (count, make) => Array.from({ length: count }, make);
  // Spots beside the camera's lane.
  const beside = (inner, outer, zMin, zMax) => [side() * between(inner, outer), between(zMin, zMax)];

  const planks = { map: grain.wood, scale: [0.9, 0.9, 0.25], strength: 0.4, bump: 0.003 }, iron = { map: grain.rock, scale: 0.8, strength: 0.7, bump: 0.02 };

  // ----- Beach -----
  const grass = [], grassTints = [];
  while (grass.length < DUNE_GRASS) {
    const x = between(-36, 36), z = between(8, 39.5);
    if (Math.abs(x - 0.8) < 1.9 + noise(z * 0.2, 5) || noise(x * 0.16, z * 0.16, 11) < 0.1) continue;     // grows in patches
    grass.push(ground(x, z, between(0.6, 1.35), 0.03));
    grassTints.push(tint([0x8fa04a, 0xa8a558, 0x768f42], 0.75, 1.1));
  }
  // Frames the opening view, close to the camera.
  const nearGrass = [[-3.6, 36.2, 1], [-4.4, 35.4, 1.3], [-5.2, 36.4, 1.1], [-2.7, 33.6, 0.7], [-6, 33.5, 1.2], [5.8, 36.6, 1.2], [6.6, 35.8, 1.4], [5, 35.2, 0.8], [7.4, 34, 1.2], [4.4, 32.6, 0.7], [-4.9, 31.6, 1], [6.1, 31.4, 1]];
  for (const [x, z, size] of nearGrass) { grass.push(ground(x, z, size, 0.03)); grassTints.push(tint([0x8fa04a, 0xa8a558, 0x768f42], 0.8, 1.1)); }
  instanced(tuft({ blades: 46, length: [0.45, 1], width: 0.011, arch: 0.75 }), standard({ roughness: 0.75 }, { sway: 0.05, extra: bothSides }), grass, grassTints);
  const bushes = [], bushTints = [];
  while (bushes.length < SHRUBS) {
    const [x, z] = beside(8, 40, 8, 33);
    bushes.push(ground(x, z, between(0.9, 2.3), 0.05));
    bushTints.push(tint([0x4c7a34, 0x5d8a3a, 0x3f6b3c]));
  }
  instanced(shrub(), standard({ roughness: 0.55 }, { sway: 0.03, extra: bothSides }), bushes, bushTints);

  scatterModel(unit(models.shell), many(Math.round(BEACH_BITS * 0.3), () => ground(between(-9, 9), between(1, 36), between(0.06, 0.17), 0.08)));
  scatterModel(unit(models.shell), [[0.6, 37.2, 0.16], [-1.1, 36.4, 0.13], [2.7, 36.9, 0.2], [-2.2, 37.4, 0.1], [1.9, 35, 0.15], [-0.3, 34.1, 0.18]].map(([x, z, size]) => ground(x, z, size, 0.08)));
  scatterModel(unit(models.rock), many(Math.round(BEACH_BITS * 0.7), () => ground(between(-13, 13), between(1, 37), between(0.03, 0.16), 0.2)));
  scatterModel(unit(models.driftwood), [[-6.5, 9, 1.5, 1.2], [3.2, 27, 1.1, 2.4], [11, 8, 2.2, 0.3], [-1.9, 5.2, 0.8, 1.9], [3.6, 34.2, 1.3, 0.7]].map(([x, z, size, turn]) => matrix(x, floorHeight(x, z) + 0.02, z, size, turn, 0, Math.PI / 2)));
  instanced(ball(0, 0.8, 0, 0.85, 1, 0.85, 16), wet(new THREE.MeshStandardMaterial({ color: 0x6a4d2a, roughness: 0.9 })), many(12, () => ground(...beside(5, 13, 13, 27), 0.15, 0.1, 1)));
  // A line of seaweed left by the tide.
  instanced(tuft({ blades: 30, length: [0.3, 0.8], width: 0.03, arch: 1.7, spread: 0.4, broad: true }), standard({ roughness: 1 }, { extra: bothSides }), many(70, () => {
    const x = between(-26, 26), z = 5.4 + Math.sin(x * 0.35) * 0.7 + between(-0.4, 0.4);
    return matrix(x, floorHeight(x, z) + 0.03, z, [0.45, 0.28, 0.45], random() * 6.28);
  }), many(70, () => tint([0x4a4a1e, 0x5c4420, 0x38421c])), false);
  const boat = new THREE.Mesh(rowBoat(), standard({ roughness: 0.8 }, { detail: planks }));
  boat.position.set(-4.6, floorHeight(-4.6, 14.5) - 0.12, 14.5);
  boat.rotation.set(0.03, 2.5, 0.16);
  boat.castShadow = boat.receiveShadow = true;
  scene.add(boat);
  const crabs = many(6, (_, i) => {
    const mesh = new THREE.Mesh(crab(), standard({ roughness: 0.5 }, { detail: { map: grain.skin, scale: 2.5, strength: 0.6, bump: 0.004 } })), x = [2.4, -2.6, 3.6, -1.6, 1.7, -3.8][i], z = [22, 19, 11, 9, 6, 30][i];
    mesh.scale.setScalar(between(0.35, 0.55));
    mesh.castShadow = true;
    scene.add(mesh);
    return { mesh, x, z, start: random() * 6.28 };
  });
  const gulls = many(GULLS, () => {
    const mesh = makeGull();
    mesh.scale.setScalar(between(1, 1.5));
    scene.add(mesh);
    return { mesh, x: between(-12, 12), y: between(8, 14), z: between(-26, 2), r: between(7, 17), speed: side() * between(0.18, 0.3), start: random() * 6.28 };
  });
  const islands = [[-330, -640, 190, 62], [390, -760, 240, 85], [90, -950, 130, 34]].map(([x, z, width, height]) => {
    const mesh = new THREE.Mesh(island(width, height), standard({ roughness: 1 }));
    mesh.position.set(x, 0, z);
    scene.add(mesh);
    return mesh;
  });

  // ----- Reef floor -----
  const floorCorals = [
    [life.staghorn(), [0.35, 0.9], [0xc98a4b, 0x7f8fd6, 0xd9b36a, 0xc46a86]], [life.brainCoral(), [0.15, 0.5], [0x9a8a45, 0xa8703f, 0x6f8a55]],
    [life.tubeSponge(), [0.4, 1], [0xd9902f, 0x8a4f9a, 0xc9b23a]], [life.seaFan(), [0.5, 1.2], [0xa03f9f, 0xc8453f, 0xd77a2f], 0.03], [life.anemone(), [0.5, 1.1], [0xc79a6a, 0x9fae6a, 0xc98aa8], 0.25],
  ];
  for (const [shape, size, colors, sway = 0] of floorCorals) {
    const count = Math.round(REEF_FLOOR_CORAL / floorCorals.length);
    instanced(shape, standard({}, { sway }), many(count, () => ground(...beside(1.7, 20, -98, -14), between(...size))), many(count, () => tint(colors)));
  }
  scatterModel(unit(models.rock), many(RUBBLE, () => ground(between(-22, 22), between(-108, -9), between(0.08, 0.6), 0.2, 0.4)));
  instanced(starfish(), standard({ roughness: 0.8 }, { detail: { map: grain.skin, scale: 2, strength: 0.7, bump: 0.01 } }), many(STARFISH, () => ground(between(-11, 11), between(-92, -3), between(0.12, 0.26), -0.06)), many(STARFISH, () => tint([0xe0662c, 0xc93a3a, 0x4a6fd0, 0xe0b040])), false);
  instanced(urchin(), standard({ roughness: 0.4 }), many(URCHINS, () => ground(...beside(1.4, 15, -98, -12), between(0.25, 0.55))), many(URCHINS, () => tint([0x1c1424, 0x3a1c48, 0x502030])), false);

  const forest = [];
  while (forest.length < KELP) {
    const [x, z] = beside(4.8, 26, -106, -50);
    if (noise(x * 0.08, z * 0.08, 20) < -0.1) continue;
    const floor = floorHeight(x, z);
    forest.push(matrix(x, floor - 0.1, z, Math.min(-floor - 0.8, between(7, 17)), random() * 6.28));
  }
  instanced(kelp(), standard({ roughness: 0.85, emissive: 0x1c2405, emissiveIntensity: 0.15 }, { sway: 0.08, extra: bothSides }), forest, forest.map(() => tint([0xffffff, 0xe8d8a0, 0xd8f0b0])), false);

  const turtles = many(TURTLES, (_, i) => {
    const mesh = makeTurtle({ map: grain.skin, scale: 1.1, strength: 0.45, bump: 0.012 }), [x, y, z, r, speed] = [[1, -3.2, -46, 5, 0.13], [-1, -5, -66, 7, -0.1], [2, -8, -88, 8, 0.09], [-2, -19, -112, 8, -0.09]][i % 4];
    mesh.scale.setScalar(between(0.9, 1.3));
    scene.add(fade(mesh, 8));
    return { mesh, x, y, z, r, speed, start: i * 1.9 };
  });

  // ----- The drop-off: rock towers with sea fans growing on them -----
  const stone = standard({ ...coralRock, vertexColors: false, side: THREE.FrontSide, color: 0xa89a8e, roughness: 1 }, { rock: true });
  const towers = scatterModel({ ...unit(models.boulder), material: stone }, many(SEA_STACKS, (_, i) => {
    const z = -102 - (i + random()) / SEA_STACKS * 98, wide = between(9, 17), x = (i % 2 ? 1 : -1) * between(wide * 0.5 + 4.5, wide * 0.5 + 15);
    return matrix(x, floorHeight(x, z) - 3, z, [wide, wide * between(1.6, 2.7), wide * between(0.8, 1.2)], random() * 6.28, between(-0.1, 0.1), between(-0.1, 0.1));
  }));
  towers.updateMatrixWorld();
  towers.computeBoundingSphere();
  const ray = new THREE.Raycaster(), up = V(0, 1, 0), turn = new THREE.Quaternion(), spin = new THREE.Quaternion(), normalMatrix = new THREE.Matrix3(), local = new THREE.Matrix4();
  const onWall = [];
  for (let i = 0; i < WALL_FANS; i++) {
    const z = between(-202, -100), x = 0, y = floorHeight(0, z) + between(1, 24);
    ray.set(V(x, y, z), V(side(), between(-0.3, 0.2), between(-0.6, 0.6)).normalize());
    const hit = ray.intersectObject(towers)[0];
    if (!hit || hit.distance > 32) continue;
    towers.getMatrixAt(hit.instanceId, local);
    const normal = hit.face.normal.clone().applyNormalMatrix(normalMatrix.getNormalMatrix(local));
    turn.setFromUnitVectors(up, normal.add(V(0, 0.5, 0)).normalize()).multiply(spin.setFromAxisAngle(up, random() * 6.28));
    onWall.push({ depth: -hit.point.y, m: new THREE.Matrix4().compose(hit.point, turn, V(1, 1, 1).multiplyScalar(between(0.7, 1.6))) });
  }
  const sunny = onWall.filter(w => w.depth < 48), dark = onWall.filter(w => w.depth >= 48);
  if (sunny.length) instanced(life.seaFan(), standard({}, { sway: 0.03 }), sunny.map(w => w.m), sunny.map(() => tint([0xd04a8f, 0xe05a3f, 0xe89a3f, 0x9a5fd0], 1, 1.4)));

  const whaleGeometry = whale();
  const whales = [[1.25, -34, 21, 0.045, 0.6], [0.6, -36.5, 17.5, 0.045, 0.42], [1, -30, 23, 0.045, 3.8]].map(([size, y, r, speed, start]) => {
    const mesh = new THREE.Mesh(whaleGeometry, standard({ roughness: 0.45 }, { detail: { map: grain.skin, scale: 0.35, strength: 0.3, bump: 0.012 }, extra: whaleSkin }));
    mesh.scale.setScalar(size);
    mesh.frustumCulled = false;
    scene.add(fade(mesh, 8));
    return { mesh, x: 0, y, z: -140, r, speed, start };
  });

  // ----- Deep sea -----
  const neon = [0x2fd8ff, 0x7a5cff, 0xff4fa8, 0x3dffb0];
  const beds = [[-9.5, -224], [10, -223], ...many(24, () => beside(2.5, 17, -236, -140))];
  const nearBed = () => { const [x, z] = pick(beds); return [x + between(-2.6, 2.6), z + between(-2.6, 2.6)]; };
  for (const [shape, share, size] of [[seaPen(), 0.45, [0.6, 1.7]], [polyps(), 0.55, [0.4, 1]]]) {
    const spots = [];
    while (spots.length < GLOW_PLANTS * share) { const [x, z] = nearBed(); if (Math.abs(x) > (z < -204 ? 6.5 : 1.6)) spots.push(ground(x, z, between(...size), 0.02)); }
    instanced(shape, glowMaterial(1.5), spots, spots.map(() => tint(neon)), false);
  }
  if (dark.length) instanced(life.seaFan(), glowMaterial(0.55), dark.map(w => w.m), dark.map(() => tint(neon)), false);

  const lanterns = crowd(life.smallFish(), wet(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, side: THREE.DoubleSide, emissive: 0x1f9fd0, emissiveIntensity: 0.55 }), { swim: 0.06 }));
  const half = Math.floor(LANTERN_FISH / 2);
  addSchool(lanterns, 0, half, { x: 1, y: -55, z: -166, rx: 9, rz: 10, speed: 0.1, spread: 5, size: 0.2 });
  addSchool(lanterns, half, LANTERN_FISH - half, { x: -1, y: -70, z: -206, rx: 11, rz: 9, speed: -0.09, spread: 5, size: 0.22 });

  const vents = [[-7.5, -192, 4.2], [8.5, -199, 5], [-11, -205, 3.4], [6, -178, 3]];
  instanced(chimney(), standard({ roughness: 1 }, { detail: { map: grain.rock, scale: 0.4, strength: 0.8, bump: 0.08 } }), vents.map(([x, z, size]) => ground(x, z, size, 0.03, 0.05)));
  const worms = many(44, () => { const [x, z, size] = pick(vents), a = random() * 6.28, r = size * between(0.35, 0.75); return ground(x + Math.cos(a) * r, z + Math.sin(a) * r, between(0.5, 1.3), 0.03); });
  instanced(tubeWorms(), standard({ roughness: 0.5 }, { sway: 0.03 }), worms);
  scatterModel(unit(models.rock), many(200, () => ground(between(-20, 20), between(-236, -135), between(0.1, 0.9), 0.2, 0.4)));

  // Cargo spilled around the wreck.
  const spill = () => { const [x, z] = beside(2.2, 13, -230, -214); return [x, z]; };
  const lying = (size, y) => { const [x, z] = spill(); return matrix(x, floorHeight(x, z) + y, z, size, random() * 6.28, Math.PI / 2 + between(-0.15, 0.15)); };
  const cargo = share => Math.round(WRECK_BITS * share);
  const scan = model => { const part = whole(model); wet(part.material); return part; };
  scatterModel(scan(models.wine_barrel_01), [...many(cargo(0.2), () => lying(between(0.8, 1.1), 0.22)), ...many(cargo(0.1), () => ground(...spill(), between(0.8, 1.1), 0.15))]);
  scatterModel(scan(models.wooden_crate_01), many(cargo(0.24), () => ground(...spill(), between(0.7, 1.3), 0.15, 0.25)));
  instanced(jar(), standard({ roughness: 0.7 }, { detail: { map: grain.skin, scale: 0.7, strength: 0.5, bump: 0.01 } }), many(cargo(0.32), () => lying(between(0.5, 0.9), 0.12)));
  scatterModel(scan(models.cannon_01), many(cargo(0.14), () => ground(...spill(), between(1, 1.3), 0.03, 0.1).scale(new THREE.Vector3(2.3, 2.3, 2.3))));
  instanced(anchor(), standard({ roughness: 0.8 }, { detail: iron }), [matrix(-4.2, floorHeight(-4.2, -219) - 0.35, -219, 1, 0.5, -0.35, 0.3)]);

  const reefVents = many(9, () => { const [x, z] = beside(2.5, 11, -92, -20), y = floorHeight(x, z); return [x, y, z, -y - 0.4, 0.15]; });
  scene.add(makeBubbles([...reefVents, ...vents.map(([x, z, size]) => [x, floorHeight(x, z) + size * 0.95, z, 16, 0.15])], 70, uScale));

  // Moves something round a circle, facing the way it goes.
  const circle = (c, time, bob, bank) => {
    const { mesh, x, y, z, r, speed, start } = c;
    const a = start + time * speed, s = Math.sign(speed);
    mesh.position.set(x + Math.cos(a) * r, y + Math.sin(time * 0.35 + start) * bob, z + Math.sin(a) * r);
    mesh.rotation.set(0, Math.atan2(-Math.sin(a) * s, Math.cos(a) * s), -s * bank, 'YXZ');
    if (c.lead) follow(c, mesh, time, (t, out) => { const b = c.start + t * speed; return out.set(x + Math.cos(b) * r, y + Math.sin(t * 0.35 + c.start) * bob, z + Math.sin(b) * r); }, -s * bank);
  };
  const move = (time, under) => {
    for (const mesh of islands) mesh.visible = !under;
    for (const c of crabs) {
      const walk = Math.sin(time * 0.35 + c.start) * 0.9 + Math.sin(time * 1.3 + c.start) * 0.15, x = c.x + walk;
      c.mesh.position.set(x, floorHeight(x, c.z), c.z);
      c.mesh.rotation.z = Math.sin(time * 14) * 0.03;
    }
    for (const g of gulls) {
      g.mesh.visible = !under;
      circle(g, time, 0.8, 0.3);
      const effort = THREE.MathUtils.smoothstep(Math.sin(time * 0.5 + g.start * 3), -0.2, 0.5);     // flap, then glide
      for (const [wing, s] of g.mesh.userData.wings) wing.rotation.z = s * (0.12 + effort * 0.5 * Math.sin(time * 9 + g.start));
    }
    for (const t of turtles) {
      circle(t, time, 0.5, 0.2);
      for (const [flipper, s, power] of t.mesh.userData.flippers) flipper.rotation.z = s * power * (0.55 * Math.sin(time * 1.5 + t.start) - 0.1);
    }
    for (const w of whales) circle(w, time, 1.2, 0.12);
  };
  return { move, turtle: turtles[1].mesh, whales: [whales[0].mesh, whales[2].mesh], actors: { gulls, turtles, whales } };
}

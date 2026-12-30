import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { between, floorHeight, random, route, upperRoute } from './world.js';
import { LightShafts, makeBackdrop, makeCaustics, makeSurface, shared, waveHeight, wet } from './water.js';
import * as life from './life.js';
import { chooseDetail, chooseShadows, fade, levelsOf, scatter, plain as plainCopy } from './lod.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { addDetails } from './details.js';
import { addBeyond } from './beyond.js';
import { addProps } from './props.js';
import { makeMoments } from './moments.js';
import { finish, load, stage } from './loading.js';
import { STOPS, makeGuide, tourAt } from './tour.js';

// ---------- Settings ----------
const REEF_MOUNDS = 34;
const CORAL_COUNT = 520;
const SEAGRASS_COUNT = 900;
const FISH_COUNT = 150;
const SHOAL_COUNT = 700;
const JELLY_COUNT = 16;
const EXPOSURE = 0.62;

// ---------- Renderer ----------
const renderer = new THREE.WebGLRenderer({ powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = EXPOSURE;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;             // redrawn from frame() only when needed
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(58, 1, 0.08, 1500);

// ---------- Files ----------
const textures = new THREE.TextureLoader().setPath('assets/');
const models = new GLTFLoader().setPath('assets/').setMeshoptDecoder(MeshoptDecoder);
async function texture(name, repeat = 1, color = false) {
  const t = await load(textures, name);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.setScalar(repeat);
  t.anisotropy = 16;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
async function surface(name, repeat) {
  const [map, normalMap] = await Promise.all([texture(`${name}-color.webp`, repeat, true), texture(`${name}-normal.webp`, repeat)]);
  return { map, normalMap };
}
// Turns the sky so that its sun sits where we want it, and returns the sun's direction.
function aimSky(sky, azimuth) {
  const { data, width, height } = sky.image;
  let best = -1, at = 0;
  for (let i = 0; i < data.length; i += 4) {
    const v = THREE.DataUtils.fromHalfFloat(data[i]) + THREE.DataUtils.fromHalfFloat(data[i + 1]);
    if (v > best) { best = v; at = i / 4; }
  }
  const shift = (Math.round((azimuth / (Math.PI * 2) + 0.5) * width) - at % width + width) % width;
  const turned = new data.constructor(data.length);
  for (let y = 0; y < height; y++) {
    const row = data.subarray(y * width * 4, (y + 1) * width * 4);
    turned.set(row.subarray((width - shift) * 4), y * width * 4);
    turned.set(row.subarray(0, (width - shift) * 4), (y * width + shift) * 4);
  }
  sky.image.data = turned;
  sky.mapping = THREE.EquirectangularReflectionMapping;
  sky.generateMipmaps = true;
  sky.minFilter = THREE.LinearMipmapLinearFilter;
  sky.wrapS = THREE.RepeatWrapping;
  sky.needsUpdate = true;
  const up = (0.5 - (Math.floor(at / width) + 0.5) / height) * Math.PI;
  return new THREE.Vector3(Math.cos(azimuth) * Math.cos(up), Math.sin(up), Math.sin(azimuth) * Math.cos(up));
}

const [sky, waterNormals, sand, ripples, palmBark, coralRock, coralSkin, coralGravel, marble, scans, ...loaded] = await Promise.all([
  load(new HDRLoader().setPath('assets/'), 'sky.hdr'),
  texture('waternormals.jpg'),
  surface('coast_sand_01', 1), texture('aerial_beach_01-normal.webp').then(normalMap => ({ normalMap })), surface('palm_tree_bark', 1),
  surface('coral_mud_01', 3), surface('coral_fort_wall_01', 2), surface('coral_gravel', 1), texture('marble_rock_01-color.webp', 1, true),
  Promise.all(['treasure_chest', 'cannon_01', 'wine_barrel_01', 'wooden_crate_01', 'antique_ceramic_vase_01', 'wooden_lantern_01', 'marble_bust_01',
    'horse_statue_01', 'lambis_shell', 'fern_02', 'calathea_orbifolia_01', 'crystalline_iceplant', 'rock_07', 'namaqualand_boulder_04']
    .map(async n => [n, (await load(models, n + '.glb')).scene])).then(Object.fromEntries),
  ...['shell', 'ship', 'boulder', 'rock', 'driftwood', 'fish'].map(n => load(models, n + '.glb').then(g => g.scene)),
]);
const [shell, ship, boulder, rock, driftwood, fishModel] = loaded;

await stage('Shaping the beach', 0.76);
// ---------- Light ----------
shared.uSun.value.copy(aimSky(sky, -1.05));
scene.background = scene.environment = sky;
scene.environmentIntensity = 0.75;
const sun = new THREE.DirectionalLight(0xfff1dc, 3.4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 160 });
sun.shadow.normalBias = 0.05;
sun.shadow.bias = -0.0004;
scene.add(sun, sun.target);

const drawCaustics = makeCaustics();
const seaSurface = makeSurface(sky, waterNormals);
const backdrop = makeBackdrop();
backdrop.scale.setScalar(0.3);          // stays inside the shorter view distance under water
scene.add(seaSurface, backdrop);

// ---------- Helpers ----------
const dummy = new THREE.Object3D();
const matrix = (x, y, z, size, turn = 0, tiltX = 0, tiltZ = 0) => {
  dummy.position.set(x, y, z);
  dummy.rotation.set(tiltX, turn, tiltZ, 'YXZ');
  Array.isArray(size) ? dummy.scale.set(...size) : dummy.scale.setScalar(size);
  dummy.updateMatrix();
  return dummy.matrix.clone();
};
function instanced(geometry, material, matrices, colors, shadows = true) {
  const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
  matrices.forEach((m, i) => { mesh.setMatrixAt(i, m); if (colors) mesh.setColorAt(i, colors[i]); });
  scatter(scene, mesh, shadows);
  return mesh;                                     // holds every copy; scatter() draws the ones in view
}
// Something many schools of fish are made from; see addSchool().
const crowd = (geometry, material) => ({ levels: levelsOf(geometry), material });
// First mesh of a model, centred on the ground and scaled so its longest side is 1.
function unit(model) {
  let mesh;
  model.updateMatrixWorld(true);
  model.traverse(o => { if (o.isMesh && !mesh) mesh = o; });
  const box = new THREE.Box3().setFromObject(mesh), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
  const fix = new THREE.Matrix4().makeScale(1, 1, 1).multiplyScalar(1 / Math.max(size.x, size.y, size.z));
  fix.elements[15] = 1;
  fix.multiply(new THREE.Matrix4().makeTranslation(-mid.x, -box.min.y, -mid.z)).multiply(mesh.matrixWorld);
  return { geometry: mesh.geometry, material: mesh.material, fix };
}
// A model made of several meshes, joined into one and sized like unit(). They must share a material.
//   skip: leaves out meshes by material; only: keeps one mesh; move: an extra transform for a mesh
function whole(model, { skip = () => false, only, move = () => null } = {}) {
  const parts = [];
  let material, i = 0;
  model.updateMatrixWorld(true);
  model.traverse(o => {
    if (!o.isMesh) return;
    const at = i++;
    if (skip(o.material) || (only !== undefined && at !== only)) return;
    material ??= o.material;
    const g = plainCopy(o.geometry, ['position', 'normal', 'uv']).clone().applyMatrix4(o.matrixWorld), extra = move(o, at);
    parts.push(extra ? g.applyMatrix4(extra) : g);
  });
  const geometry = mergeGeometries(parts), box = new THREE.Box3().setFromBufferAttribute(geometry.attributes.position), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
  return { geometry: geometry.translate(-mid.x, -box.min.y, -mid.z).scale(...Array(3).fill(1 / Math.max(size.x, size.y, size.z))), material, fix: new THREE.Matrix4() };
}
// Every mesh of a model as its own unit().
function pieces(model) {
  const list = [];
  model.updateMatrixWorld(true);
  model.traverse(o => { if (o.isMesh) list.push(o); });
  return list.map(o => unit({ updateMatrixWorld() {}, traverse: f => f(o) }));
}
const scatterModel = (part, matrices, colors) =>
  instanced(part.geometry, part.material, matrices.map(m => m.multiply(part.fix)), colors);

// ---------- Sand and sea floor ----------
{
  const g = new THREE.PlaneGeometry(400, 480 / 420 * 608, 260, 608).rotateX(-Math.PI / 2);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / 200, x = (Math.abs(u) ** 1.7 * Math.sign(u)) * 200, z = p.getZ(i) + 75 - 480 / 420 * 304;   // finer near the route
    p.setXYZ(i, x, floorHeight(x, z), z);
    uv.setXY(i, x / 3.2, z / 3.2);
  }
  g.computeVertexNormals();
  const material = wet(new THREE.MeshStandardMaterial({ ...sand, roughness: 0.95 }), {
    extra: shader => {
      Object.assign(shader.uniforms, { uRipples: { value: ripples.normalMap }, uPatches: { value: coralRock.map }, uGravel: { value: coralGravel.map }, uGravelN: { value: coralGravel.normalMap } });
      shader.fragmentShader = 'uniform sampler2D uRipples, uPatches, uGravel, uGravelN;\n' + shader.fragmentShader
        .replace('#include <map_fragment>', `
          // Two copies of the sand, one turned, mixed in patches: hides the repeating tiles.
          vec3 wide = texture2D(map, vMapUv * 0.13).rgb;
          float patch1 = smoothstep(0.35, 0.65, fract(texture2D(map, vMapUv * 0.021).g * 4.0));
          vec2 turnedUv = mat2(0.7986, 0.6018, -0.6018, 0.7986) * vMapUv * 0.83 + 0.37;
          vec3 grain = mix(texture2D(map, vMapUv).rgb, texture2D(map, turnedUv).rgb, patch1);
          // Coral gravel in patches on the reef, bare stone on the drop-off.
          vec3 gravel = texture2D(uGravel, vMapUv * 0.8).rgb;
          float gravelly = smoothstep(0.42, 0.62, texture2D(uPatches, vMapUv * 0.034).g * 1.4 + texture2D(uPatches, vMapUv * 0.8).g * 0.35 - 0.1) * smoothstep(-2.5, -6.0, vWorldP.y);
          float tone = dot(grain, vec3(0.333)) * 0.6 + dot(wide, vec3(0.333)) * 0.4;
          float soaked = smoothstep(0.42, 0.10, vWorldP.y);
          float deep = smoothstep(-20.0, -60.0, vWorldP.y);
          vec3 sandColor = mix(vec3(0.62, 0.47, 0.31), vec3(0.42, 0.42, 0.42), deep);
          diffuseColor.rgb = sandColor * (0.25 + tone * 2.6) * mix(1.0, 0.62, soaked * step(-0.6, vWorldP.y) + 0.35 * step(vWorldP.y, -0.6));
          diffuseColor.rgb = mix(diffuseColor.rgb, gravel * vec3(1.25, 1.35, 1.4) * (0.45 + tone * 0.8), gravelly * 0.75);`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.28, soaked);`)
        .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace(
          'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;', `
          vec3 mapN = texture2D(normalMap, vNormalMapUv).xyz * 2.0 - 1.0;
          vec3 waveN = texture2D(uRipples, vNormalMapUv * 0.55).xyz * 2.0 - 1.0;
          mapN = normalize(mix(mapN * vec3(0.8, 0.8, 1.0), waveN * vec3(1.0, 1.0, 1.0), smoothstep(0.0, -1.5, vWorldP.y)));
          mapN = normalize(mix(mapN, (texture2D(uGravelN, vMapUv * 0.8).xyz * 2.0 - 1.0) * vec3(1.5, 1.5, 1.0), gravelly * 0.8));
          mapN.xy *= 1.0 - 0.75 * soaked * step(-0.3, vWorldP.y);`));
    },
  });
  // Cut into strips across the route, so that only those in view are drawn.
  const ROWS = 32, perRow = 260 * 6;
  for (let start = 0; start < 608; start += ROWS) {
    const strip = new THREE.BufferGeometry(), index = g.index.array.slice(start * perRow, (start + ROWS) * perRow), box = new THREE.Box3(), v = new THREE.Vector3();
    for (const name in g.attributes) strip.setAttribute(name, g.attributes[name]);
    strip.setIndex(new THREE.BufferAttribute(index, 1));
    for (let i = 0; i < index.length; i += 3) box.expandByPoint(v.fromBufferAttribute(p, index[i]));
    strip.boundingBox = box;
    strip.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    strip.boundingSphere.radius += 2;
    const mesh = new THREE.Mesh(strip, material);
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
}

// ---------- Beach ----------
const crowns = [];
{
  const bark = wet(new THREE.MeshStandardMaterial({ map: palmBark.map, normalMap: palmBark.normalMap, roughness: 0.9, emissive: 0x8a7a66, emissiveMap: palmBark.map, emissiveIntensity: 0.3 }));
  palmBark.map.repeat.set(5, 1);
  palmBark.normalMap.repeat.set(5, 1);
  for (const [x, z, height, lean] of [[-8.5, 21, 7.4, 3.2], [-12, 26, 9, 2], [-15, 17, 6.5, 2.6], [10.5, 17, 7.8, -2.8], [14, 23, 9.4, -2.2], [19, 14, 7, 1.8], [-21, 24, 8.5, 1.5], [26, 22, 8, -2]]) {
    const palm = life.makePalm(height, lean, bark);
    palm.position.set(x, floorHeight(x, z), z);
    palm.rotation.y = between(-0.5, 0.5);
    scene.add(palm);
    crowns.push(palm.userData.crown);
  }
  for (const part of [shell, rock, driftwood, boulder].map(unit)) wet(part.material);
  const onSand = (count, minSize, maxSize, zMin, zMax, sink) => Array.from({ length: count }, () => {
    const x = between(-16, 16), z = between(zMin, zMax), size = between(minSize, maxSize);
    return matrix(x, floorHeight(x, z) - size * sink, z, size, random() * 6.28, between(-0.2, 0.2), between(-0.2, 0.2));
  });
  scatterModel(unit(shell), onSand(16, 0.12, 0.24, 2, 34, 0.08));
  scatterModel(unit(rock), onSand(60, 0.05, 0.3, -4, 36, 0.2));
  scatterModel(unit(driftwood), [
    matrix(-3.4, floorHeight(-3.4, 25) + 0.05, 25, 2.6, 0.5, 0, Math.PI / 2 - 0.05),
    matrix(6.5, floorHeight(6.5, 13) + 0.02, 13, 1.8, 2.1, 0, Math.PI / 2),
  ]);
  scatterModel(unit(boulder), [[-19, 3, 6], [-24, -3, 9], [-15, -2, 3], [22, 1, 7], [28, -6, 11], [17, -4, 3.5]].map(([x, z, size]) =>
    matrix(x, floorHeight(x, z) - size * 0.08, z, size, random() * 6.28)), Array(6).fill(new THREE.Color(0.75, 0.66, 0.58)));
}

await stage('Growing the reef', 0.79);
// ---------- Reef ----------
{
  const part = unit(boulder);
  part.material = wet(new THREE.MeshStandardMaterial({ ...coralRock, roughness: 1, color: 0xb9a99a }), { rock: true });
  const mounds = [];
  while (mounds.length < REEF_MOUNDS) {
    const z = between(-98, -22), size = between(3, 9), side = random() < 0.5 ? -1 : 1;
    const x = side * between(size * 0.5 + 2.6, size * 0.5 + 24);
    mounds.push({ x, z, size, m: matrix(x, floorHeight(x, z) - size * 0.12, z, [size, size * between(0.9, 1.7), size], random() * 6.28) });
  }
  const rocks = scatterModel(part, mounds.map(q => q.m));
  rocks.updateMatrixWorld();
  rocks.computeBoundingSphere();

  const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), from = new THREE.Vector3();
  const kinds = [
    { shape: life.staghorn(), size: [0.6, 1.7], colors: [0xc98a4b, 0x7f8fd6, 0xd9b36a, 0xc46a86], share: 0.3 },
    { shape: life.brainCoral(), size: [0.25, 0.95], colors: [0x9a8a45, 0xa8703f, 0x6f8a55], share: 0.16 },
    { shape: life.tableCoral(), size: [0.6, 1.8], colors: [0x9b7a58, 0x6d7f6b, 0xa0705f], share: 0.14 },
    { shape: life.tubeSponge(), size: [0.6, 1.5], colors: [0xd9902f, 0x8a4f9a, 0xc9b23a], share: 0.12 },
    { shape: life.seaFan(), size: [0.7, 1.7], colors: [0x8d3f8f, 0xb8453f, 0xc77a2f], share: 0.14, sway: 0.03, upright: true },
    { shape: life.anemone(), size: [0.7, 1.4], colors: [0xc79a6a, 0x9fae6a, 0xc98aa8], share: 0.14, sway: 0.25 },
  ];
  for (const { shape, size, colors, share, sway, upright } of kinds) {
    const matrices = [], tints = [];
    for (let i = 0; i < CORAL_COUNT * share; i++) {
      const mound = mounds[Math.floor(random() * mounds.length)], reach = mound.size * 0.62;
      const x = mound.x + between(-reach, reach), z = mound.z + between(-reach, reach);
      if (Math.abs(x) < 2.3) continue;                   // keep the diver's lane open
      const hit = (ray.set(from.set(x, 5, z), down), ray.intersectObject(rocks)[0]);
      const y = Math.max(hit ? hit.point.y : -1e9, floorHeight(x, z));
      const s = between(...size);
      matrices.push(matrix(x, y - s * 0.06, z, s, upright ? between(-0.6, 0.6) : random() * 6.28, between(-0.2, 0.2), between(-0.2, 0.2)));
      tints.push(new THREE.Color(colors[Math.floor(random() * colors.length)]).multiplyScalar(between(0.8, 1.25)));
    }
    const material = wet(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide, normalMap: sway ? null : coralSkin.normalMap }), { sway });
    instanced(shape, material, matrices, tints);
  }

  const grass = [], tints = [];
  while (grass.length < SEAGRASS_COUNT) {
    const x = between(-26, 26), z = between(-80, -13);
    if (Math.sin(x * 0.3 + 1) + Math.cos(z * 0.23) < 0.3 || Math.abs(x) < 1) continue;   // grows in patches
    grass.push(matrix(x, floorHeight(x, z) - 0.03, z, between(0.6, 1.3), random() * 6.28));
    tints.push(new THREE.Color().setHSL(between(0.2, 0.3), 0.55, between(0.4, 0.55)));
  }
  instanced(life.seagrass(), wet(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }), { sway: 0.22 }), grass, tints, false);

  // Bare rocks on the slope going down.
  scatterModel({ ...unit(boulder), material: part.material }, Array.from({ length: 40 }, () => {
    const z = between(-245, -100), size = between(1, 7), x = (random() < 0.5 ? -1 : 1) * between(size * 0.6 + 3, 45);
    return matrix(x, floorHeight(x, z) - size * 0.12, z, [size, size * 1.4, size], random() * 6.28);
  }));
}

// ---------- Fish ----------
// Each school circles its own centre; fish keep a fixed place in the school.
const schools = [];
function addSchool({ levels, material }, first, count, { x, y, z, rx, rz, speed, spread, size, colors }) {
  const mesh = new THREE.InstancedMesh(levels[0], material, count);
  mesh.frustumCulled = false;
  scene.add(mesh);
  const members = Array.from({ length: count }, (_, i) => {
    if (colors) mesh.setColorAt(i, new THREE.Color(colors[i % colors.length]).multiplyScalar(between(0.8, 1.2)));
    return { lag: between(-1, 1) * spread / Math.max(rx, rz) * 1.6, side: between(-1, 1) * spread * 0.5, up: between(-1, 1) * spread * 0.4, size: size * between(0.8, 1.2), wobble: random() * 6.28 };
  });
  const reach = Math.max(rx, rz) + spread + size;
  schools.push({ mesh, levels, reach, size, around: new THREE.Sphere(new THREE.Vector3(x, y, z), reach), members, x, y, z, rx, rz, speed, start: random() * 6.28 });
}
const sightlines = new THREE.Frustum(), clip = new THREE.Matrix4();
const here = new THREE.Vector3(), there = new THREE.Vector3(), pulled = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), turnTo = new THREE.Matrix4();
function moveSchools(time) {
  sightlines.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  for (const s of schools) {
    const gap = Math.max(0.5, camera.position.distanceTo(s.around.center) - s.reach);
    s.mesh.visible = !!s.lead || (gap < 80 && sightlines.intersectsSphere(s.around));
    if (!s.mesh.visible) continue;                 // no need to move fish nobody can see
    s.mesh.geometry = s.levels[Math.min(s.levels.length - 1, gap < s.size * 9 ? 0 : gap < s.size * 32 ? 1 : 2)];
    s.members.forEach((f, i) => {
      const at = (t, out) => {
        const a = s.start + f.lag + t * s.speed;
        out.set(s.x + Math.cos(a) * (s.rx + f.side), s.y + f.up + Math.sin(a * 2 + f.wobble) * 0.25, s.z + Math.sin(a) * (s.rz + f.side));
        const w = s.lead?.weight(t - i % 17 * 0.09);          // some fish react sooner than others
        return w ? out.lerp(s.lead.place(t, f, i, s.members.length, pulled), w) : out;
      };
      at(time, here);
      at(time + 0.15 * Math.sign(s.speed) / Math.abs(s.speed) * 0.1 * Math.sign(s.speed), there);
      turnTo.lookAt(there, here, UP);                  // +z faces where it is going
      dummy.quaternion.setFromRotationMatrix(turnTo);
      dummy.position.copy(here);
      dummy.scale.setScalar(f.size);
      dummy.updateMatrix();
      s.mesh.setMatrixAt(i, dummy.matrix);
    });
    s.mesh.instanceMatrix.needsUpdate = true;
  }
}
{
  const part = unit(fishModel);
  // Centre the model on its middle and bake the size in, so the tail movement works in simple units.
  part.geometry = plainCopy(part.geometry);
  const plain = new Float32Array(part.geometry.attributes.position.count * 3), v = new THREE.Vector3();
  for (let i = 0; i < plain.length / 3; i++) v.fromBufferAttribute(part.geometry.attributes.position, i).applyMatrix4(part.fix).toArray(plain, i * 3);
  part.geometry.setAttribute('position', new THREE.BufferAttribute(plain, 3));
  const big = crowd(part.geometry, wet(part.material, { swim: 0.05 }));
  const near = (x, z, up) => ({ x, y: floorHeight(x, z) + up, z });
  const each = Math.floor(FISH_COUNT / 5);
  addSchool(big, 0, each, { ...near(-5, -36, 2.4), rx: 6, rz: 5, speed: 0.16, spread: 2, size: 0.32, colors: [0xffd060, 0xffb040] });
  addSchool(big, each, each, { ...near(6, -52, 3), rx: 5, rz: 8, speed: -0.13, spread: 2.4, size: 0.42, colors: [0x9fd0ff, 0xffffff] });
  addSchool(big, each * 2, each, { ...near(-6, -70, 3.4), rx: 8, rz: 6, speed: 0.11, spread: 3, size: 0.6, colors: [0xffffff] });
  addSchool(big, each * 3, each, { ...near(7, -84, 4), rx: 7, rz: 9, speed: 0.12, spread: 2.5, size: 0.36, colors: [0xff9f70, 0xffe0a0] });
  addSchool(big, each * 4, FISH_COUNT - each * 4, { x: 0, y: -24, z: -122, rx: 15, rz: 11, speed: -0.07, spread: 4, size: 1.1, colors: [0xc8dcff] });

  const small = crowd(life.smallFish(), wet(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.55, roughness: 0.3, side: THREE.DoubleSide }), { swim: 0.06 }));
  const half = Math.floor(SHOAL_COUNT / 2);
  addSchool(small, 0, half, { x: 3, y: -5.2, z: -60, rx: 11, rz: 9, speed: 0.12, spread: 4.5, size: 0.2 });
  addSchool(small, half, SHOAL_COUNT - half, { x: -2, y: -15, z: -108, rx: 10, rz: 12, speed: -0.1, spread: 5.5, size: 0.26 });
}

// ---------- Mantas ----------
const mantas = [[1.5, -22, -116, 17, 0.09, 0], [1.1, -34, -132, 13, -0.11, 2]].map(([size, y, z, radius, speed, start]) => {
  const manta = life.makeManta();
  manta.scale.setScalar(size);
  scene.add(fade(manta, 20));
  return { manta, y, z, radius, speed, start };
});

await stage('Sinking the ship', 0.82);
// ---------- Deep sea ----------
const jellies = Array.from({ length: JELLY_COUNT }, (_, i) => {
  const jelly = life.makeJelly([0x4fc3ff, 0x9a6bff, 0xff6fb5, 0x54ffd0][i % 4]);
  const z = -132 - i * 5.6, x = (i % 2 ? 1 : -1) * between(3.5, 13);
  const y = upperRoute.getPoint(THREE.MathUtils.clamp(0.72 + i * 0.016, 0, 1)).y + between(-1, 7);
  jelly.position.set(x, Math.max(y, floorHeight(x, z) + 6), z);
  jelly.scale.setScalar(between(0.45, 1.1));
  jelly.rotation.set(between(-0.25, 0.25), random() * 6.28, between(-0.25, 0.25));
  scene.add(fade(jelly, 6));
  return { jelly, y: jelly.position.y };
});
{
  const seen = new Set();
  ship.traverse(o => {
    if (!o.isMesh) return;
    if (/sail/i.test(o.material.name)) { o.visible = false; return; }     // rotted away long ago
    if (!seen.has(o.material)) {
      seen.add(o.material);
      o.material.color.multiply(new THREE.Color(0.75, 0.9, 0.8));
      o.material.roughness = 1;
      o.material.metalness = 0;
      wet(o.material);
    }
  });
  ship.position.set(2, floorHeight(2, -233) - 0.6, -233);
  ship.rotation.set(0.22, 0.4, 0.07);
  // Join the ship's parts that share a material, so it takes a few draw calls instead of one per part.
  ship.updateMatrixWorld(true);
  const joinedShip = new THREE.Group(), groups = new Map();
  ship.traverse(o => { if (o.isMesh && o.visible) groups.set(o.material, [...(groups.get(o.material) ?? []), o]); });
  for (const [material, parts] of groups) {
    const names = ['position', 'normal', 'uv'].filter(n => parts.every(o => o.geometry.attributes[n]));
    const g = mergeGeometries(parts.map(o => { const c = plainCopy(o.geometry, names).clone().applyMatrix4(o.matrixWorld); return c.index ? c.toNonIndexed() : c; }));
    joinedShip.add(new THREE.Mesh(g, material));
  }
  const berth = new THREE.Vector3(2, -74, -233);
  joinedShip.children.forEach(m => { m.geometry.translate(-berth.x, -berth.y, -berth.z); });
  joinedShip.position.copy(berth);
  scene.add(fade(joinedShip, 18));
}
const specks = life.makeSpecks(1800);
scene.add(specks);

// Must stay last, in this order: see details.js and beyond.js.
const kit = { scene, matrix, instanced, scatterModel, unit, addSchool, models: { shell, rock, boulder, driftwood, ...scans }, whole, pieces, coralRock, uScale: specks.material.uniforms.uScale, crowd, grain: { rock: coralRock.map, wood: palmBark.map, skin: coralSkin.map, marble } };
await stage('Adding the wildlife', 0.84);
const details = addDetails(kit);
await stage('Building the deep', 0.87);
const beyond = addBeyond(kit);
addProps(kit);
const directMoment = makeMoments({ scene, uScale: kit.uScale, schools, ...details.actors, jellies: beyond.jellies });

// ---------- Picture effects ----------
const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1) });
const composer = new EffectComposer(renderer, target);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new LightShafts(camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.22, 0.6, 1.4);
composer.addPass(bloom);
composer.addPass(new OutputPass());

const SHARPEST = Math.min(devicePixelRatio, 1.75);
let sharpness = SHARPEST;
function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.fov = camera.aspect < 1 ? 72 : 58;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(sharpness);
  renderer.setSize(innerWidth, innerHeight);
  composer.setPixelRatio(sharpness);
  composer.setSize(innerWidth, innerHeight);
  specks.material.uniforms.uScale.value = innerHeight * sharpness;
}
addEventListener('resize', resize);
resize();

// Lowers the resolution a step at a time when the computer can't keep up, and tries raising it again
// after a good spell. Each failed try makes it wait longer, so it settles instead of flickering.
let slowTime = 0, frames = 0, goodSpell = 0, patience = 8, raised = false;
function keepSmooth(ms) {
  if (ms > 250) return;                // tab was in the background
  slowTime += ms;
  if (++frames < 45) return;
  const slow = slowTime / frames > 24;
  goodSpell = slowTime / frames < 18 ? goodSpell + 1 : 0;
  if (slow && sharpness > 0.6) {
    sharpness = Math.max(0.6, sharpness * 0.82);
    if (raised) patience *= 3;
    raised = false;
    resize();
  } else if (goodSpell > patience && sharpness < SHARPEST) {
    sharpness = Math.min(SHARPEST, sharpness / 0.82);
    raised = true;
    goodSpell = 0;
    resize();
  }
  slowTime = frames = 0;
}

// ---------- Scroll and animation ----------
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const scrollAmount = () => THREE.MathUtils.clamp(scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight), 0, 1);
const mouse = new THREE.Vector2(), glance = new THREE.Vector2();
addEventListener('pointermove', e => mouse.set(e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1));
let progress = scrollAmount(), last = 0;
const ahead = new THREE.Vector3(), sight = new THREE.Vector3(), wanted = new THREE.Vector3(), lookAt = new THREE.Matrix4(), turned = new THREE.Quaternion();
const updateGuide = makeGuide(still), LENGTH = route.getLength(), UPPER_LENGTH = upperRoute.getLength();
let sightOf = -1, shadowAge = 0;
const shadowsAt = new THREE.Vector3(1e9, 0, 0);

// Turns the camera towards what the viewpoint is about, as strongly as the viewpoint holds it.
function faceSight({ index, hold, through }, step, special) {
  const { look } = STOPS[index];
  if (!look || !hold) return;
  if (special) wanted.copy(special);
  else if (look === 'turtle') wanted.copy(details.turtle.position);
  else if (look === 'whale') wanted.copy(details.whales.reduce((a, b) => a.position.distanceToSquared(camera.position) < b.position.distanceToSquared(camera.position) ? a : b).position);
  else wanted.set(...look);
  if (sightOf !== index) sight.copy(wanted); else sight.lerp(wanted, 1 - Math.exp(-step / 900));
  sightOf = index;
  camera.position.addScaledVector(ahead.set(1, 0, 0).applyQuaternion(camera.quaternion), (through - 0.5) * 1.6 * hold);     // drift sideways while pausing
  lookAt.lookAt(camera.position, sight, UP);
  camera.quaternion.slerp(turned.setFromRotationMatrix(lookAt), hold);
}

function frame(ms) {
  if (window.stats) renderer.info.reset();
  const step = Math.min(ms - last, 100);
  keepSmooth(ms - last);
  last = ms;
  const time = still ? 0 : ms / 1000;
  progress += (scrollAmount() - progress) * (still ? 1 : 1 - Math.exp(-step / 260));

  const tour = tourAt(progress), along = tour.distance / LENGTH, dive = tour.distance / UPPER_LENGTH;
  route.getPointAt(along, camera.position);
  route.getTangentAt(along, ahead);
  ahead.y *= 0.55;
  ahead.y += 0.5 * THREE.MathUtils.smoothstep(dive, 0.2, 0.3) * (1 - THREE.MathUtils.smoothstep(dive, 0.36, 0.48));   // look up at the surface once under
  const surfaceY = waveHeight(camera.position.x, camera.position.z, time);
  if (!still && camera.position.y < 0) {                // gentle drifting
    camera.position.x += Math.sin(time * 0.4) * 0.12;
    camera.position.y += Math.sin(time * 0.55) * 0.08;
  }
  camera.lookAt(ahead.add(camera.position));
  const moment = directMoment(tour, time);
  faceSight(tour, step, moment.sight);
  updateGuide(tour);
  if (!still) glance.lerp(mouse, 1 - Math.exp(-step / 400));
  camera.rotateY(-glance.x * (0.16 + tour.hold * 0.34));
  camera.rotateX(-glance.y * (0.09 + tour.hold * 0.16));
  camera.updateMatrixWorld();

  const under = camera.position.y < surfaceY;
  shared.uTime.value = time;
  shared.uUnder.value = under ? 1 : 0;
  shared.uLamp.value = THREE.MathUtils.smoothstep(-camera.position.y, 42, 66)
    * (0.07 + 0.93 * THREE.MathUtils.smoothstep(camera.position.distanceTo(shared.uBeacon.value), 9, 30));      // the pearl lights the temple by itself
  shared.uLamp.value *= 1 - moment.dim;
  camera.getWorldDirection(shared.uLook.value);
  scene.background = under ? null : sky;
  const far = under ? 170 : 1500;       // water hides everything further away, so don't draw it
  if (camera.far !== far) { camera.far = far; camera.updateProjectionMatrix(); }
  backdrop.visible = under;
  backdrop.position.copy(camera.position);
  seaSurface.position.set(camera.position.x, 0, camera.position.z);
  seaSurface.visible = camera.position.y > -45;
  bloom.strength = under ? 0.4 : 0.08;
  bloom.threshold = under ? 0.8 : 2.5;

  // The shadow area travels with the camera, in whole steps so shadows don't shimmer.
  sun.target.position.set(Math.round(camera.position.x / 4) * 4, Math.round(camera.position.y / 4) * 4, Math.round(camera.position.z / 4) * 4 - 16);
  sun.position.copy(shared.uSun.value).multiplyScalar(80).add(sun.target.position);
  // Shadows are kept from frame to frame. On the beach, swaying palms need them redrawn now and then; in the dark nothing does.
  const moved = !shadowsAt.equals(sun.target.position);
  if (moved && camera.position.y > -55) { shadowsAt.copy(sun.target.position); chooseShadows(shadowsAt); renderer.shadowMap.needsUpdate = true; }
  else if (camera.position.y > -3 && ++shadowAge % 3 === 0) renderer.shadowMap.needsUpdate = true;

  crowns.forEach((c, i) => {
    const gust = moment.gust * (0.09 + 0.035 * Math.sin(time * 2.3 + i * 1.3));
    c.rotation.set(Math.sin(time * 0.9 + i) * 0.025, Math.sin(time * 0.6 + i * 2) * 0.03, Math.sin(time * 1.1 + i * 3) * 0.03 - gust);
  });
  moveSchools(time);
  details.move(time, under);
  beyond.move(time, camera.position, moment.wake);
  for (const { manta, y, z, radius, speed, start } of mantas) {
    const a = start + time * speed;
    manta.position.set(Math.cos(a) * radius, y + Math.sin(time * 0.3 + start), z + Math.sin(a) * radius);
    manta.rotation.set(0, Math.atan2(-Math.sin(a) * speed, Math.cos(a) * speed), -Math.sign(speed) * 0.25, 'YXZ');
  }
  jellies.forEach(({ jelly, y }, i) => { jelly.position.y = y + Math.sin(time * 0.35 + i) * 0.7; });

  chooseDetail(camera, under);
  // No sunlight left below 75 metres, but the pearl's light ripples too.
  if ((camera.position.y < 12 && camera.position.y > -75) || camera.position.distanceTo(shared.uBeacon.value) < 60) drawCaustics(renderer);
  composer.render();
}
// Prepare every shader and texture now, so nothing stutters when it first comes into view.
{
  const hidden = [];
  scene.traverse(o => { if (!o.visible) { hidden.push(o); o.visible = true; } });
  await stage('Preparing the light', 0.91);
  await renderer.compileAsync(scene, camera);
  await stage('Preparing the textures', 0.95);
  scene.traverse(o => { for (const m of [o.material].flat()) for (const key of ['map', 'normalMap', 'emissiveMap', 'roughnessMap', 'metalnessMap', 'aoMap']) if (m?.[key]) renderer.initTexture(m[key]); });
  for (const o of hidden) o.visible = false;
}
if (location.search.includes('stats')) {           // open the page with ?stats to measure it from the console: stats.renderer.info
  renderer.info.autoReset = false;
  window.stats = { renderer, scene, camera };
}
await stage('Filling the sea', 0.98);
renderer.setAnimationLoop(frame);
// The first picture takes a moment, because everything in view is sent to the graphics card. Wait until it is really there.
requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(finish, 50)));

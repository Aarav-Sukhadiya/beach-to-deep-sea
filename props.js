// Scanned and sculpted models from Poly Haven, placed after everything else so nothing placed earlier moves.
import * as THREE from 'three';
import { between, floorHeight, random } from './world.js';
import { shared, wet } from './water.js';
import { bothSides, join, leafy } from './details.js';
import { paint } from './life.js';
import { plain } from './lod.js';

// ---------- Settings ----------
const FERNS = 54, BROADLEAF = 44, ICE_PLANT = 120, CONCHES = 16, REEF_BOULDERS = 30, REEF_ROCKS = 90, DEEP_ROCKS = 60, VASES = 9;

const many = (count, make) => Array.from({ length: count }, (_, i) => make(i));
const side = () => random() < 0.5 ? -1 : 1;

// Gold for the chest: a heap of coins.
function hoard() {
  const parts = [new THREE.SphereGeometry(1, 30, 12, 0, 6.2832, 0, 1.5).scale(0.4, 0.13, 0.2)];
  for (let i = 0; i < 420; i++) {
    const a = random() * 6.283, r = Math.sqrt(random()), x = Math.cos(a) * r, z = Math.sin(a) * r;
    parts.push(new THREE.CylinderGeometry(0.019, 0.019, 0.004, 14).rotateX(between(-0.7, 0.7)).rotateZ(between(-0.7, 0.7)).translate(x * 0.4, 0.13 * Math.sqrt(1 - r * r) + 0.006, z * 0.2));
  }
  return paint(join(parts), (v, c) => c.setRGB(0.62, 0.40, 0.09));
}

export function addProps({ matrix, scatterModel, instanced, whole, pieces, models, coralRock, grain }) {
  const ground = (x, z, size, sink = 0.05, tilt = 0.1) => matrix(x, floorHeight(x, z) - size * sink, z, size, random() * 6.28, between(-tilt, tilt), between(-tilt, tilt));
  const beside = (inner, outer, zMin, zMax) => [side() * between(inner, outer), between(zMin, zMax)];
  const shade = (part, color, effects) => { part.material.color.set(color); wet(part.material, effects); return part; };

  // ----- Beach -----
  // Each file holds several plants; every one gets its share.
  const plants = (model, count, spot, low, high) => {
    const kinds = pieces(model), material = kinds[0].material;
    material.alphaTest = 0.4;
    material.roughness = 0.75;
    material.metalness = 0;
    wet(material, { extra: bothSides });
    material.normalMap = null;           // the leaves are lit from above instead; see leafy()
    for (const kind of kinds) scatterModel({ ...kind, geometry: leafy(plain(kind.geometry).clone()) }, many(Math.ceil(count / kinds.length), () => ground(...spot(), between(low, high), 0.03)));
  };
  plants(models.fern_02, FERNS, () => beside(5.5, 24, 11, 31), 0.9, 1.7);
  plants(models.calathea_orbifolia_01, BROADLEAF, () => beside(6.5, 24, 12, 31), 0.8, 1.5);
  plants(models.crystalline_iceplant, ICE_PLANT, () => beside(2.6, 15, 9, 37), 0.35, 0.8);
  scatterModel(shade(whole(models.lambis_shell), 0xffffff), [
    ...[[1.3, 37.6, 0.3], [-1.6, 35.4, 0.26], [0.7, 8.6, 0.3], [-1.9, 7.6, 0.26]].map(([x, z, size]) => ground(x, z, size, 0.06)),
    ...many(CONCHES, () => ground(between(-8, 8), between(2, 34), between(0.17, 0.3), 0.06))]);

  // ----- Rocks -----
  const boulder = shade(whole(models.namaqualand_boulder_04), 0xb8b0a8), stone = shade(whole(models.rock_07), 0xffffff);
  boulder.material.color.multiplyScalar(1.7);             // both scans are very dark
  stone.material.color.multiplyScalar(2.6);
  boulder.material.metalness = stone.material.metalness = 0;
  scatterModel(boulder, [
    ...many(REEF_BOULDERS, () => { const size = between(1.4, 4.5); return ground(...beside(size * 0.5 + 2.6, 22, -98, -16), size, 0.14, 0.25); }),
    ...many(DEEP_ROCKS / 3, () => { const size = between(1.5, 5); return ground(...beside(size * 0.5 + 6, 24, -470, -245), size, 0.14, 0.25); })]);
  scatterModel(stone, [
    ...many(REEF_ROCKS, () => ground(...beside(2.2, 18, -98, -10), between(0.4, 1.5), 0.15, 0.4)),
    ...many(DEEP_ROCKS, () => ground(...beside(2.6, 20, -470, -205), between(0.5, 1.8), 0.15, 0.4))]);

  // ----- Wreck -----
  // The chest stands open: its lid is the second mesh, hinged along the back.
  const lid = new THREE.Matrix4().makeTranslation(0, 0.43, -0.26).multiply(new THREE.Matrix4().makeRotationX(-1.25)).multiply(new THREE.Matrix4().makeTranslation(0, -0.43, 0.26));
  const open = shade(whole(models.treasure_chest, { move: (mesh, i) => i === 1 ? lid : null }), 0xffffff);
  const chestAt = new THREE.Vector3(4.6, floorHeight(4.6, -219.4) - 0.06, -219.4), chest = matrix(...chestAt, 1.55, -0.45, 0.06, 0.05);
  scatterModel(open, [chest]);
  const gold = matrix(0, 0.3, 0, 1).premultiply(chest);
  instanced(hoard(), wet(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.2 })), [gold]);
  const lantern = shade(whole(models.wooden_lantern_01, { skip: m => m.transparent }), 0xffffff);
  scatterModel(lantern, [matrix(3.1, floorHeight(3.1, -218.7) - 0.03, -218.7, 0.75, 0.6, 0.05, 0.1), ground(-6.4, -224, 0.75, 0.05, 0.9), ground(8.2, -224.5, 0.75, 0.05, 0.9)]);
  scatterModel(shade(whole(models.antique_ceramic_vase_01), 0x9a9a9a), many(VASES, i => {
    const [x, z] = beside(2.6, 10, -227, -215), size = between(0.45, 0.8);
    return i % 3 ? matrix(x, floorHeight(x, z) + 0.13, z, size, random() * 6.28, Math.PI / 2 + between(-0.2, 0.2)) : ground(x, z, size, 0.1, 0.2);
  }));

  // ----- Temple -----
  const front = -483, marble = { map: grain.marble, scale: 0.12, strength: 0.6, bump: 0.02 };
  const plinth = paint(join([new THREE.BoxGeometry(3.6, 0.4, 3.6), new THREE.BoxGeometry(3, 1.7, 3).translate(0, 1.05, 0), new THREE.BoxGeometry(3.5, 0.3, 3.5).translate(0, 2.05, 0)]), new THREE.Color(0.42, 0.43, 0.4));
  const stands = [-1, 1].map(s => [s * 12.2, floorHeight(s * 12.2, front) - 0.2, front, s]);
  instanced(plinth, wet(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), { detail: { ...marble, scale: 0.3 } }), stands.map(([x, y, z]) => matrix(x, y, z, 1.7)));
  const horse = shade(whole(models.horse_statue_01, { only: 0 }), 0xffffff, { detail: marble }), bust = shade(whole(models.marble_bust_01), 0xffffff, { detail: marble });
  for (const { material } of [horse, bust]) { material.metalness = 0; }
  horse.material.color.setRGB(0.42, 0.5, 0.36);           // stained by algae, like the columns
  bust.material.color.setRGB(1.2, 1.3, 1.1);
  scatterModel(horse, stands.map(([x, y, z, s]) => matrix(x, y + 2.15 * 1.7, z, 9.5, s < 0 ? 0.35 : Math.PI - 0.35)));
  scatterModel(bust, [
    matrix(-6.6, floorHeight(-6.6, -473) - 0.4, -473, 4.2, 0.4, 0.1, 0.4),
    // Colossal heads, sunk to the chin on either side of the approach.
    matrix(-15.5, floorHeight(-15.5, -441) - 4.6, -441, 15, 0.75, 0.1, 0.2), matrix(17, floorHeight(17, -455) - 5.4, -455, 16, -0.8, -0.08, -0.14)]);
}

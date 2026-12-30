// Shape of the world: settings, sea floor height and the camera's route.
import * as THREE from 'three';
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';

// Sea floor: [distance along the route (z), height (y)]. Sea level is 0.
export const FLOOR = [[70, 4.5], [30, 2.2], [0, 0], [-30, -7], [-85, -17], [-120, -45], [-170, -78], [-400, -86],
  [-432, -104], [-660, -110]];

// Where the camera travels as you scroll.
export const ROUTE = [
  [2, 4.6, 42], [0.5, 3.4, 24], [0, 1.9, 8], [0, 0.9, -7], [0, -1.7, -17], [0, -4, -32],
  [2, -8, -56], [0, -13, -86], [-2, -31, -116], [-3, -54, -148], [0, -72, -186], [0, -76, -212],
];

let seed = 5;
export const random = () => {          // same layout on every load
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
export const between = (a, b) => a + random() * (b - a);

const simplex = new SimplexNoise({ random });
export const noise = (x, y, z = 0) => simplex.noise3d(x, y, z);

export function floorHeight(x, z) {
  let i = 0;
  while (i < FLOOR.length - 2 && z < FLOOR[i + 1][0]) i++;
  const [z1, y1] = FLOOR[i], [z2, y2] = FLOOR[i + 1];
  const t = THREE.MathUtils.clamp((z1 - z) / (z1 - z2), 0, 1);
  const wild = THREE.MathUtils.smoothstep(-z, 5, 60);       // calm beach, rougher sea floor
  const beach = noise(x * 0.03, z * 0.03) * 0.25 + noise(x * 0.15, z * 0.15) * 0.04;
  const seabed = noise(x * 0.025, z * 0.025, 4) * 1.9 + noise(x * 0.09, z * 0.09, 8) * 0.5;
  const sides = wild * THREE.MathUtils.smoothstep(Math.abs(x), 18, 90) * 7;
  return y1 + (y2 - y1) * t + beach * (1 - wild) + seabed * wild + sides;
}

// Past the wreck the height is given above the sea floor: [x, height above the floor, z].
const ONWARD = [
  [-8, 5, -221], [-14, 5, -233], [-10, 5.2, -247], [-1.5, 4.2, -262], [0, 3, -275], [0, 2.7, -290], [0, 3, -306],
  [2, 5, -322], [0, 6, -340], [-2, 6.5, -366], [0, 8, -392], [0, 11, -414], [0, 7.5, -442], [0, 5.5, -470], [0, 5.5, -486], [0, 6.6, -496], [0, 6.9, -505],
];
const curve = points => { const c = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p))); c.arcLengthDivisions = 1000; return c; };
export const upperRoute = curve(ROUTE);          // beach to wreck only
export const route = curve([...ROUTE, ...ONWARD.map(([x, up, z]) => [x, floorHeight(x, z) + up, z])]);

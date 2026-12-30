// Everything that makes water look like water: the surface, colour loss with
// depth, dancing light on the floor (caustics) and light shafts.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { floorHeight } from './world.js';

// Swell: direction x, direction z, wavelength, height.
const WAVES = [[0.2, 1, 19, 0.13], [-0.5, 0.9, 11, 0.07], [0.7, 0.7, 6.5, 0.035], [-0.15, 1, 4.1, 0.02]]
  .map(([x, z, length, height]) => {
    const n = Math.hypot(x, z), k = Math.PI * 2 / length;
    return [x / n * k, z / n * k, Math.sqrt(9.8 * k), height];
  });

export const waveHeight = (x, z, time) =>
  WAVES.reduce((sum, [kx, kz, speed, height]) => sum + height * Math.sin(kx * x + kz * z + speed * time), 0);

// Uniforms shared by every material in the scene.
export const shared = {
  uTime: { value: 0 },
  uSun: { value: new THREE.Vector3(0.4, 0.75, -0.6) },
  uCaustics: { value: null },
  uUnder: { value: 0 },                // 1 when the camera is under water
  uLamp: { value: 0 },                 // diving lamp strength
  uLook: { value: new THREE.Vector3(0, 0, -1) },
  uBeacon: { value: new THREE.Vector3(0, -1000, 0) },     // the pearl in the drowned temple
  uBeaconGlow: { value: 0 },           // how awake it is
  uPulse: { value: new THREE.Vector4() },                 // a wave of light through glowing things: centre and radius
  uPulsePower: { value: 0 },
  uRays: { value: 1 },                 // strength of the light shafts
};

export const waterGLSL = /* glsl */`
  uniform float uTime, uUnder, uLamp, uBeaconGlow, uPulsePower;
  uniform vec4 uPulse;
  // How much brighter something that glows is while a wave of light passes (see moments.js).
  float pulseAt(vec3 p) {
    float out1 = distance(p, uPulse.xyz), behind = uPulse.w - out1;
    return 1.0 + uPulsePower * 3.6 * smoothstep(1.5, 5.0, out1) * smoothstep(-1.5, 0.5, behind) * exp(-max(behind, 0.0) * 0.16);
  }
  uniform vec3 uSun, uLook, uBeacon;
  uniform sampler2D uCaustics;
  // How much daylight is left at a depth. Red goes first, blue last.
  vec3 daylight(float depth) {
    depth = max(depth, 0.0);
    return exp(-depth * vec3(0.13, 0.034, 0.022)) * (1.0 - 0.99 * smoothstep(12.0, 74.0, depth));
  }
  // Colour of open water in a direction, seen from a depth.
  vec3 openWater(vec3 dir, float depth) {
    vec3 sunIn = normalize(vec3(uSun.x * 0.6, uSun.y, uSun.z * 0.6));
    float up = dir.y * 0.5 + 0.5;
    vec3 c = mix(vec3(0.004, 0.05, 0.10), vec3(0.05, 0.40, 0.48), pow(up, 1.7));
    c += vec3(0.16, 0.34, 0.32) * pow(max(dot(dir, sunIn), 0.0), 5.0);
    return c * daylight(depth * 0.9) + vec3(0.0004, 0.0016, 0.004);
  }
  vec3 throughWater(vec3 color, vec3 p) {
    vec3 ray = p - cameraPosition;
    float dist = length(ray);
    vec3 dir = ray / max(dist, 0.001);
    if (uUnder > 0.5) {
      vec3 left = exp(-dist * vec3(0.115, 0.042, 0.034));
      return color * left + openWater(dir, -cameraPosition.y) * (1.0 - left);
    }
    float haze = 1.0 - exp(-max(dist - 60.0, 0.0) * 0.0009);
    return mix(color, vec3(0.50, 0.66, 0.85), haze);
  }
  float causticLight(vec3 p) {
    vec2 uv = p.xz - uSun.xz / uSun.y * 0.7 * p.y;
    return texture2D(uCaustics, uv * 0.13).r;
  }
`;

// Adds the water effects (and optional swaying) to a normal three.js material.
//   sway: how far things bend with the current; swim: tail movement for fish
//   rock: lay the material's own textures on from three sides (triplanar), so they never stretch, with growth on top
//   detail: { map, scale, strength, bump }: fine grain and relief from a texture, for shapes made in code
export function wet(material, { sway = 0, swim = 0, rock = false, detail, extra } = {}) {
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, shared);
    if (detail) Object.assign(shader.uniforms, { uDetail: { value: detail.map }, uDetailScale: { value: new THREE.Vector3().setScalar(1).multiply(new THREE.Vector3(...[detail.scale].flat().length === 3 ? detail.scale : Array(3).fill(detail.scale))) }, uDetailLook: { value: new THREE.Vector2(detail.strength ?? 0.6, detail.bump ?? 0.02) } });
    shader.vertexShader = 'varying vec3 vWorldP; uniform float uTime;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 origin = instanceMatrix[3].xyz;
        #else
          vec3 origin = modelMatrix[3].xyz;
        #endif
        ${sway ? `float bend = ${sway.toFixed(3)} * position.y * position.y;
          transformed.x += bend * sin(uTime * 1.1 + origin.x * 0.35 + position.y * 1.4);
          transformed.z += bend * 0.6 * cos(uTime * 0.8 + origin.z * 0.4 + position.y);` : ''}
        ${swim ? `float beat = uTime * 7.0 + float(gl_InstanceID) * 1.7;
          transformed.x += ${swim.toFixed(3)} * sin(position.z * 7.0 + beat) * smoothstep(0.35, -0.45, position.z);` : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vWorldP = cameraPosition + transpose(mat3(viewMatrix)) * mvPosition.xyz;`);
    shader.fragmentShader = 'varying vec3 vWorldP;\n' + waterGLSL + shader.fragmentShader
      .replace('#include <opaque_fragment>', `
        if (vWorldP.y < 0.0) {
          float depth = -vWorldP.y;
          vec3 lit = outgoingLight - totalEmissiveRadiance;
          float facingUp = clamp((vec4(normal, 0.0) * viewMatrix).y * 0.7 + 0.5, 0.0, 1.0);
          float net = mix(1.0, 0.6 + causticLight(vWorldP) * 2.6, facingUp * exp(-depth * 0.06) * smoothstep(0.0, 0.6, depth));
          // Looking down from the air, light also crosses the water on its way back up.
          lit *= daylight(depth) * net * (uUnder > 0.5 ? vec3(1.0) : exp(-depth * vec3(0.28, 0.05, 0.03)));
          lit += diffuseColor.rgb * daylight(depth) * vec3(0.85, 0.75, 0.65);      // light scattered back from all sides
          vec3 toPoint = vWorldP - cameraPosition;
          float away = length(toPoint);
          float beam = smoothstep(0.80, 0.985, dot(toPoint / away, uLook));
          lit += diffuseColor.rgb * uLamp * beam * (0.25 + 0.75 * max(dot(normal, normalize(vViewPosition)), 0.0))
            * vec3(1.0, 0.95, 0.85) * 7.5 / (1.0 + away * away * 0.0022);
          vec3 toBeacon = uBeacon - vWorldP;
          float gap = length(toBeacon);
          if (gap < 80.0) {
            // The faintest haze of light around the temple, so its size can be made out in the dark.
            lit += diffuseColor.rgb * vec3(0.30, 0.78, 0.86) * smoothstep(80.0, 35.0, gap) * smoothstep(5.0, 16.0, gap) * (0.55 + 0.45 * (vec4(normal, 0.0) * viewMatrix).y);
            // Moonlight from the pearl, rippling over everything as if through moving water.
            vec3 ray = -toBeacon / gap;
            float ripple = textureLod(uCaustics, ray.xz / (0.75 + abs(ray.y)) * 0.42 + uTime * 0.004, 1.0).r;
            lit += diffuseColor.rgb * vec3(0.88, 0.98, 1.0) * uBeaconGlow * (0.55 + 2.4 * ripple * smoothstep(1.5, 5.0, gap)) * 70.0 / (75.0 + gap * gap) * exp(-gap * 0.02)
              * (0.2 + 0.8 * max(dot((vec4(normal, 0.0) * viewMatrix).xyz, toBeacon / gap), 0.0));
          }
          outgoingLight = lit + totalEmissiveRadiance * pulseAt(vWorldP);
        }
        #include <opaque_fragment>`)
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb = throughWater(gl_FragColor.rgb, vWorldP);');
    if (rock) addRock(shader);
    if (detail) addDetail(shader);
    extra?.(shader);
  };
  material.customProgramCacheKey = () => `wet${sway}/${swim}/${rock}/${!!detail}/${extra ?? ''}`;
  return material;
}

function addRock(shader) {
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <map_fragment>', `
      vec3 rockN = normalize((vec4(normalize(vNormal), 0.0) * viewMatrix).xyz);
      vec3 rockW = pow(abs(rockN), vec3(5.0)); rockW /= rockW.x + rockW.y + rockW.z;
      vec3 rockP = vWorldP * 0.24;
      vec3 near3 = texture2D(map, rockP.zy).rgb * rockW.x + texture2D(map, rockP.xz).rgb * rockW.y + texture2D(map, rockP.xy).rgb * rockW.z;
      vec3 wide3 = texture2D(map, rockP.zy * 0.21).rgb * rockW.x + texture2D(map, rockP.xz * 0.21).rgb * rockW.y + texture2D(map, rockP.xy * 0.21).rgb * rockW.z;
      float rockTone = dot(near3, vec3(0.333));
      diffuseColor.rgb *= near3 * (0.45 + 1.5 * wide3 / (dot(textureLod(map, vec2(0.5), 12.0).rgb, vec3(0.333)) * 2.0 + 0.05));
      // Algae and pink crust where light falls, fading out with depth.
      float growth = smoothstep(0.15, 0.75, rockN.y + (wide3.g - rockTone) * 1.5) * smoothstep(-62.0, -18.0, vWorldP.y);
      vec3 crust = mix(vec3(0.30, 0.36, 0.13), vec3(0.52, 0.24, 0.30), smoothstep(0.35, 0.65, fract(wide3.r * 5.0)));
      diffuseColor.rgb = mix(diffuseColor.rgb, crust * (0.35 + rockTone * 1.6), growth * 0.6);`)
    .replace('#include <normal_fragment_maps>', `
      vec3 sideX = texture2D(normalMap, rockP.zy).xyz * 2.0 - 1.0, sideY = texture2D(normalMap, rockP.xz).xyz * 2.0 - 1.0, sideZ = texture2D(normalMap, rockP.xy).xyz * 2.0 - 1.0;
      vec3 bumpy = vec3(0.0, sideX.y, sideX.x) * rockW.x + vec3(sideY.x, 0.0, sideY.y) * rockW.y + vec3(sideZ.xy, 0.0) * rockW.z;
      normal = normalize(mat3(viewMatrix) * normalize(rockN + bumpy * 1.25));`);
}
function addDetail(shader) {
  shader.vertexShader = 'varying vec3 vDetailP, vDetailN; uniform vec3 uDetailScale;\n' + shader.vertexShader
    .replace('#include <project_vertex>', `
      float copySize = length(modelMatrix[1].xyz);
      #ifdef USE_INSTANCING
        copySize *= length(instanceMatrix[1].xyz);
      #endif
      vDetailP = position * copySize * uDetailScale; vDetailN = normal;
      #include <project_vertex>`);
  shader.fragmentShader = 'varying vec3 vDetailP, vDetailN; uniform sampler2D uDetail; uniform vec2 uDetailLook;\n' + shader.fragmentShader
    .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 grainW = pow(abs(normalize(vDetailN)), vec3(4.0)); grainW /= grainW.x + grainW.y + grainW.z;
      float grainH = dot(vec3(texture2D(uDetail, vDetailP.zy).g, texture2D(uDetail, vDetailP.xz).g, texture2D(uDetail, vDetailP.xy).g), grainW);
      float grainMean = textureLod(uDetail, vec2(0.5), 12.0).g;
      diffuseColor.rgb *= mix(1.0, clamp(grainH / grainMean, 0.15, 2.2), uDetailLook.x);`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      vec3 grainX = dFdx(-vViewPosition), grainY = dFdy(-vViewPosition);
      vec3 across = cross(grainY, normal), along = cross(normal, grainX);
      float area = dot(grainX, across) * faceDirection;
      normal = normalize(abs(area) * normal - sign(area) * uDetailLook.y * (dFdx(grainH) * across + dFdy(grainH) * along));`);
}

// ---------- Caustics: a small repeating texture, redrawn every frame ----------
export function makeCaustics() {
  const target = new THREE.WebGLRenderTarget(512, 512, {
    wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
    generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false,
  });
  target.texture.anisotropy = 4;
  shared.uCaustics.value = target.texture;
  const quad = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */`
      varying vec2 vUv; uniform float uTime;
      void main() {
        const float TAU = 6.28318530718;
        float t = uTime * 0.55 + 23.0;
        vec2 p = mod(vUv * TAU * 2.0, TAU) - 250.0, i = p;
        float c = 1.0;
        for (int n = 0; n < 5; n++) {
          float a = t * (1.0 - 3.5 / float(n + 1));
          i = p + vec2(cos(a - i.x) + sin(a + i.y), sin(a - i.y) + cos(a + i.x));
          c += 1.0 / length(vec2(p.x / (sin(i.x + a) / 0.005), p.y / (cos(i.y + a) / 0.005)));
        }
        c = 1.17 - pow(c / 5.0, 1.4);
        gl_FragColor = vec4(vec3(clamp(pow(abs(c), 8.0), 0.0, 1.0)), 1.0);
      }`,
  }));
  return renderer => {
    const old = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    quad.render(renderer);
    renderer.setRenderTarget(old);
  };
}

// ---------- The surface, seen from above and from below ----------
export function makeSurface(sky, normals) {
  // Floor heights in a texture, so the surface knows how deep the water is.
  const W = 128, H = 512, area = new THREE.Vector4(-200, -400, 400, 460);
  const heights = new Uint16Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++)
    heights[j * W + i] = THREE.DataUtils.toHalfFloat(floorHeight(area.x + (i + 0.5) / W * area.z, area.y + (j + 0.5) / H * area.w));
  const floorMap = new THREE.DataTexture(heights, W, H, THREE.RedFormat, THREE.HalfFloatType);
  floorMap.minFilter = floorMap.magFilter = THREE.LinearFilter;
  floorMap.needsUpdate = true;

  // A grid that is fine near the camera and coarse at the horizon.
  const geometry = new THREE.PlaneGeometry(2, 2, 240, 240).rotateX(-Math.PI / 2);
  const p = geometry.attributes.position;
  const stretch = v => Math.sign(v) * (Math.abs(v) * 25 + Math.abs(v) ** 5 * 1200);
  for (let i = 0; i < p.count; i++) p.setXYZ(i, stretch(p.getX(i)), 0, stretch(p.getZ(i)));

  const waves = WAVES.map(w => `wave(vec4(${w.map(v => v.toFixed(5)).join(', ')}), p, h, slope);`).join('\n');
  const common = /* glsl */`
    uniform sampler2D uFloor; uniform vec4 uArea;
    void wave(vec4 w, vec2 p, inout float h, inout vec2 slope) {
      float a = dot(w.xy, p) + w.z * uTime;
      h += w.w * sin(a);
      slope += w.xy * w.w * cos(a);
    }
    float floorAt(vec2 p) { return texture2D(uFloor, (p - uArea.xy) / uArea.zw).r; }
    void swell(vec2 p, out float h, out vec2 slope) {
      h = 0.0; slope = vec2(0.0);
      ${waves}
      float calm = smoothstep(0.0, 2.5, -floorAt(p));
      h *= calm; slope *= calm;
      // Water washing up and down the sand.
      h += (1.0 - calm) * 0.09 * sin(uTime * 0.7 + sin(p.x * 0.11) * 1.6 + sin(p.x * 0.31) * 0.5);
    }`;
  const material = new THREE.ShaderMaterial({
    uniforms: { ...shared, uFloor: { value: floorMap }, uArea: { value: area }, uSky: { value: sky }, uNormals: { value: normals } },
    transparent: true, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */`
      uniform float uTime; varying vec3 vP;
      ${common}
      void main() {
        vec4 p = modelMatrix * vec4(position, 1.0);
        float h; vec2 slope;
        swell(p.xz, h, slope);
        p.y += h;
        vP = p.xyz;
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vP;
      uniform sampler2D uSky, uNormals;
      ${waterGLSL}
      ${common}
      vec3 skyColor(vec3 d, float blur) {
        d = normalize(vec3(d.x, max(d.y, 0.015), d.z));
        vec2 uv = vec2(atan(d.z, d.x) * 0.15915494 + 0.5, asin(d.y) * 0.31830989 + 0.5);
        return min(textureLod(uSky, uv, blur).rgb, vec3(30.0));
      }
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      float froth(vec2 p) {
        float a = abs(noise(p * 1.3 + uTime * 0.1) - 0.5) + 0.5 * abs(noise(p * 3.1 - uTime * 0.13) - 0.5) + 0.25 * abs(noise(p * 9.0) - 0.5);
        return smoothstep(0.34, 0.05, a);
      }
      vec2 ripple(vec2 uv) { return texture2D(uNormals, uv).xy * 2.0 - 1.0; }
      void main() {
        float h; vec2 slope;
        swell(vP.xz, h, slope);
        vec3 toP = vP - cameraPosition;
        float dist = length(toP);
        vec3 I = toP / dist;
        vec2 q = vP.xz;
        vec2 fine = ripple(q * 0.11 + uTime * vec2(0.021, 0.012)) + ripple(q * 0.037 + uTime * vec2(-0.008, 0.011))
                  + 0.7 * ripple(q * 0.31 + uTime * vec2(0.03, -0.045));
        vec3 N = normalize(vec3(-slope.x + fine.x * 0.085, 1.0, -slope.y + fine.y * 0.085));

        if (uUnder > 0.5) {
          // From below: a bright window overhead, a mirror everywhere else.
          vec3 down = normalize(vec3(-N.x * 1.6, -N.y, -N.z * 1.6));
          float c = max(dot(I, -down), 0.0);
          vec3 out1 = refract(I, down, 1.33);
          float window = smoothstep(0.66, 0.74, c);
          vec3 mirror = openWater(reflect(I, down), 1.0) * 0.9;
          vec3 color = mirror;
          if (dot(out1, out1) > 0.0) {
            float sunny = pow(max(dot(normalize(out1), uSun), 0.0), 90.0);
            color = mix(mirror, skyColor(out1, 2.0) * vec3(0.72, 0.95, 1.0) + sunny * vec3(9.0), window);
          }
          vec3 left = exp(-dist * vec3(0.115, 0.042, 0.034));
          gl_FragColor = vec4(color * left + openWater(I, -cameraPosition.y) * (1.0 - left), 1.0);
          return;
        }

        float depth = max(vP.y - floorAt(q), 0.0);
        N = normalize(mix(N, vec3(0.0, 1.0, 0.0), smoothstep(30.0, 500.0, dist) * 0.55));
        float facing = max(dot(-I, N), 0.0);
        float F = 0.02 + 0.98 * pow(1.0 - facing, 5.0);
        F *= smoothstep(0.0, 0.05, depth);
        vec3 R = reflect(I, N);
        vec3 reflected = skyColor(R, 1.5 + smoothstep(20.0, 300.0, dist) * 2.5) * vec3(0.62, 0.74, 0.85);
        float glint = pow(max(dot(R, uSun), 0.0), 900.0) * 60.0;
        float path = depth / max(-I.y * 0.5 + 0.55, 0.3);
        float murk = 1.0 - exp(-path * 0.13);
        vec3 body = mix(vec3(0.045, 0.36, 0.38), vec3(0.008, 0.10, 0.19), smoothstep(1.0, 16.0, depth));
        // Foam at the waterline, plus thin lines of breaking waves coming in.
        float wobble = noise(q * 0.5) * 0.22 + noise(q * 2.3) * 0.07;
        float edge = smoothstep(0.30, 0.02, depth - wobble * 0.55) * smoothstep(0.0, 0.025, depth);
        float roll = fract(depth * 0.62 + uTime * 0.075 + noise(q * vec2(0.09, 0.02)) * 0.7);
        float breaker = smoothstep(0.80, 0.985, roll) * smoothstep(1.0, 0.985, roll) * smoothstep(1.7, 0.5, depth);
        float foam = clamp(edge * (0.35 + froth(q * 1.6)) + breaker * froth(q * 1.1) * 1.2, 0.0, 1.0) * 0.9;
        vec3 color = body * murk * (1.0 - F) + reflected * F + glint * F * 3.0;
        float alpha = 1.0 - (1.0 - F) * (1.0 - murk);
        color = mix(color, vec3(0.95, 0.98, 1.0), foam);
        alpha = mix(alpha, 1.0, foam);
        float haze = 1.0 - exp(-max(dist - 60.0, 0.0) * 0.0009);
        gl_FragColor = vec4(mix(color, vec3(0.50, 0.66, 0.85) * alpha, haze), alpha);
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return mesh;
}

// ---------- Open water behind everything ----------
export function makeBackdrop() {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(500, 48, 32), new THREE.ShaderMaterial({
    uniforms: shared, side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vD; ${waterGLSL} void main() { gl_FragColor = vec4(openWater(normalize(vD), -cameraPosition.y), 1.0); }`,
  }));
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;
  return mesh;
}

// ---------- Light shafts: walk along each view ray and add up the sunlight ----------
export class LightShafts extends Pass {
  constructor(camera) {
    super();
    this.camera = camera;
    // The shafts are soft, so they are worked out at half size (a quarter of the pixels) and then added on.
    this.small = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.add = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tColor: { value: null }, tShafts: { value: this.small.texture }, uTexel: { value: new THREE.Vector2() }, uOn: { value: 0 }, uRays: shared.uRays },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `
        varying vec2 vUv; uniform sampler2D tColor, tShafts; uniform vec2 uTexel; uniform float uOn, uRays;
        void main() {
          vec4 color = texture2D(tColor, vUv);
          if (uOn > 0.5) color.rgb += 0.25 * uRays * (texture2D(tShafts, vUv + uTexel).rgb + texture2D(tShafts, vUv - uTexel).rgb
            + texture2D(tShafts, vUv + vec2(uTexel.x, -uTexel.y)).rgb + texture2D(tShafts, vUv + vec2(-uTexel.x, uTexel.y)).rgb);
          gl_FragColor = color;
        }`,
    }));
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { ...shared, tDepth: { value: null }, uInverse: { value: new THREE.Matrix4() }, uEye: { value: new THREE.Vector3() } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */`
        varying vec2 vUv;
        uniform sampler2D tDepth, uCaustics;
        uniform mat4 uInverse; uniform vec3 uEye, uSun; uniform float uUnder;
        void main() {
          vec4 color = vec4(0.0, 0.0, 0.0, 1.0);
          {
            vec4 p = uInverse * vec4(vec3(vUv, texture2D(tDepth, vUv).r) * 2.0 - 1.0, 1.0);
            vec3 ray = p.xyz / p.w - uEye;
            float far = min(length(ray), 42.0);
            vec3 dir = normalize(ray);
            float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
            float sum = 0.0;
            const int STEPS = 24;
            for (int i = 0; i < STEPS; i++) {
              float t = far * (float(i) + jitter) / float(STEPS);
              vec3 s = uEye + dir * t;
              if (s.y > 0.0) break;
              float beam = textureLod(uCaustics, (s.xz - uSun.xz / uSun.y * 0.7 * s.y) * 0.035, 3.0).r;
              sum += smoothstep(0.10, 0.5, beam) * exp(s.y * 0.055 - t * 0.05);
            }
            float toSun = max(dot(dir, normalize(vec3(uSun.x * 0.6, uSun.y, uSun.z * 0.6))), 0.0);
            color.rgb += sum * far / float(STEPS) * vec3(0.030, 0.062, 0.062) * (0.35 + 1.6 * pow(toSun, 3.0));
          }
          gl_FragColor = color;
        }`,
    }));
  }
  setSize(width, height) { this.small.setSize(Math.ceil(width / 2), Math.ceil(height / 2)); }
  render(renderer, writeBuffer, readBuffer) {
    const u = this.quad.material.uniforms;
    u.tDepth.value = readBuffer.depthTexture;
    u.uInverse.value.multiplyMatrices(this.camera.matrixWorld, this.camera.projectionMatrixInverse);
    u.uEye.value.copy(this.camera.position);
    const on = shared.uUnder.value > 0.5 && this.camera.position.y > -60, a = this.add.material.uniforms;
    if (on) { renderer.setRenderTarget(this.small); this.quad.render(renderer); }
    a.uOn.value = on ? 1 : 0;
    a.tColor.value = readBuffer.texture;
    a.uTexel.value.set(0.75 / this.small.width, 0.75 / this.small.height);
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.add.render(renderer);
  }
}

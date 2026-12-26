// La mer, la baie et la plage. Les vagues sont calculées par la carte graphique ; près du sable, l'eau
// devient transparente et les rouleaux se brisent en écume.
import * as THREE from "three";
import { fbm, grain, noise, noiseTexture } from "./noise.js";

export const SEA_Y = -1.4, SHORE = 85.4; // niveau de l'eau, et ligne où elle rencontre le sable
const LAND = { x: 310, z0: -177.5, z1: 60 }; // bords de la ville
/** Sol de la plage (z > 59), avec de légères ondulations. */
export const beachAt = (x, z) => -0.1 - (z - 59) * 0.05 + (noise(x * 0.09, z * 0.16, 3) - 0.5) * 0.12 * THREE.MathUtils.smoothstep(z, 61, 66) * (1 - THREE.MathUtils.smoothstep(z, 80, 88));

const VERT = /* glsl */ `
  uniform float time, lively; varying vec3 vW; varying float vS;
  #include <fog_pars_vertex>
  float outside(vec2 p) { vec2 q = abs(p - vec2(0.0, ${((LAND.z0 + LAND.z1) / 2).toFixed(2)})) - vec2(${LAND.x.toFixed(1)}, ${((LAND.z1 - LAND.z0) / 2).toFixed(2)}); return length(max(q, 0.0)); }
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    // Distance au rivage : la plage devant, les bords de la ville ailleurs.
    float front = w.z - ${SHORE.toFixed(2)} + sin(w.x * 0.045) * 0.9 + sin(w.x * 0.017 + 1.3) * 1.2;
    vS = abs(w.x) < ${LAND.x.toFixed(1)} && w.z > 0.0 ? front : max(outside(w.xz), 0.0);
    float open = smoothstep(4.0, 60.0, vS), y = sin(w.x * 0.035 + time * 0.8) * 0.22 + sin(w.z * 0.052 - time * 0.95 + w.x * 0.012) * 0.3 + sin((w.x + w.z) * 0.11 + time * 1.4) * 0.1;
    // Houle qui se redresse en arrivant sur le sable.
    float roll = smoothstep(34.0, 9.0, vS) * smoothstep(0.0, 5.0, vS) * step(0.0, w.z) * step(abs(w.x), ${LAND.x.toFixed(1)});
    float crest = pow(0.5 + 0.5 * sin(vS * 0.52 + time * 0.62 + sin(w.x * 0.03) * 1.6), 5.0);
    w.y += y * open * lively + crest * roll * 0.62;
    vW = w.xyz;
    vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;
const FRAG = /* glsl */ `
  uniform sampler2D tNoise; uniform float time, day, night, grey; uniform vec3 top, mid, hor, ray, warm, sunDir, moonDir, shallow, middle, deep; uniform float disc, moonUp;
  varying vec3 vW; varying float vS;
  #include <fog_pars_fragment>
  float swell(vec2 p) { return texture2D(tNoise, p * 0.021 + vec2(time * 0.008, time * 0.011)).g * 0.6 + texture2D(tNoise, p * 0.052 - vec2(time * 0.013, time * 0.006)).g * 0.4; }
  float ripple(vec2 p) { return texture2D(tNoise, p * 0.17 + vec2(time * 0.02, -time * 0.026)).g; }
  void main() {
    vec3 V = cameraPosition - vW; float far = length(V); V /= far;
    float near = 1.0 - smoothstep(60.0, 420.0, far), e = 0.6 + far * 0.004;
    // De loin et en rasant, plusieurs vagues tiennent dans un point d'écran : leur relief s'efface, sinon l'eau
    // se couvre de taches. Il reste de larges risées, à peine plus claires ou plus sombres.
    float rough = 1.0 / (1.0 + pow(far * (1.2 - 0.9 * V.y) / 95.0, 2.0));
    vec2 p = vW.xz; float a = swell(p), b = near > 0.01 ? ripple(p) : 0.5;
    vec2 g = vec2(swell(p + vec2(e, 0.0)) - a, swell(p + vec2(0.0, e)) - a) / e * 1.9 * rough;
    a = mix(0.35 + 0.3 * texture2D(tNoise, p * vec2(0.0021, 0.0052) + time * 0.0007).r, a, rough);
    if (near > 0.01) g += vec2(ripple(p + vec2(0.35, 0.0)) - b, ripple(p + vec2(0.0, 0.35)) - b) / 0.35 * 0.2 * near * rough;
    vec3 N = normalize(vec3(-g.x, 1.0, -g.y)), R = reflect(-V, N); R.y = abs(R.y);
    float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0); fres = min(fres, 0.62);
    vec3 sky = mix(hor, mid, smoothstep(0.0, 0.25, R.y)); sky = mix(sky, top, smoothstep(0.12, 0.8, R.y));
    sky += warm * pow(max(dot(normalize(R.xz + 1e-5), normalize(sunDir.xz + 1e-5)), 0.0), 3.0) * exp(-R.y * 5.0) * 0.45 * (1.0 - night);
    float s = max(vS, 0.0);
    vec3 body = mix(shallow, middle, smoothstep(0.0, 17.0, s)); body = mix(body, deep, smoothstep(14.0, 120.0, s));
    body *= mix(0.16, 1.0, day) * (0.86 + a * 0.3); body = mix(body, vec3(dot(body, vec3(0.333))), grey * 0.55);
    vec3 c = mix(body, sky, fres);
    c += ray * pow(max(dot(R, sunDir), 0.0), 420.0) * 5.0 * disc + ray * pow(max(dot(R, sunDir), 0.0), 40.0) * 0.16 * disc;
    c += vec3(0.75, 0.82, 1.0) * pow(max(dot(R, moonDir), 0.0), 160.0) * 0.55 * moonUp;
    // Le soir, les lampadaires et les fenêtres s'étirent sur l'eau.
    if (night > 0.02 && vW.z > 0.0) { float lamp = pow(0.5 + 0.5 * cos((p.x + g.x * 5.0) * 0.2856), 26.0); c += vec3(1.0, 0.66, 0.32) * lamp * exp(-s * 0.035) * smoothstep(3.0, 14.0, s) * smoothstep(0.35, 0.75, b * 0.5 + a * 0.6) * night * 0.55; }
    // Écume : rouleaux qui avancent, dentelle derrière eux, puis nappe qui monte et redescend.
    float lace = texture2D(tNoise, p * 0.085 + vec2(0.0, time * 0.012)).a, lace2 = texture2D(tNoise, p * 0.21 - vec2(time * 0.01, 0.0)).a, foam = 0.0;
    if (vW.z > 0.0 && abs(vW.x) < ${LAND.x.toFixed(1)}) {
      float ph = vS * 0.52 + time * 0.62 + sin(p.x * 0.03) * 1.6, w = 0.5 + 0.5 * sin(ph), behind = 0.5 + 0.5 * sin(ph - 1.0), zone = smoothstep(27.0, 8.0, s);
      float brk = smoothstep(0.42, 0.7, texture2D(tNoise, vec2(p.x * 0.011, floor((ph + 1.5708) / 6.28318) * 0.37)).r);
      foam = zone * brk * (smoothstep(0.93, 0.985, w) + smoothstep(0.5, 0.95, behind) * smoothstep(0.42, 0.75, lace) * 0.75);
      float wash = 2.1 + sin(time * 0.62 + p.x * 0.02) * 1.5;
      foam += smoothstep(wash, wash - 0.7, vS) * (0.35 + 0.65 * smoothstep(0.25, 0.6, lace2));
    } else foam = smoothstep(3.4, 0.6, s + (lace - 0.5) * 2.4 + sin(time * 0.8 + p.x * 0.06 + p.y * 0.05) * 0.7) * 0.75;
    // Moutons au large quand le vent souffle.
    foam += smoothstep(0.80, 0.93, a + b * 0.16) * smoothstep(0.35, 0.7, lace) * near * 0.35;
    foam = clamp(foam, 0.0, 1.0);
    c = mix(c, vec3(0.97, 0.98, 0.97) * mix(0.24, 1.02, day), foam);
    float alpha = vW.z > 0.0 ? mix(smoothstep(-0.4, 9.0, vS) * 0.72 + 0.12, 1.0, smoothstep(5.0, 30.0, vS)) : 1.0;
    gl_FragColor = vec4(c, max(alpha, foam * 0.92));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`;

/** Valeurs de a vers b, serrées là où steps l'indique : [[borne, nombre de pas], …]. */
const spread = (from, steps) => {
  const out = [from];
  for (const [to, n] of steps) for (let i = 1, a = out.at(-1); i <= n; i++) out.push(a + ((to - a) * i) / n);
  return out;
};

export function createSea() {
  const root = new THREE.Group();
  const xs = spread(-2000, [[-700, 8], [-310, 14], [310, 96], [700, 14], [2000, 8]]), zs = spread(-2000, [[-600, 8], [-177, 18], [78, 6], [128, 56], [300, 26], [700, 12], [2000, 8]]);
  const pos = [], idx = [], W = xs.length;
  zs.forEach((z, j) => xs.forEach((x, i) => {
    pos.push(x, SEA_Y, z);
    const p = j * W + i, inland = zs[j + 1] <= 78 && z >= -177 && x >= -310 && xs[i + 1] <= 310; // rien sous la ville
    if (i < W - 1 && j < zs.length - 1 && !inland) idx.push(p, p + W, p + 1, p + 1, p + W, p + W + 1);
  }));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  const V = () => ({ value: new THREE.Vector3() }), C = (h = 0) => ({ value: new THREE.Color(h) });
  const u = {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), tNoise: { value: null }, time: { value: 0 }, lively: { value: 1 }, day: { value: 1 }, night: { value: 0 }, grey: { value: 0 }, disc: { value: 1 }, moonUp: { value: 0 },
    top: C(), mid: C(), hor: C(), ray: C(), warm: C(), sunDir: V(), moonDir: V(), shallow: C(0x5fc9bd), middle: C(0x1c8fa8), deep: C(0x0d5f8f),
  };
  u.tNoise.value = noiseTexture();
  const water = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERT, fragmentShader: FRAG, transparent: true, fog: true }));
  water.frustumCulled = false;
  root.add(water);

  // Plage : sable sec, sable mouillé, puis fond visible sous l'eau claire.
  const bx = spread(-310, [[310, 124]]), bz = spread(58.6, [[86, 34], [128, 14]]), bp = [], bc = [], bi = [], c = new THREE.Color(), wet = new THREE.Color(0x8f7250), dry = new THREE.Color(0xdab98a), dark = new THREE.Color(0xc09a6a);
  bz.forEach((z, j) => bx.forEach((x, i) => {
    const y = z > 88 ? beachAt(x, 88) - (z - 88) * 0.11 : beachAt(x, z);
    bp.push(x, y, z);
    c.copy(dry).lerp(dark, fbm(x * 0.05, z * 0.11, 3, 8)).lerp(wet, THREE.MathUtils.smoothstep(z + Math.sin(x * 0.045) * 0.9 + Math.sin(x * 0.017 + 1.3) * 1.2, 79.4, 82.6) * 0.8);
    bc.push(c.r, c.g, c.b);
    const p = j * bx.length + i;
    if (i < bx.length - 1 && j < bz.length - 1) bi.push(p, p + bx.length, p + 1, p + 1, p + bx.length, p + bx.length + 1);
  }));
  const bg = new THREE.BufferGeometry();
  bg.setAttribute("position", new THREE.Float32BufferAttribute(bp, 3));
  bg.setAttribute("color", new THREE.Float32BufferAttribute(bc, 3));
  bg.setIndex(bi);
  bg.computeVertexNormals();
  const beach = new THREE.Mesh(bg, grain(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), 1.3));
  beach.receiveShadow = true;
  root.add(beach);
  return {
    root,
    sand: beach.material,
    set(p, sky, { grey, haze }) {
      for (const n of ["top", "mid", "hor", "ray", "warm"]) u[n].value.copy(p[n]);
      for (const n of ["sunDir", "moonDir"]) u[n].value.copy(sky[n].value);
      u.day.value = THREE.MathUtils.clamp(p.sun / 1.6 + (1 - p.city) * 0.3, 0, 1);
      u.night.value = p.city, u.grey.value = grey, u.disc.value = sky.disc.value * (1 - haze), u.moonUp.value = sky.moonUp.value;
      u.lively.value = 1 + grey * 0.7;
    },
    tick: (t) => (u.time.value = t),
  };
}

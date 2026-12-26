// Le ciel : dégradés selon l'heure, soleil, nuages en volume, étoiles et lune à sa vraie phase.
import * as THREE from "three";
import { noiseTexture } from "./noise.js";

const K = THREE.MathUtils, C = (h) => new THREE.Color(h);
// top = zénith, mid = milieu, hor = horizon, warm = lueur côté soleil, lit et dark = nuages, sun et hemi =
// lumières, city = lumières de la ville (0 à 1), star = étoiles.
const KEYS = [
  { h: 0, top: 0x040817, mid: 0x0b1634, hor: 0x1b2c54, warm: 0x000000, lit: 0x3a4a72, dark: 0x0d1530, ray: 0x9fb4ff, sun: 0, hemi: 0.5, city: 1, star: 1 },
  { h: 5, top: 0x081029, mid: 0x18264f, hor: 0x35406c, warm: 0x3a2038, lit: 0x4a5682, dark: 0x141d3c, ray: 0x9fb4ff, sun: 0, hemi: 0.5, city: 1, star: 0.8 },
  { h: 5.9, top: 0x27457f, mid: 0x8088ae, hor: 0xf0a982, warm: 0xff7a3c, lit: 0xffc09a, dark: 0x5d5f88, ray: 0xffa06a, sun: 0.6, hemi: 0.6, city: 0.65, star: 0.08 },
  { h: 6.9, top: 0x3f78bd, mid: 0x9fc0da, hor: 0xffdcae, warm: 0xffb066, lit: 0xffeed6, dark: 0x9aa6bf, ray: 0xffcf9c, sun: 1.7, hemi: 0.68, city: 0.1, star: 0 },
  { h: 8.4, top: 0x2f79cc, mid: 0x86bce8, hor: 0xdcecf4, warm: 0xffe6c0, lit: 0xffffff, dark: 0xb4c4d8, ray: 0xfff0d8, sun: 2.4, hemi: 0.74, city: 0, star: 0 },
  { h: 15.6, top: 0x2f79cc, mid: 0x86bce8, hor: 0xdcecf4, warm: 0xffe6c0, lit: 0xffffff, dark: 0xb4c4d8, ray: 0xfff0d8, sun: 2.4, hemi: 0.74, city: 0, star: 0 },
  { h: 17, top: 0x3a72b4, mid: 0x9bbbd2, hor: 0xffdca6, warm: 0xffb35c, lit: 0xffecd0, dark: 0xa5a5b8, ray: 0xffcb90, sun: 1.95, hemi: 0.68, city: 0.12, star: 0 },
  { h: 18, top: 0x34508e, mid: 0xb490a4, hor: 0xffac62, warm: 0xff7a2e, lit: 0xffb27c, dark: 0x75688c, ray: 0xff9a58, sun: 1.2, hemi: 0.64, city: 0.5, star: 0 },
  { h: 18.7, top: 0x243468, mid: 0x7a5e8e, hor: 0xf2805a, warm: 0xff5a34, lit: 0xf07c62, dark: 0x4c4674, ray: 0xff8050, sun: 0.45, hemi: 0.6, city: 0.85, star: 0.06 },
  { h: 19.4, top: 0x0f1a40, mid: 0x2d3566, hor: 0x82587c, warm: 0x9c3c4a, lit: 0x7c5a80, dark: 0x252b54, ray: 0x9fb4ff, sun: 0, hemi: 0.58, city: 1, star: 0.45 },
  { h: 20.4, top: 0x040817, mid: 0x0b1634, hor: 0x1b2c54, warm: 0x000000, lit: 0x3a4a72, dark: 0x0d1530, ray: 0x9fb4ff, sun: 0, hemi: 0.5, city: 1, star: 1 },
  { h: 24, top: 0x040817, mid: 0x0b1634, hor: 0x1b2c54, warm: 0x000000, lit: 0x3a4a72, dark: 0x0d1530, ray: 0x9fb4ff, sun: 0, hemi: 0.5, city: 1, star: 1 },
];
const COLORS = ["top", "mid", "hor", "warm", "lit", "dark", "ray"], VALUES = ["sun", "hemi", "city", "star"];

/** Couleurs et lumières à une heure donnée. */
export function paletteAt(hour) {
  const h = ((hour % 24) + 24) % 24;
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1].h <= h) i++;
  const a = KEYS[i], b = KEYS[i + 1], k = K.clamp((h - a.h) / (b.h - a.h), 0, 1), out = {};
  for (const n of COLORS) out[n] = C(a[n]).lerp(C(b[n]), k);
  for (const n of VALUES) out[n] = K.lerp(a[n], b[n], k);
  return out;
}

/**
 * Direction du soleil : il se lève à droite, éclaire la façade à midi et se couche derrière les
 * montagnes, à gauche. La nuit, la lumière vient de la lune.
 */
export function sunAt(hour, out = new THREE.Vector3()) {
  const day = K.clamp((hour - 6) / 12.6, -0.04, 1.03), turn = K.lerp(-0.42, 3.86, day);
  return out.set(Math.cos(turn), Math.max(0.045, Math.sin(K.clamp(day, 0, 1) * Math.PI) * 1.15), Math.sin(turn)).normalize();
}
/** Direction de la lune dans la nuit : elle glisse lentement de droite à gauche au-dessus des montagnes. */
export function moonAt(hour, out = new THREE.Vector3()) {
  const k = K.clamp(((hour < 12 ? hour + 24 : hour) - 18) / 12, 0, 1);
  return out.set(K.lerp(0.42, -0.3, k), 0.27 + Math.sin(k * Math.PI) * 0.12, -1).normalize();
}
const SYNODIC = 29.530588;
/** Âge de la lune en jours (0 = nouvelle lune), sans calendrier. */
export const moonAge = (date = new Date()) => (((date / 864e5 - 10962.76) % SYNODIC) + SYNODIC) % SYNODIC;

const VERT = "varying vec3 vDir; void main() { vDir = position; gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww; }"; // au fond : rien n'est derrière lui
const FRAG = /* glsl */ `
  varying vec3 vDir; uniform sampler2D tNoise; uniform float time, cover, star, disc, moonUp, far; uniform int steps;
  uniform vec3 top, mid, hor, warm, lit, dark, ray, sunDir, moonDir, phase;
  float hash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  // Matière des nuages à une hauteur donnée (0 = base plate, 1 = sommet bourgeonnant). gx, gy = étendue
  // d'un point d'écran dans l'image du bruit (voir plus bas).
  float puff(vec2 p, float k, vec2 gx, vec2 gy) {
    vec2 w = vec2(time * 0.0009, time * 0.0002);
    float n = textureGrad(tNoise, p * 0.115 + w, gx * 0.115, gy * 0.115).r * 0.66 + textureGrad(tNoise, p * 0.31 + w * 1.7, gx * 0.31, gy * 0.31).r * 0.26 + textureGrad(tNoise, p * 0.62 - w, gx * 0.62, gy * 0.62).g * 0.15;
    float edge = 0.86 - cover * 0.56 + k * k * 0.15;
    return smoothstep(edge, edge + 0.075, n);
  }
  void main() {
    vec3 d = normalize(vDir); float h = max(d.y, 0.0);
    vec3 c = mix(hor, mid, smoothstep(0.0, 0.2, h)); c = mix(c, top, smoothstep(0.08, 0.78, h));
    float s = max(dot(d, sunDir), 0.0), side = max(dot(normalize(d.xz + 1e-5), normalize(sunDir.xz + 1e-5)), 0.0);
    // Lueur basse du côté du soleil, puis halo et disque.
    c += warm * (exp(-h * 7.0) * (0.12 + side * side * 0.42) + pow(s, 9.0) * 0.34) * (1.0 - star);
    c += ray * (pow(s, 90.0) * 0.4 + smoothstep(0.99935, 0.9997, s) * 7.0) * disc;
    if (star > 0.01 && d.y > 0.0) {
      vec3 p = d * 150.0, g = floor(p), f = fract(p) - 0.5; float r = hash(g);
      vec3 o = (vec3(hash(g + 7.1), hash(g + 3.7), hash(g + 9.3)) - 0.5) * 0.6;
      float tw = 0.75 + 0.25 * sin(time * (1.0 + r * 3.0) + r * 60.0);
      c += mix(vec3(0.72, 0.82, 1.0), vec3(1.0, 0.9, 0.74), hash(g + 1.3)) * smoothstep(0.17, 0.02, length(f - o)) * step(0.952, r) * (0.35 + 1.5 * fract(r * 517.0)) * tw * star * smoothstep(0.02, 0.2, d.y);
      // Voie lactée, à peine visible.
      float band = exp(-pow(dot(d, normalize(vec3(0.5, 0.42, 0.75))) * 4.2, 2.0));
      c += vec3(0.10, 0.12, 0.2) * band * texture2D(tNoise, d.xy * 1.4 + 0.2).r * star * 0.55;
    }
    if (moonUp > 0.01) {
      vec3 mx = normalize(cross(vec3(0.0, 1.0, 0.0), -moonDir)), my = cross(-moonDir, mx);
      vec2 q = vec2(dot(d, mx), dot(d, my)) / 0.036; float r2 = dot(q, q), ahead = step(0.0, dot(d, moonDir));
      float full = 0.5 - 0.5 * phase.z;
      if (r2 < 1.0 && ahead > 0.5) {
        vec3 n = vec3(q, sqrt(1.0 - r2)); float day = smoothstep(-0.06, 0.16, dot(n, phase));
        float sea = texture2D(tNoise, q * 0.16 + 0.31).r, rim = smoothstep(1.0, 0.93, r2);
        vec3 face = mix(vec3(1.0, 0.96, 0.86), vec3(0.70, 0.70, 0.72), smoothstep(0.42, 0.72, sea)) * 1.25;
        c = mix(c, face * day + c + vec3(0.025, 0.03, 0.045), rim * moonUp * max(day, 0.55));
      }
      c += vec3(0.55, 0.62, 0.8) * (exp(-max(sqrt(r2) - 1.0, 0.0) * 0.55) * 0.10 + exp(-sqrt(r2) * 0.12) * 0.07) * moonUp * (0.15 + full * 0.85) * ahead;
    }
    // Nuages traversés pas à pas : base sombre, sommet éclairé, bord lumineux face au soleil. D'une étape à
    // l'autre, le motif glisse un peu : on le lit étiré juste d'autant, et les étapes se fondent. Un départ
    // au hasard, plus simple, laissait une trame dans le ciel.
    vec4 sum = vec4(0.0);
    vec2 above = d.xz / (h + 0.07), gx = dFdx(above), gy = dFdy(above), slide = above * (0.44 / float(steps));
    if (dot(gx, gx) > dot(gy, gy)) { vec2 g = gx; gx = gy; gy = g; }
    if (dot(slide, slide) > dot(gy, gy)) gy = slide;
    if (cover > 0.02 && d.y > 0.0) {
      vec2 toSun = normalize(sunDir.xz + 1e-5) * (0.16 + 0.2 * (1.0 - sunDir.y));
      for (int i = 0; i < 12; i++) {
        if (i >= steps || sum.a > 0.97) break;
        float k = (float(i) + 0.5) / float(steps); vec2 p = above * (1.0 + k * 0.3);
        float m = puff(p, k, gx, gy); if (m < 0.01) continue;
        float shade = puff(p + toSun, k, gx, gy), l = clamp(0.24 + k * 0.62 - shade * 0.36 + (1.0 - m) * 0.32, 0.0, 1.0);
        float a = min(m * (3.4 / float(steps)), 1.0) * (1.0 - sum.a);
        sum += vec4(mix(dark, lit, l) * a, a);
      }
    }
    vec3 cloud = sum.rgb + ray * pow(s, 24.0) * (sum.a * (1.0 - sum.a)) * 1.6 * disc;
    c = mix(c, cloud / max(sum.a, 1e-3), sum.a * smoothstep(0.03, 0.2, d.y) * 0.96);
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export function createSky() {
  const u = Object.fromEntries(COLORS.map((n) => [n, { value: new THREE.Color() }]));
  Object.assign(u, {
    tNoise: { value: noiseTexture() }, time: { value: 0 }, cover: { value: 0.5 }, star: { value: 0 }, disc: { value: 1 }, moonUp: { value: 0 }, steps: { value: 8 },
    sunDir: { value: new THREE.Vector3(0, 1, 0) }, moonDir: { value: new THREE.Vector3(0, 0.3, -1) }, phase: { value: new THREE.Vector3(0, 0, 1) },
  });
  const material = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: u, vertexShader: VERT, fragmentShader: FRAG.replace(", far;", ";") });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1900, 48, 24), material);
  mesh.frustumCulled = false;
  material.userData.last = true; // dessiné après tout ce qui le cache (voir order.js)
  const reflect = new THREE.Scene();
  reflect.add(new THREE.Mesh(mesh.geometry, material));
  return {
    mesh,
    uniforms: u,
    set(p, { dir, hour, cover, grey }) {
      for (const n of COLORS) u[n].value.copy(p[n]);
      u.star.value = p.star * (1 - grey);
      u.cover.value = cover;
      u.disc.value = p.sun > 0.02 ? Math.max(0, 1 - grey * 1.25) : 0;
      u.sunDir.value.copy(dir);
      moonAt(hour, u.moonDir.value);
      u.moonUp.value = K.smoothstep(p.city, 0.55, 1) * (1 - grey * 0.9);
    },
    /** age = jours depuis la nouvelle lune : le croissant grandit à droite, puis décroît à gauche. */
    setMoon(age) {
      const a = (age / SYNODIC) * Math.PI * 2, tilt = 0.55;
      u.phase.value.set(Math.sin(a) * Math.cos(tilt), -Math.abs(Math.sin(a)) * Math.sin(tilt), -Math.cos(a)).normalize();
    },
    setDetail: (d) => (u.steps.value = [4, 8, 12][d]),
    /** Image du ciel, pour les reflets des voitures. */
    reflection(pmrem) {
      return pmrem.fromScene(reflect, 0, 1, 4000);
    },
    tick(t, camera) {
      u.time.value = t;
      if (camera) mesh.position.set(camera.position.x, 0, camera.position.z);
    },
  };
}

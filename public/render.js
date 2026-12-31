// Chaîne d'affichage : trois niveaux de qualité, ombres qui suivent le regard, creux assombris
// (occlusion), halo des lumières et couleurs finales. La scène n'est dessinée qu'une fois par image :
// l'occlusion se déduit de la profondeur, sans redessiner le décor.
import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { createLadder } from "./ladder.js";
import { useOrder } from "./order.js";
import { createShadows } from "./shadows.js";
import { setLens } from "./tiers.js";
import { keep, kept } from "./kept.js";

/**
 * compact = couleurs sur quatre octets par point au lieu de huit (voir COMPACT) ; ratio = finesse maximale ; shadow = côté de la carte d'ombres ; every = une ombre toutes les n images
 * quand la vue bouge ; fps = images par seconde selon l'usage (voir pace.js) ; lean = rue vide et
 * ombres mobiles moins souvent refaites.
 */
export const LEVELS = {
  eco: { label: "Très légère", compact: true, ratio: 1, samples: 2, post: false, shadow: 1024, every: 4, lean: true, detail: 0, fps: { active: 30, calm: 15, away: 5, asleep: 1 } },
  legere: { label: "Légère", compact: true, ratio: 1, post: false, shadow: 2048, every: 3, detail: 0, fps: { active: 60, calm: 20, away: 10, asleep: 4 } },
  belle: { label: "Belle", compact: true, ratio: 1.5, post: true, shadow: 3072, every: 2, detail: 1, adapt: true, fps: { active: 60, calm: 20, away: 12, asleep: 5 } },
  maximale: { label: "Maximale", ratio: 2, post: true, shadow: 4096, every: 1, detail: 2, fps: { active: 240, calm: 60, away: 30, asleep: 15 } },
};
// L'image de travail et les halos gardent des lumières plus vives que l'écran, mais jamais de transparence : trois
// nombres à virgule de 11, 11 et 10 bits suffisent. La carte graphique lit et écrit deux fois moins.
const COMPACT = { format: THREE.RGBFormat, internalFormat: "R11F_G11F_B10F" }, FULL = { format: THREE.RGBAFormat, internalFormat: null };
const KEY = "painel-qualidade";
/** Réglage enregistré ; « alta » et « leve » sont les noms d'avant. */
export const levelOf = (v) => (LEVELS[v] ? v : v === "leve" ? "legere" : "belle");
export const savedLevel = () => levelOf(kept(KEY));

const VERT = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
const pass = (uniforms, fragmentShader, extra = {}) => {
  const u = Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }]));
  return new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, ...extra }));
};
const target = (type = THREE.HalfFloatType, filter = THREE.LinearFilter, format = THREE.RGBAFormat) =>
  new THREE.WebGLRenderTarget(4, 4, { type, format, minFilter: filter, magFilter: filter, depthBuffer: false, generateMipmaps: false });

const DEPTH = /* glsl */ `
  uniform sampler2D tDepth; uniform vec2 px; uniform vec4 proj; uniform vec2 range;
  float viewZ(vec2 uv) { float d = texture2D(tDepth, uv).x; return (range.x * range.y) / ((range.y - range.x) * d - range.y); }
  // Au centre du point lu : sinon un sol vu de biais se couvre de bandes sombres.
  vec3 viewAt(vec2 uv) { uv = (floor(uv / px) + 0.5) * px; float z = viewZ(uv); return vec3((uv * 2.0 - 1.0) * proj.xy * -z, z); }`;

// Occlusion ambiante : douze points en spirale autour de chaque pixel.
const AO = /* glsl */ `
  varying vec2 vUv; uniform float radius; uniform float power; ${DEPTH}
  void main() {
    vec3 P = viewAt(vUv);
    if (-P.z > 420.0) { gl_FragColor = vec4(1.0, -P.z, 0.0, 1.0); return; }
    vec3 r = viewAt(vUv + vec2(px.x, 0.0)) - P, l = P - viewAt(vUv - vec2(px.x, 0.0));
    vec3 u = viewAt(vUv + vec2(0.0, px.y)) - P, d = P - viewAt(vUv - vec2(0.0, px.y));
    vec3 N = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d));
    // Plus on est loin, plus la zone observée est grande : l'effet garde la même force à l'écran.
    float R = radius * (1.0 + min(-P.z, 260.0) * 0.012), size = R / (-P.z * proj.y) * 0.5;
    float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853, sum = 0.0;
    for (int i = 0; i < 12; i++) {
      float k = (float(i) + 0.5) / 12.0, a = turn + k * 15.0796;
      vec3 v = viewAt(vUv + vec2(cos(a) * proj.y / proj.x, sin(a)) * k * size) - P;
      float vv = dot(v, v), f = max(R * R - vv, 0.0) / (R * R);
      sum += f * f * f * max((dot(v, N) - 0.012 * -P.z * 0.08 - 0.01) / (sqrt(vv) + 0.02), 0.0);
    }
    float ao = clamp(1.0 - sum * power / 12.0, 0.0, 1.0);
    gl_FragColor = vec4(mix(ao, 1.0, smoothstep(260.0, 420.0, -P.z)), -P.z, 0.0, 1.0);
  }`;
// Adoucit l'occlusion sans déborder d'un objet sur l'autre.
const BLUR = /* glsl */ `
  varying vec2 vUv; uniform sampler2D tMap; uniform vec2 dir;
  void main() {
    vec2 c = texture2D(tMap, vUv).xy; float s = c.x * 0.2, w = 0.2;
    for (int i = -3; i <= 3; i++) {
      if (i == 0) continue;
      vec2 t = texture2D(tMap, vUv + dir * float(i)).xy;
      float k = 0.16 * max(0.0, 1.0 - abs(t.y - c.y) / (0.25 + c.y * 0.02));
      s += t.x * k; w += k;
    }
    gl_FragColor = vec4(s / w, c.y, 0.0, 1.0);
  }`;
// Halo : on ne garde que ce qui brille, on réduit, puis on ré-agrandit en ajoutant.
const DOWN = /* glsl */ `
  varying vec2 vUv; uniform sampler2D tMap; uniform vec2 px; uniform float first;
  vec3 at(float x, float y) { return min(texture2D(tMap, vUv + px * vec2(x, y)).rgb, vec3(24.0)); }
  void main() {
    vec3 c = at(0.0, 0.0) * 0.25 + (at(-1.0, -1.0) + at(1.0, -1.0) + at(-1.0, 1.0) + at(1.0, 1.0)) * 0.125
      + (at(-2.0, 0.0) + at(2.0, 0.0) + at(0.0, -2.0) + at(0.0, 2.0)) * 0.0625;
    if (first > 0.5) { float l = max(c.r, max(c.g, c.b)), k = clamp(l - 0.72, 0.0, 0.56); c *= max(k * k / 1.12, l - 1.0) / max(l, 1e-4); }
    gl_FragColor = vec4(c, 1.0);
  }`;
const UP = /* glsl */ `
  varying vec2 vUv; uniform sampler2D tMap; uniform vec2 px; uniform float k;
  void main() {
    vec3 c = texture2D(tMap, vUv).rgb * 4.0;
    for (int i = -1; i <= 1; i += 2) { c += texture2D(tMap, vUv + px * vec2(float(i), 0.0)).rgb * 2.0 + texture2D(tMap, vUv + px * vec2(0.0, float(i))).rgb * 2.0;
      for (int j = -1; j <= 1; j += 2) c += texture2D(tMap, vUv + px * vec2(float(i), float(j))).rgb; }
    gl_FragColor = vec4(c / 16.0 * k, 1.0);
  }`;
// Effet maquette : flou d'objectif devant et derrière le point regardé. Alpha = force du flou.
const LENS = /* glsl */ `
  varying vec2 vUv; uniform sampler2D tMap; uniform float focus; uniform float reach; uniform float toy; uniform vec2 step1; ${DEPTH}
  float ring(vec2 uv) { float z = -viewZ(uv); return clamp((abs(z - focus) / mix(focus, z, 0.35) - 0.13) * 1.7, 0.0, 1.0); }
  void main() {
    float mine = ring(vUv), wide = max(mine, 0.25), turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853, z0 = -viewZ(vUv);
    vec4 sum = vec4(min(texture2D(tMap, vUv).rgb, vec3(6.0)), 1.0); float force = mine;
    for (int i = 0; i < 22; i++) {
      float k = sqrt((float(i) + 0.5) / 22.0), a = turn + float(i) * 2.39996; vec2 uv = vUv + vec2(cos(a), sin(a)) * k * reach * step1;
      // Un point net ne déborde pas sur le flou ; un premier plan flou, si.
      float c = ring(uv), near = step(-viewZ(uv), z0 - 0.02 * z0), w = smoothstep(k - 0.25, k + 0.05, mix(min(c, wide), c, near)) + 0.0001;
      sum += vec4(min(texture2D(tMap, uv).rgb, vec3(6.0)), 1.0) * w, force = max(force, c * near * w * 0.8);
    }
    gl_FragColor = vec4(sum.rgb / sum.a, force * toy);
  }`;
const FINAL = /* glsl */ `
  varying vec2 vUv; uniform sampler2D tMap; uniform sampler2D tAO; uniform sampler2D tGlow; uniform float glow; uniform float shade; uniform float toy; uniform sampler2D tLens; uniform vec3 warm; uniform float toneMappingExposure;
  #define saturate(a) clamp(a, 0.0, 1.0)
  vec3 RRTFit(vec3 v) { return (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081); }
  vec3 film(vec3 c) {
    const mat3 I = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
    const mat3 O = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
    return saturate(O * RRTFit(I * (c * toneMappingExposure / 0.6)));
  }
  void main() {
    vec3 c = texture2D(tMap, vUv).rgb;
    if (toy > 0.0) { vec4 soft = texture2D(tLens, vUv); c = mix(c, soft.rgb, smoothstep(0.02, 0.28, soft.a)); }
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722)), ao = mix(1.0, texture2D(tAO, vUv).x, shade);
    // Les creux prennent une teinte chaude plutôt que grise ; ce qui brille n'est pas assombri.
    c *= mix(mix(warm, vec3(1.0), ao) * mix(ao, 1.0, 0.12), vec3(1.0), smoothstep(0.9, 1.8, l));
    c = film(c + texture2D(tGlow, vUv).rgb * glow);
    c = mix(c * 12.92, 1.055 * pow(c, vec3(0.41666)) - 0.055, step(0.0031308, c));
    c = mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, 1.0 + toy * 0.14); // couleurs de jouet
    vec2 v = vUv - 0.5; c *= 1.0 - dot(v, v) * 0.14;
    // Un grain invisible évite les bandes dans les dégradés du ciel.
    gl_FragColor = vec4(c + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0, 1.0);
  }`;

const GLOWS = 5;

/**
 * Dessine la scène. render(focus, dist, glow) : focus = point regardé, dist = distance de la caméra,
 * glow = force du halo. sun = lumière principale, dont sun.userData.dir donne la direction.
 */
export function createRender(renderer, scene, camera, sun, world) {
  let level = savedLevel(), Q = LEVELS[level], w = 0, h = 0, scale = 1, frame = 0; // scale : finesse gardée par « Belle »
  const depth = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
  const main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, depthTexture: depth, generateMipmaps: false });
  const ao = [0, 1].map(() => target(THREE.HalfFloatType, THREE.LinearFilter, THREE.RGFormat));
  const glows = Array.from({ length: GLOWS }, () => target());
  const lens = { tDepth: depth, px: new THREE.Vector2(), proj: new THREE.Vector4(), range: new THREE.Vector2() };
  const aoPass = pass({ ...lens, radius: 1.1, power: 2.6 }, AO), blur = pass({ tMap: null, dir: new THREE.Vector2() }, BLUR);
  const down = pass({ tMap: null, px: new THREE.Vector2(), first: 0 }, DOWN), up = pass({ tMap: null, px: new THREE.Vector2(), k: 1 }, UP, { blending: THREE.AdditiveBlending });
  const lens2 = target(), lensPass = pass({ ...lens, tMap: main.texture, focus: 20, reach: 9, toy: 0, step1: new THREE.Vector2() }, LENS); // effet maquette
  let toy = 0, toyTo = 0;
  const final = pass({ tMap: main.texture, tAO: ao[0].texture, tGlow: glows[0].texture, glow: 0.2, shade: 1, toy: 0, tLens: lens2.texture, warm: new THREE.Color(0.32, 0.25, 0.2), toneMappingExposure: 1 }, FINAL);
  const U = (p) => p.material.uniforms;
  const draw = (p, to) => (renderer.setRenderTarget(to), p.render(renderer));

  const shadows = createShadows(renderer, sun, world);
  useOrder(renderer);
  function size() {
    const ratio = Math.min(devicePixelRatio, Q.ratio) * (Q.adapt ? scale : 1);
    renderer.setPixelRatio(Math.min(devicePixelRatio, Q.ratio));
    if (!w) return;
    renderer.setSize(w, h);
    if (main.samples !== (Q.samples ?? 4)) main.dispose(), (main.samples = Q.samples ?? 4);
    const colors = Q.compact && renderer.extensions.has("EXT_color_buffer_float") ? COMPACT : FULL;
    if (main.texture.format !== colors.format) for (const t of [main, ...glows]) t.dispose(), Object.assign(t.texture, colors);
    const W = Math.max(4, Math.round(w * ratio)), H = Math.max(4, Math.round(h * ratio));
    main.resolveDepthBuffer = Q.post; // seuls les creux et l'effet maquette relisent la profondeur
    main.setSize(W, H), setLens(H);
    if (Q.post) {
      for (const t of ao) t.setSize(Math.ceil(W / 2), Math.ceil(H / 2));
      glows.forEach((t, i) => t.setSize(Math.max(2, W >> (i + 1)), Math.max(2, H >> (i + 1))));
      lens2.setSize(toyTo ? Math.ceil(W / 2) : 4, toyTo ? Math.ceil(H / 2) : 4); // la mémoire n'est prise que s'il sert
    } else for (const t of [...ao, ...glows, lens2]) t.setSize(4, 4);
  }

  // Ombres : la zone éclairée suit le regard, par crans, pour rester fine de près et couvrir tout de loin.
  const right = new THREE.Vector3(), high = new THREE.Vector3(), centre = new THREE.Vector3(), UP3 = new THREE.Vector3(0, 1, 0);
  let span = 0, aimed = "";
  const GRID = 64; // la zone avance par pas de 64 points d'ombre : un petit mouvement ne redessine pas tout
  function aim(focus, dist) {
    const dir = sun.userData.dir;
    if (!dir) return;
    const want = THREE.MathUtils.clamp(dist * 0.95, 26, 170), step = 26 * 1.3 ** Math.ceil(Math.log(want / 26) / Math.log(1.3) - 0.01);
    const cam = sun.shadow.camera;
    if (step !== span) {
      span = step;
      Object.assign(cam, { left: -span, right: span, top: span, bottom: -span, near: 1, far: 620 });
      cam.updateProjectionMatrix();
      sun.shadow.normalBias = span / 1400;
    }
    // Déplacée d'un nombre entier de points d'ombre : les bords ne scintillent pas quand on bouge.
    centre.lerpVectors(focus, camera.position, 0.18).setY(Math.min(focus.y, 30));
    right.crossVectors(UP3, dir).normalize();
    high.crossVectors(dir, right);
    const px = ((span * 2) / sun.shadow.mapSize.x) * GRID, a = centre.dot(right), b = centre.dot(high), i = Math.round(a / px), j = Math.round(b / px);
    centre.addScaledVector(right, i * px - a).addScaledVector(high, j * px - b);
    // Dans l'axe du soleil aussi, sinon la profondeur change à chaque mouvement.
    const c = centre.dot(dir), k = Math.round(c / 8);
    centre.addScaledVector(dir, k * 8 - c);
    sun.target.position.copy(centre);
    sun.position.copy(centre).addScaledVector(dir, 310);
    sun.updateMatrixWorld(), sun.target.updateMatrixWorld();
    aimed = `${span}|${i}|${j}|${k}|${dir.x}|${dir.y}|${dir.z}`;
  }

  // « Belle » s'adapte à la machine, marche par marche (voir ladder.js) : finesse, ombres, puis décor.
  const ladder = createLadder();
  let since = 0, count = 0, rest = 1, onEase = null; // rest : mesures ignorées après un changement
  function adapt(now, free) {
    if (!Q.adapt) return;
    if (!free) return void (since = count = 0); // cadence ralentie exprès : la mesure ne dirait rien
    if (!since) return void (since = now);
    if (++count < 90 && !(count >= 12 && now - since > 2200)) return;
    const ms = (now - since) / count;
    since = now, count = 0;
    if (ms > 400 || rest-- > 0) return; // onglet resté en arrière-plan, ou réglage tout juste changé
    rest = 0;
    if (ladder.measure(ms, free)) (rest = count = since = 0), ease();
  }
  /** Applique les marches descendues. */
  function ease() {
    const before = scale, side = ladder.on("ombres") ? Math.min(2048, Q.shadow) : Q.shadow;
    scale = 1 - (ladder.on("finesse") ? 0.18 : 0) - (ladder.on("finesse+") ? 0.17 : 0);
    if (scale !== before) size();
    if (sun.shadow.mapSize.x !== side) shade(side);
    onEase?.({ passants: ladder.on("passants"), herbe: ladder.on("herbe") });
  }
  /** Taille des cartes d'ombres : les anciennes sont libérées. */
  function shade(side) {
    sun.shadow.mapSize.set(side, side);
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
    shadows.forget();
    frame = 0; // les ombres sont refaites tout de suite
  }

  /** free = durée visée d'une image à pleine cadence, ou 0 quand la cadence est ralentie exprès. */
  function render(focus, dist, glow = 0.2, free = 1000 / 60) {
    adapt(performance.now(), free);
    // Vue immobile : les ombres suivent chaque image. Vue qui bouge vite : une image sur « every » suffit.
    if (frame++ % (ladder.on("ombres") ? Q.every * 2 : Q.every) === 0 || !(free || Q.lean)) {
      aim(focus, dist);
      shadows.refresh(aimed);
    }
    renderer.setRenderTarget(main);
    renderer.render(scene, camera);
    toy = Q.post ? toy + (toyTo - toy) * 0.12 : 0;
    if (toy < 0.01 && !toyTo) toy = 0;
    if (Q.post) polish();
    if (toy) miniature(dist);
    U(final).toy.value = toy;
    U(final).shade.value = Q.post ? 1 : 0;
    U(final).glow.value = Q.post ? glow : 0;
    U(final).toneMappingExposure.value = renderer.toneMappingExposure;
    draw(final, null);
  }
  /** Flou léger devant et derrière le point regardé : le bureau ressemble à une miniature. */
  function miniature(dist) {
    const u = U(lensPass);
    u.focus.value = dist, u.toy.value = toy, u.reach.value = main.height * 0.0115;
    u.step1.value.set(1 / main.width, 1 / main.height);
    draw(lensPass, lens2);
  }
  /** Creux assombris et halo des lumières. */
  function polish() {
    const P = camera.projectionMatrix.elements, u = U(aoPass);
    u.px.value.set(1 / main.width, 1 / main.height);
    u.proj.value.set(1 / P[0], 1 / P[5], 0, 0);
    u.range.value.set(camera.near, camera.far);
    draw(aoPass, ao[0]);
    U(blur).tMap.value = ao[0].texture, U(blur).dir.value.set(1 / ao[0].width, 0), draw(blur, ao[1]);
    U(blur).tMap.value = ao[1].texture, U(blur).dir.value.set(0, 1 / ao[0].height), draw(blur, ao[0]);
    glows.forEach((t, i) => {
      const from = i ? glows[i - 1] : main;
      U(down).tMap.value = from.texture, U(down).px.value.set(1 / from.width, 1 / from.height), U(down).first.value = i ? 0 : 1;
      draw(down, t);
    });
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    for (let i = GLOWS - 1; i > 0; i--) (U(up).tMap.value = glows[i].texture), U(up).px.value.set(1 / glows[i].width, 1 / glows[i].height), draw(up, glows[i - 1]);
    renderer.autoClear = auto;
  }

  function setLevel(name) {
    level = levelOf(name);
    Q = LEVELS[level];
    ladder.reset(), (rest = 2), (since = count = 0), (scale = 1);
    size(), shade(Q.shadow);
    onEase?.({ passants: false, herbe: false });
  }
  setLevel(level);
  return {
    render,
    /** Effet maquette (Belle et Maximale). */
    set toy(on) {
      if (Boolean(toyTo) !== Boolean(on)) (toyTo = on ? 1 : 0), on && size();
    },
    resize: (a, b) => ((w = a), (h = b), size()),
    setLevel(name) {
      setLevel(name);
      keep(KEY, level);
    },
    get level() {
      return level;
    },
    /** 0, 1 ou 2 : ce que le décor peut se permettre (herbe, laine…). */
    get detail() {
      return Q.detail;
    },
    get scale() {
      return scale;
    },
    /** Marches descendues par « Belle » sur cette machine (voir ladder.js). */
    get eased() {
      return ladder.list;
    },
    /** f({ passants, herbe }) : ce que le décor doit alléger pour tenir la cadence. */
    set onEase(f) {
      onEase = f;
    },
    /** Mode très léger : ni passants, ni véhicules, ni oiseaux. */
    get lean() {
      return Boolean(Q.lean);
    },
    /** Images par seconde visées, selon l'usage. */
    get fps() {
      return Q.fps;
    },
  };
}

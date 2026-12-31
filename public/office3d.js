// Cena 3D do escritório: prédio com fachada, rua e jardim; por dentro, uma
// sala de trabalho por máquina (mesas em ilhas por squad), a copa para quem
// está ocioso, a sala de pendências para os bloqueados e a sala dos
// desligados. Só quem está trabalhando senta na cadeira da própria mesa; os
// avatares andam de um lugar a outro quando o estado muda.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { createRio } from "./rio.js";
import { SHORE } from "./sea.js";
import { SQUARE } from "./street.js";
import { createRender } from "./render.js";
import { keep, kept } from "./kept.js";
import { createLoop, DOZE_KEY, dozeMs } from "./pace.js";
import { createGang, createTwins } from "./gang.js";
import { tidy } from "./reflections.js";
import { createWorld } from "./world.js";
import * as cozy from "./cozy.js";
import { createLabels } from "./labels.js";
import { createRoomLight, roomLight } from "./roomlight.js";
import { FLOOR_MATTER, matter, setMatter } from "./matter.js";
import { placeTags, remeasure } from "./tags.js";
import { face } from "./faces.js";
import { FAR, createNavigation } from "./navigate.js";
import { LOCALE, TZ } from "./locale.js";
import { activeWork, workAttrs, workSummary, workTitle } from "./work.js";
import { animate, buildPerson, hueOf } from "./avatar.js";
import { icon } from "./icons.js";
import { HIDDEN_LAYER, bake, reach, release } from "./batch.js";
import { assignPrayer, buildPrayerRoom, dome, domeTiles, doorArch, dressOf, fountain, isMuslim, lanternPost, prayerPlan, setMuslim, teaTray } from "./muslim.js";
import { minaret, setMosqueLevel } from "./mosque.js";
import { PAVEMENT, forecourt, roofing, solar } from "./forecourt.js";
import { drawPlain, floorStyle, gallery, olive, partition, salonRug, wallStyle } from "./decor.js";
import { interior, setInterior } from "./interior.js";
import { banquette, hangingLantern, teaCounter, woodFrame } from "./salon.js";
import { loading as modelsLoading, makeRobot } from "./models.js";
import { BASIN_HALF, TABLE_HALF, TAPS, ablutionBasin, bigLantern, feastTable, garland, garlandPole } from "./feast.js";
import { createCats, stroll } from "./cats.js";
import { createDelights } from "./delights.js";
import { single } from "./plants.js";
import { createFollow } from "./follow.js";
import { chatterOn, createChatter } from "./chatter.js";
import { toolOf } from "./trade.js";
import { createMe, readMe, saveMe } from "./me.js";
import { SKIES } from "./weather.js";
import { createRain } from "./rain.js";
import { createVisits, phrase } from "./visits.js";
import { drawGlance, lasting, tooSmall } from "./glance.js";
import { drawMural } from "./mural.js";
import { drawVerse } from "./verse.js";
import { drawVeil } from "./photo-draw.js";
import { muralOf } from "./mural-data.js";
import { seatCircle } from "./circle.js";
import { createOutside } from "./outside.js";
import { setFacade as keepFacade } from "./facade-prefs.js";
import { createRites } from "./rites.js";
import { SOLE, waiting } from "./poses.js";
import { dayAt } from "./beds.js";
import { quranCorner, verseWall } from "./quran.js";
import { BED_DX, BED_DZ, BENCH_DZ, DORM_MAX, SEAT_DX, SET, SIDE_N, lanePath, plan, rowAt, workedToday } from "./floorplan.js";

// Logo oficial para os letreiros (carrega junto com os modelos).
const LOGO = new Image();
const logoLoaded = new Promise((ok) => {
  LOGO.onload = ok;
  LOGO.onerror = ok;
});
LOGO.src = "/brand/logo.svg";

const WALL_H = 5.2;
const WALK_SPEED = 5;

const ELEV = 26; // o escritório é a cobertura de uma torre na orla
const ROBOT_CLIP = { desk: "Sitting", meet: "Sitting", sofa: "Sitting", sleep: "Death", meeting: "No", chat: "Idle" };

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...extra });
const glass = () =>
  new THREE.MeshStandardMaterial({ color: isMuslim() ? 0xe9efd8 : 0xdbe8e4, transparent: true, opacity: isMuslim() ? 0.13 : 0.17, roughness: 0.1, metalness: 0.1, depthWrite: false });

function box(w, h, d, material, { cast = true } = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.castShadow = cast;
  m.receiveShadow = true;
  return m;
}
function at(obj, x, y, z) {
  obj.position.set(x, y, z);
  return obj;
}
const roomLabels = []; // étiquettes des salles
const counters = []; // elementos com data-zone / data-room das etiquetas atuais
function label(html, className, x, y, z) {
  const el = document.createElement("div");
  el.className = className;
  el.innerHTML = html;
  counters.push(...el.querySelectorAll("[data-zone], [data-room], [data-room-names]"));
  const o = new CSS2DObject(el);
  o.position.set(x, y, z);
  o.userData.isLabel = true;
  return o;
}
function taskLabel(agent) {
  const w = agent.work?.[0];
  if (w?.issue) return `${w.issue.identifier} · ${w.issue.title}`;
  return w?.label ?? "";
}

// ---------------- Mobília ----------------

/** Uma bancada: tampo contínuo, divisória central, estrutura e luminária linear (mobilier rond : voir cozy.js). */
function buildBench(len) {
  const TOP = 0.97, g = cozy.workTable(len, TOP + 0.025, { felt: tones().felt, wood: tones().wood, lamp: isMuslim() ? 0xb98c45 : cozy.CREAM });
  // Plantinhas nas pontas da divisória.
  for (const [x, k] of [[-len / 2 + 0.36, 1], [len / 2 - 0.36, 2]]) g.add(at(cozy.pottedPlant(0.27, k, tones().pots[k]), x, TOP + 0.02, 0));
  return g;
}

/** Um lugar da bancada: monitor (tela viva), teclado, caneca e cadeira. Origem = meio do tampo deste lado. */
function buildSeat() {
  const g = new THREE.Group();
  const TOP = 1.0;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 160;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const screenMat = mat(0x0b0d12, { emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0, roughness: 0.2 });
  const mugs = tones().mugs;
  g.add(cozy.deskKit(TOP - 0.005, { shell: tones().shell, keys: tones().felt, mug: Math.random() < 0.5 ? mugs[Math.floor(Math.random() * mugs.length)] : null }));
  g.add(at(new THREE.Mesh(new THREE.PlaneGeometry(0.94, 0.54), screenMat), 0, 1.495, -0.276));
  g.add(at(seatChair(), 0, -0.1, 1 + CHAIR.back));
  return { g, screenMat, canvas, tex };
}

/** Tela do monitor: issue em andamento e "código" rolando. */
function drawScreen(d, agent) {
  const x = d.canvas.getContext("2d");
  const ink = inks();
  x.fillStyle = ink.bg;
  x.fillRect(0, 0, 256, 160);
  x.fillStyle = ink.time;
  x.font = "bold 26px ui-monospace, monospace";
  const w = agent.work?.[0];
  const n = activeWork(agent).length;
  x.fillText(`${w?.issue?.identifier ?? (w?.label?.startsWith("Chat") ? "Chat" : "En cours")}${n > 1 ? `  ×${n}` : ""}`, 12, 34);
  const colors = ink.code;
  let seed = hueOf(agent.id) * 1000;
  for (let i = 0; i < 8; i++) {
    seed = (seed * 9301 + 49297) % 233280;
    x.fillStyle = colors[i % colors.length];
    x.fillRect(12 + (i % 3) * 14, 52 + i * 13, 40 + (seed / 233280) * 170, 6);
  }
  d.tex.needsUpdate = true;
}

// Sièges à la taille des personnages (jambes courtes) : top = dessus du coussin, back = distance
// entre le milieu du meuble et le bassin, pour que les genoux dépassent du bord.
const CHAIR = { top: 0.555, back: 0.07 }, SOFA = { top: 0.435, back: 0.2 }, PUFF = { top: 0.344, back: 0.1 };
/** Chaise de bureau tournée vers -z, dessus du siège à CHAIR.top. */
function seatChair(rot = 0) {
  const g = cozy.deskChair(CHAIR.top, 0.165, tones().chair); // roulettes posées sur le sol de la salle
  g.rotation.y = rot;
  return g;
}
/** Pouf avec son dossier moelleux, tourné vers +z. */
function beanbag() {
  const g = new THREE.Group(), m = mat(tones().puff, { roughness: 0.95 });
  const part = (r, sx, sy, sz, y, z) => {
    const o = at(new THREE.Mesh(new THREE.SphereGeometry(r, 18, 12), m), 0, y, z);
    o.scale.set(sx, sy, sz);
    o.castShadow = o.receiveShadow = true;
    g.add(o);
  };
  part(0.62, 1, 0.33, 1, PUFF.top - 0.2, 0);
  part(0.5, 1.05, 0.86, 0.5, 0.5, -0.42);
  return g;
}

/** Canapé tourné vers +z, assise à SOFA.top. cloth = tissu, pillows = petits coussins des deux bouts. */
const sofa = (cloth, w = 3, pillows = tones().pillows) => cozy.couch(w, SOFA.top, { cloth, pillows });

const texCache = new Map();
/** Textura desenhada em canvas, repetida (cache por nome). */
function floorTex(kind, rx, rz) {
  const key = `${kind}:${rx}:${rz}`;
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const x = c.getContext("2d");
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  if (drawPlain(kind, x)) {
    // sols unis du mode muslim (decor.js)
  } else if (kind === "wood") {
    for (let i = 0; i < 8; i++) {
      const tone = 150 + rnd() * 40;
      x.fillStyle = `rgb(${tone + 40},${tone - 10},${tone - 60})`;
      x.fillRect(0, i * 32, 256, 32);
      x.fillStyle = "rgba(60,30,10,.35)";
      x.fillRect(0, i * 32, 256, 2);
      x.fillRect(((i * 97) % 256), i * 32, 2, 32);
      for (let k = 0; k < 6; k++) {
        x.fillStyle = "rgba(90,50,20,.12)";
        x.fillRect(rnd() * 256, i * 32 + 4 + rnd() * 24, 30 + rnd() * 60, 1.5);
      }
    }
  } else if (kind === "teak") {
    // Deque de teca: tábuas longas e quentes com juntas escuras.
    for (let i = 0; i < 8; i++) {
      const tone = 120 + rnd() * 30;
      x.fillStyle = `rgb(${tone + 70},${tone + 8},${tone - 50})`;
      x.fillRect(0, i * 32, 256, 32);
      x.fillStyle = "rgba(40,18,6,.55)";
      x.fillRect(0, i * 32, 256, 3);
      x.fillRect(((i * 113) % 256), i * 32, 3, 32);
      for (let k = 0; k < 8; k++) {
        x.fillStyle = "rgba(70,30,10,.16)";
        x.fillRect(rnd() * 256, i * 32 + 5 + rnd() * 22, 40 + rnd() * 70, 1.5);
      }
    }
  } else if (kind === "marble") {
    x.fillStyle = "#f3f1ec";
    x.fillRect(0, 0, 256, 256);
    x.strokeStyle = "rgba(150,145,140,.35)";
    for (let k = 0; k < 7; k++) {
      x.lineWidth = 0.6 + rnd() * 1.4;
      x.beginPath();
      let px = rnd() * 256, py = rnd() * 256;
      x.moveTo(px, py);
      for (let j = 0; j < 6; j++) x.lineTo((px += (rnd() - 0.3) * 60), (py += (rnd() - 0.5) * 50));
      x.stroke();
    }
    x.fillStyle = "rgba(200,195,188,.6)";
    x.fillRect(0, 127, 256, 2);
    x.fillRect(127, 0, 2, 256);
  } else if (kind === "stone") {
    // Placas de pedra clara do terraço.
    x.fillStyle = "#d9d3c7";
    x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2; i++)
      for (let j = 0; j < 4; j++) {
        const v = 214 + rnd() * 18;
        x.fillStyle = `rgb(${v},${v - 6},${v - 16})`;
        x.fillRect(i * 128 + 2, j * 64 + 2, 124, 60);
      }
  } else if (kind === "tile") {
    x.fillStyle = "#ece7dd";
    x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) {
        const v = 228 + rnd() * 14;
        x.fillStyle = `rgb(${v},${v - 4},${v - 12})`;
        x.fillRect(i * 64 + 1, j * 64 + 1, 62, 62);
      }
  } else if (kind === "grass") {
    x.fillStyle = "#86a86a";
    x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 5200; i++) {
      const v = rnd();
      x.fillStyle = v < 0.5 ? "rgba(70,104,52,.35)" : "rgba(170,196,130,.3)";
      x.fillRect(rnd() * 256, rnd() * 256, 1.5, 4);
    }
  } else {
    // carpete: cor base + pontilhado
    const base = { gray: [112, 114, 110], slate: [108, 118, 113], moss: [84, 98, 86], clay: [142, 88, 68] }[kind] ?? [90, 90, 90];
    x.fillStyle = `rgb(${base.join(",")})`;
    x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) {
      const d = (rnd() - 0.5) * 26;
      x.fillStyle = `rgb(${base.map((v) => Math.max(0, Math.min(255, v + d))).join(",")})`;
      x.fillRect(rnd() * 256, rnd() * 256, 2, 2);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, rz);
  t.anisotropy = 8;
  texCache.set(key, t);
  return t;
}
/** Sol d'une salle : son image, et le relief de sa matière (voir matter.js). */
function floorMat(kind, w, d, scale = 4) {
  const m = new THREE.MeshStandardMaterial({ map: floorTex(kind, Math.max(1, Math.round(w / scale)), Math.max(1, Math.round(d / scale))), roughness: kind === "tile" || kind === "marble" ? 0.4 : kind === "stone" ? 0.7 : 0.85 });
  return FLOOR_MATTER[kind] ? matter(m, FLOOR_MATTER[kind]) : m;
}

/** Couleurs du bâtiment : graphite et pierre d'ordinaire, vert profond et sable en mode muslim. */
const tones = () => (isMuslim()
  ? { wood: wallStyle().wood, chair: { cloth: 0x5f8a6b, frame: 0xefe2c6 }, shell: 0xf3ead7, mugs: [0x3f6a52, 0xd9b25a, 0xb0683f], pots: [0xe9d8b8, 0xc49468, 0x5f8a6b], mullion: 0x4d4636, felt: 0x5f7d62, lounge: 0xb9a67c, puff: 0xb99a6b, runner: null, trim: wallStyle().trim, desk: wallStyle().desk, rug: floorStyle().rug, rugEdge: 0xe9dcbc, confRug: floorStyle().rug, confEdge: 0xe9dcbc, pot: floorStyle().pot }
  : { wood: cozy.WOOD, chair: { cloth: 0x7f9c8a, frame: 0xf4ecdd }, shell: cozy.CREAM, mugs: [0xd98c6a, 0xe2b45e, 0x8fb3c4, 0x7f9c8a, 0xd9a0a0], pots: [cozy.CREAM, 0xd59a78, 0xa9bfae], pillows: [0xf0e6d2, 0xe2b45e], trim: 0x33383a, desk: 0x6d8a78, rug: 0x75897d, rugEdge: 0xd9cfba, confRug: 0x9b7355, confEdge: 0xdccdb3, runner: 0xb5ad9d, mullion: 0x33383a, felt: 0x5e7d6c, pot: 0xe9e5dc, lounge: 0xc6b89f, puff: 0x7a7468, sofas: [0xc9876a, 0x7f9c8a] });
/** Couleurs des écrans, des panneaux et de l'enseigne. */
const inks = () => (isMuslim()
  ? { bg: "#1b4132", text: "#fbf6ea", head: "#f1e3bf", dim: "#c0ccb2", time: "#e6cb8f", warn: "#f0b27e", alert: "rgba(217,120,64,.24)", soon: "rgba(230,203,143,.18)", row: "rgba(251,246,234,.07)", code: ["#e6cb8f", "#a9c79a", "#f1e3bf", "#d49a63", "#c0ccb2"] }
  : { bg: "#232927", text: "#ffffff", head: "#f0efe9", dim: "#b3bab5", time: "#a6d3ae", warn: "#f2b48c", alert: "rgba(214,112,70,.26)", soon: "rgba(166,211,174,.18)", row: "rgba(255,255,255,.06)", code: ["#a6d3ae", "#e2c48a", "#d8dcd8", "#d79a7b", "#b3bab5"] });

/** Petit arbre rond en bac. */
function pottedTree(k = 1) {
  const g = new THREE.Group(), crown = single(isMuslim() ? "olive" : "tree", 6);
  g.add(cozy.treeBox(1.35 * k, 0.8 * k, tones().pot));
  crown.scale.setScalar(k * (isMuslim() ? 0.78 : 0.5)), g.add(at(crown, 0, 0.8 * k, 0));
  return g;
}
/** Banc de jardin, assise face au patio. */
function gardenBench() {
  return cozy.gardenBench(tones().wood);
}

/**
 * Temas do cenário. "premium" (padrão) segue a referência: deque de teca na copa,
 * ardósia escura nas áreas de trabalho, mármore na recepção e muito verde.
 * "classico" é o visual original; "minimal" esconde a cidade (mais leve).
 */
export const THEMES = {
  premium: { label: "Toit-terrasse", deck: "stone", work: "slate", workOff: "slate", copa: "teak", reception: "marble", conf: "teak", pend: "clay", off: "slate", dorm: "moss", lush: true, city: true },
  classico: { label: "Front de mer", deck: "tile", work: "moss", workOff: "gray", copa: "wood", reception: "tile", conf: "wood", pend: "clay", off: "slate", dorm: "moss", lush: false, city: true },
  minimal: { label: "Sans décor", deck: "tile", work: "slate", workOff: "slate", copa: "wood", reception: "marble", conf: "wood", pend: "clay", off: "slate", dorm: "moss", lush: false, city: false },
};
let THEME = THEMES.premium;
/** Thème choisi ; en mode muslim, les sols viennent de l'aménagement. */
const themeOf = (name) => (isMuslim() ? { ...THEMES[name], ...floorStyle().floors, lush: false } : THEMES[name]);

/** Abat-jour des lampadaires : éteint le jour, allumé le soir (comme les fenêtres de la ville). */
const lampGlow = new THREE.MeshStandardMaterial({ color: 0xfff1d6, emissive: 0xffc47c, emissiveIntensity: 0, roughness: 0.9, side: THREE.DoubleSide });
let planted = 0; // chaque plante suivante change de feuillage et de pot
/** Plante en pot. Mode muslim : rien, quelques oliviers suffisent. */
function plant(scale = 1) {
  if (isMuslim()) return new THREE.Group();
  const i = planted++;
  return cozy.pottedPlant(scale, [0, 1, 2, 1, 0, 2, 2][i % 7], tones().pots[(i * 5) % 3]);
}

/** Arbre du parc. */
function tree() {
  const g = single("tree", 2);
  g.scale.setScalar(0.8);
  return g;
}

/** Un seul sol pour tout l'étage : la dalle monte à hauteur des salles, et aucun bord ne se voit. */
const oneFloor = () => isMuslim() && THEME.work === THEME.deck;
/** Sol d'une salle, posé sur la dalle (rien à poser si c'est le même). */
function slab(r, kind, scale) {
  if (oneFloor() && kind === THEME.deck) return new THREE.Group();
  return at(box(r.w, 0.06, r.d, floorMat(kind, r.w, r.d, scale), { cast: false }), r.w / 2, oneFloor() ? 0.14 : 0.13, r.d / 2);
}
/** Séparations d'une salle : verre d'ordinaire, choix de l'aménagement en mode muslim. door = largeur de la porte (0 : devant ouvert). */
function roomWalls(g, { w, d }, door = 0) {
  const glazing = glass(), side = (len, across, x, z, front) =>
    g.add(isMuslim() ? at(partition(across ? 0.08 : len, across ? len : 0.08, front), x, 0.1, z) : at(box(across ? 0.08 : len, 2.4, across ? len : 0.08, glazing, { cast: false }), x, 1.3, z));
  side(w, false, w / 2, 0);
  side(d, true, 0, d / 2);
  side(d, true, w, d / 2);
  if (!door) return;
  const half = (w - door) / 2;
  side(half, false, half / 2, d, true);
  side(half, false, w - half / 2, d, true);
  if (isMuslim()) g.add(at(doorArch(wallStyle().arch), w / 2, 0.1, d));
}

function lamp() {
  const g = new THREE.Group();
  g.add(at(box(0.15, 4, 0.15, mat(0x37474f)), 0, 2, 0));
  g.add(at(box(1, 0.12, 0.3, mat(0x37474f)), -0.4, 4, 0));
  g.add(at(box(0.5, 0.1, 0.3, mat(0xfff3c4, { emissive: 0xfff3c4, emissiveIntensity: 0.6 })), -0.7, 3.92, 0));
  return g;
}

function signTexture(lines) {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 256;
  const x = c.getContext("2d");
  const ink = inks();
  x.fillStyle = ink.bg;
  x.fillRect(0, 0, 1024, 256);
  let left = 0;
  if (LOGO.complete && LOGO.naturalWidth) {
    x.drawImage(LOGO, 24, 24, 208, 208);
    left = 232;
  }
  const cx = left + (1024 - left) / 2;
  x.fillStyle = ink.text;
  x.textAlign = "center";
  x.font = `bold ${lines[0].length > 14 ? 92 : 116}px system-ui, sans-serif`;
  x.fillText(lines[0], cx, 135, 1024 - left - 40);
  x.font = "46px system-ui, sans-serif";
  x.fillStyle = ink.head;
  x.fillText(lines[1], cx, 212, 1024 - left - 40);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------------- Avatares ----------------

const HIT_BOX = new THREE.BoxGeometry(0.95, 1.2, 1.9);
let RING = null; // anneau d'état au sol, le même pour tous les agents
function buildAvatar(agent) {
  const muslim = isMuslim() ? dressOf(agent) : null;
  const av = buildPerson(agent, muslim);
  const g = new THREE.Group();
  const tagEl = document.createElement("div");
  tagEl.className = "tag";
  tagEl.dataset.id = agent.id;
  tagEl.innerHTML = `<div class="tag-text"></div><span class="pin" title="${esc(agent.name)}"></span>`; // le texte, et le portrait dessous
  const tag = new CSS2DObject(tagEl);
  tag.center.set(0.5, 1); // posée au-dessus de la tête, sans cacher le visage
  tag.userData.isLabel = true;
  g.add(tag);
  g.userData.agentId = agent.id;
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xcdb98f, transparent: true, opacity: 0.55, depthWrite: false });
  const ring = new THREE.Mesh((RING ??= new THREE.RingGeometry(0.45, 0.6, 32)), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.02 - SOLE;
  g.add(ring);
  g.userData.ring = ring;
  // Padrão: pessoas. Robôs só se escolhidos no seletor "Avatar" (o modo muslim usa sempre pessoas).
  const hue = new THREE.Color().setHSL(hueOf(agent.name), 0.55, 0.55);
  const robot = !muslim && localStorage.getItem("painel-avatar") === "robo" ? makeRobot(agent.look?.outfit === "flamengo" ? new THREE.Color(0xc8102e) : hue) : null;
  if (robot) {
    g.add(robot.scene);
    robot.play("Idle", 0);
  } else g.add(av.person, av.skin);
  // Zone cliquable invisible sur tout le tapis : prosterné, le corps n'est plus sous l'étiquette.
  const hit = new THREE.Mesh(HIT_BOX, ringMat);
  hit.position.set(0, 0.6, -0.3);
  hit.layers.disableAll();
  g.add(hit);
  return Object.assign(av, { g, hit, tag, tagEl, textEl: tagEl.firstChild, robot, pos: new THREE.Vector3(), path: [], spot: null, placed: false });
}

/**
 * Balão de quem trabalha. Uma coisa só: nome + PC + issue. Mais de uma ao mesmo
 * tempo: "×3" junto do nome e a lista do que é cada uma.
 */
function workBubble(a) {
  const sum = workSummary(a);
  const active = activeWork(a);
  const one = active[0];
  const multi = sum.n > 1 || sum.queued;
  const list = multi
    ? `<span class="wl">${active.slice(0, 3).map((w) => `<i ${workAttrs(w, a.id, esc)}>${esc(workTitle(w))}</i>`).join("")}${active.length > 3 ? `<i>+${active.length - 3} autres</i>` : ""}</span>`
    : one
      ? `<span class="wl one"><i ${workAttrs(one, a.id, esc)}>${one.issue ? `${esc(one.issue.project ? `${one.issue.project} · ` : "")}${esc(one.issue.title)}` : esc(workTitle(one))}</i>${one.now ? `<i class="now">${esc(one.now)}</i>` : ""}</span>`
      : "";
  return `<div class="bubble" title="${esc(todayHint(a))}"><b><i class="dot working"></i><span>${esc(a.name)}</span>${sum.n > 1 ? `<span class="mult" title="${sum.n} exécutions en même temps">×${sum.n}</span>` : ""}</b>${list}</div>`;
}

/** Bilan du jour, montré en passant la souris sur le nom. */
function todayHint(a) {
  const t = a.today;
  const parts = [a.name, a.machine];
  if (t?.runs) parts.push(`${t.runs} exécution${t.runs > 1 ? "s" : ""} aujourd’hui${t.failed ? `, ${t.failed} en échec` : ""}`);
  if (a.review) parts.push(`${a.review} en revue`);
  if (a.state === "blocked") parts.push(`${a.blocked.length} ticket${a.blocked.length > 1 ? "s" : ""} bloqué${a.blocked.length > 1 ? "s" : ""}`);
  return parts.join(" · ");
}

// ---------------- Cena ----------------

const UNIFIED = "Bureau unique";
const ANNEX_GAP = 26; // distância entre a torre e a Central de Agendamentos
const POD = 4.6; // espaço de cada quiosque de tarefa agendada

export function createOffice(host, { onWork = () => {}, onSelect, onSelectSchedule = () => {}, onSpot = () => {}, onBoard = () => {}, onMural = () => {}, onVerse = () => {}, onBed = () => {}, onConf = () => {}, onPlace = () => {}, onRite = () => {}, onVisit = () => {}, onFollow = () => {}, onCat = () => {}, onSurprise = () => {}, onDoze = () => {}, onLost = () => {} }, { rites: given = null } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: false, depth: false, stencil: false }) /* la scène est lissée dans sa propre image (voir render.js) */;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap; // bords adoucis (voir sun.shadow.radius)
  host.appendChild(renderer.domElement);
  const css = createLabels();
  Object.assign(css.domElement.style, { position: "absolute", inset: "0", pointerEvents: "none" });
  host.appendChild(css.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 4000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI / 2.08;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const hemi = new THREE.HemisphereLight(isMuslim() ? 0xfbf3e2 : 0xf0f3f2, 0x6b7a5a, 1.2);
  const ambient = new THREE.AmbientLight(0xfff1dc, 0.2);
  scene.add(hemi, ambient);
  const sun = new THREE.DirectionalLight(0xfff4e0, 1.7);
  sun.castShadow = true;
  sun.shadow.bias = -0.0005;
  sun.shadow.radius = 2.2;
  scene.add(sun, sun.target);
  const rites = given ?? createRites(); // heures de prière et temps forts (mode muslim)
  let rite = isMuslim() ? rites.state() : null; // l'instant présent, relu à chaque image
  let riteSig = "";
  let themeName = THEMES[localStorage.getItem("painel-tema")] ? localStorage.getItem("painel-tema") : "premium";
  THEME = themeOf(themeName);
  const rio = createRio(scene, { hemi, sun, ambient, shown: THEME.city, onReady: settled });
  rio.cityMats.push([lampGlow, 1.1]);
  const glowing = createRoomLight(); // soleil des baies et lampes du soir (voir roomlight.js)
  const glowLevel = () => (glowing.setLevel(view.level === "eco" ? 0 : view.level === "legere" ? 1 : 2), setMatter(view.detail > 0));
  // Reflexos realistas no vidro e no metal (mapa de ambiente).
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = tidy(renderer, pmrem, pmrem.fromScene(new RoomEnvironment(), 0.04)).texture;
  scene.environmentIntensity = 0.45;
  let skyStamp = null, skyMap = null;
  const world = createWorld(scene, sun), rings = createGang(scene, { fade: true }); // positions, étiquettes et tri des ombres (voir world.js)
  const view = createRender(renderer, scene, camera, sun, world); // qualité, ombres, halo (voir render.js)
  setMosqueLevel(view.level);
  rio.setDetail(view.detail, view.lean), (view.onEase = rio.setEase);
  glowLevel();
  host.dataset.theme = themeName;
  if (isMuslim()) rio.setWorld("islam"), rio.setClock(rites.hour);
  if (!THEME.city) scene.background = new THREE.Color(isMuslim() ? 0xe6dcc6 : 0xdfe3e0);

  let site = null; // andar do escritório do primeiro prédio (compatibilidade)
  let tower = null; // torre e térreo do primeiro prédio
  let sites = []; // um por prédio: { key, name, p, ox, oz, group, tower }
  let campus = { mode: "sede", key: null, groupBy: "machine" }; // sede | bairro | um
  let bounds = { x0: -40, x1: 40, z0: -30, z1: 30 };
  let focusKey = null; // prédio em foco na vista "Escritório" do bairro
  let boards = [];
  const verses = []; // cadres du verset du jour, un par salle de prière
  let mural = null; // le tableau de l'espace de travail (voir mural.js)
  let confBoards = []; // telões das salas de reunião // painéis de tarefas agendadas (recepção e área de trabalho)
  let schedules = [];
  let fountains = []; // fontaines animées (mode muslim)
  const mosqueSeats = new Map(); // agent → tapis dans la cour de la grande mosquée
  const cats = createCats();
  scene.add(cats.root);
  const matOf = new Map(); // agent → tapis de prière (stable entre deux lectures)
  const prayerRooms = new Map(); // bâtiment → plan de sa salle de prière
  let switching = false; // changement de mode : setMuslim relit tout lui-même, une seule fois
  /** Le décor vient de finir (voir rio.js) : reflets des voitures, chats dehors, places à la mosquée. */
  function settled() {
    for (const m of rio.shiny) m.envMap = skyMap?.texture ?? null;
    if (switching) return;
    if (sites.length) placeCats();
    if (data && isMuslim()) update(data);
    onPlace();
  }
  /** Montre une salle : on la cadre d'en haut, ou on se place devant sa porte si l'on est à pied. */
  function showRoom(s, r) {
    if (!s || !r) return;
    mode = "interior";
    applyMode();
    const x = s.ox - s.p.W / 2 + r.x, z = s.oz - s.p.D / 2 + r.z;
    if (nav.walking) {
      const eyeY = ELEV + 0.1 + nav.eye;
      if (r.seats) return fly(new THREE.Vector3(x + r.w / 2 + 1, eyeY - 0.7, z + r.d * 0.3), new THREE.Vector3(x + r.w / 2 - 2.4, eyeY, z + r.d - 1.1));
      return fly(new THREE.Vector3(x + r.w / 2, eyeY - 0.5, z + r.d * 0.4), new THREE.Vector3(x + r.w / 2 + (r.prayer ? r.w * 0.28 : 0), eyeY, z + r.d + 1.6));
    }
    if (r.seats?.length) {
      // Les postes : on cadre les agents assis plutôt que toute la salle.
      const used = r.seats.filter((st) => st.owner), list = used.length ? used : r.seats;
      const xs = list.map((st) => st.pos.x), zs = list.map((st) => st.pos.z);
      const mid = (Math.min(...xs) + Math.max(...xs)) / 2, half = Math.max(5.5, (Math.max(...xs) - Math.min(...xs)) / 2 + 1.8); // jamais trop près
      const v = frame(mid - half, mid + half, Math.min(...zs) - 2.4, Math.max(...zs) + 3.4, new THREE.Vector3(0, 0.74, 0.7), 0.92);
      return fly(v.target, v.cam);
    }
    const v = r.prayer ? frame(x, x + r.w, z - 1, z + r.d, new THREE.Vector3(0.42, 0.6, 0.78), 0.9) : frame(x - 1, x + r.w + 1, z - 2, z + r.d + 1, new THREE.Vector3(0, 0.74, 0.7), 0.86);
    fly(v.target, v.cam);
  }
  let drawBeds = null;
  let dormBeds = []; // camas do dormitório: { bed, blanket, head, clock, el, idx }
  let lastDorm = 0;
  let filterSig = null; // filtre en cours, sous forme de texte
  let filterIds = null; // Set de ids visíveis (filtros da barra lateral) ou null = todos
  let unified = false; // true = todos os visíveis num open-space só
  let vis = null; // { agents, machines } que a planta usa
  let annex = null; // Central de Agendamentos: { group, x0, w, d, pods }
  let annexKey = "";
  let reframe = false; // o filtro mudou a planta: reenquadra a câmera
  let layout = null;
  let mode = "facade";
  const avatars = new Map();
  const seatOf = new Map(); // agente → índice da cadeira na bancada (estável entre atualizações)
  const walls = { exterior: [], roof: [] };
  let data = null;
  let selectedId = null;
  /** Bâtiment au-dessus duquel (ou dans lequel) se trouve un point, avec une marge. */
  const siteAt = (x, z, pad = 0) => sites.find((s) => Math.abs(x - s.ox) < s.p.W / 2 + pad && Math.abs(z - s.oz) < s.p.D / 2 + pad);
  const WORLD = { x0: -290, x1: 290, z0: -190, z1: 92 };
  const nav = createNavigation({
    dom: renderer.domElement,
    camera,
    controls,
    limits: WORLD,
    floorAt: (x, z) => (siteAt(x, z, 7) ? ELEV : 1.5),
    stand,
    clear: clearView,
    onMove: (action) => {
      place = null;
      if (/^(up|down|left|right|side)/.test(action ?? "")) follow.stop(); // on a repris la main
      onPlace();
    },
    onWalk: (on) => (host.classList.toggle("walking", on), onPlace()),
  });
  nav.behind = readMe().behind;
  const me = createMe(scene); // ton personnage, quand la caméra est derrière lui (me.js)
  let place = null; // dernier lieu choisi, tant qu'on n'a pas bougé
  const fly = (...a) => (follow.stop(true), nav.fly(...a));
  const follow = createFollow({
    camera, controls, nav,
    of: (id) => avatars.get(id),
    onChange: (state) => {
      host.classList.toggle("eyes", Boolean(state?.eyes));
      for (const [id, av] of avatars) av.tagEl.classList.toggle("followed", id === state?.id);
      onFollow(state);
    },
  });
  // Les agents qui viennent te voir (règles dans visits.js).
  const HOLD_RITES = new Set(["prayer", "tarawih", "khutba"]); // on n'interrompt pas la prière
  let visitsOff = false; // journée revue, réunion filmée : on ne dérange pas
  let replaying = false, pace = 1; // journée revue : pas de prière ni de salutations, et l'on marche plus vite
  let film = null; // réunion filmée : { meeting, speaker }
  let sky = "soleil"; // temps qu'il fait
  const rain = createRain(scene), rainAt = new THREE.Vector3();
  const visits = createVisits({
    canCome: (id) => {
      const av = avatars.get(id);
      return !visitsOff && mode === "interior" && Boolean(av?.spot) && !av.away && !av.spot.far && av.agent?.state !== "offline" && av.spot.kind !== "meet" && !HOLD_RITES.has(rite?.phase) && follow.state?.id !== id;
    },
    changed: () => data && update(data),
  });
  /** Place d'un visiteur : devant toi si tu es à pied, sinon au bord de la terrasse, face à la vue d'ensemble. */
  function visitSpot(v, spot) {
    const s = spot.site, p = s.p, x0 = s.ox - p.W / 2, z0 = s.oz - p.D / 2;
    if (!v.at || v.at.site !== s) {
      const eye = nav.walking && siteAt(nav.body.x, nav.body.z) === s ? nav.body : null;
      const front = p.rows[0], mid = front.cross[1] ?? p.W / 2;
      let x = mid + (v.slot - 1) * 3.4, z = front.lane + 1.5;
      if (eye) {
        const d = camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), (v.slot - 1) * 0.55 || 0.12);
        x = THREE.MathUtils.clamp(eye.x + d.x * 2.6 - x0, 1.4, p.W - 1.4);
        z = THREE.MathUtils.clamp(eye.z + d.z * 2.6 - z0, 1.4, p.D - 1.4);
      }
      v.at = { site: s, x, z, entry: visitEntry(p, x, z, x0, z0) };
    }
    return { kind: "visit", site: s, lobby: spot.lobby, pos: new THREE.Vector3(x0 + v.at.x, ELEV + 0.1, z0 + v.at.z), rot: Math.PI, entry: v.at.entry };
  }
  /** Par où entrer pour arriver là : la porte de la salle, ou l'allée devant la rangée. */
  function visitEntry(p, x, z, x0, z0) {
    const W = (lx, lz) => new THREE.Vector3(x0 + lx, ELEV + 0.1, z0 + lz);
    const r = p.all.find((r) => x > r.x && x < r.x + r.w && z > r.z && z < r.z + r.d);
    if (!r) return [W(x, p.rows[rowAt(p, z - 1)].lane)];
    if (r.prayer && r.spots?.[0]?.path) return [W(...r.spots[0].path[0])];
    const seat = r.seats?.[0]?.entry;
    if (seat) return seat.slice(0, seat.findIndex((e) => e.door) + 1 || 1).map((e) => Object.assign(e.clone(), { door: false }));
    return [W(r.x + r.w / 2, r.z + r.d + 0.8), W(r.x + r.w / 2, r.z + r.d - 0.6)];
  }

  /** Où l'on peut marcher : la terrasse et ses salles là-haut, les rues et la plage en bas. */
  function stand(x, z, y) {
    if (y > ELEV / 2) {
      const s = siteAt(x, z, 2) ?? sites[0];
      if (!s) return null;
      const w = s.p.W / 2 - 1.2, d = s.p.D / 2 - 1.2;
      return { x: THREE.MathUtils.clamp(x, s.ox - w, s.ox + w), z: THREE.MathUtils.clamp(z, s.oz - d, s.oz + d), y: ELEV + 0.1 };
    }
    x = THREE.MathUtils.clamp(x, WORLD.x0, WORLD.x1);
    z = THREE.MathUtils.clamp(z, WORLD.z0, 82);
    if (siteAt(x, z, 1) || !rio.canWalk(x, z)) return null;
    return { x, z, y: rio.groundAt(x, z) };
  }

  /**
   * Vue de derrière : part du trajet entre les yeux du personnage et la caméra avant un mur. On sort d'une salle
   * par devant (la porte), jamais à travers son mur du fond ; ni par les côtés quand ils sont fermés.
   */
  const CLOSED = new Set(["work", "conf", "dorm", "meeting"]);
  function clearView(from, to) {
    const N = 10, s = from.y > ELEV / 2 ? siteAt(from.x, from.z) : null, X = s && s.ox - s.p.W / 2, Z = s && s.oz - s.p.D / 2;
    const roomAt = (x, z) => s.p.all.find((r) => x > r.x && x < r.x + r.w && z > r.z + 0.5 && z < r.z + r.d);
    const home = s && roomAt(from.x - X, from.z - Z), shut = (r) => r.prayer || CLOSED.has(r.kind);
    for (let i = 1; i <= N; i++) {
      const k = i / N, x = from.x + (to.x - from.x) * k, z = from.z + (to.z - from.z) * k;
      let ok;
      if (s) {
        const lx = x - X, lz = z - Z, r = roomAt(lx, lz);
        ok = lx > 0.7 && lx < s.p.W + 5 && lz > 0.7 && lz < s.p.D + 5; // à l'intérieur, la façade et le côté droit ne sont pas affichés
        if (ok && r !== home) ok = (!home || lz > home.z + home.d || (!shut(home) && lz > home.z + 0.5)) && (!r || from.z - Z > r.z + r.d || (!shut(r) && from.z - Z > r.z + 0.5));
      } else ok = !siteAt(x, z, 0.6) && (z > 80 || rio.canWalk(x, z));
      if (!ok) return (i - 1) / N;
    }
    return 1;
  }

  // Façades et enseignes (voir outside.js) : elles changent sans que l'étage soit rebâti.
  const fronts = createOutside({ lights: rio.cityMats, night: () => rio.palette.city, walls, level: () => view.level, muslim: isMuslim, hide: () => discreet, roofAt: ELEV + WALL_H + 0.5, base: ELEV, redraw: () => (applyMode(), loop.wake()) });
  /** Le plan de chaque bâtiment, tel qu'il serait bâti pour ces agents. */
  function plansOf(groups) {
    const dormN = Math.min(DORM_MAX, (data?.schedules ?? []).filter((s) => s.status === "active").length);
    return groups.map((g, i) => ({ g, p: plan(g.vis, { compact: g.compact, dormN: i === 0 ? dormN : 0, confN: meetingsOf(g.vis).length, prayer: isMuslim() ? prayerRooms.get(g.key) : null, rooms: interior().rooms }) }));
  }
  /** Ce qui oblige à rebâtir : la taille, la place et la capacité des salles, et le nom affiché du bâtiment. */
  const shapeOf = ({ g, p }) => [g.key, g.name, g.name && g.vis.agents.length, p.W, p.D, p.all.map((r) => [r.id, r.x, r.z, r.w, r.d, r.benches, r.sets, r.cap, r.n, r.per, r.rows, r.menRows])];
  /** Monta todos os prédios lado a lado (fileiras na orla) e liga cada um ao seu grupo. */
  function buildAll(plans) {
    planted = 0, fronts.clear();
    const gone = sites.flatMap((s) => [s.group, s.tower]);
    for (const g of gone) g.traverse((o) => o.userData.isLabel && o.element.remove());
    scene.remove(...gone);
    sites = [];
    counters.length = roomLabels.length = 0;
    walls.exterior = [];
    walls.roof = [];
    boards = [];
    mural = null;
    for (const v of verses.splice(0)) v.tex.dispose();
    fountains = [];
    confBoards = [];
    dormBeds = [], drawBeds = null;
    // Fileiras: até ~300 de largura; a de trás fica mais para o fundo.
    const GAP = 24, MAXW = plans.length > 1 ? 300 : 1e9;
    const rows = [];
    let row = [], w = 0;
    for (const it of plans) {
      if (row.length && w + it.p.W > MAXW) {
        rows.push(row);
        row = [];
        w = 0;
      }
      row.push(it);
      w += it.p.W + GAP;
    }
    if (row.length) rows.push(row);
    let zFront = 0;
    for (const r of rows) {
      const total = r.reduce((s, it) => s + it.p.W, 0) + GAP * (r.length - 1);
      const depth = Math.max(...r.map((it) => it.p.D));
      let x = -total / 2;
      for (const it of r) {
        it.ox = x + it.p.W / 2;
        it.oz = zFront - depth / 2 + (depth - it.p.D) / 2;
        x += it.p.W + GAP;
      }
      zFront -= depth + 34;
    }
    // La façade reste devant l'avenue : un étage profond s'étend vers l'arrière.
    const shift = rows[0] ? Math.min(21, Math.max(...rows[0].map((it) => it.p.D)) / 2) : 0;
    for (const it of plans) it.oz += shift;
    plans.forEach((it, i) => {
      const before = counters.length;
      buildSite(it.p, { ox: it.ox, oz: it.oz, name: it.g.name, count: new Set(it.g.vis.agents.map((a) => a.id)).size, main: i === 0 });
      for (const el of counters.slice(before)) el.dataset.site = it.g.key;
      site.userData.siteKey = it.g.key;
      // Tout le décor fixe devient quelques blocs ; murs et toit à part, car on les masque.
      for (const part of [...walls.exterior, ...walls.roof]) {
        if (part.userData.live) continue;
        part.visible = true;
        bake(part, { rough: 0.25 });
        part.userData.live = true;
      }
      bake(site, { rough: 0.2 });
      site.traverse((o) => o.isMesh && o.layers.isEnabled(0) && [o.material].flat().forEach(roomLight));
      bake(tower, { rough: 0.25 });
      const s = { key: it.g.key, name: it.g.name ?? "Siège", title: it.g.name, count: new Set(it.g.vis.agents.map((a) => a.id)).size, p: it.p, ox: it.ox, oz: it.oz, group: site, tower };
      sites.push(s), fronts.dress(s);
    });
    layout = sites[0]?.p ?? plan({ agents: [], machines: [] });
    bounds = sites.length
      ? {
          x0: Math.min(...sites.map((s) => s.ox - s.p.W / 2)), x1: Math.max(...sites.map((s) => s.ox + s.p.W / 2)),
          z0: Math.min(...sites.map((s) => s.oz - s.p.D / 2)), z1: Math.max(...sites.map((s) => s.oz + s.p.D / 2)),
        }
      : { x0: -40, x1: 40, z0: -30, z1: 30 };
    if (focusKey && !sites.some((s) => s.key === focusKey)) focusKey = null;
    annexKey = "";
    buildAnnex();
    rio.setMasks([
      ...sites.map((s) => ({ x0: s.ox - s.p.W / 2 - 12, x1: s.ox + s.p.W / 2 + 12, z0: s.oz - s.p.D / 2 - 6, z1: s.oz + s.p.D / 2 + 16 })),
      ...(annex ? [{ x0: annex.x0 - 4, x1: annex.x0 + annex.w + 6, z0: -annex.d / 2 - 6, z1: annex.d / 2 + 16 }] : []),
    ]);
    rio.refresh();
    glowing.setFloors(sites.map((s) => {
      const x0 = s.ox - s.p.W / 2, z0 = s.oz - s.p.D / 2, open = isMuslim() ? { bay: 4.6, gap: 0.55, low: 0.85, high: 4.1 } : { bay: 3.2, gap: 0.12, low: 0.4, high: 4.95 };
      return { x0, z0, x1: x0 + s.p.W, z1: z0 + s.p.D, y: ELEV + 0.16, ...open, lamps: s.p.lamps.map((l) => ({ ...l, x: x0 + l.x, z: z0 + l.z })) };
    }));
    const dry = sites.flatMap((s) => s.p.rows.map((r) => ({ x0: s.ox - s.p.W / 2, x1: s.ox + s.p.W / 2, z0: s.oz - s.p.D / 2 + r.z0, z1: s.oz - s.p.D / 2 + r.z1 })));
    rain.setRooms(dry.length > 20 ? sites.map((s) => ({ x0: s.ox - s.p.W / 2, x1: s.ox + s.p.W / 2, z0: s.oz - s.p.D / 2, z1: s.oz + s.p.D / 2 })) : dry, ELEV + WALL_H);
    placeCats();
    applyMode();
    release(gone, scene);
  }

  /** Un chat par bâtiment, dans les allées ; les autres dehors : promenade, rues, mosquées et pâturage. */
  function placeCats() {
    const homes = sites.map((s) => {
      const p = s.p, x0 = s.ox - p.W / 2, z0 = s.oz - p.D / 2, y = ELEV + (oneFloor() ? 0.17 : 0.12);
      return {
        id: `bureau:${s.key}`, key: `${y}:${p.W.toFixed(1)}:${p.D.toFixed(1)}:${s.ox.toFixed(1)}:${p.rows.map((r) => [r.lane, ...r.cross].map((v) => v.toFixed(1)))}`,
        start: [x0 + p.W / 2 + 3, y, z0 + p.rows[0].lane],
        next(from, rnd) {
          const a = rowAt(p, from.z - z0 - 1), b = Math.floor(rnd() * Math.min(2, p.rows.length)), to = 5 + rnd() * (p.W - 10);
          return lanePath(p, a, from.x - x0, b, to).map(([x, z]) => [x0 + x, y, z0 + z]);
        },
      };
    });
    if (THEME.city && !rio.building) {
      const ground = (x, z) => rio.groundAt(x, z) + 0.03;
      const ok = (x, z) => (z < 38.5 || z > 51.2) && z < 66 && !siteAt(x, z, 1.5) && rio.canWalk(x, z); // jamais sur la route
      const outside = [[-34, 55], [-12, 57.5], [9, 54], [31, 57], [58, 55], [-66, 56], [44, 36], [-48, 35], [72, 30], [-82, 24], [96, 34]];
      if (isMuslim()) {
        const court = rio.jumua, v = (x, z) => court.root.localToWorld(new THREE.Vector3(x, 0, z));
        court.root.updateWorldMatrix(true, false);
        for (const p of [v(14, 24), v(-13, 27), v(4, 47)]) outside.push([p.x, p.z]);
        for (const m of rio.mosques) outside.push([m.x + 2, m.z + 15.5]);
        const g = rio.pasture;
        if (g) outside.push([g.x - 24, g.z + 17]);
        if (rio.souk) for (const z of [-19, 2, 26]) outside.push([rio.souk.x + (z % 3 ? 1.6 : -1.8), rio.souk.z + z]);
      }
      outside.forEach(([x, z], i) => {
        const spot = [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4], [7, 3], [-7, 3]].map(([a, b]) => [x + a, z + b]).find(([a, b]) => ok(a, b));
        if (spot) homes.push({ id: `rue:${i}:${isMuslim()}`, key: spot.join(), start: [spot[0], ground(...spot), spot[1]], next: stroll(spot, 9, ok, ground) });
      });
    }
    cats.setHomes(homes);
  }

  /**
   * Patio entre les deux premières rangées : fontaine (ou grand arbre), arbres en bac et bancs.
   * En mode muslim, il accueille aussi le bassin d'ablutions et, les jours de fête, les tables.
   */
  function patio(p, row, z0) {
    const g = new THREE.Group(), deep = row.gap - 3.2, muslim = isMuslim(), table = muslim ? rite?.table : null, feast = muslim ? rite?.decor : null;
    g.add(at(box(p.W - 9.2, 0.04, deep, floorMat(muslim ? floorStyle().floors.patio : "grass", p.W - 9.2, deep, 3), { cast: false }), p.W / 2, 0.03, 0));
    const pass = p.rows[0].cross[1] ?? -99; // on laisse le passage entre les salles de devant
    const free = (x, r) => Math.abs(x - pass) > r + 1.9 && x > 7 && x < p.W - 7;
    const mid = [0, 5, -5, 8, -8].map((dx) => p.W / 2 + dx).find((x) => free(x, 2.2)) ?? p.W / 2;
    const slots = [];
    for (let i = 1; i < 9; i++) for (const side of [-1, 1]) slots.push({ i, side, x: mid + side * i * 5.2 });
    p.basin = null;
    p.tables = [];
    p.servers = [];
    p.dishes = [];
    if (muslim) {
      const f = at(fountain(), mid, 0.05, 0);
      f.scale.setScalar(1.35);
      fountains.push(f);
      g.add(f);
      // Bassin d'ablutions : là où aucun mur ni tableau de la première rangée ne le cache.
      const wide = BASIN_HALF, hides = (x) => [p.rest, p.rooms[0], p.reception, ...p.confs].filter((r) => r.row === 0).reduce((n, r) => n + Math.max(0, Math.min(x + wide, r.x + r.w) - Math.max(x - wide, r.x)), 0);
      slots.sort((a, b) => Math.round(hides(a.x) - hides(b.x)) || a.i - b.i); // les tables les mieux visibles se remplissent d'abord
      const slot = slots.find((o) => free(o.x, BASIN_HALF + 0.3));
      if (slot) {
        slot.used = true;
        const b = at(ablutionBasin(), slot.x, 0.05, 0);
        g.add(b);
        p.basin = { group: b, x: slot.x, seats: seatsAround(b, slot.x, BASIN_HALF + 0.55, row, z0) };
      }
    } else g.add(at(pottedTree(1.35), mid, 0.05, 0));
    const nearBasin = (x) => p.basin && Math.abs(x - p.basin.x) < BASIN_HALF + 1.1;
    for (const o of slots) {
      if (o.used || !free(o.x, 1.2)) continue;
      if (table && free(o.x, TABLE_HALF + 0.3)) {
        const t = at(feastTable(["ramadan", "couscous"].includes(table) ? table : "aid"), o.x, 0.05, 0), { serve, dish } = t.userData;
        g.add(t);
        p.tables.push(...seatsAround(t, o.x, TABLE_HALF + 0.5, row, z0));
        p.servers.push({ x: o.x + serve.x, z: z0 + serve.z, rot: serve.rot, path: [[o.x + serve.x, row.lane]] });
        if (dish) p.dishes.push(dish);
        continue;
      }
      if (o.i % 2) g.add(at(gardenBench(), o.x, 0.05, 0.2));
      else g.add(at(pottedTree(), o.x, 0.05, 0));
      if (muslim && !feast && !table && free(o.x + o.side * 2.6, 0.4) && !nearBasin(o.x + o.side * 2.6)) g.add(at(lanternPost(o.i), o.x + o.side * 2.6, 0.05, 0)), p.lamps.push({ x: o.x + o.side * 2.6, z: z0, r: 3.4, a: 0.55 });
    }
    if (feast) {
      const kind = feast === "ramadan" ? "ramadan" : "aid", H = 4.3, edge = deep / 2 - 0.12, xs = [];
      for (let x = 7.2; x <= p.W - 7; x += Math.max(6, (p.W - 14.4) / Math.max(1, Math.round((p.W - 14.4) / 8)))) xs.push(x);
      xs.forEach((x, k) => {
        const z = k % 2 ? edge : -edge;
        if (Math.abs(x - pass) > 1) g.add(at(garlandPole(H), x, 0.05, z));
        if (k) g.add(garland([xs[k - 1], H, -z], [x, H, z], kind, 0.8));
      });
      if (kind === "ramadan") for (const side of [-1, 1]) if (free(mid + side * 2.5, 0.5)) g.add(at(bigLantern(side < 0 ? 0 : 1), mid + side * 2.45, 0.05, 1.9));
    }
    return g;
  }
  /** Places autour d'un bassin ou d'une table du patio, avec le chemin pour y aller depuis l'allée. */
  function seatsAround(group, cx, end, row, z0) {
    return group.userData.seats.map(({ x, z, rot, side, sit }, i) => {
      const px = cx + x, pz = z0 + z, turn = cx + (x < 0 ? -end : end), back = z0 + 2.2;
      return { x: px, z: pz, rot, index: i, sit: sit + 0.15, path: side < 0 ? [[px, row.lane]] : [[turn, row.lane], [turn, back], [px, back]] };
    });
  }

  function buildSite(p, { ox = 0, oz = 0, name = null, count = 0, main = true } = {}) {
    site = new THREE.Group();
    site.position.set(ox - p.W / 2, ELEV, oz - p.D / 2);
    site.userData.siteOffset = { ox, oz };
    scene.add(site);
    p.lamps = []; // lampes allumées tous les soirs : { x, z, r, a }
    const add = (o) => (site.add(o), o);
    const here = site;
    /** Étiquette posée devant une salle ; un clic rapproche la vue. */
    const roomLabel = (ic, html, r, cls = "", hint = "") => {
      const l = label(icon(ic) + html, `zone-label ${cls}`, r.w / 2, 0.3, r.d + 0.3);
      roomLabels.push(l);
      l.element.title = hint ? `${hint}. Clique pour t’approcher.` : "S’approcher de cette salle";
      l.element.addEventListener("click", () => showRoom(sites.find((s) => s.group === here), r));
      return l;
    };
    const trim = mat(tones().trim);
    // La tour sous les bureaux : son parvis. Murs, reliefs et enseignes viennent d'outside.js.
    tower = new THREE.Group();
    tower.position.set(ox - p.W / 2, 0, oz - p.D / 2);
    scene.add(tower);
    const reach = PAVEMENT - (oz + p.D / 2); // jusqu'au trottoir, quand il est tout près
    tower.add(forecourt(p.W, p.D, isMuslim(), { depth: Math.abs(reach - 14) < 5 ? reach : undefined }));
    for (const x of [-7.4, 7.4]) tower.add(at(isMuslim() ? olive(1.7) : plant(2.4), p.W / 2 + x, 0.1, p.D + 3.4));

    // Piso da cobertura e paredes-cortina de vidro: vista de 360°.
    add(at(box(p.W + 1, 0.6, p.D + 1, floorMat(THEME.deck, p.W + 1, p.D + 1, 3), { cast: false }), p.W / 2, oneFloor() ? -0.14 : -0.2, p.D / 2));
    if (THEME.lush) {
      // Tema premium: canteiros e palmeiras em vaso por toda a borda do terraço.
      for (let x = 7.5; x < p.W - 4; x += 9) add(at(plant(1.5), x, 0.1, 1.0));
      for (let z = 10.5; z < p.D - 4; z += 9) {
        add(at(plant(1.5), 0.9, 0.1, z));
        add(at(plant(1.5), p.W - 0.9, 0.1, z));
      }
      for (let x = 2; x < p.W - 1; x += 6) add(at(plant(1.3), x, 0.1, p.D - 0.45));
      for (const [x, z] of [[1.3, 1.3], [p.W - 1.3, 1.3], [1.3, p.D - 1.3], [p.W - 1.3, p.D - 1.3]]) add(at(plant(2.6), x, 0.1, z));
    }
    if (isMuslim()) {
      for (const [x, z] of [[2, 2], [p.W - 2, 2], [2, p.D - 2], [p.W - 2, p.D - 2]]) add(at(olive(1.35), x, 0.1, z));
      // Terrasse : lanternes sur pied, et un minaret à chaque angle arrière de la tour.
      const posts = [];
      for (let x = 7, i = 0; x < p.W - 3; x += 9, i++) add(at(lanternPost(i), x, 0.1, p.D - 0.5)), posts.push(x), p.lamps.push({ x, z: p.D - 0.7, r: 3.2, a: 0.55 });
      const feast = rite?.decor;
      if (feast) for (let i = 1; i < posts.length; i++) add(garland([posts[i - 1], 1.85, p.D - 0.5], [posts[i], 1.85, p.D - 0.5], feast === "ramadan" ? "ramadan" : "aid", 0.35));
      for (const x of [-4.6, p.W + 4.6]) tower.add(at(minaret(ELEV + 24, 4.4, rio.cityMats), x, 0, 1.5));
    }
    // Floreiras ao longo do vidro, como num terraço.
    for (let x = 3; x < p.W - 2; x += 9) add(at(plant(2), x, 0.1, 1.1));
    for (let z = 6; z < p.D - 6; z += 9) {
      add(at(plant(1.9), 1.1, 0.1, z));
      add(at(plant(1.9), p.W - 1.1, 0.1, z));
    }
    const curtain = glass();
    curtain.opacity = 0.1;
    const mullion = mat(tones().mullion, { metalness: 0.5, roughness: 0.45 });
    const wall = (x1, z1, x2, z2, facade) => {
      const len = Math.hypot(x2 - x1, z2 - z1);
      const grp = new THREE.Group();
      grp.position.set((x1 + x2) / 2, 0, (z1 + z2) / 2);
      grp.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
      if (isMuslim()) grp.add(gallery(len, WALL_H));
      else {
        grp.add(at(box(len, WALL_H, 0.1, curtain, { cast: false }), 0, WALL_H / 2, 0));
        grp.add(at(box(len + 0.4, 0.45, 0.45, trim), 0, WALL_H, 0));
        grp.add(at(box(len, 0.35, 0.3, mullion), 0, 0.2, 0));
        const n = Math.max(1, Math.round(len / 3.2));
        for (let i = 0; i <= n; i++) grp.add(at(box(0.14, WALL_H, 0.18, mullion, { cast: false }), -len / 2 + (i * len) / n, WALL_H / 2, 0));
      }
      add(grp);
      if (facade) walls.exterior.push(grp);
      return grp;
    };
    wall(0, 0, p.W, 0, false); // fundos: a cidade e as montanhas
    wall(0, 0, 0, p.D, false); // lateral esquerda
    wall(p.W, 0, p.W, p.D, true); // lateral direita
    wall(0, p.D, p.W, p.D, true); // fachada para a praia

    // Cobertura (só na vista da fachada): laje, letreiro e heliponto.
    const roof = new THREE.Group();
    roof.add(at(box(p.W + 1.2, 0.5, p.D + 1.2, roofing(isMuslim())), p.W / 2, WALL_H + 0.25, p.D / 2));
    const padTex = document.createElement("canvas");
    padTex.width = padTex.height = 256;
    const pc = padTex.getContext("2d");
    pc.fillStyle = "#3a4048";
    pc.fillRect(0, 0, 256, 256);
    pc.strokeStyle = "#ffd54f";
    pc.lineWidth = 10;
    pc.beginPath();
    pc.arc(128, 128, 110, 0, Math.PI * 2);
    pc.stroke();
    pc.fillStyle = "#ffffff";
    pc.font = "bold 150px sans-serif";
    pc.textAlign = "center";
    pc.textBaseline = "middle";
    pc.fillText("H", 128, 138);
    const padMap = new THREE.CanvasTexture(padTex);
    padMap.colorSpace = THREE.SRGBColorSpace;
    if (isMuslim()) {
      // La coupole remplace l'héliport.
      const r = Math.min(7.5, p.D * 0.34);
      for (const [x, k] of [[0.5, 1], [0.2, 0.55], [0.8, 0.55]]) {
        roof.add(at(new THREE.Mesh(new THREE.CylinderGeometry(r * k, r * k, 1.6, 32), mat(0xf3ead7)), p.W * x, WALL_H + 1.2, p.D * 0.42), at(dome(r * k, domeTiles()), p.W * x, WALL_H + 1.9, p.D * 0.42));
      }
    } else roof.add(at(new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 0.2, 32), new THREE.MeshStandardMaterial({ map: padMap })), p.W * 0.25, WALL_H + 0.6, p.D * 0.4));
    if (!isMuslim()) {
      for (let i = 0; i < Math.max(2, Math.floor(p.W / 18)); i++) roof.add(at(box(2.2, 1.2, 1.6, mat(0xc7ccd1)), p.W * 0.55 + i * 8, WALL_H + 1, 5));
      if (p.W > 40 && p.D > 26) roof.add(solar(p.W * 0.56, p.W - 6, 11, WALL_H + 0.5));
    }
    add(roof);
    walls.roof.push(roof);

    // Allées devant les portes, et patio au milieu de l'étage.
    for (const [i, r] of p.rows.entries()) {
      if (i && tones().runner) add(at(box(p.W - 2.4, 0.03, 2, mat(tones().runner, { roughness: 1 }), { cast: false }), p.W / 2, 0.13, r.lane));
      if (i === 1) {
        const z = r.lane + (r.gap - 1.9) / 2 + 0.4;
        add(at(patio(p, r, z), 0, 0.1, z));
        if (p.basin) {
          const l = label(icon("droplets") + "Ablutions", "zone-label", p.basin.x, 1.9, z);
          roomLabels.push(l);
          l.element.title = "Les agents s’y lavent avant la prière. Clique pour t’approcher.";
          l.element.addEventListener("click", () => goTo("ablutions"));
          add(l);
        }
      }
    }

    // Salas de trabalho, uma por máquina.
    for (const r of p.rooms) {
      const g = new THREE.Group();
      g.position.set(r.x, 0, r.z);
      add(g);
      const on = r.machine.online;
      g.add(slab(r, on ? THEME.work : THEME.workOff));
      if (THEME.lush) g.add(at(plant(1.6), r.w - 0.8, 0.1, r.d - 0.8), at(plant(1.6), 0.8, 0.1, r.d - 0.8));
      g.add(at(plant(1.1), 0.7, 0.1, 0.7), at(plant(1.1), r.w - 0.7, 0.1, 0.7));
      roomWalls(g, r, 2.2);
      g.add(roomLabel("laptop", `Au travail <b data-zone="working">0</b>`, r, "work"));
      // Tableau mural au fond, face aux tables : objectifs, blocages, tickets en cours.
      if (main) {
        mural = makeBoard(10.5, 4.5);
        mural.mesh.userData.isBoard = false;
        mural.mesh.userData.isMural = true;
        g.add(at(mural.mesh, r.w / 2, 2.85, 0.35));
      }
      // Tapete sob as bancadas e lugares numerados na ordem em que são ocupados:
      // primeiro o lado de lá (de frente para a câmera), depois o de cá.
      r.seats = [];
      const wx = (x) => ox - p.W / 2 + r.x + x;
      const wz = (z) => oz - p.D / 2 + r.z + z;
      for (let b = 0; b < r.benches; b++) {
        const line = Math.floor(b / r.cols), lines = Math.ceil(r.benches / r.cols);
        const bx = r.w / 2 + ((b % r.cols) - (r.cols - 1) / 2) * (r.len + 3.4), bz = r.d / 2 - 0.2 + (line - (lines - 1) / 2) * BENCH_DZ;
        g.add(at(cozy.rug(r.len + 1.8, 5.1, tones().rug, tones().rugEdge, 0.9), bx, 0.165, bz));
        g.add(at(buildBench(r.len), bx, 0.1, bz));
        for (const side of [-1, 1]) {
          for (let c = 0; c < SIDE_N; c++) {
            const x = bx - ((SIDE_N - 1) * SEAT_DX) / 2 + c * SEAT_DX;
            const seat = buildSeat();
            const ez = bz + side * 0.5; // meio do tampo deste lado
            seat.g.rotation.y = side < 0 ? Math.PI : 0;
            g.add(at(seat.g, x, 0.1, ez));
            const st = {
              ...seat, bench: b, side, col: c, owner: null, list: r.seats,
              rot: side < 0 ? Math.PI : 0,
              pos: new THREE.Vector3(wx(x), ELEV + 0.1, wz(ez + side * 1.0)),
              // Do lado de cá, contorna a bancada pela ponta mais próxima.
              via: [
                new THREE.Vector3(wx(c < SIDE_N / 2 ? bx - r.len / 2 - 0.9 : bx + r.len / 2 + 0.9), ELEV + 0.1, wz(ez + side * 1.9)),
                new THREE.Vector3(wx(x), ELEV + 0.1, wz(ez + side * 1.9)),
              ],
            };
            const doorIn = Object.assign(new THREE.Vector3(wx(r.w / 2), ELEV + 0.1, wz(r.d - 0.6)), { door: true });
            st.entry = [
              new THREE.Vector3(wx(r.w / 2), ELEV + 0.1, wz(r.d + 0.8)),
              doorIn,
              new THREE.Vector3(st.via[0].x, ELEV + 0.1, doorIn.z),
              ...st.via,
            ];
            seat.g.userData.isDesk = true;
            seat.g.userData.seat = st;
            r.seats.push(st);
          }
        }
      }
    }

    // Copa: cantos de conversa alternando sofás e mesas altas.
    // Copa (quem ainda não trabalhou hoje) e Descanso (quem já voltou de alguma tarefa hoje).
    for (const [L, ic, title, cls, hint] of [
      [p.lounge, "coffee", `${isMuslim() ? "Salon de thé" : "Pause"} <b data-zone="fresh">0</b>`, "", "Agents qui n’ont pas encore travaillé aujourd’hui"],
      [p.rest, isMuslim() ? "mosque" : "sofa", `${isMuslim() ? "Repos et prière" : "Repos"} <b data-zone="rest">0</b><small data-zone="review" data-prefix="dont " data-suffix=" en revue"></small>`, "rest", "Agents qui ont déjà travaillé aujourd’hui"],
    ]) {
      if (L.prayer) {
        const pg = add(new THREE.Group());
        pg.position.set(L.x, 0, L.z);
        pg.add(slab(L, floorStyle().carpet, 2));
        L.spots = buildPrayerRoom(L, pg, { rugs: floorStyle().prayer, base: wallStyle().base });
        pg.add(quranCorner(L));
        const frame = verseWall(L);
        pg.add(frame.group);
        for (const k of [0.25, 0.5, 0.75]) p.lamps.push({ x: L.x + L.w * k, z: L.z + L.d * 0.35, r: 5.2, a: 0.42 });
        verses.push(frame.board);
        drawVerse(frame.board);
        const pl = roomLabel(ic, title, L, cls, hint);
        pg.add(pl);
        continue;
      }
      const lg = add(new THREE.Group());
      lg.position.set(L.x, 0, L.z);
      lg.add(slab(L, THEME.copa, 3));
      for (let z = 2.5; z < L.d - 1.5; z += 3.5) lg.add(at(plant(1.7), 0.7, 0.1, z), at(plant(1.7), L.w - 0.7, 0.1, z));
      if (isMuslim()) {
        lg.add(at(teaCounter(Math.min(9, L.w - 4), Boolean(rite?.tea)), L.w / 2, 0.1, 0.95), at(olive(1), L.w - 1, 0.16, L.d - 1.2), at(salonRug(L.w - 2.6, L.d - 4), L.w / 2, 0.1575, L.d / 2 + 0.6));
      } else if (L.kind !== "lounge") {
        // Descanso: estante, luminárias e tapete; sem cozinha.
        for (const x of [1.7, L.w - 1.7]) lg.add(at(cozy.bookshelf(1.9, 1.75), x, 0.16, 0.45));
        for (const x of [3.2, L.w - 3.2]) lg.add(at(cozy.floorLamp(1.9, lampGlow), x, 0.16, 0.6)), p.lamps.push({ x: L.x + x, z: L.z + 0.6, r: 3.2, a: 0.8 });
        lg.add(at(cozy.rug(L.w - 2.4, L.d - 3.2, tones().lounge, 0xa8987b, 1.1), L.w / 2, 0.165, L.d / 2 + 0.3));
      } else {
        // Coin café : comptoir, machine, réfrigérateur rétro et tabourets.
        const len = Math.max(3, L.w - 6.2), cx = 2.6 + len / 2;
        lg.add(at(cozy.counter(len, 1.12), cx, 0.16, 0.75), at(cozy.coffeeMachine(), 3.2, 1.28, 0.68), at(cozy.fridge(), L.w - 2, 0.16, 0.72), at(cozy.bookshelf(1.3, 1.75), 1.55, 0.16, 0.45));
        p.lamps.push({ x: L.x + cx, z: L.z + 1.1, r: 4.4, a: 0.6 });
        for (let i = 0; i < 4; i++) lg.add(at(cozy.cup(tones().mugs[i]), 4.1 + (i % 2) * 0.2, 1.28, i < 2 ? 0.55 : 0.75));
        lg.add(at(cozy.pottedPlant(0.32, 1, tones().pots[1]), 2.6 + len - 0.5, 1.28, 0.65));
        for (const x of [-1, 0, 1]) lg.add(at(cozy.stool(0.72, tones().sofas[Math.abs(x)]), cx + x * 1.15, 0.16, 1.75));
      }
      lg.add(at(plant(1.2), 0.8, 0.1, L.d - 0.8), at(plant(1.2), L.w - 0.8, 0.1, L.d - 0.8));
      lg.add(roomLabel(ic, title, L, cls, hint));
      L.spots = [];
      for (let s = 0; s < L.sets; s++) {
        // Les coins de discussion s'écartent avec la salle.
        const lines = Math.ceil(L.sets / L.cols), dx = Math.min(SET * 1.35, (L.w - 2.4) / L.cols), dz = Math.min(SET * 1.35, (L.d - 4.2) / lines);
        const cx = L.w / 2 + ((s % L.cols) - (L.cols - 1) / 2) * dx;
        const cz = L.d / 2 + 0.2 + (Math.floor(s / L.cols) - (lines - 1) / 2) * dz;
        const sofaSet = s % 2 === 0;
        if (isMuslim()) lg.add(at(hangingLantern(rio.cityMats), cx, 0.1, cz)), p.lamps.push({ x: L.x + cx, z: L.z + cz, r: 3.6, a: 0.7 });
        if (sofaSet) {
          lg.add(at(cozy.lowTable(1.5, 0.84, 0.34, isMuslim() ? tones().wood : cozy.WOOD), cx, 0.16, cz));
          if (rite?.tea) {
            lg.add(at(teaTray(), cx, 0.52, cz));
            L.serve ??= { x: L.x + cx + 1.18, z: L.z + cz, rot: Math.PI / 2, kind: "serve" }; // au bout de la première table
          }
          for (const side of [-1, 1]) {
            const so = isMuslim() ? banquette(Math.min(3.5, dx - 0.5), SOFA.top) : sofa(tones().sofas[side < 0 ? 0 : 1]);
            so.position.set(cx, 0.1, cz + side * 1.42);
            so.rotation.y = side < 0 ? 0 : Math.PI; // le modèle regarde vers +z : assise vers la table, dossier derrière
            lg.add(so);
          }
          for (const [ox, side] of [[-0.53, -1], [0.53, -1], [-0.53, 1], [0.53, 1]]) {
            L.spots.push({ x: L.x + cx + ox, z: L.z + cz + side * (1.42 - SOFA.back), rot: side < 0 ? Math.PI : 0, kind: "sofa", sit: 0.1 + SOFA.top });
          }
        } else {
          const up = 0.72; // plateau, à la hauteur des mains de ceux qui discutent
          lg.add(at(cozy.roundTable(0.62, up, isMuslim() ? 0xf3ead7 : cozy.CREAM, tones().wood), cx, 0.16, cz));
          if (!isMuslim()) lg.add(at(cozy.rug(3.2, 3.2, 0xd9ccb2, 0xa8987b, 1.59), cx, 0.175, cz), at(cozy.pottedPlant(0.2, 1, tones().pots[1]), cx, 0.16 + up, cz));
          if (rite?.tea) lg.add(at(teaTray(), cx, 0.18 + up, cz));
          for (const [ox, oz] of [[0, -1.05], [1.05, 0], [0, 1.05], [-1.05, 0]]) {
            L.spots.push({ x: L.x + cx + ox, z: L.z + cz + oz, rot: Math.atan2(ox, oz), kind: "chat" });
          }
        }
      }
    }

    // Recepção.
    const R = p.reception;
    const rg = add(new THREE.Group());
    rg.position.set(R.x, 0, R.z);
    rg.add(slab(R, THEME.reception, 2));
    rg.add(at(cozy.receptionDesk(5, 1.04, 1.1, { front: tones().desk, wood: tones().wood }), R.w / 2, 0.16, R.d / 2 - 1), at(cozy.bell(), R.w / 2 + 1.1, 1.2, R.d / 2 - 0.85));
    if (!isMuslim()) rg.add(at(cozy.pottedPlant(0.36, 1, tones().pots[1]), R.w / 2 - 1.9, 1.2, R.d / 2 - 1), at(cozy.lowTable(1.1, 0.7, 0.34), 2.3, 0.16, R.d - 0.9), at(cozy.rug(8, 4.6, 0xa9b8a6, 0xe0d6c2, 1.4), R.w / 2 + 0.6, 0.165, R.d / 2 + 0.6));
    if (main) {
      const b = makeBoard(8.6, 4.5);
      rg.add(at(b.mesh, R.w / 2, 2.85, 0.3));
      boards.push(b);
      drawBoard();
    }
    rg.add(at(plant(1.4), 1, 0.1, 1), at(plant(1.4), R.w - 1, 0.1, 1));
    if (isMuslim()) rg.add(at(olive(1), R.w - 1.2, 0.16, 1.2), at(salonRug(7.5, 4.4), R.w / 2, 0.1575, R.d / 2 + 1.8), at(banquette(3, SOFA.top), 2.2, 0.1, R.d - 2.2), at(hangingLantern(rio.cityMats, 3.1), R.w / 2, 0.1, R.d / 2 + 1.4));
    else rg.add(at(sofa(tones().sofas[1], 2.6), 2.3, 0.16, R.d - 2.4));
    p.lamps.push({ x: R.x + R.w / 2, z: R.z + R.d / 2 - 0.6, r: 4.6, a: 0.55 });
    rg.add(roomLabel("concierge-bell", "Accueil", R));

    // Sala de pendências (bloqueados) em volta da mesa.
    // Sala de reunião: mesa oval de madeira, cadeiras em volta e telão com a pauta.
    // Uma sala por reunião aberta (no mínimo uma): conversas diferentes não se misturam.
    for (const [ci, C] of p.confs.entries()) {
      const cg = add(new THREE.Group());
      cg.position.set(C.x, 0, C.z);
      cg.add(slab(C, THEME.conf, 2));
      cg.add(at(cozy.rug(C.w - 1.2, C.d - 2.4, tones().confRug, tones().confEdge, 1.2), C.w / 2, 0.165, C.d / 2 + 0.4)); // tapete
      roomWalls(cg, C, 2.2);
      const tcx = C.w / 2, tcz = C.d / 2 + 0.4;
      cg.add(at(cozy.ovalTable(3.7, 1.25, 1.04 - 0.165, tones().wood), tcx, 0.165, tcz));
      for (const dx of [-1.6, 1.6]) cg.add(at(cozy.cup(tones().mugs[dx < 0 ? 0 : 2]), tcx + dx, 1.04, tcz + dx * 0.2));
      if (!isMuslim()) cg.add(at(cozy.pottedPlant(0.22, 1, tones().pots[0]), tcx, 1.04, tcz));
      cg.add(at(plant(1.2), 0.8, 0.1, C.d - 0.8), at(plant(1.2), C.w - 0.8, 0.1, C.d - 0.8));
      if (isMuslim()) for (const dx of [-1.6, 1.6]) cg.add(at(hangingLantern(rio.cityMats, 2.9), tcx + dx, 0.1, tcz)), p.lamps.push({ x: C.x + tcx + dx, z: C.z + tcz, r: 4, a: 0.45 });
      C.board = makeBoard(5.6, 3.15);
      cg.add(at(C.board.mesh, tcx, 2.35, 0.3));
      C.board.sig = "";
      C.board.mesh.userData.isBoard = false;
      C.board.mesh.userData.isConf = true;
      confBoards.push(C.board);
      cg.add(roomLabel("users-round", `Réunion${p.confs.length > 1 ? ` ${ci + 1}` : ""}`, C, "conf"));
      const W0 = (x, z) => new THREE.Vector3(ox - p.W / 2 + C.x + x, ELEV + 0.1, oz - p.D / 2 + C.z + z);
      const confEntry = [W0(C.w / 2, C.d + 0.8), W0(C.w / 2, C.d - 0.6)];
      C.spots = [];
      const seat = (x, z, rot) => {
        cg.add(at(seatChair(rot), x + Math.sin(rot) * CHAIR.back, 0, z + Math.cos(rot) * CHAIR.back));
        C.spots.push({ x: C.x + x, z: C.z + z, rot, kind: "meet", sit: CHAIR.top, entry: confEntry });
      };
      for (let c = 0; c < 4; c++) {
        seat(tcx - 2.4 + c * 1.6, tcz - 1.75, Math.PI); // lado de lá, de frente para a câmera
        seat(tcx - 2.4 + c * 1.6, tcz + 1.75, 0);
      }
      seat(tcx - 4.4, tcz, -Math.PI / 2);
      seat(tcx + 4.4, tcz, Math.PI / 2);
    }

    const M = p.meeting;
    const mg = add(new THREE.Group());
    mg.position.set(M.x, 0, M.z);
    mg.add(slab(M, THEME.pend));
    mg.add(at(plant(1.1), 0.7, 0.1, 0.7), at(plant(1.1), M.w - 0.7, 0.1, 0.7));
    roomWalls(mg, M);
    const tableLen = (M.cap / 2) * 1.7;
    mg.add(at(cozy.longTable(tableLen, 2, 1.05 - 0.16, isMuslim() ? tones().wood : 0x99633f), M.w / 2, 0.16, M.d / 2));
    mg.add(at(cozy.noteBoard(3.7, 2.2, { wood: tones().wood }), M.w / 2, 2.2, 0.2), at(cozy.rug(tableLen + 3, 5.4, tones().confRug, tones().confEdge, 1.2), M.w / 2, 0.165, M.d / 2)); // quadro
    if (isMuslim()) mg.add(at(hangingLantern(rio.cityMats), M.w / 2, 0.1, M.d / 2));
    mg.add(roomLabel("hourglass", `Bloqués <b data-zone="blocked">0</b>`, M, "blocked", "Agents en attente d’une réponse"));
    M.spots = [];
    for (let i = 0; i < M.cap; i++) {
      const side = i % 2 ? 1 : -1;
      const col = Math.floor(i / 2);
      M.spots.push({ x: M.x + M.w / 2 - tableLen / 2 + 0.85 + col * 1.7, z: M.z + M.d / 2 + side * 1.6, rot: side < 0 ? Math.PI : 0, kind: "meeting" });
    }

    // Desligados: pufes numa sala escura.
    const S = p.sleep;
    const sg = add(new THREE.Group());
    sg.position.set(S.x, 0, S.z);
    sg.add(slab(S, THEME.off));
    sg.add(roomLabel("power-off", `Hors ligne <b data-zone="offline">0</b>`, S, "offline", "Agents dont la machine est éteinte"));
    S.spots = [];
    for (let i = 0; i < S.cap; i++) {
      const x = S.w / 2 + ((i % S.cols) - (S.cols - 1) / 2) * 1.9, z = S.d / 2 + (Math.floor(i / S.cols) - (Math.ceil(S.cap / S.cols) - 1) / 2) * 1.9;
      sg.add(at(beanbag(), x, 0.16, z));
      S.spots.push({ x: S.x + x, z: S.z + z + PUFF.back, rot: Math.PI, kind: "sleep", sit: 0.16 + PUFF.top });
    }

    // Dormitório das tarefas agendadas: cada agente dormindo numa cama, com um
    // despertador e um balão mostrando a próxima execução.
    if (p.dorm) {
      const Dm = p.dorm;
      const dg = add(new THREE.Group());
      dg.position.set(Dm.x, 0, Dm.z);
      dg.add(slab(Dm, THEME.dorm));
      roomWalls(dg, Dm);
      // luz noturna (abajur azul) e tapete
      dg.add(at(cozy.rug(Dm.w - 1.5, Dm.d - 2.6, isMuslim() ? 0xeadfc4 : 0xe9e0cc, tones().chair.cloth, 1), Dm.w / 2, 0.165, Dm.d / 2 + 0.2));
      p.lamps.push({ x: Dm.x + Dm.w / 2, z: Dm.z + 1.5, r: 5, a: 0.25 });
      dg.add(roomLabel("bed-double", `Dortoir <b>${Dm.n}</b>`, Dm, "dorm", "Prochaines tâches planifiées : chacun dort jusqu’à son réveil"));
      for (let i = 0; i < Dm.n; i++) {
        const bx = Dm.w / 2 - 0.2 + ((i % Dm.cols) - (Dm.cols - 1) / 2) * BED_DX, bz = Dm.d / 2 + (Math.floor(i / Dm.cols) - (Math.ceil(Dm.n / Dm.cols) - 1) / 2) * BED_DZ;
        const bed = new THREE.Group();
        bed.position.set(bx, 0.1, bz);
        bed.userData.live = true; // couleurs, respiration et réveil changent
        bed.add(cozy.bedFrame({ wood: tones().wood }));
        // quem dorme: cobertor na cor do agente, cabeça no travesseiro
        const blanket = new THREE.Mesh(cozy.quilt(), mat(0xb9b09c, { roughness: 0.95 }));
        blanket.castShadow = blanket.receiveShadow = true;
        bed.add(at(blanket, 0, 0.68, 0.42));
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 18, 14), mat(0xf1c9a5, { roughness: 0.6 }));
        bed.add(at(head, 0, 0.82, -0.75));
        const hair = new THREE.Mesh(new THREE.SphereGeometry(0.285, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), mat(0x2b1b0e));
        hair.rotation.x = -1.3;
        bed.add(at(hair, 0, 0.82, -0.78));
        for (const o of [blanket, head]) o.userData.live = true;
        // criado-mudo com despertador
        bed.add(at(cozy.nightstand(0.54, tones().wood), 1.08, 0, -1.05));
        const clock = new THREE.Group();
        const face = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.1, 20), mat(0xd32f2f, { roughness: 0.4 }));
        face.rotation.x = Math.PI / 2;
        clock.add(face);
        clock.add(at(new THREE.Mesh(new THREE.CircleGeometry(0.13, 20), mat(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.4 })), 0, 0, 0.051));
        for (const s of [-1, 1]) clock.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xffc107, { metalness: 0.6, roughness: 0.3 })), s * 0.11, 0.16, 0));
        clock.position.set(1.08, 0.71, -1.05);
        clock.userData.live = true;
        bed.add(clock);
        bake(clock), bake(bed); // le reste du lit devient un ou deux blocs
        // balão com a próxima execução
        const el = document.createElement("div");
        el.className = "alarm";
        const tag = new CSS2DObject(el);
        tag.userData.isLabel = true;
        tag.position.set(1.08, 1.35, -1.05);
        bed.add(tag);
        el.addEventListener("click", () => bed.userData.schedId && onSelectSchedule(bed.userData.schedId));
        dg.add(bed);
        dormBeds.push({ bed, blanket, head, clock, el, tag, idx: i });
      }
      drawBeds = createTwins(dg, dormBeds.map((b) => b.bed)); // les lits sont dessinés ensemble
      updateDorm();
    }

    // Árvores na praça da torre (o resto da orla vem de rio.js).
    if (THEME.city) for (let z = 6; z < p.D; z += 12) tower.add(at(tree(), -10, 0, z));

    // Nome do prédio sobre a fachada, visível de dentro também.
    if (name) {
      const bl = label(`${icon("building-2")}${esc(name)} <small>${count} agent${count === 1 ? "" : "s"}</small>`, "zone-label building", p.W / 2, WALL_H + 1.5, p.D + 0.6);
      bl.element.title = "Entrer dans ce bâtiment";
      bl.element.addEventListener("click", () => {
        const key = site && sites.find((s) => s.name === name)?.key;
        if (key) {
          focusKey = key;
          host.classList.remove("overview");
          setMode("interior");
        }
      });
      site.add(bl);
    }
  }

  // ---------- Central de Agendamentos (prédio anexo) ----------

  function wrap(x, text, maxW, maxLines) {
    const words = String(text).split(/\s+/);
    const lines = [];
    let cur = "";
    for (const w of words) {
      const t = cur ? `${cur} ${w}` : w;
      if (x.measureText(t).width > maxW && cur) {
        lines.push(cur);
        cur = w;
        if (lines.length === maxLines) break;
      } else cur = t;
    }
    if (lines.length < maxLines && cur) lines.push(cur);
    if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length) lines[maxLines - 1] = `${lines[maxLines - 1].replace(/.{2}$/, "")}…`;
    return lines;
  }

  function podColor(s) {
    if (s.status !== "active") return "#9a9a8c";
    if (s.lastRun?.status === "failed" && !s.lastRun.acked) return "#c65b3f";
    return "#6fa57c";
  }

  function drawPod(pod, s) {
    const x = pod.canvas.getContext("2d");
    const { width: w, height: h } = pod.canvas;
    x.fillStyle = inks().bg;
    x.fillRect(0, 0, w, h);
    x.fillStyle = podColor(s);
    x.fillRect(0, 0, w, 10);
    const agent = data?.agents.find((a) => a.id === s.agentId);
    x.fillStyle = "#ffffff";
    x.font = "bold 30px system-ui, sans-serif";
    wrap(x, s.title, w - 44, 2).forEach((l, i) => x.fillText(l, 22, 52 + i * 34));
    x.fillStyle = "#8fb3d1";
    x.font = "22px system-ui, sans-serif";
    x.fillText((agent?.name ?? "—").slice(0, 40), 22, 150);
    const next = s.status === "active" && s.nextRunAt
      ? new Date(s.nextRunAt).toLocaleString(LOCALE, { timeZone: TZ, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
      : "en pause";
    x.fillStyle = podColor(s);
    x.font = "bold 30px ui-monospace, monospace";
    x.fillText(s.status === "active" ? next : "en pause", 22, 200);
    if (s.lastRun) {
      x.fillStyle = s.lastRun.status === "failed" && !s.lastRun.acked ? "#ff8a80" : "#7ee2a8";
      x.font = "20px system-ui, sans-serif";
      x.fillText(`dernière : ${s.lastRun.status === "failed" ? (s.lastRun.acked ? "échouée (archivée)" : "échouée") : s.lastRun.status === "completed" ? "ok" : s.lastRun.status}`, 22, 236);
    }
    pod.tex.needsUpdate = true;
  }

  // Prédio da Central de Agendamentos removido a pedido (2026-10-21): as agendadas
  // seguem na aba "Agendadas", na Agenda e na TV da recepção.
  const SHOW_ANNEX = false;
  function buildAnnex() {
    if (!layout || !SHOW_ANNEX) return;
    const list = schedules;
    const key = JSON.stringify([bounds.x1, list.map((s) => [s.id, s.status, s.nextRunAt, s.lastRun?.status, s.lastRun?.acked, s.agentId, s.title])]);
    if (key === annexKey) return;
    const sameShape = annex && annex.x0 === bounds.x1 + ANNEX_GAP && annex.pods.length === list.length && annex.pods.every((p, i) => p.id === list[i].id);
    annexKey = key;
    if (sameShape) {
      annex.pods.forEach((p, i) => {
        p.sched = list[i];
        drawPod(p, list[i]);
        p.ringMat.color.set(podColor(list[i]));
      });
      return;
    }
    if (annex) {
      annex.group.traverse((o) => o.userData.isLabel && o.element.remove());
      scene.remove(annex.group);
      rio.cityMats.splice(rio.cityMats.indexOf(annex.light), 1);
      const old = annex.group;
      annex = null;
      release([old], scene);
      walls.exterior = walls.exterior.filter((w) => !w.userData.annex);
      walls.roof = walls.roof.filter((w) => !w.userData.annex);
    }
    const n = Math.max(1, list.length);
    const cols = Math.ceil(Math.sqrt(n * 1.3));
    const rows = Math.ceil(n / cols);
    const w = cols * POD + 6, d = rows * POD + 8;
    const x0 = bounds.x1 + ANNEX_GAP;
    const g = new THREE.Group();
    g.position.set(x0, 0, -d / 2);
    scene.add(g);
    const trim = mat(tones().trim);
    const tex = rio.windowTextures(Math.max(2, Math.round(w / 3.2)), 7, 0.5, 31);
    const fm = new THREE.MeshStandardMaterial({ map: tex.map, emissiveMap: tex.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.35, metalness: 0.1 });
    const light = [fm, 1.1];
    rio.cityMats.push(light);
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(w, ELEV - 5, d), [fm, fm, mat(0x8d969e), mat(0x8d969e), fm, fm]);
    shaft.position.set(w / 2, 5 + (ELEV - 5) / 2, d / 2);
    shaft.castShadow = shaft.receiveShadow = true;
    g.add(shaft, forecourt(w, d, isMuslim(), { beds: false }));
    g.add(at(box(w - 6, 5, d - 6, glass(), { cast: false }), w / 2, 2.5, d / 2));
    for (let x = 3; x <= w - 3; x += 8) for (const z of [3, d - 3]) g.add(at(box(0.9, 5, 0.9, mat(0xe9e5dc)), x, 2.5, z));
    // Andar da Central, na mesma altura da cobertura, com passarela de vidro.
    const floorY = ELEV;
    g.add(at(box(w + 1, 0.6, d + 1, mat(0x1d2a40), { cast: false }), w / 2, floorY - 0.2, d / 2));
    const bridge = new THREE.Group();
    bridge.add(at(box(ANNEX_GAP, 0.4, 5, mat(0xd9d4c8)), 0, 0, 0));
    bridge.add(at(box(ANNEX_GAP, 3, 0.1, glass(), { cast: false }), 0, 1.6, 2.5), at(box(ANNEX_GAP, 3, 0.1, glass(), { cast: false }), 0, 1.6, -2.5));
    bridge.add(at(box(ANNEX_GAP, 0.25, 5.2, trim), 0, 3.2, 0));
    bridge.position.set(-ANNEX_GAP / 2, floorY, d / 2);
    g.add(bridge);
    const curtain = glass();
    curtain.opacity = 0.1;
    const wallSeg = (x1, z1, x2, z2, facade) => {
      const len = Math.hypot(x2 - x1, z2 - z1);
      const ws = new THREE.Group();
      ws.position.set((x1 + x2) / 2, floorY, (z1 + z2) / 2);
      ws.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
      ws.add(at(box(len, WALL_H, 0.1, curtain, { cast: false }), 0, WALL_H / 2, 0));
      ws.add(at(box(len + 0.4, 0.45, 0.45, trim), 0, WALL_H, 0));
      const k = Math.max(1, Math.round(len / 3.2));
      for (let i = 0; i <= k; i++) ws.add(at(box(0.14, WALL_H, 0.18, mat(0x2b3440), { cast: false }), -len / 2 + (i * len) / k, WALL_H / 2, 0));
      ws.userData.annex = true;
      g.add(ws);
      if (facade) walls.exterior.push(ws);
    };
    wallSeg(0, 0, w, 0, false);
    wallSeg(w, 0, w, d, true);
    wallSeg(0, d, w, d, true);
    wallSeg(0, 0, 0, d / 2 - 2.6, false);
    wallSeg(0, d / 2 + 2.6, 0, d, false);
    const roof = new THREE.Group();
    roof.userData.annex = true;
    roof.add(at(box(w + 1.2, 0.5, d + 1.2, roofing(isMuslim())), w / 2, floorY + WALL_H + 0.25, d / 2));
    const signTex = signTexture(["Centre", "Tâches planifiées"]);
    roof.add(at(new THREE.Mesh(new THREE.BoxGeometry(Math.min(w - 2, 18), 4, 0.4), [trim, trim, trim, trim,
      new THREE.MeshStandardMaterial({ map: signTex, emissiveMap: signTex, emissive: 0xffffff, emissiveIntensity: 0.55 }), trim]), w / 2, floorY + WALL_H + 2.8, d - 0.4));
    g.add(roof);
    walls.roof.push(roof);
    g.add(label(`${icon("alarm-clock")}Centre de planification <b>${list.length}</b>`, "zone-label annex", w / 2, floorY + 0.3, d + 0.4));

    // Quiosques: tela com a tarefa, holograma do agente e anel de status.
    const pods = list.map((s, i) => {
      const pg = new THREE.Group();
      pg.userData.schedId = s.id;
      pg.position.set(3 + (i % cols) * POD + POD / 2, floorY, 4 + Math.floor(i / cols) * POD + POD / 2);
      pg.add(at(new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.8, 0.2, 28), mat(0x24324c)), 0, 0.1, 0));
      const ringMat = new THREE.MeshBasicMaterial({ color: podColor(s), transparent: true, opacity: 0.85 });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.08, 8, 40), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.24;
      pg.add(ring);
      pg.add(at(box(0.25, 1.6, 0.25, mat(0x37474f)), 0, 0.95, -0.6));
      const canvas = document.createElement("canvas");
      canvas.width = 512;
      canvas.height = 256;
      const ptex = new THREE.CanvasTexture(canvas);
      ptex.colorSpace = THREE.SRGBColorSpace;
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.6), new THREE.MeshBasicMaterial({ map: ptex, toneMapped: false, side: THREE.DoubleSide }));
      screen.position.set(0, 2.4, -0.6);
      screen.rotation.x = -0.25;
      pg.add(screen);
      const agent = data?.agents.find((a) => a.id === s.agentId);
      const holo = new THREE.MeshStandardMaterial({
        color: new THREE.Color().setHSL(hueOf(agent?.name ?? s.title), 0.6, 0.6), transparent: true, opacity: 0.55,
        emissive: new THREE.Color().setHSL(hueOf(agent?.name ?? s.title), 0.7, 0.35), emissiveIntensity: 0.8,
      });
      const fig = new THREE.Group();
      fig.add(at(new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.45, 4, 10), holo), 0, 0.75, 0));
      fig.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), holo), 0, 1.3, 0));
      fig.position.set(0.9, 0.2, 0.5);
      fig.rotation.y = -0.5;
      pg.add(fig);
      g.add(pg);
      const pod = { id: s.id, sched: s, group: pg, canvas, tex: ptex, ring, ringMat, fig };
      drawPod(pod, s);
      return pod;
    });
    annex = { group: g, x0, w, d, pods, light };
    // Sombra cobrindo as duas torres.
    const right = x0 + w;
    rio.refresh();
    applyMode();
  }

  function applyMode() {
    const inside = mode !== "facade";
    for (const w of walls.exterior) w.visible = !inside;
    for (const r of walls.roof) r.visible = !inside;
    scene.traverse((o) => {
      if (o.userData.isLabel) o.visible = inside;
    });
  }

  function cameraFor(m) {
    const { W, D } = layout;
    const fit = (s) => (s / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / Math.min(1, camera.aspect);
    const left = bounds.x0;
    const front = bounds.z1;
    if (m === "facade") {
      // Vu de la mer, la ville et les montagnes derrière.
      const right = annex ? annex.x0 + annex.w : bounds.x1;
      const cx = (left + right) / 2;
      const hfov = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
      const dist = ((right - left) * 0.62) / Math.tan(hfov / 2);
      const depth = bounds.z1 - bounds.z0;
      return { target: new THREE.Vector3(cx, ELEV * 0.8, (bounds.z0 + bounds.z1) / 2), cam: new THREE.Vector3(cx + (right - left) * 0.18, ELEV * 0.45 + 4 + depth * 0.25, front + dist * 1.15) };
    }
    if (m === "interior" && sites.length > 1) {
      const fs = sites.find((s) => s.key === focusKey);
      if (fs) {
        return frame(fs.ox - fs.p.W / 2, fs.ox + fs.p.W / 2, fs.oz - fs.p.D / 2, fs.oz + fs.p.D / 2, new THREE.Vector3(0, 0.84, 0.62));
      }
      return frame(bounds.x0, bounds.x1, bounds.z0, bounds.z1, new THREE.Vector3(0, 0.7, 0.75));
    }
    if (m === "annex" && annex) {
      const cx = annex.x0 + annex.w / 2;
      const dist = fit(Math.max(annex.w, annex.d) * 1.15);
      return { target: new THREE.Vector3(cx, ELEV, 0), cam: new THREE.Vector3(cx, ELEV + dist * 0.62, dist * 0.82) };
    }
    const s0 = sites[0] ?? { ox: 0, oz: 0 };
    return frame(s0.ox - W / 2, s0.ox + W / 2, s0.oz - D / 2, s0.oz + D / 2, new THREE.Vector3(0, 0.84, 0.62));
  }

  /** Recule la caméra dans la direction dir jusqu'à voir tout le rectangle, bien centré. */
  function frame(x0, x1, z0, z1, dir, fill = 0.94) {
    const probe = camera.clone(), v = new THREE.Vector3(), d = dir.clone().normalize();
    const target = new THREE.Vector3((x0 + x1) / 2, ELEV, (z0 + z1) / 2);
    let dist = Math.max(x1 - x0, z1 - z0);
    for (let i = 0; i < 14; i++) {
      probe.position.copy(target).addScaledVector(d, dist);
      probe.lookAt(target);
      probe.updateMatrixWorld();
      let ex = 0, top = -9, bottom = 9;
      for (const x of [x0, x1]) for (const z of [z0, z1]) {
        v.set(x, ELEV + 1, z).project(probe);
        ex = Math.max(ex, Math.abs(v.x));
        top = Math.max(top, v.y);
        bottom = Math.min(bottom, v.y);
      }
      target.z -= ((top + bottom) / 2) * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / d.y;
      dist *= Math.max(ex, (top - bottom) / 2) / fill;
    }
    return { target, cam: target.clone().addScaledVector(d, dist) };
  }

  function setMode(m, animate = true) {
    mode = m;
    applyMode();
    place = m === "facade" ? "facade" : "tout";
    nav.setWalking(false);
    onPlace();
    if (!layout) return;
    const v = cameraFor(m);
    controls.maxDistance = Math.max(FAR, v.cam.distanceTo(v.target) * 1.1); // un quartier entier sur un écran vertical demande plus de recul
    if (animate) fly(v.target, v.cam);
    else {
      controls.target.copy(v.target);
      camera.position.copy(v.cam);
    }
  }

  const groupKey = (a) => (campus.groupBy === "runtime" ? `${a.machine} · ${a.provider}` : a.machine);
  const groupName = (k) => (campus.groupBy === "runtime" ? k.replace(/^(.*) · (.*)$/, "$2 · $1") : k);

  /** Prédios a montar: a sede (todos), um por máquina/runtime (bairro) ou só um. */
  function groupsOf(d) {
    const base = viewOf(d);
    if (campus.mode === "sede") return [{ key: "sede", name: null, vis: base, compact: false }];
    const keys = campus.mode === "um" ? [campus.key] : [...new Set(base.agents.map(groupKey))];
    return keys
      .map((k) => {
        const agents = base.agents.filter((a) => groupKey(a) === k);
        const machines = unified ? base.machines : d.machines.filter((m) => agents.some((a) => a.machine === m.name));
        return { key: k, name: groupName(k), vis: { agents, machines }, compact: campus.mode === "bairro" };
      })
      .filter((g) => g.vis.agents.length || campus.mode === "um")
      .sort((a, b) => b.vis.agents.length - a.vis.agents.length || (a.key < b.key ? -1 : 1)); // jamais selon l'ordre reçu
  }

  /** Agentes que entram na planta: os do filtro, por máquina ou num escritório único. */
  function viewOf(d) {
    const agents = d.agents.filter((a) => !filterIds || filterIds.has(a.id));
    if (unified) return { agents: agents.map((a) => ({ ...a, machine: UNIFIED })), machines: [{ name: UNIFIED, online: true }] };
    return { agents, machines: d.machines };
  }

  /** Clic sur un agent : s'il est venu te voir, on ouvre ce qu'il est venu dire. */
  function pick(id) {
    const v = visits.get(id);
    if (!v) return onSelect(id);
    visits.leave(id);
    onVisit(v);
  }
  /** Clique no rótulo: num item de trabalho abre o detalhe dele; no resto, o agente. */
  function tagClick(e, agentId) {
    const it = e.target.closest?.("[data-wrun]");
    if (it && (it.dataset.wrun || it.dataset.wissue)) {
      e.stopPropagation();
      return onWork({ runId: it.dataset.wrun, issueId: it.dataset.wissue, agentId });
    }
    pick(agentId);
  }

  /** Reuniões abertas com pelo menos um participante nesta visão (até CONF_MAX salas). */
  function meetingsOf(vis) {
    const ids = new Set(vis.agents.map((a) => a.id));
    return (data?.meetings ?? []).filter((m) => m.agents.some((id) => ids.has(id))).slice(0, 50);
  }

  /** Para onde cada agente vai, conforme o estado. */
  function assignSpots() {
    const out = new Map();
    for (const s of sites) for (const C of s.p.confs ?? []) {
      C.meetings = []; // à partir de la septième, plusieurs réunions partagent la dernière salle
      for (const sp of C.spots ?? []) sp.taken = false;
    }
    const groups = groupsOf(data), toMosque = [];
    for (const s of sites) {
      const g = groups.find((x) => x.key === s.key);
      if (!g) continue;
      const x0 = s.ox - s.p.W / 2, z0 = s.oz - s.p.D / 2;
      const R = s.p.reception;
      const lobby = new THREE.Vector3(x0 + R.x + R.w / 2, ELEV + 0.1, z0 + R.z + R.d - 1.2);
      const toWorld = (sp) => ({ ...sp, site: s, lobby, pos: new THREE.Vector3(x0 + sp.x, ELEV + 0.1, z0 + sp.z) });
      // Cada reunião na sua própria sala (a partir da 7ª, dividem a última).
      const inMeeting = new Set();
      meetingsOf(g.vis).forEach((m, mi) => {
        const C = s.p.confs[Math.min(mi, s.p.confs.length - 1)];
        C.meetings.push(m);
        let ci = C.spots.findIndex((sp) => !sp.taken);
        const people = m.agents.map((id) => g.vis.agents.find((a) => a.id === id)).filter((a) => a && a.state !== "offline" && !inMeeting.has(a.id));
        people.forEach((a, k) => {
          if (ci < 0 || !C.spots[ci]) return;
          C.spots[ci].taken = true;
          out.set(a.id, { ...toWorld(C.spots[ci]), meeting: m.id, talkIdx: k, talkN: people.length });
          ci++;
          inMeeting.add(a.id);
        });
      });
      const by = (state) =>
        g.vis.agents
          .filter((a) => a.state === state && !inMeeting.has(a.id))
          .sort((a, b) => (a.squad ?? "~").localeCompare(b.squad ?? "~") || a.name.localeCompare(b.name));
      // Quem já tem cadeira fica nela; quem chega senta no primeiro lugar livre (ao lado dos outros).
      const seats = s.p.rooms[0].seats ?? [];
      for (const st of seats) st.owner = null;
      const arriving = [];
      const working = by("working").sort((a, b) => String(a.work?.[0]?.startedAt ?? "~").localeCompare(String(b.work?.[0]?.startedAt ?? "~")) || a.name.localeCompare(b.name));
      for (const a of working) {
        const i = seatOf.get(a.id);
        if (i !== undefined && seats[i] && !seats[i].owner) seats[i].owner = a.id;
        else arriving.push(a);
      }
      for (const a of arriving) {
        const i = seats.findIndex((st) => !st.owner);
        if (i < 0) break;
        seats[i].owner = a.id;
        seatOf.set(a.id, i);
      }
      for (const st of seats) if (st.owner) out.set(st.owner, { pos: st.pos.clone(), rot: st.rot, kind: "desk", sit: CHAIR.top, site: s, lobby, seat: st, entry: st.entry });
      const idle = by("idle");
      const fresh = idle.filter((a) => !workedToday(a)), rested = idle.filter(workedToday);
      const walkIn = (sp) => ({ ...toWorld(sp), entry: sp.path.map(([x, z]) => new THREE.Vector3(x0 + x, ELEV + 0.1, z0 + z)) });
      // Jour de l'Aïd : on se retrouve autour des tables du patio.
      const party = rite?.table && !["ramadan", "couscous"].includes(rite.table) ? s.p.tables ?? [] : [];
      // À partir de trois au salon de thé, l'un d'eux sert les autres.
      const waiter = !party.length && s.p.lounge.serve && fresh.length > 2 ? fresh[2] : null;
      if (waiter) out.set(waiter.id, toWorld(s.p.lounge.serve));
      fresh.filter((a) => a !== waiter).forEach((a, i) => {
        if (party[i]) out.set(a.id, { ...walkIn(party[i]), kind: "eat" });
        else if (s.p.lounge.spots[i]) out.set(a.id, toWorld(s.p.lounge.spots[i]));
      });
      if (s.p.rest.prayer) {
        if (!matOf.has(s.key)) matOf.set(s.key, new Map());
        const where = rite?.where;
        // À l'heure de la prière, tous ceux qui sont disponibles y vont ; sinon, seulement ceux qui se reposent.
        let mats = assignPrayer(where ? idle : rested, s.p.rest.spots, matOf.get(s.key));
        if (where === "cercle") mats = seatCircle(mats, s.p.rest.spots, s.p.rest.circle);
        if (where === "mosquee") toMosque.push(...idle.map((a) => ({ a, s, lobby })));
        else if (where === "table" && s.p.tables?.length) {
          idle.forEach((a, i) => {
            if (i === 0 && rite.serving && idle.length > 2) out.set(a.id, { ...walkIn(s.p.servers[0]), kind: "serve" });
            else if (s.p.tables[i]) out.set(a.id, { ...walkIn(s.p.tables[i]), kind: "eat" });
            else if (mats.has(a.id)) out.set(a.id, walkIn(mats.get(a.id)));
          });
        } else for (const [id, sp] of mats) {
          const turn = where === "ablutions" && s.p.basin ? rites.turnOf(rite, s.key, id, TAPS) : null;
          if (turn?.step === "wash") out.set(id, { ...walkIn(s.p.basin.seats[turn.seat]), kind: "wash", tap: turn.seat, basin: s.p.basin.group });
          else if (turn?.step !== "wait" || !out.has(id)) out.set(id, walkIn(sp)); // en attendant son tour, on reste où l'on est
        }
      } else rested.forEach((a, i) => s.p.rest.spots[i] && out.set(a.id, toWorld(s.p.rest.spots[i])));
      by("blocked").forEach((a, i) => s.p.meeting.spots[i] && out.set(a.id, toWorld(s.p.meeting.spots[i])));
      by("offline").forEach((a, i) => s.p.sleep.spots[i] && out.set(a.id, toWorld(s.p.sleep.spots[i])));
    }
    for (const id of seatOf.keys()) if (out.get(id)?.kind !== "desk") seatOf.delete(id);
    mosqueSpots(toMosque, out);
    for (const v of visits.active()) {
      const spot = out.get(v.agentId);
      if (!spot || spot.far) visits.drop(v.agentId);
      else out.set(v.agentId, visitSpot(v, spot));
    }
    return out;
  }

  /** Vendredi et Aïd : chacun prend un tapis dans la cour de la grande mosquée ; l'imam monte au minbar. */
  function mosqueSpots(people, out) {
    const court = rio.jumua;
    if (!court) return;
    const there = people.length ? assignPrayer(people.map((p) => p.a), court.spots, mosqueSeats) : (mosqueSeats.clear(), new Map());
    court.setOpen(rite?.where === "mosquee", new Set(mosqueSeats.values()));
    if (!there.size) return;
    court.root.updateWorldMatrix(true, false);
    const world = (v) => court.root.localToWorld(new THREE.Vector3(...v)), yaw = court.root.parent.rotation.y;
    for (const { a, s, lobby } of people) {
      let sp = there.get(a.id), kind = rite.phase === "khutba" ? "listen" : "pray";
      if (!sp) continue;
      if (sp.zone === "imam" && kind === "listen") (sp = { ...court.pulpit, lag: 0 }), (kind = "sermon");
      out.set(a.id, { kind, far: true, site: s, lobby, lag: sp.lag, pos: world([sp.x, sp.y ?? court.floor, sp.z]), rot: yaw + (sp.rot ?? 0), entry: sp.entry.map(world), gate: world(court.gate) });
    }
  }

  let hidden = false, missed = false; // scène en pause ; des lectures l'attendent
  let modelsOk = false;
  let pending = null;
  let late = false, rush = false; // des agents restent à créer ; on les veut tous maintenant
  const gather = () => late && ((rush = true), update(data), (rush = false));
  Promise.all([modelsLoading, logoLoaded]).then(() => {
    modelsOk = true;
    if (pending) update(pending);
  });

  function update(next) {
    if (!modelsOk) {
      pending = next;
      return;
    }
    data = next;
    if (still()) loop.wake(); // une image, puis la scène se repose
    // Un autre écran est affiché : on retient la dernière lecture, la scène se met à jour en y revenant.
    if (hidden && layout) return void (missed = true);
    // Journée revue : le plan est calculé une fois pour toute la journée (shape), puis ne bouge plus.
    const shape = data.shape ? { ...data, agents: data.shape } : data;
    vis = viewOf(shape);
    const groups = groupsOf(shape);
    // Assez de tapis pour tous ceux qui sont disponibles : ils se retrouvent là à chaque prière.
    if (isMuslim()) for (const g of groups) prayerRooms.set(g.key, prayerPlan(g.vis.agents.filter((a) => a.state === "idle"), prayerRooms.get(g.key)));
    const plans = plansOf(groups);
    const key = JSON.stringify([plans.map(shapeOf), isMuslim() ? [(rite ??= rites.state()).decor, rite.table, rite.tea, interior().floor, interior().walls] : null]);
    const first = !layout;
    if (key !== update.key) {
      update.key = key;
      buildAll(plans);
      // Planta nova: cada avatar vai direto para o novo lugar (sem atravessar paredes que já não existem).
      for (const av of avatars.values()) {
        av.placed = false;
        av.path = [];
      }
      if (first) setMode(mode, false);
      else if (reframe) setMode(mode === "facade" ? "interior" : mode);
    }
    reframe = false;
    if (data.shape) vis = viewOf(data);
    // Avatares: cria os novos, remove os que saíram.
    const ids = new Set(data.agents.map((a) => a.id));
    for (const [id, av] of avatars) {
      if (!ids.has(id)) {
        av.tagEl.remove();
        av.skin.userData.free();
        scene.remove(av.g);
        avatars.delete(id);
      }
    }
    const spots = assignSpots(), until = rush ? Infinity : performance.now() + 30;
    late = false;
    for (const a of data.agents) {
      let av = avatars.get(a.id);
      // À l'ouverture, les agents arrivent quelques-uns par image, au lieu de bloquer la page tous ensemble.
      if (!av && performance.now() > until) {
        late = true;
        continue;
      }
      const lookSig = JSON.stringify([a.look ?? null, isMuslim() && dressOf(a), toolOf(a)]);
      if (av && av.lookSig !== lookSig) {
        av.tagEl.remove();
        av.skin.userData.free();
        scene.remove(av.g);
        const keep = { pos: av.pos.clone(), spot: av.spot, placed: av.placed, lastState: av.lastState };
        av = buildAvatar(a);
        Object.assign(av, keep);
        av.tagEl.addEventListener("click", (e) => tagClick(e, a.id));
        avatars.set(a.id, av);
        scene.add(av.g);
      }
      if (!av) {
        av = buildAvatar(a);
        av.tagEl.addEventListener("click", (e) => tagClick(e, a.id));
        avatars.set(a.id, av);
        scene.add(av.g);
      }
      av.lookSig = lookSig;
      av.agent = a;
      // Mudou de estado enquanto estava fora da planta (filtro): entra a pé quando aparecer.
      const changed = (av.lastState !== undefined && av.lastState !== a.state) || av.walkIn === a.state;
      if (isMuslim() && av.lastState === "working" && a.state === "idle") av.thanks = true; // « Alhamdoulillah » en se levant
      av.lastState = a.state;
      const spot = spots.get(a.id);
      if (!spot) {
        // Fora do filtro: some da cena até voltar a aparecer.
        if (changed) av.walkIn = a.state;
        av.spot = null;
        av.placed = false;
        av.path = [];
        continue;
      }
      if (spot.kind !== "visit" && av.spot?.kind === "visit") av.tagEl.classList.remove("visit", "greet");
      const moved = !av.spot || av.spot.pos.distanceTo(spot.pos) > 0.01;
      const from = av.spot;
      av.spot = spot;
      if (!av.placed) {
        av.placed = true;
        av.walkIn = null;
        if (changed && spot.lobby) {
          // Mudou de estado sem ter de onde vir (planta nova, ou estava fora do filtro): sai do lobby e vai a pé.
          av.pos.copy(spot.lobby);
          av.away = false;
          av.path = travel(av, null, spot);
        } else {
          av.pos.copy(spot.pos);
          av.away = Boolean(spot.far);
          av.path = [];
        }
      } else if (moved && spot.site) {
        av.path = travel(av, from, spot);
      } else if (moved) {
        av.pos.copy(spot.pos);
      }
      const offline = a.state === "offline";
      if (av.offline !== offline) {
        av.offline = offline;
        av.skin.userData.tint(offline ? 0x8b909b : 0xffffff); // grisé quand sa machine est éteinte
      }
      // Quem trabalha mostra nome e PC; a tarefa fica na lista e no detalhe.
      const html =
        (a.state === "working"
          ? workBubble(a)
          : "") +
        (a.state === "working"
          ? ""
          : `<div class="nm" title="${esc(todayHint(a))}">${a.state === "blocked" ? `<i class="dot blocked"></i>` : ""}<span>${esc(a.name)}</span></div>`);
      if (av.tagEl.dataset.html !== html) {
        av.textEl.innerHTML = html;
        av.tagEl.dataset.html = html;
        remeasure(av.tagEl);
      }
      av.tagEl.dataset.state = a.state; // liseré de la pastille
      av.tagEl.classList.toggle("selected", a.id === selectedId);
      av.tagEl.classList.toggle("dim", offline);
      av.tagEl.classList.toggle("small", a.state === "idle" || offline);
    }
    delights.update();
    drawConf();
    if (mural) showGoals();
    // Monitores acesos só para quem está na mesa trabalhando.
    const byId = new Map(data.agents.map((a) => [a.id, a]));
    for (const s of sites) {
      for (const d of s.p.rooms[0].seats ?? []) {
        const a = d.owner && byId.get(d.owner);
        const on = a?.state === "working";
        const sig = on ? a.id + JSON.stringify(a.work?.[0] ?? null) : "off";
        if (d.sig !== sig) {
          d.sig = sig;
          if (on) discreet ? drawVeil(d, inks(), "") : drawScreen(d, a);
          d.screenMat.emissiveIntensity = on ? 1.1 : 0;
        }
      }
    }
    const byKey = new Map(groupsOf(data).map((g) => [g.key, g.vis.agents]));
    for (const el of counters) {
      const agents = byKey.get(el.dataset.site) ?? vis.agents;
      if (el.dataset.roomNames !== undefined) {
        const w = agents.filter((a) => a.machine === el.dataset.roomNames && a.state === "working");
        el.textContent = w.length ? ` · ${w.slice(0, 3).map((a) => `${a.emoji} ${a.name.length > 18 ? a.name.slice(0, 17) + "…" : a.name}`).join(", ")}${w.length > 3 ? ` +${w.length - 3}` : ""}` : "";
        continue;
      }
      if (["fresh", "rest", "review"].includes(el.dataset.zone)) {
        const idle = agents.filter((a) => a.state === "idle");
        const n = el.dataset.zone === "fresh" ? idle.filter((a) => !workedToday(a)).length
          : el.dataset.zone === "rest" ? idle.filter(workedToday).length
          : idle.filter(workedToday).reduce((t, a) => t + (a.review ?? 0), 0);
        el.textContent = el.dataset.prefix ? (n ? `${el.dataset.prefix}${n}${el.dataset.suffix ?? ""}` : "") : n;
        continue;
      }
      el.textContent = el.dataset.zone
        ? agents.filter((a) => a.state === el.dataset.zone).length
        : agents.filter((a) => a.machine === el.dataset.room && a.state === "working").length;
    }
    for (const l of roomLabels) if (l.text !== l.element.textContent) (l.text = l.element.textContent), remeasure(l.element);
    host.classList.toggle("overview", sites.length > 1 && !focusKey);
    applyMode();
  }

  /** Va voir un agent. Renvoie false s'il n'a pas de place dans la scène. */
  function focus(id) {
    gather();
    const av = avatars.get(id);
    if (!av?.spot) return false; // caché par un filtre : personne à montrer
    if (follow.state?.id === id) return true; // déjà suivi : on ne bouge pas la caméra
    place = null; // on n'est plus dans un lieu de la barre
    onPlace();
    if (mode !== "interior") {
      mode = "interior";
      applyMode();
    }
    const p = av.pos.clone();
    if (nav.walking) {
      // À pied : on vient se placer devant l'agent, du côté dégagé.
      const face = av.spot.kind === "pray" ? new THREE.Vector3(0.5, 0, 0.86) : new THREE.Vector3(-Math.sin(av.spot.rot) * 0.9, 0, Math.abs(Math.cos(av.spot.rot)) * 0.7);
      const s = siteAt(p.x, p.z, 3), eye = p.clone().addScaledVector(face.normalize(), 4.2).setY(p.y + nav.eye);
      if (s) eye.set(THREE.MathUtils.clamp(eye.x, s.ox - s.p.W / 2 + 1.5, s.ox + s.p.W / 2 - 1.5), eye.y, THREE.MathUtils.clamp(eye.z, s.oz - s.p.D / 2 + 1.5, s.oz + s.p.D / 2 - 1.5));
      fly(p.setY(p.y + 1.3), eye);
      return true;
    }
    const off = new THREE.Vector3(5, 8.5, 10), W = host.clientWidth;
    // La fiche s'ouvre à droite : on décale la vue pour garder l'agent au milieu de la place restante.
    if (W > 900) {
      const wide = 2 * off.length() * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect;
      p.add(new THREE.Vector3(off.z, 0, -off.x).normalize().multiplyScalar((229 / W) * wide));
    }
    fly(p, p.clone().add(off));
    return true;
  }

  /** L'agent sous la souris, d'après sa place à l'écran (sans lancer de rayon à chaque mouvement). */
  const feet = new THREE.Vector3(), head = new THREE.Vector3();
  function agentUnder(x, y) {
    const r = renderer.domElement.getBoundingClientRect();
    let best = null, near = Infinity;
    for (const [id, av] of avatars) {
      if (!av.g.visible) continue;
      feet.copy(av.g.position).project(camera);
      if (feet.z > 1) continue;
      head.copy(av.g.position).setY(av.g.position.y + 2.1).project(camera);
      const sx = r.left + ((feet.x + 1) / 2) * r.width, y0 = r.top + ((1 - feet.y) / 2) * r.height, y1 = r.top + ((1 - head.y) / 2) * r.height;
      const w = Math.max(7, (y0 - y1) * 0.3);
      if (Math.abs(x - sx) < w && y < y0 + 4 && y > y1 - 4 && feet.z < near) (best = id), (near = feet.z);
    }
    return best && behindBoard(x, y, r, avatars.get(best).g.position) ? null : best;
  }
  /** Un tableau (mural, accueil ou réunion) se trouve devant ce point, sous la souris. Tous regardent vers la façade. */
  function behindBoard(x, y, r, point) {
    raycaster.setFromCamera(head.set(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2, 0), camera);
    const { origin: o, direction: d } = raycaster.ray, far = o.distanceTo(point) - 0.5;
    return [mural, ...boards, ...confBoards].some((b) => {
      if (!b) return false;
      const c = feet.setFromMatrixPosition(b.mesh.matrixWorld), k = (c.z - o.z) / d.z;
      return k > 0 && k < far && Math.abs(o.x + d.x * k - c.x) < b.w / 2 && Math.abs(o.y + d.y * k - c.y) < b.h / 2;
    });
  }
  let hoverAt = 0;
  renderer.domElement.addEventListener("pointermove", (e) => {
    if (e.buttons || performance.now() - hoverAt < 60) return;
    hoverAt = performance.now();
    const id = mode === "facade" ? null : agentUnder(e.clientX, e.clientY), cat = id ? null : delights.catUnder(e.clientX, e.clientY);
    delights.hover(cat?.id ?? null);
    renderer.domElement.style.cursor = id || cat ? "pointer" : "";
    if (id === hlId) return;
    highlight(id);
  });

  let hlId = null;
  /** Destaca um agente (hover na lista "Trabalhando agora"): etiqueta à frente de tudo. */
  function highlight(id) {
    hlId = id;
    for (const [aid, av] of avatars) av.tagEl.classList.toggle("hl", aid === id);
    declutter();
  }

  function setSelected(id) {
    selectedId = id;
    for (const [aid, av] of avatars) av.tagEl.classList.toggle("selected", aid === id);
  }

  /** Distribui as próximas tarefas agendadas nas camas e atualiza os balões ("em 23 min"). */
  function updateDorm() {
    if (!dormBeds.length) return;
    const next = schedules
      .filter((s) => s.status === "active" && s.nextRunAt)
      .sort((a, b) => a.nextRunAt.localeCompare(b.nextRunAt))
      .slice(0, dormBeds.length);
    const now = Date.now();
    const SKIN = [0xf3c5a6, 0xffd8bc, 0xe2a97a, 0xda9f70, 0xc58558, 0x8c5535];
    for (const b of dormBeds) {
      const s = next[b.idx];
      b.bed.visible = Boolean(s);
      b.bed.userData.schedId = s?.id ?? null;
      if (!s) continue;
      const ag = data?.agents.find((a) => a.id === s.agentId);
      const h = hueOf(ag?.name ?? s.title);
      b.blanket.material.color.setHSL(isMuslim() ? 0.1 + h * 0.28 : h, isMuslim() ? 0.3 : 0.32, isMuslim() ? 0.5 : 0.56);
      b.head.material.color.setHex(ag?.look?.skin ?? SKIN[Math.floor(h * 997) % SKIN.length]);
      const when = new Date(s.nextRunAt);
      const mins = Math.round((when - now) / 60000);
      const rel = mins <= 0 ? "maintenant" : mins < 60 ? `dans ${mins} min` : mins < 1440 ? `dans ${Math.floor(mins / 60)} h ${mins % 60 ? `${mins % 60} min` : ""}` : `dans ${Math.round(mins / 1440)} j`;
      const hm = when.toLocaleString(LOCALE, { timeZone: TZ, ...(mins < 1440 ? {} : { day: "2-digit", month: "2-digit" }), hour: "2-digit", minute: "2-digit" });
      const soon = mins <= 15;
      b.soon = soon;
      const html = `<div class="al-time ${soon ? "soon" : ""}">${esc(hm)}, ${esc(rel)}</div><div class="al-title">${esc(s.title)}</div><div class="al-who">${esc(ag?.name ?? "—")}</div>`;
      if (b.el.dataset.html !== html) {
        b.el.innerHTML = html;
        b.el.dataset.html = html;
        remeasure(b.el);
      }
    }
  }

  // TV da recepção com as próximas tarefas agendadas.
  /** Telão (w × h em metros) com moldura fina; a resolução acompanha o tamanho. */
  function makeBoard(w, h) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(w * 160);
    canvas.height = Math.round(h * 160);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const g = new THREE.Group();
    g.add(isMuslim() ? woodFrame(w, h) : box(w + 0.3, h + 0.3, 0.2, mat(0x111418, { metalness: 0.4, roughness: 0.35 })));
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    screen.position.z = 0.11;
    g.add(screen);
    g.userData.isBoard = true;
    return { mesh: g, canvas, tex, w, h };
  }

  /** Telões das salas de reunião: cada um mostra a reunião da sua sala (ou "sala livre"). */
  function drawConf() {
    for (const s of sites) for (const C of s.p.confs ?? []) if (C.board) drawConfBoard(C.board, C.meetings ?? []);
  }

  function drawConfBoard(board, meetings) {
    const m = meetings[0], many = meetings.length > 1 ? meetings.length : 0;
    const names = new Map((data?.agents ?? []).map((a) => [a.id, a]));
    const [n, unit] = lasting(Date.now() - new Date(m?.createdAt ?? Date.now()));
    const sig = JSON.stringify([Boolean(board.far), many && meetings.map((x) => [x.identifier, x.title]), m ? [m.id, m.title, m.agents, m.status, board.far ? n + unit : m.agents.map((id) => names.get(id)?.name)] : null]);
    if (sig === board.sig) return;
    board.sig = sig;
    if (discreet) return drawVeil(board, inks(), "Réunion");
    if (board.far) return drawGlance(board, many ? { items: [{ n: many, label: "réunions ici", tone: "time" }] } : m ? { title: m.identifier ?? "Réunion", items: [{ n: m.agents.length, label: m.agents.length > 1 ? "agents" : "agent", tone: "time" }, { n, label: unit, tone: "head" }] } : { items: [{ n: "Libre", label: "salle de réunion", tone: "head" }] }, inks());
    const x = board.canvas.getContext("2d");
    const { width: w, height: h } = board.canvas;
    const u = h / 504;
    const ink = inks();
    /** Le texte, coupé s'il dépasse. */
    const cut = (full, max) => {
      let t = full;
      while (t.length > 3 && x.measureText(t).width > max) t = t.slice(0, -2);
      return t === full ? t : t + "…";
    };
    x.fillStyle = ink.bg;
    x.fillRect(0, 0, w, h);
    x.textBaseline = "middle";
    if (!m) {
      x.fillStyle = ink.head;
      x.font = `bold ${54 * u}px system-ui, sans-serif`;
      x.fillText("Salle libre", 40 * u, 110 * u);
      x.fillStyle = ink.dim;
      x.font = `${34 * u}px system-ui, sans-serif`;
      x.fillText("Clique sur cet écran pour réunir", 40 * u, 220 * u);
      x.fillText("plusieurs agents sur une tâche.", 40 * u, 270 * u);
    } else if (many) {
      x.fillStyle = ink.head;
      x.font = `bold ${50 * u}px system-ui, sans-serif`;
      x.fillText(`${many} réunions ici`, 40 * u, 70 * u);
      x.fillStyle = ink.text;
      x.font = `${36 * u}px system-ui, sans-serif`;
      const shown = many > 6 ? 5 : many;
      meetings.slice(0, shown).forEach((it, i) => x.fillText(cut(`${it.identifier ? it.identifier + " · " : ""}${it.title}`, w - 80 * u), 40 * u, (150 + i * 60) * u));
      if (many > shown) x.fillText(`et ${many - shown} autres`, 40 * u, (150 + shown * 60) * u);
    } else {
      x.fillStyle = ink.head;
      x.font = `bold ${36 * u}px system-ui, sans-serif`;
      x.fillText("Réunion en cours", 40 * u, 60 * u);
      x.fillStyle = ink.text;
      x.font = `bold ${50 * u}px system-ui, sans-serif`;
      x.fillText(cut(`${m.identifier ? m.identifier + " · " : ""}${m.title}`, w - 80 * u), 40 * u, 140 * u);
      x.font = `${32 * u}px system-ui, sans-serif`;
      m.agents.slice(0, 8).forEach((id, i) => {
        const a = names.get(id);
        x.fillStyle = id === m.coordinator ? ink.time : ink.text;
        const col = i % 2, row = Math.floor(i / 2);
        let n = a?.name ?? "?";
        while (n.length > 3 && x.measureText(n).width > w / 2 - 60 * u) n = n.slice(0, -2);
        x.fillText(n, 40 * u + col * (w / 2), 220 * u + row * 62 * u);
      });
    }
    x.textBaseline = "alphabetic";
    board.tex.needsUpdate = true;
  }

  // En mode photo, rien à lire : le tableau est uni (voir photo-draw.js).
  const showBoard = (b) => (discreet ? drawVeil(b, inks()) : drawOne(b)), showGoals = () => (discreet ? drawVeil(mural, inks()) : drawMural(mural, muralOf(data), inks()));
  function drawBoard() {
    for (const b of boards) showBoard(b);
  }

  /** Próximas execuções: horário grande, título e agente; destaca o que roda em menos de 1 h. */
  function drawOne(board) {
    if (board.far) {
      const at = schedules.filter((s) => s.status === "active" && s.nextRunAt).map((s) => new Date(s.nextRunAt)), day = (d) => d.toLocaleDateString("en-CA", { timeZone: TZ }), today = day(new Date());
      const n = at.filter((d) => day(d) === today).length, soon = at.filter((d) => d - Date.now() < 3_600_000).length;
      return drawGlance(board, { items: [{ n: at.length ? new Date(Math.min(...at)).toLocaleTimeString(LOCALE, { timeZone: TZ, hour: "2-digit", minute: "2-digit" }) : "–", label: "prochaine tâche", tone: "time", wide: 1.7 }, { n: soon, label: "dans l’heure", tone: "head" }, { n, label: "aujourd’hui", tone: "head" }] }, inks());
    }
    const x = board.canvas.getContext("2d");
    const { width: w, height: h } = board.canvas;
    const u = h / 720; // escala das letras
    const pad = 40 * u;
    const ink = inks();
    x.fillStyle = ink.bg;
    x.fillRect(0, 0, w, h);
    x.fillStyle = ink.head;
    x.font = `bold ${56 * u}px system-ui, sans-serif`;
    x.textBaseline = "middle";
    x.fillText("Prochaines tâches planifiées", pad, 62 * u);
    x.fillStyle = "#8fb3d1";
    x.font = `${36 * u}px system-ui, sans-serif`;
    const now = new Date().toLocaleTimeString(LOCALE, { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
    x.textAlign = "right";
    x.fillText(now, w - pad, 62 * u);
    x.textAlign = "left";
    const names = new Map((data?.agents ?? []).map((a) => [a.id, a.name]));
    const ROWS = 6;
    const rowH = (h - 130 * u) / ROWS;
    const next = schedules.filter((s) => s.status === "active" && s.nextRunAt).slice(0, ROWS);
    const tz = { timeZone: TZ };
    const todayStr = new Date().toLocaleDateString(LOCALE, { ...tz, day: "2-digit", month: "2-digit" });
    const fit = (str, max) => {
      if (x.measureText(str).width <= max) return str;
      while (str.length > 1 && x.measureText(str + "…").width > max) str = str.slice(0, -1);
      return str + "…";
    };
    next.forEach((s, i) => {
      const top = 115 * u + i * rowH;
      const when = new Date(s.nextRunAt);
      const day = when.toLocaleDateString(LOCALE, { ...tz, day: "2-digit", month: "2-digit" });
      const hm = when.toLocaleTimeString(LOCALE, { ...tz, hour: "2-digit", minute: "2-digit" });
      const soon = when - Date.now() < 60 * 60_000;
      x.fillStyle = soon ? ink.soon : ink.row;
      x.fillRect(pad * 0.6, top + 4 * u, w - pad * 1.2, rowH - 8 * u);
      const mid = top + rowH / 2;
      x.fillStyle = ink.time;
      x.font = `bold ${52 * u}px ui-monospace, monospace`;
      x.fillText(hm, pad, mid - (day === todayStr ? 0 : 12 * u));
      const timeW = 190 * u;
      if (day !== todayStr) {
        x.fillStyle = "#8fb3d1";
        x.font = `${24 * u}px system-ui, sans-serif`;
        x.fillText(day, pad, mid + 28 * u);
      }
      const tx = pad + timeW;
      x.fillStyle = ink.text;
      x.font = `600 ${40 * u}px system-ui, sans-serif`;
      x.fillText(fit(s.title, w - tx - pad), tx, mid - 18 * u);
      x.fillStyle = ink.dim;
      x.font = `${30 * u}px system-ui, sans-serif`;
      x.fillText(fit(names.get(s.agentId) ?? "", w - tx - pad), tx, mid + 22 * u);
    });
    if (!next.length) {
      x.fillStyle = "#8fb3d1";
      x.font = `${40 * u}px system-ui, sans-serif`;
      x.fillText("Aucune tâche planifiée active.", pad, 200 * u);
    }
    x.textBaseline = "alphabetic";
    board.tex.needsUpdate = true;
  }
  /** Chaque tableau passe à ses gros chiffres quand sa liste devient trop petite à l'écran. */
  const boardAt = new THREE.Vector3(), LETTER = { mural: 0.2, board: 0.25, conf: 0.19 };
  function watch(b, letter, redraw) {
    const far = !film && tooSmall(letter, boardAt.setFromMatrixPosition(b.mesh.matrixWorld).distanceTo(camera.position), host.clientHeight, Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), b.far);
    if (far !== Boolean(b.far)) (b.far = far), redraw(b);
  }
  function watchBoards() {
    if (!data) return;
    if (mural) watch(mural, LETTER.mural, showGoals);
    for (const b of boards) watch(b, LETTER.board, showBoard);
    for (const b of confBoards) watch(b, LETTER.conf, drawConf);
  }
  // O relógio e o destaque de "menos de 1 h" mudam sem novos dados.
  setInterval(() => (drawBoard(), still() && loop.wake()), 30_000); // immobile, la scène reprend l'heure et la lumière au passage
  const drawVerses = () => verses.forEach(drawVerse);
  setInterval(drawVerses, 60_000); // un nouveau verset à minuit

  // Carte graphique perdue (sortie de veille, pilote mis à jour, mémoire pleine) : la page le dit. Si elle revient,
  // les copies des formes ont été libérées : on recharge la page, quand l'utilisateur a fini d'écrire. Une seule
  // fois de suite : une machine à court de mémoire rechargerait sans fin.
  let lost = false, again = false;
  const LOST_KEY = "painel-3d-perdue";
  renderer.domElement.addEventListener("webglcontextlost", () => {
    (lost = true), (again = Date.now() - Number(sessionStorage.getItem(LOST_KEY) ?? 0) < 600_000);
    loop.pause(true), onLost(again);
  });
  renderer.domElement.addEventListener("webglcontextrestored", () => {
    if (again) return;
    const busy = () => document.querySelector("dialog[open]") || [...document.querySelectorAll("textarea, form input:not([type=checkbox])")].some((e) => e.checkVisibility() && e.value !== e.defaultValue);
    const reload = () => (busy() ? setTimeout(reload, 2000) : (sessionStorage.setItem(LOST_KEY, Date.now()), location.reload()));
    reload();
  });

  const raycaster = new THREE.Raycaster();
  raycaster.layers.enable(HIDDEN_LAYER);
  // Clique = soltar o mouse quase no mesmo lugar (arrastar gira a câmera, não clica).
  let downAt = null;
  renderer.domElement.addEventListener("pointerdown", (e) => (downAt = { x: e.clientX, y: e.clientY }));
  renderer.domElement.addEventListener("click", (e) => {
    if (downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 6) return;
    const cat = delights.catUnder(e.clientX, e.clientY);
    if (cat && !(mode === "interior" && agentUnder(e.clientX, e.clientY))) return delights.pet(cat.id), onCat({ id: cat.id, x: e.clientX, y: e.clientY, size: cat.size });
    if (mode !== "interior") {
      const day = bedUnder(e);
      if (day) return onBed(day);
      const p = nav.walking && floorPoint(e); // dehors, à pied : on va où l'on clique
      return void (p && nav.goTo(p));
    }
    const r = renderer.domElement.getBoundingClientRect();
    raycaster.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    const targets = [...avatars.values()].map((a) => a.g);
    for (const s of sites) targets.push(...reach(s.group));
    if (annex) targets.push(...reach(annex.group));
    // L'agent annoncé au survol est celui qu'on ouvre, même s'il est penché ou prosterné.
    const over = agentUnder(e.clientX, e.clientY);
    for (const hit of raycaster.intersectObjects(targets, true)) {
      let o = hit.object;
      while (o && !o.userData.agentId && !o.userData.schedId && !o.userData.isDesk && !o.userData.isBoard && !o.userData.isMural && !o.userData.isConf && !o.userData.isVerse) o = o.parent;
      if (over && o && !o.userData.isDesk) return pick(over);
      if (o?.userData.isConf) return onConf();
      // Telão: abre a agenda completa, com letra de tela.
      if (o?.userData.isBoard) return onBoard();
      if (o?.userData.isMural) return onMural();
      if (o?.userData.isVerse) return onVerse();
      if (o?.userData.schedId) return onSelectSchedule(o.userData.schedId);
      // Mesa/cadeira: menu de ações da mesa (dono + escolher outro agente).
      if (o?.userData.isDesk) return onSpot({ agentId: o.userData.seat?.owner ?? o.userData.agentId ?? null, x: e.clientX, y: e.clientY });
      if (o) return pick(o.userData.agentId);
      // vidro/piso sem dono: continua procurando algo atrás
    }
    if (over) return pick(over);
    const p = floorPoint(e);
    if (nav.walking && p) nav.goTo(p);
  });
  /** Jour de la plate-bande du jardin sous la souris, si aucun bâtiment n'est devant. */
  function bedUnder(e) {
    const g = rio.garden;
    if (!g) return null;
    const r = renderer.domElement.getBoundingClientRect(), v = new THREE.Vector3();
    raycaster.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    const { ray } = raycaster, p = ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.4), new THREE.Vector3()), far = p?.distanceTo(ray.origin);
    if (!p || far > 90) return null;
    const hidden = sites.some((s) => ray.intersectBox(new THREE.Box3(new THREE.Vector3(s.ox - s.p.W / 2, 0, s.oz - s.p.D / 2), new THREE.Vector3(s.ox + s.p.W / 2, ELEV + 3, s.oz + s.p.D / 2)), v) && v.distanceTo(ray.origin) < far);
    return hidden ? null : dayAt(p.x - g.x, p.z - g.z);
  }
  /** Point du sol sous la souris (étage ou rue). */
  function floorPoint(e) {
    const r = renderer.domElement.getBoundingClientRect();
    raycaster.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    const hit = (y) => raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), new THREE.Vector3());
    if (nav.walking) return hit(nav.body.y - nav.eye);
    const top = hit(ELEV);
    if (top && siteAt(top.x, top.z, 1)) return top;
    const street = hit(0.5);
    return street && street.x > WORLD.x0 && street.x < WORLD.x1 && street.z > WORLD.z0 && street.z < WORLD.z1 ? street : null;
  }
  // Double-clic : s'approcher de cet endroit.
  renderer.domElement.addEventListener("dblclick", (e) => {
    if (nav.walking) return;
    const p = floorPoint(e);
    if (!p) return;
    const off = camera.position.clone().sub(controls.target);
    off.setLength(Math.max(11, Math.min(off.length() * 0.45, 60)));
    if (p.y > 1 && mode === "facade") return setMode("interior");
    fly(p, p.clone().add(off));
  });

  // ---------- Lieux ----------
  /** Lieux où aller en un clic : { id, label, icon, group }. */
  function places() {
    const p = sites[0]?.p, muslim = isMuslim();
    if (!p) return [];
    const all = { x0: bounds.x0, x1: bounds.x1, z0: bounds.z0, z1: bounds.z1 };
    const room = (r) => () => showRoom(sites[0], r);
    /** Dehors : cadre d'en haut (cible, caméra) ou point de vue à pied (yeux, regard). */
    const outside = (target, cam, eye, look) => () => {
      mode = "facade";
      applyMode();
      const V = (a) => new THREE.Vector3(...a);
      if (nav.walking) fly(V(look), V([eye[0], rio.groundAt(eye[0], eye[1]) + nav.eye, eye[1]]));
      else fly(V(target), V(cam));
    };
    const list = [
      { id: "tout", label: "Bureau", icon: "building-2", go: () => setMode("interior") },
      { id: "travail", label: "Postes", icon: "laptop", go: room(p.rooms[0]) },
      { id: "tableau", label: "Tableau", icon: "clipboard-list", go: () => showMural() },
      { id: "repos", label: muslim ? "Prière" : "Repos", icon: muslim ? "mosque" : "sofa", go: room(p.rest) },
      ...(p.basin ? [{ id: "ablutions", label: "Ablutions", icon: "droplets", go: () => showPatio(p.basin.x, 6) }] : []),
      { id: "salon", label: muslim ? "Salon de thé" : "Pause", icon: "coffee", go: room(p.lounge) },
      { id: "reunion", label: "Réunion", icon: "users-round", go: room(p.confs[0]) },
      ...(p.dorm ? [{ id: "dortoir", label: "Dortoir", icon: "bed-double", go: room(p.dorm) }] : []),
      { id: "chat", label: "Chat", icon: "cat", go: showCat },
      { id: "facade", label: "Façade", icon: "landmark", outside: true, go: () => setMode("facade") },
    ];
    const g = rio.pasture;
    if (muslim) list.push(
      { id: "mosquee", label: "Mosquée", icon: "moon-star", outside: true, go: rite?.where === "mosquee" ? showCourt : outside([-105, 23, -120], [-68, 25, -36], [-91, -66], [-110, 21, -112]) },
      ...(g ? [{ id: "moutons", label: "Moutons", icon: "sheep", outside: true, go: outside([g.x - 2, 1, g.z + 4], [g.x + 12, 17, g.z + 36], [g.x - 4, g.z + 21], [g.x + 1, 1.2, g.z]) }] : []),
      ...(rio.souk ? [{ id: "souk", label: "Souk", icon: "store", outside: true, go: () => outside([rio.souk.x, 1.4, rio.souk.z + 8], [rio.souk.x - 2.5, 13, rio.souk.z + 45], [rio.souk.x, rio.souk.z + 25], [rio.souk.x, 1.4, rio.souk.z])() }] : []),
      ...(rio.garden ? [{ id: "jardin", label: "Jardin", icon: "flower-2", outside: true, go: () => outside([rio.garden.x, 0, rio.garden.z + 7], [rio.garden.x, 31, rio.garden.z + 45], [rio.garden.x + 1.2, rio.garden.z + 23.2], [rio.garden.x + 1.2, 1.3, rio.garden.z + 8])() }] : []),
      ...(rio.trail ? [{ id: "caravane", label: "Caravane", icon: "camel", outside: true, go: showCaravan }] : []),
    );
    list.push({ id: "plage", label: "Plage", icon: "tree-palm", outside: true, go: outside([22, 1, 62], [62, 20, 96], [34, 70], [-8, 3, 62]) });
    return THEME.city ? list : list.filter((x) => !x.outside || x.id === "facade");
  }
  /** Va au-devant de la caravane, où qu'elle soit sur son chemin. */
  function showCaravan() {
    if (!rio.caravan) return;
    mode = "facade";
    applyMode();
    const p = rio.caravan.ahead(clock.getElapsedTime() - frozen), fx = -Math.sin(p.a), fz = -Math.cos(p.a), sea = fx > 0 ? -1 : 1;
    const look = new THREE.Vector3(p.x + fx * 6, 1.6, p.z + fz * 6), walk = nav.walking;
    const spot = (side, ahead, far) => [p.x + fx * ahead - fz * side * far, p.z + fz * ahead + fx * side * far];
    // Du côté de la mer si la vue est libre, sinon de l'autre côté, sinon depuis la piste.
    const free = ([x, z]) => [0.35, 0.7, 1].every((k) => rio.canWalk(look.x + (x - look.x) * k, look.z + (z - look.z) * k) && !siteAt(look.x + (x - look.x) * k, look.z + (z - look.z) * k, 1));
    const tries = walk ? [[sea, 13, 7], [-sea, 13, 7], [sea, 15, 3]] : [[sea, 16, 17], [-sea, 16, 17], [sea, 16, 9], [-sea, 16, 9], [sea, 20, 3]];
    const [x, z] = tries.map((a) => spot(...a)).find(free) ?? spot(sea, 20, 1.5);
    fly(look, new THREE.Vector3(x, walk ? nav.eye : 10, z));
  }
  /** Vue rapprochée du patio, autour de l'abscisse x (repère du bâtiment). */
  function showPatio(x, half) {
    const s = sites[0], row = s.p.rows[1], X = s.ox - s.p.W / 2 + x, z = s.oz - s.p.D / 2 + row.lane + row.gap / 2;
    mode = "interior";
    applyMode();
    // De côté, dans l'axe du patio : les murs de la première rangée ne gênent pas.
    const side = x > s.p.W / 2 ? -1 : 1;
    if (nav.walking) return fly(new THREE.Vector3(X, ELEV + 1.1, z), new THREE.Vector3(X + side * 6.5, ELEV + 0.1 + nav.eye, z - 2.4));
    fly(new THREE.Vector3(X, ELEV + 0.7, z), half > 10 ? new THREE.Vector3(X, ELEV + half * 1.75, z + half * 0.72) : new THREE.Vector3(X + side * half * 1.45, ELEV + half * 1.35, z + 0.6));
  }
  /** Face au tableau mural, assez près pour le lire. */
  function showMural() {
    if (!mural) return;
    mode = "interior";
    applyMode();
    const c = mural.mesh.getWorldPosition(new THREE.Vector3());
    // Tout le tableau tient à l'écran, quelle que soit la forme de la fenêtre.
    const half = Math.tan(THREE.MathUtils.degToRad(nav.walking ? 31 : 20)), dist = Math.max(4.9 / 2 / half, 11 / 2 / (half * camera.aspect)) * 1.12;
    fly(c, nav.walking ? new THREE.Vector3(c.x, ELEV + 0.1 + nav.eye, c.z + dist) : new THREE.Vector3(c.x, c.y + (isMuslim() ? 7.6 : 0.3), c.z + dist)); // au-dessus de la porte et de son croissant, ou sous la lampe des tables
  }
  /** S'approche du chat du bâtiment, où qu'il soit. */
  function showCat() {
    const c = cats.list[0];
    if (!c) return;
    mode = "interior";
    applyMode();
    const look = new THREE.Vector3(c.x, c.y + 0.35, c.z);
    fly(look, nav.walking ? new THREE.Vector3(c.x + 2.6, ELEV + 0.1 + nav.eye, c.z + 2.2) : new THREE.Vector3(c.x + 2.2, c.y + 4.6, c.z + 4.2));
  }
  /** Dans la cour de la grande mosquée, derrière les rangs ou à côté du minbar. */
  function showCourt() {
    const court = rio.jumua;
    if (!court) return;
    mode = "facade";
    applyMode();
    court.root.updateWorldMatrix(true, false);
    const v = (x, y, z) => court.root.localToWorld(new THREE.Vector3(x, y, z));
    if (nav.walking) fly(v(1, 4, 0), v(9, court.floor + nav.eye, 12.5));
    else fly(v(0.5, 3, 4), v(12, 13.5, 23));
  }
  function goTo(id) {
    const to = places().find((x) => x.id === id);
    if (!to) return;
    if (to.outside && id !== "facade") rio.finish(); // on y va : le décor doit être là
    to.go();
    place = id;
    onPlace();
  }
  /** Visite à pied : on part devant les postes de travail, ou du sol sous la caméra. */
  function walk(on) {
    if (on === nav.walking) return;
    if (!on) return setMode("interior");
    const last = place;
    nav.setWalking(true);
    if (last && last !== "tout" && last !== "facade") return goTo(last);
    const s = sites[0];
    mode = "interior";
    applyMode();
    const r = s.p.rows[0], x = s.ox - s.p.W / 2 + (r.cross[1] ?? s.p.W / 2), z = s.oz - s.p.D / 2, y = ELEV + 0.1 + nav.eye;
    fly(new THREE.Vector3(x, y - 0.6, z + r.z0 - 4), new THREE.Vector3(x, y, z + s.p.D - (nav.behind ? 5.4 : 1.6))); // de dos, la caméra reste devant les lanternes de la terrasse
    onPlace();
  }

  // Mode photo (photo.js) : output = taille demandée pour l'image, onFrame = appelé juste après chaque dessin.
  let output = null, onFrame = null, discreet = false;
  function resize() {
    const { clientWidth: w, clientHeight: h } = host;
    if (!w || !h) return;
    const sharp = renderer.getPixelRatio();
    view.resize(...(output ? output.map((v) => v / sharp) : [w, h]));
    css.setSize(w, h);
    if (Math.abs(camera.aspect - w / h) < 1e-6) return;
    turned ??= camera.aspect, clearTimeout(waiting_), (waiting_ = setTimeout(reframeView, 250));
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  let turned = null, waiting_ = 0; // forme de l'écran avant qu'il change, et attente de sa forme finale
  /** Écran tourné, fenêtre bien plus large ou étroite : on recadre le lieu choisi, si l'on n'a pas bougé depuis. */
  function reframeView() {
    const k = camera.aspect / turned;
    turned = null;
    if (place && Math.max(k, 1 / k) > 1.2 && !nav.walking && !film && !follow.state && !output) goTo(place);
  }
  new ResizeObserver(() => (resize(), loop.wake())).observe(host); // la page vide l'image : on redessine tout de suite
  resize();
  /** Fenêtre glissée sur un écran plus fin ou moins fin, à taille égale : l'image suit. */
  const followScreen = () => matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener("change", () => (resize(), loop.wake(), followScreen()), { once: true });
  followScreen();

  // Étiquettes : pastille de loin, nom de près, jamais en pile (voir tags.js).
  let lastDeclutter = 0, farAway = -1;
  const firstName = (n) => String(n ?? "").split(/[\s—–-]+/)[0];
  const hello = () => {
    if (isMuslim()) return "Salam aleykoum";
    const h = Number(new Date().toLocaleString("en-US", { timeZone: TZ, hour: "numeric", hour12: false }));
    return h < 12 ? "Bonjour" : h < 18 ? "Bon après-midi" : "Bonsoir";
  };
  /** Balão + aceno por ~3 s; turnTo = para onde virar a cabeça (sentado). */
  function say(who, text, turnTo, t) {
    if (replaying) return;
    who.greetUntil = t + 3.2;
    who.greetTurn = 0;
    if (turnTo && who.spot) {
      const d = turnTo.clone().sub(who.pos).applyAxisAngle(new THREE.Vector3(0, 1, 0), -who.spot.rot);
      who.greetTurn = Math.max(-0.9, Math.min(0.9, Math.atan2(-d.x, -d.z)));
    }
    who.tagEl.dataset.greet = text;
    who.tagEl.classList.add("greet");
  }
  // Chats, émotions, colis, souvenirs, fêtes et surprise du jour.
  const delights = createDelights({
    scene, camera, host, dom: renderer.domElement, elev: ELEV, cats, avatars, rio, say, sites: () => sites, data: () => data, rite: () => rite, muslim: isMuslim,
    paused: () => replaying || Boolean(film), still: () => still(), inside: () => mode !== "facade", walking: () => nav.walking, focus: () => (nav.walking ? camera.position : controls.target), light: () => view.level === "eco", discreet: () => discreet,
    onSurprise,
    /** Va voir un endroit ; outside = depuis la rue ou le ciel, sinon dans le bureau. */
    look(target, from, outside = false) {
      mode = outside ? "facade" : "interior", (place = null);
      if (nav.walking && !outside) from = [from[0], ELEV + 0.1 + nav.eye, from[2]]; // à pied, on reste au sol
      applyMode(), fly(new THREE.Vector3(...target), new THREE.Vector3(...from)), onPlace();
    },
  });
  // Salutations en se croisant, et conversations autour du thé.
  const HUSH = new Set(["pray", "wash", "sermon", "listen", "teach", "study", "sleep", "visit", "meet"]);
  const chatter = createChatter({
    say,
    quiet: (av) => !av.spot || !av.g.visible || HUSH.has(av.spot.kind) || Boolean(rite?.phase === "prayer" || rite?.phase === "khutba" || rite?.phase === "tarawih") || visits.get(av.agent?.id) !== null,
    ctx: () => {
      const n = isMuslim() ? rites.state().next : null;
      return { agents: data?.agents ?? [], meetings: data?.meetings ?? [], muslim: isMuslim(), tea: !isMuslim() || rite?.tea || rite?.where === "table", sky, hour: Number(new Date().toLocaleString("en-US", { timeZone: TZ, hour: "numeric", hourCycle: "h23" })), next: n && { label: n.label, minutes: Math.round((n.at - Date.now()) / 60_000) } };
    },
  });
  /** Un agent arrive devant toi : il salue et dit pourquoi il est venu. */
  function receive(av, t) {
    const v = visits.arrived(av.agent?.id);
    if (!v) return;
    say(av, phrase(v, isMuslim()), null, t);
    av.tagEl.classList.add("visit");
  }
  const seatedAt = (list, exceptId) =>
    list
      .filter((o) => o.owner && o.owner !== exceptId)
      .map((o) => avatars.get(o.owner))
      .filter((n) => n && !n.path.length && n.spot?.seat);

  /** Entrou na área de trabalho: os colegas mais próximos acenam. */
  function greetRoom(av, t) {
    const seated = seatedAt(av.spot.seat.list, av.agent?.id)
      .sort((x, y) => x.pos.distanceToSquared(av.pos) - y.pos.distanceToSquared(av.pos))
      .slice(0, 3);
    if (!seated.length) return;
    const hi = hello();
    say(av, seated.length > 1 ? `${hi}, tout le monde !` : `${hi}, ${firstName(seated[0].agent?.name)} !`, null, t);
    const back = isMuslim() ? "Wa aleykoum salam" : hi;
    seated.forEach((n, i) => say(n, i ? back : `${back}, ${firstName(av.agent?.name)} !`, av.pos, t));
  }

  /** Sentou: cumprimenta os vizinhos de lado (e o da frente), que respondem. */
  function greet(av, t) {
    const st = av.spot.seat;
    const near = seatedAt(
      st.list.filter((o) => o.bench === st.bench && ((o.side === st.side && Math.abs(o.col - st.col) === 1) || (o.side !== st.side && o.col === st.col))),
      av.agent?.id,
    );
    if (!near.length) return;
    say(av, `${isMuslim() ? "Salam" : "Salut"}, ${firstName(near[0].agent?.name)} !`, near[0].pos, t);
    near.forEach((n, i) => say(n, i ? (isMuslim() ? "Wa aleykoum salam" : "Bonjour") : `${isMuslim() ? "Wa aleykoum salam" : "Bonjour"}, ${firstName(av.agent?.name)} !`, av.pos, t));
  }

  /**
   * Chemin entre deux places : on sort par l'entrée de la place actuelle, on suit les allées
   * (jamais à travers une salle), puis on entre par le chemin de la destination.
   */
  const HALL = new Set(["pray", "teach", "study"]); // dans la salle de prière
  function route(from, to, start) {
    const { p, ox, oz } = to.site, x0 = ox - p.W / 2, z0 = oz - p.D / 2;
    const copy = (v) => Object.assign(v.clone(), { door: v.door });
    const same = from?.site === to.site;
    // D'un tapis à un autre : on passe derrière les rangs, sans ressortir de la salle.
    if (same && from.kind === "pray" && to.kind === "pray") {
      const [, aisleA, backA] = from.entry, [, aisleB, backB] = to.entry;
      return [backA, ...(from.row === to.row ? [] : [aisleA, aisleB]), backB, to.pos].map((v) => v.clone());
    }
    // Entre les tapis et le cercle de science : tout droit, sans ressortir non plus.
    if (same && HALL.has(from.kind) && HALL.has(to.kind)) return [to.pos.clone()];
    const exit = same && from.entry ? [...from.entry].reverse() : [];
    const entry = to.entry ?? [];
    const out = exit[exit.length - 1] ?? start, door = entry[0] ?? to.pos;
    const lanes = lanePath(p, rowAt(p, out.z - z0 - 1), out.x - x0, rowAt(p, door.z - z0 - 1), door.x - x0);
    return [...exit.map(copy), ...lanes.map(([x, z]) => new THREE.Vector3(x0 + x, ELEV + 0.1, z0 + z)), ...entry.map(copy), to.pos.clone()];
  }

  /**
   * Comme route(), mais sait aussi aller à la grande mosquée et en revenir : l'agent sort par
   * l'accueil et réapparaît au portail (point marqué « jump »).
   */
  function travel(av, from, to) {
    const still = !av.path.length, copy = (v) => v.clone();
    const jump = (v, where) => Object.assign(v.clone(), { jump: where.clone() });
    if (to.far) {
      if (av.away) return from?.far && still && from.kind === "sermon" ? [...[...from.entry].reverse().slice(0, 1).map(copy), to.pos.clone()] : [to.pos.clone()];
      const way = route(still ? from : null, { site: to.site, pos: to.lobby }, av.pos);
      return [...way.slice(0, -1), jump(to.lobby, to.gate), ...to.entry.slice(1).map(copy), to.pos.clone()];
    }
    if (av.away) return [...(still && from?.entry ? [...from.entry].reverse().map(copy) : []), jump(from?.gate ?? av.pos, to.lobby), ...route(null, to, to.lobby)];
    return route(still ? from : null, to, av.pos);
  }

  const faceOf = (id) => avatars.get(id)?.agent && face(avatars.get(id).agent);
  const declutter = () => placeTags(world.labels, { faceOf, far: host.classList.contains("far"), tiny: host.classList.contains("very-far"), names: Boolean(filterIds) && filterIds.size <= 10 });

  const greeting = (av, t) => (delights.claps(av) ? { clap: true } : av.greetUntil && t < av.greetUntil ? { turn: av.greetTurn ?? 0, heart: isMuslim() } : null);
  /** Tourne vers l'angle voulu par le chemin le plus court. */
  function turnTo(g, angle, dt) {
    const d = Math.atan2(Math.sin(angle - g.rotation.y), Math.cos(angle - g.rotation.y));
    g.rotation.y += d * (1 - Math.exp(-dt * 9));
  }

  /** Un geste ; quand tout est immobile, il remplace le précédent d'un coup, sans fondu. */
  function gesture(av, kind, ...how) {
    if (av.kind !== kind && still()) av.kind = null;
    animate(av, kind, ...how);
  }
  /** Sur un tapis : la prière en commun à l'heure dite, sinon dhikr et invocations (ou la prière en boucle, au choix). */
  function prayWith(av, t, seed) {
    const clock = still() ? 0 : rite?.elapsed; // immobile : debout, au début de la prière
    if (rite?.phase === "prayer") gesture(av, "salat", t, av.spot.lag, { clock, rakaas: rite.prayer.rakaa });
    else if (rite?.phase === "tarawih") gesture(av, "pray", t, av.spot.lag, { clock });
    else {
      // Entre deux prières, chacun à son rythme : lecture du Coran, dhikr et invocations, ou prière.
      const { act, clock } = waiting(rite?.between, t, (seed * 0.618) % 1, Boolean(rite?.phase));
      if (act === "salat") gesture(av, act, t, 0.5, { clock });
      else if (act === "pray") gesture(av, act, t, av.spot.lag);
      else gesture(av, act, t, seed, { greet: greeting(av, t) });
    }
  }
  /** Hauteur du sol sous un point d'un bâtiment (repère du bâtiment). */
  const FLOOR_Y = { work: 0.18, conf: 0.18, rest: 0.17 };
  function floorAt(p, x, z) {
    for (const r of p.all) if (x > r.x && x < r.x + r.w && z > r.z && z < r.z + r.d) return r.prayer ? 0.16 : (FLOOR_Y[r.kind] ?? (isMuslim() ? 0.17 : 0.16));
    if (oneFloor()) return 0.16;
    const i = p.rows.findIndex((r) => Math.abs(z - r.lane) < 1);
    if (i > 0) return isMuslim() ? 0.1 : 0.145; // tapis de l'allée
    const patio = p.rows[1];
    return patio && z > patio.z1 + 1.9 && z < p.rows[0].z0 && x > 4.6 && x < p.W - 4.6 ? 0.15 : 0.1;
  }
  /** Ce qu'il faut ajouter à la position pour que les semelles soient posées sur le sol. */
  function liftOf(av) {
    const { spot, pos } = av, s = spot.site, there = !av.path.length, foot = av.robot ? 0 : SOLE;
    if (av.away || !s) return foot + (there && spot.kind !== "sermon" ? 0.035 : 0);
    const floor = there && HALL.has(spot.kind) ? 0.19 : there && spot.kind === "eat" ? 0.18 : floorAt(s.p, pos.x - s.ox + s.p.W / 2, pos.z - s.oz + s.p.D / 2);
    av.floor = floor;
    return floor - 0.1 + foot;
  }
  /** Suit l'heure de la prière : les agents changent de place à chaque étape. */
  function tickRites(t, life) {
    if (!isMuslim()) return void (rite = null);
    rite = rites.state();
    if (replaying) return void (rite = { ...rite, phase: null, where: null });
    const sig = rites.signature(rite);
    if (sig !== riteSig) {
      const before = riteSig;
      riteSig = sig;
      if (data && before) update(data);
      rio.setClock(rites.hour);
      rio.setMoon(rite.hijri.d); // le croissant suit le calendrier hégirien
      onRite(rite);
    }
    rio.jumua?.tick(life, rite);
    // L'eau coule quand quelqu'un est assis devant le robinet.
    for (const s of sites) if (s.p.basin) {
      for (let i = 0; i < TAPS; i++) s.p.basin.group.userData.run(i, false);
    }
    for (const s of sites) for (const dish of s.p.dishes ?? []) dish.visible = rite.phase === "couscous";
    if (rite.phase === "wudu") for (const av of avatars.values()) if (av.spot?.kind === "wash" && !av.path.length) av.spot.basin.userData.run(av.spot.tap, true);
  }

  /** Pose ton personnage là où tu es, les pieds sur le sol de la pièce ou de la rue. */
  const feetAt = new THREE.Vector3();
  function tickMe(dt, t) {
    const { x, y, z } = nav.body, { back, speed, face } = nav.me, s = y > ELEV / 2 ? siteAt(x, z) : null;
    const floor = s ? ELEV + floorAt(s.p, x - s.ox + s.p.W / 2, z - s.oz + s.p.D / 2) : y - nav.eye + 0.035;
    me.tick(dt, t, { show: nav.walking && back > 0.3, muslim: isMuslim(), at: feetAt.set(x, floor, z), face, speed });
  }

  const clock = new THREE.Clock();
  let last = 0, miniature = false; // effet maquette, au choix dans les réglages
  try {
    miniature = localStorage.getItem("painel-maquette") === "oui";
  } catch {}
  const lit = [];
  /** Dessine la scène telle quelle, sans faire avancer le temps. */
  const shot = (free = 0) => view.render(nav.walking ? nav.body : controls.target, nav.walking ? 60 : camera.position.distanceTo(controls.target), 0.1 + rio.palette.city * 0.28, free); // à pied, les ombres suivent le promeneur
  const seenFrom = new THREE.Vector3(), seenTo = new THREE.Quaternion();
  /** La caméra a bougé depuis la dernière image : on affiche alors à pleine cadence. */
  const moving = () => camera.position.distanceToSquared(seenFrom) > 1e-6 || 1 - Math.abs(camera.quaternion.dot(seenTo)) > 1e-9;
  let tempo = "active", shifting = false, dozeAfter = dozeMs(kept(DOZE_KEY));
  // « Réduire les animations » (réglage du système) : agents posés à leur place, décor immobile, et une image
  // seulement quand quelque chose change. Une journée revue ou une vidéo, demandées exprès, gardent leur mouvement.
  const calmer = matchMedia("(prefers-reduced-motion: reduce)"), still = () => calmer.matches && !replaying && !onFrame;
  let frozen = 0; // durée passée immobile : le temps du décor ne l'a pas vue
  // Pas de veille pendant qu'on regarde sans toucher : journée revue, réunion filmée, agent suivi.
  const sleepAfter = () => (still() && !delights.busy ? 1500 : replaying || film || follow.state ? 0 : dozeAfter);
  const loop = createLoop({ host, rates: () => view.fps, moving: () => shifting, draw, sleepAfter, onDoze: (on) => onDoze(on && !still()) });
  calmer.addEventListener("change", () => loop.wake());
  function draw(state, every) {
    const free = tempo === "active" && state === "active";
    tempo = state;
    const t = clock.getElapsedTime();
    const gap = Math.min(Math.max(0.1, every / 900), t - last), dt = Math.min(0.1, gap); // gap : au ralenti, les agents gardent leur vitesse de marche
    const rest = still();
    if (rest) frozen += t - last;
    const life = t - frozen, stir = rest ? 0 : dt; // temps de ce qui bouge tout seul
    last = t;
    if (!follow.tick(dt)) nav.tick(dt, t);
    const inside = nav.walking || Boolean(follow.state?.eyes); // à hauteur d'yeux
    const camDist = inside ? 10 : camera.position.distanceTo(controls.target);
    visits.tick(t);
    const away = camDist > 110 ? 2 : camDist > 42 ? 1 : 0;
    if (away !== farAway) host.classList.toggle("far", away > 0), host.classList.toggle("very-far", away > 1), (farAway = away), (lastDeclutter = -1); // les étiquettes changent de forme tout de suite
    rio.tick(life, stir, camera, nav.walking, rest), fronts.look(camera.position);
    // La pluie suit le point regardé ; plus on est loin, plus la zone est grande.
    rain.tick(t, replaying || rest ? 0 : rio.air.rain, rainAt.set(controls.target.x, Math.max(-4, controls.target.y - 26), controls.target.z), Math.min(260, Math.max(90, camera.position.distanceTo(controls.target) * 1.7)), 1 - rio.palette.city);
    if (!replaying && !film && !rest && chatterOn()) {
      chatter.tick(t, avatars.values());
      // Tu te promènes : ceux que tu croises te saluent par ton prénom.
      if (nav.walking && !nav.flying) {
        const by = chatter.greetYou(t, avatars.values(), nav.body, readMe().name);
        if (by) me.reply(isMuslim() ? "Wa aleykoum salam !" : `${hello()}, ${firstName(by.agent.name)} !`, t);
      }
    }
    if (nav.walking || nav.me.back) tickMe(dt, t);
    tickRites(t, life);
    if (!rest || delights.busy) cats.tick(t);
    if (dormBeds.length) {
      if (t - lastDorm > 15) {
        lastDorm = t;
        updateDorm();
      }
      for (const b of dormBeds) {
        b.clock.rotation.z = b.soon && !rest ? Math.sin(t * 40) * 0.25 : 0;
        b.head.position.y = 0.82 + Math.sin(life * 1.2 + b.idx) * 0.015; // respiração
      }
    }
    scene.environmentIntensity = 0.12 + (1 - rio.palette.city) * 0.33;
    // Les voitures reflètent le ciel du moment, refait quand il a changé.
    if (rio.skyStamp !== skyStamp) {
      skyStamp = rio.skyStamp;
      const next = tidy(renderer, pmrem, rio.reflection(pmrem));
      for (const m of rio.shiny) m.envMap = next.texture;
      skyMap?.dispose();
      skyMap = next;
    }
    // Quiosques: anel pulsa quando a próxima execução está a menos de 30 min.
    if (annex) {
      const now = Date.now();
      for (const p of annex.pods) {
        const due = p.sched.status === "active" && p.sched.nextRunAt && new Date(p.sched.nextRunAt) - now < 30 * 60_000;
        const k = due ? 1 + 0.18 * Math.sin(t * 4) : 1;
        p.ring.scale.set(k, k, k);
        p.fig.rotation.y += dt * 0.5;
      }
    }
    for (const f of fountains) f.userData.tick(life);
    let seed = 0;
    for (const av of avatars.values()) {
      seed += 1.7;
      if (!av.spot) {
        av.g.visible = false;
        continue;
      }
      // Réunion filmée : on efface qui se trouve juste devant l'objectif.
      av.g.visible = !(film && av.agent?.id !== film.speaker && Math.hypot(av.pos.x - camera.position.x, av.pos.z - camera.position.z) < 1.9);
      if (av.thanks) {
        av.thanks = false;
        say(av, "Alhamdoulillah", null, t);
      }
      if (av.greetUntil && t > av.greetUntil) {
        av.greetUntil = 0;
        av.tagEl.classList.toggle("greet", visits.get(av.agent?.id)?.until !== undefined);
      }
      if (rest && av.path.length) {
        av.pos.copy(av.spot.pos), (av.away = Boolean(av.spot.far)), (av.path = []);
        if (av.spot.kind === "visit") receive(av, t);
      }
      if (av.path.length) {
        if (av.talking) {
          av.talking = false;
          av.tagEl.classList.remove("talk");
        }
        const next = av.path[0];
        const dir = next.clone().sub(av.pos);
        const dist = dir.length();
        // Départ et arrivée en douceur, et corps qui tourne au lieu de pivoter d'un coup.
        const left = av.path.length > 1 ? 9 : dist;
        av.speed = Math.min((av.speed ?? 0) + gap * 14 * pace, WALK_SPEED * pace, (1.6 + left * 3.2) * pace);
        const step = av.speed * gap;
        if (dist <= step) {
          av.pos.copy(next.jump ?? next);
          if (next.jump) av.away = !av.away;
          av.path.shift();
          if (next.door && av.spot.seat && av.agent?.state === "working") greetRoom(av, t);
          if (!av.path.length && av.spot.kind === "visit") receive(av, t);
          if (!av.path.length && av.spot.seat) isMuslim() && av.agent?.state === "working" ? say(av, "Bismillah", null, t) : greet(av, t);
        } else {
          av.pos.addScaledVector(dir.normalize(), step);
          turnTo(av.g, Math.atan2(-dir.x, -dir.z), dt);
        }
        if (av.robot) av.robot.play("Walking");
        else gesture(av, "walk", t, seed, { greet: greeting(av, t) });
      } else {
        av.speed = 0;
        // Un visiteur se tourne vers toi, où que tu sois.
        turnTo(av.g, av.spot.kind === "visit" ? Math.atan2(av.pos.x - camera.position.x, av.pos.z - camera.position.z) : av.spot.rot, rest ? 1 : dt);
        const talking = av.spot.kind === "meet" && (film?.meeting === av.spot.meeting ? film.speaker === av.agent?.id : av.spot.talkN > 1 && Math.floor(life / 3) % av.spot.talkN === av.spot.talkIdx);
        if (talking !== Boolean(av.talking)) {
          av.talking = talking;
          av.tagEl.classList.toggle("talk", talking);
        }
        if (av.robot) av.robot.play(av.greetUntil ? "Wave" : (ROBOT_CLIP[av.spot.kind] ?? "Idle"));
        else if (av.spot.kind === "pray") prayWith(av, life, seed);
        else {
          // Mode muslim : au salon de thé, chacun fait de temps en temps une invocation.
          const dua = av.spot.kind === "chat" && isMuslim() && (life + seed * 9) % 34 < 9;
          gesture(av, dua ? "dua" : av.spot.kind === "visit" ? "idle" : av.spot.kind, life, seed, { talking, greet: greeting(av, t), seat: av.spot.sit == null ? null : av.spot.sit - (av.floor ?? 0.16) });
        }
      }
      if (av.robot) {
        // Sentado: o robô "senta" no chão; sobe até o assento da cadeira/sofá.
        const seated = !av.path.length && ["desk", "sofa", "meet"].includes(av.spot.kind);
        av.robot.scene.position.y = seated ? av.spot.sit - (av.floor ?? 0.16) - 0.22 : 0; // assis, son bassin est à 0,22
        av.robot.scene.position.z = seated ? -0.38 : 0; // et ses pieds sont sous lui : on l'avance au bord du siège
        // Longe da câmera (ou fora do filtro), anima em passos maiores: mesma aparência, menos CPU.
        av.mixAcc = (av.mixAcc ?? 0) + (rest ? (av.robot.changed ? 1 : 0) : dt), (av.robot.changed = false); // immobile : seulement la fin du changement de geste
        const far = av.g.position.distanceToSquared(camera.position) > 90 * 90;
        if (!far || av.mixAcc > 0.2) {
          av.robot.mixer.update(av.mixAcc * (0.85 + (seed % 3) * 0.1));
          av.mixAcc = 0;
        }
      }
      const lift = liftOf(av);
      av.lift = av.lift === undefined ? lift : av.lift + (lift - av.lift) * (rest ? 1 : Math.min(1, dt * 12));
      av.g.position.copy(av.pos).y += av.lift;
      av.hit.layers[!av.path.length && av.spot?.kind === "pray" ? "enable" : "disable"](HIDDEN_LAYER);
      // Anel de status: verde pulsando (trabalhando), vermelho (bloqueado), cinza (ocioso/offline).
      const ring = av.g.userData.ring;
      if (ring && av.agent) {
        const st = av.agent.state;
        ring.material.color.setHex(st === "working" ? 0x4f9e6b : st === "blocked" ? 0xc65b3f : st === "offline" ? 0x8a857a : 0xcdb98f);
        const k = st === "working" ? 1 + 0.15 * Math.sin(life * 4 + seed) : st === "blocked" ? 1 + 0.1 * Math.sin(life * 8 + seed) : 1;
        ring.scale.set(k, k, k);
        ring.material.opacity = st === "offline" ? 0.25 : st === "working" ? 0.75 : 0.45;
        ring.visible = !(av.path.length === 0 && ["desk", "pray", "teach", "study", "wash", "eat", "listen", "sermon"].includes(av.spot?.kind)); // na mesa, a cadeira já marca
      }
      const sitting = !av.path.length && (["desk", "sofa", "sleep", "meet", "wash", "eat", "listen", "teach", "study"].includes(av.spot.kind) || (av.spot.kind === "pray" && rite && !["prayer", "tarawih"].includes(rite.phase)));
      av.tag.visible = mode !== "facade" && place !== "tableau" && !film && !(follow.state?.eyes && follow.state.id === av.agent?.id) && (!inside || av.g.position.distanceToSquared(camera.position) < 22 * 22);
      av.tag.position.set(0, av.robot ? 2.35 : sitting ? 2.2 : 2.45, 0);
    }
    glowing.setSky(sun.userData.dir, (rio.palette.sun / 2.4) * rio.air.sun, rio.palette.ray, rio.palette.city);
    if (t - lastDeclutter > 0.25) {
      // Le soir, une lampe s'allume là où quelqu'un est installé.
      lit.length = 0;
      for (const [id, av] of avatars) if (av.spot && !av.path.length && !av.away && av.agent.state !== "offline") lit.push([id, av.pos.x, av.pos.z, av.agent.state === "working" ? 4.2 : 3.4, av.agent.state === "working" ? 0.62 : 0.4]);
      glowing.light(lit, Math.min(1, t - lastDeclutter));
      lastDeclutter = t;
      for (const l of roomLabels) l.visible = mode !== "facade" && place !== "tableau" && !film && (!inside || l.getWorldPosition(feet).distanceToSquared(camera.position) < 13 * 13);
      for (const b of dormBeds) b.tag.visible = mode !== "facade" && place !== "tableau" && !film && (!inside || b.tag.getWorldPosition(feet).distanceToSquared(camera.position) < 13 * 13); // comme les noms des salles : pas à travers les murs
      declutter(), watchBoards();
    }
    glowing.flush();
    view.toy = miniature && !inside && !film;
    delights.tick(t, dt);
    world.update(camera);
    drawBeds?.();
    rings.begin();
    for (const av of avatars.values()) rings.put(av.g.userData.ring);
    rings.end();
    const busy = late || (rio.building && THEME.city);
    shot(free && !busy ? every : 0);
    css.render(world.labels, camera);
    if (onFrame) onFrame(renderer.domElement, dt), loop.wake(); // filmer demande toutes les images
    shifting = moving() || busy;
    // Après le dessin : les agents qui manquent, puis un morceau du décor (voir stages.js).
    if (late) update(data);
    else if (busy) rio.work(layout ? 8 : 30);
    seenFrom.copy(camera.position), seenTo.copy(camera.quaternion);
  }

  return {
    update,
    focus,
    setSelected,
    setMode,
    highlight,
    places: () => places().map(({ go, ...x }) => x),
    goTo,
    walk,
    /** Un agent vient annoncer quelque chose : { agentId, kind, issue }. */
    visit: (v) => visits.add(v),
    /** Temps qu'il fait : une clé de SKIES. */
    setWeather(name, now = false) {
      sky = SKIES[name] ? name : "soleil";
      rio.setWeather(SKIES[sky], now || still());
    },
    /** Journée revue : { on, pace } ; pace = vitesse de marche. */
    replay(next) {
      pace = next.on ? next.pace : 1;
      if (next.on === replaying) return; // pause, vitesse ou curseur : on garde l'agent suivi
      replaying = visitsOff = next.on;
      if (next.on) visits.clear(), follow.stop();
      riteSig = "";
      if (!next.on && isMuslim()) rite = rites.state();
    },
    /**
     * Réunion filmée : la caméra va sur la personne qui parle (null = toute la salle).
     * Renvoie null si la réunion n'a pas de salle dans la vue actuelle, false si cette personne n'est pas
     * (encore) assise ; quiet = ne bouger la caméra que si elle l'est. film(null) rend la caméra.
     */
    film(meeting, speaker = null, shot = 0, quiet = false) {
      if (!meeting) {
        film = null;
        visitsOff = replaying;
        return true;
      }
      const held = (C) => C.meetings?.some((m) => m.id === meeting), s = sites.find((s) => (s.p.confs ?? []).some(held)), C = s?.p.confs.find(held);
      if (!C) return null;
      if (!film) visits.clear();
      visitsOff = true;
      mode = "interior";
      applyMode();
      nav.setWalking(false);
      const W = (x, y, z) => new THREE.Vector3(s.ox - s.p.W / 2 + C.x + x, ELEV + 0.1 + y, s.oz - s.p.D / 2 + C.z + z);
      const av = speaker && avatars.get(speaker), there = Boolean(av?.spot?.meeting === meeting && !av.path.length);
      if (quiet && !there) return false;
      const mid = W(C.w / 2, 1.1, C.d / 2 + 0.4);
      place = null;
      if (there) {
        // Par-dessus la table, un peu de côté ; l'angle change à chaque prise de parole.
        const back = mid.clone().sub(av.pos).setY(0).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), shot % 2 ? 0.5 : -0.5);
        const head = av.pos.clone().setY(av.pos.y + 1.45);
        fly(head, head.clone().addScaledVector(back, 3.7).setY(head.y + 0.75));
      } else fly(mid, W(C.w / 2 + (shot % 2 ? 4.5 : -4.5), 5.6, C.d + 3.4));
      film = { meeting, speaker: there ? speaker : null };
      onPlace();
      return there || !speaker;
    },
    clearVisits: () => visits.clear(),
    // ---------- mode photo ----------
    /** Dessine une fois la scène à cette taille et la donne à use(canvas), avant que l'image ne s'efface. */
    shoot([w, h], use) {
      const same = output;
      (output = [w, h]), resize();
      shot(), use(renderer.domElement);
      (output = same), resize();
      shot(), loop.wake();
    },
    setOutput: (size) => ((output = size), resize(), loop.wake()),
    onFrame: (f) => ((onFrame = f), loop.wake()),
    turn: nav.turn,
    get labels() {
      return css.domElement;
    },
    /** Écrans et tableaux sans rien à lire (aucun nom, aucun ticket). */
    setDiscreet(on) {
      if (discreet === on) return;
      discreet = on;
      for (const s of sites) {
        for (const d of s.p.rooms[0].seats ?? []) d.sig = null;
        for (const C of s.p.confs ?? []) if (C.board) C.board.sig = null;
      }
      if (mural) mural.sig = null;
      fronts.refresh({ walls: false });
      drawBoard();
      if (data) update(data);
      loop.wake();
    },
    /** Ce que l'on entend d'ici (voir mix dans soundscape.js) : où est la caméra, et ce qui fait du bruit autour. */
    ears() {
      const p = camera.position, right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), waters = [], W = (o) => o.getWorldPosition(new THREE.Vector3());
      let x = 0, y = 0, z = 0, n = 0;
      for (const av of avatars.values()) if (av.spot?.kind === "desk" && !av.path.length) (x += av.pos.x), (y += av.pos.y), (z += av.pos.z), n++;
      for (const f of fountains) (({ x, y, z }) => waters.push([x, y, z, 1]))(W(f));
      if (THEME.city) waters.push([SQUARE.x, SQUARE.y, SQUARE.z, 1]);
      if (THEME.city && rio.garden) waters.push([rio.garden.x, 0, rio.garden.z, 0.8]);
      const souk = THEME.city && rio.souk;
      return {
        x: p.x, y: p.y, z: p.z, rx: right.x, rz: right.z, night: rio.palette.city, indoor: p.y > ELEV - 1 && p.y < ELEV + WALL_H + 1 && Boolean(siteAt(p.x, p.z)),
        desks: n ? { x: x / n, y: y / n, z: z / n, n } : null, waters, sea: THEME.city ? SHORE : null, souk: souk ? { x: souk.x, y: 0, z: souk.z } : null, trees: THEME.city, phase: rite?.phase ?? null,
      };
    },
    /** Accompagne un agent (eyes = voir par ses yeux). Renvoie false s'il n'est pas dans le bureau. */
    follow(id, eyes = false) {
      gather();
      if (mode === "facade") (mode = "interior"), applyMode();
      return follow.start(id, eyes);
    },
    unfollow: () => follow.stop(),
    get following() {
      return follow.state;
    },
    /** Heures de prière (mode muslim) : voir rites.js. */
    rites,
    /** Va voir l'endroit où se passe la prière en ce moment. */
    showRite() {
      const s = rites.state();
      if (s.where === "table" && sites[0]?.p.tables?.length) {
        showPatio(sites[0].p.tables[1].x, 6.2);
        place = null;
        return onPlace();
      }
      goTo(s.where === "ablutions" ? (sites[0]?.p.basin ? "ablutions" : "repos") : s.where === "mosquee" ? "mosquee" : "repos");
    },
    /** Réglages de prière changés : tout est relu aussitôt. */
    refreshVerses: drawVerses,
    /** Tâches réussies du mois, pour le jardin. */
    setGarden: rio.setGarden,
    refreshRites() {
      rites.refresh();
      riteSig = riteSig || " ";
      rio.setClock(isMuslim() ? rites.hour : null);
    },
    get cats() {
      return cats.list;
    },
    /** Petites scènes : caresses, colis, fêtes, surprise (voir delights.js). */
    delights,
    /** Boutons de déplacement : "up", "down", "left", "right", "in", "out", "turnLeft", "turnRight". */
    hold: nav.hold,
    get walking() {
      return nav.walking;
    },
    /** Visite à pied : caméra derrière ton personnage, ou par tes yeux. */
    get behind() {
      return nav.behind;
    },
    setBehind(on) {
      nav.behind = saveMe({ behind: Boolean(on) }).behind;
      loop.wake(), onPlace();
    },
    /** Ta fiche (me.js) a changé. */
    refreshMe: () => loop.wake(),
    get place() {
      return place;
    },
    setSchedules(list) {
      schedules = list ?? [];
      drawBoard();
      updateDorm();
      buildAnnex();
    },
    /** Prédios: { mode: "sede" | "bairro" | "um", key, groupBy: "machine" | "runtime" }. */
    setCampus(next) {
      campus = { ...campus, ...next };
      reframe = true;
      focusKey = campus.mode === "um" ? campus.key : null;
      if (data) update(data);
    },
    get campus() {
      return campus;
    },
    get buildings() {
      return sites.map((s) => ({ key: s.key, name: s.name }));
    },
    focusBuilding(key) {
      focusKey = key;
      host.classList.toggle("overview", sites.length > 1 && !focusKey);
      setMode("interior");
    },
    /** Troca o tema do cenário (premium, classico, minimal) e remonta o andar. */
    setTheme(name) {
      themeName = THEMES[name] ? name : "premium";
      THEME = themeOf(themeName);
      localStorage.setItem("painel-tema", themeName);
      rio.show(THEME.city);
      scene.background = THEME.city ? null : new THREE.Color(isMuslim() ? 0xe6dcc6 : 0xdfe3e0);
      host.dataset.theme = themeName;
      update.key = null;
      if (data) update(data);
      if (place && !places().some((x) => x.id === place)) setMode("interior"); // la plage n'existe pas sans décor
      else onPlace();
    },
    get theme() {
      return themeName;
    },
    /** Mode muslim : tenues, salle de prière et monde islamique. */
    setMuslim(on) {
      setMuslim(on), setMosqueLevel(view.level);
      THEME = themeOf(themeName);
      rite = on ? rites.state() : null;
      riteSig = "";
      mosqueSeats.clear();
      switching = true, rio.setWorld(on ? "islam" : "rio"), (switching = false);
      rio.setClock(on ? rites.hour : null);
      if (!on) rio.setMoon(null);
      hemi.color.set(isMuslim() ? 0xfbf3e2 : 0xf0f3f2);
      if (scene.background?.isColor) scene.background.set(isMuslim() ? 0xe6dcc6 : 0xdfe3e0);
      matOf.clear();
      prayerRooms.clear();
      update.key = null;
      if (data) update(data);
      if (place && !places().some((x) => x.id === place)) setMode("interior"); // le lieu n'existe que dans l'autre mode
      else onPlace();
    },
    /** Sol, séparations ou place des pièces : l'étage est rebâti, la vue reste où elle est. */
    setInterior(change) {
      const moved = Boolean(change.rooms);
      setInterior(change);
      THEME = themeOf(themeName);
      if (data) update(data);
      if (moved && place && !nav.walking && !follow.state) goTo(place); // le lieu regardé a pu changer de place
    },
    /** Style de façade ou enseigne : { normal, muslim, sign } (voir facade-prefs.js). La vue ne bouge pas. */
    setFacade(change) {
      keepFacade(change), fronts.refresh({ walls: Boolean(change.normal || change.muslim) });
    },
    /** L'image de l'enseigne a changé. */
    refreshSign: () => fronts.refresh({ walls: false }),
    /** Se place dans la rue : « facade » (toute la tour), « enseigne » ou « entree ». */
    showFront(id) {
      const s = sites.find((x) => x.key === focusKey) ?? sites[0];
      if (id === "facade" || !s) return setMode("facade");
      const z = s.oz + s.p.D / 2, y = id === "enseigne" ? ELEV + WALL_H + 3.6 : 5.4, far = id === "enseigne" ? 44 : 27;
      mode = "facade", (place = null), nav.setWalking(false), applyMode(), fly(new THREE.Vector3(s.ox, y, z), new THREE.Vector3(s.ox + far * 0.3, y + (id === "enseigne" ? 3 : 0.6), z + far)), onPlace();
    },
    /** Nombre de rangées de l'étage. */
    get rows() {
      return layout?.rows.length ?? 2;
    },
    /** Pièces présentes, avec leur largeur, pour le plan de l'aménagement. */
    get rooms() {
      const seen = new Map();
      for (const r of layout?.all ?? []) seen.set(r.id, { id: r.id, w: (seen.get(r.id)?.w ?? 0) + r.w, n: (seen.get(r.id)?.n ?? 0) + 1 });
      return seen;
    },
    /** À appeler quand la tenue d'un agent ou la répartition change. */
    refreshWear() {
      if (data) update(data);
    },
    /** Pausa o desenho enquanto a cena não está visível (economiza CPU/GPU). */
    setPaused(on) {
      if (lost) return; // la page va être rechargée
      hidden = Boolean(on);
      if (!on) last = clock.getElapsedTime(); // sem salto de animação ao voltar
      if (!on && missed) (missed = false), update(data);
      loop.pause(Boolean(on));
    },
    setDoze(v) {
      keep(DOZE_KEY, v), (dozeAfter = dozeMs(v));
      loop.wake();
    },
    setQuality(q) {
      view.setLevel(q), glowLevel(), fronts.level();
      rio.setDetail(view.detail, view.lean);
      setMosqueLevel(view.level);
    },
    get quality() {
      return view.level;
    },
    /** Effet maquette : flou léger devant et derrière (Belle et Maximale, jamais à pied). */
    setMiniature(on) {
      miniature = Boolean(on);
      try {
        localStorage.setItem("painel-maquette", on ? "oui" : "non");
      } catch {}
      loop.wake();
    },
    get miniature() {
      return miniature;
    },
    /** ids = Set de agentes visíveis (ou null); single = escritório único. */
    setFilter(ids, single) {
      // La caméra ne se recadre que si le filtre a vraiment changé (appelé à chaque lecture).
      const sig = `${Boolean(single)}:${ids ? [...ids].sort().join() : "*"}`;
      if (sig !== filterSig) reframe = filterSig !== null;
      filterSig = sig;
      filterIds = ids;
      unified = Boolean(single);
      if (data) update(data);
    },
    focusSchedule(id) {
      const pod = annex?.pods.find((p) => p.id === id);
      if (!pod) return;
      mode = "annex";
      applyMode();
      const p = pod.group.getWorldPosition(new THREE.Vector3());
      fly(p, p.clone().add(new THREE.Vector3(5, 9, 11)));
    },
    /** null = hora real do Rio; número = prévia (ex.: 19 para ver à noite). */
    setHour(h) {
      rio.setHour(h);
    },
    get hour() {
      return rio.hour;
    },
    /** Saison du décor : "auto" (la date), "printemps", "ete", "automne" ou "hiver" (voir season.js). */
    setSeason: rio.setSeason,
    get season() {
      return rio.season.name;
    },
    get mode() {
      return mode;
    },
  };
}

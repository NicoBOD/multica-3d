// Le monde autour de la tour : il réunit le ciel, les montagnes, la mer, la végétation, la rue, les
// véhicules et les passants, et change de visage selon le mode (Rio, ou médina au pied de l'Atlas).
//
// Repère : la tour est à l'origine et sa façade regarde vers +z (rue, plage et mer). Derrière (-z),
// la baie, puis les montagnes.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { TZ } from "./locale.js";
import { createMedina, isMuslim } from "./muslim.js";
import { bake } from "./batch.js";
import { createBoats } from "./boats.js";
import { caravanSteps, trackRibbon } from "./caravan.js";
import { createTrack, inLot, lotsOf } from "./lots.js";
import { createSouk } from "./souk.js";
import { createGardenScene } from "./garden.js";
import { flockSteps } from "./flock.js";
import { createBeasts } from "./beasts.js";
import { createBirds } from "./birds.js";
import { createCrowd } from "./crowd.js";
import { easePeople, setPeopleDetail, shapeSteps } from "./people.js";
import { vehicleSteps } from "./vehicles.js";
import { setEye, setReach } from "./tiers.js";
import { quarter } from "./quarters.js";
import { ASIDE, BEHIND, DEPTH, LEVEL } from "./forecourt.js";
import { createGrass } from "./grass.js";
import { createLand, grassAt, snowAt } from "./land.js";
import { heightAt, mountainSteps } from "./mountains.js";
import { beachAt, createSea } from "./sea.js";
import { createSky, moonAge, paletteAt, sunAt } from "./sky.js";
import { wind } from "./noise.js";
import { oliveShape, palmShape, patch, setSnow, treeShape } from "./plants.js";
import { grassTint, leafTint, savedSeason, seasonLook } from "./season.js";
import { SQUARE, streetSteps } from "./street.js";
import { createSite } from "./stages.js";
import { block, weld } from "./shapes.js";

const K = THREE.MathUtils, WHITE = new THREE.Color(0xffffff), NIGHT = new THREE.Color(0x36446e);
const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...extra });
const place = (mesh, x, y, z) => (mesh.position.set(x, y, z), mesh);

/** Les deux gares du téléphérique, d'une seule pièce : un quai couvert et le pylône qui tient le câble. */
function cableStations(points) {
  const parts = points.flatMap(({ x, y, z }, i) => {
    const color = i ? 0x8a5a3a : 0xb5523a, put = (w, h, d, a, b, c, k) => [block(w, h, d, x + a, y + b, z + c), k];
    return [put(9, 9, 7, 0, -4.4, 0, 0xb9b3a6), put(8, 0.3, 6.4, 0, 3.3, 0, color), put(6.6, 0.3, 5, 0, 3.6, 0, color), put(0.7, 5.6, 0.7, 0, 1.2, 0, 0x59605f), put(2.6, 0.5, 0.5, 0, 0, 0, 0x59605f), ...[-3.5, 3.5].flatMap((a) => [-2.7, 2.7].map((c) => put(0.35, 3.3, 0.35, a, 1.6, c, 0xe9e2d4)))];
  });
  return new THREE.Mesh(weld(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
}
/** Hora atual no Rio, com fração (ex.: 18.5 = 18h30). */
export function rioHour(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "numeric", minute: "numeric", hour12: false })
    .formatToParts(date)
    .reduce((o, p) => ((o[p.type] = p.value), o), {});
  return (Number(parts.hour) % 24) + Number(parts.minute) / 60;
}

function canvasTexture(w, h, draw, repeat) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
  }
  t.anisotropy = 4;
  return t;
}

/** Lumière des immeubles tout faits : de leur image de couleurs, on ne garde que les bleus des vitres. */
function windowsOf(map) {
  const c = document.createElement("canvas"), n = (c.width = c.height = 256), x = c.getContext("2d");
  x.drawImage(map.image, 0, 0, n, n);
  const img = x.getImageData(0, 0, n, n), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const glass = d[i + 2] - d[i] > 60 && d[i + 2] > 170;
    (d[i] = glass ? 255 : 0), (d[i + 1] = glass ? 214 : 0), (d[i + 2] = glass ? 150 : 0), (d[i + 3] = 255);
  }
  x.putImageData(img, 0, 0);
  const t = map.clone();
  (t.source = new THREE.Source(c)), (t.needsUpdate = true);
  return t;
}

/** Fachada de prédio: vidro com janelas; o emissiveMap acende algumas à noite. */
function windowTextures(cols, rows, litRatio, seed = 1) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const lit = [];
  for (let i = 0; i < cols * rows; i++) lit.push(rnd() < litRatio);
  const draw = (emissive) => (x, w, h) => {
    x.fillStyle = emissive ? "#000" : "#7f9fb8";
    x.fillRect(0, 0, w, h);
    const cw = w / cols, ch = h / rows;
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const on = lit[r * cols + c];
        x.fillStyle = emissive ? (on ? "#ffd89a" : "#000") : on ? "#cfe6f7" : "#a6c6df";
        x.fillRect(c * cw + cw * 0.12, r * ch + ch * 0.18, cw * 0.76, ch * 0.62);
      }
  };
  return { map: canvasTexture(256, 256, draw(false)), emissiveMap: canvasTexture(256, 256, draw(true)) };
}

/**
 * Le ciel, la mer et le sol sont là tout de suite ; le reste (montagnes, rue, arbres, gens, médina) est
 * construit par étapes, entre les images (voir stages.js). shown = faux « Sans décor ». onReady() : tout ce monde est en place.
 */
export function createRio(scene, { hemi, sun, ambient, shown = true, onReady = () => {} }) {
  const root = new THREE.Group();
  root.visible = shown;
  scene.add(root);
  const shiny = []; // matières qui reflètent le ciel
  const townWalls = []; // murs clairs de la ville, assombris la nuit
  const country = []; // matières du pays (mode muslim) et leur couleur de jour, assombries la nuit
  const cityMats = []; // materiais que acendem à noite: [material, intensidade máxima]

  // Ciel, mer et montagnes : chacun a son fichier.
  const sky = createSky(), sea = createSea();
  root.add(sky.mesh, sea.root);
  // Ce qui arrive ensuite, null en attendant.
  let mountains = null, street = null, grass = null, vehicles = null, birds = null, team = null, boats = null, cable = null;
  const site = createSite({ onDone: () => (settle(), onReady()) });

  // Le sol de la ville (voir land.js).
  const land = createLand();
  root.add(land.mesh);
  // Árvores do parque (instanciadas).
  const treeSpots = [];
  let ts = 29;
  const trnd = () => ((ts = (ts * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 420; i++) {
    const x = -300 + trnd() * 600, z = -172 + trnd() * 204;
    treeSpots.push([x, z, 0.8 + trnd() * 0.7]);
  }
  const hidden = new THREE.Vector3(0, -50, 0);
  const zero = new THREE.Vector3(0.0001, 0.0001, 0.0001);
  // Rue, plantes et herbe. Chaque lot de plantes appartient à un monde ("rio", "islam") ou aux deux.
  const groves = [];
  /** sort = "parc" ou "amandier" : ces arbres suivent les saisons ; les autres restent verts. */
  const grove = (shape, items, world = null, pad = 4, sort = null) => groves.push({ set: patch(root, shape, items), world, pad, sort });
  const spread = (list, n) => Array.from({ length: n }, (_, k) => list.filter((_, i) => i % n === k));
  const asItem = (k0, k1) => ([x, z, k], i) => ({ x, z, s: k0 + k * k1, r: i * 1.3, y: -0.05 });
  function* plantTrees() {
    for (const [k, list] of spread(treeSpots, 3).entries()) grove(treeShape(k + 1), list.map(asItem(0.55, 0.62)), "rio", 4, "parc"), yield;
    // Mode muslim : surtout des dattiers et des oliviers.
    const palmTrees = treeSpots.filter((_, i) => i % 5 < 3), oliveTrees = treeSpots.filter((_, i) => i % 5 === 3), shade = treeSpots.filter((_, i) => i % 5 === 4);
    for (const [k, list] of spread(palmTrees, 2).entries()) grove(palmShape(k + 1), list.map(asItem(0.62, 0.42)), "islam"), yield;
    spread(oliveTrees, 2).forEach((list, k) => grove(oliveShape(k + 1), list.map(asItem(0.8, 0.5)), "islam"));
    grove(treeShape(4), shade.map(asItem(0.5, 0.5)), "islam", 4, "amandier");
    yield;
    const shore = [];
    for (let x = -290, i = 0; x < 300; x += 14, i++) if (Math.abs(x) > SQUARE.r + 4) shore.push({ x: x + (Math.abs(x) % 3), z: 61.6, y: -0.15, s: 0.92 + (i % 3) * 0.12, r: i * 0.9 });
    for (const [k, list] of spread(shore, 2).entries()) grove(palmShape(k + 3), list, null, 0), yield;
    grass = createGrass(root), soften();
    yield;
    placeTrees();
  }
  let masks = [];
  let flock = null, souk = null, caravan = null, track = null, lots = null, path = null, garden = null, harvest = null; // pré, souk, caravane et jardin (mode muslim)
  let medina = null; // ville islamique (mode muslim), construite à la première activation
  let islam = false;
  const nearOffice = (x, z, pad = 4) => masks.some((r) => x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad);
  /** Sur le parvis d'un de nos bâtiments (masks déborde de 12 m sur les côtés, 6 derrière et 16 devant). */
  const onForecourt = (x, z) => masks.some((r) => x > r.x0 + 12 - ASIDE && x < r.x1 - 12 + ASIDE && z > r.z0 + 6 - BEHIND && z < r.z1 - 16 + DEPTH);
  const masked = (x, z, pad = 4) => nearOffice(x, z, pad) || Boolean(islam && (medina?.inRects(x, z, pad) || outdoors(x, z, pad)));
  // Ce que voit la caméra, pour ne pas dessiner (ni animer) un lieu qui est derrière elle.
  const view = new THREE.Frustum(), viewM = new THREE.Matrix4(), bulb = new THREE.Sphere();
  let frame = 0, looking = false;
  function lookFrom(camera) {
    looking = Boolean(camera);
    if (camera) view.setFromProjectionMatrix(viewM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  }
  const seen = (x, z, r) => !looking || view.intersectsSphere(bulb.set(viewAt.set(x, 3, z), r));
  const viewAt = new THREE.Vector3();
  /** Le pré, le souk, le jardin et la piste de la caravane : ni arbres ni maisons. */
  const outdoors = (x, z, pad = 0) => Boolean(flock && ((lots.open && (flock.has(x, z, pad) || track.has(x, z, pad))) || inLot(lots.souk, x, z, pad) || inLot(lots.garden, x, z, pad)));
  /** Pose le pré, le souk et la piste autour de nos bâtiments (plan dans lots.js). */
  function placeLots() {
    lots = lotsOf(masks); // les lieux ont leur place avant même d'être bâtis
    if (!flock) return;
    track = createTrack(lots.track);
    flock.root.position.set(lots.flock.x, 0, lots.flock.z);
    souk.root.position.set(lots.souk.x, 0, lots.souk.z);
    garden.root.position.set(lots.garden.x, 0, lots.garden.z);
    caravan.setTrack(track);
    path.geometry.dispose();
    path.geometry = trackRibbon(track);
    path.visible = flock.root.visible = caravan.root.visible = islam && lots.open;
  }
  function placeTrees() {
    for (const g of groves) g.set.visible = !g.world || (g.world === "islam") === islam, g.set.place(({ x, z }) => g.free || !masked(x, z, g.pad));
    const w = islam ? "islam" : "rio", holes = spots.filter((p) => !masked(p.x, p.z, 10)).map((p) => ({ x0: p.x - p.w * 0.6, x1: p.x + p.w * 0.6, z0: p.z - p.d * 0.6, z1: p.z + p.d * 0.6 }));
    grass?.setGround((x, z) => (islam && lots?.open && flock?.has(x, z, 0) ? 1 : masked(x, z, 1) ? 0 : grassAt(w, x, z) * (1 - snowAt(x, z, snow()))), holes);
  }

  // Saisons (voir season.js) : feuilles, fleurs et neige, d'après la date ou au choix.
  let season = savedSeason(), look = seasonLook(season), worn = "";
  const snow = () => (islam ? 0 : look.ground); // pas de neige dans la médina, seulement sur l'Atlas
  function dressSeason() {
    const name = islam ? "islam" : "rio", h = (i, k) => (Math.sin(i * 12.9898 + k * 4.137) * 43758.5453) % 1, unit = (x) => (x + 1) % 1;
    land.dress(name, snow(), islam ? 0 : look.gold * 0.8);
    mountains?.dress(name, look.peaks, islam ? 0 : look.gold);
    setSnow(snow());
    grass?.setTone(islam ? 0xf2e6b8 : 0xffffff, islam ? undefined : grassTint(look), look.flowers);
    const sig = `${JSON.stringify(look)}|${groves.length}|${Boolean(street)}`;
    if (sig === worn) return;
    worn = sig;
    const rows = [...groves.map((g) => [g.set, g.sort]), ...(street?.trees ?? []).map((set) => [set, "parc"])];
    rows.forEach(([set, sort], n) => sort && set.dress((it, i) => leafTint(look, unit(h(i + n * 71, 1)), unit(h(i + n * 71, 2)), sort === "amandier" ? look.almond * 0.8 : undefined), look.leaves));
  }

  // Circulation et passants. Chaque monde a ses habitants, créés à la première visite.
  const crowds = {}, nobody = new Set(), crowd = () => crowds[islam ? "islam" : "rio"];
  const traffic_ = new THREE.Group(); // la vie de la rue : masquée en mode très léger
  root.add(traffic_);
  let lean = false, finest = 1, ease = { passants: false, herbe: false };
  /** Finesse des gens et de l'herbe, selon la qualité et la machine. */
  function soften() {
    setReach([0.65, 1, 1.5][finest] * (ease.passants ? 0.5 : 1)), easePeople(ease.passants), grass?.setDetail(ease.herbe ? 0 : finest);
  }
  function* roll() {
    if (lean) return; // rue vide en « Très légère » : rien à préparer
    const v = yield* vehicleSteps(traffic_, { cityMats, shiny, walkers: (k) => (crowd()?.waiting ?? nobody).has(k), busy: (k) => (crowd()?.crossing ?? nobody).has(k) });
    yield;
    team = createBeasts(traffic_, "horse", v.carts.length, { packs: { harnais: v.carts.map((_, i) => i) } });
    v.carts.forEach((_, i) => team.setColor(i, [0x7a4a2c, 0xe6ddd0][i % 2]));
    yield;
    birds = createBirds(traffic_);
    v.setWorld(islam ? "islam" : "rio"), v.setNight(current.city);
    vehicles = v;
  }
  const yoke = new THREE.Matrix4().makeRotationY(-Math.PI / 2).setPosition(3.05, 0, 0), spot = new THREE.Matrix4();
  /** Les chevaux des calèches trottent, vont au pas ou attendent, selon la vitesse. */
  const drive = (t) => {
    vehicles.carts.forEach((c, i) => {
      const go = Math.min(1, c.v / 1.2), trot = c.v > 2.6, beat = (c.roll / (trot ? 2.7 : team.stride)) * Math.PI * 2;
      team.draw(i, spot.multiplyMatrices(c.matrix, yoke), { cycle: beat / (Math.PI * 2), go, gait: trot ? "trot" : "marche", stride: trot ? 2.7 : team.stride, y: -0.02 + Math.cos(beat * 2) * (trot ? 0.04 : 0.015) * go, neck: [Math.sin(beat * 2 + 1) * 0.05 * go + Math.sin(t * 0.7 + i) * 0.04, Math.sin(t * 0.3 + i * 2) * 0.12], tail: [0.1 * go, Math.sin(t * 1.7 + i) * 0.14] });
    });
    team.flush();
  };
  function* peopleOf(name) {
    if (!vehicles) return;
    yield* shapeSteps();
    crowds[name] ??= createCrowd(traffic_, { traffic: vehicles.traffic, islam: name === "islam", carts: vehicles.carts });
    showPeople();
  }
  const showPeople = () => Object.entries(crowds).forEach(([k, crowd]) => (crowd.visible = (k === "islam") === islam));

  // Prédios da cidade (instanciados), longe da torre.
  const win = windowTextures(6, 10, 0.45, 7);
  const bMat = new THREE.MeshStandardMaterial({ map: win.map, emissiveMap: win.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.6, metalness: 0.2 });
  cityMats.push([bMat, 1.1]);
  const spots = [];
  let s = 11;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 1400 && spots.length < 260; i++) {
    const x = -290 + rnd() * 580, z = -172 + rnd() * 206;
    if (Math.abs(x) < 95) continue; // vista livre da torre para a baía e para o mar
    if (spots.some((p) => Math.abs(p.x - x) < 12 && Math.abs(p.z - z) < 12)) continue;
    spots.push({ x, z, w: 7 + rnd() * 6, d: 7 + rnd() * 6, h: 8 + rnd() * (Math.abs(x) > 180 ? 34 : 20) });
  }
  const city = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), bMat, spots.length);
  const m4 = new THREE.Matrix4();
  function placeCity() {
    spots.forEach((p, i) => {
      const off = masked(p.x, p.z, 10);
      city.setMatrixAt(i, m4.compose(off ? hidden : new THREE.Vector3(p.x, p.h / 2, p.z), new THREE.Quaternion(), off ? zero : new THREE.Vector3(p.w, p.h, p.d)));
    });
    city.instanceMatrix.needsUpdate = true;
  }
  placeCity();
  let cityReady = false; // modèles chargés : les blocs simples ne servent plus
  city.castShadow = false;
  city.receiveShadow = true;
  root.add(city);

  // ---------- Cidade e vegetação com modelos prontos (Kenney, CC0) ----------
  // Instanciados por modelo: centenas de prédios/árvores com poucas chamadas de desenho.
  // Enquanto carregam (ou se falharem), ficam os blocos e as copas simples acima.
  const kitSets = []; // { meshes: [{ im, local }], items: [{ x, z, s, r, pad }] }
  const kitLoader = new GLTFLoader();
  const tmpM = new THREE.Matrix4(), tmpP = new THREE.Matrix4();
  const tmpQ = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  /** world = "rio" ou "islam" : visible seulement dans ce monde ; absent = toujours visible. */
  function makeSet(scene, items, world) {
    scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(scene);
    const base = new THREE.Matrix4().makeTranslation(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
    const meshes = [];
    scene.traverse((o) => {
      if (!o.isMesh) return;
      const im = quarter(new THREE.InstancedMesh(o.geometry, o.material, items.length));
      im.castShadow = false;
      im.receiveShadow = true;
      meshes.push({ im, local: base.clone().multiply(o.matrixWorld) });
      root.add(im);
    });
    const set = { meshes, items, world };
    kitSets.push(set);
    placeSet(set);
    showSet(set);
    return set;
  }
  function showSet(set) {
    for (const m of set.meshes) m.im.visible = !set.world || (set.world === "islam") === islam;
  }
  function placeSet(set) {
    set.items.forEach((it, i) => {
      const off = masked(it.x, it.z, it.pad);
      tmpQ.setFromAxisAngle(up, it.r);
      const place = tmpM.compose(off ? hidden : new THREE.Vector3(it.x, 0, it.z), tmpQ, off ? zero : new THREE.Vector3(it.s, it.s, it.s));
      for (const m of set.meshes) m.im.setMatrixAt(i, tmpP.multiplyMatrices(place, m.local));
    });
    for (const m of set.meshes) m.im.instanceMatrix.needsUpdate = true;
  }
  // Les 19 immeubles ont tous la même image de couleurs et la même matière : une seule copie de chacune.
  let palette = null, wall = null;
  kitLoader.register((parser) => ({ name: "palette commune", loadTexture: () => (palette ??= parser.loadTexture(0)) }));
  const loadKit = (url) => new Promise((ok) => kitLoader.load(url, (g) => (g.scene.traverse((o) => {
    if (o.isMesh) (o.material = wall ??= o.material), o.geometry.deleteAttribute("tangent"); // les tangentes ne servent qu'au relief
  }), ok(g.scene)), undefined, () => ok(null)));
  let kits = null;
  /** Les immeubles ne sont chargés que si l'on voit la ville. */
  const loadCity = () => (kits ??= (async () => {
    // Prédios: cada posição da cidade ganha um modelo (mais altos longe da orla).
    const LOW = ["a", "b", "c", "d", "e", "h", "k"];
    const MID = ["f", "g", "i", "j", "l", "n"];
    const TALL = ["m", "skyscraper-a", "skyscraper-b", "skyscraper-c", "skyscraper-d", "skyscraper-e"];
    const names = [...LOW, ...MID, ...TALL];
    const scenes = await Promise.all(names.map((n) => loadKit(`/models/city/building-${n}.glb`)));
    if (scenes.some(Boolean)) {
      const groups = new Map();
      let r2 = 97;
      const rnd2 = () => ((r2 = (r2 * 16807) % 2147483647) / 2147483647);
      for (const p of spots) {
        const pool = p.z > 10 ? LOW : Math.abs(p.x) > 170 ? [...MID, ...TALL, ...TALL] : [...LOW, ...MID];
        const n = pool[Math.floor(rnd2() * pool.length)];
        if (!scenes[names.indexOf(n)]) continue;
        if (!groups.has(n)) groups.set(n, []);
        groups.get(n).push({ x: p.x, z: p.z, s: 8.5 + rnd2() * 2.5, r: Math.floor(rnd2() * 4) * (Math.PI / 2), pad: 10 });
      }
      for (const [n, items] of groups) makeSet(scenes[names.indexOf(n)], items, "rio");
      cityReady = true;
      city.visible = false;
      // La nuit, seules les vitres s'allument : les murs clairs ne brillent plus.
      let panes = null;
      for (const sc of scenes)
        sc?.traverse((o) => {
          if (!o.isMesh || o.material.userData.lit) return;
          o.material.userData.lit = true;
          o.material.emissive = new THREE.Color(0xffe2a8);
          o.material.emissiveMap = (panes ??= windowsOf(o.material.map));
          o.material.emissiveIntensity = 0;
          o.material.needsUpdate = true;
          cityMats.push([o.material, 1]), townWalls.push(o.material);
        });
      for (const set of kitSets) showSet(set);
      current = applyTime(fixedHour ?? liveHour());
    }
  })());

  // Téléphérique (mode normal) : de la rive jusqu'à un belvédère sur les pentes.
  const stations = [new THREE.Vector3(-10, 4, -176), new THREE.Vector3(74, heightAt(74, -505) + 9, -505)];
  cable = new THREE.Line(new THREE.BufferGeometry().setFromPoints(stations), new THREE.LineBasicMaterial({ color: 0x222222 }));
  root.add(cable);
  cable.add(cableStations(stations)), townWalls.push(cable.children[0].material);
  const cabinMat = mat(0xd84315, { emissive: 0xff7043, emissiveIntensity: 0 });
  cityMats.push([cabinMat, 1.2]);
  const cabins = [0, 1].map((leg) => {
    const c = new THREE.Mesh(new THREE.BoxGeometry(3, 2.4, 3), cabinMat);
    c.userData.leg = leg;
    root.add(c);
    return c;
  });


  // ---------- Monde islamique (mode muslim) ----------
  let nightId = 5e5;
  const nightly = new Map(); // matière d'origine → la sienne, pour la nuit
  /**
   * Ces lieux s'assombrissent la nuit, comme le sol. Leurs matières servent parfois aussi dans le bureau, où il fait
   * clair : chacune a une jumelle qui en hérite tout, sauf la couleur. Celles qui s'allument le soir sont déjà à eux.
   */
  function dusk(o) {
    o.traverse((x) => {
      const m = x.material;
      if (!x.isMesh || !m.isMeshStandardMaterial || country.some(([k]) => k === m)) return;
      if (!nightly.has(m)) {
        const own = cityMats.some(([k]) => k === m) ? m : Object.create(m, { id: { value: nightId++ }, uuid: { value: K.generateUUID() }, color: { value: m.color.clone(), writable: true }, _listeners: { value: undefined, writable: true } });
        nightly.set(m, own), country.push([own, m.color.clone()]);
      }
      x.material = nightly.get(m);
    });
  }
  function* buildCountry() {
    // Pré, souk, jardin et caravane : montrés ensemble, une fois tous prêts.
    const f = yield* flockSteps();
    yield;
    const k = createSouk(cityMats);
    yield;
    bake(f.still);
    bake(k.still);
    yield;
    const c = yield* caravanSteps();
    yield;
    const g = createGardenScene();
    bake(g.still);
    if (harvest) g.set(harvest);
    yield;
    path = new THREE.Mesh(new THREE.BufferGeometry(), mat(0xcdbb8c, { roughness: 1 }));
    path.receiveShadow = true;
    [flock, souk, caravan, garden] = [f, k, c, g];
    for (const o of [souk, garden]) o.root.visible = islam;
    root.add(flock.root, souk.root, caravan.root, garden.root, path);
    for (const o of [flock.root, souk.root, caravan.root, garden.root, path]) dusk(o);
    placeLots();
  }
  function* buildMedina() {
    const m = createMedina({ spots, lights: cityMats, masked: (x, z, pad) => nearOffice(x, z, pad) || outdoors(x, z, pad) });
    yield;
    bake(m.root);
    root.add(m.root), (m.root.visible = islam);
    m.place();
    dusk(m.root);
    medina = m;
    groves.push({ set: patch(root, palmShape(2), m.palms), world: "islam", free: true });
    placeTrees();
  }
  /** Le chantier d'un monde : ce qui se voit de loin d'abord, les gens ensuite. */
  let started = false;
  function build() {
    const name = islam ? "islam" : "rio";
    started = true;
    if (!mountains) site.add("montagnes", function* () {
      const m = yield* mountainSteps();
      yield;
      m.root.userData.live = true;
      root.add(m.root), cityMats.push([m.lights, 1.3]), (mountains = m);
      dressSeason();
      current = applyTime(fixedHour ?? liveHour());
    });
    if (islam && !medina) site.add("médina", buildMedina);
    if (!street) site.add("rue", function* () {
      const o = yield* streetSteps(root, cityMats);
      yield;
      bake(o.still);
      o.setWorld(islam ? "islam" : "rio"), o.setMasks(masks), o.setNight(current.city), (street = o);
    });
    if (!grass) site.add("arbres", plantTrees);
    if (!islam && root.visible) loadCity();
    if (!vehicles) site.add("voitures", roll);
    if (!boats) site.add("barques", function* () { boats = createBoats(root); });
    if (!crowds[name]) site.add(`gens ${name}`, () => peopleOf(name));
    if (islam && !flock) site.add("pays", buildCountry);
  }
  /** Met chaque pièce déjà bâtie à sa place, selon le monde. */
  function settle() {
    placeLots();
    if (medina) for (const o of [medina, souk, garden]) if (o) o.root.visible = islam;
    if (islam) medina?.place();
    placeTrees();
    placeCity();
    dressSeason();
    for (const set of kitSets) placeSet(set), showSet(set);
    current = applyTime(fixedHour ?? liveHour());
  }
  function setWorld(name) {
    islam = name === "islam";
    cable.visible = !islam;
    for (const c of cabins) c.visible = !islam;
    city.visible = !islam && !cityReady;
    for (const o of [street, vehicles]) o?.setWorld(name);
    showPeople();
    build();
    settle();
    if (!site.busy) onReady();
  }

  let fixedHour = null;
  let liveHour = rioHour; // heure « en direct » : celle du fuseau, ou celle du soleil (mode muslim)
  const fog = new THREE.Fog(0xd3ebff, 420, 2300);
  scene.fog = fog;
  const DAY = new THREE.Vector3(), SPRING = new THREE.Vector3();

  // Temps qu'il fait : l'état affiché glisse vers celui demandé.
  const air = { sun: 1, grey: 0, clouds: 0.5, haze: 0, rain: 0 };
  let airTo = { ...air };
  const GREY = new THREE.Color(), SHADE = new THREE.Color();
  let skyStamp = 0; // change quand le ciel change : les reflets sont alors refaits
  function applyTime(hour) {
    const p = paletteAt(hour);
    // Ciel couvert : on tire vers un gris aussi clair que l'horizon, plus sombre la nuit et sous la pluie.
    const lum = Math.min(0.62, (p.hor.r + p.hor.g + p.hor.b) / 3) * (1 - air.rain * 0.24);
    GREY.setRGB(lum * 0.94, lum * 0.98, lum * 1.03);
    for (const n of ["top", "mid", "hor"]) p[n].lerp(GREY, air.grey * 0.92);
    p.lit.lerp(GREY.clone().multiplyScalar(1.15), air.grey * 0.8);
    p.dark.lerp(GREY.clone().multiplyScalar(0.66), air.grey * 0.8);
    p.warm.multiplyScalar(1 - air.grey);
    fog.color.copy(p.hor).lerp(p.mid, 0.42);
    fog.near = 420 - 360 * air.haze;
    fog.far = 2300 - 1650 * air.haze;
    const night = p.sun < 0.05, dir = sunAt(hour, DAY);
    sky.set(p, { dir, hour, cover: K.clamp(0.2 + air.clouds * 0.42 + air.grey * 0.42, 0, 1), grey: air.grey });
    sea.set(p, sky.uniforms, air);
    // La nuit, la lumière vient d'en haut à gauche, plus haute que la vraie lune : on garde des ombres lisibles.
    sun.userData.dir = night ? SPRING.set(-0.4, 0.8, 0.5).normalize().clone() : dir.clone().setY(Math.max(dir.y, 0.2)).normalize();
    sun.intensity = (night ? 0.42 : p.sun) * air.sun;
    sun.color.copy(p.ray);
    hemi.intensity = p.hemi * (1 + air.grey * 0.22); // moins d'ombres, mais on y voit
    hemi.color.copy(p.mid).lerp(WHITE, 0.62);
    hemi.groundColor.setHex(islam ? 0x9a835f : 0x7c8060);
    ambient.intensity = 0.12 + p.city * 0.45; // lumière du bureau le soir
    // La lumière du bureau n'atteint ni les montagnes ni la plage : la nuit, elles bleuissent.
    mountains?.material.color.copy(WHITE).lerp(NIGHT, p.city * 0.94);
    mountains?.lights.color.copy(WHITE).lerp(NIGHT, p.city * 0.8);
    for (const m of townWalls) m.color.copy(WHITE).lerp(NIGHT, p.city * 0.5);
    for (const m of [land.material, sea.sand]) m.color.copy(WHITE).lerp(NIGHT, p.city * 0.62);
    SHADE.copy(WHITE).lerp(NIGHT, p.city * 0.62);
    for (const [m, day] of country) m.color.copy(day).multiply(SHADE);
    for (const [m, max] of cityMats) m.emissiveIntensity = p.city * max;
    street?.setNight(p.city), vehicles?.setNight(p.city);
    skyStamp = Math.round(hour * 6) + Math.round(air.grey * 8) / 10;
    return p;
  }

  let lastHourCheck = 0;
  dressSeason();
  sky.setMoon(moonAge());
  let current = applyTime(rioHour());
  if (!isMuslim()) build();

  return {
    root,
    /** Montre ou cache tout le décor ; les immeubles arrivent la première fois qu'on le montre. */
    show(on) {
      root.visible = on;
      if (on && started && !islam) loadCity();
    },
    shiny,
    cityMats,
    /** Tira árvores e prédios da cidade de dentro dos retângulos {x0,x1,z0,z1} (onde ficam os nossos prédios). */
    setMasks(rects) {
      masks = rects;
      street?.setMasks(rects);
      settle();
    },
    /** Vrai tant que le décor n'est pas fini ; finish() le termine tout de suite. */
    get building() {
      return site.busy;
    },
    finish: site.finish,
    /** Avance le chantier, après le dessin d'une image : quelques millisecondes, sans gêner la vue. */
    work: (ms) => site.work(ms),
    /** "rio" (par défaut) ou "islam" (mode muslim). */
    setWorld,
    /** null = hora real do Rio; número = hora fixa (prévia). */
    setHour(h) {
      fixedHour = h;
      current = applyTime(h ?? liveHour());
    },
    /** Temps qu'il fait (voir SKIES dans weather.js) ; now = sans transition. */
    setWeather(next, now = false) {
      airTo = { ...airTo, ...next };
      if (now) Object.assign(air, airTo), (current = applyTime(fixedHour ?? liveHour()));
    },
    get air() {
      return air;
    },
    /** Saison : "auto" (la date) ou l'une de SEASONS (voir season.js). */
    setSeason(name = "auto") {
      season = name, look = seasonLook(season);
      placeTrees(), dressSeason();
    },
    get season() {
      return look;
    },
    /** Remplace l'horloge « en direct » (fonction), ou null pour l'heure du fuseau. */
    setClock(fn) {
      liveHour = fn ?? rioHour;
      if (fixedHour == null) current = applyTime(liveHour());
    },
    /** Cour de la grande mosquée (mode muslim), sinon null. */
    get jumua() {
      return islam && medina ? medina.jumua : null;
    },
    /** Petites mosquées de quartier (mode muslim). */
    get mosques() {
      return islam && medina ? medina.mosques : [];
    },
    get hour() {
      return fixedHour ?? liveHour();
    },
    /** Reaplica a hora (ex.: depois de criar materiais novos que acendem à noite). */
    refresh() {
      current = applyTime(fixedHour ?? liveHour());
    },
    get palette() {
      return current;
    },
    /** Reflets du ciel : stamp change quand il faut les refaire. */
    get skyStamp() {
      return skyStamp;
    },
    reflection: (pmrem) => sky.reflection(pmrem),
    /** Jour du mois lunaire (mode muslim), ou null pour le calcul astronomique. */
    setMoon: (day) => sky.setMoon(day == null ? moonAge() : day - 0.6),
    /** quiet = mode très léger : la rue est vide, et le souk, le pré ou la caravane ne s'animent que de près. */
    setDetail(d, quiet = false) {
      lean = quiet;
      if (started && !lean) build(); // la rue n'avait pas été préparée
      traffic_.visible = !lean;
      sky.setDetail(d);
      setPeopleDetail(d);
      finest = d, soften();
    },
    /** La machine peine : gens simplifiés de plus près, plus d'herbe (voir ladder.js). */
    setEase({ passants = false, herbe = false }) {
      ease = { passants, herbe }, soften();
    },
    /** À pied, dehors : on contourne les maisons ; la cour de la grande mosquée se visite. */
    canWalk(x, z) {
      site.finish(); // on marche : tout doit être là
      if (z < -172 || !street.canWalk(x, z)) return false;
      if (islam && medina.inRects(x, z, 0)) return medina.canWalk(x, z);
      if (islam && inLot(lots.souk, x, z)) return souk.free(x - lots.souk.x, z - lots.souk.z);
      if (islam && inLot(lots.garden, x, z)) return garden.free(x - lots.garden.x, z - lots.garden.z);
      const pad = islam ? 0.6 : 5.6;
      return !spots.some((p) => Math.abs(p.x - x) < (p.w * 1.15) / 2 + pad && Math.abs(p.z - z) < (p.d * 1.15) / 2 + pad && !masked(p.x, p.z, 10)); // le test rapide d'abord
    },
    groundAt: (x, z) => site.finish() ?? street.groundAt(x, z) ?? (z > 59 ? beachAt(x, z) : onForecourt(x, z) ? LEVEL : islam ? medina.groundAt(x, z) : 0),
    /** Centre du pré aux moutons (mode muslim), sinon null. */
    get pasture() {
      return islam && lots?.open ? lots.flock : null;
    },
    /** Rue du souk et caravane (mode muslim), sinon null. */
    get souk() {
      return islam && lots ? lots.souk : null;
    },
    get garden() {
      return islam && lots ? lots.garden : null;
    },
    /** Tâches réussies du mois à faire pousser : { month, today, days }. */
    setGarden(data) {
      harvest = data;
      garden?.set(data);
    },
    get caravan() {
      return islam && lots?.open ? caravan : null;
    },
    /** La piste de la caravane est ouverte, même si le convoi n'est pas encore prêt. */
    get trail() {
      return Boolean(islam && lots?.open);
    },
    /** camera : ce qui est hors champ ne bouge pas et n'est pas dessiné. walking : l'utilisateur visite à pied. rest : tout est immobile (t n'avance plus). */
    tick(t, dt = 0.016, camera = null, walking = false, rest = false) {
      const gap = Object.keys(air).reduce((m, k) => Math.max(m, Math.abs(airTo[k] - air[k])), 0);
      if (gap > 0) {
        for (const k in air) air[k] = gap < 0.004 ? airTo[k] : air[k] + (airTo[k] - air[k]) * Math.min(1, dt * 0.9);
        current = applyTime(fixedHour ?? liveHour());
      }
      if (camera) setEye(camera.position);
      // Heure réelle, relue toutes les 20 s environ, même « Sans décor » : elle règle aussi la lumière du bureau.
      if (fixedHour == null && Math.abs(performance.now() - lastHourCheck) > 20_000) {
        lastHourCheck = performance.now();
        if (root.visible && season === "auto" && JSON.stringify(seasonLook()) !== JSON.stringify(look)) (look = seasonLook()), placeTrees(), dressSeason(); // minuit est passé
        current = applyTime(liveHour());
      }
      if (!root.visible) return; // « Sans décor » : rien ne bouge derrière
      lookFrom(camera);
      if (!lean) {
        if (vehicles) vehicles.tick(t, dt), drive(t), birds.tick(t);
        crowds[islam ? "islam" : "rio"]?.tick(t, seen, camera?.position);
      }
      if (islam && flock) {
        const eye = camera?.position, near = (o, d) => !eye || Math.hypot(eye.x - o.x, eye.z - o.z) < d, live = (o) => !lean || near(o, 75) || frame % 60 === 1; // figés de loin, mais remis de temps en temps à la bonne finesse (tiers.js)
        frame++;
        const c = caravan.lead;
        caravan.root.visible = lots.open && seen(c.x, c.z, 46) && (!lean || near(c, 75));
        if (caravan.root.visible || (lots.open && frame % 20 === 1)) caravan.tick(t); // hors de vue, elle avance quand même
        if (lots.open && (flock.root.visible = seen(lots.flock.x, lots.flock.z, 42))) live(lots.flock) && (flock.setGuests(walking ? [...caravan.beasts, { x: eye.x, z: eye.z, r: 2.6 }] : caravan.beasts), flock.tick(t));
        if ((garden.root.visible = seen(lots.garden.x, lots.garden.z, 34)) && (garden.growing || live(lots.garden))) garden.tick(t, rest);
        // De loin, les passants du souk avancent une image sur deux.
        if ((souk.root.visible = seen(lots.souk.x, lots.souk.z, 40)) && live(lots.souk) && (frame % 2 || near(lots.souk, 60))) souk.tick(t, walking ? { x: eye.x - lots.souk.x, z: eye.z - lots.souk.z } : null);
      }
      sky.tick(t, camera);
      sea.tick(t);
      wind.time.value = t;
      wind.force.value += (0.7 + air.grey * 0.7 + air.rain * 0.6 - wind.force.value) * Math.min(1, dt);
      grass?.tick(camera);
      street?.tick(t, !camera || camera.position.distanceTo(viewAt.set(SQUARE.x, 0, SQUARE.z)) < 150);
      boats?.tick(t);
      // Bondinho: cada cabine vai e volta no seu trecho.
      for (const c of cabins) {
        const [a, b] = stations, k = (Math.sin(t * 0.06 + c.userData.leg * Math.PI) + 1) / 2;
        c.position.lerpVectors(a, b, k).y -= 2.5;
      }
    },
  };
}

// Le Coran dans la salle de prière : bibliothèque, pupitres (rehal) et livre ouvert de ceux qui lisent.
// Les livres ne sont jamais posés au sol, et les pages n'imitent aucune écriture : de simples lignes.
import * as THREE from "three";
import { bake } from "./batch.js";
import { CREAM, GOLD, at, box, crescent, lazy, mat, mesh, zelligeBandMat } from "./muslim.js";
import { SOLE } from "./poses.js";

const COVERS = [0x1f5a41, 0x14402f, 0x6d1f2a, 0x24423f, 0x3a2a1c].map((c) => lazy(() => mat(c, { roughness: 0.55 })));
const WOOD = lazy(() => mat(0x8a5a34, { roughness: 0.6 })), DARK = lazy(() => mat(0x5f3b20, { roughness: 0.6 }));
const PAPER = lazy(() => mat(0xf7efd9, { roughness: 0.9 }));
const PAGE_W = 0.2, PAGE_D = 0.29;

/** Une page : cadre doré et lignes, un médaillon dans la marge. */
const pageMat = lazy(() => {
  const c = document.createElement("canvas");
  c.width = 160, c.height = 232;
  const x = c.getContext("2d");
  x.fillStyle = "#f8f0da", x.fillRect(0, 0, 160, 232);
  x.strokeStyle = "#1f5a41", x.lineWidth = 7, x.strokeRect(13, 13, 134, 206);
  x.strokeStyle = "#c99a3a", x.lineWidth = 3, x.strokeRect(20, 20, 120, 192);
  x.strokeStyle = "#5b5140", x.lineWidth = 3.2;
  for (let i = 0; i < 12; i++) {
    const y = 36 + i * 14.6, cut = 60 + ((i * 47) % 44);
    x.beginPath(), x.moveTo(29, y), x.lineTo(cut, y), x.moveTo(cut + 12, y), x.lineTo(131, y), x.stroke();
    x.fillStyle = "#c99a3a", x.beginPath(), x.arc(cut + 6, y, 3.4, 0, 7), x.fill(); // fin de verset
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map, roughness: 0.9, side: THREE.DoubleSide });
});
const leafGeo = lazy(() => new THREE.PlaneGeometry(PAGE_W, PAGE_D).rotateX(-Math.PI / 2).translate(PAGE_W / 2, 0, 0));

/**
 * Livre ouvert, reliure le long de z, haut des pages vers -z. slope = pente de chaque page.
 */
export function openBook(slope = 0.2, cover = 0) {
  const g = new THREE.Group();
  for (const side of [-1, 1]) {
    const half = new THREE.Group();
    half.rotation.z = side * slope;
    half.add(
      at(box(PAGE_W + 0.018, 0.012, PAGE_D + 0.03, COVERS[cover](), false), side * (PAGE_W / 2 + 0.004), 0.006, 0),
      at(box(PAGE_W, 0.026, PAGE_D, PAPER(), false), (side * PAGE_W) / 2, 0.025, 0),
      at(mesh(new THREE.PlaneGeometry(PAGE_W, PAGE_D).rotateX(-Math.PI / 2), pageMat(), false), (side * PAGE_W) / 2, 0.0395, 0),
    );
    g.add(half);
  }
  return g;
}
/** La page qu'on tourne ; turn(k) : de la gauche (0) vers la droite (1). */
function leafOf(slope) {
  const leaf = at(mesh(leafGeo(), pageMat(), false), 0, 0.041, 0);
  const turn = (k) => {
    leaf.visible = k > 0.01 && k < 0.99;
    leaf.rotation.z = Math.PI - slope - k * (Math.PI - 2 * slope);
  };
  turn(0);
  return { leaf, turn };
}

const UP = 0.24, DOWN = 0.38, TILT = 0.72;
const BOOK_Y = DOWN * Math.sin(TILT) + 0.028; // hauteur du livre sur son pupitre
/** Pupitre pliant en bois : deux planches croisées qui portent le livre ouvert. */
export function rehal(cover = 0) {
  const g = new THREE.Group(), y = BOOK_Y - 0.018;
  for (const side of [-1, 1]) {
    const board = at(new THREE.Group(), 0, y, 0);
    board.rotation.z = side * TILT;
    const mid = (side * (UP - DOWN)) / 2;
    // Les planches s'emboîtent : pleines en haut, ajourées en bas pour laisser passer l'autre.
    board.add(at(box(UP, 0.022, 0.31, WOOD()), (side * UP) / 2, 0, 0));
    for (const z of [-0.11, 0.11]) board.add(at(box(DOWN, 0.022, 0.085, WOOD()), (-side * DOWN) / 2, 0, z + side * 0.012));
    board.add(at(box(0.02, 0.026, 0.31, GOLD(), false), side * (UP - 0.02), 0, 0), at(box(0.02, 0.026, 0.24, DARK(), false), mid - side * (DOWN / 2 + 0.05), 0, 0));
    g.add(board);
  }
  g.add(at(openBook(TILT, cover), 0, BOOK_Y, 0));
  return g;
}

/** Livre fermé, debout, tranche vers +z. */
function closedBook(i, h = 0.3) {
  const g = new THREE.Group(), w = 0.062;
  g.add(at(box(w, h, 0.21, COVERS[i % COVERS.length](), false), 0, h / 2, 0), at(box(w - 0.016, h - 0.02, 0.2, PAPER(), false), 0, h / 2 + 0.004, -0.008));
  for (const y of [0.16, 0.5, 0.84]) g.add(at(box(w + 0.003, 0.012, 0.012, GOLD(), false), 0, h * y, 0.102));
  return g;
}

/** Petite bibliothèque : trois rangées de Corans au-dessus d'un meuble fermé. Façade vers +z. */
export function quranShelf(w = 1.7) {
  const g = new THREE.Group(), H = 1.98, D = 0.32, wood = WOOD(), dark = DARK();
  g.add(at(box(w, 0.5, D, wood), 0, 0.25, 0), at(box(w - 0.06, H - 0.5, 0.03, dark), 0, (H + 0.5) / 2, -D / 2 + 0.02));
  for (const x of [-1, 1]) {
    g.add(at(box(0.05, H, D, wood), x * (w / 2 - 0.025), H / 2, 0));
    g.add(at(box(w / 2 - 0.1, 0.36, 0.02, dark, false), (x * w) / 4, 0.26, D / 2), at(box(0.03, 0.05, 0.03, GOLD(), false), x * 0.06, 0.26, D / 2 + 0.02));
  }
  for (const y of [0.52, 0.99, 1.46, H]) g.add(at(box(w, 0.04, D + 0.02, wood), 0, y, 0));
  g.add(at(box(w - 0.1, 0.1, 0.02, zelligeBandMat(), false), 0, H - 0.09, D / 2 - 0.01), at(crescent(0.12), 0, H + 0.2, 0));
  const n = Math.floor((w - 0.16) / 0.078);
  for (let row = 0; row < 3; row++)
    for (let i = 0; i < n; i++) {
      if ((i * 5 + row * 7) % 13 === 4) continue; // un livre est sorti, quelqu'un le lit
      g.add(at(closedBook(i * 3 + row * 2 + (i % 4), 0.29 + ((i * 7 + row) % 3) * 0.02), (i - (n - 1) / 2) * 0.078, 0.54 + row * 0.47, 0.02));
    }
  return g;
}

/** Meuble de la salle de prière : bibliothèques contre les murs et grand pupitre près du mihrab. */
export function quranCorner(L) {
  const g = new THREE.Group(), y = 0.16;
  const side = at(quranShelf(1.7), 0.36, y, 3.4);
  side.rotation.y = Math.PI / 2;
  g.add(side);
  const stand = new THREE.Group();
  stand.add(at(box(0.8, 0.2, 0.62, DARK()), 0, 0.1, 0), at(box(0.72, 0.12, 0.01, zelligeBandMat(), false), 0, 0.1, 0.315));
  const big = at(rehal(1), 0, 0.2, 0);
  big.scale.setScalar(1.35);
  stand.add(big);
  g.add(at(stand, L.w / 2 - 1.75, y, 1.25));
  return g;
}

const models = new Map();
/** Copie légère d'un livre : quelques blocs fusionnés, partagés par tous les lecteurs. */
function lightBook(held, cover) {
  const key = `${held}:${cover}`;
  if (!models.has(key)) {
    const parts = [];
    bake(held ? openBook(0.16, cover) : rehal(cover), { rough: 0 }).traverse((o) => o.isMesh && o.layers.isEnabled(0) && parts.push(o));
    models.set(key, parts);
  }
  const g = new THREE.Group();
  for (const o of models.get(key)) {
    const m = mesh(o.geometry, o.material, o.castShadow);
    m.applyMatrix4(o.matrixWorld);
    g.add(m);
  }
  return g;
}
/**
 * Livre de celui qui lit : sur un pupitre devant lui, ou tenu à deux mains. Créé à la première lecture.
 * show(k, page) : k = présence (0 à 1), page = page en train de tourner.
 */
export function readingSet(av, held, i = 0) {
  const o = lightBook(held, i % COVERS.length), { leaf, turn } = leafOf(held ? 0.16 : TILT);
  if (!held) leaf.position.y += BOOK_Y;
  o.add(leaf);
  if (held) {
    at(o, 0, 0.3, -0.46).rotation.x = 0.62;
    av.torso.add(o);
  } else av.person.parent.add(at(o, 0, -SOLE, -0.68));
  return {
    show(k, page) {
      o.visible = k > 0.02;
      o.scale.setScalar(Math.max(0.001, k));
      turn(page);
    },
  };
}

/**
 * Le verset du jour, encadré sur un pan de mur à côté de la bibliothèque, jamais devant ceux qui prient.
 * Renvoie { group, board } ; board = { canvas, tex }, dessiné par verse.js.
 */
export function verseWall(L) {
  const g = new THREE.Group(), z0 = 4.4, w = Math.min(3.3, Math.max(1.9, L.d - 0.35 - z0)), H = 3, bw = w - 0.3, bh = bw / 1.42;
  g.position.set(0.12, 0.16, z0 + w / 2);
  g.rotation.y = Math.PI / 2;
  g.add(at(box(w, H, 0.16, mat(CREAM)), 0, H / 2, 0), at(box(w + 0.12, 0.12, 0.26, GOLD()), 0, H, 0), at(box(w, 0.42, 0.18, zelligeBandMat(), false), 0, 0.21, 0.005));
  g.add(at(box(w, 0.04, 0.2, GOLD(), false), 0, 0.44, 0));
  const y = Math.min(H - bh / 2 - 0.22, 1.72);
  g.add(at(box(bw + 0.16, bh + 0.16, 0.06, DARK()), 0, y, 0.1), at(box(bw + 0.06, bh + 0.06, 0.07, GOLD(), false), 0, y, 0.105));
  const canvas = document.createElement("canvas");
  canvas.width = 1420, canvas.height = 1000;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const page = at(mesh(new THREE.PlaneGeometry(bw, bh), new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.28, roughness: 0.9 }), false), 0, y, 0.146);
  page.userData.live = page.userData.isVerse = true;
  g.add(page);
  return { group: g, board: { mesh: page, canvas, tex, sig: "" } };
}

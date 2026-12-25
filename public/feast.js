// Décors des temps de prière et de fête (mode muslim) : fontaine d'ablutions, tables d'iftar
// et guirlandes de ramadan ou de l'Aïd. Chaque objet donne aussi ses places assises.
import * as THREE from "three";
import { bake } from "./batch.js";
import { CREAM, GOLD, at, box, crescent, lantern, lazy, mat, mesh, teaTray, zelligeBandMat } from "./muslim.js";

// ---------------- Fontaine d'ablutions ----------------

export const TAPS = 8; // quatre robinets de chaque côté
export const BASIN_HALF = 2.9;
const TAP_DX = 1.4;
const water = lazy(() => mat(0x5fb6c4, { roughness: 0.08, metalness: 0.15, transparent: true, opacity: 0.85 }));
const jet = lazy(() => new THREE.MeshStandardMaterial({ color: 0xd8f1f4, emissive: 0x8fcfd8, emissiveIntensity: 0.3, transparent: true, opacity: 0.75, roughness: 0.1 }));

/**
 * Long bassin de zellige : un muret central, ses robinets de laiton et un tabouret devant chacun.
 * userData.seats = [{ x, z, rot }] ; userData.run(i, ouvert) fait couler le robinet i.
 */
export function ablutionBasin() {
  const g = new THREE.Group(), L = BASIN_HALF * 2, tiles = zelligeBandMat(), stone = mat(CREAM, { roughness: 0.5 }), wood = mat(0x8a5a34, { roughness: 0.6 });
  g.add(at(box(L, 0.42, 1.3, tiles), 0, 0.21, 0), at(box(L + 0.12, 0.08, 1.42, stone), 0, 0.42, 0));
  for (const side of [-1, 1]) g.add(at(box(L - 0.4, 0.03, 0.34, water(), false), 0, 0.47, side * 0.42));
  g.add(at(box(L, 1.05, 0.26, tiles), 0, 0.94, 0), at(box(L + 0.14, 0.1, 0.42, stone), 0, 1.5, 0));
  for (const x of [-L / 2, L / 2]) g.add(at(box(0.36, 1.7, 0.46, stone), x, 0.85, 0), at(lantern(0.62, x < 0 ? 0 : 1), x, 1.7, 0));
  g.add(at(crescent(0.17), 0, 1.72, 0));
  const seats = [], jets = [];
  const pipe = new THREE.CylinderGeometry(0.03, 0.03, 0.42, 8).rotateX(Math.PI / 2), spout = new THREE.CylinderGeometry(0.026, 0.03, 0.12, 8), knob = new THREE.SphereGeometry(0.055, 10, 8);
  const stream = new THREE.CylinderGeometry(0.018, 0.026, 0.46, 6);
  const live = new THREE.Group();
  live.userData.live = true;
  for (const side of [-1, 1]) for (let i = 0; i < TAPS / 2; i++) {
    const x = (i - (TAPS / 2 - 1) / 2) * TAP_DX, z = side * 0.31;
    g.add(at(mesh(pipe, GOLD()), x, 1.06, z), at(mesh(spout, GOLD()), x, 1.0, side * 0.5), at(mesh(knob, GOLD()), x, 1.13, side * 0.3));
    const s = at(new THREE.Mesh(stream, jet()), x, 0.72, side * 0.5);
    s.visible = false;
    live.add(s);
    jets.push(s);
    // Tabouret bas, en bois.
    g.add(at(mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.07, 14), wood), x, 0.34, side * 1.32), at(mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.32, 10), wood), x, 0.16, side * 1.32));
    seats.push({ x, z: side * 1.3, rot: side > 0 ? 0 : Math.PI, side, sit: 0.375 });
  }
  g.add(live);
  g.userData.seats = seats;
  g.userData.run = (i, on) => jets[i] && (jets[i].visible = on);
  return g;
}

// ---------------- Table d'iftar ----------------

export const TABLE_HALF = 2.05;
const dish = {
  bowl: lazy(() => new THREE.CylinderGeometry(0.12, 0.07, 0.09, 14)),
  soup: lazy(() => new THREE.CylinderGeometry(0.108, 0.108, 0.012, 14)),
  plate: lazy(() => new THREE.CylinderGeometry(0.21, 0.16, 0.03, 18)),
  glass: lazy(() => new THREE.CylinderGeometry(0.045, 0.036, 0.13, 10)),
  date: lazy(() => new THREE.SphereGeometry(0.036, 8, 6).scale(1.5, 0.8, 0.9)),
  sweet: lazy(() => new THREE.TorusKnotGeometry(0.05, 0.017, 26, 5, 2, 3)),
  horn: lazy(() => new THREE.TorusGeometry(0.07, 0.024, 6, 10, Math.PI)),
  bread: lazy(() => new THREE.CylinderGeometry(0.17, 0.18, 0.05, 18)),
};
/**
 * Table basse et ses coussins : dattes, lait, harira, chebakia et pain pour l'iftar, ou pâtisseries
 * et thé le jour de l'Aïd, ou grands plats de couscous le vendredi (userData.dish, montrés pendant le repas).
 * userData.seats comme pour la fontaine ; userData.serve = place de qui sert le thé, au bout de la table.
 */
export function feastTable(kind = "ramadan") {
  const g = new THREE.Group(), L = TABLE_HALF * 2, wood = mat(0x7a4a26, { roughness: 0.5 }), cloth = mat(kind === "ramadan" ? 0xf3ead7 : 0xfaf5e8, { roughness: 0.95 });
  g.add(at(box(L + 0.5, 0.02, 3.5, mat(kind === "ramadan" ? 0x7c1f2b : 0x2f6b4e, { roughness: 1 }), false), 0, 0.02, 0));
  g.add(at(box(L, 0.08, 1.02, wood), 0, 0.4, 0), at(box(L - 0.9, 0.015, 0.98, cloth, false), 0, 0.447, 0), at(box(0.34, 0.012, 1.0, zelligeBandMat(), false), 0, 0.456, 0));
  for (const x of [-1, 1]) for (const z of [-1, 1]) g.add(at(box(0.1, 0.38, 0.1, wood), x * (L / 2 - 0.16), 0.19, z * 0.4));
  const top = 0.455, seats = [];
  const white = mat(0xf7f2e6, { roughness: 0.35 }), honey = mat(0xc9822e, { roughness: 0.35 }), date = mat(0x4a2413, { roughness: 0.45 }), harira = mat(0xb5532a, { roughness: 0.4 }), crust = mat(0xd3a262, { roughness: 0.9 }), milk = mat(0xfdfbf4, { roughness: 0.3 });
  const put = (o, x, z, y = 0) => (g.add(at(o, x, top + y, z)), o);
  const couscous = kind === "couscous";
  for (let c = 0; c < 3; c++) {
    const x = (c - 1) * 1.32;
    for (const side of [-1, 1]) {
      seats.push({ x, z: side * 1.22, rot: side > 0 ? 0 : Math.PI, side, sit: 0.22 });
      const pillow = at(mesh(new THREE.CylinderGeometry(0.42, 0.45, 0.2, 18), mat([0x2f6b4e, 0xc9973a, 0x9a4a34][(c + (side > 0 ? 1 : 0)) % 3], { roughness: 1 })), x, 0.12, side * 1.24);
      g.add(pillow);
      if (couscous) {
        put(mesh(dish.glass(), milk), x + (c === 1 ? 0.3 : 0.52 * (c - 1)), side * 0.4, 0.065); // lben
        continue;
      }
      if (kind === "ramadan") put(mesh(dish.bowl(), white), x, side * 0.36, 0.045), put(mesh(dish.soup(), harira, false), x, side * 0.36, 0.088);
      else put(mesh(dish.plate(), white), x, side * 0.36, 0.015), put(mesh(dish.horn(), crust), x - 0.03, side * 0.36, 0.05).rotation.set(-Math.PI / 2, 0, c), put(mesh(dish.horn(), crust), x + 0.05, side * 0.36 + 0.05, 0.05).rotation.set(-Math.PI / 2, 0, c + 2);
      put(mesh(dish.glass(), kind === "ramadan" ? milk : mat(0xa86a1e, { roughness: 0.2 })), x + 0.24, side * 0.34, 0.065);
    }
    // Au milieu : un plat à partager devant chacun.
    if (c === 1) put(teaTray(), 0, 0, 0.02);
    else if (!couscous) {
      put(mesh(dish.plate(), GOLD()), x, 0, 0.015);
      if (c === 0) for (let i = 0; i < 9; i++) put(mesh(dish.date(), date), x + Math.cos(i * 2.4) * 0.028 * i ** 0.72, Math.sin(i * 2.4) * 0.028 * i ** 0.72, 0.05 + (i < 3 ? 0.03 : 0)).rotation.y = i;
      else for (let i = 0; i < 6; i++) put(mesh(dish.sweet(), honey), x + Math.cos(i * 1.05) * 0.1, Math.sin(i * 1.05) * 0.1, 0.06).rotation.set(1.3, 0, i);
      put(mesh(dish.bread(), crust), x + (c === 0 ? 0.5 : -0.5), 0.02, 0.025);
    }
  }
  if (couscous) {
    const meal = new THREE.Group();
    for (const x of [-0.93, 0.93]) meal.add(at(couscousPlate(), x, top, 0));
    bake(meal, { rough: 0.25 });
    meal.userData.live = true;
    meal.visible = false;
    g.add(meal);
    g.userData.dish = meal;
  }
  g.userData.seats = seats;
  g.userData.serve = { x: TABLE_HALF + 0.42, z: 0, rot: Math.PI / 2, side: 1 };
  return g;
}
/** Grand plat en terre : la semoule en dôme, les légumes posés en étoile et les pois chiches. */
function couscousPlate() {
  const g = new THREE.Group(), clay = mat(0xa8552d, { roughness: 0.7 }), R = 0.36, H = 0.2;
  g.add(at(mesh(new THREE.CylinderGeometry(0.44, 0.3, 0.08, 28), clay), 0, 0.04, 0));
  const rim = at(mesh(new THREE.TorusGeometry(0.43, 0.022, 8, 32), mat(0xf0e2c4, { roughness: 0.5 })), 0, 0.082, 0);
  rim.rotation.x = Math.PI / 2;
  const grain = at(mesh(new THREE.SphereGeometry(R, 26, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xe3bd68, { roughness: 1 })), 0, 0.07, 0);
  grain.scale.y = H / R;
  g.add(rim, grain);
  const long = new THREE.CapsuleGeometry(0.026, 0.13, 3, 8), cube = new THREE.BoxGeometry(0.075, 0.06, 0.1), ball = new THREE.SphereGeometry(0.048, 10, 8), pea = new THREE.SphereGeometry(0.015, 6, 5);
  const KINDS = [[long, 0xe0701e], [long, 0x5d8a3a], [cube, 0xe59a2c], [long, 0xe0701e], [ball, 0xf1ead8], [long, 0x5d8a3a], [cube, 0xe59a2c], [ball, 0x9cbf6a]].map(([geo, c]) => [geo, mat(c, { roughness: 0.6 })]);
  const lay = (o, polar, turn, up) => {
    const flat = Math.sin(polar) * R;
    at(o, Math.cos(turn) * flat, 0.07 + Math.cos(polar) * H + up, Math.sin(turn) * flat);
    o.rotation.set(0, -turn, 0);
    return o;
  };
  KINDS.forEach(([geo, m], i) => {
    const o = lay(mesh(geo, m), 0.68, (i * Math.PI) / 4, 0.016);
    if (geo === long) o.rotateZ(Math.PI / 2 - 0.42); // couché sur la pente
    else if (geo === cube) o.rotateZ(-0.42);
    g.add(o);
  });
  const chick = mat(0xd9b777, { roughness: 0.7 }), meat = mat(0x6e4023, { roughness: 0.8 });
  for (let i = 0; i < 14; i++) g.add(lay(mesh(pea, chick, false), 0.95 + (i % 3) * 0.14, i * 2.4, 0.008));
  for (let i = 0; i < 3; i++) g.add(lay(mesh(ball, meat), 0.16, i * 2.1, 0.012));
  return g;
}

// ---------------- Guirlandes ----------------

const BULB = lazy(() => mat(0xffdf9e, { emissive: 0xffc562, emissiveIntensity: 1.5, roughness: 0.4 }));
const WIRE = lazy(() => mat(0x4a3d2a, { roughness: 0.9 }));
const starGeo = lazy(() => {
  const s = new THREE.Shape();
  for (let i = 0; i <= 16; i++) {
    const a = (i * Math.PI) / 8, r = i % 2 ? 0.074 : 0.14;
    s[i ? "lineTo" : "moveTo"](Math.sin(a) * r, Math.cos(a) * r);
  }
  return new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false }).translate(0, 0, -0.015);
});
const flagGeo = lazy(() => {
  const s = new THREE.Shape();
  s.moveTo(-0.19, 0), s.lineTo(0.19, 0), s.lineTo(0, -0.44), s.closePath();
  return new THREE.ShapeGeometry(s);
});
const FLAGS = [0x2f6b4e, 0xe0b04a, 0xf6efdd, 0xb0563a].map((c) => lazy(() => mat(c, { roughness: 0.95, side: THREE.DoubleSide })));
/** Guirlande tendue entre deux points : ampoules, étoiles et petites lanternes, ou fanions pour l'Aïd. */
export function garland(a, b, kind = "ramadan", sag = 0.7) {
  const g = new THREE.Group(), A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), len = A.distanceTo(B), yaw = Math.atan2(-(B.z - A.z), B.x - A.x);
  const point = (k) => A.clone().lerp(B, k).setY(THREE.MathUtils.lerp(A.y, B.y, k) - sag * 4 * k * (1 - k));
  const curve = new THREE.CatmullRomCurve3(Array.from({ length: 11 }, (_, i) => point(i / 10)));
  g.add(mesh(new THREE.TubeGeometry(curve, 20, 0.014, 4), WIRE(), false));
  const n = Math.max(3, Math.round(len / 0.62)), bulb = new THREE.SphereGeometry(0.05, 8, 6);
  for (let i = 1; i < n; i++) {
    const p = point(i / n), kindOf = i % 4;
    if (kind !== "ramadan") {
      const f = at(mesh(flagGeo(), FLAGS[i % FLAGS.length](), false), p.x, p.y, p.z);
      f.rotation.y = yaw;
      g.add(f);
      if (i % 2) g.add(at(mesh(bulb, BULB(), false), p.x, p.y - 0.01, p.z));
    } else if (kindOf === 2) {
      const l = at(lantern(0.42, i / 2), p.x, p.y - 0.46, p.z);
      g.add(l);
    } else if (kindOf === 0) {
      const s = at(mesh(i % 8 ? starGeo() : crescentSmall(), GOLD(), false), p.x, p.y - 0.17, p.z);
      s.rotation.y = yaw;
      g.add(s);
    } else g.add(at(mesh(bulb, BULB(), false), p.x, p.y - 0.05, p.z));
  }
  return g;
}
const crescentSmall = lazy(() => crescent(1).geometry.clone().scale(0.13, 0.13, 0.13));
/** Mât fin pour tenir les guirlandes. */
export function garlandPole(h) {
  const g = new THREE.Group();
  g.add(at(mesh(new THREE.CylinderGeometry(0.045, 0.06, h, 8), mat(0x6a4a30, { roughness: 0.7 })), 0, h / 2, 0), at(mesh(new THREE.SphereGeometry(0.09, 10, 8), GOLD()), 0, h, 0));
  return g;
}
/** Grande lanterne posée au sol (fanous de ramadan). */
export const bigLantern = (tint = 0) => lantern(2.6, tint);

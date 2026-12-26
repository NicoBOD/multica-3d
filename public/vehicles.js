// Taxis, voitures, fourgons, bus et calèches : carrosseries galbées, vraies vitres, roues qui
// tournent, phares et feux stop. La conduite est dans traffic.js.
import * as THREE from "three";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import { hash } from "./people.js";
import { ball, block, instances, rod, slab, weld } from "./shapes.js";
import { CROSSINGS, ROAD, STOPS, lightAt } from "./street.js";
import { finish } from "./stages.js";
import { createTiers, farFrom, forms, tierAt } from "./tiers.js";
import { createTraffic } from "./traffic.js";

const DARK = 0x23282b, CHROME = 0xc9cdce, RUBBER = 0x1c1d1f;
/** Contour aux coins arrondis : points [x, y, rayon] ou passages de roue { cx, r }. */
function outline(points) {
  const s = new THREE.Shape(), flat = points.filter((p) => Array.isArray(p)), n = points.length, at = (i) => points[(i + n) % n], near = (p, q, r) => {
    const x = Array.isArray(q) ? q[0] : q.cx + (p[0] < q.cx ? -q.r : q.r), y = Array.isArray(q) ? q[1] : p[1], l = Math.hypot(x - p[0], y - p[1]) || 1, k = Math.min(r, l / 2) / l;
    return [p[0] + (x - p[0]) * k, p[1] + (y - p[1]) * k];
  };
  let first = true;
  points.forEach((p, i) => {
    if (!Array.isArray(p)) return void s.absarc(p.cx, p.cy, p.r, Math.PI, 0, true);
    const a = near(p, at(i - 1), p[2] ?? 0.05), b = near(p, at(i + 1), p[2] ?? 0.05);
    first ? s.moveTo(...a) : s.lineTo(...a);
    first = false;
    s.quadraticCurveTo(p[0], p[1], ...b);
  });
  s.closePath();
  return flat.length ? s : null;
}
/** Épaissit un contour (plan x-y) sur la largeur w, bords arrondis de e. */
const thick = (shape, w, e = 0.1, seg = 3) => {
  const g = new THREE.ExtrudeGeometry(shape, { depth: w - e * 2, bevelEnabled: true, bevelSize: e, bevelOffset: -e, bevelThickness: e, bevelSegments: seg, curveSegments: 7 }).translate(0, 0, -w / 2 + e);
  g.deleteAttribute("uv");
  return g;
};
/** Resserre le haut : la largeur perd `by` entre y0 et y1. */
const taper = (g, y0, y1, by) => {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * (1 - by * THREE.MathUtils.clamp((p.getY(i) - y0) / (y1 - y0), 0, 1)));
  return g;
};
const smooth = (g, angle = 0.62) => toCreasedNormals(g, angle);
const lerp = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];

/** Voiture : { paint, glass, trim, head, tail, wheels }. x vers l'avant, roues au sol à y = 0. */
function car({ L, W, floor = 0.27, nose, hood, belt, roof, deck, front, rear, wb, r = 0.36, pillars, rail = false, sign = null, stripe = null, shift = 0 }) {
  const f = L / 2, wx = [wb / 2 + shift, -wb / 2 + shift], arch = r + 0.075, by = 0.17, seat = belt - 0.03, half = (y) => (W / 2 - 0.045) * (1 - by * THREE.MathUtils.clamp((y - seat) / (roof - seat), 0, 1));
  const body = taper(thick(outline([
    [-f, floor + 0.02, 0.1], { cx: wx[1], cy: r, r: arch }, { cx: wx[0], cy: r, r: arch }, [f, floor + 0.02, 0.1], [f + 0.02, nose - 0.18, 0.16], [f - 0.14, nose, 0.16], [front[0], hood, 0.18], [rear[0], deck, 0.14], [-f + 0.04, deck - 0.02, 0.16], [-f - 0.02, deck - 0.3, 0.16],
  ]), W, 0.13, 4), floor + 0.3, belt + 0.1, 0.05);
  const house = [[rear[0] - 0.06, seat - 0.06], [rear[1], roof], [front[1], roof], [front[0] + 0.06, seat - 0.06]], cabin = taper(thick(outline(house.map(([x, y], i) => [x, y, i === 1 || i === 2 ? 0.24 : 0.02])), W - 0.09, 0.09, 4), seat, roof, by);
  const paint = [[smooth(body), 0xffffff], [smooth(cabin), 0xffffff]], trim = [], glass = [], head = [], tail = [];
  // Vitres latérales : la forme de l'habitacle, en retrait, coupée par les montants.
  const lo = belt + 0.03, hi = roof - 0.13, xAt = (a, b, y) => a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]), left = (y) => xAt(house[0], house[1], y) + 0.13, right = (y) => xAt(house[3], house[2], y) - 0.15;
  const cuts = [null, ...pillars, null];
  for (let i = 0; i < cuts.length - 1; i++) {
    const a = cuts[i], b = cuts[i + 1], x0 = (y) => (a == null ? left(y) : a + 0.045), x1 = (y) => (b == null ? right(y) : b - 0.045);
    const g = new THREE.ShapeGeometry(outline([[x0(lo), lo, 0.05], [x1(lo), lo, 0.05], [x1(hi), hi, 0.07], [x0(hi), hi, 0.07]]), 5);
    g.deleteAttribute("uv");
    for (const s of [1, -1]) {
      const p = g.clone().attributes.position, o = new THREE.BufferGeometry(), idx = [...g.index.array];
      for (let k = 0; k < p.count; k++) p.setZ(k, s * (half(p.getY(k)) + 0.006));
      o.setAttribute("position", p), o.setIndex(s > 0 ? idx : idx.reverse()), o.computeVertexNormals();
      glass.push([o, 0xffffff]);
    }
  }
  // Pare-brise et lunette, bombés.
  for (const [a, b, s] of [[house[3], house[2], 1], [house[0], house[1], -1]]) {
    const g = new THREE.PlaneGeometry(1, 1, 8, 6), p = g.attributes.position, A = lerp(a, b, 0.14), B = lerp(a, b, 0.86), nx = (b[1] - a[1]) * s, ny = -(b[0] - a[0]) * s, l = Math.hypot(nx, ny);
    for (let k = 0; k < p.count; k++) {
      const u = p.getX(k) * 2, v = p.getY(k) + 0.5, [x, y] = lerp(A, B, v), out = 0.012 + 0.035 * (1 - u * u) - 0.02;
      p.setXYZ(k, x + (nx / l) * (out + 0.02), y + (ny / l) * (out + 0.02), -s * u * (half(y) - 0.1));
    }
    g.deleteAttribute("uv"), g.computeVertexNormals();
    glass.push([g, 0xffffff]);
  }
  // Bas de caisse, passages de roue, pare-chocs, calandre, plaques, rétroviseurs, poignées, joints de portes.
  trim.push([block(L - 0.5, 0.3, W - 0.3, 0, floor + 0.14, 0), 0x121314], [slab(0.16, 0.2, W - 0.12, 0.07, f + 0.03, floor + 0.13, 0), DARK], [slab(0.16, 0.2, W - 0.12, 0.07, -f - 0.03, floor + 0.13, 0), DARK], [slab(0.05, 0.13, W * 0.42, 0.02, f + 0.018, nose - 0.24, 0), 0x15181a], [slab(0.06, 0.03, W * 0.42, 0.01, f + 0.024, nose - 0.24, 0), CHROME]);
  for (const s of [1, -1]) trim.push([slab(0.03, 0.12, 0.44, 0.01, s * (f + 0.115), floor + 0.15, 0), 0xf4f1e6], [slab(0.02, 0.05, 0.3, 0.005, s * (f + 0.122), floor + 0.15, 0), 0x2b2f33]);
  for (const x of wx) for (const s of [-1, 1]) trim.push([new THREE.TorusGeometry(arch + 0.005, 0.022, 5, 16, Math.PI).translate(x, r, s * (W / 2 - 0.03)), DARK]);
  for (const s of [-1, 1]) {
    trim.push([slab(0.13, 0.12, 0.2, 0.05, front[0] - 0.34, belt + 0.12, s * (W / 2 + 0.07)), DARK], [slab(L * 0.62, 0.035, 0.03, 0.01, -0.1, belt - 0.33, s * (W / 2 - 0.004)), DARK]);
    for (const x of pillars) trim.push([block(0.014, belt - floor - 0.24, 0.01, x, (belt + floor) / 2 + 0.03, s * (W / 2 - 0.012)), 0x3a3f42], [slab(0.17, 0.035, 0.03, 0.012, x + 0.2, belt - 0.12, s * (W / 2 - 0.008)), CHROME]);
    head.push([ball(0.12, f - 0.055, nose - 0.17, s * (W / 2 - 0.27), 0.62, 0.82, 1.35, 12), 0xffffff]), tail.push([slab(0.07, 0.25, 0.17, 0.04, -f - 0.002, deck - 0.24, s * (W / 2 - 0.17)), 0xffffff]);
    if (stripe) paint.push([slab(L * 0.72, 0.12, 0.012, 0.004, -0.05, belt - 0.2, s * (W / 2 - 0.004)), stripe]);
    if (rail) trim.push([slab(1.35, 0.045, 0.05, 0.02, (front[1] + rear[1]) / 2, roof + 0.07, s * (half(roof) - 0.1)), CHROME], ...[-0.55, 0.55].map((x) => [rod(0.02, 0.02, (front[1] + rear[1]) / 2 + x, roof + 0.03, s * (half(roof) - 0.1), 0.09, 6), CHROME]));
  }
  if (sign) {
    // Porte-bagages et lumineux de petit taxi.
    const cx = (front[1] + rear[1]) / 2;
    for (const x of [-0.55, -0.27, 0, 0.27, 0.55]) trim.push([rod(0.014, 0.014, 0, 0, 0, W * 0.62, 6).rotateX(Math.PI / 2).translate(cx + x - 0.12, roof + 0.13, 0), CHROME]);
    head.push([slab(0.17, 0.17, 0.52, 0.04, front[1] - 0.16, roof + 0.1, 0), 0xffffff]);
  }
  return { paint, glass, trim, head, tail, wheels: wx.flatMap((x) => [[x, r, W / 2 - 0.11, r], [x, r, -W / 2 + 0.11, r]]), len: L + 0.25 };
}
/** Bus de ville : grandes baies, portes, girouette lumineuse. */
function bus() {
  const L = 10.4, W = 2.55, H = 3.05, f = L / 2, r = 0.5, wx = [3.05, -2.75], paint = [], trim = [], glass = [], head = [], tail = [];
  paint.push([smooth(thick(outline([[-f, 0.36, 0.12], { cx: wx[1], cy: r, r: r + 0.1 }, { cx: wx[0], cy: r, r: r + 0.1 }, [f, 0.36, 0.14], [f + 0.02, 1.3, 0.3], [f - 0.1, H, 0.34], [-f, H, 0.24]]), W, 0.17, 4)), 0xffffff]);
  trim.push([block(L - 0.8, 0.34, W - 0.3, 0, 0.5, 0), 0x121314], [slab(L - 0.1, 0.13, W + 0.02, 0.04, 0, 0.5, 0), DARK], [slab(3.6, 0.3, 1.7, 0.1, -1.6, H + 0.12, 0), 0xe6e2d6]);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) if (!(s > 0 && (i === 5 || i === 2))) glass.push([slab(1.42, 1.02, 0.02, 0.07, -4.25 + i * 1.58, 2.08, s * (W / 2 + 0.002)), 0xffffff]);
    paint.push([slab(L - 0.5, 0.16, 0.02, 0.01, 0, 1.28, s * (W / 2 + 0.004)), new THREE.Color(0.42, 0.62, 0.5)], [slab(L - 0.5, 0.07, 0.02, 0.01, 0, 1.08, s * (W / 2 + 0.004)), new THREE.Color(0.9, 0.62, 0.3)]);
    head.push([ball(0.17, f - 0.07, 0.88, s * 0.86, 0.5, 0.8, 1.2, 12), 0xffffff]), tail.push([slab(0.06, 0.5, 0.16, 0.05, -f - 0.012, 1.1, s * 1), 0xffffff]);
    trim.push([slab(0.1, 0.42, 0.2, 0.05, f + 0.12, 2.2, s * (W / 2 + 0.12)), DARK], [rod(0.02, 0.02, f + 0.02, 2.5, s * (W / 2 + 0.02), 0.3, 6), DARK]);
  }
  // Portes à droite, du côté du trottoir.
  for (const x of [3.65, -1.09]) for (const k of [-1, 1]) glass.push([slab(0.62, 2.1, 0.02, 0.06, x + k * 0.34, 1.62, W / 2 + 0.006), 0xffffff]), trim.push([slab(0.035, 2.1, 0.03, 0.01, x + k * 0.02, 1.62, W / 2 + 0.02), DARK]);
  const wind = new THREE.PlaneGeometry(1, 1, 10, 6), p = wind.attributes.position;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, f + 0.02 - 0.05 * (p.getY(i) + 0.5) + 0.03 * (1 - (p.getX(i) * 2) ** 2) , 1.95 + p.getY(i) * 1.15, -p.getX(i) * 2.2);
  wind.deleteAttribute("uv"), wind.computeVertexNormals(), glass.push([wind, 0xffffff], [slab(0.02, 0.8, 1.9, 0.02, -f - 0.012, 2.2, 0), 0xffffff]);
  head.push([slab(0.05, 0.26, 1.5, 0.03, f - 0.035, 2.72, 0), new THREE.Color(1, 0.72, 0.3)]);
  return { paint, glass, trim, head, tail, wheels: wx.flatMap((x) => [[x, r, W / 2 - 0.18, r], [x, r, -W / 2 + 0.18, r]]), len: L + 0.2 };
}
/** Calèche verte et noire, à capote ; le cheval est dessiné par beasts.js. */
function carriage() {
  const paint = [], trim = [], head = [], wood = 0x5a3a24;
  paint.push([smooth(thick(outline([[-1.35, 0.95, 0.3], [-0.95, 0.62, 0.25], [0.55, 0.62, 0.2], [0.75, 0.95, 0.15], [0.62, 1.12, 0.06], [-1.2, 1.35, 0.12]]), 1.45, 0.08, 3)), 0xffffff]);
  trim.push([slab(0.95, 0.16, 1.28, 0.06, -0.72, 1.22, 0), 0x7c2a26], [slab(0.16, 0.75, 1.28, 0.06, -1.2, 1.55, 0), 0x7c2a26], [slab(0.7, 0.14, 1.2, 0.05, 1.15, 1.42, 0), 0x7c2a26], [slab(0.75, 0.08, 1.2, 0.03, 1.55, 0.95, 0), wood], [slab(0.08, 0.6, 1.15, 0.03, 1.02, 1.08, 0), wood]);
  // Capote plissée, tenue par deux arceaux qui partent des côtés de la banquette.
  const pos = [], idx = [], A = 26, hood = new THREE.BufferGeometry(), arc = (k) => 0.35 + (k / A) * 2.55, at = (a, r) => [-0.62 + Math.cos(a) * r * 0.98, 1.32 + Math.sin(a) * r];
  for (let k = 0; k <= A; k++) for (const z of [-0.74, -0.7, 0, 0.7, 0.74]) {
    const [x, y] = at(arc(k), (Math.abs(z) > 0.72 ? 0.98 : 1.06) + 0.028 * Math.abs(Math.sin(k * 1.21)));
    pos.push(x, y, z);
  }
  for (let k = 0; k < A; k++) for (let n = 0; n < 4; n++) idx.push(k * 5 + n, k * 5 + n + 1, k * 5 + n + 5, k * 5 + n + 1, k * 5 + n + 6, k * 5 + n + 5);
  hood.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)), hood.setIndex(idx), hood.computeVertexNormals();
  // Joues de cuir, du pivot jusqu'à la capote.
  for (const s of [-1, 1]) {
    const cp = [-0.62, 1.32, s * 0.735], ci = [], g = new THREE.BufferGeometry();
    for (let k = 0; k <= 14; k++) cp.push(...at(1.35 + (k / 14) * 1.55, 1.0), s * 0.735), k && ci.push(0, k, k + 1);
    g.setAttribute("position", new THREE.Float32BufferAttribute(cp, 3)), g.setIndex(ci), g.computeVertexNormals(), trim.push([g, 0x18201e]);
    for (const a of [0.35, 1.35]) {
      const [x, y] = at(a, 1), l = Math.hypot(x + 0.62, y - 1.32);
      trim.push([rod(0.018, 0.018, 0, 0, 0, l, 6).rotateZ(a - Math.PI / 2).translate((x - 0.62) / 2, (y + 1.32) / 2, s * 0.745), 0xb58a3c]);
    }
    trim.push([ball(0.045, -0.62, 1.32, s * 0.75, 1, 1, 0.6, 8), 0xb58a3c]);
  }
  trim.push([hood, 0x1d2624]);
  for (const s of [-1, 1]) {
    trim.push([slab(0.06, 0.05, 0.05, 0.02).scale(1, 1, 1).translate(0, 0.7, s * 0.72), CHROME]);
    // Brancards, garde-boue et lanternes de laiton.
    trim.push([rod(0.03, 0.04, 0, 0, 0, 2.7, 6).rotateZ(-Math.PI / 2 + 0.05).translate(2.75, 1.05, s * 0.42), wood], [new THREE.TorusGeometry(0.72, 0.03, 5, 14, Math.PI * 0.8).rotateZ(0.3).translate(-0.72, 0.62, s * 0.82), DARK], [rod(0.09, 0.07, 0.72, 1.3, s * 0.78, 0.24, 6), 0xb58a3c]);
    head.push([ball(0.075, 0.72, 1.32, s * 0.8, 1, 1.2, 1, 8), 0xffffff]);
  }
  trim.push([rod(0.04, 0.04, 0, 0, 0, 1.6, 6).rotateX(Math.PI / 2).translate(-0.72, 0.62, 0), DARK], [rod(0.04, 0.04, 0, 0, 0, 1.5, 6).rotateX(Math.PI / 2).translate(1.35, 0.42, 0), DARK]);
  return { paint, glass: [], trim, head, tail: [], spoked: [[-0.72, 0.62, 0.8, 0.62], [-0.72, 0.62, -0.8, 0.62], [1.35, 0.42, 0.74, 0.42], [1.35, 0.42, -0.74, 0.42]], wheels: [], len: 7.4, ahead: 1.5 };
}
const wheel = () => {
  const parts = [[new THREE.LatheGeometry([[0.62, -0.3], [0.9, -0.31], [0.985, -0.24], [1, -0.1], [1, 0.1], [0.985, 0.24], [0.9, 0.31], [0.62, 0.3]].map(([x, y]) => new THREE.Vector2(x, y)), 26).rotateX(Math.PI / 2), RUBBER], [rod(0.64, 0.64, 0, 0, 0, 0.4, 22).rotateX(Math.PI / 2), 0x55595c]];
  for (const s of [-1, 1]) {
    parts.push([new THREE.TorusGeometry(0.62, 0.045, 6, 24).translate(0, 0, s * 0.27), CHROME], [rod(0.16, 0.16, 0, 0, 0, 0.08, 12).rotateX(Math.PI / 2).translate(0, 0, s * 0.28), CHROME]);
    for (let i = 0; i < 5; i++) parts.push([slab(0.15, 0.52, 0.05, 0.03, 0, 0.35, 0).rotateZ((i * Math.PI * 2) / 5).translate(0, 0, s * 0.26), CHROME]);
  }
  for (const [g] of parts) g.deleteAttribute("uv");
  return weld(parts);
};
const spokes = () => {
  const wood = 0xb5452f, parts = [[new THREE.TorusGeometry(0.93, 0.065, 6, 30), 0x2a221c], [new THREE.TorusGeometry(0.86, 0.045, 6, 30), wood], [rod(0.15, 0.15, 0, 0, 0, 0.26, 12).rotateX(Math.PI / 2), 0xb58a3c]];
  for (let i = 0; i < 12; i++) parts.push([rod(0.028, 0.034, 0, 0.45, 0, 0.8, 6).rotateZ((i * Math.PI) / 6), wood]);
  for (const [g] of parts) g.deleteAttribute("uv");
  return weld(parts);
};

const HATCH = { L: 4, W: 1.95, nose: 0.94, hood: 1.06, belt: 1.1, roof: 1.86, deck: 1.12, front: [0.98, 0.3], rear: [-1.86, -1.55], wb: 2.5, pillars: [-0.62] };
const MODELS = {
  taxi: () => car({ ...HATCH, sign: true }),
  hatch: () => car(HATCH),
  sedan: () => car({ L: 4.7, W: 1.95, nose: 0.92, hood: 1.03, belt: 1.06, roof: 1.78, deck: 1.05, front: [0.95, 0.2], rear: [-1.62, -0.98], wb: 2.8, pillars: [-0.45] }),
  suv: () => car({ L: 4.6, W: 2.05, floor: 0.36, nose: 1.14, hood: 1.24, belt: 1.28, roof: 2.12, deck: 1.3, front: [0.95, 0.36], rear: [-2.12, -1.92], wb: 2.75, r: 0.42, pillars: [-0.35, -1.35], rail: true }),
  van: () => car({ L: 5, W: 2.08, floor: 0.34, nose: 1.16, hood: 1.38, belt: 1.42, roof: 2.46, deck: 1.42, front: [1.75, 1.05], rear: [-2.42, -2.36], wb: 3.1, r: 0.4, pillars: [0.55], shift: 0.05 }),
  bus, carriage,
};
const TONES = {
  islam: { taxi: [0xb8352a], hatch: [0xf2ead8, 0x7f9a8b, 0xd9b27a, 0x5a6b72], sedan: [0xe9e4d8, 0x2f4a43, 0x9a8f7c, 0x3c4650], suv: [0xf4f0e6, 0x4b5a4d, 0xa3805a], van: [0xf6f2e8, 0xdfd3b8], bus: [0xf3ecd9], carriage: [0x1f5a41] },
  rio: { taxi: [0xe6b422], hatch: [0xc9473a, 0xf2f2ee, 0x3d8fb0, 0x7c8a92], sedan: [0xeceae4, 0x27435c, 0x9a9c9e, 0x3a3d42], suv: [0x44614c, 0xf0eee8, 0xb0643c], van: [0xf6f4ee, 0x5d9dc0], bus: [0xf2f0ea], carriage: [0x1f5a41] },
};
/** Le parc roulant : [modèle, sens, vitesse en m/s]. */
const FLEET = [
  ["taxi", 1, 9.5], ["sedan", 1, 9], ["bus", 1, 7.5], ["hatch", 1, 8.8], ["carriage", 1, 4.6], ["taxi", 1, 9.2], ["suv", 1, 9.4], ["van", 1, 8.2], ["taxi", 1, 9], ["hatch", 1, 9.3], ["sedan", 1, 9.1],
  ["sedan", -1, 9.2], ["taxi", -1, 9.4], ["hatch", -1, 9], ["bus", -1, 7.4], ["taxi", -1, 9.1], ["suv", -1, 9.3], ["carriage", -1, 4.4], ["van", -1, 8.4], ["taxi", -1, 9.6], ["sedan", -1, 9], ["hatch", -1, 9.2],
];

export const createVehicles = (...a) => finish(vehicleSteps(...a));
/** Le même parc, un modèle par étape (voir stages.js). */
export function* vehicleSteps(root, { cityMats, shiny, walkers, busy }) {
  const paintMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.12 }), glassMat = new THREE.MeshStandardMaterial({ color: 0x1a2428, roughness: 0.07, metalness: 0.55 }), trimMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.1 });
  const headMat = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0xf6f3e8, roughness: 0.15, emissive: 0xffe9bd, emissiveIntensity: 0 }), tailMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  cityMats.push([headMat, 2.6]), shiny.push(paintMat, glassMat, trimMat);
  const kinds = {};
  for (const kind of new Set(FLEET.map(([k]) => k))) (kinds[kind] = { ...MODELS[kind](), n: 0 }), yield;
  const of = FLEET.map(([kind, dir, v0], i) => {
    const k = kinds[kind];
    return { kind, dir, v0, len: k.len, slot: k.n++, i };
  });
  const traffic = createTraffic({ fleet: of, crossings: CROSSINGS, stops: STOPS, light: lightAt, walkers, busy });
  let wheels = 0, wooden = 0;
  for (const [kind, k] of Object.entries(kinds)) {
    k.meshes = [["paint", paintMat, true], ["glass", glassMat, false], ["trim", trimMat, true], ["head", headMat, false], ["tail", tailMat, false]].filter(([p]) => k[p].length).map(([p, m, cast]) => {
      const bare = (list) => weld(list.map(([g, c]) => (g.deleteAttribute("uv"), [g, c]))), shapes = forms(bare(k[p]));
      // De loin, vitres et garnitures ne font qu'une pièce ; les phares, qui brillent la nuit, restent entiers.
      if (p === "trim") shapes[2] = forms(bare([...k.trim, ...k.glass.map(([g]) => [g, 0x1a2428])]))[2];
      if (p === "glass") shapes[2] = null;
      if (p === "head" || p === "tail") shapes[2] = shapes[1];
      return (k[`${p}Mesh`] = createTiers(root, shapes, m, k.n, { cast }));
    });
    wheels += k.wheels.length * k.n, wooden += (k.spoked?.length ?? 0) * k.n;
    k.kind = kind;
    yield;
  }
  const tyres = createTiers(root, forms(wheel(), 0.4), trimMat, wheels), rings = createTiers(root, forms(spokes(), 0.55), trimMat, Math.max(1, wooden));
  // Lueur des phares sur la chaussée.
  const c = document.createElement("canvas"), x = c.getContext("2d");
  c.width = 128, c.height = 64;
  const g = x.createRadialGradient(20, 32, 2, 40, 32, 62);
  g.addColorStop(0, "rgba(255,232,190,.9)"), g.addColorStop(0.5, "rgba(255,220,160,.28)"), g.addColorStop(1, "rgba(255,210,140,0)"), (x.fillStyle = g), x.fillRect(0, 0, 128, 64);
  const beamMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), beams = instances(new THREE.PlaneGeometry(9, 4.4).rotateX(-Math.PI / 2).translate(4.4, 0, 0), beamMat, of.length, { cast: false, receive: false });
  root.add(beams);
  const base = new THREE.Matrix4(), flat = new THREE.Matrix4(), local = new THREE.Matrix4(), out = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), s3 = new THREE.Vector3(), tint = new THREE.Color();
  let night = 0, world = "rio";
  const carts = traffic.cars.filter((o) => o.kind === "carriage").map((o) => ({ o, matrix: new THREE.Matrix4(), roll: 0, v: 0, dir: o.dir }));
  const paintAll = () => {
    for (const o of of) {
      const list = TONES[world][o.kind];
      kinds[o.kind].paintMesh.setColorAt(o.slot, tint.setHex(list[Math.floor(hash(o.i * 3.7 + 1) * 97) % list.length]));
    }
  };
  paintAll();
  return {
    traffic,
    carts,
    /** Seules les calèches changent d'un monde à l'autre : elles restent, les taxis changent de couleur. */
    setWorld(name) {
      world = name, paintAll();
    },
    setNight(k) {
      night = k, beamMat.opacity = k * 0.55, beams.visible = k > 0.02;
    },
    tick(t, dt) {
      const h = Math.min(0.1, dt);
      for (let left = h; left > 0; left -= 0.05) traffic.step(Math.min(0.05, left), t);
      let w = 0, r = 0;
      traffic.cars.forEach((o, i) => {
        const k = kinds[o.kind], ry = o.dir > 0 ? 0 : Math.PI, soft = o.kind === "bus" ? 0.006 : o.kind === "carriage" ? 0.002 : 0.012;
        flat.compose(p.set(traffic.xOf(o) - o.dir * (k.ahead ?? 0), 0.02, ROAD.lane[o.dir]), q.setFromEuler(e.set(0, ry, 0)), one);
        // La caisse plonge au freinage et se cabre au démarrage ; les roues restent au sol.
        base.multiplyMatrices(flat, local.compose(p.set(0, Math.sin(t * 9 + i * 2) * 0.004 * Math.min(1, o.v / 5), 0), q.setFromEuler(e.set(0, 0, (o.accel ?? 0) * soft)), one));
        const tier = tierAt(farFrom(root, flat), k.paintMesh.tierOf(o.slot));
        for (const m of k.meshes) m.tier(o.slot, tier), m.setMatrixAt(o.slot, base);
        if (k.tailMesh) k.tailMesh.setColorAt(o.slot, o.brake ? tint.setRGB(2.4, 0.16, 0.1) : tint.setRGB(0.34 + night * 0.7, 0.025, 0.02));
        for (const [x, y, z, R] of k.wheels) tyres.tier(w, tier), tyres.setMatrixAt(w++, out.multiplyMatrices(flat, local.compose(p.set(x, y, z), q.setFromEuler(e.set(0, 0, -o.roll / R)), s3.set(R, R, R * 0.8))));
        for (const [x, y, z, R] of k.spoked ?? []) rings.tier(r, tier), rings.setMatrixAt(r++, out.multiplyMatrices(flat, local.compose(p.set(x, y, z), q.setFromEuler(e.set(0, 0, -o.roll / R)), s3.set(R, R, 0.5))));
        beams.setMatrixAt(i, out.multiplyMatrices(flat, local.makeTranslation(k.len / 2 - 0.2, 0.05, 0)));
      });
      for (const a of carts) a.matrix.compose(p.set(traffic.xOf(a.o) - a.dir * kinds.carriage.ahead, 0.02, ROAD.lane[a.dir]), q.setFromEuler(e.set(0, a.dir > 0 ? 0 : Math.PI, 0)), one), (a.roll = a.o.roll ?? 0), (a.v = a.o.v);
      for (const k of Object.values(kinds)) for (const m of k.meshes) m.flush();
      tyres.flush(), rings.flush(), (beams.instanceMatrix.needsUpdate = true);
    },
  };
}

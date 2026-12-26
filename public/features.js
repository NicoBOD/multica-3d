// Visages, mains et coiffures, communs aux agents et aux passants. Unité : tête de rayon 0,27,
// centrée à l'origine et tournée vers -z.
import * as THREE from "three";
import { tube } from "./body.js";
import { ball, loft, rod, weld } from "./shapes.js";

export const HEAD = 0.27;
const once = (make) => {
  const kept = new Map();
  return (...a) => (kept.has(a.join()) || kept.set(a.join(), make(...a)), kept.get(a.join()));
};
/** Formes du bas du visage : menton (finesse), joues (plein), longueur. Ronde, ovale, en cœur, carrée douce. */
const JAWS = [{ chin: 0.1, cheek: 0.1, long: 0.95 }, { chin: 0.24, cheek: 0.015, long: 1.07 }, { chin: 0.36, cheek: 0.075, long: 1.02 }, { chin: 0.05, cheek: 0.03, long: 1 }];
/** Petits nez : bouton, retroussé, rond, fin. */
const noseOf = (kind, lite) => {
  const seg = lite ? 6 : 10, warm = (t) => new THREE.Color(1, 1 - 0.09 * t, 1 - 0.11 * t), tip = new THREE.Color(1, 0.93, 0.91);
  if (kind === 0) return [ball(0.0215, 0, -0.022, -0.264, 1.12, 0.88, 0.8, seg), tip];
  if (kind === 2) return [ball(0.0235, 0, -0.024, -0.261, 1.4, 0.92, 0.82, seg), tip];
  return [loft(kind === 1 ? [[0, 0.012, -0.262, 0.006, 0.005], [0, -0.01, -0.271, 0.0135, 0.011], [0, -0.024, -0.274, 0.0185, 0.013], [0, -0.036, -0.262, 0.011, 0.007]]
    : [[0, 0.036, -0.259, 0.005, 0.005], [0, 0.004, -0.268, 0.0095, 0.009], [0, -0.02, -0.2755, 0.0155, 0.012], [0, -0.035, -0.262, 0.009, 0.007]], { seg, steps: lite ? 1 : 3, color: warm }), null];
};
/**
 * Crâne arrondi, joues pleines et roses, menton doux ; nez et oreilles compris. Blanc : la teinte vient de
 * la peau. jaw et nose = 0 à 3 (voir JAWS et noseOf), freckles = taches de rousseur.
 */
export const headShape = once((lite = false, jaw = 1, nose = 0, freckles = false) => {
  const g = new THREE.SphereGeometry(HEAD, lite ? 18 : 32, lite ? 14 : 26), p = g.attributes.position, c = new Float32Array(p.count * 3), v = new THREE.Vector3(), { chin, cheek, long } = JAWS[jaw];
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const down = Math.max(0, -v.y / HEAD), front = Math.max(0, -v.z / HEAD);
    v.x *= 1 - chin * down * down + cheek * front * Math.max(0, 1 - Math.abs(v.y / HEAD + 0.28) * 1.4);
    v.z = v.z * (1 - 0.1 * down * down) - 0.012 * down * front;
    v.y *= v.y < 0 ? 1.02 * (1 + (long - 1) * front) : 1.02;
    p.setXYZ(i, v.x, v.y, v.z);
    // Joues roses, fondues dans la peau.
    const blush = soft(1 - Math.hypot(Math.abs(v.x) - 0.145, (v.y + 0.062) * 1.15) / 0.1) * Math.min(1, front * 1.6);
    c[i * 3] = 1 + blush * 0.03, c[i * 3 + 1] = 1 - blush * 0.28, c[i * 3 + 2] = 1 - blush * 0.24;
  }
  g.deleteAttribute("uv"), g.setAttribute("color", new THREE.BufferAttribute(c, 3)), g.computeVertexNormals();
  const warm = new THREE.Color(1, 0.92, 0.9), dot = new THREE.Color(0.8, 0.62, 0.52), ears = [-1, 1].flatMap((s) => [[ball(0.058, s * 0.262, -0.005, 0.012, 0.5, 1.12, 0.85, 10), 0xffffff], [ball(0.034, s * 0.281, -0.005, 0.002, 0.45, 1.05, 0.8, 8), warm]]);
  const spots = freckles ? [-1, 1].flatMap((s) => [[0.07, -0.03], [0.095, -0.05], [0.118, -0.028], [0.14, -0.046]].map(([x, y]) => [ball(0.0052, s * x, y, -Math.sqrt(HEAD * HEAD - x * x - y * y) * 0.998, 1, 1, 0.5, 5), dot])) : [];
  return weld([[g, null], ...ears, noseOf(nose, lite), ...spots]);
});
/** Un œil, centré à l'origine : blanc, iris, pupille et reflet. */
const eyeShape = (iris = 0x4a2f1c) => weld([
  [ball(0.047, 0, 0, 0, 0.88, 1.12, 0.42, 12), 0xfdfbf6], [ball(0.036, 0, -0.001, -0.0095, 0.92, 1.12, 0.42, 12), iris], [ball(0.0235, 0, -0.001, -0.017, 0.95, 1.12, 0.4, 10), 0x0d0a08], [ball(0.0105, 0.011, 0.016, -0.0235, 1, 1, 0.5, 6), 0xffffff],
]);
export const EYE = { x: 0.094, y: 0.028, z: -0.243, turn: 0.33 };
const arcRod = (w, h, r, bend) => loft(Array.from({ length: 5 }, (_, i) => {
  const u = i / 4 - 0.5, fine = r * (1 - Math.abs(u) * 1.1);
  return [u * w, h * (1 - 4 * u * u), Math.abs(u) * bend, fine, fine];
}), { seg: 6, steps: 2 });
/** Pièces d'un œil vivant, dans une orbite de rayon 1 aplatie (EYE_SCALE) : globe, iris mobile, paupière. */
export const EYE_SCALE = [0.0405, 0.0525, 0.0205];
/** Yeux : ronds, grands, en amande, doux. size = sur EYE_SCALE, tilt = coin extérieur levé, rest = paupière au repos. */
export const EYES = [{ size: [1.04, 1.04], tilt: 0, rest: 0 }, { size: [1.12, 1.16], tilt: 0.02, rest: 0 }, { size: [1.16, 0.92], tilt: 0.2, rest: 0.1 }, { size: [1.08, 1], tilt: -0.17, rest: 0.14 }];
export const globeShape = once(() => weld([[new THREE.SphereGeometry(1, 16, 12), 0xfdfbf6]]));
const disc = (r, reach) => new THREE.SphereGeometry(r, 16, 5, 0, Math.PI * 2, 0, reach).rotateX(-Math.PI / 2);
export const irisShape = once((color) => weld([[disc(1.03, 0.92), new THREE.Color(color).multiplyScalar(0.5)], [disc(1.055, 0.81), color], [disc(1.09, 0.5), 0x0c0908], [ball(0.2, 0.31, 0.37, -0.975, 1, 0.8, 0.26, 8), 0xffffff], [ball(0.1, -0.29, -0.33, -1.0, 1, 0.8, 0.3, 6), 0xf1f4f6]]));
/** Paupière. L'orbite est aplatie : ses normales sont réglées pour qu'une fois fermée elle s'éclaire comme la joue. */
export const lidShape = once((lash) => {
  const dome = new THREE.SphereGeometry(1.17, 16, 7, 0, Math.PI * 2, 0, Math.PI / 2), n = dome.attributes.normal, v = new THREE.Vector3(), [a, b, c] = EYE_SCALE;
  for (let i = 0; i < n.count; i++) v.fromBufferAttribute(n, i).multiplyScalar(0.35).add({ x: 0, y: 0.9, z: -0.435 }).multiply({ x: a * a, y: b * b, z: c * c }).normalize(), n.setXYZ(i, v.x, v.y, v.z);
  return weld([[dome, 0xffffff], [new THREE.TorusGeometry(1.17, lash ? 0.105 : 0.06, 5, 22, Math.PI).rotateX(-Math.PI / 2), lash ? 0x15100c : 0x4a2f22]]);
});
/** Bouche ouverte qui parle : lèvres, fond sombre et langue. */
export const talkShape = once(() => weld([[ball(0.034, 0, 0, 0, 1.15, 0.8, 0.36, 12), 0x9a4b42], [ball(0.028, 0, 0, -0.0045, 1.15, 0.78, 0.36, 12), 0x3a1512], [ball(0.018, 0, -0.012, -0.0095, 1.2, 0.5, 0.36, 8), 0xc9685f]]));
/** Sourcils : 0 fins, 1 pleins, 2 bien arqués. */
export const browShape = once((kind = 0) => arcRod(...[[0.082, 0.012, 0.0088], [0.086, 0.01, 0.0122], [0.08, 0.019, 0.0098]][kind], 0.012));
/** Bouche ; wide = 0 petite, 1 moyenne, 2 large. */
export const mouthShape = (smile = 1, wide = 1) => arcRod([0.08, 0.094, 0.108][wide], -0.026 * smile, 0.0082, 0.024);

/** Tirage stable de 0 à 1, propre à l'agent et au trait demandé. */
const draw = (id, salt) => {
  let h = 2166136261;
  for (const c of `${salt}:${id}`) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
};
/** Les traits d'un agent, toujours les mêmes : { jaw, nose, eyes, brows, mouth, apart, freckles }. */
export function traitsOf(id) {
  const one = (salt, n) => Math.floor(draw(id, salt) * n);
  return { jaw: one("visage", 4), nose: one("nez", 4), eyes: one("yeux", 4), brows: one("sourcils", 3), mouth: one("bouche", 3), apart: (draw(id, "écart") - 0.5) * 0.01, freckles: draw(id, "rousseur") < 0.18 };
}
/** Yeux, sourcils et bouche d'un passant, en une seule pièce. */
export const faceShape = (woman) => weld([-1, 1].flatMap((s) => [
  [eyeShape().rotateY(-s * EYE.turn).translate(s * EYE.x, EYE.y, EYE.z), null],
  [browShape().clone().rotateZ(-s * 0.08).rotateY(-s * EYE.turn).translate(s * 0.098, 0.103, -0.25), 0x2a1c12],
  ...(woman ? [[arcRod(0.084, 0.02, 0.008, 0.01).rotateY(-s * EYE.turn).translate(s * EYE.x, EYE.y + 0.032, EYE.z - 0.018), 0x17110c]] : []),
]).concat([[mouthShape(1, 1).translate(0, -0.1, -0.262), woman ? 0xa84f48 : 0x8f463c]]));

/** Main ouverte vers le bas, doigts à demi pliés ; side = -1 gauche, 1 droite. Origine au poignet. */
export const handShape = (side) => {
  const parts = [[ball(0.062, 0, -0.045, 0, 0.62, 1.05, 0.92, 10), 0xffffff]], one = (a, b, r) => loft([[...a, r, r], [(a[0] + b[0]) / 2 - side * 0.006, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, r * 0.98, r * 0.98], [...b, r * 0.8, r * 0.8]], { seg: 6, steps: 2 });
  // L'index est vers l'avant (-z), la paume tournée vers le corps.
  [[-0.04, 0.062], [-0.014, 0.07], [0.013, 0.066], [0.038, 0.052]].forEach(([z, l]) => parts.push([one([0, -0.082, z], [-side * 0.022, -0.082 - l, z * 0.92], 0.0155), 0xffffff]));
  parts.push([one([-side * 0.012, -0.03, -0.045], [-side * 0.036, -0.088, -0.074], 0.0175), 0xffffff]);
  return weld(parts);
};
/** Doigts repliés : la main qui tient, ou l'index levé (point). */
export const fistShape = (side, point = false) => {
  const parts = [[ball(0.062, 0, -0.045, 0, 0.7, 1.05, 0.92, 10), 0xffffff]];
  [-0.04, -0.014, 0.013, 0.038].forEach((z, i) => {
    if (point && i === 0) parts.push([rod(0.013, 0.0155, 0, -0.125, z, 0.1, 6), 0xffffff]);
    else parts.push([ball(0.021, -side * 0.02, -0.09, z, 1.2, 0.95, 0.8, 7), 0xffffff]);
  });
  parts.push([ball(0.02, -side * 0.044, -0.066, -0.032, 0.9, 1.5, 1, 7), 0xffffff]);
  return weld(parts);
};
/** Chaussure souple : bout rond, semelle claire. Origine à la cheville. */
export const shoeShape = (sole = 0xe9e2d2) => weld([
  [loft([[0, 0.004, 0.125, 0.05, 0.04], [0, 0.006, 0.06, 0.082, 0.062], [0, -0.004, -0.06, 0.088, 0.054], [0, -0.014, -0.17, 0.08, 0.042], [0, -0.022, -0.235, 0.045, 0.026]], { seg: 12, steps: 3 }), 0xffffff],
  ...(sole === null ? [] : [[loft([[0, -0.052, 0.13, 0.052, 0.015], [0, -0.052, 0.05, 0.088, 0.018], [0, -0.052, -0.08, 0.094, 0.018], [0, -0.052, -0.19, 0.08, 0.018], [0, -0.052, -0.245, 0.04, 0.014]], { seg: 10, steps: 2 }), sole]]),
]);

// ---------- Coiffures ----------
const HAIRLINE = 0.46;
const scalp = (r, cut, tilt) => new THREE.SphereGeometry(r, 28, 14, 0, Math.PI * 2, 0, Math.PI * cut).rotateX(tilt);
/** Chevelure peignée : de fines mèches partent du sommet du crâne, plus claires sur leur arête. */
function combed(cut, tilt, lite) {
  const g = new THREE.SphereGeometry(0.29, lite ? 40 : 72, lite ? 8 : 14, 0, Math.PI * 2, 0, Math.PI * cut), p = g.attributes.position, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(x, z), out = Math.min(1, Math.hypot(x, z) / 0.2), lock = Math.sin(a * 11 + y * 9) * 0.6 + Math.sin(a * 18 - y * 14 + 1) * 0.4, k = 1 + out * (0.022 * lock + 0.012), tip = y < 0.29 * Math.cos(Math.PI * cut) + 0.01 ? 0.009 * lock : 0;
    p.setXYZ(i, x * k, y * (1 + 0.01 * lock * out) + tip, z * k), c.fill(1.12 + 0.42 * lock * out, i * 3, i * 3 + 3);
  }
  g.deleteAttribute("uv"), g.setAttribute("color", new THREE.BufferAttribute(c, 3)), g.rotateX(tilt), g.computeVertexNormals();
  return g;
}
/** Cheveux : "court", "long", "boucle", "chignon". Blanc, à teinter. */
export const hairShape = (kind, lite = false) => {
  const cap = combed(0.53, kind === "nuque" ? 0.86 : HAIRLINE, lite), white = 0xffffff, parts = [[cap, null]];
  if (kind === "nuque") return weld(parts); // sous un bonnet ou un turban
  const curls = lite ? 38 : 56;
  if (kind === "boucle") for (let i = 0; i < curls; i++) {
    const y = 1 - (i / curls) * 1.12, w = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.4, v = new THREE.Vector3(Math.cos(a) * w, y, Math.sin(a) * w).applyAxisAngle(new THREE.Vector3(1, 0, 0), HAIRLINE).multiplyScalar(0.285);
    parts.push([ball((lite ? 0.06 : 0.05) + (i % 3) * 0.007, v.x, v.y, v.z, 1, 1, 1, lite ? 7 : 9), white]);
  } else {
    // Mèche balayée sur le front, et une plus petite par-dessus.
    parts.push([loft([[-0.235, 0.085, -0.13, 0.018, 0.02], [-0.17, 0.168, -0.188, 0.045, 0.026], [-0.05, 0.226, -0.196, 0.066, 0.03], [0.08, 0.22, -0.196, 0.062, 0.03], [0.18, 0.155, -0.182, 0.042, 0.024], [0.238, 0.07, -0.13, 0.014, 0.016]], { seg: lite ? 7 : 12, steps: lite ? 2 : 4, bump: (t, a) => 0.09 * Math.sin(a * 5 + t * 7), color: (t, a) => new THREE.Color().setScalar(1.15 + 0.35 * Math.sin(a * 5 + t * 7)) }), null], [loft([[-0.12, 0.225, -0.13, 0.03, 0.02], [0.02, 0.272, -0.12, 0.066, 0.024], [0.14, 0.24, -0.13, 0.052, 0.02], [0.215, 0.15, -0.13, 0.016, 0.014]], { seg: lite ? 7 : 14, steps: lite ? 2 : 4, bump: (t, a) => 0.09 * Math.sin(a * 5 + t * 5), color: (t, a) => new THREE.Color().setScalar(1.15 + 0.35 * Math.sin(a * 5 + t * 5)) }), null]);
    for (const s of [-1, 1]) parts.push([ball(0.05, s * 0.255, 0.03, -0.075, 0.5, 1.5, 0.9, 8), white]);
  }
  // Cheveux longs : un rideau de mèches tout autour de la nuque, ouvert sur le visage.
  if (kind === "long") parts.push([tube([[-0.45, 0.17, 0.13, 0.075], [-0.4, 0.235, 0.18, 0.06], [-0.24, 0.282, 0.235, 0.03], [-0.04, 0.3, 0.278, 0.006], [0.1, 0.288, 0.272, 0]], {
    seg: lite ? 34 : 72, steps: lite ? 2 : 4, from: 1.02, to: Math.PI * 2 - 1.02, fold: (y, a) => 0.03 * Math.sin(a * 11 + y * 9) + 0.02 * Math.sin(a * 18 - y * 14), shade: (y, a) => 1.12 + 0.28 * Math.sin(a * 11 + y * 9) + 0.16 * Math.sin(a * 18 - y * 14),
  }), null]);
  if (kind === "chignon") parts.push([ball(0.12, 0, 0.23, 0.2, 1, 0.95, 1, 12), white]);
  return weld(parts);
};
/**
 * Orientation d'une main dans le repère du buste. fore = direction de l'avant-bras, lean = buste penché. La paume
 * regarde la cuisse bras ballant, le sol (palm = 1) ou le ciel (-1) bras plié, et l'avant main levée ; flat = 1 la pose à plat,
 * cross = 1 la couche en travers du corps.
 */
const fingers = new THREE.Vector3(), palmTo = new THREE.Vector3(), up = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), basis = new THREE.Matrix4();
const soft = (x) => ((x = Math.min(1, Math.max(0, x))), x * x * (3 - 2 * x));
export function handTurn(out, fore, lean, side, palm, flat, cross = 0) {
  const lift = soft((fore.y + 0.97) / 0.5), high = soft((fore.y - 0.25) / 0.6), open = (1 - palm) / 2;
  palmTo.set(-side * (1 - lift), lift * (open * (1 - high * 0.5) - (1 - open) * (1 - high)), lift * high * (open * 0.85 - (1 - open)));
  fingers.copy(fore);
  if (flat > 0.01) {
    up.set(0, Math.cos(lean), Math.sin(lean));
    X.copy(fore).addScaledVector(up, -fore.dot(up));
    if (X.lengthSq() > 0.02) fingers.lerp(X.normalize().addScaledVector(up, -0.06), flat).normalize();
    palmTo.lerp(up.negate(), flat);
  }
  if (cross > 0.01) fingers.lerp(X.set(-side * 0.98, 0.05, -0.12), cross).normalize(), palmTo.lerp(X.set(0, 0, 1), cross);
  palmTo.addScaledVector(fingers, -palmTo.dot(fingers));
  if (palmTo.lengthSq() < 1e-4) palmTo.set(-side, 0, 0).addScaledVector(fingers, side * fingers.x);
  X.copy(palmTo.normalize()).multiplyScalar(-side), Y.copy(fingers).negate(), Z.crossVectors(X, Y);
  return out.setFromRotationMatrix(basis.makeBasis(X, Y, Z));
}

/** Hijab : voile ajusté autour du visage, plis sur les épaules. */
export const hijabShape = once((alone = false) => {
  const g = new THREE.SphereGeometry(0.31, alone ? 44 : 26, alone ? 26 : 15, 0, Math.PI * 2, 0, Math.PI * 0.735).rotateX(1.35), tint = (k) => new THREE.Color(k, k, k), p = g.attributes.position, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    // Volume du chignon à l'arrière, tissu tiré vers le menton, plis qui partent du visage.
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), back = soft((z + 0.08) / 0.3), low = soft((-y - 0.02) / 0.25), a = Math.atan2(y + 0.05, Math.abs(x)), ply = Math.sin(a * 8 + z * 9 + (x > 0 ? 0.8 : 0)) * soft((z + 0.2) / 0.16) * (1 - 0.6 * back);
    p.setXYZ(i, x * (1 - 0.13 * low + 0.014 * ply), y * (1 - 0.03 * back) + 0.014 * back, z * (1 + 0.1 * back * (1 - low)) + 0.008 * ply), c.fill(0.965 + 0.05 * ply, i * 3, i * 3 + 3);
  }
  g.deleteAttribute("uv"), g.computeVertexNormals(), g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  // Bord du voile, roulé autour du visage, puis drapé qui tombe devant et derrière.
  const rim = new THREE.TorusGeometry(0.229, 0.0145, alone ? 8 : 5, alone ? 44 : 26).rotateX(-0.22).translate(0, -0.046, -0.205), rp = rim.attributes.position;
  for (let i = 0; i < rp.count; i++) rp.setX(i, rp.getX(i) * (1 - 0.13 * soft((-rp.getY(i) - 0.02) / 0.25)));
  const fold = (z, w, h, y, k) => [loft([[0, y + h, z * 0.55, w * 0.62, 0.17], [0, y + h * 0.5, z * 0.8, w * 0.85, 0.16], [0, y, z, w, 0.12], [0, y - h * 0.35, z * 1.05, w * 0.7, 0.05]], { seg: 20, steps: 3, bump: (_, a) => 0.05 * Math.sin(a * 7) }), tint(k)];
  if (alone) return weld([[g, null], [rim, tint(0.94)], [loft([[0, -0.2, -0.02, 0.2, 0.2], [0, -0.3, 0, 0.17, 0.17], [0, -0.38, 0, 0.18, 0.17]], { seg: 20, steps: 3 }), tint(0.95)]]);
  return weld([[g, null], [rim, tint(0.94)], fold(-0.08, 0.31, 0.24, -0.38, 0.97), fold(0.13, 0.3, 0.26, -0.36, 0.93)]);
});
/** Drapé du hijab, sur les épaules et la poitrine (repère du buste) : des plis qui s'ouvrent vers le bas. */
export const drapeShape = once(() => {
  const rows = [[0.165, 0.95], [0.205, 0.88], [0.3, 0.8], [0.425, 0.715], [0.492, 0.61], [0.51, 0.46], [0.505, 0.385], [0.495, 0.38]], g = new THREE.LatheGeometry(rows.map(([x, y]) => new THREE.Vector2(x, y)), 56), p = g.attributes.position, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(x, -z), down = Math.min(1, Math.max(0, (0.88 - y) / 0.48)), wave = Math.sin(a * 9 + 1.1 + y * 5) * 0.55 + Math.sin(a * 5 - 0.7 - y * 7) * 0.45;
    p.setXYZ(i, x * (1 + 0.04 * down * wave), y - 0.07 * down * Math.cos(a) ** 2 + 0.012 * down * wave, z * (0.86 - 0.08 * down) * (1 + 0.07 * down * wave)), c.fill(0.93 + 0.09 * wave * down, i * 3, i * 3 + 3);
  }
  g.deleteAttribute("uv"), g.computeVertexNormals(), g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  return g;
});
/** Barbe fournie, qui suit la mâchoire et laisse voir la bouche ; long = barbe qui descend. */
export const beardShape = once((long = 0, lite = false) => {
  const pos = [], tone = [], idx = [], beat = lite ? 2 : 1, U = lite ? 24 : 48, V = lite ? 5 : 8, g = new THREE.BufferGeometry(), step = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);
  for (let j = 0; j <= V; j++) for (let i = 0; i <= U; i++) {
    const u = (i / U - 0.5) * 2, w = Math.abs(u), a = u * 1.5, v = j / V;
    // Bord du haut : sous la lèvre au milieu, au coin des lèvres, puis en montant vers l'oreille.
    const top = -0.148 + 0.074 * step(0.17, 0.33, w) + 0.1 * step(0.45, 1, w), end = -0.262 - 0.03 * Math.cos(a) + 0.13 * step(0.55, 1, w) - long * Math.max(0, Math.cos(a * 1.35)) ** 1.5, y = top + (end - top) * v;
    const down = Math.min(1, Math.max(0, -y / HEAD)), ring = Math.sqrt(Math.max(0.1, 1 - down ** 2 * 0.88)), puff = 0.007 + 0.03 * Math.sin(Math.PI * Math.min(1, 0.12 + v * 0.8)) * (1 - 0.35 * w), curl = 0.0045 * Math.sin(i * beat * 1.55 + j * beat * 0.7), k = 1.1 + 0.3 * Math.sin(i * beat * 1.55 + j * beat * 0.7);
    tone.push(k, k, k);
    const r = HEAD * ring * (1 - 0.12 * down) + puff + curl;
    pos.push(Math.sin(a) * r * 0.985, y, -Math.cos(a) * r - 0.02 * v * Math.cos(a));
    if (i < U && j < V) idx.push(j * (U + 1) + i, j * (U + 1) + i + 1, (j + 1) * (U + 1) + i, j * (U + 1) + i + 1, (j + 1) * (U + 1) + i + 1, (j + 1) * (U + 1) + i);
  }
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)), g.setAttribute("color", new THREE.Float32BufferAttribute(tone, 3)), g.setIndex(idx), g.computeVertexNormals();
  const tash = [-1, 1].map((s) => [loft([[0, -0.06, -0.283, 0.011, 0.014], [s * 0.04, -0.066, -0.278, 0.012, 0.015], [s * 0.078, -0.086, -0.258, 0.01, 0.012], [s * 0.1, -0.112, -0.243, 0.007, 0.01]], { seg: 7, steps: 3 }), 0xffffff]);
  return weld([[g, null], ...tash, [ball(0.016, 0, -0.142, -0.258, 1.1, 1, 0.7, 7), 0xffffff]]);
});
export const capShape = once(() => weld([[scalp(0.302, 0.37, 0.16), 0xffffff], [new THREE.CylinderGeometry(0.258, 0.293, 0.09, 36, 1, true).rotateX(0.16).translate(0, 0.128, 0.022), new THREE.Color(0.93, 0.93, 0.93)]]));
export const fezShape = once(() => weld([[new THREE.CylinderGeometry(0.17, 0.215, 0.23, 22).translate(0, 0.325, 0.03), 0xffffff], [rod(0.008, 0.008, 0, 0.45, 0.03, 0.03, 5), 0x1b1714], [loft([[0, 0.455, 0.03, 0.008, 0.008], [0.09, 0.45, 0.07, 0.008, 0.008], [0.17, 0.36, 0.1, 0.01, 0.01], [0.19, 0.25, 0.1, 0.02, 0.02]], { seg: 5, steps: 3 }), 0x1b1714]]));
/** Capuche de djellaba, rabattue dans le dos (repère du buste). */
export const hoodShape = once(() => weld([[loft([[0, 0.8, -0.1, 0.17, 0.05], [0, 0.77, 0.08, 0.25, 0.1], [0, 0.66, 0.25, 0.23, 0.1], [0, 0.45, 0.335, 0.12, 0.055], [0, 0.3, 0.345, 0.03, 0.02]], { seg: 14, steps: 3 }), 0xffffff]]));

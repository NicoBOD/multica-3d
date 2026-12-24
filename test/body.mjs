// Mesure un geste : le point le plus bas de chaque partie du corps, avec les mêmes formes que avatar.js.
import { RIG } from "../public/poses.js";

/** Rotation autour de l'axe x (celle de three.js) dans le plan (y, z). */
const turn = ([y, z], a) => [y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];
const add = (a, b) => [a[0] + b[0], a[1] + b[1]];

/** { partie: hauteur du point le plus bas } ; le sol est à -SOLE. Le côté (x) est ignoré : splay et roll sont petits. */
export function lowest(p, robe = true) {
  const out = {}, put = (name, y) => (out[name] = Math.min(out[name] ?? 9, y));
  const root = [p.y, p.z], torso = add(root, [RIG.torsoY, 0]);
  const inTorso = (v) => add(torso, turn(v, -p.lean));
  for (const y of [0.09, 0.59]) put("buste", inTorso([y, 0])[0] - 0.3);
  const head = add(inTorso([RIG.neckY, 0]), turn([RIG.headUp, 0], -p.lean - p.nod));
  put("tête", head[0] - 0.365);
  for (const [y, z] of [[p.ly, p.lz], [p.ry, p.rz]]) put("mains", inTorso([y, z])[0] - 0.07);
  const r = robe ? 0.155 : 0.095, half = robe ? 0.065 : 0.1;
  for (const [h, k] of [[p.hl, p.kl], [p.hr, p.kr]]) {
    const hip = add(root, [RIG.hipY, 0]), knee = add(hip, turn([-RIG.thigh, 0], h)), foot = add(knee, turn([-RIG.shin, 0], h - k));
    for (const d of [-half, half]) {
      put("cuisses", add(hip, turn([-RIG.thigh / 2 + d, 0], h))[0] - r);
      put("tibias", add(knee, turn([-RIG.shin / 2 + (robe ? 0.02 : 0) + d, 0], h - k))[0] - r);
    }
    for (const y of [-0.07, 0.03]) for (const z of [-0.24, 0.1]) put("pieds", add(foot, turn([y, z], h - k - p.foot))[0]);
    out.genou = Math.max(out.genou ?? -9, -knee[1]);
  }
  return out;
}

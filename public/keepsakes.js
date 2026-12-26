// Les souvenirs posés sur les bureaux : plante, cadre et trophée, ou théière, lanterne et calligraphie en
// mode muslim. Trois lots au plus, refaits seulement quand un agent s'installe, s'en va ou gagne un objet.
import * as THREE from "three";
import { SPOTS, deskPoint } from "./desk.js";
import { roomLight } from "./roomlight.js";
import { ball, block, instances, loft, rod, slab, weld } from "./shapes.js";
import { STEPS, tierOf } from "./wins.js";

const bare = (parts) => weld(parts.map(([g, c]) => (g.deleteAttribute("uv"), [g, c])));
const TAU = Math.PI * 2;
/** Feuille charnue, penchée de a autour du pot. */
const leaf = (len, w, lean, a, c, y) => [loft([[0, 0, 0, w * 0.6, 0.012], [0, len * 0.4, 0, w, 0.02], [0, len * 0.8, 0, w * 0.6, 0.014], [0, len, 0, 0.004, 0.004]], { seg: 8, steps: 3 }).rotateX(lean).rotateY(a).translate(0, y, 0), c];
/** Petite plante grasse dans un pot qui sourit. */
const plant = () => bare([
  [rod(0.105, 0.078, 0, 0.075, 0, 0.15, 22), 0xe58a62], [rod(0.116, 0.112, 0, 0.152, 0, 0.034, 22), 0xf09c74], [rod(0.1, 0.1, 0, 0.165, 0, 0.012, 18), 0x5a4031],
  ...[-1, 1].flatMap((s) => [[ball(0.011, s * 0.034, 0.092, 0.09, 1, 1.25, 0.6, 8), 0x3a2620], [ball(0.013, s * 0.058, 0.072, 0.082, 1, 0.7, 0.5, 8), 0xf7b59b]]), [new THREE.TorusGeometry(0.014, 0.0035, 5, 10, Math.PI).rotateZ(Math.PI).translate(0, 0.078, 0.0935), 0x3a2620],
  ...Array.from({ length: 7 }, (_, i) => leaf(0.17, 0.042, 0.95, (i / 7) * TAU, 0x5fae6e, 0.165)), ...Array.from({ length: 6 }, (_, i) => leaf(0.19, 0.038, 0.52, (i / 6) * TAU + 0.4, 0x79c383, 0.17)), leaf(0.2, 0.034, 0.08, 0.3, 0x9ad79a, 0.17), leaf(0.18, 0.032, 0.14, 2.4, 0x9ad79a, 0.17),
  [ball(0.026, 0.0, 0.378, 0.015, 1, 0.8, 1, 10), 0xf78fa7], [ball(0.011, 0.0, 0.398, 0.018, 1, 1, 1, 8), 0xffe08a],
]);
/** Coupe dorée sur son socle, avec une étoile. */
const trophy = () => {
  const star = new THREE.Shape();
  for (let i = 0; i < 10; i++) star[i ? "lineTo" : "moveTo"](Math.sin((i * Math.PI) / 5) * (i % 2 ? 0.019 : 0.044), Math.cos((i * Math.PI) / 5) * (i % 2 ? 0.019 : 0.044));
  const lathe = new THREE.LatheGeometry([[0.001, 0.09], [0.055, 0.092], [0.03, 0.115], [0.017, 0.15], [0.026, 0.178], [0.075, 0.2], [0.106, 0.25], [0.113, 0.33], [0.121, 0.345], [0.112, 0.348], [0.1, 0.27], [0.001, 0.215]].map(([x, y]) => new THREE.Vector2(x, y)), 28);
  return bare([
    [slab(0.19, 0.075, 0.19, 0.012, 0, 0.0375, 0), 0x5b3a27], [block(0.11, 0.036, 0.005, 0, 0.04, 0.097), 0xe9c15a], [lathe, 0xf2b93b],
    ...[-1, 1].map((s) => [new THREE.TorusGeometry(0.047, 0.011, 8, 18, Math.PI * 1.15).rotateZ(s > 0 ? -Math.PI * 0.57 : Math.PI * 0.42).translate(s * 0.112, 0.282, 0), 0xf2b93b]),
    ...[1, -1].map((s) => [new THREE.ExtrudeGeometry(star, { depth: 0.012, bevelEnabled: false }).translate(0, 0, -0.006).rotateY(s > 0 ? 0 : Math.PI).translate(0, 0.285, s * 0.111), 0xfff1b8]),
  ]);
};
/** Théière d'argent sur son plateau, avec un verre de thé. */
const teapot = () => bare([
  [rod(0.185, 0.175, 0, 0.012, 0, 0.018, 28), 0xe8c566], [new THREE.TorusGeometry(0.183, 0.008, 6, 30).rotateX(Math.PI / 2).translate(0, 0.022, 0), 0xc99d3c],
  [ball(0.098, -0.03, 0.125, 0, 1, 1.02, 1, 20), 0xdfe4e8], [rod(0.052, 0.066, -0.03, 0.036, 0, 0.03, 18), 0xc9d0d6], [ball(0.066, -0.03, 0.215, 0, 1, 0.6, 1, 16), 0xeef2f4], [ball(0.017, -0.03, 0.268, 0, 1, 1.3, 1, 10), 0xe0a93b],
  [loft([[0.05, 0.11, 0, 0.028, 0.028], [0.105, 0.135, 0, 0.018, 0.018], [0.135, 0.2, 0, 0.013, 0.013], [0.165, 0.222, 0, 0.011, 0.011]], { seg: 10, steps: 4 }), 0xdfe4e8], [new THREE.TorusGeometry(0.062, 0.011, 8, 18, Math.PI).rotateZ(Math.PI / 2).translate(-0.112, 0.14, 0), 0xb98a3a],
  [rod(0.034, 0.026, 0.095, 0.062, 0.085, 0.085, 14), 0xd98f2a], [rod(0.0355, 0.034, 0.095, 0.107, 0.085, 0.012, 14), 0xf4e2b4], [ball(0.014, 0.1, 0.118, 0.085, 1.5, 0.5, 0.9, 8), 0x4f9a55],
]);
/** Lanterne de laiton aux verres de couleur. */
const lamp = () => bare([
  [rod(0.1, 0.112, 0, 0.018, 0, 0.034, 8), 0xd9a93f], [rod(0.082, 0.1, 0, 0.045, 0, 0.024, 8), 0xb98630],
  ...Array.from({ length: 8 }, (_, i) => [block(0.056, 0.165, 0.006).translate(0, 0.143, 0.077).rotateY((i / 8) * TAU), [0xff9a3d, 0xffcf5a, 0x4fbf9a, 0xffcf5a][i % 4]]), ...Array.from({ length: 8 }, (_, i) => [rod(0.0065, 0.0065, 0, 0.143, 0.084, 0.172, 6).rotateY(((i + 0.5) / 8) * TAU), 0xb98630]),
  [rod(0.09, 0.095, 0, 0.234, 0, 0.022, 8), 0xd9a93f], [ball(0.078, 0, 0.243, 0, 1, 0.95, 1, 18), 0xd9a93f], [rod(0.007, 0.012, 0, 0.332, 0, 0.05, 8), 0xb98630], [new THREE.TorusGeometry(0.026, 0.006, 6, 16).translate(0, 0.375, 0), 0xd9a93f],
]);

const FRAME = { w: 0.36, h: 0.29 };
/** Cadre à poser, la même image des deux côtés pour se voir de partout. paint(x, w, h) dessine l'image. */
function frame(paint) {
  const c = document.createElement("canvas");
  c.width = 288, c.height = 232;
  paint(c.getContext("2d"), c.width, c.height);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace, map.anisotropy = 4;
  return { geo: new THREE.BoxGeometry(FRAME.w, FRAME.h, 0.022).translate(0, FRAME.h / 2, 0).rotateX(-0.16).translate(0, 0.004, 0.01), material: roomLight(new THREE.MeshStandardMaterial({ map, roughness: 0.55 })) };
}
/** Baguette du cadre : elle fait aussi la tranche, dont l'image ne montre que le bord. */
const border = (x, w, h, a, b, m = 20) => ((x.fillStyle = a), x.fillRect(0, 0, w, h), (x.fillStyle = b), x.fillRect(m * 0.6, m * 0.6, w - m * 1.2, h - m * 1.2));
/** Un souvenir de bord de mer : soleil, collines et petit voilier. */
const seaside = () => frame((x, w, h) => {
  border(x, w, h, "#b98a5a", "#fffaf0", 34);
  x.save(), x.beginPath(), x.rect(34, 34, w - 68, h - 68), x.clip();
  const sky = x.createLinearGradient(0, 34, 0, h * 0.62);
  sky.addColorStop(0, "#8fd0ee"), sky.addColorStop(1, "#ffe3b8"), (x.fillStyle = sky), x.fillRect(0, 0, w, h);
  (x.fillStyle = "#ffd257"), x.beginPath(), x.arc(w * 0.68, h * 0.4, 20, 0, 7), x.fill();
  for (const [cx, r, c] of [[60, 60, "#7fb98a"], [150, 42, "#9bcb98"]]) (x.fillStyle = c), x.beginPath(), x.ellipse(cx, h * 0.62, r, r * 0.55, 0, Math.PI, 0), x.fill();
  (x.fillStyle = "#3d9fbf"), x.fillRect(0, h * 0.61, w, h), (x.fillStyle = "#f5dfb0"), x.beginPath(), x.ellipse(w * 0.3, h * 0.9, w * 0.55, 30, 0.05, 0, 7), x.fill();
  (x.fillStyle = "#ffffff"), x.beginPath(), x.moveTo(196, h * 0.7), x.lineTo(196, h * 0.44), x.lineTo(224, h * 0.68), x.fill(), (x.fillStyle = "#e2694a"), x.beginPath(), x.moveTo(180, h * 0.71), x.lineTo(232, h * 0.71), x.lineTo(222, h * 0.77), x.lineTo(190, h * 0.77), x.fill();
  x.restore();
});
/** « Itqan » : le travail bien fait. Un mot choisi pour rester un simple encouragement, pas un texte sacré. */
const calligraphy = () => frame((x, w, h) => {
  border(x, w, h, "#c99d3c", "#1f5a42", 26);
  x.fillStyle = "#fbf4e2", x.fillRect(30, 30, w - 60, h - 60), (x.strokeStyle = "#c99d3c"), (x.lineWidth = 3), x.strokeRect(38, 38, w - 76, h - 76);
  for (const [cx, cy] of [[52, 52], [w - 52, 52], [52, h - 52], [w - 52, h - 52]]) for (const r of [0, Math.PI / 4]) x.save(), x.translate(cx, cy), x.rotate(r), (x.fillStyle = "#2f7d5b"), x.fillRect(-7, -7, 14, 14), x.restore();
  (x.fillStyle = "#173f30"), (x.direction = "rtl"), (x.textAlign = "center"), (x.textBaseline = "middle"), (x.font = '600 84px "Amiri", "Scheherazade New", "Noto Naskh Arabic", "Geeza Pro", "Traditional Arabic", serif');
  x.fillText("إتقان", w / 2, h / 2 - 2, w - 100);
});

const MOST = 128, SIZE = 1.05;
export function createKeepsakes(ctx, root) {
  const group = new THREE.Group();
  root.add(group);
  let world = null, lots = [], drawn = "";
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), scl = new THREE.Vector3();

  function build(muslim) {
    for (const o of lots) o.removeFromParent(), o.geometry.dispose(), o.material.map?.dispose(), o.dispose();
    const plain = (extra) => roomLight(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, ...extra }));
    const { geo, material } = muslim ? calligraphy() : seaside();
    const second = [geo, material], metal = { roughness: 0.3, metalness: 0.45 };
    const shapes = muslim ? [[teapot(), plain(metal)], [lamp(), plain({ roughness: 0.4, metalness: 0.2 })], second] : [[plant(), plain()], second, [trophy(), plain(metal)]];
    lots = shapes.map(([g, mat]) => {
      const o = instances(g, mat, MOST, { moving: false });
      o.count = 0, group.add(o);
      return o;
    });
    world = muslim, (drawn = "");
  }
  return {
    group,
    /** À chaque lecture : qui est assis où, avec combien de réussites. */
    update() {
      const here = [];
      for (const [id, av] of ctx.avatars) {
        const st = av.spot?.seat, k = st?.owner === id ? tierOf(av.agent?.wins) : 0;
        if (k) here.push([st, k]);
      }
      const muslim = ctx.muslim(), sig = `${muslim}|${here.map(([st, k]) => `${st.pos.x.toFixed(1)},${st.pos.z.toFixed(1)}:${k}`).join("|")}`;
      if (here.length && world !== muslim) build(muslim);
      if (sig === drawn || !lots.length) return;
      drawn = sig;
      STEPS.forEach((_, i) => {
        let n = 0;
        for (const [st, k] of here) {
          if (k <= i || n >= MOST) continue;
          const p = deskPoint(st, ctx.elev, SPOTS.keepsakes[i][0], 0, SPOTS.keepsakes[i][1]);
          lots[i].setMatrixAt(n++, m.compose(pos.set(...p), q.setFromAxisAngle(up, st.rot + [0.25, -0.24, 0.2][i]), scl.setScalar(SIZE)));
        }
        lots[i].count = n, lots[i].visible = n > 0, lots[i].instanceMatrix.needsUpdate = true;
      });
    },
  };
}

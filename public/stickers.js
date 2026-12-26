// Petites images qui font toujours face à la caméra : émotions au-dessus des têtes, cœurs des chats,
// étoiles des colis. Toutes sont dessinées ici, sur une seule planche, et affichées en un seul passage.
import * as THREE from "three";

const CELL = 128, COLS = 4, INK = "#3b3a36";
/** Chaque dessin tient dans un carré de 100, le centre en (0, 0). */
const DRAW = {
  idee(x) {
    for (let i = 0; i < 5; i++) line(x, [[Math.cos(-2.75 + i * 0.6) * 38, -8 + Math.sin(-2.75 + i * 0.6) * 38], [Math.cos(-2.75 + i * 0.6) * 46, -8 + Math.sin(-2.75 + i * 0.6) * 46]], "#f2a922", 6);
    fill(x, "#ffd23f", () => (x.arc(0, -8, 27, 2.35, 0.79), x.quadraticCurveTo(12, 18, 12, 24), x.lineTo(-12, 24), x.quadraticCurveTo(-12, 18, -19, 11)));
    fill(x, "#fff3b0", () => x.ellipse(-9, -17, 7, 10, 0.5, 0, 7));
    fill(x, "#8c97a3", () => x.roundRect(-12, 26, 24, 14, 5));
  },
  goutte(x) {
    fill(x, "#4fb4e8", () => (x.moveTo(0, -42), x.bezierCurveTo(8, -20, 30, -4, 28, 16), x.arc(0, 14, 28, 0.05, Math.PI), x.bezierCurveTo(-30, -4, -8, -20, 0, -42)));
    fill(x, "#c9ecfb", () => x.ellipse(-11, 16, 6, 11, 0.35, 0, 7));
  },
  zzz(x) {
    for (const [px, py, s] of [[-20, 24, 0.75], [2, 0, 1], [26, -25, 0.62]]) line(x, [[px - 15 * s, py - 14 * s], [px + 15 * s, py - 14 * s], [px - 15 * s, py + 14 * s], [px + 15 * s, py + 14 * s]], "#7c86c6", 10 * s);
  },
  tasse(x) {
    for (const dx of [-13, 7]) line(x, [[dx, -20], [dx + 6, -27], [dx, -34], [dx + 6, -42]], "#c9b8a4", 6);
    x.lineWidth = 9, (x.strokeStyle = "#c8663f"), x.beginPath(), x.arc(22, 8, 13, -1.6, 1.6), x.stroke();
    fill(x, "#e07a4b", () => (x.moveTo(-32, -10), x.lineTo(24, -10), x.lineTo(24, 14), x.quadraticCurveTo(22, 36, -4, 36), x.quadraticCurveTo(-30, 36, -32, 14)));
    fill(x, "#6b3f26", () => x.ellipse(-4, -10, 28, 7, 0, 0, 7));
  },
  the(x) {
    for (const dx of [-11, 8]) line(x, [[dx, -24], [dx + 5, -31], [dx, -38], [dx + 5, -45]], "#b9c7ae", 6);
    fill(x, "#d9942c", () => (x.moveTo(-23, -10), x.lineTo(23, -10), x.lineTo(16, 36), x.quadraticCurveTo(0, 41, -16, 36)));
    fill(x, "#f6e7c4", () => (x.moveTo(-25, -18), x.lineTo(25, -18), x.lineTo(23, -8), x.lineTo(-23, -8)));
    fill(x, "#e3bb52", () => (x.moveTo(-20, 8), x.lineTo(20, 8), x.lineTo(19, 16), x.lineTo(-19, 16)));
    for (const [a, b, r] of [[-8, -20, -0.5], [6, -23, 0.6]]) x.save(), x.translate(a, b), x.rotate(r), fill(x, "#4d9a55", () => x.ellipse(0, 0, 11, 6, 0, 0, 7)), x.restore();
  },
  question(x) {
    line(x, Array.from({ length: 15 }, (_, i) => [Math.cos(-2.9 + i * 0.31) * 19, -17 + Math.sin(-2.9 + i * 0.31) * 19]).concat([[3, 6], [0, 15]]), "#d2553c", 14);
    fill(x, "#d2553c", () => x.arc(0, 34, 8.5, 0, 7));
  },
  etoile(x) {
    fill(x, "#ffc933", () => star(x, 40, 19)), fill(x, "#ffe795", () => x.ellipse(-9, -12, 6, 9, 0.6, 0, 7));
  },
  points(x) {
    fill(x, "#5e9f86", () => (x.roundRect(-40, -30, 80, 50, 22), x.moveTo(-18, 14), x.lineTo(-24, 38), x.lineTo(4, 16)));
    for (const dx of [-20, 0, 20]) fill(x, "#ffffff", () => x.arc(dx, -5, 6.5, 0, 7));
  },
  sablier(x) {
    fill(x, "#dff0f2", () => (x.moveTo(-22, -34), x.lineTo(22, -34), x.bezierCurveTo(22, -8, 5, -6, 5, 0), x.bezierCurveTo(5, 6, 22, 8, 22, 34), x.lineTo(-22, 34), x.bezierCurveTo(-22, 8, -5, 6, -5, 0), x.bezierCurveTo(-5, -6, -22, -8, -22, -34)));
    fill(x, "#e8b04b", () => (x.moveTo(-14, -18), x.lineTo(14, -18), x.quadraticCurveTo(8, -6, 0, -1), x.quadraticCurveTo(-8, -6, -14, -18)));
    fill(x, "#e8b04b", () => (x.moveTo(-19, 34), x.quadraticCurveTo(-10, 14, 0, 13), x.quadraticCurveTo(10, 14, 19, 34)));
    for (const y of [-38, 38]) fill(x, "#8a5a34", () => x.roundRect(-29, y - 6, 58, 12, 5));
  },
  nuage(x) {
    for (const dx of [-18, 2, 22]) line(x, [[dx, 20], [dx - 6, 37]], "#5aa9d6", 7);
    fill(x, "#a9b4c0", () => (x.arc(-20, -2, 17, 1.57, 4.7), x.arc(-4, -17, 21, 3.4, 5.9), x.arc(20, -3, 18, 4.6, 1.57), x.lineTo(-20, 15)));
    fill(x, "#cfd7df", () => x.ellipse(-8, -22, 10, 6, -0.4, 0, 7));
  },
  coeur(x) {
    fill(x, "#f0567a", () => (x.moveTo(0, 38), x.bezierCurveTo(-60, -4, -36, -48, 0, -20), x.bezierCurveTo(36, -48, 60, -4, 0, 38)));
    fill(x, "#ffb3c4", () => x.ellipse(-18, -16, 7, 10, 0.6, 0, 7));
  },
  bravo(x) {
    // Deux mains qui applaudissent, et trois petits éclats.
    for (const a of [-2.1, -1.57, -1.04]) line(x, [[Math.cos(a) * 34, 4 + Math.sin(a) * 34], [Math.cos(a) * 45, 4 + Math.sin(a) * 45]], "#f2a922", 7);
    for (const s of [-1, 1]) x.save(), x.translate(s * 11, 12), x.rotate(s * 0.42), fill(x, s < 0 ? "#f3bb8a" : "#ffd0a3", () => (x.roundRect(-13, -26, 26, 48, 12), x.roundRect(s * 9 - 5, -10, 13, 24, 6))), x.restore();
  },
};
export const NAMES = Object.keys(DRAW);

function fill(x, color, path) {
  x.fillStyle = color;
  x.beginPath(), path(), x.closePath(), x.fill();
}
function line(x, pts, color, w) {
  Object.assign(x, { strokeStyle: color, lineWidth: w, lineCap: "round", lineJoin: "round" });
  x.beginPath(), pts.forEach(([a, b], i) => x[i ? "lineTo" : "moveTo"](a, b)), x.stroke();
}
function star(x, R, r) {
  for (let i = 0; i < 10; i++) x[i ? "lineTo" : "moveTo"](Math.sin((i * Math.PI) / 5) * (i % 2 ? r : R), -Math.cos((i * Math.PI) / 5) * (i % 2 ? r : R));
}

/** La planche : chaque dessin est cerné de blanc, comme un autocollant, pour se lire sur tous les fonds. */
function sheet() {
  const rows = Math.ceil(NAMES.length / COLS), c = document.createElement("canvas");
  c.width = COLS * CELL, c.height = rows * CELL;
  const out = c.getContext("2d"), one = document.createElement("canvas");
  one.width = one.height = CELL;
  const x = one.getContext("2d");
  NAMES.forEach((n, i) => {
    x.setTransform(1, 0, 0, 1, 0, 0), x.clearRect(0, 0, CELL, CELL);
    x.setTransform(0.98, 0, 0, 0.98, CELL / 2, CELL / 2);
    DRAW[n](x);
    const X = (i % COLS) * CELL, Y = Math.floor(i / COLS) * CELL;
    // Le contour : la silhouette, décalée tout autour.
    x.setTransform(1, 0, 0, 1, 0, 0);
    const edge = document.createElement("canvas");
    edge.width = edge.height = CELL;
    const e = edge.getContext("2d");
    for (const [color, r] of [[INK, 6.2], ["#ffffff", 5]]) {
      e.globalCompositeOperation = "source-over", e.clearRect(0, 0, CELL, CELL);
      for (let a = 0; a < 6.28; a += 0.39) e.drawImage(one, Math.cos(a) * r, Math.sin(a) * r);
      e.globalCompositeOperation = "source-in", (e.fillStyle = color), e.fillRect(0, 0, CELL, CELL);
      out.globalAlpha = color === INK ? 0.4 : 1, out.drawImage(edge, X, Y);
    }
    out.globalAlpha = 1, out.drawImage(one, X, Y);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace, t.anisotropy = 4;
  return { map: t, rows };
}

/** begin(), puis put() pour chaque image, puis end(). size en mètres ; tilt en radians ; alpha de 0 à 1. */
export function createStickers(parent, max = 96) {
  const { map, rows } = sheet(), geo = new THREE.PlaneGeometry(1, 1);
  const what = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); // case (colonne, ligne), transparence, inclinaison
  geo.setAttribute("aWhat", what);
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, fog: false });
  material.color.setScalar(1.12); // le rendu final adoucit les blancs
  material.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec4 aWhat; varying float vShow;")
      .replace("#include <uv_vertex>", `#include <uv_vertex>\nvMapUv = vec2((uv.x + aWhat.x) / ${COLS}.0, 1.0 - (1.0 - uv.y + aWhat.y) / ${rows}.0); vShow = aWhat.z;`)
      .replace("#include <project_vertex>", `vec4 mvPosition = viewMatrix * modelMatrix * vec4(instanceMatrix[3].xyz, 1.0);
        float c = cos(aWhat.w), s = sin(aWhat.w);
        mvPosition.xy += mat2(c, s, -s, c) * position.xy * instanceMatrix[0].x;
        gl_Position = projectionMatrix * mvPosition;`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vShow;").replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.a *= vShow;");
  };
  material.customProgramCacheKey = () => "vignettes";
  const lot = new THREE.InstancedMesh(geo, material, max);
  lot.instanceMatrix.setUsage(THREE.DynamicDrawUsage), what.setUsage(THREE.DynamicDrawUsage);
  lot.count = 0, lot.visible = false, lot.renderOrder = 6, lot.raycast = () => {};
  lot.frustumCulled = false; // les images changent de place à chaque instant : un contour calculé une fois les ferait disparaître
  parent.add(lot);
  const a = lot.instanceMatrix.array, at = new Map(NAMES.map((n, i) => [n, [i % COLS, Math.floor(i / COLS)]]));
  let n = 0;
  return {
    mesh: lot,
    begin: () => (n = 0),
    put(name, x, y, z, size, alpha = 1, tilt = 0) {
      const cell = at.get(name);
      if (!cell || n >= max || alpha < 0.02 || size < 0.001) return;
      const i = n * 16;
      a[i] = a[i + 5] = a[i + 10] = size, (a[i + 12] = x), (a[i + 13] = y), (a[i + 14] = z), (a[i + 15] = 1);
      what.setXYZW(n++, cell[0], cell[1], alpha, tilt);
    },
    end() {
      if (!n && !lot.count) return;
      lot.count = n, lot.visible = n > 0;
      // On n'envoie que les images affichées, pas toute la planche.
      for (const [o, size] of [[lot.instanceMatrix, 16], [what, 4]]) o.clearUpdateRanges(), o.addUpdateRange(0, n * size), (o.needsUpdate = true);
    },
  };
}

import { test } from "node:test";
import assert from "node:assert/strict";
import { THREE } from "./three.mjs";
const { dressTower, ironMaterial, wallMaterial } = await import("../public/facade.js");
const { STYLES, stylesOf } = await import("../public/facade-styles.js");
const { FACADES } = await import("../public/facade-prefs.js");
const { createMason, sidesOf } = await import("../public/masonry.js");

const compile = (m) => {
  const std = THREE.ShaderLib.standard, s = { uniforms: {}, vertexShader: std.vertexShader, fragmentShader: std.fragmentShader };
  return m.onBeforeCompile(s), s;
};

test("chaque style proposé existe, dans le bon mode", () => {
  for (const [mode, ids] of Object.entries(FACADES)) assert.deepEqual(stylesOf(mode === "muslim").map((s) => s.id), ids);
  assert.deepEqual(new Set([...FACADES.normal, ...FACADES.muslim]), new Set(Object.keys(STYLES)));
  assert.ok(FACADES.normal.every((id) => FACADES.muslim.includes(id)), "le mode muslim propose aussi toutes les façades classiques");
  for (const s of Object.values(STYLES)) assert.ok(s.label && s.note && s.entry.w > 5);
});

test("chaque façade reste légère, tient autour de la tour et ne contient aucun point perdu", () => {
  for (const [mode, ids] of Object.entries(FACADES)) for (const style of ids) for (const [W, D] of [[83.2, 42], [30, 26]]) {
    const at = `${style} ${W}`, belle = dressTower({ W, D, style, level: "belle" }), eco = dressTower({ W, D, style, level: "eco" });
    belle.look(0);
    const box = new THREE.Box3(), size = { belle: 0, eco: 0 };
    let calls = 0;
    for (const [k, d] of [["belle", belle], ["eco", eco]]) for (const g of [d.group, d.crown]) g.traverse((o) => {
      if (!o.isMesh) return;
      k === "belle" && calls++, (size[k] += o.geometry.index.count / 3);
      assert.ok(o.geometry.attributes.position.array.every(Number.isFinite) && o.geometry.attributes.normal.array.every(Number.isFinite), `${at} : point perdu`);
      box.union(o.geometry.computeBoundingBox() ?? o.geometry.boundingBox);
    });
    assert.ok(size.belle < 60_000, `${at} : ${size.belle} triangles`), assert.ok(calls <= 10, `${at} : ${calls} appels`);
    assert.ok(size.eco <= size.belle, `${at} : la version légère n'est pas plus lourde`);
    assert.ok(box.min.x > -2.6 && box.max.x < W + 2.6 && box.min.z > -2.6 && box.max.z < D + 4 && box.min.y > -0.1 && box.max.y < 46, `${at} ${mode} : ${JSON.stringify(box)}`);
    belle.free(), eco.free();
  }
});

test("rien ne dépasse devant l'enseigne de l'entrée", () => {
  const W = 83.2, D = 42, hit = new THREE.Vector3();
  for (const style of Object.keys(STYLES)) {
    const d = dressTower({ W, D, style, level: "belle" }), e = STYLES[style].entry;
    d.group.traverse((o) => {
      if (!o.isMesh || o.geometry.attributes.uv) return;
      const p = o.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        hit.fromBufferAttribute(p, i);
        const inside = Math.abs(hit.x - W / 2) < e.w * 0.4 && hit.y > e.y + 0.25 && hit.y < e.y + e.h - 0.1 && hit.z > D + e.z + 0.2;
        assert.ok(!inside, `${style} : ${hit.toArray().map((v) => v.toFixed(1))}`);
      }
    });
    d.free();
  }
});

test("de loin les petites choses se cachent, et free() rend tout", () => {
  const d = dressTower({ W: 60, D: 40, style: "balcons", level: "belle" }), near = d.group.children.find((o) => o.isGroup), parent = new THREE.Group().add(d.group, d.crown);
  d.look(200), assert.equal(near.visible, false), d.look(10), assert.equal(near.visible, true);
  assert.equal(dressTower({ W: 60, D: 40, style: "balcons", level: "legere" }).group.children.some((o) => o.isGroup && o.children.length), false, "rien de plus à dessiner en qualité légère");
  const gone = new Set(), all = new Set();
  for (const g of [d.group, d.crown]) g.traverse((o) => { if (o.isMesh) for (const x of [o.geometry, o.material]) all.add(x); });
  for (const x of all) x.addEventListener("dispose", () => gone.add(x));
  d.free();
  assert.equal(gone.size, all.size), assert.equal(parent.children.length, 0);
});

test("les matières s'accrochent à three, et les qualités légères ne calculent ni pièces ni relief", () => {
  for (const style of Object.keys(STYLES)) {
    const full = compile(wallMaterial(style, { rich: 1, floors: STYLES[style].floors, high: 3.5 })), light = compile(wallMaterial(style, { rich: 0, floors: STYLES[style].floors, high: 3.5 }));
    for (const s of [full, light]) {
      assert.ok(s.vertexShader.includes("vRay = ")), assert.ok(!/undefined|NaN|\[object/.test(s.fragmentShader), style);
      for (const word of ["opening(p, row", "gloss, 0.22", "totalEmissiveRadiance *= glass", "metalnessFactor = glint"]) assert.ok(s.fragmentShader.includes(word), `${style} : ${word}`);
    }
    assert.ok(full.fragmentShader.includes("floor(p.x * 26.0)") && !light.fragmentShader.includes("floor(p.x * 26.0)")), assert.ok(!light.fragmentShader.includes("cross(gy, normal)"));
  }
  for (const kind of ["barreaux", "volutes", "eventail", "cables", "etoiles", "grandes"]) assert.ok(!/undefined/.test(compile(ironMaterial(kind, 0)).fragmentShader));
});

test("le maçon tourne chaque face vers la rue, sur les quatre côtés", () => {
  const W = 20, D = 10, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (const side of sidesOf(W, D)) {
    const g = createMason().on(side).bar(2, 4, 1, 2, 0, 0.5).run([[0, 1], [0.5, 1], [0.5, 0], [0, 0]], 0, side.len, 3, { mitre: true }).arc(5, 5, 1, 1.3, 0, 0.3).turned([[0.4, 0], [0.4, 1], [0.1, 1.4]], 6, 0, 1).blob(7, 2, 1, 0.5).build(), p = g.attributes.position, m = g.attributes.normal, idx = g.index.array;
    for (let i = 0; i < idx.length; i += 3) {
      a.fromBufferAttribute(p, idx[i]), b.fromBufferAttribute(p, idx[i + 1]), c.fromBufferAttribute(p, idx[i + 2]), n.fromBufferAttribute(m, idx[i]);
      assert.ok(b.sub(a).cross(c.sub(a)).dot(n) >= -1e-6, `${side.name}, triangle ${i / 3}`);
    }
    g.computeBoundingBox();
    const out = { rue: g.boundingBox.max.z - D, droite: g.boundingBox.max.x - W, arriere: -g.boundingBox.min.z, gauche: -g.boundingBox.min.x }[side.name];
    assert.ok(out > 1, `${side.name} dépasse vers l'extérieur`);
  }
});

test("aux angles ronds, le mur et les rubans d'un côté rejoignent exactement ceux du côté voisin", () => {
  const W = 60, D = 40, { round: c } = STYLES.orchidees, d = dressTower({ W, D, style: "orchidees", level: "belle" }), key = (x, y, z) => [x, y, z].map((v) => v.toFixed(3)).join();
  for (const mesh of [d.group.children[0], d.group.children[1]]) {
    const p = mesh.geometry.attributes.position, idx = mesh.geometry.index.array, edges = new Map();
    for (let i = 0; i < idx.length; i += 3) for (let k = 0; k < 3; k++) {
      const [a, b] = [idx[i + k], idx[i + ((k + 1) % 3)]].map((v) => key(p.getX(v), p.getY(v), p.getZ(v))), id = a < b ? `${a}|${b}` : `${b}|${a}`;
      edges.set(id, (edges.get(id) ?? 0) + 1);
    }
    // Sur la ligne où deux côtés se touchent, aucune arête du mur ni du nez des rubans ne reste seule.
    const open = [...edges].filter(([id, n]) => n === 1 && id.split("|").every((v) => { const [x, y, z] = v.split(",").map(Number); return Math.abs(x - W) < 2 && Math.abs(z - (D - c)) < 0.002 && y > 5.2 && y < 25; }));
    assert.deepEqual(open, []);
  }
  d.free();
});

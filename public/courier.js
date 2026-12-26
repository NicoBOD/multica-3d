// Le coursier et ses colis. En mode normal, un petit manchot en casquette apporte chaque colis jusqu'au
// bureau ; en mode muslim, un jeune dromadaire de la caravane les dépose devant l'accueil, et chaque
// colis finit le chemin tout seul, en sautillant. Qui reçoit quoi, et quand : parcels.js.
import * as THREE from "three";
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { createBeasts } from "./beasts.js";
import { SPOTS, deskPoint, deskWay } from "./desk.js";
import { lanePath, rowAt } from "./floorplan.js";
import { icon } from "./icons.js";
import { createParcels } from "./parcels.js";
import { roomLight } from "./roomlight.js";
import { ball, block, instances, loft, rod, slab, weld } from "./shapes.js";
import { tell, trail } from "./trail.js";

const bare = (parts) => weld(parts.map(([g, c]) => (g.deleteAttribute("uv"), [g, c])));
const NIGHT = 0x33415a, CREAM = 0xfdf6e8, BEAK = 0xf39a32, GREEN = 0x2f7d5b, LEATHER = 0x9a5f35;
/** Le manchot, debout, regard vers -z. Origine au sol. */
const penguin = () => bare([
  [loft([[0, 0.07, 0.02, 0.05, 0.05], [0, 0.1, 0.02, 0.25, 0.23], [0, 0.28, 0, 0.335, 0.3], [0, 0.5, 0.01, 0.295, 0.26], [0, 0.72, 0.01, 0.222, 0.205], [0, 0.9, 0, 0.225, 0.215], [0, 1.06, 0, 0.17, 0.165], [0, 1.13, 0, 0.04, 0.04]], { seg: 24, steps: 5 }), NIGHT],
  [ball(0.27, 0, 0.35, -0.085, 1, 1.12, 0.9, 20), CREAM], [ball(0.105, -0.078, 0.885, -0.135, 0.98, 1.12, 0.85, 14), CREAM], [ball(0.105, 0.078, 0.885, -0.135, 0.98, 1.12, 0.85, 14), CREAM],
  ...[-1, 1].flatMap((s) => [[ball(0.03, s * 0.092, 0.915, -0.212, 0.85, 1.15, 0.6, 12), 0x1b1a1f], [ball(0.0105, s * 0.092 + 0.01, 0.928, -0.231, 1, 1, 0.6, 8), 0xffffff], [ball(0.032, s * 0.148, 0.845, -0.192, 1, 0.62, 0.5, 10), 0xf6a5a0]]),
  [loft([[0, 0.862, -0.2, 0.055, 0.03], [0, 0.862, -0.25, 0.046, 0.026], [0, 0.85, -0.3, 0.022, 0.014], [0, 0.846, -0.315, 0.005, 0.005]], { seg: 12, steps: 3 }), BEAK],
  [loft([[0, 0.2, 0.2, 0.09, 0.05], [0, 0.13, 0.31, 0.07, 0.03], [0, 0.1, 0.37, 0.015, 0.01]], { seg: 10, steps: 3 }), NIGHT],
  // Casquette de facteur, un peu de travers, et sacoche.
  ...[[rod(0.215, 0.185, 0, 1.075, 0, 0.09, 24), GREEN], [ball(0.216, 0, 1.115, 0, 1, 0.36, 1, 20), GREEN], [rod(0.19, 0.19, 0, 1.036, 0, 0.035, 24), 0xe9c15a], [ball(0.17, 0, 1.03, -0.145, 1.02, 0.12, 0.85, 16), 0x24303f], [ball(0.032, 0, 1.095, -0.205, 1, 1, 0.5, 10), 0xe9c15a]].map(([g, c]) => [g.translate(0, -1.04, 0).rotateZ(-0.1).rotateX(0.05).translate(0, 1.045, 0.012), c]),
  [new THREE.TorusGeometry(0.335, 0.02, 6, 34).scale(0.95, 1.1, 0.82).rotateZ(0.62).rotateX(0.05).translate(0.02, 0.47, 0), LEATHER], [slab(0.09, 0.2, 0.25, 0.03, 0.365, 0.28, 0.02), LEATHER], [block(0.1, 0.085, 0.27, 0.367, 0.345, 0.02), 0x7d4a28], [ball(0.018, 0.42, 0.31, 0.02, 0.6, 1, 1, 8), 0xe9c15a],
]);
/** Aile droite, pendue à l'épaule ; la gauche est son miroir. */
const wing = (s) => bare([[loft([[0, 0.03, 0, 0.03, 0.05], [s * 0.02, -0.06, 0, 0.032, 0.085], [s * 0.035, -0.22, 0.005, 0.026, 0.08], [s * 0.03, -0.34, 0.01, 0.018, 0.05], [s * 0.025, -0.39, 0.01, 0.006, 0.01]], { seg: 12, steps: 4 }), NIGHT]]);
const foot = () => bare([[ball(0.095, 0, 0.032, -0.05, 0.86, 0.34, 1.25, 12), BEAK], ...[-0.05, 0, 0.05].map((x) => [ball(0.034, x, 0.026, -0.15, 0.8, 0.6, 1.2, 8), BEAK])]);

const BOX = { w: 0.42, h: 0.27, d: 0.36 };
/** Carton et ruban ; en mode muslim, un ballot de toile verte noué d'or. L'origine est au milieu du dessous. */
const parcel = (muslim) => {
  const { w, h, d } = BOX, card = muslim ? 0x2f6b4e : 0xc99763, tape = muslim ? 0xe0b23c : 0xe8cfa2;
  return bare([
    [slab(w, h, d, 0.018, 0, h / 2, 0), card], [block(muslim ? 0.05 : 0.075, h + 0.006, d + 0.008, muslim ? 0.13 : 0, h / 2, 0), tape],
    ...(muslim ? [[block(w + 0.008, h + 0.006, 0.05, 0, h / 2, -0.09), tape], [ball(0.034, 0.13, h + 0.018, -0.09, 1, 0.75, 1, 10), tape], ...[-1, 1].map((s) => [new THREE.TorusGeometry(0.042, 0.012, 6, 14).scale(1.25, 0.8, 1).rotateX(-1.1).rotateY(s * 0.6 + 0.4).translate(0.13 + s * 0.05, h + 0.025, -0.09), tape])] : [[block(w - 0.02, 0.004, 0.012, 0, h + 0.002, -d / 2 + 0.05), 0xa9763f]]),
  ]);
};

/** Étiquettes écrites sur les colis : une planche de cases, chaque référence dans la sienne. */
const COLS = 4, ROWS = 12;
function createTickets(root, max) {
  const canvas = document.createElement("canvas");
  canvas.width = 512, canvas.height = 768;
  const x = canvas.getContext("2d"), map = new THREE.CanvasTexture(canvas), slots = new Map(); // référence → case, de la plus ancienne à la plus récente
  map.colorSpace = THREE.SRGBColorSpace, map.anisotropy = 8;
  const geo = new THREE.PlaneGeometry(0.33, 0.165).rotateX(-Math.PI / 2), cell = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2);
  geo.setAttribute("aCell", cell);
  const material = new THREE.MeshStandardMaterial({ map, roughness: 0.8 });
  material.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 aCell;").replace("#include <uv_vertex>", `#include <uv_vertex>\nvMapUv = vec2((uv.x + aCell.x) / ${COLS}.0, 1.0 - (1.0 - uv.y + aCell.y) / ${ROWS}.0);`);
  };
  material.customProgramCacheKey = () => "etiquettes-colis";
  const lot = instances(geo, roomLight(material), max, { cast: false });
  lot.count = 0;
  root.add(lot);
  /** Écrit la référence dans une case libre, ou dans celle qui sert depuis le plus longtemps. */
  function slot(ref) {
    let i = slots.get(ref);
    if (i === undefined) {
      i = slots.size < COLS * ROWS ? slots.size : slots.values().next().value;
      if (slots.size >= COLS * ROWS) slots.delete(slots.keys().next().value);
      const X = (i % COLS) * 128, Y = Math.floor(i / COLS) * 64;
      x.fillStyle = "#fffdf6", x.fillRect(X, Y, 128, 64);
      x.strokeStyle = "#c65b3f", (x.lineWidth = 4), x.setLineDash([10, 7]), x.strokeRect(X + 5, Y + 5, 118, 54), x.setLineDash([]);
      x.fillStyle = "#2b3330", (x.textAlign = "center"), (x.textBaseline = "middle");
      for (let size = 27; size > 9; size -= 2) if (((x.font = `bold ${size}px system-ui, sans-serif`), x.measureText(ref).width < 106)) break;
      x.fillText(ref, X + 64, Y + 34);
      map.needsUpdate = true;
    } else slots.delete(ref);
    slots.set(ref, i);
    return i;
  }
  return { lot, set: (i, ref) => ((ref = slot(ref)), cell.setXY(i, ref % COLS, Math.floor(ref / COLS)), (cell.needsUpdate = true)) };
}

const TEAM = 3, CREW = TEAM + 1, MANY = 160, SPEED = 3.5, HOP = 2.6, STAY = 1.5; // coursiers (un de plus pour la surprise du jour), colis à l'écran, allures, temps passé au bureau
const ease = (k) => ((k = Math.max(0, Math.min(1, k))), k * k * (3 - 2 * k));

/** ctx : voir delights.js. stickers = lot d'images (stickers.js). on = réglage des petites scènes. */
export function createCourier(ctx, { stickers, calm, on }) {
  const root = new THREE.Group(), parcels = createParcels({ max: TEAM, now: () => Date.now() / 1000 });
  ctx.scene.add(root);
  const coat = roomLight(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 })), paper = roomLight(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
  let birds = null, boxes = null, tickets = null, camel = null, dirty = true, sites = null, world = null, time = 0;
  const trips = []; // manchots en route
  const hops = []; // colis qui sautillent, ou qui passent des mains au bureau
  const puffs = []; // colis qui s'en vont, étoiles
  const last = new Map(); // agent → dessus de sa pile, pour la faire disparaître quand il a fini
  const plates = Array.from({ length: CREW }, () => {
    const o = new CSS2DObject(document.createElement("div"));
    o.element.className = "parcel-tag", (o.visible = false), root.add(o);
    return o;
  });

  /** Les formes ne sont fabriquées qu'à la première livraison (ou au premier colis). */
  function build() {
    const muslim = ctx.muslim();
    if (world !== muslim) {
      if (boxes) boxes.removeFromParent(), boxes.geometry.dispose(), boxes.dispose();
      root.add((boxes = instances(parcel(muslim), paper, MANY))), (boxes.count = 0);
      world = muslim, dirty = true;
      stop();
    }
    tickets ??= createTickets(root, MANY);
  }
  function hatch() {
    birds ??= { body: instances(penguin(), coat, CREW), left: instances(wing(-1), coat, CREW), right: instances(wing(1), coat, CREW), feet: instances(foot(), coat, CREW * 2) };
    for (const o of Object.values(birds)) if (!o.parent) root.add(o);
  }

  const seatOf = (id) => {
    const av = ctx.avatars.get(id), st = av?.spot?.seat;
    return st?.owner === id && av.spot.site ? { av, st, site: av.spot.site, lobby: av.spot.lobby } : null;
  };
  /** Place du n-ième colis posé : une petite pile, un peu de travers. */
  const place = (st, n) => ({ p: deskPoint(st, ctx.elev, SPOTS.parcel[0] + (n % 2) * 0.03, n * (BOX.h + 0.004), SPOTS.parcel[1] - (n % 2) * 0.02), a: [0.1, -0.16, 0.05][n % 3] });
  const free = (id) => Boolean(seatOf(id));

  const slot = () => Array.from({ length: CREW }, (_, i) => i).find((i) => !trips.some((o) => o.slot === i));
  /** Livraison par le manchot : de l'accueil au bord du bureau, puis retour. */
  function start(job) {
    const { st, site, lobby } = seatOf(job.id), from = [lobby.x, ctx.elev + 0.18, lobby.z];
    trips.push({ ...job, st, site, slot: slot(), way: trail([from, ...deskWay(site, st, lobby, ctx.elev, ctx.elev + 0.12, 1)]), d: 0, step: "aller", age: 0, a: null, beat: Math.random() * 6 });
  }
  /** Le colis passe de from au bureau, en arc de cercle. */
  function hand(job, st, from, a) {
    const n = parcels.on(job.id).length, to = place(st, n);
    hops.push({ ...job, st, from, to: to.p, a, b: to.a, k: 0, step: "saut" });
  }
  function land(job, st) {
    if (!parcels.drop(job.id, job.key)) return;
    dirty = true;
    const p = place(st, Math.max(0, parcels.on(job.id).length - 1)).p;
    for (let i = 0; i < 3; i++) puffs.push({ kind: "etoile", x: p[0], y: p[1] + 0.3, z: p[2], a: i * 2.1 + 0.5, at: time });
    tell("colis", { agentId: job.id, ref: job.ref, x: p[0], y: p[1], z: p[2], muslim: ctx.muslim() });
    const av = ctx.avatars.get(job.id);
    if (av && !av.path.length && !av.greetUntil) ctx.say(av, ctx.muslim() ? "Barak Allahou fik !" : ["Merci !", "Oh, un colis !", "Merci bien !"][Math.floor(Math.random() * 3)], new THREE.Vector3(p[0], p[1], p[2] + (st.rot ? -1 : 1)), time);
  }
  /** Tout s'arrête (plan changé, prière, journée revue…) : les colis sont posés sans attendre. */
  function stop() {
    trips.length = hops.length = 0;
    if (camel) camel.trip = null, camel.herd.visible = false;
    for (const p of plates) p.visible = false;
    parcels.settle(), (dirty = true);
  }

  // ---------- colis dessinés ----------
  const m = new THREE.Matrix4(), base = new THREE.Matrix4(), part = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), pos = new THREE.Vector3(), scl = new THREE.Vector3(), up = new THREE.Matrix4().makeTranslation(0, BOX.h + 0.006, 0);
  let n = 0, written = 0;
  function put(ref, x, y, z, a = 0, tilt = 0, size = 1) {
    if (n >= MANY) return;
    m.compose(pos.set(x, y, z), q.setFromEuler(e.set(tilt, a, 0, "YXZ")), typeof size === "number" ? scl.setScalar(size) : scl.set(...size));
    boxes.setMatrixAt(n++, m);
    if (ref) tickets.lot.setMatrixAt(written, m.multiply(up)), tickets.set(written++, ref);
  }
  function still() {
    for (const id of parcels.owners()) {
      const s = seatOf(id);
      if (!s) continue;
      parcels.on(id).forEach((o, i) => {
        const { p, a } = place(s.st, i);
        put(o.ref, ...p, a), last.set(id, p);
      });
    }
  }

  // ---------- manchot ----------
  const turn = (o, to, k) => (o.a = o.a === null ? to : o.a + Math.atan2(Math.sin(to - o.a), Math.cos(to - o.a)) * k);
  const joint = (o, i, x, y, z, rx, ry, rz) => o.setMatrixAt(i, m.multiplyMatrices(base, part.compose(pos.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, "YXZ")), scl.setScalar(1))));
  function tickBirds(dt) {
    for (const o of Object.values(birds)) o.visible = trips.length > 0;
    if (!trips.length) return;
    birds.body.count = birds.left.count = birds.right.count = CREW, (birds.feet.count = CREW * 2);
    for (let i = 0; i < CREW; i++) for (const o of [birds.body, birds.left, birds.right, birds.feet]) o.setMatrixAt(i, m.makeScale(0, 0, 0)), o === birds.feet && o.setMatrixAt(i + CREW, m);
    for (let i = trips.length - 1; i >= 0; i--) {
      const o = trips[i], due = o.step === "aller" && !o.gift ? parcels.due(o.id, o.key) : null;
      o.age += dt;
      if (o.step === "aller" && !o.gift) {
        if (due) o.ref = due.ref;
        else o.step = "retour", (o.lost = true); // le travail s'est arrêté : il repart avec le colis
        const at = seatOf(o.id);
        if (due && at && at.st !== o.st) o.step = "retour", parcels.drop(o.id, o.key), (dirty = true); // l'agent a changé de place
      }
      const walk = o.step !== "ici", left = o.step === "aller" ? o.way.length - o.d : o.d, v = walk ? Math.min(SPEED, 0.7 + left * 2.4, 0.4 + o.age * 5) : 0;
      o.d += (o.step === "retour" ? -v : v) * dt;
      const p = o.way.at(o.d);
      if (o.step === "aller" && o.d >= o.way.length) (o.step = "ici"), (o.age = 0);
      if (o.step === "retour" && o.d <= 0) {
        trips.splice(i, 1);
        continue;
      }
      // Devant le bureau, il se tourne vers l'agent, tend le colis, puis repart.
      const face = o.step === "ici" ? (o.gift ? o.face : o.st.rot + (o.age > 0.7 ? 0.9 : 0)) : p.a + (o.step === "retour" ? Math.PI : 0);
      turn(o, face, 1 - Math.exp(-dt * 8));
      if (o.step === "ici" && o.age > 0.45 && !o.given) (o.given = true), o.gift ? o.onGive() : hand(o, o.st, [p.x - Math.sin(o.a) * 0.42, p.y + 0.62, p.z - Math.cos(o.a) * 0.42], o.a);
      if (o.step === "ici" && o.age > STAY) (o.step = "retour"), (o.age = 0);
      o.beat += v * dt * 3.4;
      const go = Math.min(1, v / 1.2), s = Math.sin(o.beat), size = 1.18 * Math.min(1, ease(o.d / 0.9 + 0.05)), carry = !o.given;
      const joy = o.step === "ici" && o.given ? Math.abs(Math.sin(o.age * 9)) * 0.09 : 0;
      base.compose(pos.set(p.x, p.y + Math.abs(s) * 0.035 * go + joy, p.z), q.setFromEuler(e.set(carry ? 0.05 : -0.04 * go, o.a, s * 0.13 * go, "YXZ")), scl.setScalar(size));
      birds.body.setMatrixAt(o.slot, base);
      // Ailes tendues sous le colis, puis qui battent la mesure.
      const flap = o.step === "ici" && o.given ? 0.7 + Math.sin(o.age * 18) * 0.5 : 0.16 + Math.abs(s) * 0.16 * go;
      joint(birds.left, o.slot, -0.245, 0.62, -0.02, carry ? 1.35 : 0, carry ? 0.12 : 0, carry ? -0.08 : -flap), joint(birds.right, o.slot, 0.245, 0.62, -0.02, carry ? 1.35 : 0, carry ? -0.12 : 0, carry ? 0.08 : flap);
      for (const f of [0, 1]) {
        const step = Math.sin(o.beat + f * Math.PI);
        joint(birds.feet, o.slot * 2 + f, (f ? 0.1 : -0.1), Math.max(0, Math.cos(o.beat + f * Math.PI)) * 0.06 * go, -step * 0.1 * go - 0.02, Math.max(0, -step) * 0.3 * go, f ? -0.16 : 0.16, 0);
      }
      const plate = plates[o.slot];
      plate.visible = carry && Boolean(o.ref) && size > 1;
      if (carry) {
        const hold = pos.set(0, 0.5 + s * 0.012 * go, -0.45).applyMatrix4(base);
        o.gift ? o.gift(hold.x, hold.y - 0.03, hold.z, o.a, size / 1.18) : put(o.ref, hold.x, hold.y, hold.z, o.a, 0, size / 1.18);
        plate.position.set(p.x, p.y + 1.62, p.z);
        if (plate.element.dataset.ref !== o.ref) (plate.element.dataset.ref = o.ref ?? ""), (plate.element.innerHTML = `${icon("package")}<span></span>`), (plate.element.lastChild.textContent = o.ref ?? "");
      }
    }
    for (const o of Object.values(birds)) o.instanceMatrix.needsUpdate = true;
  }

  // ---------- dromadaire ----------
  const SMALL = 0.82;
  function saddle() {
    if (camel) return;
    const herd = new THREE.Group();
    root.add(herd);
    camel = { herd: createBeasts(herd, "camel", 1, { packs: { bat: [0] } }), trip: null };
    camel.herd.setColor(0, 0xe6c999, 0x2f6b4e);
  }
  /** Le dromadaire longe la terrasse jusqu'à l'accueil, laisse les colis, et s'en va de l'autre côté. */
  function lead(jobs) {
    saddle();
    const { site } = seatOf(jobs[0].id);
    const p = site.p, x0 = site.ox - p.W / 2, z0 = site.oz - p.D / 2, R = p.reception, door = R.x + R.w / 2, row = rowAt(p, R.z + R.d - 1), y = ctx.elev + 0.1;
    const lane = (from, to) => lanePath(p, from[1], from[0], to[1], to[0]).map(([a, b]) => [x0 + a, y, z0 + b]);
    const sideIn = door < p.W / 2 ? 2.4 : p.W - 2.4, near = door < p.W / 2 ? 1.9 : -1.9;
    const come = lane([sideIn, 0], [door - near, row]), go = lane([door - near, row], [sideIn, 0]);
    if (Math.abs(sideIn - (door - near)) < 6 && !row) come.unshift([x0 + p.W - sideIn, y, z0 + p.rows[0].lane]); // trop près : il vient de l'autre bout
    camel.trip = { jobs, site, come: trail(come), go: trail(go), d: 0, step: "aller", age: 0, beat: 0, a: null, drop: [x0 + door + near * 0.35, y + 0.04, z0 + p.rows[row].lane + 0.35] };
    camel.herd.visible = true;
  }
  function tickCamel(dt) {
    const o = camel?.trip;
    if (!o) return;
    o.age += dt;
    const way = o.step === "retour" ? o.go : o.come, left = way.length - o.d, v = o.step === "ici" ? 0 : Math.min(2.5, 0.35 + left * 1.1, 0.4 + o.age * 1.6);
    o.d += v * dt;
    const p = way.at(o.d), swift = Math.min(1, v / 1.1);
    turn(o, p.a, 1 - Math.exp(-dt * 2.6));
    if (o.step === "aller" && left < 0.02) (o.step = "ici"), (o.age = 0);
    if (o.step === "ici") {
      o.jobs.forEach((job, i) => {
        if (job.out || o.age < 1 + i * 0.7) return;
        job.out = true;
        const at = [o.drop[0] + (i - (o.jobs.length - 1) / 2) * 0.6, o.drop[1], o.drop[2]];
        hops.push({ ...job, step: "glisse", from: [p.x, p.y + 1.35 * SMALL, p.z + 0.35], to: at, a: 0, b: 0, k: 0, wait: 0.5 });
      });
      if (o.age > 2.4 + o.jobs.length * 0.7) (o.step = "retour"), (o.d = 0), (o.age = 0);
    }
    if (o.step === "retour" && left < 0.05) return void ((camel.trip = null), (camel.herd.visible = false));
    o.beat += (v * dt) / (camel.herd.stride * SMALL);
    const beat = o.beat * Math.PI * 2, idle = 1 - swift, size = SMALL * ease(o.step === "aller" ? o.d / 1.2 + 0.03 : o.step === "retour" ? left / 1.2 : 1);
    base.compose(pos.set(p.x, p.y, p.z), q.setFromEuler(e.set(0, o.a, 0)), scl.setScalar(size));
    camel.herd.draw(0, base, {
      cycle: o.beat, go: swift, y: -0.03 * swift + Math.cos(beat * 2) * 0.018 * swift, roll: Math.sin(beat) * 0.05 * swift, pitch: Math.sin(beat * 2 + 0.6) * 0.014 * swift,
      neck: [Math.sin(beat * 2 + 1) * 0.07 * swift - idle * (o.step === "ici" ? 0.35 + 0.12 * Math.sin(time * 1.3) : 0), idle * Math.sin(time * 0.9) * 0.45], tail: [Math.sin(time * 0.9) * 0.05, Math.sin(time * 2.1) * 0.18],
    });
    camel.herd.flush();
    // Les colis encore sur son dos.
    if (o.step !== "retour") o.jobs.filter((j) => !j.out).forEach((job, i) => {
      const at = pos.set(i % 2 ? 0.42 : -0.42, 2.02 + (i > 1 ? 0.3 : 0), 0.05).applyMatrix4(base);
      put(parcels.due(job.id, job.key)?.ref ?? job.ref, at.x, at.y, at.z, o.a, 0, size / SMALL);
    });
  }

  /** Colis en l'air, ou en chemin tout seuls. */
  function tickHops(dt) {
    for (let i = hops.length - 1; i >= 0; i--) {
      const o = hops[i], due = parcels.due(o.id, o.key), ref = due?.ref ?? o.ref;
      if (o.step === "route") {
        const s = seatOf(o.id);
        if (!due || !s || s.st !== o.st) {
          if (due) parcels.drop(o.id, o.key), (dirty = true);
          const p = o.way.at(o.d);
          puffs.push({ kind: "etoile", x: p.x, y: p.y + 0.4, z: p.z, a: 0.6, at: time }), hops.splice(i, 1);
          continue;
        }
        // Un bond après l'autre : il s'écrase un peu, s'étire, avance en l'air.
        o.beat = (o.beat + dt * HOP) % 1;
        const air = Math.max(0, (o.beat - 0.28) / 0.72), high = Math.sin(air * Math.PI), squash = o.beat < 0.28 ? Math.sin((o.beat / 0.28) * Math.PI) : 0;
        if (air > 0) o.d += dt * 5.6;
        const p = o.way.at(o.d);
        turn(o, p.a, 1 - Math.exp(-dt * 7));
        if (o.d >= o.way.length) Object.assign(o, { step: "saut", from: [p.x, p.y, p.z], ...(() => { const t = place(o.st, parcels.on(o.id).length); return { to: t.p, b: t.a }; })(), k: 0 });
        else put(ref, p.x, p.y + high * 0.42, p.z, Math.sin(o.a) * 0.35, -0.22 * Math.cos(air * Math.PI) * (air > 0 ? 1 : 0), [1 + squash * 0.16, 1 - squash * 0.26 + high * 0.08, 1 + squash * 0.16]);
        if (o.step === "route") continue;
      }
      o.k = Math.min(1, o.k + dt / (o.step === "glisse" ? 0.55 : 0.6));
      const k = ease(o.k), arc = Math.sin(o.k * Math.PI) * (o.step === "glisse" ? 0.25 : 0.55), y = o.from[1] + (o.to[1] - o.from[1]) * (o.step === "glisse" ? o.k * o.k : k) + arc;
      put(ref, o.from[0] + (o.to[0] - o.from[0]) * k, y, o.from[2] + (o.to[2] - o.from[2]) * k, o.a + Math.atan2(Math.sin(o.b - o.a), Math.cos(o.b - o.a)) * k);
      if (o.k < 1) continue;
      if (o.step === "saut") land(o, o.st), hops.splice(i, 1);
      else if ((o.wait -= dt) < 0) {
        const s = seatOf(o.id);
        if (!s) parcels.drop(o.id, o.key), (dirty = true), hops.splice(i, 1);
        else Object.assign(o, { step: "route", st: s.st, way: trail([o.to, ...deskWay(s.site, s.st, { x: o.to[0], z: o.to[2] }, ctx.elev, ctx.elev + 0.12, 1)]), d: 0, beat: i * 0.3, a: 0 });
      }
    }
  }
  function tickPuffs() {
    for (let i = puffs.length - 1; i >= 0; i--) {
      const o = puffs[i], k = (time - o.at) / 0.8;
      if (k >= 1) puffs.splice(i, 1);
      else if (o.kind === "colis") put(o.ref, o.x, o.y + ease(k) * 0.35, o.z, k * 2.5, 0, 1 - ease(k)), (dirty = true);
      else stickers.put("etoile", o.x + Math.cos(o.a) * k * 0.45, o.y + Math.sin(k * 2.6) * 0.42, o.z + Math.sin(o.a) * k * 0.3, 0.2 * (1 - k * 0.4), 1 - k, o.a + k * 3);
    }
  }

  return {
    /** Nouvelle lecture : colis à livrer, colis à retirer. */
    update(agents) {
      for (const o of parcels.sync(agents, { quiet: ctx.paused() || !on() })) {
        const p = last.get(o.id);
        if (o.step !== "pose" || !p || ctx.paused()) continue;
        const [x, y, z] = p; // travail fini : le colis tourne, rapetisse et s'en va dans une étoile
        puffs.push({ kind: "colis", ref: o.ref, x, y, z, at: time }, { kind: "etoile", x, y: y + 0.3, z, a: 1, at: time });
      }
      dirty = true;
    },
    /** Pour voir une livraison tout de suite : le colis d'un agent au travail repart de l'accueil. Renvoie cet agent. */
    show() {
      const ids = parcels.owners().filter((id) => parcels.on(id).length && free(id)), id = ids[Math.floor(Math.random() * ids.length)];
      return id && calm() && parcels.again(id) ? (dirty = true, id) : null;
    },
    /** Le manchot apporte autre chose qu'un colis (voir scenes.js) : gift(x, y, z, a, taille) le dessine en chemin. */
    bring({ points, face, gift, onGive }) {
      if (trips.some((o) => o.gift)) return false;
      hatch(), trips.push({ gift, face, onGive, slot: slot(), way: trail(points), d: 0, step: "aller", age: 0, a: null, beat: 0 });
      return true;
    },
    /** Y a-t-il un colis posé sur le bureau de cet agent ? */
    holds: (id) => parcels.on(id).length > 0,
    /** Où en sont les livraisons, pour les essais. */
    state: () => ({
      trips: trips.map((o) => ({ ref: o.ref, step: o.step, given: Boolean(o.given), at: { ...o.way.at(o.d) } })), hops: hops.map((o) => ({ ref: o.ref, step: o.step, at: o.way && { ...o.way.at(o.d) } })),
      camel: camel?.trip ? { step: camel.trip.step, at: { ...(camel.trip.step === "retour" ? camel.trip.go : camel.trip.come).at(camel.trip.d) } } : null, parcels: boxes?.count ?? 0, desks: [...last.values()],
    }),
    get active() {
      return trips.length + hops.length + (camel?.trip ? 1 : 0);
    },
    tick(t, dt) {
      time = t;
      const show = on();
      root.visible = (show || trips.length > 0) && ctx.inside();
      if (!root.visible && !show) return;
      build();
      if (sites !== ctx.sites()) (sites = ctx.sites()), stop(), last.clear();
      if (!calm() && (trips.length || hops.length || camel?.trip)) stop(); // la prière commence, une journée se rejoue : tout est posé
      if (calm() && ctx.inside()) {
        if (!ctx.muslim()) for (const job of parcels.next(free, TEAM - trips.filter((o) => !o.gift).length)) hatch(), start(job);
        else if (!camel?.trip) {
          const jobs = parcels.next(free);
          if (jobs.length) lead(jobs);
        }
      }
      if (tickets) tickets.lot.visible = tickets.lot.count > 0 && !ctx.discreet?.(); // en photo, aucune référence à lire
      const moving = trips.length || hops.length || camel?.trip || puffs.length;
      n = written = 0;
      if (birds) tickBirds(dt);
      if (!moving && !dirty) return;
      dirty = false;
      tickCamel(dt), tickHops(dt), tickPuffs(), still();
      boxes.count = n, tickets.lot.count = written;
      boxes.visible = n > 0, tickets.lot.visible = written > 0 && !ctx.discreet?.();
      boxes.instanceMatrix.needsUpdate = tickets.lot.instanceMatrix.needsUpdate = true;
    },
  };
}

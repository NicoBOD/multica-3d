// Le pâturage du mode muslim : un troupeau de moutons, son berger, un puits et une tente.
// Le troupeau tient en trois objets « instanciés » (laine, têtes, pattes) : il coûte presque rien.
import * as THREE from "three";
import { SOLE } from "./poses.js";
import { animate, buildPerson } from "./avatar.js";

const COUNT = 26;
const LAMBS = 5; // les derniers sont des agneaux
const RX = 36, RZ = 21; // demi-axes du pré
const SCALE = 1.25;
const WELL = { x: -15, z: -5, r: 3.4 }, TENT = { x: 20, z: -10, r: 5.4 };

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...extra });
const at = (o, x, y, z) => (o.position.set(x, y, z), o);
const solid = (geo, m) => {
  const o = new THREE.Mesh(geo, m);
  o.castShadow = o.receiveShadow = true;
  return o;
};

/** Réunit des formes en une seule, chacune avec sa couleur. */
function join(parts) {
  const pos = [], nor = [], col = [], c = new THREE.Color();
  for (const [geo, color] of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.computeVertexNormals();
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    c.setHex(color);
    for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return out;
}
const puff = (r, x, y, z, sx = 1, sy = 1, sz = 1) => new THREE.IcosahedronGeometry(r, 1).scale(sx, sy, sz).translate(x, y, z);
const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1) => new THREE.SphereGeometry(r, 12, 9).scale(sx, sy, sz).translate(x, y, z);

// Le mouton regarde vers -z, comme les agents.
const WOOL = 0xffffff, FACE = 0x4b4038, EYE = 0xf3ead7;
const woolGeo = () => join([
  [puff(0.46, 0, 0.88, 0.02, 0.95, 0.9, 1.35), WOOL],
  ...[[-0.24, 1.12, -0.34], [0.24, 1.12, -0.34], [0, 1.24, -0.12], [-0.27, 1.1, 0.05], [0.27, 1.1, 0.05], [0, 1.23, 0.24], [-0.24, 1.06, 0.4], [0.24, 1.06, 0.4], [-0.33, 0.82, -0.2], [0.33, 0.82, -0.2], [-0.33, 0.8, 0.24], [0.33, 0.8, 0.24], [0, 0.95, -0.52], [0, 0.95, 0.56]].map(([x, y, z], i) => [puff(0.22 + (i % 3) * 0.02, x, y, z), WOOL]),
  [puff(0.1, 0, 0.98, 0.78, 0.8, 1.2, 0.8), WOOL],
]);
/** Tête, articulée au garrot. */
const headGeo = () => join([
  [ball(0.17, 0, 0.1, -0.2, 0.85, 1.05, 1.05), FACE],
  [ball(0.12, 0, 0.02, -0.38, 0.85, 0.85, 1.05), FACE],
  [ball(0.1, -0.2, 0.13, -0.13, 1.25, 0.4, 0.6), FACE],
  [ball(0.1, 0.2, 0.13, -0.13, 1.25, 0.4, 0.6), FACE],
  [ball(0.03, -0.12, 0.15, -0.31), EYE],
  [ball(0.03, 0.12, 0.15, -0.31), EYE],
  [puff(0.13, 0, 0.27, -0.12, 1.05, 0.7, 0.95), 0xf1e8d6],
  [puff(0.2, 0, 0.02, 0.0, 0.9, 0.9, 1), 0xf1e8d6],
]);
const legGeo = () => join([[new THREE.CylinderGeometry(0.06, 0.05, 0.46, 7).translate(0, -0.23, 0), FACE], [new THREE.CylinderGeometry(0.055, 0.06, 0.08, 7).translate(0, -0.5, 0), 0x2a221c]]);
const LEGS = [[-0.2, -0.3], [0.2, -0.3], [-0.2, 0.36], [0.2, 0.36]];
const TONES = [0xf6f0e2, 0xefe6d2, 0xfaf6ec, 0xe9ddc6, 0xf3ecdc, 0xf6f0e2, 0xd9c4a2, 0xf1e9d8, 0x6f5a48];

/** Herbe : un disque aux bords fondus, avec des touffes et quelques fleurs. */
function meadow() {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 640;
  const x = c.getContext("2d");
  let s = 5;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  x.fillStyle = "#8fab62";
  x.fillRect(0, 0, 1024, 640);
  for (let i = 0; i < 26000; i++) {
    x.fillStyle = ["rgba(98,132,62,.45)", "rgba(168,190,112,.4)", "rgba(122,152,78,.5)"][i % 3];
    x.fillRect(rnd() * 1024, rnd() * 640, 1.6, 4 + rnd() * 5);
  }
  for (let i = 0; i < 420; i++) {
    x.fillStyle = ["#f6efd9", "#e8c65c", "#d98f6a"][i % 3];
    x.beginPath();
    x.arc(rnd() * 1024, rnd() * 640, 1.6 + rnd() * 1.4, 0, 7);
    x.fill();
  }
  x.globalCompositeOperation = "destination-in";
  x.translate(512, 320);
  x.scale(1, 0.625);
  const g = x.createRadialGradient(0, 0, 330, 0, 0, 505);
  g.addColorStop(0, "#000");
  g.addColorStop(1, "transparent");
  x.fillStyle = g;
  x.fillRect(-512, -512, 1024, 1024);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(RX * 2.35, RZ * 2.35).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: 1 }));
  m.receiveShadow = true;
  return m;
}

function well() {
  const g = new THREE.Group(), stone = mat(0xd8c7a4), wood = mat(0x7a5a3c);
  const wall = solid(new THREE.CylinderGeometry(1.25, 1.35, 1.1, 18, 1, true), mat(0xd8c7a4, { side: THREE.DoubleSide }));
  const rim = at(solid(new THREE.TorusGeometry(1.27, 0.14, 8, 22), stone), 0, 1.1, 0);
  rim.rotation.x = Math.PI / 2;
  g.add(at(wall, 0, 0.55, 0), rim, at(solid(new THREE.CylinderGeometry(1.2, 1.2, 0.04, 18), mat(0x4f9a94, { roughness: 0.12 })), 0, 0.75, 0));
  for (const x of [-1.2, 1.2]) g.add(at(solid(new THREE.BoxGeometry(0.16, 2.6, 0.16), wood), x, 1.7, 0));
  const beam = at(solid(new THREE.CylinderGeometry(0.1, 0.1, 2.9, 8), wood), 0, 2.85, 0);
  beam.rotation.z = Math.PI / 2;
  g.add(beam, at(solid(new THREE.CylinderGeometry(0.02, 0.02, 1.1, 5), mat(0xcbb48a)), 0, 2.3, 0), at(solid(new THREE.CylinderGeometry(0.24, 0.18, 0.36, 12), wood), 0, 1.65, 0));
  // Abreuvoir, à côté.
  g.add(at(solid(new THREE.BoxGeometry(3, 0.6, 0.9), stone), 3, 0.3, 0.6), at(solid(new THREE.BoxGeometry(2.7, 0.04, 0.62), mat(0x4f9a94, { roughness: 0.12 })), 3, 0.6, 0.6));
  return g;
}

/** Tente du berger : toile rayée beige et brune, ouverte devant. */
function tent() {
  const g = new THREE.Group();
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 64;
  const x = c.getContext("2d");
  for (let i = 0; i < 16; i++) {
    x.fillStyle = i % 2 ? "#6a4a33" : "#e6d5b0";
    x.fillRect(i * 16, 0, 16, 64);
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const cloth = mat(0xffffff, { map, side: THREE.DoubleSide });
  const panel = (w, h, y, z, rx) => {
    const p = at(solid(new THREE.PlaneGeometry(w, h), cloth), 0, y, z);
    p.rotation.x = rx;
    return p;
  };
  g.add(panel(7, 3.3, 2.35, 1.35, -1.05), panel(7, 3.6, 1.6, -1.45, 0.95));
  for (const [px, pz, h] of [[-3.3, 2.7, 1.5], [3.3, 2.7, 1.5], [0, 0, 3.1]]) g.add(at(solid(new THREE.CylinderGeometry(0.06, 0.06, h, 6), mat(0x7a5a3c)), px, h / 2, pz));
  g.add(at(solid(new THREE.BoxGeometry(5.6, 0.05, 3), mat(0x7c2f2a)), 0, 0.1, 0.3), at(solid(new THREE.BoxGeometry(5, 0.35, 0.7), mat(0x35614a)), 0, 0.28, -1));
  return g;
}

/** Olivier : tronc noueux et houppier argenté. */
function olive(k = 1) {
  const g = new THREE.Group(), leaf = [mat(0x8a9c68), mat(0x7b8f5c), mat(0x99a878)];
  g.add(at(solid(new THREE.CylinderGeometry(0.28 * k, 0.5 * k, 2.6 * k, 8), mat(0x85705a)), 0, 1.3 * k, 0));
  for (const [i, [x, y, z, r]] of [[0, 3.8, 0, 1.5], [1.2, 3.3, 0.3, 1.1], [-1.2, 3.4, -0.2, 1.15], [0.2, 3.3, 1.1, 1], [-0.1, 3.5, -1.1, 1.05], [0.4, 4.6, -0.2, 0.95]].entries()) g.add(at(solid(new THREE.IcosahedronGeometry(r * k, 2), leaf[i % 3]), x * k, y * k, z * k));
  return g;
}

export function createFlock() {
  const root = new THREE.Group(), still = new THREE.Group();
  root.add(still);
  const grass = at(meadow(), 0, 0.06, 0);
  grass.userData.live = true; // transparent : dessiné à part
  const hut = at(tent(), TENT.x, 0, TENT.z);
  hut.rotation.y = -0.35;
  still.add(at(well(), WELL.x, 0, WELL.z), hut, at(olive(1.1), -25, 0, -9), at(olive(0.9), 30, 0, 1), at(olive(1), 5, 0, -16));
  root.add(grass);
  // Muret de pierres sèches, au fond du pré.
  const stones = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.62, 0), mat(0xffffff), 116);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), pos = new THREE.Vector3(), scl = new THREE.Vector3(), color = new THREE.Color();
  for (let i = 0; i < 116; i++) {
    const row = i % 2, a = Math.PI * (1.08 + (i / 116) * 0.84);
    q.setFromEuler(e.set(i * 1.3, i * 2.1, i * 0.7));
    stones.setMatrixAt(i, m.compose(pos.set(Math.cos(a) * RX * 1.02, 0.32 + row * 0.55, Math.sin(a) * RZ * 1.04), q, scl.set(1.15, 0.8, 0.9)));
    stones.setColorAt(i, color.setHex([0xd9c9a8, 0xcbb990, 0xe2d5b8][i % 3]));
  }
  stones.castShadow = stones.receiveShadow = true;
  root.add(stones);

  // Troupeau.
  const paint = mat(0xffffff, { vertexColors: true });
  const wool = new THREE.InstancedMesh(woolGeo(), mat(0xffffff, { vertexColors: true, roughness: 1 }), COUNT);
  const heads = new THREE.InstancedMesh(headGeo(), paint, COUNT);
  const legs = new THREE.InstancedMesh(legGeo(), paint, COUNT * 4);
  for (const im of [wool, heads, legs]) {
    im.castShadow = im.receiveShadow = true;
    im.frustumCulled = false;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    root.add(im);
  }
  let s = 17;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const inside = (x, z, k = 0.82) => (x / (RX * k)) ** 2 + (z / (RZ * k)) ** 2 <= 1;
  const sheep = Array.from({ length: COUNT }, (_, i) => {
    const a = rnd() * 7, r = Math.sqrt(rnd()) * 12;
    wool.setColorAt(i, color.setHex(TONES[i % TONES.length]));
    return { x: Math.cos(a) * r * 1.4, z: 5 + Math.sin(a) * r * 0.7, a: rnd() * 6.28, mode: "graze", until: rnd() * 9, tx: 0, tz: 0, down: 1, lie: 0, step: 0, phase: rnd() * 9, k: SCALE * (i >= COUNT - LAMBS ? 0.56 : 0.92 + rnd() * 0.18) };
  });

  // Berger.
  const man = buildPerson({ id: "berger", name: "Berger du troupeau" }, { wear: "barbe" });
  const shepherd = new THREE.Group();
  shepherd.add(man.person, man.skin);
  const staff = at(solid(new THREE.CylinderGeometry(0.035, 0.045, 2.3, 6), mat(0x7a5a3c)), 0.5, 1.15, -0.22);
  shepherd.add(staff);
  shepherd.scale.setScalar(SCALE);
  root.add(shepherd);
  const walk = { x: 7, z: 11, a: 0, tx: 7, tz: 11, until: 6 };

  const turn = (o, to, k) => (o.a += Math.atan2(Math.sin(to - o.a), Math.cos(to - o.a)) * k);
  const body = new THREE.Matrix4(), part = new THREE.Matrix4();
  let last = null;
  function tick(t) {
    const dt = last === null ? 0.016 : Math.min(0.1, Math.max(0, t - last));
    last = t;
    // Le troupeau dérive lentement d'un bout du pré à l'autre.
    const cx = Math.sin(t * 0.021) * 15, cz = 4 + Math.cos(t * 0.033) * 5;
    sheep.forEach((o, i) => {
      if (t > o.until) {
        const r = rnd(), far = Math.hypot(o.x - cx, (o.z - cz) * 1.6) > 13;
        if (o.mode !== "walk" && (far || r < 0.34)) {
          for (let n = 0; n < 8; n++) {
            const a = rnd() * 6.28, d = Math.sqrt(rnd()) * 11;
            o.tx = cx + Math.cos(a) * d * 1.3;
            o.tz = cz + Math.sin(a) * d * 0.7;
            if (inside(o.tx, o.tz)) break;
          }
          o.mode = "walk";
          o.until = t + 14;
        } else if (r > 0.9 && !far) (o.mode = "rest"), (o.until = t + 14 + rnd() * 16);
        else if (r > 0.76) (o.mode = "look"), (o.until = t + 2 + rnd() * 4);
        else (o.mode = "graze"), (o.until = t + 5 + rnd() * 11);
      }
      let speed = 0;
      if (o.mode === "walk") {
        const dx = o.tx - o.x, dz = o.tz - o.z, d = Math.hypot(dx, dz);
        if (d < 0.5) (o.mode = "graze"), (o.until = t + 4 + rnd() * 9);
        else {
          turn(o, Math.atan2(-dx, -dz), 1 - Math.exp(-dt * 2.5));
          speed = i >= COUNT - LAMBS ? 1.9 : 1.25;
        }
      } else if (o.mode === "graze" && Math.sin(t * 0.7 + o.phase * 3) > 0.72) speed = 0.28; // un pas en broutant
      o.x -= Math.sin(o.a) * speed * dt;
      o.z -= Math.cos(o.a) * speed * dt;
      // Personne ne se marche dessus, ni dans le puits ni dans la tente.
      for (let j = 0; j < i; j++) {
        const p = sheep[j], dx = o.x - p.x, dz = o.z - p.z, d2 = dx * dx + dz * dz;
        if (d2 > 0.001 && d2 < 3.2) {
          const d = Math.sqrt(d2), push = ((1.79 - d) / d) * 0.5 * Math.min(1, dt * 4);
          (o.x += dx * push), (o.z += dz * push), (p.x -= dx * push), (p.z -= dz * push);
        }
      }
      for (const b of [WELL, TENT, { ...walk, r: 1.5 }]) {
        const dx = o.x - b.x, dz = o.z - b.z, d = Math.hypot(dx, dz) || 1;
        if (d < b.r) (o.x = b.x + (dx / d) * b.r), (o.z = b.z + (dz / d) * b.r);
      }
      o.step += speed * dt * 5.2;
      const ease = 1 - Math.exp(-dt * 3);
      o.down += ((o.mode === "graze" ? 1 : o.mode === "rest" ? 0.1 : 0) - o.down) * ease;
      o.lie += ((o.mode === "rest" ? 1 : 0) - o.lie) * ease;
      const y = -0.4 * o.lie + (speed > 0.5 ? Math.abs(Math.sin(o.step)) * 0.04 : 0);
      body.compose(pos.set(o.x, y * o.k, o.z), q.setFromEuler(e.set(0, o.a, 0)), scl.setScalar(o.k));
      wool.setMatrixAt(i, body);
      const chew = o.mode === "graze" ? Math.sin(t * 5 + o.phase) * 0.05 : 0;
      const side = o.mode === "look" ? Math.sin(t * 0.8 + o.phase) * 0.7 : 0;
      heads.setMatrixAt(i, m.multiplyMatrices(body, part.compose(pos.set(0, 1.08 - o.down * 0.16, -0.62 - o.down * 0.04), q.setFromEuler(e.set(-1.05 * o.down + chew, side, 0, "YXZ")), scl.setScalar(1))));
      LEGS.forEach(([lx, lz], n) => {
        const swing = speed ? Math.sin(o.step + (n === 0 || n === 3 ? 0 : Math.PI)) * (speed > 0.5 ? 0.45 : 0.15) : 0;
        legs.setMatrixAt(i * 4 + n, m.multiplyMatrices(body, part.compose(pos.set(lx, 0.55, lz), q.setFromEuler(e.set(swing + o.lie * (lz < 0 ? 1.3 : -1.3), 0, 0)), scl.setScalar(1))));
      });
    });
    wool.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = legs.instanceMatrix.needsUpdate = true;

    // Le berger suit de loin.
    const dx = walk.tx - walk.x, dz = walk.tz - walk.z, d = Math.hypot(dx, dz), moving = d > 0.3;
    if (moving) {
      turn(walk, Math.atan2(-dx, -dz), 1 - Math.exp(-dt * 4));
      const v = Math.min(1.7, 0.5 + d) * dt;
      walk.x += (dx / d) * v;
      walk.z += (dz / d) * v;
      walk.until = t + 10 + rnd() * 14;
    } else {
      turn(walk, Math.atan2(-(cx - walk.x), -(cz - walk.z)), 1 - Math.exp(-dt * 2));
      if (t > walk.until) (walk.tx = cx + (rnd() - 0.5) * 18), (walk.tz = Math.min(14.5, cz + 7 + rnd() * 3));
    }
    animate(man, moving ? "walk" : "chat", t, 3.3);
    shepherd.position.set(walk.x, SOLE * SCALE, walk.z);
    shepherd.rotation.y = walk.a;
  }
  tick(0);
  return {
    root,
    still,
    tick,
    radius: { x: RX, z: RZ },
    /** Le pré et ses abords : ni arbres ni maisons ici. */
    has: (x, z, pad = 0) => ((x - root.position.x) / (RX + 3 + pad)) ** 2 + ((z - root.position.z) / (RZ + 3 + pad)) ** 2 < 1,
  };
}

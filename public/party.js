// Petite fête pour les grandes étapes : centième tâche réussie de l'équipe, projet terminé. Confettis,
// ballons et applaudissements ; en mode muslim, lanternes et dattes, sans confettis, et jamais pendant la
// prière. Chaque étape ne se fête qu'une fois par navigateur ; l'étape elle-même vient de feats.mjs.
import * as THREE from "three";
import { icon } from "./icons.js";
import { keep, kept } from "./kept.js";
import { announce, isNew } from "./party-data.js";
import { roomLight } from "./roomlight.js";
import { ball, instances, loft, rod, weld } from "./shapes.js";
import { tell } from "./trail.js";

const KEY = "painel-fete-vue", LENGTH = 12; // secondes
const HOLY = new Set(["pray", "wash", "sermon", "listen", "teach", "study", "sleep"]);
const bare = (parts) => weld(parts.map(([g, c]) => (g.deleteAttribute("uv"), [g, c])));
const PAPER = [0xf2b93b, 0xe9654f, 0x4fb4a0, 0x5b8def, 0xf6a8c0, 0x9bcf6a, 0xffffff];

const balloon = () => bare([[loft([[0, 0, 0, 0.012, 0.012], [0, 0.03, 0, 0.05, 0.05], [0, 0.16, 0, 0.15, 0.15], [0, 0.33, 0, 0.195, 0.195], [0, 0.48, 0, 0.15, 0.15], [0, 0.55, 0, 0.03, 0.03]], { seg: 18, steps: 4 }), 0xffffff], [rod(0.004, 0.004, 0, -0.35, 0, 0.7, 4), 0xbfb8aa], [ball(0.03, -0.09, 0.42, 0.125, 0.8, 1.5, 0.5, 8), 0xffffff]]);
const fanous = () => bare([
  ...Array.from({ length: 6 }, (_, i) => [new THREE.BoxGeometry(0.17, 0.3, 0.008).translate(0, 0, 0.146).rotateY((i / 6) * Math.PI * 2), 0xffffff]), ...Array.from({ length: 6 }, (_, i) => [rod(0.011, 0.011, 0, 0, 0.17, 0.32, 6).rotateY(((i + 0.5) / 6) * Math.PI * 2), 0xc08a2e]),
  [rod(0.185, 0.15, 0, -0.17, 0, 0.045, 6), 0xd9a93f], [rod(0.06, 0.19, 0, 0.21, 0, 0.12, 6), 0xd9a93f], [ball(0.045, 0, 0.29, 0, 1, 1, 1, 10), 0xd9a93f], [new THREE.TorusGeometry(0.035, 0.008, 6, 14).translate(0, 0.36, 0), 0xd9a93f], [ball(0.03, 0, -0.22, 0, 1, 1.5, 1, 8), 0xd9a93f],
]);
/** Table basse et sa montagne de dattes. */
const dates = () => bare([
  [rod(0.62, 0.62, 0, 0.44, 0, 0.05, 30), 0x8a5a34], [new THREE.TorusGeometry(0.61, 0.022, 6, 34).rotateX(Math.PI / 2).translate(0, 0.46, 0), 0xd9a93f], ...[0, 1, 2, 3].map((i) => [rod(0.03, 0.045, Math.cos(i * 1.571 + 0.78) * 0.4, 0.21, Math.sin(i * 1.571 + 0.78) * 0.4, 0.42, 8), 0x6e4526]),
  [rod(0.43, 0.3, 0, 0.5, 0, 0.055, 28), 0xe8c566],
  ...Array.from({ length: 64 }, (_, i) => { const h = Math.floor(i / 64 * 5), k = (i * 2.4) % 6.283, r = (0.34 - h * 0.068) * (0.35 + 0.65 * (((i * 7) % 10) / 10)); return [ball(0.043, 0, 0, 0, 1.55, 0.8, 0.85, 8).rotateY(k * 3).translate(Math.cos(k) * r, 0.55 + h * 0.052, Math.sin(k) * r), [0x5a2d16, 0x6f3a1c, 0x4a2413][i % 3]]; }),
  ...[-1, 1].map((s) => [rod(0.04, 0.032, s * 0.5, 0.53, 0.12, 0.13, 12), 0xfdfbf4]),
]);

export function createParty(ctx, { stickers, calm }) {
  const root = new THREE.Group();
  ctx.scene.add(root);
  let waiting = null, show = null, sets = null, seen = kept(KEY);
  const banner = document.createElement("div");
  banner.className = "party-banner", (banner.hidden = true), banner.setAttribute("role", "status");
  ctx.host.append(banner);

  function build(muslim) {
    const cloth = roomLight(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45 }));
    if (muslim) {
      const glow = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, emissive: 0xff8a1f, emissiveIntensity: 0.22 });
      return { lamps: instances(fanous(), glow, 11), table: new THREE.Mesh(dates(), roomLight(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }))) };
    }
    const paper = new THREE.MeshStandardMaterial({ roughness: 0.7, side: THREE.DoubleSide, emissive: 0xffffff, emissiveIntensity: 0.06 });
    return { bits: instances(new THREE.PlaneGeometry(0.17, 0.11), paper, 240, { cast: false }), balls: instances(balloon(), cloth, 9) };
  }
  const color = new THREE.Color();
  /** Où : autour de f, dans l'allée la plus proche. */
  function spot(f) {
    const sites = ctx.sites(), s = sites.find((s) => Math.abs(f.x - s.ox) < s.p.W / 2 && Math.abs(f.z - s.oz) < s.p.D / 2) ?? sites[0];
    if (!s) return null;
    const p = s.p, x0 = s.ox - p.W / 2, z0 = s.oz - p.D / 2, clamp = THREE.MathUtils.clamp;
    const lane = p.rows.map((r) => z0 + r.lane + 0.3).sort((a, b) => Math.abs(a - f.z - 3.5) - Math.abs(b - f.z - 3.5))[0]; // l'allée devant nous, jamais entre les chaises
    return { x: clamp(f.x, x0 + 6, x0 + p.W - 6), z: clamp(f.z, z0 + 5, z0 + p.D - 5), table: { x: clamp(f.x + 2.8, x0 + 5, x0 + p.W - 5), z: lane } };
  }
  function start(party, near) {
    const at = spot(near ?? ctx.focus()), muslim = ctx.muslim();
    if (!at) return false;
    if (sets?.muslim !== muslim) {
      if (sets) for (const o of [sets.lamps, sets.table, sets.bits, sets.balls]) o?.removeFromParent(), o?.geometry.dispose(), o?.material.dispose(), o?.dispose?.();
      sets = { ...build(muslim), muslim };
      for (const o of [sets.lamps, sets.table, sets.bits, sets.balls]) o && root.add(o);
      if (sets.table) sets.table.castShadow = sets.table.receiveShadow = true;
      (sets.balls ?? sets.lamps) && Array.from({ length: (sets.balls ?? sets.lamps).count }, (_, i) => (sets.balls ? sets.balls.setColorAt(i, color.setHex(PAPER[i % 6])) : sets.lamps.setColorAt(i, color.setHex([0xffa24d, 0xffcf62, 0x63c9a0][i % 3]))));
      if (sets.bits) for (let i = 0; i < 240; i++) sets.bits.setColorAt(i, color.setHex(PAPER[i % PAPER.length]));
    }
    const hash = (i, k) => (((Math.sin(i * 127.1 + k * 311.7) * 43758.5453) % 1) + 1) % 1;
    const n = ctx.light() ? 80 : 240;
    show = {
      t: 0, at, muslim, n, voices: 0,
      bits: muslim ? [] : Array.from({ length: n }, (_, i) => ({ x: at.x + (hash(i, 1) - 0.5) * 15, z: at.z + (hash(i, 2) - 0.5) * 11, y: 4.6 + hash(i, 3) * 5, v: 0.85 + hash(i, 4) * 0.6, a: hash(i, 5) * 6.28, w: 2 + hash(i, 6) * 5, wait: hash(i, 7) * 3.2 })),
      up: Array.from({ length: muslim ? 11 : 9 }, (_, i) => ({ x: at.x + (hash(i, 8) - 0.5) * 12, z: at.z + (hash(i, 9) - 0.5) * 7, v: 0.55 + hash(i, 10) * 0.35, wait: hash(i, 11) * 2.4, ph: hash(i, 12) * 6, high: 2.4 + hash(i, 13) * 1.5 })),
    };
    banner.innerHTML = `${icon(muslim ? "star" : "party-popper")}<span></span>`;
    banner.lastChild.textContent = announce(party, muslim);
    banner.hidden = false;
    tell("fete", { kind: party.kind, muslim });
    return true;
  }
  function stop() {
    show = null, (banner.hidden = true);
    if (sets) for (const o of [sets.lamps, sets.table, sets.bits, sets.balls]) o && (o.visible = false);
  }

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), pos = new THREE.Vector3(), scl = new THREE.Vector3();
  const grow = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2); // un petit rebond en apparaissant
  function draw(t, dt) {
    const o = show, floor = ctx.elev + 0.17, end = Math.min(1, (LENGTH - o.t) / 0.8);
    o.t += dt;
    if (sets.bits) {
      sets.bits.visible = true, (sets.bits.count = o.n);
      o.bits.forEach((b, i) => {
        const u = Math.max(0, o.t - b.wait), y = Math.max(floor + 0.02, ctx.elev + b.y - u * b.v * 1.05), lying = y <= floor + 0.021, s = o.t > b.wait ? end : 0;
        m.compose(pos.set(b.x + (lying ? 0 : Math.sin(u * 2 + b.a) * 0.25), y, b.z + (lying ? 0 : Math.cos(u * 1.6 + b.a) * 0.2)), q.setFromEuler(lying ? e.set(-Math.PI / 2, 0, b.a) : e.set(u * b.w, b.a, u * b.w * 0.6)), scl.setScalar(s));
        sets.bits.setMatrixAt(i, m);
      });
      sets.bits.instanceMatrix.needsUpdate = true;
    }
    const lot = sets.balls ?? sets.lamps;
    lot.visible = true;
    o.up.forEach((b, i) => {
      const u = o.t - b.wait, k = grow(u / 0.7) * end;
      // Les ballons s'envolent ; les lanternes s'allument et se balancent au-dessus des têtes.
      const y = o.muslim ? b.high + Math.sin(t * 0.9 + b.ph) * 0.08 : 0.9 + Math.max(0, u) * b.v;
      m.compose(pos.set(b.x + Math.sin(t * 0.8 + b.ph) * 0.16, ctx.elev + y, b.z), q.setFromEuler(e.set(Math.sin(t * 1.1 + b.ph) * 0.09, b.ph, Math.cos(t * 0.9 + b.ph) * 0.09)), scl.setScalar(Math.max(0, k) * (o.muslim ? 1.15 : 1.5)));
      lot.setMatrixAt(i, m);
    });
    lot.instanceMatrix.needsUpdate = true;
    if (sets.table) sets.table.visible = true, sets.table.position.set(o.at.table.x, floor - 0.03, o.at.table.z), sets.table.scale.setScalar(Math.max(0.001, grow((o.t - 0.6) / 0.7) * end * 1.25));
    // Quelques voix, l'une après l'autre.
    const words = o.muslim ? ["Macha Allah !", "Alhamdoulillah !", "Tbarkallah !", "Allah y barek !"] : ["Bravo !", "On l’a fait !", "Bien joué !", "Hourra !"];
    if (o.t > 0.8 + o.voices * 0.9 && o.voices < 5) {
      const free = [...ctx.avatars.values()].filter((av) => can(av) && !av.greetUntil && !av.path.length).sort((a, b) => a.pos.distanceToSquared(pos.set(o.at.x, ctx.elev, o.at.z)) - b.pos.distanceToSquared(pos));
      if (free[0]) ctx.say(free[Math.min(free.length - 1, o.voices % 3)], words[o.voices % words.length], null, t);
      o.voices++;
    }
    for (const av of ctx.avatars.values()) {
      if (!can(av) || av.path.length || (o.t * 0.7 + av.pos.x) % 2 > 0.8) continue;
      stickers.put("bravo", av.g.position.x, av.g.position.y + (av.tag.position.y < 2.3 ? 1.95 : 2.25), av.g.position.z, 0.36, end * 0.95, Math.sin(o.t * 12) * 0.12);
    }
    if (o.t > LENGTH) stop();
  }
  const can = (av) => Boolean(av.spot) && av.g.visible && !av.away && !HOLY.has(av.spot.kind) && av.agent?.state !== "offline";

  return {
    /** Dernière étape connue du serveur : elle attend le bon moment (vue du bureau, hors prière), puis se fête une fois. */
    offer(party) {
      if (isNew(party, seen)) waiting = party;
    },
    /** Tout de suite, autour de near, pour voir. Renvoie false pendant la prière ou une journée revue. */
    play: (party, near) => calm() && !show && start(party, near),
    /** D'où la voir en entier : [cible, caméra]. */
    view: () => [[show.at.x + 1, ctx.elev + 0.5, show.at.z * 0.55 + show.at.table.z * 0.45], [show.at.x + 2, ctx.elev + 9.5, show.at.table.z + 11.5]],
    /** Cet agent applaudit-il en ce moment ? */
    claps: (av) => Boolean(show && show.t > 0.4 && show.t < LENGTH - 0.6 && can(av)),
    get on() {
      return Boolean(show);
    },
    tick(t, dt, allowed) {
      if (show && (!calm() || show.muslim !== ctx.muslim())) stop(); // la prière commence, ou l’on change de mode
      if (waiting && !show && allowed && calm() && ctx.inside()) {
        const party = waiting;
        if (start(party)) {
          waiting = null, keep(KEY, (seen = party.id));
        }
      }
      root.visible = ctx.inside();
      if (show) draw(t, dt);
    },
  };
}

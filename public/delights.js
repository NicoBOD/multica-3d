// Les petites scènes du bureau : chats que l'on caresse, émotions, colis, souvenirs, fêtes, surprise du
// jour. Ce module les réunit et fait le lien avec la scène (office3d.js) ; chaque sujet a son fichier.
import * as THREE from "three";
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { flag, keep, kept } from "./kept.js";
import { dayAt } from "./locale.js";
import { OFFSET, moodOf, noteEnds, pulse } from "./moods.js";
import { createCourier } from "./courier.js";
import { createKeepsakes } from "./keepsakes.js";
import { createParty } from "./party.js";
import { createScenes } from "./scenes.js";
import { createStickers } from "./stickers.js";
import { nextOf, surpriseOf } from "./surprise.js";
import { deskPoint, deskWay, leftOf } from "./desk.js";
import { tell } from "./trail.js";

/** Réglages de ce navigateur : petites scènes (émotions, colis, fêtes, chat sur les bureaux) et surprise du jour. */
export const scenesOn = flag("painel-scenes"), surpriseOn = flag("painel-surprise");

const HOLY = new Set(["prayer", "tarawih", "khutba"]); // moments de prière : rien d'amusant
const NAP = { first: 45, every: [110, 210], stay: [60, 110] }; // sieste du chat sur un bureau, en secondes

/**
 * ctx donne la scène à lire : { scene, camera, dom, elev, cats, avatars (Map), sites(), data(), rite(), muslim(),
 * paused() (journée revue, réunion filmée), still() (animations réduites), inside() (vue du bureau, pas la façade), say(av, texte, vers, t) }.
 */
export function createDelights(ctx) {
  const { scene, camera, cats, avatars } = ctx, root = new THREE.Group();
  scene.add(root);
  const stickers = createStickers(root), right = new THREE.Vector3(), v = new THREE.Vector3(), w = new THREE.Vector3();
  const rnd = (a, b) => a + Math.random() * (b - a);
  let time = 0;
  const holy = () => ctx.muslim() && HOLY.has(ctx.rite()?.phase);
  /** Le moment se prête-t-il à une petite scène ? */
  const calm = () => !ctx.paused() && !holy();
  /** Les petites scènes qui viennent toutes seules : coupées dans les réglages, ou parce que le système demande moins d'animations. */
  const lively = () => scenesOn.get() && !ctx.still();

  // ---------- chats : caresses, noms et sieste ----------
  const hearts = []; // { id, at, dx, dz, tilt }
  const plate = new CSS2DObject(document.createElement("div"));
  plate.element.className = "cat-name", plate.center.set(0.5, 1), plate.visible = false;
  root.add(plate);
  let hovered = null, chosen = null, napAt = NAP.first, nest = null; // nest = le bureau où dort le chat
  const nameOf = (id) => ctx.data()?.cats?.[id] ?? null;

  /** Le chat sous la souris, s'il est assez grand à l'écran et que rien ne le cache : { id, far, size (demi-taille en points) } ou null. */
  function catUnder(x, y) {
    if (!cats.root.visible) return null;
    const r = ctx.dom.getBoundingClientRect(), eye = camera.position;
    let best = null;
    for (const c of cats.list) {
      const far = v.set(c.x, c.y + 0.35, c.z).distanceTo(eye);
      if (far > 120 || (best && far > best.far) || (c.y > ctx.elev / 2 && eye.y < c.y - 0.5)) continue;
      w.copy(v).project(camera);
      if (w.z > 1) continue;
      const px = (r.height * 0.45) / (far * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))); // demi-taille du chat à l'écran
      if (px < 4 || Math.hypot(r.left + ((w.x + 1) / 2) * r.width - x, r.top + ((1 - w.y) / 2) * r.height - y) > Math.max(9, px * 1.15)) continue;
      if (c.y < ctx.elev / 2 && hidden(v, far)) continue;
      best = { id: c.id, far, size: px };
    }
    return best;
  }
  /** Un point de la rue caché par un de nos bâtiments. */
  const ray = new THREE.Ray(), box = new THREE.Box3(), hitAt = new THREE.Vector3();
  function hidden(p, far) {
    ray.origin.copy(camera.position), ray.direction.copy(p).sub(camera.position).normalize();
    return ctx.sites().some((s) => {
      box.min.set(s.ox - s.p.W / 2, 0, s.oz - s.p.D / 2), box.max.set(s.ox + s.p.W / 2, ctx.elev + 1, s.oz + s.p.D / 2);
      return ray.intersectBox(box, hitAt) && hitAt.distanceTo(camera.position) < far - 0.5;
    });
  }
  /** Une caresse : il ronronne, des cœurs s'envolent, et la page est prévenue (événement « bureau:chat »). */
  function pet(id) {
    const c = cats.get(id);
    if (!c) return null;
    cats.pet(id, time, Math.atan2(c.pos.x - camera.position.x, c.pos.z - camera.position.z));
    for (let i = 0; i < 4; i++) hearts.push({ id, at: time + i * 0.42, dx: rnd(-0.3, 0.3), dz: rnd(-0.15, 0.15), tilt: rnd(-0.35, 0.35), size: rnd(0.24, 0.36) });
    hearts.splice(0, hearts.length - 24);
    const detail = { id, name: nameOf(id), action: "caresse", x: c.pos.x, y: c.pos.y, z: c.pos.z, muslim: ctx.muslim() };
    tell("chat", detail);
    return detail;
  }
  /** Va voir un chat, de près. Faux s'il n'est pas là. */
  function visit(id) {
    const c = cats.get(id);
    if (!c) return false;
    const { x, y, z } = c.pos;
    ctx.look([x, y + 0.3, z], [x + 3, y + 5, z + 5], y < ctx.elev / 2);
    return true;
  }
  /** Le chat du bâtiment va dormir au bord du bureau d'un agent au travail. force = tout de suite. */
  function nap(force = false) {
    const s = ctx.sites().find((s) => cats.get(`bureau:${s.key}`)), id = s && `bureau:${s.key}`, c = id && cats.get(id);
    if (!c || c.errand || !calm()) return false;
    const seats = (s.p.rooms[0].seats ?? []).filter((st) => {
      const av = st.owner && avatars.get(st.owner);
      return av && !av.path.length && av.spot?.seat === st && av.agent?.state === "working";
    });
    if (!seats.length) return false;
    // De préférence là où rien ne dépasse chez le voisin de gauche : bout de table, ou voisin sans colis.
    const all = s.p.rooms[0].seats, roomy = seats.filter((st) => !courier.holds(leftOf(st, all)?.owner));
    if (roomy.length) seats.splice(0, seats.length, ...roomy);
    // Tout de suite : le bureau le plus proche. Sinon, au hasard.
    const st = force ? seats.reduce((a, b) => (b.pos.distanceToSquared(c.pos) < a.pos.distanceToSquared(c.pos) ? b : a)) : seats[Math.floor(rnd(0, seats.length))];
    const way = deskWay(s, st, c.pos, ctx.elev, c.home.start[1]), bed = deskPoint(st, ctx.elev, -0.93, 0, 0.17);
    const back = [...way].reverse().map((p) => p.slice(0, 3));
    back[0].push(true); // il saute du bureau
    if (!cats.send(id, { way: [...way, [...bed, true]], back, a: st.rot - Math.PI / 2, stay: rnd(...NAP.stay), pose: "sleep", pace: 2.4 })) return false; // l'agent peut s'en aller : le clavier est encore chaud
    nest = { c, st, av: avatars.get(st.owner), errand: c.errand };
    return true;
  }
  /** Tant que le chat est sur le bureau, l'agent range son objet de métier pour lui faire de la place. */
  function makeRoom() {
    const { c, st, av, errand } = nest, over = c.errand !== errand || cats.get(c.home.id) !== c, tool = av.tool;
    if (tool) tool.shy = !over && c.pos.y > ctx.elev + 0.5 && av.spot?.seat === st && !av.path.length;
    if (over) nest = null;
  }
  function snore({ mode, pos: p, phase }) {
    if (mode !== "sleep" || p.distanceToSquared(camera.position) > 26 * 26) return;
    const u = (time * 0.35 + phase) % 1;
    stickers.put("zzz", p.x + right.x * (0.15 + u * 0.25), p.y + 0.62 + u * 0.5, p.z + right.z * (0.15 + u * 0.25), 0.3, Math.min(1, u * 5, (1 - u) * 3) * 0.9);
  }
  function tickCats(t) {
    if (t > napAt) (napAt = t + rnd(...NAP.every)), lively() && nap();
    if (nest) makeRoom();
    for (let i = hearts.length - 1; i >= 0; i--) {
      const h = hearts[i], k = (t - h.at) / 1.9, c = cats.get(h.id);
      if (!c || k >= 1) hearts.splice(i, 1);
      else if (k > 0) stickers.put("coeur", c.pos.x + h.dx + Math.sin(k * 7 + h.dz * 20) * 0.09, c.pos.y + 0.95 + k * 1.05, c.pos.z + h.dz, h.size * Math.min(1, k * 6), Math.min(1, (1 - k) * 3), h.tilt);
    }
    // De petits « z » au-dessus des chats qui dorment, de près seulement.
    if (camera.position.y < ctx.elev + 24) cats.each(snore);
    const id = hovered ?? chosen, c = id && cats.get(id);
    plate.visible = Boolean(c);
    if (c) {
      plate.position.set(c.pos.x, c.pos.y + 1.05, c.pos.z);
      const text = nameOf(id) ?? "Un chat sans nom";
      if (plate.element.textContent !== text) plate.element.textContent = text;
    }
  }

  // ---------- colis, souvenirs et fêtes ----------
  const courier = createCourier(ctx, { stickers, calm, on: lively }), keepsakes = createKeepsakes(ctx, root), party = createParty(ctx, { stickers, calm });

  // ---------- surprise du jour ----------
  const scenes = createScenes(ctx, { cats, courier, stickers }), SEEN = "painel-surprise-vue";
  const today = () => dayAt(Date.now());
  const stamp = () => `${today()}|${ctx.muslim()}`;
  let play = null, lastPlayed = null, dueAt = 25; // la première, un peu après l'ouverture de la page
  /** Joue une scène ({ id, text }). show = y emmener la caméra. */
  function surprise(what, show) {
    if (play || !calm()) return null;
    const scene = scenes.make(what.id);
    if (!scene) return null;
    play = { scene, u: 0 }, (lastPlayed = what);
    if (what.id === surpriseOf(today(), ctx.muslim()).id) keep(SEEN, stamp()); // vue une fois, elle ne revient pas toute seule
    if (show) ctx.look(...scene.view());
    tell("surprise", { id: what.id, muslim: ctx.muslim() });
    return what;
  }
  const endPlay = () => play && (play.scene.end(), (play = null), (dueAt = Math.max(dueAt, time + 60)));
  function tickSurprise(t, dt) {
    if (play) {
      if (!calm() || play.scene.site !== ctx.sites()[0]) return endPlay(); // prière, journée revue ou étage refait
      if (!play.scene.tick((play.u += dt), dt, t)) endPlay();
      return;
    }
    if (t < dueAt || !ctx.inside()) return;
    dueAt = t + 60;
    if (!surpriseOn.get() || ctx.still() || party.on || kept(SEEN) === stamp()) return;
    const what = surprise(surpriseOf(today(), ctx.muslim()));
    if (what) ctx.onSurprise(what.text);
  }

  // ---------- émotions au-dessus des têtes ----------
  const ends = new Map(), seeds = new Map(), moods = new Map();
  let moodAt = -1;
  const seedOf = (id) => seeds.get(id) ?? (seeds.set(id, ([...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 997) / 37), seeds.get(id));
  function tickMoods(t) {
    if (!lively() || !ctx.inside() || !calm()) return;
    const eye = camera.position;
    // L'humeur se relit deux fois par seconde ; entre deux, seule l'image bouge.
    if (Math.abs(t - moodAt) > 0.5) {
      const now = Date.now(), rite = ctx.rite(), muslim = ctx.muslim();
      moodAt = t, moods.clear();
      for (const [id, av] of avatars) if (av.spot) moods.set(id, moodOf(av.agent, { now, kind: av.spot.kind, phase: rite?.phase, muslim, tea: !muslim || Boolean(rite?.tea), since: ends.get(id) }));
    }
    for (const [id, av] of avatars) {
      if (!av.spot || !av.g.visible || av.away || av.path.length || av.greetUntil) continue; // il parle : sa bulle suffit
      const far = av.g.position.distanceTo(eye);
      if (far > 95) continue;
      const mood = moods.get(id);
      const k = mood ? pulse(mood, t, seedOf(id)) : 0;
      if (!k || far < 1.2) continue;
      const big = Math.min(2.3, Math.max(1, far / 15)), low = av.tag.position.y < 2.3 ? 1.52 : 1.86; // assis ou debout
      const x = av.g.position.x + right.x * OFFSET.side * big, z = av.g.position.z + right.z * OFFSET.side * big;
      stickers.put(mood, x, av.g.position.y + low + OFFSET.up * big + Math.sin(t * 1.8 + seedOf(id)) * 0.03, z, 0.44 * big * (0.6 + 0.4 * k), k * Math.min(1, (95 - far) / 20), Math.sin(t * 1.1 + seedOf(id)) * 0.09);
    }
  }

  return {
    root,
    courier,
    catUnder,
    pet,
    visit,
    nap: () => nap(true),
    nameOf,
    /** Chat survolé, ou choisi (sa fiche est ouverte) : son nom s'affiche. */
    hover: (id) => (hovered = id),
    choose: (id) => (chosen = id),
    /** Voir une livraison tout de suite : renvoie l'agent servi, ou null. */
    deliver: courier.show,
    look: ctx.look,
    /** Voir une fête tout de suite, là où l'équipe travaille. */
    celebrate() {
      const busy = [...avatars.values()].filter((av) => av.spot?.kind === "desk" && !av.path.length).map((av) => av.pos), a = busy[0];
      const near = a && busy.filter((b) => b.distanceTo(a) < 13).reduce((s, b, _, all) => s.addScaledVector(b, 1 / all.length), new THREE.Vector3());
      const n = Math.max(100, Math.floor((ctx.data()?.agents ?? []).reduce((s, a) => s + (a.wins ?? 0), 0) / 100) * 100);
      if (!party.play({ kind: "equipe", n }, near)) return false;
      ctx.look(...party.view());
      return true;
    },
    claps: party.claps,
    /** La scène en cours et son temps écoulé : { scene, u }, ou null. */
    now: () => play,
    /** Remet la caméra sur la scène en cours. */
    review: () => play && ctx.look(...play.scene.view()),
    /** Quelque chose que l'on vient de demander bouge encore. */
    get busy() {
      return Boolean(play || party.on || courier.active || hearts.length);
    },
    /** Une surprise est-elle en cours ? */
    get playing() {
      return Boolean(play);
    },
    /** La surprise du jour, tout de suite et sous les yeux ; une fois vue, la commande passe à la suivante. id = une scène précise. */
    surprise(id) {
      const day = surpriseOf(today(), ctx.muslim());
      return surprise(id ? { id, text: "" } : lastPlayed ? nextOf(lastPlayed.id, ctx.muslim()) : day, true);
    },
    /** Nouvelle lecture de l'état : les places sont déjà attribuées. */
    update() {
      courier.update(ctx.data()?.agents ?? []);
      keepsakes.update();
      if (ctx.data()?.party) party.offer(ctx.data().party);
    },
    /** Fins de tâche vues par la page (voir finished dans visits.js). */
    ended: (list) => noteEnds(ends, list),
    tick(t, dt) {
      time = t;
      right.setFromMatrixColumn(camera.matrixWorld, 0);
      keepsakes.group.visible = ctx.inside();
      stickers.begin();
      if (cats.root.visible) tickCats(t);
      tickMoods(t);
      courier.tick(t, dt);
      party.tick(t, dt, lively());
      tickSurprise(t, dt);
      stickers.end();
    },
  };
}

// Fenêtre « Aménagement » : elle remplace la liste des agents, et le bureau change sous les yeux.
import * as THREE from "three";
import { icon } from "./icons.js";
import { FLOORS, WALLS, dropIndex, interior } from "./interior.js";
import { DEFAULT_ROOMS, moveRoom } from "./floorplan.js";
import { drawPlain, floorStyle, inStyle, olive, partition, salonRug, wallStyle } from "./decor.js";
import { at, box, doorArch, isMuslim } from "./muslim.js";
import { loading } from "./models.js";
import { createFacadePanel } from "./facade-panel.js";
import { banquette } from "./salon.js";

const TABS = { interieur: "Intérieur", facade: "Façade et enseigne" };
const SIDES = { haut: "Au fond", bas: "Côté façade" };
/** Nom et icône de chaque pièce, selon le mode. */
const ROOMS = {
  reunion: ["users-round", "Réunion"], repos: ["sofa", "Repos", "mosque", "Prière"], bloques: ["hourglass", "Bloqués"], dortoir: ["bed-double", "Dortoir"],
  travail: ["laptop", "Au travail"], accueil: ["concierge-bell", "Accueil"], salon: ["coffee", "Pause", "coffee", "Salon de thé"], horsligne: ["power-off", "Hors ligne"],
};
const roomOf = (id) => {
  const [ic, label, ic2 = ic, label2 = label] = ROOMS[id];
  return isMuslim() ? { icon: ic2, label: label2 } : { icon: ic, label };
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---------- vignettes : un coin du bureau dans chaque style ----------
const shots = new Map(); // "floor:riad" → image
const SIZE = [320, 160];
function scene(set) {
  const g = new THREE.Group(), { floors } = floorStyle(), c = document.createElement("canvas");
  c.width = c.height = 256;
  drawPlain(set === "floor" ? floors.work : floors.deck, c.getContext("2d"));
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(4, 4);
  g.add(at(box(14, 0.1, 14, new THREE.MeshStandardMaterial({ map, roughness: 0.8 }), false), 0, -0.05, 0));
  if (set === "floor") {
    const seat = at(banquette(2.6, 0.435), 0.35, 0, -0.85);
    g.add(at(salonRug(4.2, 2.7), 0.35, 0.02, 0.55), seat, at(olive(0.72), -1.75, 0, -0.95));
  } else {
    g.add(at(partition(5, 0.1), 0, 0, -1.5), at(partition(0.1, 3), -2.5, 0, 0));
    g.add(at(partition(1.4, 0.1, true), -1.8, 0, 1.5), at(doorArch(wallStyle().arch), 0, 0, 1.5), at(partition(1.4, 0.1, true), 1.8, 0, 1.5));
  }
  return g;
}
/** Dessine les vignettes une à une, puis rend la mémoire graphique. */
async function takeShots(done) {
  await loading;
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(...SIZE, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const world = new THREE.Scene(), sun = new THREE.DirectionalLight(0xfff1dc, 2.6), camera = new THREE.PerspectiveCamera(24, SIZE[0] / SIZE[1], 0.1, 60);
  world.background = new THREE.Color(0xefe6d3);
  sun.position.set(-4, 8, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 });
  world.add(new THREE.HemisphereLight(0xfffaf0, 0xcfc2a6, 2.4), sun);
  for (const [set, styles] of [["floor", FLOORS], ["walls", WALLS]]) for (const id of Object.keys(styles)) {
    const g = inStyle(set === "floor" ? { floor: id, walls: id } : { walls: id, floor: "riad" }, () => scene(set));
    if (set === "floor") camera.position.set(2.4, 5, 6.2), camera.lookAt(0.05, 0, 0.1);
    else camera.position.set(4.6, 6.4, 9.2), camera.lookAt(-0.1, 0.75, 0);
    world.add(g);
    renderer.render(world, camera);
    shots.set(`${set}:${id}`, renderer.domElement.toDataURL("image/jpeg", 0.88));
    world.remove(g);
    done(set, id);
    await new Promise((next) => setTimeout(next, 0)); // la page reste fluide
  }
  renderer.dispose();
  renderer.forceContextLoss();
}

export function createFurnish(el, { office, toast, onOpen = () => {} }) {
  let tab = "interieur", world = isMuslim(), open = false, picked = null, drag = null, asked = false, drawn = "";
  const say = (text) => (el.querySelector("[role=status]").textContent = text), front = createFacadePanel({ office, say, toast });

  const styleRow = (set, title, styles) => `<fieldset data-set="${set}"><legend>${title}<small>${styles[interior()[set]].note}</small></legend><div class="fn-styles">${Object.entries(styles).map(([id, s]) => `
    <label><input type="radio" name="fn-${set}" value="${id}"${interior()[set] === id ? " checked" : ""} /><img data-shot="${set}:${id}" src="${shots.get(`${set}:${id}`) ?? "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=="}" alt="" width="160" height="80" /><b>${s.label}</b><span class="sr-only">, ${s.note}</span></label>`).join("")}</div></fieldset>`;
  function roomButton(id) {
    const r = roomOf(id), size = office.rooms.get(id);
    return `<button type="button" data-room="${id}" aria-pressed="${picked === id}" class="${size ? "" : "none"}" style="flex-grow:${Math.round((size?.w ?? 6) * 10)}" title="${size ? "Fais glisser pour déplacer" : "Cette pièce apparaît quand une tâche est planifiée"}">${icon(r.icon)}<span>${r.label}${size?.n > 1 ? ` <i>×${size.n}</i>` : ""}</span></button>`;
  }
  const planRows = (rooms) => Object.keys(SIDES).map((side) => `<div class="fn-row" data-side="${side}" role="group" aria-label="${SIDES[side]}">${rooms[side].map(roomButton).join("")}</div>`).join('<p class="fn-patio">Patio</p>');
  /** Ce que la pièce choisie peut faire : boutons grisés quand elle est au bord. */
  function moves() {
    const rooms = interior().rooms, side = Object.keys(SIDES).find((s) => rooms[s].includes(picked)), i = side ? rooms[side].indexOf(picked) : -1;
    return { rooms, side, i, last: side ? rooms[side].length - 1 : -1, alone: side ? rooms[side].length === 1 : true };
  }
  function moveBar() {
    const { side, i, last, alone } = moves(), b = (act, ic, label, off) => `<button type="button" data-move="${act}"${off ? " disabled" : ""}>${icon(ic)}<span>${label}</span></button>`;
    return `<p class="fn-picked">${picked ? `<b>${roomOf(picked).label}</b>` : "Choisis une pièce, ou fais-la glisser."}</p>
      <div class="fn-moves">${b("left", "arrow-left", "Gauche", i <= 0)}${b("right", "arrow-right", "Droite", !side || i === last)}${b("other", side === "haut" ? "arrow-down" : "arrow-up", side === "haut" ? "Vers la façade" : "Vers le fond", alone)}</div>`;
  }
  /** Redessine le plan et ses boutons. Le bouton qui avait la main la garde. */
  function drawPlan() {
    const { rooms } = interior(), { room, move: act } = el.contains(document.activeElement) ? document.activeElement.dataset : {};
    el.querySelector(".fn-plan").innerHTML = planRows(rooms);
    el.querySelector(".fn-bar").innerHTML = moveBar();
    const bare = Object.values(rooms).some((ids) => !ids.some((id) => office.rooms.has(id))), note = el.querySelector(".fn-wrap");
    note.hidden = !bare && office.rows < 3;
    note.textContent = bare ? "Une rangée n’a rien à montrer pour l’instant : l’autre occupe tout l’étage." : "L’étage serait trop long : une rangée passe à la ligne, comme un texte.";
    el.querySelector("[data-reset]").disabled = same(rooms, DEFAULT_ROOMS);
    drawn = signature();
    const button = act && el.querySelector(`[data-move="${act}"]:enabled`);
    if (button) button.focus();
    else if (room || act) focusRoom(room ?? picked);
  }
  const focusRoom = (id) => (el.querySelector(`[data-room="${id}"]`) ?? el.querySelector("[data-room]")).focus();
  const signature = () => JSON.stringify([isMuslim(), interior(), [...office.rooms.values()].map((r) => [r.id, r.n, Math.round(r.w)])]);
  function draw() {
    const muslim = isMuslim();
    el.innerHTML = `<header><h2>Aménagement</h2><button type="button" class="close" data-close aria-label="Fermer">${icon("x")}</button></header>
      <div class="fn-tabs" role="tablist" aria-label="Que changer ?">${Object.entries(TABS).map(([id, label]) => `<button type="button" role="tab" id="fn-tab-${id}" data-tab="${id}" aria-selected="${tab === id}" aria-controls="fn-body" tabindex="${tab === id ? 0 : -1}">${label}</button>`).join("")}</div>
      <div class="fn-body" id="fn-body" role="tabpanel" aria-labelledby="fn-tab-${tab}">${tab === "facade" ? "" : `
        ${muslim ? styleRow("floor", "Sol", FLOORS) + styleRow("walls", "Séparations", WALLS) : `<p class="fn-note">Le sol et les séparations se choisissent en mode muslim. La place des pièces vaut pour les deux modes.</p>`}
        <section aria-labelledby="fn-rooms"><h3 id="fn-rooms">Place des pièces</h3>
          <div class="fn-plan"></div>
          <p class="fn-wrap" hidden></p><div class="fn-bar"></div>
          <button type="button" class="wide" data-reset>${icon("undo-2")} Disposition d’origine</button>
        </section>`}
      </div><p role="status" class="sr-only"></p>`;
    world = muslim;
    if (tab === "facade") return front.draw(el.querySelector(".fn-body"));
    drawPlan();
    if (muslim) loadShots();
  }

  /** Applique une disposition. */
  function arrange(rooms) {
    if (!same(rooms, interior().rooms)) office.setInterior({ rooms });
    drawPlan();
  }
  /** Déplace la pièce choisie : « left », « right » ou « other » (l'autre rangée). */
  function move(act) {
    const { rooms, side, i, last, alone } = moves();
    if (!side) return;
    if ((act === "left" && i <= 0) || (act === "right" && i === last) || (act === "other" && alone)) {
      drawPlan();
      return say(`${roomOf(picked).label} : ${act === "other" ? "il faut au moins une pièce par rangée" : "déjà au bord"}`);
    }
    // Changer de rangée garde la pièce à peu près au même endroit.
    const to = side === "haut" ? "bas" : "haut";
    arrange(act === "other" ? moveRoom(rooms, picked, to, Math.round((i / Math.max(1, last)) * rooms[to].length)) : moveRoom(rooms, picked, side, i + (act === "left" ? -1 : 1)));
    tell();
  }
  function tell() {
    const { rooms, side, i } = moves();
    if (side) say(`${roomOf(picked).label} : ${SIDES[side].toLowerCase()}, place ${i + 1} sur ${rooms[side].length}`);
  }

  el.addEventListener("click", (e) => {
    if (e.target.closest("[data-close]")) return close();
    const to = e.target.closest("[data-tab]")?.dataset.tab;
    if (to) return turn(to);
    if (tab === "facade") return front.onClick(e);
    if (e.target.closest("[data-reset]")) {
      arrange(DEFAULT_ROOMS);
      focusRoom(DEFAULT_ROOMS.haut[0]); // le bouton vient de se griser
      return say("Disposition d’origine");
    }
    const act = e.target.closest("[data-move]")?.dataset.move;
    if (act) return move(act);
    const room = e.target.closest("[data-room]");
    if (room && picked !== room.dataset.room) {
      picked = room.dataset.room;
      drawPlan();
      focusRoom(picked);
    }
  });
  el.addEventListener("input", (e) => tab === "facade" && front.onInput(e));
  el.addEventListener("change", (e) => {
    if (tab === "facade") return front.onChange(e);
    const set = e.target.name?.replace("fn-", "");
    if (set !== "floor" && set !== "walls") return;
    office.setInterior({ [set]: e.target.value });
    el.querySelector(`[data-set="${set}"] legend small`).textContent = (set === "floor" ? FLOORS : WALLS)[e.target.value].note;
    drawn = signature();
  });
  el.addEventListener("keydown", (e) => {
    if (e.target.closest?.("[data-tab]") && /^Arrow(Left|Right)$/.test(e.key)) return e.preventDefault(), e.stopPropagation(), turn(tab === "facade" ? "interieur" : "facade");
    if (e.key.startsWith("Arrow") && e.target.type === "radio") return e.stopPropagation(); // choisir, sans déplacer la caméra
    const room = e.target.closest?.("[data-room]");
    if (!room || !e.key.startsWith("Arrow")) return;
    e.preventDefault();
    e.stopPropagation(); // sinon les flèches déplacent aussi la caméra
    picked = room.dataset.room;
    const { side } = moves();
    if (e.key === "ArrowLeft") move("left");
    if (e.key === "ArrowRight") move("right");
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      if ((e.key === "ArrowUp") === (side === "bas")) move("other");
      else drawPlan(), say(`${roomOf(picked).label} : déjà ${SIDES[side].toLowerCase()}`);
    }
  });

  // ---------- glisser une pièce ----------
  el.addEventListener("pointerdown", (e) => {
    const room = e.target.closest("[data-room]");
    if (drag || !room || !e.isPrimary || e.button > 0) return;
    drag = { id: room.dataset.room, x: e.clientX, y: e.clientY, pointer: e.pointerId, moving: false, rooms: interior().rooms };
  });
  const onMove = (e) => {
    if (!drag || e.pointerId !== drag.pointer) return;
    if (!e.buttons) return onUp({ type: "pointercancel", pointerId: e.pointerId }); // relâché hors de la fenêtre
    if (!drag.moving) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
      drag.moving = true;
      el.setPointerCapture(drag.pointer); // les boutons sont redessinés sous le doigt
      picked = drag.id;
      drawPlan();
    }
    e.preventDefault();
    const plan = el.querySelector(".fn-plan"), box = plan.getBoundingClientRect(), side = e.clientY < box.top + box.height / 2 ? "haut" : "bas";
    const row = plan.querySelector(`[data-side="${side}"]`).getBoundingClientRect(), width = (id) => office.rooms.get(id)?.w ?? 6;
    const others = drag.rooms[side].filter((id) => id !== drag.id), index = dropIndex(others.map(width), width(drag.id), (e.clientX - row.left) / row.width);
    const next = moveRoom(interior().rooms, drag.id, side, index);
    if (!same(next, drag.rooms)) (drag.rooms = next), (plan.innerHTML = planRows(next));
    plan.classList.add("dragging");
  };
  const onUp = (e) => {
    if (!drag || e.pointerId !== drag.pointer) return;
    const { moving, rooms } = drag;
    drag = null;
    if (!moving) return;
    el.querySelector(".fn-plan").classList.remove("dragging");
    if (e.type === "pointercancel") return drawPlan();
    arrange(rooms);
    focusRoom(picked);
    tell();
  };
  addEventListener("pointermove", onMove, { passive: false });
  addEventListener("pointerup", onUp);
  addEventListener("pointercancel", onUp);

  /** Passe d'un onglet à l'autre ; la vue suit. */
  function turn(to) {
    if (to === tab) return;
    if (tab === "facade") front.flush();
    tab = to, draw(), office.goTo(tab === "facade" ? "facade" : "tout");
    el.querySelector(`[data-tab="${tab}"]`).focus({ preventScroll: true });
  }
  /** which = « interieur » ou « facade » ; sans précision, ce que l'on regarde déjà. */
  function show(which = office.mode === "facade" ? "facade" : "interieur") {
    if (!TABS[which]) which = "interieur";
    if (open) return turn(which);
    open = true, tab = which;
    onOpen(true, false, tab === "facade" ? "facade" : "tout");
    el.hidden = false;
    document.body.classList.add("furnishing");
    draw();
    el.querySelector("[data-close]").focus({ preventScroll: true });
  }
  function loadShots() {
    if (asked) return;
    asked = true;
    takeShots((set, id) => {
      const img = el.querySelector(`[data-shot="${set}:${id}"]`);
      if (img) img.src = shots.get(`${set}:${id}`);
    });
  }
  function close() {
    if (!open) return;
    if (tab === "facade") front.flush();
    const inside = el.contains(document.activeElement);
    open = false;
    drag = null;
    el.hidden = true;
    document.body.classList.remove("furnishing");
    onOpen(false, inside);
  }
  return {
    show, close,
    toggle: () => (open ? close() : show()),
    /** Le nombre de salles, leur largeur ou le mode ont changé pendant que la fenêtre est ouverte. */
    sync() {
      if (open && tab === "facade") return void (world !== isMuslim() && draw());
      if (!open || drag || signature() === drawn) return;
      const modeChanged = Boolean(el.querySelector(".fn-styles")) !== isMuslim();
      if (!modeChanged) return drawPlan();
      const inside = el.contains(document.activeElement);
      draw();
      if (inside) el.querySelector("[data-close]").focus({ preventScroll: true });
    },
    get open() {
      return open;
    },
  };
}

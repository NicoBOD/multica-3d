// Déplacements dans le monde 3D.
//  - Vue d'en haut : glisser pour déplacer le sol, clic droit pour tourner, molette pour zoomer
//    là où pointe la souris, flèches ou ZQSD au clavier.
//  - À pied : à hauteur des yeux, ou derrière son personnage ; glisser pour regarder, flèches ou ZQSD pour marcher.
import * as THREE from "three";

const EYE = 1.9;
const BACK = 4.3, SHOULDER = 0.6; // vue de derrière : recul, et petit décalage par-dessus l'épaule
export const FAR = 420; // recul de la caméra, au plus, pour un bâtiment
const FOV = { orbit: 40, walk: 62 };
/** Touches physiques : ZQSD sur un clavier français, WASD sur un clavier américain. */
const KEYS = {
  ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down", ArrowLeft: "left", ArrowRight: "right",
  KeyA: "sideLeft", KeyD: "sideRight", KeyQ: "turnLeft", KeyE: "turnRight",
  Equal: "in", NumpadAdd: "in", Minus: "out", NumpadSubtract: "out",
};
const up = new THREE.Vector3(0, 1, 0);

/**
 * Les touches bougent la scène quand le focus est sur la page, la barre du haut, la scène ou ses boutons. Dans un
 * panneau (son en-tête compris), une liste ou un menu, elles restent au navigateur : une fiche défile avec les flèches.
 */
export const steers = (el) => !el || el.tagName === "BODY" || (Boolean(el.closest(".topbar, #subnav, #scene, #places, #nav-pad, #nav-help, #follow-bar")) && !el.closest(".settings-pop, .menu"));

/**
 * floorAt(x, z) = hauteur du sol visé (étage ou rue) ; stand(x, z, y) = { x, y, z } où l'on peut
 * marcher depuis la hauteur y ; limits = { x0, x1, z0, z1 } du monde ; onMove(action) = l'utilisateur bouge.
 * clear(de, vers) = part du trajet (0 à 1) que la caméra peut faire sans passer derrière un mur.
 */
export function createNavigation({ dom, camera, controls, floorAt, stand, clear = () => 1, limits, onMove, onWalk }) {
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.ROTATE };
  controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
  controls.screenSpacePanning = false; // on glisse le sol, pas l'écran
  controls.zoomToCursor = true;
  controls.dampingFactor = 0.09;
  controls.minDistance = 4;
  controls.maxDistance = FAR;

  let flight = null;
  let free = false; // l'utilisateur a pris la main : la caméra suit la hauteur du sol
  let walking = false;
  const eye = { yaw: 0, pitch: 0, goal: null, route: [], pace: 0 }; // goal = où l'on marche ; route = les points suivants
  // La personne qui se promène : ses yeux, son allure et vers où elle marche. La caméra est à ses yeux, ou derrière elle.
  const body = new THREE.Vector3(), me = { speed: 0, face: 0, back: 0, room: 1 };
  let behind = false;
  const held = new Map(); // action → intensité (0 à 1), lissée
  const wanted = new Set();
  let fast = false;

  const moved = (action) => {
    free = true;
    flight = null;
    onMove(action);
  };
  controls.addEventListener("start", () => moved());

  function fly(target, cam) {
    const look = walking ? camera.position.clone().add(camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(6)) : controls.target.clone();
    if (walking) {
      // Elle est tout de suite à l'arrivée ; la caméra la rejoint.
      body.copy(cam);
      const d = target.clone().sub(cam).normalize();
      eye.yaw = me.face = Math.atan2(-d.x, -d.z), eye.pitch = Math.asin(THREE.MathUtils.clamp(d.y, -1, 1)), me.speed = 0;
      if (behind) (me.back = 1), (me.room = 1), (eye.pitch = THREE.MathUtils.clamp(eye.pitch, -0.35, 0.2)), (cam = seat(new THREE.Vector3())), (target = aim(new THREE.Vector3()));
    }
    flight = { from: look, to: target, camFrom: camera.position.clone(), camTo: cam, t: calm.matches ? 1 : 0 };
    free = false;
    eye.goal = null;
  }
  function setFov(k) {
    const want = walking ? FOV.walk : FOV.orbit;
    if (Math.abs(camera.fov - want) < 0.05) return;
    camera.fov += (want - camera.fov) * k;
    camera.updateProjectionMatrix();
  }
  /** Passe à pied (caméra déjà posée par fly) ou revient à la vue d'en haut. */
  function setWalking(on) {
    if (walking === on) return;
    if (!on) controls.target.copy(camera.position).add(camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(6));
    walking = on;
    if (on) body.copy(camera.position), (me.back = behind ? 1 : 0);
    controls.enabled = !on;
    eye.goal = null;
    onWalk(on);
  }

  const amount = (name) => held.get(name) ?? 0;
  function ease(dt) {
    const k = 1 - Math.exp(-dt * 10);
    for (const name of new Set([...wanted, ...held.keys()])) {
      const v = amount(name) + ((wanted.has(name) ? 1 : 0) - amount(name)) * k;
      if (v < 0.01 && !wanted.has(name)) held.delete(name);
      else held.set(name, v);
    }
  }

  const f = new THREE.Vector3(), side = new THREE.Vector3(), step = new THREE.Vector3();
  function orbit(dt) {
    const dist = camera.position.distanceTo(controls.target);
    if (held.size) {
      free = true;
      f.subVectors(controls.target, camera.position).setY(0).normalize();
      side.crossVectors(f, up);
      const speed = THREE.MathUtils.clamp(dist * 0.85, 6, 110) * (fast ? 2 : 1) * dt;
      step.set(0, 0, 0).addScaledVector(f, (amount("up") - amount("down")) * speed).addScaledVector(side, (amount("right") + amount("sideRight") - amount("left") - amount("sideLeft")) * speed);
      controls.target.add(step);
      camera.position.add(step);
      const turn = amount("turnRight") - amount("turnLeft"), zoom = amount("out") - amount("in");
      if (turn || zoom) {
        f.subVectors(camera.position, controls.target).applyAxisAngle(up, turn * dt * 1.5);
        f.setLength(THREE.MathUtils.clamp(f.length() * Math.exp(zoom * dt * 1.6), controls.minDistance, controls.maxDistance));
        camera.position.copy(controls.target).add(f);
      }
    }
    if (free) {
      // On reste dans le monde, et la caméra descend en douceur quand on quitte la terrasse.
      const { x, z } = controls.target;
      step.set(THREE.MathUtils.clamp(x, limits.x0, limits.x1) - x, 0, THREE.MathUtils.clamp(z, limits.z0, limits.z1) - z);
      step.y = (floorAt(x, z) - controls.target.y) * (1 - Math.exp(-dt * 2.5));
      controls.target.add(step);
      camera.position.add(step);
    }
    controls.update();
  }

  function walk(dt, t) {
    const speed = (fast ? 13 : 6) * dt;
    eye.yaw += (amount("left") + amount("turnLeft") - amount("right") - amount("turnRight")) * dt * 1.7;
    f.set(-Math.sin(eye.yaw), 0, -Math.cos(eye.yaw));
    side.set(-f.z, 0, f.x);
    step.set(0, 0, 0).addScaledVector(f, (amount("up") + amount("in") - amount("down") - amount("out")) * speed).addScaledVector(side, (amount("sideRight") - amount("sideLeft")) * speed);
    if (step.lengthSq() > 1e-8) eye.goal = null;
    else if (eye.goal) {
      step.set(eye.goal.x - body.x, 0, eye.goal.z - body.z);
      const left = step.length();
      if (left < 0.15) eye.goal = eye.route.shift() ?? null;
      step.setLength(Math.min(left, speed * Math.min(1.6, 0.4 + left * 0.5)));
    }
    const { x, z } = body, at = stand(x + step.x, z + step.z, body.y - EYE);
    let went = 0;
    if (at) {
      const dx = at.x - x, dz = at.z - z;
      went = Math.hypot(dx, dz);
      if (went > dt * 0.4) me.face = Math.atan2(-dx, -dz); // le personnage regarde où il va
      body.x = at.x, body.z = at.z;
      eye.pace += went;
      body.y += (at.y + EYE - body.y) * (1 - Math.exp(-dt * 9));
    } else eye.goal = null;
    me.speed += (went / Math.max(dt, 1e-3) - me.speed) * (1 - Math.exp(-dt * 12));
    me.back += ((behind ? 1 : 0) - me.back) * (1 - Math.exp(-dt * 7));
    if (Math.abs(me.back - (behind ? 1 : 0)) < 0.004) me.back = behind ? 1 : 0;
    if (me.back) {
      // Un mur derrière soi : la caméra se rapproche vite, puis reprend doucement son recul.
      const k = clear(body, seat(spot, 1));
      me.room += (k - me.room) * (1 - Math.exp(-dt * (k < me.room ? 16 : 2.5)));
    }
    camera.position.copy(seat(spot));
    if (!me.back && !calm.matches) camera.position.y += Math.sin(eye.pace * 2.4) * 0.035 * Math.min(1, me.speed);
    camera.lookAt(aim(step));
  }
  const spot = new THREE.Vector3(), ahead = new THREE.Vector3();
  const forward = (pitch) => ahead.set(-Math.sin(eye.yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(eye.yaw) * Math.cos(pitch));
  /** Place de la caméra : aux yeux, ou en retrait et un peu au-dessus ; plus le mur est près, plus elle monte. */
  function seat(out, room = me.room) {
    out.copy(body);
    if (!me.back) return out;
    const d = BACK * me.back * room, { x, y, z } = forward(eye.pitch);
    out.x -= x * d + z * SHOULDER * me.back * room, out.z -= z * d - x * SHOULDER * me.back * room;
    out.y = Math.max(body.y - EYE + 0.35, body.y - y * d + 0.55 * me.back + (1 - room) * 0.75 * me.back);
    return out;
  }
  /** Point regardé : droit devant ; de derrière, un peu au-delà du personnage. */
  function aim(out) {
    if (!me.back) return out.copy(body).add(forward(eye.pitch)).setY(camera.position.y + Math.sin(eye.pitch));
    return out.copy(body).addScaledVector(forward(eye.pitch), 5);
  }

  const look = new THREE.Vector3();
  function tick(dt, t) {
    ease(dt);
    setFov(1 - Math.exp(-dt * 5));
    if (flight) {
      flight.t = Math.min(1, flight.t + dt * 1.15);
      const k = flight.t < 0.5 ? 4 * flight.t ** 3 : 1 - (-2 * flight.t + 2) ** 3 / 2;
      look.lerpVectors(flight.from, flight.to, k);
      camera.position.lerpVectors(flight.camFrom, flight.camTo, k);
      const done = flight.t >= 1;
      if (walking) camera.lookAt(look);
      else {
        controls.target.copy(look);
        controls.update();
      }
      if (done) flight = null;
      return;
    }
    if (walking) walk(dt, t);
    else orbit(dt);
  }

  // Regarder autour de soi, à pied.
  // Un seul doigt à la fois : le premier posé, ou celui qui reste quand on le lève.
  let drag = null;
  const grab = (e) => (drag = { id: e.pointerId, x: e.clientX, y: e.clientY });
  dom.addEventListener("pointerdown", (e) => {
    if (!walking || drag) return;
    grab(e);
    dom.setPointerCapture(e.pointerId);
  });
  dom.addEventListener("pointermove", (e) => {
    if (!walking || flight) return;
    if (!drag) return void (e.pointerType === "touch" && grab(e));
    if (e.pointerId !== drag.id) return;
    eye.yaw += (e.clientX - drag.x) * 0.0042;
    eye.pitch = THREE.MathUtils.clamp(eye.pitch + (e.clientY - drag.y) * 0.0034, -1.1, 1.1);
    grab(e);
  });
  for (const type of ["pointerup", "pointercancel"]) dom.addEventListener(type, (e) => e.pointerId === drag?.id && (drag = null));
  dom.addEventListener("wheel", (e) => {
    if (!walking) return;
    e.preventDefault();
    const k = -Math.sign(e.deltaY) * 2.2;
    const from = eye.goal ?? body;
    eye.goal = { x: from.x - Math.sin(eye.yaw) * k, z: from.z - Math.cos(eye.yaw) * k }, (eye.route = []);
  }, { passive: false });

  /** Bouton maintenu ou relâché. */
  function hold(action, on) {
    if (on) {
      if (!walking) moved(action);
      wanted.add(action);
    } else wanted.delete(action);
  }
  const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? "") || document.querySelector("dialog[open]") || !steers(where());
  let pressed = null; // dernier endroit cliqué : du texte ne prend pas le focus, mais son panneau défile quand même
  addEventListener("pointerdown", (e) => (pressed = e.target), { capture: true, passive: true });
  const where = () => (document.activeElement !== document.body ? document.activeElement : pressed?.isConnected && pressed.checkVisibility?.() ? pressed : null);
  addEventListener("keydown", (e) => {
    fast = e.shiftKey;
    const action = KEYS[e.code];
    if (!action || e.ctrlKey || e.metaKey || e.altKey || typing() || !dom.offsetParent) return;
    e.preventDefault();
    if (!e.repeat) hold(action, true);
  });
  addEventListener("keyup", (e) => {
    fast = e.shiftKey;
    if (KEYS[e.code]) hold(KEYS[e.code], false);
  });
  addEventListener("blur", () => wanted.clear());

  return {
    tick,
    fly,
    hold,
    setWalking,
    /** Tourne un peu : autour du point regardé, ou sur soi-même à pied (vidéo du mode photo). */
    turn(a) {
      if (walking) return void (eye.yaw += a);
      f.subVectors(camera.position, controls.target).applyAxisAngle(up, a);
      camera.position.copy(controls.target).add(f);
    },
    /** À pied : marcher en suivant ces points du sol. */
    goTo: (...way) => (eye.goal = way.shift(), eye.route = way),
    get walking() {
      return walking;
    },
    get flying() {
      return Boolean(flight);
    },
    /** Les yeux de la personne qui se promène (la caméra peut être derrière elle). */
    body,
    /** Son allure, vers où elle est tournée, et le recul de la caméra (0 à 1, fois la place disponible). */
    get me() {
      return { speed: flight ? 0 : me.speed, face: me.face, back: me.back * me.room };
    },
    get behind() {
      return behind;
    },
    set behind(on) {
      if (behind && !on && flight) (flight = null), (eye.goal = null);
      behind = on;
    },
    eye: EYE,
  };
}

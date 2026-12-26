// Déplacements dans le monde 3D.
//  - Vue d'en haut : glisser pour déplacer le sol, clic droit pour tourner, molette pour zoomer
//    là où pointe la souris, flèches ou ZQSD au clavier.
//  - À pied : à hauteur des yeux ; glisser pour regarder, flèches ou ZQSD pour marcher.
import * as THREE from "three";

const EYE = 1.9;
const FOV = { orbit: 40, walk: 62 };
/** Touches physiques : ZQSD sur un clavier français, WASD sur un clavier américain. */
const KEYS = {
  ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down", ArrowLeft: "left", ArrowRight: "right",
  KeyA: "sideLeft", KeyD: "sideRight", KeyQ: "turnLeft", KeyE: "turnRight",
  Equal: "in", NumpadAdd: "in", Minus: "out", NumpadSubtract: "out",
};
const up = new THREE.Vector3(0, 1, 0);

/**
 * floorAt(x, z) = hauteur du sol visé (étage ou rue) ; stand(x, z, y) = { x, y, z } où l'on peut
 * marcher depuis la hauteur y ; limits = { x0, x1, z0, z1 } du monde ; onMove(action) = l'utilisateur bouge.
 */
export function createNavigation({ dom, camera, controls, floorAt, stand, limits, onMove, onWalk }) {
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.ROTATE };
  controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
  controls.screenSpacePanning = false; // on glisse le sol, pas l'écran
  controls.zoomToCursor = true;
  controls.dampingFactor = 0.09;
  controls.minDistance = 4;
  controls.maxDistance = 420;

  let flight = null;
  let free = false; // l'utilisateur a pris la main : la caméra suit la hauteur du sol
  let walking = false;
  const eye = { yaw: 0, pitch: 0, goal: null, pace: 0 };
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
      step.set(eye.goal.x - camera.position.x, 0, eye.goal.z - camera.position.z);
      const left = step.length();
      if (left < 0.15) eye.goal = null;
      step.setLength(Math.min(left, speed * Math.min(1.6, 0.4 + left * 0.5)));
    }
    const before = camera.position.clone();
    const at = stand(before.x + step.x, before.z + step.z, before.y - EYE);
    if (at) {
      camera.position.x = at.x;
      camera.position.z = at.z;
      eye.pace += Math.hypot(at.x - before.x, at.z - before.z);
      const bob = calm.matches ? 0 : Math.sin(eye.pace * 2.4) * 0.035;
      camera.position.y += (at.y + EYE + bob - camera.position.y) * (1 - Math.exp(-dt * 9));
    } else eye.goal = null;
    lookAhead();
  }
  function lookAhead() {
    f.set(-Math.sin(eye.yaw) * Math.cos(eye.pitch), Math.sin(eye.pitch), -Math.cos(eye.yaw) * Math.cos(eye.pitch));
    camera.lookAt(step.copy(camera.position).add(f));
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
      if (walking) {
        camera.lookAt(look);
        if (done) {
          const d = look.sub(camera.position).normalize();
          eye.yaw = Math.atan2(-d.x, -d.z);
          eye.pitch = Math.asin(THREE.MathUtils.clamp(d.y, -1, 1));
        }
      } else {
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
  let drag = null;
  dom.addEventListener("pointerdown", (e) => {
    if (!walking) return;
    drag = { x: e.clientX, y: e.clientY };
    dom.setPointerCapture(e.pointerId);
  });
  dom.addEventListener("pointermove", (e) => {
    if (!walking || !drag || flight) return;
    eye.yaw += (e.clientX - drag.x) * 0.0042;
    eye.pitch = THREE.MathUtils.clamp(eye.pitch + (e.clientY - drag.y) * 0.0034, -1.1, 1.1);
    drag = { x: e.clientX, y: e.clientY };
  });
  for (const type of ["pointerup", "pointercancel"]) dom.addEventListener(type, () => (drag = null));
  dom.addEventListener("wheel", (e) => {
    if (!walking) return;
    e.preventDefault();
    const k = -Math.sign(e.deltaY) * 2.2;
    const from = eye.goal ?? camera.position;
    eye.goal = { x: from.x - Math.sin(eye.yaw) * k, z: from.z - Math.cos(eye.yaw) * k };
  }, { passive: false });

  /** Bouton maintenu ou relâché. */
  function hold(action, on) {
    if (on) {
      if (!walking) moved(action);
      wanted.add(action);
    } else wanted.delete(action);
  }
  const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? "") || document.querySelector("dialog[open]");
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
    /** À pied : marcher jusqu'à ce point du sol. */
    goTo: (p) => (eye.goal = { x: p.x, z: p.z }),
    get walking() {
      return walking;
    },
    get flying() {
      return Boolean(flight);
    },
    eye: EYE,
  };
}

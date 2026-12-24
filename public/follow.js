// Suivre un agent : la caméra l'accompagne (on peut toujours tourner et zoomer), ou regarde par ses yeux.
import * as THREE from "three";

const UP = new THREE.Vector3(0, 1, 0);
const EYE_FOV = 68;

/** of(id) = personnage ; onChange(state) : { id, eyes } ou null. */
export function createFollow({ camera, controls, nav, of, onChange }) {
  let on = null; // { id, eyes }
  const at = new THREE.Vector3(), eye = new THREE.Vector3(), look = new THREE.Vector3(), last = new THREE.Vector3();
  const facing = new THREE.Quaternion(), m = new THREE.Matrix4();
  let fresh = true;

  function start(id, eyes = false) {
    const av = of(id);
    if (!av?.spot) return false;
    const same = on?.id === id;
    if (on?.eyes && !eyes) back(av);
    else if (!eyes && !same) back(av);
    on = { id, eyes };
    fresh = true;
    hands();
    onChange({ ...on });
    return true;
  }
  /** Pendant le suivi, glisser tourne autour de l'agent ; par ses yeux, la souris ne commande plus rien. */
  function hands() {
    controls.enabled = !nav.walking && !on?.eyes;
    controls.mouseButtons.LEFT = on ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN;
    controls.touches.ONE = on ? THREE.TOUCH.ROTATE : THREE.TOUCH.PAN;
    controls.zoomToCursor = !on;
  }
  /** Se place devant l'agent, de trois quarts et un peu au-dessus. */
  function back(av) {
    nav.setWalking(false);
    const yaw = av.g.rotation.y, p = av.g.position;
    const off = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)).multiplyScalar(4.6).applyAxisAngle(UP, 0.7);
    if (off.z < 0) off.z *= -0.6; // jamais derrière les murs du fond
    nav.fly(new THREE.Vector3(p.x, p.y + 1.1, p.z), new THREE.Vector3(p.x + off.x, p.y + 5.2, p.z + off.z + 3));
  }
  /** still = la caméra part déjà ailleurs : on ne la ramène pas devant l'agent. */
  function stop(still = false) {
    if (!on) return;
    const av = of(on.id), was = on;
    on = null;
    hands();
    if (was.eyes && av?.spot && !still) back(av);
    onChange(null);
  }

  /** À appeler à chaque image, à la place de nav.tick quand on voit par ses yeux. Renvoie true dans ce cas. */
  function tick(dt) {
    if (!on) return false;
    const av = of(on.id);
    if (!av?.spot) return stop(), false;
    at.copy(av.g.position);
    if (!on.eyes) {
      if (nav.flying) return last.copy(at), (fresh = false), false;
      if (fresh) last.copy(at), (fresh = false);
      // On avance avec lui, et le regard revient doucement sur lui.
      look.subVectors(at, last);
      last.copy(at);
      look.x += (at.x - controls.target.x - look.x) * (1 - Math.exp(-dt * 3));
      look.z += (at.z - controls.target.z - look.z) * (1 - Math.exp(-dt * 3));
      look.y = (at.y + 1.1 - controls.target.y) * (1 - Math.exp(-dt * 3));
      controls.target.add(look);
      camera.position.add(look);
      return false;
    }
    // Au centre de la tête : le plan proche de la caméra efface le visage, mais laisse voir les mains.
    av.neck.updateWorldMatrix(true, false);
    eye.set(0, 0.34, -0.12).applyMatrix4(av.neck.matrixWorld);
    look.set(0, 0.29, -3).applyMatrix4(av.neck.matrixWorld);
    facing.setFromRotationMatrix(m.extractRotation(av.neck.matrixWorld)); // le visage regarde vers -z, comme la caméra
    const k = fresh ? 1 : 1 - Math.exp(-dt * 10), kr = fresh ? 1 : 1 - Math.exp(-dt * 6);
    camera.position.lerp(eye, k);
    camera.quaternion.slerp(facing, kr);
    controls.target.copy(look);
    if (Math.abs(camera.fov - EYE_FOV) > 0.05) {
      camera.fov += (EYE_FOV - camera.fov) * (1 - Math.exp(-dt * 5));
      camera.updateProjectionMatrix();
    }
    fresh = false;
    return true;
  }

  return {
    start, stop, tick,
    get state() {
      return on && { ...on };
    },
  };
}

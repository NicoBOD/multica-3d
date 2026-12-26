// Le service du thé : une théière tenue haut dans la main droite, un verre dans la gauche et le filet
// de thé entre les deux.
import * as THREE from "three";
import { at, lazy, mat, mesh } from "./muslim.js";

const silver = lazy(() => mat(0xd7dadd, { metalness: 0.8, roughness: 0.25 }));
const tea = lazy(() => mat(0xb8741f, { emissive: 0x5a3408, emissiveIntensity: 0.4, roughness: 0.2 }));
const pot = lazy(() => {
  const g = new THREE.Group();
  const body = at(mesh(new THREE.SphereGeometry(0.105, 16, 12), silver()), -0.17, 0, 0);
  body.scale.y = 1.1;
  const spout = at(mesh(new THREE.CylinderGeometry(0.013, 0.028, 0.2, 8), silver()), -0.31, 0.03, 0);
  spout.rotation.z = 0.9;
  const handle = at(mesh(new THREE.TorusGeometry(0.075, 0.014, 6, 14, Math.PI), silver()), -0.07, 0, 0);
  handle.rotation.z = -Math.PI / 2;
  g.add(body, spout, handle, at(mesh(new THREE.ConeGeometry(0.066, 0.11, 12), silver()), -0.17, 0.15, 0));
  return g;
});
const cup = lazy(() => new THREE.CylinderGeometry(0.042, 0.033, 0.11, 10)), rim = lazy(() => new THREE.CylinderGeometry(0.044, 0.042, 0.012, 10)), pour = lazy(() => new THREE.CylinderGeometry(0.008, 0.006, 1, 6)); // les mêmes formes pour tous
const TIP = new THREE.Vector3(-0.39, 0.095, 0);
const UP = new THREE.Vector3(0, 1, 0);

/** Créé au premier service. show(p) suit la position p (voir poses.js) : p.tea = présence, p.pour = le thé coule. */
export function teaSet(av) {
  const g = new THREE.Group(), jug = pot().clone();
  const glass = new THREE.Group(), stream = mesh(pour(), tea(), false);
  glass.add(mesh(cup(), tea()), at(mesh(rim(), mat(0xd9a93f), false), 0, 0.055, 0));
  g.add(jug, glass, stream);
  av.torso.add(g);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3();
  return {
    show(p) {
      g.visible = p.tea > 0.02;
      if (!g.visible) return;
      const k = Math.max(0.001, p.tea);
      jug.position.set(p.rx, p.ry + 0.02, p.rz);
      jug.rotation.z = 0.12 + p.pour * 0.5;
      jug.scale.setScalar(k);
      glass.position.set(p.lx, p.ly + 0.1, p.lz);
      glass.scale.setScalar(k);
      stream.visible = p.pour > 0.6 && k > 0.9;
      if (!stream.visible) return;
      a.copy(TIP).applyEuler(jug.rotation).add(jug.position);
      b.copy(glass.position).y += 0.03;
      stream.position.copy(a).add(b).multiplyScalar(0.5);
      stream.scale.y = d.copy(a).sub(b).length();
      stream.quaternion.setFromUnitVectors(UP, d.normalize());
    },
  };
}

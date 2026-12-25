// Le sol de la ville, de la baie jusqu'à l'avenue : terre et herbe mêlées, avec du grain de près.
import * as THREE from "three";
import { fbm, grain, noise } from "./noise.js";

const X = 310, Z0 = -177.5, Z1 = 38.9, LOOKS = {
  islam: { a: 0xb99566, b: 0xa98153, grass: 0x8c9558, much: 0.42 },
  rio: { a: 0x8dab60, b: 0x7a9c52, grass: 0x5f8d45, much: 0.6 },
};

/** Part d'herbe en un point, de 0 à 1. */
export const grassAt = (name, x, z) => {
  const { much } = LOOKS[name];
  return z > 34.6 || z < Z0 + 2 || Math.abs(x) > X - 2 ? 0 : THREE.MathUtils.smoothstep(fbm(x * 0.022, z * 0.022, 4, 14), 0.72 - much * 0.42, 0.9 - much * 0.42);
};

export function createLand() {
  const COLS = 155, ROWS = 56, n = (COLS + 1) * (ROWS + 1), geo = new THREE.PlaneGeometry(X * 2, Z1 - Z0, COLS, ROWS).rotateX(-Math.PI / 2).translate(0, 0, (Z0 + Z1) / 2), at = geo.attributes.position, looks = {};
  // Le bord descend en pente vers l'eau au lieu de tomber à pic.
  for (let i = 0; i < n; i++) {
    const x = at.getX(i), z = at.getZ(i), edge = Math.min(X - Math.abs(x), z - Z0);
    if (edge < 1.5) at.setY(i, -2.6), at.setX(i, x + Math.sign(x) * (X - Math.abs(x) < 1.5 ? 5 : 0)), at.setZ(i, z - (z - Z0 < 1.5 ? 5 : 0));
  }
  geo.computeVertexNormals();
  const paint = (name) => {
    const { a, b, grass } = LOOKS[name], col = new Float32Array(n * 3), c = new THREE.Color(), ca = new THREE.Color(a), cb = new THREE.Color(b), g = new THREE.Color(grass);
    for (let i = 0; i < n; i++) {
      const x = at.getX(i), z = at.getZ(i);
      c.copy(ca).lerp(cb, noise(x * 0.06, z * 0.06, 5)).lerp(g, grassAt(name, x, Math.min(z, 34)) * 0.9);
      c.toArray(col, i * 3);
    }
    return new THREE.BufferAttribute(col, 3);
  };
  const mesh = new THREE.Mesh(geo, grain(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), 1.5));
  mesh.receiveShadow = true;
  return {
    mesh,
    material: mesh.material,
    setWorld: (name) => geo.setAttribute("color", (looks[name] ??= paint(name))),
  };
}

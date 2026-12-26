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

/** Neige au sol : des plaques irrégulières (drift), plus larges quand amount monte ; line = où leur bord passe. */
const drift = (x, z) => (z > 34 ? 0 : fbm(x * 0.034, z * 0.034, 3, 77)), line = (amount) => (amount <= 0 ? 9 : 0.75 - amount * 0.2);
export const snowAt = (x, z, amount) => THREE.MathUtils.smoothstep(drift(x, z), line(amount), line(amount) + 0.1);
/** Le bord des plaques est calculé pour chaque point de l'image : le quadrillage du sol ne se voit pas. */
function snowy(material, edge) {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.onBeforeCompile = (s, renderer) => {
    before.call(material, s, renderer), (s.uniforms.snowLine = edge);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float aDrift; varying float vDrift;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvDrift = aDrift;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vDrift; uniform float snowLine;")
      .replace("#include <roughnessmap_fragment>", `{ // Une neige fine : le bord s'effiloche dans l'herbe au lieu de se découper.
        float deep = vDrift + (grainA.g - 0.5) * 0.10 + (grainB.g - 0.5) * 0.09 * grainNear + (grainB.b - 0.5) * 0.05 * grainNear, soft = fwidth(deep);
        float lies = smoothstep(snowLine - 0.03 - soft, snowLine + 0.11 + soft, deep);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.80, 0.88) * diffuse, lies * (0.6 + 0.25 * grainA.r)); }
        #include <roughnessmap_fragment>`);
  };
  material.customProgramCacheKey = () => `neige${key}`;
  return material;
}

export function createLand() {
  const COLS = 155, ROWS = 56, n = (COLS + 1) * (ROWS + 1), geo = new THREE.PlaneGeometry(X * 2, Z1 - Z0, COLS, ROWS).rotateX(-Math.PI / 2).translate(0, 0, (Z0 + Z1) / 2), at = geo.attributes.position, looks = {};
  // Le bord descend en pente vers l'eau au lieu de tomber à pic.
  for (let i = 0; i < n; i++) {
    const x = at.getX(i), z = at.getZ(i), edge = Math.min(X - Math.abs(x), z - Z0);
    if (edge < 1.5) at.setY(i, -2.6), at.setX(i, x + Math.sign(x) * (X - Math.abs(x) < 1.5 ? 5 : 0)), at.setZ(i, z - (z - Z0 < 1.5 ? 5 : 0));
  }
  geo.computeVertexNormals();
  geo.setAttribute("aDrift", new THREE.BufferAttribute(Float32Array.from({ length: n }, (_, i) => drift(at.getX(i), at.getZ(i))), 1));
  const paint = (name, dry) => {
    const straw = new THREE.Color(0xb59a5a), { a, b, grass } = LOOKS[name], col = new Float32Array(n * 3), c = new THREE.Color(), ca = new THREE.Color(a), cb = new THREE.Color(b), g = new THREE.Color(grass);
    for (let i = 0; i < n; i++) {
      const x = at.getX(i), z = at.getZ(i);
      c.copy(ca).lerp(cb, noise(x * 0.06, z * 0.06, 5)).lerp(g, grassAt(name, x, Math.min(z, 34)) * 0.9);
      c.lerp(straw, dry * 0.4 * noise(x * 0.05, z * 0.05, 31));
      c.toArray(col, i * 3);
    }
    return new THREE.BufferAttribute(col, 3);
  };
  const edge = { value: 9 }, mesh = new THREE.Mesh(geo, snowy(grain(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), 1.5), edge));
  mesh.receiveShadow = true;
  return {
    mesh,
    material: mesh.material,
    /** Le sol d'un monde ; snow = neige par plaques, dry = herbe jaunie, de 0 à 1 (voir season.js). */
    dress: (name, snow = 0, dry = 0) => ((edge.value = line(snow)), geo.setAttribute("color", (looks[`${name}|${dry}`] ??= paint(name, dry)))),
  };
}

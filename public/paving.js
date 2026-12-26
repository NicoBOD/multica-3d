// Dallages : des dalles et leurs joints calculés pour chaque point de l'image. Pas d'image à charger ni de forme
// en plus, le dessin est net de près et s'efface tout seul de loin, là où il scintillerait.
import * as THREE from "three";
import { grain } from "./noise.js";

/**
 * Pose un dallage sur les faces horizontales d'une matière déjà passée par grain().
 * w × d = une dalle, en mètres (x, z) ; joint = largeur du joint ; bond = décalage d'un rang à l'autre (0 à 0,5) ;
 * line = clarté du joint (moins de 1 : sombre) ; mix = écart de ton entre dalles ; shift = départ du motif [x, z].
 */
export function slabs(material, { w = 1, d = 1, joint = 0.03, bond = 0, line = 0.68, mix = 0.13, shift = [0, 0] } = {}) {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey(), n = (v) => Number(v).toFixed(3);
  material.onBeforeCompile = (s, renderer) => {
    before.call(material, s, renderer);
    s.fragmentShader = s.fragmentShader.replace("#include <roughnessmap_fragment>", `if (grainW.y > 0.6) {
        vec2 size = vec2(${n(w)}, ${n(d)}), p = (vGrain.xz + vec2(${n(shift[0])}, ${n(shift[1])})) / size, wide = max(fwidth(vGrain.x), fwidth(vGrain.z)) / size;
        p.x += ${n(bond)} * mod(floor(p.y), 2.0);
        vec2 cell = floor(p), f = fract(p), near = min(f, 1.0 - f), half_ = vec2(${n(joint / 2)}) / size;
        // Un joint plus fin qu'un point de l'image garde sa part de couleur, pas plus.
        vec2 cut = (1.0 - smoothstep(half_, half_ + wide, near)) * min(vec2(1.0), half_ * 2.0 / max(wide, vec2(1e-5)) + 0.25);
        float seen = 1.0 - smoothstep(0.25, 0.9, max(wide.x, wide.y)), tone = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
        diffuseColor.rgb *= mix(1.0, (1.0 + (tone - 0.5) * ${n(mix)}) * mix(1.0, ${n(line)}, max(cut.x, cut.y)), seen);
      }
      #include <roughnessmap_fragment>`);
  };
  material.customProgramCacheKey = () => `dalles${[w, d, joint, bond, line, mix, ...shift]}${key}`;
  return material;
}

/** Matière de pierre dallée, prête à poser. */
export const paved = (color, layout, rough = 1) => slabs(grain(new THREE.MeshStandardMaterial({ color, roughness: 0.92 }), rough), layout);

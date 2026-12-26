// Objets identiques qui vivent chacun leur vie (lits, anneaux sous les agents) : dessinés en un seul
// passage. Les originaux restent dans la scène, sur le calque que la caméra ne voit pas : on continue
// de les déplacer, de les colorer et de cliquer dessus comme avant.
import * as THREE from "three";
import { HIDDEN_LAYER } from "./batch.js";
import { roomLight } from "./roomlight.js";

const m4 = new THREE.Matrix4();
/** parent = groupe où dessiner ; fade = chaque exemplaire a sa propre transparence. */
export function createGang(parent, { fade = false } = {}) {
  let lot = null, alpha = null, n = 0, moved = false, tinted = false, faded = false;

  function room(src, size) {
    const old = lot, material = src.material.clone();
    material.color.set(0xffffff), (material.opacity = 1);
    if (material.userData.room) (material.userData.room = false), roomLight(material); // une copie perd sa lumière
    lot = new THREE.InstancedMesh(src.geometry, material, size);
    lot.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(size * 3), 3);
    lot.castShadow = src.castShadow, lot.receiveShadow = src.receiveShadow, lot.renderOrder = src.renderOrder;
    lot.raycast = () => {}; // on clique sur les originaux
    if (fade) {
      lot.geometry = src.geometry.clone();
      lot.geometry.setAttribute("aFade", (alpha = new THREE.InstancedBufferAttribute(new Float32Array(size), 1)));
      material.onBeforeCompile = (s) => {
        s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float aFade; varying float vFade;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvFade = aFade;");
        s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vFade;").replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.a *= vFade;");
      };
      material.customProgramCacheKey = () => "groupe-fondu";
    }
    if (old) {
      // Plus de place : on reprend ce qui est déjà rempli.
      lot.instanceMatrix.array.set(old.instanceMatrix.array), lot.instanceColor.array.set(old.instanceColor.array);
      if (fade) alpha.array.set(old.geometry.attributes.aFade.array), old.geometry.dispose();
      old.removeFromParent(), old.dispose(), old.material.dispose();
    }
    parent.add(lot);
    lot.matrixWorld.copy(parent.matrixWorld); // dessiné dès cette image, avant le prochain parcours de la scène
  }
  /** Vrai si l'objet et tous ses parents, jusqu'au groupe, sont affichés. Remplit m4. */
  function placed(src) {
    if (!src.visible) return false;
    m4.copy(src.matrix);
    for (let p = src.parent; p && p !== parent; p = p.parent) {
      if (!p.visible) return false;
      m4.premultiply(p.matrix);
    }
    return true;
  }
  return {
    begin() {
      n = 0, moved = tinted = faded = false;
    },
    /** Ajoute un objet à dessiner ; tous ont la même forme et la même matière, à la couleur près. */
    put(src) {
      if (src.layers.isEnabled(0)) src.layers.set(HIDDEN_LAYER);
      if (!placed(src)) return;
      if (!lot || n >= lot.instanceMatrix.count) room(src, Math.max(8, n * 2));
      const a = lot.instanceMatrix.array, c = lot.instanceColor.array, e = m4.elements, { color: k, opacity } = src.material, i = n * 16, j = n * 3;
      for (let x = 0; x < 16; x++) if (Math.abs(a[i + x] - e[x]) > 1e-6) (a[i + x] = e[x]), (moved = true);
      if (c[j] !== Math.fround(k.r) || c[j + 1] !== Math.fround(k.g) || c[j + 2] !== Math.fround(k.b)) (c[j] = k.r), (c[j + 1] = k.g), (c[j + 2] = k.b), (tinted = true);
      if (fade && alpha.array[n] !== Math.fround(opacity)) (alpha.array[n] = opacity), (faded = true);
      n++;
    },
    end() {
      if (!lot) return;
      lot.count = n;
      lot.visible = n > 0;
      if (moved) lot.instanceMatrix.needsUpdate = true;
      if (tinted) lot.instanceColor.needsUpdate = true;
      if (faded) alpha.needsUpdate = true;
    },
  };
}

/** Plusieurs objets composés des mêmes morceaux (neuf lits…) : un passage par morceau. */
export function createTwins(parent, roots) {
  const rows = [];
  for (const root of roots) {
    let i = 0;
    root.traverse((o) => o.isMesh && o.layers.isEnabled(0) && (rows[i++] ??= []).push(o));
  }
  const gangs = rows.map(() => createGang(parent));
  return () => rows.forEach((row, i) => (gangs[i].begin(), row.forEach(gangs[i].put), gangs[i].end()));
}

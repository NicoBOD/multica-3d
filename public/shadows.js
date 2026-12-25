// Ombres en deux temps. Celles des murs, des arbres et des montagnes sont dessinées une fois et gardées ;
// à chaque image, on les recopie et on n'y ajoute que ce qui bouge (agents, passants, animaux…).
import * as THREE from "three";
import { MOVING, STILL } from "./world.js";

/** sun = lumière à ombres ; world = voir world.js. */
export function createShadows(renderer, sun, world) {
  const map = renderer.shadowMap, draw = map.render, eye = new THREE.Camera(), { state, properties } = renderer, gl = renderer.getContext();
  let keep = null; // les ombres immobiles, prêtes à recopier
  let due = false, key = "", kept = null, before = null;
  map.autoUpdate = false;

  /** Carte d'ombres. Sa profondeur ne sert qu'à trier : 16 bits suffisent, pour deux fois moins de mémoire. */
  const sheet = (size) => new THREE.WebGLRenderTarget(size, size, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: new THREE.DepthTexture(size, size, THREE.UnsignedShortType) });
  const copy = (from, to) => {
    const size = from.width, buffer = (t) => properties.get(t).__webglFramebuffer;
    state.bindFramebuffer(gl.READ_FRAMEBUFFER, buffer(from));
    state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, buffer(to));
    gl.blitFramebuffer(0, 0, size, size, 0, 0, size, size, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
  };
  /** Dessine les ombres des calques demandés ; over = au lieu d'effacer d'abord. */
  function pass(lights, scene, layers, over) {
    eye.layers.mask = layers.reduce((m, l) => m | (1 << l), 0);
    const clear = renderer.clear;
    if (over) renderer.clear = over;
    map.needsUpdate = true;
    try {
      draw.call(map, lights, scene, eye);
    } finally {
      renderer.clear = clear;
    }
  }
  // three appelle render() au début de chaque image : c'est là qu'on prend la main.
  map.render = (lights, scene) => {
    if (!due) return;
    due = false;
    const shadow = sun.shadow;
    shadow.map ??= sheet(shadow.mapSize.x);
    if (key !== kept && key !== before) {
      // La caméra ou le soleil bouge : tout est redessiné d'un coup, rien n'est gardé.
      before = key, kept = null;
      return pass(lights, scene, [STILL, MOVING]);
    }
    if (key !== kept) {
      pass(lights, scene, [STILL]);
      if (keep?.width !== shadow.map.width) {
        keep?.dispose();
        keep = sheet(shadow.map.width);
        renderer.initRenderTarget(keep);
      }
      copy(shadow.map, keep);
      before = kept = key;
    }
    pass(lights, scene, [MOVING], () => copy(keep, shadow.map));
  };

  return {
    /** À appeler avant de dessiner la scène. aim = ce qui change quand la zone éclairée se déplace. */
    refresh(aim) {
      key = `${aim}|${world.stamp}`;
      due = true;
    },
    forget() {
      keep?.dispose();
      keep = null, kept = before = null;
    },
  };
}

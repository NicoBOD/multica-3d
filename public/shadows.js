// Ombres en deux temps. Celles des murs, des arbres et des montagnes sont dessinées une fois et gardées ;
// à chaque image, on les recopie et on n'y ajoute que ce qui bouge (agents, passants, animaux…).
import * as THREE from "three";
import { MOVING, STILL } from "./world.js";

// Une ombre n'a besoin que d'une profondeur. three la range dans une image en couleurs, à côté d'une vraie
// carte de profondeur ; ici on lit directement cette dernière, et l'image n'existe plus : trois fois
// moins de mémoire (2 octets par point au lieu de 6, pour chacune des deux cartes).
const CHUNK = "shadowmap_pars_fragment", PACKED = "unpackRGBAToDepth( texture2D( depths, uv ) )";
const direct = THREE.ShaderChunk[CHUNK].includes(PACKED);
if (direct) THREE.ShaderChunk[CHUNK] = THREE.ShaderChunk[CHUNK].replace(PACKED, "texture2D( depths, uv ).r");

// Une face tournée à l'opposé du soleil n'en reçoit rien, ombre ou pas : inutile d'y lire dix-sept fois la
// carte d'ombres. L'image est la même.
const LIGHTS = "lights_fragment_begin", READ = "directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap";
export const facing = THREE.ShaderChunk[LIGHTS].includes(READ);
if (facing) THREE.ShaderChunk[LIGHTS] = THREE.ShaderChunk[LIGHTS].replace(READ, READ.replace("receiveShadow )", "receiveShadow && dot( geometryNormal, directLight.direction ) > 0.0 )"));

/** sun = lumière à ombres ; world = voir world.js. */
export function createShadows(renderer, sun, world) {
  const map = renderer.shadowMap, draw = map.render, eye = new THREE.Camera(), { state, properties } = renderer, gl = renderer.getContext();
  let keep = null; // les ombres immobiles, prêtes à recopier
  let due = false, key = "", kept = null, before = null;
  map.autoUpdate = false;

  const inside = (target) => properties.get(target);
  /** Carte d'ombres : une profondeur sur 16 bits (un centimètre près), sans image à côté. */
  function sheet(size) {
    const near = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }, depth = new THREE.DepthTexture(size, size, THREE.UnsignedShortType);
    if (!direct) return new THREE.WebGLRenderTarget(size, size, { ...near, depthTexture: depth }); // autre version de three : comme avant
    const target = new THREE.WebGLRenderTarget(size, size, { ...near, format: THREE.RedFormat, depthTexture: depth });
    renderer.initRenderTarget(target);
    const image = inside(target.texture);
    state.bindFramebuffer(gl.FRAMEBUFFER, inside(target).__webglFramebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
    gl.deleteTexture(image.__webglTexture);
    Object.defineProperty(target, "texture", { value: depth }); // ce que les matières liront
    return target;
  }
  const copy = (from, to) => {
    const size = from.width;
    state.bindFramebuffer(gl.READ_FRAMEBUFFER, inside(from).__webglFramebuffer);
    state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, inside(to).__webglFramebuffer);
    gl.blitFramebuffer(0, 0, size, size, 0, 0, size, size, direct ? gl.DEPTH_BUFFER_BIT : gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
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

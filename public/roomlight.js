// Lumière propre à chaque pièce, sans aucune vraie lampe : une petite image du plan de l'étage dit où
// tombe le soleil des baies et où brille une lampe. Chaque matière du bureau la lit à sa place dans le
// monde : sols, meubles et personnages sont donc éclairés ensemble, pour une lecture d'image par point.
//
// Canaux de l'image : rouge = lampes du soir, vert = soleil des baies, bleu = « sous un toit ».
import * as THREE from "three";

const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
blank.needsUpdate = true;
/** Partagés par toutes les matières. */
const U = {
  tRoom: { value: blank },
  roomRect: { value: new THREE.Vector4(0, 0, 1, 1) }, // x0, z0, 1 / largeur, 1 / profondeur
  roomDir: { value: new THREE.Vector3(0, 0, -99) }, // glissement du soleil par mètre de hauteur, et hauteur du sol
  roomSun: { value: new THREE.Vector3() },
  roomLamp: { value: new THREE.Vector3() },
  roomShade: { value: 0 }, // part de lumière retirée là où ni soleil ni lampe n'arrive
};
const TALL = 5.4; // au-delà, on est au-dessus des murs

/** Ajoute la lumière de la pièce à une matière. Sans effet hors des bâtiments, ni en qualité légère. */
export function roomLight(material) {
  if (!material.isMeshStandardMaterial || material.userData.room || material.transparent) return material;
  material.userData.room = true;
  const before = Object.hasOwn(material, "onBeforeCompile") ? material.onBeforeCompile : null;
  const key = Object.hasOwn(material, "customProgramCacheKey") ? material.customProgramCacheKey.call(material) : before ? before.toString() : "";
  material.onBeforeCompile = (shader, renderer) => {
    before?.call(material, shader, renderer);
    Object.assign(shader.uniforms, U);
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>
      uniform sampler2D tRoom; uniform vec4 roomRect; uniform vec3 roomDir, roomSun, roomLamp; uniform float roomShade;`)
      .replace("#include <opaque_fragment>", `
        if (roomShade > 0.0) {
          vec3 roomP = cameraPosition - vViewPosition * mat3(viewMatrix); float roomY = roomP.y - roomDir.z;
          if (roomY > -0.4 && roomY < ${TALL.toFixed(1)}) {
            vec2 roomUv = (roomP.xz - roomRect.xy) * roomRect.zw;
            vec4 room = texture2D(tRoom, roomUv); float ray = texture2D(tRoom, roomUv - roomDir.xy * max(roomY, 0.0) * roomRect.zw).g * room.b;
            float top = 0.62 + 0.38 * dot(normal, viewMatrix[1].xyz), low = 1.0 - smoothstep(${(TALL - 1.6).toFixed(1)}, ${TALL.toFixed(1)}, roomY);
            float glow = room.r * (1.35 - room.r * 0.35) * low;
            vec3 lit = outgoingLight - totalEmissiveRadiance;
            outgoingLight = totalEmissiveRadiance + lit * (1.0 - roomShade * room.b * low * (1.0 - max(ray, glow * 0.7)))
              + diffuseColor.rgb * (roomLamp * glow * top + roomSun * ray * low * (0.45 + 0.55 * top));
          }
        }
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => `room${key}`;
  return material;
}

/** Ombre au sol d'une baie : quatre coins [x, z], du bas de la vitre au haut. wall = { x, z, dx, dz } (début et sens du mur). */
export function patchOf(wall, from, to, low, high, slip) {
  const p = (s, h) => [wall.x + wall.dx * s - slip.x * h, wall.z + wall.dz * s - slip.z * h];
  return [p(from, low), p(to, low), p(to, high), p(from, high)];
}
/**
 * Force de chaque effet selon l'heure. y = hauteur du soleil (0 à 1), sun = sa force (0 à 1, 0 la nuit ou
 * sous les nuages), city = 0 le jour, 1 la nuit.
 */
export function moodAt(y, sun, city) {
  const low = 1 - THREE.MathUtils.smoothstep(y, 0.25, 0.85); // soleil bas : de longues taches chaudes
  return { sun: sun * (0.22 + low * 0.75), lamp: city * 1.05, shade: Math.min(0.5, 0.1 + sun * low * 0.2 + city * 0.4) };
}

const PER = 8; // points par mètre
export function createRoomLight() {
  const canvas = document.createElement("canvas"), tex = new THREE.CanvasTexture(canvas), pools = new Map();
  tex.generateMipmaps = false, tex.minFilter = THREE.LinearFilter;
  let frames = [], fixed = [], box = null, dirty = false, level = 0, seen = "", mood = { sun: 0, lamp: 0, shade: 0 };
  const slip = { x: 0, z: 0 };

  function resize() {
    const w = box.x1 - box.x0, d = box.z1 - box.z0, k = Math.min(PER, 1536 / Math.max(w, d));
    canvas.width = Math.ceil(w * k), canvas.height = Math.ceil(d * k);
    tex.dispose(); // la taille a changé
    U.roomRect.value.set(box.x0, box.z0, 1 / w, 1 / d);
  }
  function paint() {
    dirty = false;
    const x = canvas.getContext("2d"), { width: w, height: h } = canvas, k = w / (box.x1 - box.x0);
    x.setTransform(1, 0, 0, 1, 0, 0), (x.globalCompositeOperation = "source-over"), (x.fillStyle = "#000"), x.fillRect(0, 0, w, h);
    // L'image est lue de bas en haut (flipY) : on dessine donc le plan à l'envers.
    x.setTransform(k, 0, 0, -k, -box.x0 * k, h + box.z0 * k), (x.globalCompositeOperation = "lighter");
    x.fillStyle = "#00f";
    for (const f of frames) x.fillRect(f.x0, f.z0, f.x1 - f.x0, f.z1 - f.z0);
    if (mood.sun > 0.02) for (const f of frames) {
      x.save(), x.beginPath(), x.rect(f.x0, f.z0, f.x1 - f.x0, f.z1 - f.z0), x.clip();
      // Un peu de flou au bord des taches : trois passages légèrement décalés.
      x.fillStyle = "rgb(0,85,0)";
      for (const spread of [0.9, 1, 1.1]) for (const wall of f.walls) {
        if (wall.nx * slip.x + wall.nz * slip.z <= 0.02) continue; // le soleil est de l'autre côté
        const n = Math.max(1, Math.round(wall.len / f.bay)), step = wall.len / n;
        x.beginPath();
        for (let i = 0; i < n; i++) {
          const pts = patchOf(wall, i * step + f.gap * spread, (i + 1) * step - f.gap * spread, f.low * spread, f.high * (2 - spread), slip);
          pts.forEach(([a, b], j) => x[j ? "lineTo" : "moveTo"](a, b)), x.closePath();
        }
        x.fill("nonzero");
      }
      x.restore();
    }
    if (mood.lamp > 0.02) for (const p of [...fixed, ...pools.values()]) {
      if (p.a < 0.02) continue;
      const g = x.createRadialGradient(p.x, p.z, 0, p.x, p.z, p.r);
      for (const [at, v] of [[0, 1], [0.25, 0.86], [0.5, 0.5], [0.75, 0.16], [1, 0]]) g.addColorStop(at, `rgba(255,0,0,${(v * p.a).toFixed(3)})`);
      x.fillStyle = g;
      x.fillRect(p.x - p.r, p.z - p.r, p.r * 2, p.r * 2);
    }
    tex.needsUpdate = true;
  }

  return {
    /**
     * Étages à éclairer : [{ x0, x1, z0, z1, y, bay, gap, low, high, lamps }] ; bay = largeur d'une baie, gap = demi
     * montant, low et high = bas et haut des vitres ; lamps = [{ x, z, r, a }] allumées tous les soirs.
     */
    setFloors(list) {
      frames = list.map((f) => ({
        ...f,
        walls: [
          { x: f.x0, z: f.z0, dx: 1, dz: 0, nx: 0, nz: -1, len: f.x1 - f.x0 }, { x: f.x0, z: f.z1, dx: 1, dz: 0, nx: 0, nz: 1, len: f.x1 - f.x0 },
          { x: f.x0, z: f.z0, dx: 0, dz: 1, nx: -1, nz: 0, len: f.z1 - f.z0 }, { x: f.x1, z: f.z0, dx: 0, dz: 1, nx: 1, nz: 0, len: f.z1 - f.z0 },
        ],
      }));
      fixed = list.flatMap((f) => f.lamps ?? []);
      if (!list.length) return void (box = null);
      box = { x0: Math.min(...list.map((f) => f.x0)) - 1, x1: Math.max(...list.map((f) => f.x1)) + 1, z0: Math.min(...list.map((f) => f.z0)) - 1, z1: Math.max(...list.map((f) => f.z1)) + 1 };
      U.roomDir.value.z = list[0].y;
      resize(), (seen = "");
    },
    /** 0 = coupé, 1 = lampes seulement, 2 = tout. */
    setLevel(v) {
      level = v, seen = "";
    },
    /** Heure et temps : dir = vers le soleil, sun = force (0 à 1), ray = sa couleur, city = nuit (0 à 1). */
    setSky(dir, sun, ray, city) {
      if (!level || !box) return void (U.roomShade.value = 0);
      mood = moodAt(dir.y, level > 1 ? sun : 0, city);
      const y = Math.max(dir.y, 0.12), sig = `${Math.round((dir.x / y) * 40)}|${Math.round((dir.z / y) * 40)}|${mood.sun > 0.02}|${mood.lamp > 0.02}`;
      U.roomShade.value = mood.shade;
      U.roomSun.value.set(ray.r, ray.g, ray.b).multiplyScalar(mood.sun);
      U.roomLamp.value.set(1, 0.66, 0.34).multiplyScalar(mood.lamp);
      if (sig === seen) return;
      seen = sig, slip.x = dir.x / y, slip.z = dir.z / y, dirty = true;
      U.roomDir.value.x = slip.x, U.roomDir.value.y = slip.z;
    },
    /** Lampes allumées par les agents : Map ou liste de [clé, { x, z, r, a }]. Elles s'allument et s'éteignent en douceur. */
    light(list, dt) {
      if (!level || !box) return;
      for (const p of pools.values()) p.to = 0;
      for (const [key, x, z, r, a] of list) {
        const p = pools.get(key);
        if (p && Math.hypot(p.x - x, p.z - z) < 0.3) p.to = a;
        else if (!p || p.a < 0.05) pools.set(key, { x, z, r, a: p?.a ?? 0, to: a });
      }
      let moved = false;
      for (const [key, p] of pools) {
        if (Math.abs(p.to - p.a) < 0.01) {
          if (!p.to) pools.delete(key);
          continue;
        }
        p.a += (p.to - p.a) * Math.min(1, dt * 1.6), (moved = true);
      }
      if (moved && mood.lamp > 0.02) dirty = true;
    },
    /** Repeint l'image si quelque chose a changé. */
    flush() {
      if (level && box && dirty) paint(), (U.tRoom.value = tex);
    },
  };
}

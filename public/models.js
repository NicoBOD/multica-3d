// Modelos 3D prontos, servidos pelo próprio painel (/models):
// - avatar: RobotExpressive de Tomás Laulhé / Quaternius (CC0), com animações
// Les meubles sont fabriqués par le code (voir cozy.js), les immeubles sont chargés par rio.js.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";
import { roomLight } from "./roomlight.js";

let robot = null; // { scene, clips }
export let ready = false;

const loader = new GLTFLoader();
const load = (url) => new Promise((ok, fail) => loader.load(url, ok, undefined, fail));

/** Seul le style « Robots » s'en sert (le changer recharge la page) : sinon, un demi-méga de moins à l'ouverture. */
const wanted = () => {
  try {
    return localStorage.getItem("painel-avatar") === "robo";
  } catch {
    return false;
  }
};
export const loading = (async () => {
  if (wanted()) await load("/models/robot.glb").then((g) => (robot = { scene: g.scene, clips: g.animations })).catch((e) => console.warn("robot", e.message));
  ready = true;
})();

const ROBOT_SCALE = 0.4; // 4,8 de altura no arquivo → ~1,9 na cena

/** Robô animado com a cor do agente no corpo. */
export function makeRobot(color) {
  if (!robot) return null;
  const scene = SkeletonUtils.clone(robot.scene);
  scene.scale.setScalar(ROBOT_SCALE);
  scene.rotation.y = Math.PI; // o modelo olha para +z; nossos avatares olham para -z
  scene.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.frustumCulled = false;
    if (o.material?.name === "Main") {
      o.material = o.material.clone();
      o.material.color.copy(color);
      o.material.roughness = 0.45;
      o.material.metalness = 0.15;
    }
    if (o.material) roomLight(o.material);
  });
  const mixer = new THREE.AnimationMixer(scene);
  const actions = Object.fromEntries(robot.clips.map((c) => [c.name, mixer.clipAction(c)]));
  let current = null;
  return {
    scene,
    mixer,
    /** Troca a animação com transição suave. */
    play(name, fade = 0.35) {
      const next = actions[name] ?? actions.Idle;
      if (!next || next === current) return;
      next.reset().setEffectiveWeight(1).fadeIn(fade).play();
      if (["Sitting", "Death"].includes(name)) {
        next.setLoop(THREE.LoopOnce, 1);
        next.clampWhenFinished = true;
      }
      current?.fadeOut(fade);
      current = next, (this.changed = true); // lu quand la scène est immobile (voir office3d.js)
    },
    setTint(c) {
      scene.traverse((o) => o.isMesh && o.material?.name === "Main" && o.material.color.copy(c));
    },
  };
}

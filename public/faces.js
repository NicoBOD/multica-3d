// Portraits des agents : le visage de leur personnage 3D, dessiné une fois puis réutilisé dans
// les listes et les fiches. face(agent) renvoie le <img> à insérer ; l'image arrive juste après.
import * as THREE from "three";
import { animate, buildPerson, hueOf } from "./avatar.js";
import { dressOf, isMuslim } from "./muslim.js";
import { loading, makeRobot } from "./models.js";
import { toolOf } from "./trade.js";

const SIZE = 112;
const BLANK = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
const cache = new Map(); // apparence → { key, src }
const queue = [];
let studio = null, timer = null;

const robots = () => !isMuslim() && localStorage.getItem("painel-avatar") === "robo";
const looksLike = (a) => [a.id, a.name, JSON.stringify(a.look ?? {}), isMuslim() ? Object.values(dressOf(a)).join() : robots() ? "robot" : "", toolOf(a)].join("|");

export function face(agent, cls = "") {
  if (!agent) return `<span class="face ${cls}"></span>`;
  const sig = looksLike(agent);
  let f = cache.get(sig);
  if (!f) {
    cache.set(sig, (f = { key: `f${cache.size}`, src: null }));
    queue.push([f, agent]);
    timer ??= setTimeout(work, 60);
  }
  return `<img class="face ${cls}" data-face="${f.key}" src="${f.src ?? BLANK}" alt="" />`;
}

function openStudio() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(SIZE, SIZE, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfffaf0, 0xcfc2a6, 2.9));
  const key = new THREE.DirectionalLight(0xfff1dc, 2.2);
  key.position.set(1.6, 3.2, -3);
  scene.add(key);
  const camera = new THREE.PerspectiveCamera(17, 1, 0.1, 20);
  return { renderer, scene, camera };
}

/** Dessine les portraits en attente, quelques-uns à la fois pour ne pas figer la page. */
async function work() {
  await loading;
  try {
    studio ??= openStudio();
  } catch {
    return; // pas de carte graphique : les cadres restent vides, sans nouvel essai
  }
  const { renderer, scene, camera } = studio;
  for (const [f, agent] of queue.splice(0, 4)) {
    const g = new THREE.Group();
    let av = null;
    if (robots()) {
      const robot = makeRobot(new THREE.Color().setHSL(hueOf(agent.name), 0.55, 0.55));
      if (robot) g.add(robot.scene);
    }
    if (!g.children.length) {
      av = buildPerson(agent, isMuslim() ? dressOf(agent) : null);
      animate(av, "idle", 1, 0);
      g.add(av.person, av.skin);
    }
    // Un robot n'a pas la même taille qu'une personne : on vise la tête de chacun.
    const y = av ? 1.82 : 1.5, far = av ? 1 : 1.35;
    camera.position.set(0.75 * far, y + 0.13, -3.2 * far);
    camera.lookAt(0, y, 0);
    scene.add(g);
    renderer.render(scene, camera);
    f.src = renderer.domElement.toDataURL("image/png");
    scene.remove(g);
    av?.skin.userData.free();
    for (const img of document.querySelectorAll(`img[data-face="${f.key}"]`)) img.src = f.src;
  }
  if (queue.length) return void (timer = setTimeout(work, 30));
  timer = null;
  // Plus rien à dessiner : on rend la mémoire graphique.
  setTimeout(() => {
    if (timer || queue.length || !studio) return;
    studio.renderer.dispose();
    studio.renderer.forceContextLoss();
    studio = null;
  }, 4000);
}

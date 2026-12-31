// L'enseigne : un dessin à plat (texte et logo), posé sur un panneau ou découpé en lettres épaisses. Au plus quatre
// appels de dessin et une image par enseigne ; l'image est proportionnée au panneau, donc nette et jamais étirée.
import * as THREE from "three";
import { signImage } from "./facade-prefs.js";
import { drawLogo, ownBrand } from "./logos.js";
import { createMason } from "./masonry.js";

/** bg = fond, ink = texte, accent = couleur vive, edge = cadre. */
export const INKS = {
  ardoise: { bg: "#232927", ink: "#ffffff", accent: "#f0c766", edge: 0x3a4240 },
  foret: { bg: "#1b4132", ink: "#fbf6ea", accent: "#e6cb8f", edge: 0xc9a24f },
  nuit: { bg: "#16264a", ink: "#ffffff", accent: "#f4b64c", edge: 0x2c3f6d },
  majorelle: { bg: "#2643a6", ink: "#ffffff", accent: "#f7cd4a", edge: 0xf2e6c4 },
  terre: { bg: "#9c4a2d", ink: "#fff5e6", accent: "#f6d28c", edge: 0x6b3320 },
  creme: { bg: "#eadfc8", ink: "#2b2f2d", accent: "#7a2c14", edge: 0xb07a45 },
  or: { bg: "#17130d", ink: "#e9c46a", accent: "#fff1cf", edge: 0xc9a24f },
  prune: { bg: "#4b1f3f", ink: "#fff3ee", accent: "#f3a6a0", edge: 0x7a3f66 },
};
/** Bandeau de l'enseigne d'une façade : couleur assortie quand le choix est « auto ». */
const MATCH = { balcons: "foret", haussmann: "ardoise", artdeco: "or", brique: "ardoise", jardin: "creme", verre: "nuit", orchidees: "prune", medina: "foret", andalou: "majorelle", kasbah: "terre", etoiles: "foret" };
export const inksOf = (color, style) => INKS[color] ?? INKS[MATCH[style]] ?? INKS.ardoise;

const FONT = 'system-ui, "Segoe UI", "Noto Sans", sans-serif', RTL = /[\u0590-\u08ff\ufb1d-\ufefc]/;
/** Sens d'écriture : celui de la première lettre, pour qu'un mot arabe n'inverse pas une ligne commencée en français. */
export const directionOf = (s) => (RTL.test(s.match(/\p{L}/u)?.[0] ?? "") ? "rtl" : "ltr");
/** Coupe un texte en deux lignes équilibrées, entre deux mots. Un seul mot reste entier. */
export function halves(text) {
  const words = text.trim().split(" ");
  let best = null;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(" "), b = words.slice(i).join(" "), gap = Math.abs(a.length - b.length);
    if (!best || gap < best.gap) best = { gap, lines: [a, b] };
  }
  return best?.lines ?? [text];
}
/**
 * Mise en page dans une hauteur de 1 : taille des lettres, lignes et largeur du panneau. measure(texte, gras) = largeur
 * pour des lettres hautes de 1. max = largeur permise. Le texte est toujours entier : il rétrécit, ou passe à la ligne.
 */
export function layout({ text, line, logo }, measure, { min = 2.6, max = 5 } = {}) {
  const pad = 0.16, mark = logo ? 0.84 : 0, room = max - pad * 2 - mark - (logo ? 0.04 : 0);
  const fit = (rows, size) => Math.min(size, room / Math.max(0.01, ...rows.map((r) => measure(r, true))));
  const one = [text], two = halves(text), tall = line ? 0.46 : 0.60, a = fit(one, tall), b = two.length > 1 ? fit(two, line ? 0.31 : 0.38) : 0;
  const rows = b > a * 1.12 ? two : one, size = Math.max(a, b > a * 1.12 ? b : 0), small = line ? Math.min(0.17, size * 0.5, room / Math.max(0.01, measure(line, false))) : 0;
  const wide = Math.max(...rows.map((r) => measure(r, true) * size), line ? measure(line, false) * small : 0);
  return { rows, size, small, mark, pad, width: Math.min(max, Math.max(min, wide + pad * 2 + mark + (logo ? 0.08 : 0))) };
}

let ruler = null;
const measure = (s, bold) => (((ruler ??= document.createElement("canvas").getContext("2d")).font = `${bold ? "bold " : ""}100px ${FONT}`), ruler.measureText(s).width / 100);

/** Dessine l'enseigne dans un canevas de h points de haut. picture = image déjà chargée, ou null. */
function paint(sign, inks, plan, h, picture) {
  const c = document.createElement("canvas"), W = (c.width = Math.round(h * plan.width)), x = c.getContext("2d"), flat = sign.look === "lettres", neon = sign.look === "neon";
  c.height = h;
  const { ink, accent } = inks, box = (r, m, color) => { x.beginPath(), x.roundRect?.(m, m, W - m * 2, h - m * 2, r), (x.fillStyle = color), x.fill(); };
  if (neon) (x.fillStyle = "#14181b"), x.fillRect(0, 0, W, h);
  else if (!flat) {
    (x.fillStyle = inks.bg), x.fillRect(0, 0, W, h);
    const glow = x.createLinearGradient(0, 0, 0, h);
    glow.addColorStop(0, "rgba(255,255,255,.10)"), glow.addColorStop(1, "rgba(0,0,0,.14)"), (x.fillStyle = glow), x.fillRect(0, 0, W, h);
    if (sign.look === "bois") {
      // Fil du bois, puis un cadre gravé.
      box(0, 0, "#6d4426");
      for (let i = 0; i < 70; i++) { x.strokeStyle = i % 3 ? "rgba(40,20,6,.20)" : "rgba(255,214,160,.13)", (x.lineWidth = 1 + (i % 4)), x.beginPath(); const y = (i / 70) * h; x.moveTo(0, y), x.bezierCurveTo(W * 0.3, y + 9 * Math.sin(i), W * 0.6, y - 9 * Math.cos(i * 1.7), W, y + 4 * Math.sin(i * 2.3)), x.stroke(); }
      (x.strokeStyle = "#e3bd74"), (x.lineWidth = h * 0.012), x.strokeRect(h * 0.05, h * 0.05, W - h * 0.1, h * 0.9);
    } else if (sign.look === "mosaique") {
      // Bordure d'étoiles à huit branches.
      const s = h * 0.13, n = Math.round(W / s), w = W / n;
      const star = (cx, cy, i) => { for (const q of [0, Math.PI / 4]) x.save(), x.translate(cx, cy), x.rotate(q), (x.fillStyle = [accent, ink, "#2d7f8e"][i % 3]), x.fillRect(-s * 0.27, -s * 0.27, s * 0.54, s * 0.54), x.restore(); (x.fillStyle = inks.bg), x.beginPath(), x.arc(cx, cy, s * 0.1, 0, 7), x.fill(); };
      x.fillStyle = "rgba(0,0,0,.28)", x.fillRect(0, 0, W, s), x.fillRect(0, h - s, W, s), x.fillRect(0, 0, s, h), x.fillRect(W - s, 0, s, h);
      for (let i = 0; i < n; i++) star((i + 0.5) * w, s / 2, i), star((i + 0.5) * w, h - s / 2, i + 1);
      for (let j = 1, m = Math.round(h / s) - 1; j < m; j++) star(w / 2, ((j + 0.5) * h) / (m + 1), j), star(W - w / 2, ((j + 0.5) * h) / (m + 1), j + 1);
    }
  }
  const board = { bg: sign.look === "bois" ? "#5a3519" : inks.bg, ink: sign.look === "bois" ? "#f3d692" : ink, accent: sign.look === "bois" ? "#e3a951" : accent };
  // En lettres seules ou en néon, un texte sombre ne se verrait pas la nuit : on prend la teinte claire de la palette.
  const pale = (flat || neon) && inks === INKS.creme ? "#fff6e2" : board.ink;
  const edge = inks === INKS.creme ? inks.ink : inks.bg; // contour des lettres seules
  /** Halo du néon : le même dessin, flou, sous le trait net. */
  const halo = (color, draw, wide = h * 0.09) => { if (neon) (x.shadowColor = color), (x.shadowBlur = wide), draw(), draw(), (x.shadowBlur = wide / 3); draw(), (x.shadowBlur = 0); };
  const left = h * (plan.pad + (plan.mark ? plan.mark + 0.04 : 0)), right = W - h * plan.pad, cx = (left + right) / 2;
  if (plan.mark) {
    const s = h * 0.68, at = h * (plan.pad + 0.06), top = h * 0.16;
    if (picture) { const k = Math.min(s / picture.width, s / picture.height); x.drawImage(picture, at + (s - picture.width * k) / 2, top + (s - picture.height * k) / 2, picture.width * k, picture.height * k); }
    else {
      if (flat) drawLogo(x, sign.logo, at, top, s, { ink: edge, accent: edge, cut: null }, 13), drawLogo(x, sign.logo, at, top, s, { ink: edge, accent: edge, cut: null });
      halo(board.accent, () => drawLogo(x, sign.logo, at, top, s, { ink: pale, accent: board.accent, cut: flat ? null : neon ? "#14181b" : board.bg }));
    }
  }
  const all = plan.rows.length * plan.size * 1.06 + (plan.small ? plan.small * 1.5 : 0);
  let y = h * (0.5 - all / 2);
  x.textAlign = "center", x.textBaseline = "middle";
  const write = (s, size, bold, color, way = directionOf(s)) => {
    (x.font = `${bold ? (neon ? "600 " : "bold ") : ""}${(size * h).toFixed(1)}px ${FONT}`), (x.direction = way);
    y += size * h * (bold ? 0.53 : 0.75);
    if (neon) (x.fillStyle = color), halo(color, () => x.fillText(s, cx, y, right - left), size * h * 0.2);
    else {
      // Lettres découpées : un contour sombre, pour rester lisibles devant un ciel clair.
      if (flat) (x.lineJoin = "round"), (x.strokeStyle = edge), (x.lineWidth = Math.max(h * 0.03, size * h * 0.13)), x.strokeText(s, cx, y, right - left);
      if (sign.look === "bois") (x.fillStyle = "rgba(20,8,0,.55)"), x.fillText(s, cx + h * 0.008, y + h * 0.010, right - left);
      (x.fillStyle = color), x.fillText(s, cx, y, right - left);
    }
    y += size * h * (bold ? 0.53 : 0.75);
  };
  for (const r of plan.rows) write(r, plan.size, true, neon ? board.accent : pale, directionOf(plan.rows.join(" "))); // coupé en deux, le texte garde un seul sens
  if (plan.small) write(plan.line, plan.small, false, neon ? pale : board.accent);
  return c;
}

let loaded = { src: null, img: null, failed: false, waiting: [] };
/** Image à mettre à la place d'un logo dessiné, une fois prête : celle de l'utilisateur, ou celle de l'installation. */
function pictureOf(src, done) {
  if (!src) return null;
  if (loaded.src !== src) {
    const img = new Image(), mine = (loaded = { src, img: null, failed: false, waiting: [] });
    /** Prévient toutes les enseignes qui attendaient cette image. */
    const tell = () => { if (loaded === mine) for (const f of mine.waiting.splice(0)) f(); };
    if (/^https?:/.test(src)) img.crossOrigin = "anonymous"; // sans quoi la carte graphique la refuserait
    img.onload = () => ((mine.img = img), tell());
    img.onerror = () => ((mine.failed = true), tell()); // image illisible : le logo dessiné prend sa place
    img.src = src;
  }
  if (!loaded.img && !loaded.failed) loaded.waiting.push(done);
  return loaded.img;
}

/**
 * Enseigne de hauteur h (mètres), centrée en (0, 0, 0), tournée vers +z. sign = choix nettoyés avec text et line remplis ;
 * room = largeur permise ; legs = longueur des pieds sous elle ; rich = 0 (léger) à 2. Rend { root, lights, free }.
 */
export function buildSign(sign, style, { h, room, rich = 1, legs = 0, changed = () => {} }) {
  const inks = inksOf(sign.color, style), root = new THREE.Group(), owned = [], own = (o) => (owned.push(o), o), flat = sign.look === "lettres", neon = sign.look === "neon";
  const picture = pictureOf(sign.logo === "image" ? signImage() : sign.logo === "marque" ? ownBrand : null, changed);
  if (sign.logo === "image" && signImage() && loaded.failed) sign = { ...sign, logo: "marque" };
  const logo = sign.logo !== "aucun" && (sign.logo !== "image" || signImage());
  const plan = layout({ text: sign.text, line: sign.line, logo }, measure, { max: room / h });
  plan.line = sign.line;
  const w = plan.width * h, points = [384, 512, 640][rich] ?? 512, map = own(new THREE.CanvasTexture(paint(sign, inks, plan, h > 3 ? points : points / 2, picture)));
  map.colorSpace = THREE.SRGBColorSpace, map.anisotropy = rich ? 8 : 2;
  const put = (geo, m, z = 0, cast = false) => { const o = new THREE.Mesh(own(geo), m); (o.position.z = z), (o.castShadow = cast), (o.userData.live = true), root.add(o); return o; };
  const lit = (day, more = {}) => own(new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: day, roughness: 0.6, ...more }));
  const metal = own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.2 })), frame = createMason(), dark = 0x2b3032;
  frame.on({ o: [0, 0], u: [1, 0], n: [0, 1] });
  const X = w / 2, Y = h / 2;
  if (flat) {
    // Lettres découpées : la même image empilée sur quelques tranches sombres donne l'épaisseur.
    const slices = [3, 7, 10][rich] ?? 7, deep = h * 0.05, block = createMason({ uv: true });
    block.on({ o: [0, 0], u: [1, 0], n: [0, 1] });
    for (let i = 0; i < slices; i++) { const z = (i / slices) * deep; block.quad([-X, -Y, z], [X, -Y, z], [X, Y, z], [-X, Y, z], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]); }
    put(block.build(), own(new THREE.MeshStandardMaterial({ map, color: 0x55534d, alphaTest: 0.5, roughness: 0.6, side: THREE.DoubleSide })), 0, true);
    put(new THREE.PlaneGeometry(w, h), lit(0.35, { alphaTest: 0.35 }), deep);
    for (const y of [-0.3, 0.3]) frame.paint(dark).bar(-X + h * 0.05, X - h * 0.05, y * h - 0.05, y * h + 0.05, -0.16, -0.06, { back: true });
  } else {
    const t = Math.min(0.26, h * 0.055), edge = sign.look === "bois" ? 0x5a3519 : neon ? dark : inks.edge;
    frame.paint(edge).bar(-X - t, X + t, Y, Y + t, -0.3, 0.14, { back: true }).bar(-X - t, X + t, -Y - t, -Y, -0.3, 0.14, { back: true }).bar(-X - t, -X, -Y, Y, -0.3, 0.14, { back: true }).bar(X, X + t, -Y, Y, -0.3, 0.14, { back: true });
    frame.paint(edge, 0.6).quad([-X, -Y, -0.28], [X, -Y, -0.28], [X, Y, -0.28], [-X, Y, -0.28], [0, 0, -1]);
    put(new THREE.PlaneGeometry(w, h), lit(neon ? 0.9 : inks === INKS.creme ? 0.08 : 0.32), 0.03);
    if (legs && rich && !neon) for (let i = 0, n = Math.max(2, Math.round(w / 6)); i < n; i++) { const u = -X + ((i + 0.5) * w) / n; frame.paint(edge).bar(u - 0.03, u + 0.03, Y + t, Y + t + 0.3, 0, 0.7, { back: true }).bar(u - 0.16, u + 0.16, Y + t + 0.18, Y + t + 0.34, 0.6, 0.95, { back: true }); }
  }
  if (legs) for (let i = 0, n = Math.max(3, Math.round(w / 6) + 1); i < n; i++) {
    const u = -X + h * 0.12 + (i * (w - h * 0.24)) / (n - 1), top = flat ? h * 0.3 : -Y;
    frame.paint(dark).bar(u - 0.07, u + 0.07, -Y - legs, top, -0.22, -0.08, { back: true }).quad([u - 0.05, -Y - legs, -2.2], [u + 0.05, -Y - legs, -2.2], [u + 0.05, 0, -0.2], [u - 0.05, 0, -0.2], [0, 1, -1]).quad([u - 0.05, -Y - legs, -2.22], [u + 0.05, -Y - legs, -2.22], [u + 0.05, -0.02, -0.22], [u - 0.05, -0.02, -0.22], [0, -1, 1]);
  }
  put(frame.build(), metal, 0, true);
  return { root, width: w, free: () => { for (const o of owned) o.dispose(); root.removeFromParent(); } };
}

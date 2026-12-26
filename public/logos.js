// Logos de l'enseigne, dessinés pour ce projet dans un carré de 100 × 100. Les mêmes tracés servent au panneau de
// réglage (SVG) et à l'enseigne (dessin à plat). Chaque trait : [teinte, tracé, épaisseur s'il n'est pas plein].
// Teintes : ink = le texte, accent = la couleur vive, cut = le fond.
const dot = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`;
const hex = (x, y, r) => `M${Array.from({ length: 6 }, (_, i) => `${(x + r * Math.sin((i * Math.PI) / 3)).toFixed(1)} ${(y - r * Math.cos((i * Math.PI) / 3)).toFixed(1)}`).join("L")}Z`;

// Le serveur remplace cette adresse quand l'installation a son propre logo (BRAND_LOGO) : il passe alors avant le robot.
const BRAND = "/brand/logo.svg";
export const ownBrand = BRAND === ["", "brand", "logo.svg"].join("/") ? null : BRAND;

export const PATHS = {
  marque: [["ink", "M18 30H82A8 8 0 0 1 90 38V78A8 8 0 0 1 82 86H18A8 8 0 0 1 10 78V38A8 8 0 0 1 18 30Z"], ["accent", "M10 70H90V78A8 8 0 0 1 82 86H18A8 8 0 0 1 10 78Z"], ["accent", "M42 12H58A4 4 0 0 1 62 16V30H38V16A4 4 0 0 1 42 12Z"], ["cut", dot(32, 52, 7.5)], ["cut", dot(68, 52, 7.5)]],
  cube: [["ink", "M50 10 88 30 50 50 12 30Z"], ["accent", "M9 37 46 56.5V92L9 72Z"], ["ink", "M91 37 54 56.5V92L91 72Z"], ["accent", "M50 20 69 30 50 40 31 30Z"]],
  orbite: [["accent", dot(50, 50, 19)], ["ink", "M14.7 66.5A39 14 -25 1 1 85.3 33.5A39 14 -25 1 1 14.7 66.5Z", 6], ["accent", "M31 50A19 19 0 0 1 69 50L50 56Z"], ["ink", dot(84, 22, 7)]],
  ruche: [["ink", hex(50, 28, 21)], ["accent", hex(30.2, 62.4, 21)], ["ink", hex(69.8, 62.4, 21)], ["cut", hex(69.8, 62.4, 9)]],
  pousse: [["ink", "M50 92V46", 8], ["ink", "M50 66C50 42 34 32 9 32C9 56 26 66 50 66Z"], ["accent", "M50 50C50 26 66 12 92 12C92 36 74 50 50 50Z"]],
  fusee: [["accent", "M34 50 17 67V83L36 72Z"], ["accent", "M66 50 83 67V83L64 72Z"], ["ink", "M50 6C67 21 71 46 66 71H34C29 46 33 21 50 6Z"], ["cut", dot(50, 38, 8.5)], ["accent", "M42 76H58L50 96Z"]],
  montagne: [["accent", dot(72, 26, 11)], ["ink", "M5 85 37 28 54 58 64 45 95 85Z"], ["cut", "M37 28 26.5 47 33 43.5 38.5 50 47.5 46.5Z"]],
  vague: [["accent", dot(78, 24, 11)], ["ink", "M5 62C18 30 50 20 67 39C76 51 66 63 55 56C58 72 78 75 95 62V86H5Z"], ["cut", "M14 74C30 66 44 76 58 76S82 78 92 73V77C80 82 68 80 58 80S30 71 14 78Z"]],
  boussole: [["ink", dot(50, 50, 38), 8], ["accent", "M66 34 57 57 43 43Z"], ["ink", "M34 66 43 43 57 57Z"]],
  livre: [["ink", "M47 27C37 19 22 17 7 21V78C22 74 37 76 47 84Z"], ["accent", "M53 27C63 19 78 17 93 21V78C78 74 63 76 53 84Z"]],
  chat: [["ink", "M19 32 26 9 44 23H56L74 9 81 32C92 56 78 88 50 88S8 56 19 32Z"], ["cut", dot(35, 52, 6)], ["cut", dot(65, 52, 6)], ["accent", "M43 63H57L50 71Z"]],
  palmier: [["accent", "M51 94C58 74 56 58 50 42", 9], ["ink", "M50 44C40 25 22 22 8 36C26 32 40 37 50 44Z"], ["ink", "M50 44C60 25 78 22 92 36C74 32 60 37 50 44Z"], ["ink", "M50 44C42 24 52 9 70 6C62 18 57 30 50 44Z"], ["ink", "M50 44C32 42 20 53 16 70C27 57 39 49 50 44Z"], ["ink", "M50 44C68 42 80 53 84 70C73 57 61 49 50 44Z"]],
  theiere: [["ink", "M28 60C16 58 17 42 7 35", 8], ["ink", "M76 46C95 42 96 70 73 71", 7], ["ink", "M27 45C36 38 68 38 77 45C84 66 74 84 63 87H41C30 84 20 66 27 45Z"], ["accent", "M36 35C39 25 46 21 52 21S65 25 68 35C58 32 46 32 36 35Z"], ["ink", dot(52, 14, 5.5)], ["accent", "M27 62H77L76 69H28Z"]],
  etoile: [["ink", "M50 6 63 19H81V37L94 50 81 63V81H63L50 94 37 81H19V63L6 50 19 37V19H37Z"], ["cut", "M50 22 58 30H70V42L78 50 70 58V70H58L50 78 42 70H30V58L22 50 30 42V30H42Z"], ["accent", "M50 32 55 37H63V45L68 50 63 55V63H55L50 68 45 63H37V55L32 50 37 45V37H45Z"]],
};

/** Le logo en SVG, pour les boutons du réglage. colors = { ink, accent, cut }. */
export const svgOf = (id, colors) => `<svg viewBox="0 0 100 100" aria-hidden="true">${(PATHS[id] ?? []).map(([tint, d, w]) => `<path d="${d}" ${w ? `fill="none" stroke="${colors[tint]}" stroke-width="${w}" stroke-linecap="round"` : `fill="${colors[tint]}"`}/>`).join("")}</svg>`;

/** Dessine le logo dans un carré de côté size. outline = au trait seulement (néon). */
export function drawLogo(x, id, left, top, size, colors, outline = 0) {
  x.save(), x.translate(left, top), x.scale(size / 100, size / 100), (x.lineCap = x.lineJoin = "round");
  for (const [tint, d, w] of PATHS[id] ?? []) {
    const path = new Path2D(d);
    if (outline) {
      if (tint === "cut" && !colors.cut) continue;
      (x.strokeStyle = colors[tint]), (x.lineWidth = outline), x.stroke(path);
    } else if (tint === "cut" && !colors.cut) (x.globalCompositeOperation = "destination-out"), (x.fillStyle = "#000"), x.fill(path), (x.globalCompositeOperation = "source-over");
    else if (w) (x.strokeStyle = colors[tint]), (x.lineWidth = w), x.stroke(path);
    else (x.fillStyle = colors[tint]), x.fill(path);
  }
  x.restore();
}

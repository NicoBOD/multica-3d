// Tableaux lisibles de loin : quand les lettres de la liste deviennent trop petites à l'écran, le tableau
// n'affiche plus que deux ou trois gros chiffres. Il revient à la liste quand on s'approche.

/**
 * Faut-il la version de loin ? letter = hauteur des lettres de la liste (mètres), dist = distance de la caméra,
 * high = hauteur de l'écran en points, slope = tangente du demi-champ, was = réponse d'avant. L'écart entre les deux seuils évite
 * que le tableau change sans arrêt à la limite.
 */
export function tooSmall(letter, dist, high, slope, was) {
  const px = (letter * high) / (2 * Math.max(dist, 0.1) * slope);
  return was ? px < 10.5 : px < 8;
}

/** Durée courte : [chiffre, unité]. */
export const lasting = (ms) => {
  const min = Math.max(0, Math.round(ms / 60_000));
  return min < 100 ? [String(min), "min"] : min < 48 * 60 ? [String(Math.round(min / 60)), "h"] : [String(Math.round(min / 1440)), "jours"];
};

/** items = [{ n, label, tone, wide }] ; wide = part de la largeur (1 par défaut) ; tone = "head", "time" ou "warn". title = une ligne au-dessus, facultative. */
export function drawGlance(board, { title = "", items }, ink) {
  const x = board.canvas.getContext("2d"), { width: w, height: h } = board.canvas, gap = w * 0.03, parts = items.reduce((t, i) => t + (i.wide ?? 1), 0), unit = (w - gap * (items.length + 1)) / parts, top = title ? h * 0.27 : gap;
  const fit = (size, weight, text, max) => {
    x.font = `${weight} ${size}px system-ui, sans-serif`;
    const wide = x.measureText(text).width;
    if (wide > max) x.font = `${weight} ${(size * max) / wide}px system-ui, sans-serif`;
  };
  x.fillStyle = ink.bg, x.fillRect(0, 0, w, h);
  x.textBaseline = "middle", x.textAlign = "center";
  if (title) fit(h * 0.15, 700, title, w - gap * 4), (x.fillStyle = ink.text), x.fillText(title, w / 2, h * 0.15);
  let X = gap;
  items.forEach(({ n, label, tone, wide = 1 }) => {
    const cw = unit * wide, high = h - top - gap, mid = X + cw / 2;
    x.fillStyle = tone === "warn" ? ink.alert : ink.row;
    x.beginPath(), x.roundRect(X, top, cw, high, h * 0.05), x.fill();
    fit(high * 0.66, 700, String(n), cw * 0.86);
    x.fillStyle = tone === "warn" ? ink.warn : ink[tone] ?? ink.head;
    x.fillText(String(n), mid, top + high * 0.41);
    fit(high * 0.2, 600, label, cw * 0.9);
    x.fillStyle = ink.text, x.fillText(label, mid, top + high * 0.84);
    X += cw + gap;
  });
  x.textAlign = "left", x.textBaseline = "alphabetic";
  board.tex.needsUpdate = true;
}

// Ce que le mode photo dessine à plat : le cadre en zellige, les étiquettes recopiées sur l'image, et l'écran
// neutre qui remplace les tickets sur les tableaux du bureau.

/** Étoile à huit branches : deux carrés croisés. */
function star(x, cx, cy, r, fill, turn = 0) {
  x.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = turn + (i * Math.PI) / 8, k = i % 2 ? r * 0.765 : r;
    x[i ? "lineTo" : "moveTo"](cx + Math.cos(a) * k, cy + Math.sin(a) * k);
  }
  x.closePath(), (x.fillStyle = fill), x.fill();
}
/** Épaisseur du cadre, pour une image de w sur h. */
export const frameWidth = (w, h) => Math.max(9, Math.round(Math.min(w, h) * 0.027));
/** Cadre discret : une bande de zellige entre deux filets d'or, et une étoile plus grande dans chaque coin. */
export function drawFrame(x, w, h) {
  const b = frameWidth(w, h), line = Math.max(1, b * 0.07);
  x.save();
  x.beginPath(), x.rect(0, 0, w, h), x.rect(b, b, w - b * 2, h - b * 2);
  x.fillStyle = "#174f3c", x.fill("evenodd"), x.clip("evenodd");
  // Un nombre entier d'étoiles sur chaque côté, pour que les coins tombent juste.
  const side = (len, put) => {
    const n = Math.max(2, Math.round((len - b) / (b * 1.04))), step = (len - b) / n;
    for (let i = 1; i < n; i++) put(b / 2 + i * step, i);
  };
  const tile = (cx, cy, i) => (star(x, cx, cy, b * 0.4, i % 2 ? "#f3ead7" : "#8fa677"), star(x, cx, cy, b * 0.2, i % 2 ? "#174f3c" : "#d9b35a"));
  side(w, (p, i) => (tile(p, b / 2, i), tile(p, h - b / 2, i))), side(h, (p, i) => (tile(b / 2, p, i), tile(w - b / 2, p, i)));
  for (const cx of [b / 2, w - b / 2]) for (const cy of [b / 2, h - b / 2]) star(x, cx, cy, b * 0.52, "#d9b35a"), star(x, cx, cy, b * 0.32, "#174f3c"), star(x, cx, cy, b * 0.16, "#f3ead7");
  x.restore();
  x.strokeStyle = "#d9b35a", x.lineWidth = line;
  x.strokeRect(b + line / 2, b + line / 2, w - b * 2 - line, h - b * 2 - line);
  x.strokeRect(line / 2, line / 2, w - line, h - line);
}

/** Écran sans ticket : quelques lignes de couleur, et rien à lire. ink = couleurs des écrans (office3d.js). */
export function drawVeil(board, ink, title = "Multica 3D") {
  const x = board.canvas.getContext("2d"), { width: w, height: h } = board.canvas, u = h / 100;
  x.fillStyle = ink.bg, x.fillRect(0, 0, w, h);
  if (title) (x.fillStyle = ink.head), (x.textBaseline = "middle"), (x.font = `bold ${11 * u}px system-ui, sans-serif`), x.fillText(title, 6 * u, 13 * u, w - 12 * u);
  const top = title ? 27 : 10, cols = w > h * 1.9 ? 3 : 2, cw = (w - 6 * u * (cols + 1)) / cols;
  for (let c = 0; c < cols; c++) for (let r = 0; r < 4; r++) {
    const left = 6 * u + c * (cw + 6 * u), y = (top + r * 17) * u, k = ((c * 7 + r * 5) % 9) / 9;
    x.fillStyle = ink.row, x.beginPath(), x.roundRect(left, y, cw, 13 * u, 2 * u), x.fill();
    x.fillStyle = ink.code[(c + r) % ink.code.length], x.beginPath(), x.roundRect(left + 3 * u, y + 3 * u, cw * (0.25 + k * 0.3), 2.6 * u, 1.3 * u), x.fill();
    x.fillStyle = ink.dim, x.globalAlpha = 0.45, x.beginPath(), x.roundRect(left + 3 * u, y + 8 * u, cw * (0.5 + k * 0.35), 1.8 * u, 0.9 * u), x.fill(), (x.globalAlpha = 1);
  }
  x.textBaseline = "alphabetic";
  board.tex.needsUpdate = true;
}

/** Recopie les étiquettes affichées (noms, salles, réveils) sur l'image : root = leur calque, k = agrandissement. */
export function paintLabels(x, root, k) {
  const base = root.getBoundingClientRect(), look = (el) => getComputedStyle(el);
  const list = [...root.children].filter((el) => el.style.display !== "none" && !el.classList.contains("occl") && el.offsetParent !== null);
  list.sort((a, b) => (Number(a.style.zIndex) || 0) - (Number(b.style.zIndex) || 0));
  x.save(), x.scale(k, k), x.translate(-base.left, -base.top);
  // De loin, une étiquette est une pastille : le portrait dans son liseré de couleur.
  for (const label of list) {
    const pin = label.querySelector(".pin"), r = pin?.getBoundingClientRect(), img = pin?.querySelector("img");
    if (!r?.width || r.right < base.left || r.left > base.right || r.bottom < base.top || r.top > base.bottom) continue;
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2, R = r.width / 2, disc = (k) => (x.beginPath(), x.arc(cx, cy, k, 0, 7));
    x.save(), (x.shadowColor = "rgb(20 28 24 / 0.35)"), (x.shadowBlur = 3 * k), (x.fillStyle = look(pin).backgroundColor), disc(R), x.fill(), (x.shadowColor = "transparent");
    if (img?.naturalWidth > 1 && look(img).display !== "none") (x.fillStyle = look(img).backgroundColor), disc(R - 2), x.fill(), x.clip(), x.drawImage(img, cx - R + 2, cy - R + 2, R * 2 - 4, R * 2 - 4);
    x.restore();
  }
  for (const label of list) for (const box of label.matches(".zone-label, .alarm") ? [label] : label.querySelectorAll(".nm, .bubble")) {
    const r = box.getBoundingClientRect(), s = look(box);
    if (!r.width || r.right < base.left || r.left > base.right || r.bottom < base.top || r.top > base.bottom) continue;
    x.save();
    x.beginPath(), x.roundRect(r.left, r.top, r.width, r.height, parseFloat(s.borderRadius) || 0);
    x.shadowColor = "rgb(20 28 24 / 0.3)", x.shadowBlur = 3 * k, x.shadowOffsetY = k, (x.fillStyle = s.backgroundColor), x.fill();
    x.shadowColor = "transparent", x.clip();
    for (const dot of box.querySelectorAll(".dot, .mult")) {
      const d = dot.getBoundingClientRect(), c = look(dot);
      if (d.width) (x.fillStyle = c.backgroundColor), x.beginPath(), x.roundRect(d.left, d.top, d.width, d.height, Math.min(d.height / 2, parseFloat(c.borderRadius) || 0)), x.fill();
    }
    for (const svg of box.querySelectorAll("svg")) {
      const d = svg.getBoundingClientRect(), c = look(svg);
      if (!d.width) continue;
      x.save(), x.translate(d.left, d.top), x.scale(d.width / 24, d.height / 24);
      x.strokeStyle = c.color, x.lineWidth = 1.9, x.lineCap = x.lineJoin = "round";
      for (const p of svg.children) {
        const n = (a) => Number(p.getAttribute(a) ?? 0), path = new Path2D(p.getAttribute("d") ?? undefined);
        if (p.tagName === "rect") path.roundRect(n("x"), n("y"), n("width"), n("height"), n("rx"));
        if (p.tagName === "circle") path.arc(n("cx"), n("cy"), n("r"), 0, Math.PI * 2);
        if (p.tagName === "line") path.moveTo(n("x1"), n("y1")), path.lineTo(n("x2"), n("y2"));
        x.stroke(path);
      }
      x.restore();
    }
    const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT), range = document.createRange();
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      let text = node.data.replace(/\s+/g, " ").trim();
      if (!text) continue;
      range.selectNodeContents(node);
      const t = range.getBoundingClientRect(), up = node.parentElement, c = look(up), room = up.getBoundingClientRect().right - t.left;
      if (!t.width) continue;
      x.font = `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`, x.fillStyle = c.color, x.textBaseline = "middle";
      if (t.width > room + 1) {
        while (text.length > 1 && x.measureText(`${text}…`).width > room) text = text.slice(0, -1).trimEnd();
        text += "…";
      }
      x.fillText(text, t.left, t.top + t.height / 2 + 0.5);
    }
    x.restore();
  }
  x.restore();
}

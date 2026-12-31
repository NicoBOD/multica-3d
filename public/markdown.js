// Mise en forme légère du Markdown de Multica (documents, consignes, commentaires).
// Le texte est échappé avant tout : aucun HTML venu d'un ticket n'est interprété.

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Un fichier joint : son adresse dans Multica, que le bureau sait relire lui-même.
const FILE = /^(?:https?:\/\/[^/\s]+)?\/api\/attachments\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/download(?:[?#].*)?$/i;
/** `kind` : « ! » pour une image, « !file » pour un fichier, vide pour un lien. */
function link(kind, label, href) {
  const id = FILE.exec(href)?.[1], name = esc(bare(label));
  if (id) return kind === "!" ? `<button type="button" class="md-img" data-ok data-file="${id}" data-name="${name}"><img src="/api/files/${id}" alt="${name}" loading="lazy" /></button>` : `<a class="md-file" href="/api/files/${id}?telecharger" download="${name}">${name || "Fichier joint"}</a>`;
  const to = /^mention:\/\/([a-z]+)\/([0-9a-f-]+|all)$/i.exec(href), shown = inline(label, { link: true });
  if (to) return to[1] === "issue" ? `<a href="#t=${to[2]}">${shown}</a>` : `<b class="at">${shown}</b>`;
  return /^https?:\/\//i.test(href) ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${shown || esc(href)}</a>` : `<b>${shown}</b>`;
}

const SIGN = "[!-/:-@[-`{-~]"; // ce qu'une barre « \ » protège
const bare = (s) => s.replace(new RegExp(`\\\\(${SIGN})`, "g"), "$1");
// Ce qui se lit d'un bloc, le premier arrivé l'emporte : un bout de code, un lien, une adresse, un signe
// protégé, un retour à la ligne de tableau. Le nom d'un lien peut contenir des crochets protégés
// (« rapport\[v2\].pdf »), son adresse des parenthèses par paires. Chaque longueur est bornée ou s'arrête
// au signe suivant : un texte piégé se lit en un temps proportionnel à sa taille.
const PIECE = new RegExp([
  "(`{1,4})([^`]+)\\1",
  "(!file|!)?\\[((?:\\\\[^\\n]|[^\\]\\\\]){0,500})\\]\\((?:<([^<>]{0,2000})>|((?:\\\\\\S|[^()\\s\\\\]|\\([^()\\s]{0,500}\\)){0,2000}))(?:\\s{1,9}(?:\"[^\"]{0,300}\"|'[^']{0,300}'))?\\s{0,9}\\)",
  "<(https?://[^\\s<>]+)>", "(https?://[^\\s<>\"`]+)", `\\\\(${SIGN})`, "<br\\s{0,3}/?>",
].join("|"), "gi");
const AFTER = new Set(".,;:!?'\"’”»…*_~\\");
/** Où finit vraiment une adresse écrite dans une phrase : sans la ponctuation, ni une parenthèse ouverte avant elle. */
function endOf(url) {
  const left = { ")": url.split("(").length - url.split(")").length, "]": url.split("[").length - url.split("]").length };
  let n = url.length;
  for (; n; n--) {
    const c = url[n - 1];
    if (AFTER.has(c)) continue;
    if (!(left[c] < 0)) break;
    left[c]++;
  }
  return n;
}

function inline(raw, { link: inside = false, cell = false } = {}) {
  const kept = [], keep = (html) => `\u0001${kept.push(html) - 1}\u0001`; // mis de côté : un « _ » d'adresse n'est pas de l'italique
  const text = String(raw).replace(/\u0001/g, "") // la marque des bouts mis de côté ne peut pas venir du texte
    .replace(PIECE, (all, _, code, kind, label, angle, href, framed, url, sign, at, whole) => {
      if (code !== undefined) return keep(`<code>${esc(code)}</code>`);
      if (sign) return keep(esc(sign));
      if (label !== undefined) return inside ? all : keep(link(kind ?? "", label, bare(angle ?? href)));
      if (framed) return inside ? all : keep(link("", "", framed));
      if (!url) return cell ? keep("<br>") : all;
      const n = endOf(url);
      return inside || !/^https?:\/\/[^/]/i.test(url.slice(0, n)) || /[\p{L}\p{N}]$/u.test(whole.slice(Math.max(0, at - 2), at)) ? all : keep(link("", "", bare(url.slice(0, n)))) + url.slice(n);
    });
  return esc(text)
    .replace(/\*\*(?!\*)((?:[^*]|\*(?!\*))+)\*\*/g, "<b>$1</b>")
    .replace(/(^|[^\p{L}\p{N}_])__(?!_)((?:[^_]|_(?!_))+)__(?!\.?[\p{L}\p{N}_])/gu, "$1<b>$2</b>")
    .replace(/~~(?![~\s])((?:[^~]|~(?!~))+)~~/g, "<s>$1</s>")
    .replace(/(^|[\s(])[*_]([^*_\s][^*_]*)[*_](?=[\s).,;:!?]|$)/g, "$1<em>$2</em>")
    .replace(/\u0001(\d+)\u0001/g, (_, n) => kept[n]);
}

// ---------- tableaux ----------
const cells = (line) => {
  const t = line.trim(), out = [""];
  let from = t.startsWith("|") ? 1 : 0;
  const end = t.length > 1 && t.endsWith("|") && !t.endsWith("\\|") ? t.length - 1 : t.length;
  // Une barre protégée, ou dans un bout de code, fait partie de la cellule.
  for (const m of t.slice(0, end).matchAll(/\\[^]|`[^`]*`|\|/g)) if (m[0] === "|" && m.index >= from) (out[out.length - 1] = t.slice(from, m.index)), out.push(""), (from = m.index + 1);
  out[out.length - 1] = t.slice(from, end);
  return out.map((c) => c.trim().replace(/\\\|/g, "|"));
};
const framedRow = (l) => /^\s*\|/.test(l) && l.trim().length > 1 && l.trim().endsWith("|");
/** La ligne de tirets sous les titres d'un tableau. */
const ruled = (l) => Boolean(l?.includes("|") && l.includes("-")) && cells(l).every((c) => /^:?-+:?$/.test(c));

// ---------- listes ----------
const ITEM = /^(\s*)(?:([-*+])|(\d{1,9})[.)])(\s+)(.*)$/, FENCE = /^(\s*)(?:(`{3,})[^`]*|(~{3,}).*)$/, RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;
const DEEP = 6; // au-delà, les niveaux se confondent
const margin = (l) => l.length - l.trimStart().length;
/** Où finit le bloc de code ouvert à la ligne `at` : le même signe, au moins autant de fois. */
function fenceEnd(lines, at, mark) {
  while (++at < lines.length) {
    const t = lines[at].trim();
    if (t.length >= mark.length && t.startsWith(mark) && t === mark[0].repeat(t.length)) break;
  }
  return at;
}
/** Une liste et ce que ses points contiennent (suite du texte, sous-listes, code) : { html, end }. */
function listAt(lines, start, depth) {
  const first = ITEM.exec(lines[start]), base = first[1].length, ordered = first[3] !== undefined, items = [];
  let i = start, last = -1, empty = false;
  for (; i < lines.length; i++) {
    const l = lines[i], inner = margin(l) >= base + 2 || (l[base] === "\t" && margin(l) > base); // une tabulation vaut un retrait
    if (!l.trim()) {
      empty = true;
      continue;
    }
    const m = !RULE.test(l) && ITEM.exec(l);
    if (m && !inner) {
      const n = Number(m[3]);
      // Un autre genre de liste, ou une liste qui repart à 1 : c'est une nouvelle liste.
      if ((m[3] !== undefined) !== ordered || (n === 1 && last > 1)) break;
      items.push({ n: ordered && n !== last ? n : null, width: base + l.slice(m[1].length).length - m[5].length, text: m[5], rest: [] });
      last = n;
      const mark = FENCE.exec(m[5]); // un bloc de code ouvert sur la ligne même du point
      if (mark) {
        const end = Math.min(lines.length - 1, fenceEnd(lines, i, mark[2] ?? mark[3]));
        items.at(-1).rest = lines.slice(i + 1, end + 1), (i = end);
      }
    } else if (inner) {
      if (empty) items.at(-1).rest.push("");
      const mark = FENCE.exec(l), end = mark ? Math.min(lines.length - 1, fenceEnd(lines, i, mark[2] ?? mark[3])) : i;
      for (; i <= end; i++) items.at(-1).rest.push(lines[i]);
      i--;
    } else break;
    empty = false;
  }
  let next = 1;
  const html = items.map(({ n, width, text, rest }, k) => {
    const skip = Math.min(width, margin(rest.find((l) => l.trim()) ?? "")), box = /^\[([ xX])\]\s+(.*)$/.exec(text);
    const inside = rest.map((l) => l.slice(Math.min(skip, margin(l)))), body = FENCE.test(text) ? blocks([text, ...inside], depth + 1) : blocks(inside, depth + 1, [box ? box[2] : text]);
    const value = k && n !== null && n !== next ? ` value="${n}"` : "";
    next = (n ?? next) + 1;
    return `<li${value}>${box ? `<input type="checkbox" disabled${box[1] === " " ? "" : " checked"}> ` : ""}${body}</li>`;
  }).join("");
  return { html: ordered ? `<ol${items[0].n !== null && items[0].n !== 1 ? ` start="${items[0].n}"` : ""}>${html}</ol>` : `<ul>${html}</ul>`, end: i };
}

/** `begun` : le début d'un paragraphe déjà lu (le texte d'un point de liste), rendu sans `<p>`. */
function blocks(lines, depth, begun = null) {
  const out = [];
  let para = begun ?? [], plain = Boolean(begun);
  const flush = () => {
    if (para.length) out.push(plain ? para.map((l) => inline(l.trim())).join("<br>") : `<p>${para.map((l) => inline(l)).join("<br>")}</p>`);
    para = [], plain = false;
  };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    let m;
    if ((m = FENCE.exec(l))) {
      flush();
      const end = fenceEnd(lines, i, m[2] ?? m[3]);
      out.push(`<pre>${esc(lines.slice(i + 1, end).map((x) => x.slice(Math.min(m[1].length, margin(x)))).join("\n"))}</pre>`);
      i = end;
    } else if ((m = /^(#{1,6})\s+(.*)$/.exec(l))) {
      flush();
      const n = Math.min(6, m[1].length + 3); // sous les titres de la page
      out.push(`<h${n}>${inline(m[2])}</h${n}>`);
    } else if (RULE.test(l)) {
      flush();
      out.push("<hr>");
    } else if (depth < DEEP && ITEM.test(l)) {
      flush();
      const list = listAt(lines, i, depth);
      out.push(list.html);
      i = list.end - 1;
    } else if (framedRow(l) || (l.includes("|") && ruled(lines[i + 1]))) {
      flush();
      const rows = [], framed = framedRow(l), head = ruled(l) ? 0 : 1;
      for (let k = 0; i < lines.length && (framed ? framedRow(lines[i]) : lines[i].includes("|")); i++, k++) if (k !== head || !ruled(lines[i])) rows.push(cells(lines[i]).map((c) => inline(c, { cell: true })));
      i--;
      out.push(`<div class="md-table"><table>${rows.map((r, k) => `<tr>${r.map((c) => (k ? `<td>${c}</td>` : `<th>${c}</th>`)).join("")}</tr>`).join("")}</table></div>`);
    } else if (depth < DEEP && (m = /^>\s?(.*)$/.exec(l))) {
      flush();
      const quote = [m[1]];
      while (/^>/.test(lines[i + 1] ?? "")) quote.push(lines[++i].replace(/^>\s?/, ""));
      const text = quote[0].trim() && !ITEM.test(quote[0]) && !/^(?:#|>|\||\s*(?:```|~~~))/.test(quote[0]);
      out.push(`<blockquote>${text ? blocks(quote.slice(1), depth + 1, [quote[0]]) : blocks(quote, depth + 1)}</blockquote>`);
    } else if (!l.trim()) flush();
    else para.push(l);
  }
  flush();
  return out.join("");
}

export const markdown = (text) => `<div class="md">${blocks(String(text ?? "").replace(/\u0001/g, "").split(/\r?\n/), 0)}</div>`;

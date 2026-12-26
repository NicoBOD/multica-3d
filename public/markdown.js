// Mise en forme légère du Markdown de Multica (documents, consignes, commentaires).
// Le texte est échappé avant tout : aucun HTML venu d'un ticket n'est interprété.

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Un fichier joint : son adresse dans Multica, que le bureau sait relire lui-même.
const FILE = /^(?:https?:\/\/[^/\s]+)?\/api\/attachments\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/download(?:[?#].*)?$/i;
/** `kind` : « ! » pour une image, « !file » pour un fichier, vide pour un lien. */
function link(kind, label, href) {
  const id = FILE.exec(href)?.[1];
  if (id) return kind === "!" ? `<button type="button" class="md-img" data-ok data-file="${id}" data-name="${label}"><img src="/api/files/${id}" alt="${label}" loading="lazy" /></button>` : `<a class="md-file" href="/api/files/${id}?telecharger" download="${label}">${label || "Fichier joint"}</a>`;
  const to = /^mention:\/\/([a-z]+)\/([0-9a-f-]+|all)$/i.exec(href);
  if (to) return to[1] === "issue" ? `<a href="#t=${to[2]}">${label}</a>` : `<b class="at">${label}</b>`;
  const shown = label.replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
  return /^https?:/.test(href) ? `<a href="${href}" target="_blank" rel="noopener noreferrer">${shown || href}</a>` : `<b>${shown}</b>`;
}

function inline(raw) {
  const codes = [];
  return esc(raw).replace(/\u0001/g, "") // la marque des bouts mis de côté ne peut pas venir du texte
    .replace(/`([^`]+)`/g, (_, c) => `\u0001${codes.push(c) - 1}\u0001`)
    // Le nom d'un fichier peut contenir des crochets protégés : « rapport\[v2\].pdf ». Le lien fini est
    // mis de côté lui aussi : un « _ » de son adresse n'est pas de l'italique.
    .replace(/(!file|!)?\[((?:\\[^\n]|[^\]\\]){0,500})\]\(([^)\s]*)\)/g, (_, kind, label, href) => `\u0001${codes.push({ html: link(kind ?? "", label.replace(/\\([[\]()\\])/g, "$1"), href) }) - 1}\u0001`)
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(/(^|[\s(])[*_]([^*_\s][^*_]*)[*_](?=[\s).,;:!?]|$)/g, "$1<em>$2</em>")
    .replace(/\u0001(\d+)\u0001/g, (_, n) => codes[n].html ?? `<code>${codes[n]}</code>`)
    .replace(/\u0001(\d+)\u0001/g, (_, n) => `<code>${codes[n]}</code>`); // un bout de code dans le nom d'un lien
}

export function markdown(text) {
  const lines = String(text ?? "").replace(/\u0001/g, "").split("\n");
  const out = [];
  let para = [], list = null;
  const flush = () => {
    if (para.length) out.push(`<p>${para.map(inline).join("<br>")}</p>`);
    if (list) out.push(`<${list.tag}>${list.items.map((x) => `<li>${x}</li>`).join("")}</${list.tag}>`);
    para = [];
    list = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    let m;
    if ((m = /^\s*(```|~~~)/.exec(l))) {
      flush();
      const code = [];
      while (++i < lines.length && !lines[i].trim().startsWith(m[1])) code.push(lines[i]);
      out.push(`<pre>${esc(code.join("\n"))}</pre>`);
    } else if ((m = /^(#{1,6})\s+(.*)$/.exec(l))) {
      flush();
      const n = Math.min(6, m[1].length + 3); // sous les titres de la page
      out.push(`<h${n}>${inline(m[2])}</h${n}>`);
    } else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) {
      flush();
      out.push("<hr>");
    } else if ((m = /^\s*(?:([-*+])|\d+[.)])\s+(.*)$/.exec(l))) {
      const tag = m[1] ? "ul" : "ol";
      if (list?.tag !== tag) flush();
      if (para.length) flush();
      list ??= { tag, items: [] };
      const box = /^\[([ xX])\]\s+(.*)$/.exec(m[2]);
      list.items.push(box ? `<input type="checkbox" disabled${box[1] === " " ? "" : " checked"}> ${inline(box[2])}` : inline(m[2]));
    } else if (/^\s*\|.*\|\s*$/.test(l)) {
      flush();
      const rows = [];
      for (; i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i]); i++) if (!/^[\s|:-]+$/.test(lines[i])) rows.push(lines[i].trim().slice(1, -1).split("|").map((c) => inline(c.trim())));
      i--;
      out.push(`<div class="md-table"><table>${rows.map((r, k) => `<tr>${r.map((c) => (k ? `<td>${c}</td>` : `<th>${c}</th>`)).join("")}</tr>`).join("")}</table></div>`);
    } else if ((m = /^>\s?(.*)$/.exec(l))) {
      flush();
      const quote = [m[1]];
      while (/^>/.test(lines[i + 1] ?? "")) quote.push(lines[++i].replace(/^>\s?/, ""));
      out.push(`<blockquote>${quote.map(inline).join("<br>")}</blockquote>`);
    } else if (!l.trim()) flush();
    else if (list && /^\s{2,}/.test(l)) list.items[list.items.length - 1] += `<br>${inline(l.trim())}`;
    else {
      if (list) flush();
      para.push(l);
    }
  }
  flush();
  return `<div class="md">${out.join("")}</div>`;
}

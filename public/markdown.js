// Mise en forme légère du Markdown de Multica (documents, consignes, commentaires).
// Le texte est échappé avant tout : aucun HTML venu d'un ticket n'est interprété.

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function inline(raw) {
  const codes = [];
  return esc(raw)
    .replace(/`([^`]+)`/g, (_, c) => `\u0001${codes.push(c) - 1}\u0001`)
    .replace(/!?\[([^\]]*)\]\((mention:\/\/[^)\s]*|https?:\/\/[^)\s]+|[^)\s]*)\)/g, (_, label, href) =>
      (/^https?:/.test(href) ? `<a href="${href}" target="_blank" rel="noopener noreferrer">${label || href}</a>` : `<b>${label}</b>`))
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(/(^|[\s(])[*_]([^*_\s][^*_]*)[*_](?=[\s).,;:!?]|$)/g, "$1<em>$2</em>")
    .replace(/\u0001(\d+)\u0001/g, (_, n) => `<code>${codes[n]}</code>`);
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

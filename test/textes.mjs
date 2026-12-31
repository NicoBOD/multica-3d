// Les textes écrits dans un fichier JavaScript : guillemets et gabarits, sans les commentaires ni les expressions régulières.
const REGEX_AFTER = /(^|[=(,:;!&|?{}[+\n>]|\breturn|\btypeof)\s*$/;

/** Rend [{ line, text }] ; dans un gabarit, « ${…} » devient « … » et son contenu est lu à part. */
export function stringsOf(src) {
  const out = [];
  let i = 0, line = 1;
  const step = () => (src[i] === "\n" && line++, src[i++]);
  /** Lit du code jusqu'à la fin, ou jusqu'à l'accolade qui ferme un « ${ ». */
  function code(inside) {
    let depth = 0, before = "";
    while (i < src.length) {
      const c = src[i], two = src.slice(i, i + 2);
      if (two === "//") while (i < src.length && src[i] !== "\n") i++;
      else if (two === "/*") {
        while (i < src.length && src.slice(i, i + 2) !== "*/") step();
        i += 2;
      } else if (c === "/" && REGEX_AFTER.test(before)) {
        for (let box = false, first = true; i < src.length; first = false) {
          const d = step();
          if (d === "\\") i++;
          else if (d === "[") box = true;
          else if (d === "]") box = false;
          else if ((d === "/" && !box && !first) || d === "\n") break;
        }
        before = "x";
      } else if (c === '"' || c === "'") (text(c), (before = "x"));
      else if (c === "`") (template(), (before = "x"));
      else {
        if (c === "{") depth++;
        if (c === "}" && depth-- === 0 && inside) return;
        before = (before + step()).slice(-12);
      }
    }
  }
  function text(end) {
    const at = line;
    let s = "";
    for (i++; i < src.length && src[i] !== end; ) s += src[i] === "\\" ? (i++, step() === "n" ? "\n" : src[i - 1]) : step();
    i++;
    out.push({ line: at, text: s });
  }
  function template() {
    const at = line;
    let s = "";
    i++;
    while (i < src.length && src[i] !== "`") {
      if (src[i] === "\\") i++, (s += src[i] === "n" ? "\n" : src[i]), step();
      else if (src.slice(i, i + 2) === "${") (s += "…"), (i += 2), code(true), i++;
      else s += step();
    }
    i++;
    out.push({ line: at, text: s });
  }
  code(false);
  return out;
}

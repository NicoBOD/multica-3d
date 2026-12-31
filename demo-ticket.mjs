// La fiche ticket en démonstration : discussions en fils, images dessinées ici, sous-tickets, étapes
// d'une exécution qui avancent toutes seules. Tout est inventé.
// DEMO_WRITE=1 : les actions sur les tickets marchent aussi, en mémoire, jusqu'à l'arrêt.

import { writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { deflateSync } from "node:zlib";

import { ASKED } from "./demo-catalog.mjs";

const uid = (n, p) => `${p}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const iso = (ms) => new Date(ms).toISOString();
const MIN = 60_000, HOUR = 60 * MIN;

// ---------- images ----------
const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
const crc = (b) => {
  let c = 0xffffffff;
  for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
/** Une image PNG : fond uni, puis des formes [« r », x, y, largeur, hauteur, couleur] ou [« c », x, y, rayon, couleur]. */
function png(w, h, back, shapes) {
  const px = Buffer.alloc(h * (1 + w * 3)), hex = (c) => [16, 8, 0].map((s) => (c >> s) & 255);
  const dot = (x, y, c) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : c.forEach((v, k) => (px[y * (1 + w * 3) + 1 + x * 3 + k] = v)));
  const rect = (x, y, ww, hh, c) => {
    for (let j = 0; j < hh; j++) for (let i = 0; i < ww; i++) dot(x + i, y + j, c);
  };
  rect(0, 0, w, h, hex(back));
  for (const [kind, x, y, a, b, c] of shapes) {
    if (kind === "r") rect(x, y, a, b, hex(c));
    else for (let j = -a; j <= a; j++) for (let i = -a; i <= a; i++) if (i * i + j * j <= a * a) dot(x + i, y + j, hex(b));
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0), body.copy(out, 4), out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0), head.writeUInt32BE(h, 4), head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), chunk("IHDR", head), chunk("IDAT", deflateSync(px)), chunk("IEND", Buffer.alloc(0))]);
}
const line = (x, y, w, c = 0xc9d2cb, h = 8) => ["r", x, y, w, h, c];
/** Maquette d'une page d'accueil : bandeau, mer et soleil, trois actualités. */
const mockup = (sky) => png(960, 600, 0xf7f5ef, [
  ["r", 0, 0, 960, 56, 0xffffff], ["c", 44, 28, 14, 0x2f7d50], line(72, 24, 110, 0x2b3330), line(620, 24, 70), line(712, 24, 70), ["r", 820, 14, 110, 28, 0x2f7d50],
  ["r", 0, 56, 960, 280, sky], ["c", 700, 180, 54, 0xffe3a1], ["r", 0, 236, 960, 100, 0x3f8aa3], ["r", 0, 262, 960, 6, 0x6fb0c2], ["r", 0, 296, 960, 6, 0x6fb0c2], ["r", 0, 318, 960, 18, 0xecd9ac],
  line(60, 120, 330, 0xffffff, 26), line(60, 160, 250, 0xffffff, 26), line(60, 204, 200, 0xf3efe2, 10), ["r", 60, 240, 150, 36, 0x1e2522],
  ...[0, 1, 2].flatMap((k) => [["r", 60 + k * 290, 370, 260, 190, 0xffffff], ["r", 60 + k * 290, 370, 260, 96, [0xd9c59a, 0xa9c7a5, 0xe0ab93][k]], line(80 + k * 290, 486, 180, 0x2b3330, 10), line(80 + k * 290, 508, 210), line(80 + k * 290, 526, 150)]),
]);
/** La capture d'un petit graphique. */
const chart = () => png(720, 420, 0xffffff, [line(40, 34, 220, 0x2b3330, 12), line(40, 58, 150), ...[90, 160, 230, 300].map((y) => ["r", 40, y + 30, 640, 1, 0xe3e7e3]),
  ...[62, 84, 71, 118, 142, 137, 188, 214].flatMap((v, k) => [["r", 62 + k * 78, 372 - v, 40, v, k > 5 ? 0x2f7d50 : 0xb9c7bd]]), ["r", 40, 372, 640, 2, 0x8b948f]]);

export function createDemoSheet({ agents, tickets, catalog, base, workingAt, workOf, runId, clock, writable = false }) {
  const now = () => Date.now(), ago = (min) => iso(clock.start - min * MIN);
  const members = catalog(["workspace", "member", "list"]), me = members[0], squads = catalog(["squad", "list"]), props = catalog(["property", "list"]);
  const [design, writer, seo, reader] = [16, 2, 12, 9].map((i) => agents[i]);
  const at = (a) => `[@${a.name}](mention://agent/${a.id})`;

  // ---------- fichiers ----------
  const files = new Map(); // identifiant → { meta, data() }
  let made = 0;
  function addFile(filename, content_type, data) {
    const id = uid(9900 + made++, "f"), f = { id, filename, content_type, url: `https://fichiers.exemple.test/api/attachments/${id}/download`, markdown_url: `https://fichiers.exemple.test/api/attachments/${id}/download` };
    let body = null;
    const get = () => (body ??= typeof data === "function" ? data() : data);
    files.set(id, { ...f, get });
    return { ...f, get size_bytes() { return get().length; } };
  }
  const plan = addFile("maquette-accueil.png", "image/png", () => mockup(0x9cc7d8)), evening = addFile("accueil-soir.png", "image/png", () => mockup(0xe7a98a));
  const graph = addFile("visites-du-mois.png", "image/png", chart), notes = addFile("notes-de-relecture.txt", "text/plain", Buffer.from("Relecture de l’accueil\n\n- Raccourcir le titre\n- Dire le prix dès la première ligne\n- Une seule photo par actualité\n"));

  // ---------- discussions ----------
  const home = tickets.all.find((i) => i.title === "Refaire la page d’accueil");
  home.assignee_type = "agent", home.assignee_id = design.id;
  Object.assign(home, { due_date: iso(clock.start + 6 * 24 * HOUR).slice(0, 10), priority: "high", attachments: [plan], blocked_by: [], labels: catalog(["label", "list"]).slice(0, 2), description: `L’accueil doit dire en cinq secondes **où nous sommes** et **quoi faire cette semaine**.

![maquette-accueil.png](${plan.markdown_url})

## Ce qu’on garde

- Le bandeau avec la mer
- Les trois actualités, avec une photo chacune
- Le bouton « Venir », visible sans défiler

## À vérifier avant de terminer

| Écran | Qui regarde | Fait |
|---|---|---|
| Téléphone | ${at(reader)} | non |
| Grand écran | ${at(design)} | oui |

> Pas plus de 40 mots dans le bandeau : c’est la règle de la maison.

La lecture au clavier compte autant que l’image : \`Tab\` doit suivre l’ordre de la page.` });
  let n = 0;
  const say = (who, min, content, more = {}) => ({ id: uid(4000 + n++, "d"), type: "comment", author_type: who.user_id ? "member" : "agent", author_id: who.user_id ?? who.id, content, created_at: ago(min), updated_at: ago(min), revision: 1, parent_id: null, attachments: [], ...more });
  const threads = new Map();
  {
    const a = say(me, 1500, "On part de la maquette du haut. Je préfère une page courte : le reste ira dans « Venir »."), b = say(design, 1320, `Voici deux ambiances pour le bandeau, midi et soir. ${at(writer)} peut-il me donner un titre de six mots au plus ?`, { attachments: [evening], pinned_at: ago(1000) });
    const c = say(seo, 260, "Les visites montent depuis que l’accueil est plus léger. Voici le mois :", { attachments: [graph] }), d = say(members[1], 90, "Peut-on garder l’ancienne photo du port quelque part ?");
    threads.set(home.id, [a, say(design, 1440, "Compris. Trois blocs, pas un de plus.", { parent_id: a.id }), b,
      say(writer, 1290, "Je propose : **« La mer, à deux pas de vous »**. Six mots, et le mot « mer » arrive en premier.", { parent_id: b.id }), say(me, 1200, "Parfait, on garde celui-là.", { parent_id: b.id }), say(reader, 640, "J’ai relu les textes : trois détails à corriger, dans le fichier joint.", { parent_id: b.id, attachments: [notes] }),
      c, say(me, 240, "Très bien ! On compare de nouveau dans deux semaines.", { parent_id: c.id }), d, say(design, 34, "Oui : je la place en bas de la page « Histoire ». Je continue sur la version téléphone, et je te montre avant ce soir.", { parent_id: d.id })]);
  }
  // ---------- questions à choix et réglages proposés ----------
  const option = (id, label, description = "", recommended = false) => ({ id, label, ...(description ? { description } : {}), ...(recommended ? { recommended } : {}) });
  const asks = (who, min, text, questions, more = {}) => say(who, min, `${text}\n\n${questions.map((q) => `**${q.title}**\n${q.options.map((o) => `- ${o.label}`).join("\n")}`).join("\n\n")}`, { question: { text, questions: questions.map((q) => ({ type: "single", allow_other: true, ...q })) }, question_open: true, ...more });
  threads.get(home.id).push(asks(writer, 12, "Les textes de l’accueil sont prêts. Il me manque deux décisions avant de les poser.", [
    { id: "bouton", title: "Quel texte sur le bouton ?", options: [option("venir", "Venir", "Un seul mot, comme sur la maquette.", true), option("sejour", "Préparer mon séjour", "Plus clair, mais deux fois plus long.")] },
    { id: "actus", type: "multiple", title: "Quelles actualités en premier ?", options: [option("marche", "Le marché d’hiver"), option("phare", "La visite du phare"), option("sentier", "Le nouveau sentier")] },
  ]));
  {
    const last = threads.get(home.id).find((c) => c.content.startsWith("Je propose"));
    Object.assign(last, { reply_actions_text: last.content, reply_actions: [{ type: "set_status", status: "in_review" }, { type: "assign", assignee_type: "agent", assignee_id: reader.id }, { type: "resolve_thread" }] });
  }
  const talk = (i) => {
    if (i.id === base[3].id && !threads.has(i.id)) threads.set(i.id, [say(me, 700, "Reprends les chiffres de l’été pour le rapport, avec leur source."), asks(agents[3], 1, "Deux chiffres diffèrent selon les sources.", [
      { id: "chiffre", title: "Lequel je publie ?", options: [option("12", "12 % de visiteurs en plus", "Le chiffre de l’office du tourisme.", true), option("14", "14 % de visiteurs en plus", "Le chiffre des hôtels, sans les locations.")] },
    ], { id: ASKED })]);
    if (!threads.has(i.id)) {
      const k = Math.max(0, tickets.all.indexOf(i)), a = i.assignee_type === "agent" ? agents.find((x) => x.id === i.assignee_id) : agents[k % agents.length], older = agents[(k + 6) % agents.length];
      const ask = say(me, 900 + k * 7, "Commence par le résumé, puis la liste des **actions**."), later = say(older, 300 + k * 5, `J’ai trouvé un cas voisin dans un ancien ticket. À reprendre ici si ça t’aide, ${at(a)}.`);
      threads.set(i.id, [ask, say(a, 860 + k * 7, "Compris. Voici le plan :\n\n1. Relire les notes\n2. Écrire le résumé\n3. Te poser une question si un point manque", { parent_id: ask.id }), ...(k % 3 ? [later] : []), ...(k % 4 === 1 ? [say(members[1], 200 + k * 3, "Le titre me va.", { resolved_at: ago(100) })] : [])]);
    }
    return threads.get(i.id);
  };

  // ---------- exécutions ----------
  // Une exécution en cours avance d'une étape toutes les cinq secondes, sur ce modèle.
  const STEPS = [
    ["text", "Je reprends la version téléphone de l’accueil. D’abord, je relis la demande et la maquette."],
    ["tool", "Read", { file_path: "accueil/maquette.md" }], ["result", "# Accueil\n\n1. Bandeau\n2. Trois actualités\n3. Bouton « Venir »"],
    ["text", "Le bandeau prend trop de hauteur sur un petit écran : je le ramène à la moitié."],
    ["tool", "Edit", { file_path: "accueil/bandeau.css", description: "Bandeau moins haut sur téléphone" }], ["result", "1 fichier modifié."],
    ["tool", "Bash", { command: "npm run apercu -- --largeur 390", description: "Regarder la page en 390 pixels de large" }], ["result", "Aperçu prêt en 2,1 s\nHauteur avant le bouton : 412 px"],
    ["thinking", "Le bouton est visible sans défiler. Reste l’ordre des actualités."],
    ["text", "Le bouton « Venir » tient maintenant à l’écran. Je vérifie l’ordre de lecture au clavier."],
    ["tool", "Bash", { command: "npm test -- clavier", description: "Contrôler l’ordre de la touche Tab" }], ["result", "4 essais réussis"],
    ["text", "L’ordre est bon. Je passe à la photo suivante."],
    ["tool", "Read", { file_path: "accueil/photos/port.jpg" }], ["result", "Image de 1600 × 900"], ["text", "Je recadre la photo du port pour garder le phare."],
  ];
  const PLAIN = [
    ["text", "Je lis le ticket et les derniers messages, puis je prépare le travail."], ["tool", "Read", { file_path: "notes/demande.md" }], ["result", "Trois points à traiter, un seul est urgent."],
    ["text", "Je commence par le point urgent."], ["tool", "Bash", { command: "ls rapports/", description: "Voir les fichiers disponibles" }], ["result", "semaine.csv  mois.csv"],
    ["tool", "Read", { file_path: "rapports/mois.csv" }], ["result", "31 lignes lues"], ["thinking", "Deux chiffres diffèrent : je garde celui du rapport le plus récent."],
    ["tool", "Edit", { file_path: "notes/resume.md", description: "Écrire le résumé" }], ["result", "1 fichier modifié."], ["text", "Le résumé est écrit. Je relis avant de le publier dans le ticket."],
  ];
  const born = clock.start - 3 * MIN, extra = []; // exécutions lancées pendant la démonstration (DEMO_WRITE)
  // Une nouvelle toutes les demi-heures : une démonstration laissée allumée n'en garde pas une qui dure depuis des jours.
  let liveRun = null;
  const liveHome = () => {
    const nth = Math.max(0, Math.floor((now() - born) / (30 * MIN))), at = born + nth * 30 * MIN, id = uid(880_000 + nth, "e");
    return liveRun?.id === id ? liveRun : (liveRun = { id, agent_id: design.id, kind: "direct", status: "running", created_at: iso(at), started_at: iso(at + 2000), issue_id: home.id, can_supplement: true, trigger_summary: "Alice Démo : « Peut-on garder l’ancienne photo du port quelque part ? »", attribution: { initiator: { name: "Alice Démo" } } });
  };
  const guided = []; // consignes glissées : { run, at, text }
  const slotAt = () => clock.start + Math.floor((now() - clock.start) / MIN) * MIN - 30_000;
  const liveOf = (i) => [
    ...(i.id === home.id && !liveHome().stopped ? [liveHome()] : []), ...extra.filter((r) => r.issue_id === i.id && now() >= Date.parse(r.created_at)).map(({ until, ...r }) => (now() > until && r.status === "running" ? { ...r, status: "completed", completed_at: iso(until) } : r)),
    ...agents.filter((a) => workingAt(now()).has(a.id) && workOf(a.id) === i).map((a) => ({ id: runId(a.id, "aaaa"), agent_id: a.id, kind: "direct", status: "running", created_at: iso(slotAt()), started_at: iso(slotAt() + 2000), issue_id: i.id, can_supplement: true })),
  ];
  function messages(id) {
    const script = id === liveHome().id ? STEPS : PLAIN, known = id === liveHome().id ? liveHome() : extra.find((r) => r.id === id), begun = known ? Date.parse(known.started_at) : slotAt();
    const until = Math.min(now(), known?.until ?? Infinity, known?.stopped ?? Infinity), count = Math.min(400, 1 + Math.max(0, Math.floor((until - begun) / 5000)));
    const out = Array.from({ length: count }, (_, k) => {
      const [type, a, b] = script[k % script.length];
      return { seq: k + 1, created_at: iso(begun + k * 5000), ...(type === "tool" ? { type: "tool_use", tool: a, input: b } : type === "result" ? { type: "tool_result", output: a } : { type, content: a }) };
    });
    for (const g of guided.filter((x) => x.run === id)) out.push({ seq: out.length + 1, created_at: iso(g.at), type: "text", content: `Consigne reçue : « ${g.text} » J’en tiens compte à partir de maintenant.` });
    return out;
  }

  // ---------- écrire en mémoire ----------
  const flags = (args, name) => args.flatMap((x, k) => (x === name ? [args[k + 1]] : String(x).startsWith(`${name}=`) ? [x.slice(name.length + 1)] : []));
  const flag = (args, name) => flags(args, name)[0];
  const attach = (args) => flags(args, "--attachment").map((p) => {
    const data = readFileSync(p), ext = /\.(png|jpe?g|gif|webp)$/i.exec(p)?.[1].toLowerCase();
    return addFile(basename(p), ext ? `image/${ext.replace("jpg", "jpeg")}` : "application/octet-stream", data);
  });
  const history = new Map(); // ticket → événements ajoutés
  const note = (i, action, from, to) => history.set(i.id, [...(history.get(i.id) ?? []), { type: "activity", action, actor_type: "member", actor_id: me.user_id, actor_name: me.name, created_at: iso(now()), details: { from, to } }]);
  const wake = (i, a, wait = 3000, stay = 40_000) => {
    const t = now() + wait, r = { id: uid(8900 + extra.length, "e"), agent_id: a.id, kind: "direct", status: "running", created_at: iso(t), started_at: iso(t), issue_id: i.id, can_supplement: true, until: t + stay };
    extra.push(r);
    talk(i).push(say(a, (clock.start - t - stay) / MIN, "C’est fait. J’ai tenu compte de ton message ; dis-moi si un détail te gêne.", { parent_id: null }));
  };
  /** Les autres tickets de la même colonne, dans l'ordre. */
  const column = (i) => tickets.all.filter((x) => x.status === i.status && x !== i).sort((x, y) => x.position - y.position);
  function write(args) {
    const [, b, c, d] = args, i = tickets.find(["comment", "label", "property"].includes(b) ? d : c);
    const touch = (x) => Object.assign(x, { updated_at: iso(now()), last_activity_at: iso(now()) });
    const quiet = args.includes("--no-start");
    if (b === "comment" && c === "add" && i) {
      const content = readFileSync(flag(args, "--content-file"), "utf8"), live = liveOf(i)[0], steer = args.includes("--steer-active") && live;
      const made = say(me, (clock.start - now()) / MIN, content, { parent_id: flag(args, "--parent") ?? null, attachments: attach(args) });
      talk(i).push(made), touch(i);
      const called = [...content.matchAll(/mention:\/\/(agent|squad)\/([0-9a-f-]+)/g)].map((m) => agents.find((a) => a.id === (m[1] === "squad" ? squads.find((s) => s.id === m[2])?.leader_id : m[2]))).filter(Boolean);
      if (steer) guided.push({ run: live.id, at: now(), text: content.split("\n\n---\n")[0].slice(0, 200) });
      else if (!content.startsWith("/note")) for (const a of called.length ? called : i.assignee_type === "agent" && !made.parent_id ? [agents.find((x) => x.id === i.assignee_id)] : []) wake(i, a);
      return { ...made, trigger_outcomes: steer ? [{ target_type: "agent", target_id: live.agent_id, status: "steered" }] : called.map((a) => ({ target_type: "agent", target_id: a.id, status: "enqueued" })) };
    }
    if (b === "comment") {
      const all = [...threads.values()].flat(), x = all.find((y) => y.id === d);
      if (!x) return undefined;
      if (c === "delete") Object.assign(x, { deleted_at: iso(now()), content: "", attachments: [] });
      else if (c === "update") Object.assign(x, { content: readFileSync(flag(args, "--content-file"), "utf8"), updated_at: iso(now()), revision: x.revision + 1 });
      else Object.assign(x, { pin: { pinned_at: iso(now()) }, unpin: { pinned_at: null }, resolve: { resolved_at: iso(now()) }, unresolve: { resolved_at: null } }[c]);
      return x;
    }
    if (b === "create") {
      const parent = flag(args, "--parent"), who = flag(args, "--assignee-id"), pics = attach(args), file = flag(args, "--description-file");
      const type = agents.some((a) => a.id === who) ? "agent" : squads.some((s) => s.id === who) ? "squad" : who ? "member" : null;
      const k = tickets.all.length, x = { id: uid(3000 + k, "c"), identifier: `DEMO-${400 + k}`, title: flag(args, "--title"), description: [(file ? readFileSync(file, "utf8") : ""), ...pics.map((p) => `${p.content_type.startsWith("image/") ? "!" : "!file"}[${p.filename}](${p.markdown_url})`)].join("\n\n").trim(), attachments: pics, status: flag(args, "--status") ?? "todo", priority: flag(args, "--priority") ?? "none", assignee_type: type, assignee_id: who ?? null, creator_type: "member", creator_id: me.user_id, project_id: flag(args, "--project") ?? null, parent_issue_id: parent ? tickets.find(parent)?.id : null, due_date: flag(args, "--due-date") ?? null, start_date: null, labels: [], properties: {}, blocked_count: 0, position: k, created_at: iso(now()) };
      tickets.all.push(touch(x)), threads.set(x.id, []);
      if (type === "agent" && !quiet && x.status !== "backlog") wake(x, agents.find((a) => a.id === who));
      return x;
    }
    if (b === "cancel-task") {
      const r = c === liveHome().id ? liveHome() : extra.find((x) => x.id === c);
      if (r) Object.assign(r, { status: "cancelled", stopped: now(), completed_at: iso(now()) });
      return { id: c };
    }
    if (b === "batch" && c === "update") {
      const end = args.findIndex((x, k) => k > 2 && x.startsWith("--")), to = flag(args, "--status");
      return { results: args.slice(3, end).map((id) => {
        const x = tickets.find(id), who = flag(args, "--assignee-id"), hush = quiet ? ["--no-start"] : [];
        if (!x) return { issue_id: id, outcome: "skipped", message: "Ticket introuvable." };
        if (to) write(["issue", "status", id, to, ...(who ? ["--no-start"] : hush)]); // un seul départ : celui qu'on choisit
        if (who || args.includes("--unassign")) write(["issue", "assign", id, ...(who ? ["--to-id", who] : ["--unassign"]), ...hush]);
        if (args.includes("--clear-labels")) x.labels = [];
        for (const [name, verb] of [["--remove-label", "remove"], ["--add-label", "add"]]) for (const l of flags(args, name)) write(["issue", "label", verb, id, l]);
        for (const p of flags(args, "--property")) write(["issue", "property", "set", id, `--name=${p.split("=")[0]}`, `--value=${p.slice(p.indexOf("=") + 1)}`]);
        for (const p of flags(args, "--unset-property")) write(["issue", "property", "unset", id, `--name=${p}`]);
        write(["issue", "update", id, ...args.slice(end)]);
        return { issue_id: x.id, identifier: x.identifier, outcome: "updated" };
      }) };
    }
    if (!i) return undefined;
    if (b === "status") {
      const from = i.status;
      note(i, "status_changed", from, d), (i.status = d);
      if (from !== d) i.position = Math.min(0, ...column(i).map((x) => x.position)) - 1; // comme Multica : en haut de sa nouvelle colonne
      if (!quiet && from === "backlog" && i.assignee_type === "agent") wake(i, agents.find((a) => a.id === i.assignee_id));
    } else if (b === "assign") {
      const who = flag(args, "--to-id") ?? null, type = !who ? null : agents.some((a) => a.id === who) ? "agent" : squads.some((s) => s.id === who) ? "squad" : "member";
      Object.assign(i, { assignee_type: type, assignee_id: who }), note(i, "assignee_changed", null, null);
      if (type === "agent" && !quiet) wake(i, agents.find((a) => a.id === who));
    } else if (b === "reorder") {
      const near = flag(args, "--before") ?? flag(args, "--after"), list = column(i), k = list.findIndex((x) => x.id === near);
      if (near && k < 0) return undefined;
      const at = args.includes("--top") ? 0 : args.includes("--bottom") ? list.length : k + (args.includes("--after") ? 1 : 0), up = list[at - 1]?.position, down = list[at]?.position;
      i.position = up === undefined ? (down ?? 1) - 1 : down === undefined ? up + 1 : (up + down) / 2;
    } else if (b === "rerun") wake(i, agents.find((a) => a.id === i.assignee_id) ?? design);
    else if (b === "label" && ["add", "remove"].includes(c)) {
      const l = catalog(["label", "list"]).find((x) => x.id === args[4]), rest = i.labels.filter((x) => x.id !== args[4]);
      i.labels = c === "add" && l ? [...rest, l] : rest;
    } else if (b === "property" && ["set", "unset"].includes(c)) {
      const p = props.find((x) => x.id === flag(args, "--name")), v = flag(args, "--value");
      if (!p) return undefined;
      i.properties = { ...i.properties };
      if (c === "unset") delete i.properties[p.id];
      else i.properties[p.id] = p.type === "select" ? p.config.options.find((o) => o.id === v || o.name === v)?.id : v; // la vraie commande accepte les deux
    } else if (b === "update") {
      for (const [k, name] of [["title", "--title"], ["priority", "--priority"], ["project_id", "--project"], ["due_date", "--due-date"], ["start_date", "--start-date"]]) if (flag(args, name) !== undefined) note(i, `${k.replace(/_(id|date)$/, (_, x) => (x === "date" ? "_date" : ""))}_changed`, i[k], flag(args, name)), (i[k] = flag(args, name) || null);
      if (flag(args, "--description") !== undefined) i.description = flag(args, "--description");
      if (flag(args, "--description-file")) i.description = readFileSync(flag(args, "--description-file"), "utf8");
      const pics = attach(args);
      if (pics.length) i.attachments = [...(i.attachments ?? []), ...pics], (i.description = [i.description, ...pics.map((p) => `${p.content_type.startsWith("image/") ? "!" : "!file"}[${p.filename}](${p.markdown_url})`)].join("\n\n"));
    } else return undefined;
    return touch(i);
  }

  /** Répondre à une question à choix, ou la fermer : la même API que Multica, en mémoire. */
  function decide(path, body) {
    const [, id, act] = /^\/api\/comments\/([^/]+)\/question-(answer|dismiss)$/.exec(path) ?? [], oops = (status, data) => Object.assign(new Error("Refusé."), { status, simple: true, data });
    const i = [...tickets.all, ...base].find((x) => talk(x).some((c) => c.id === id)), q = i && talk(i).find((c) => c.id === id);
    if (!q?.question) throw oops(404);
    if (q.question_answered_at) throw oops(409, { question: q });
    Object.assign(q, { question_answered_at: iso(now()), question_open: false });
    if (act === "dismiss") return Object.assign(q, { question_dismissed: true });
    const made = say(me, (clock.start - now()) / MIN, "Answered the question:", { parent_id: q.id, question_answer: { question_comment_id: q.id, ...body } });
    q.question_answer_comment_id = made.id;
    talk(i).push(made);
    wake(i, agents.find((a) => a.id === q.author_id));
    return { question: q, answer: made, agent_started: true };
  }

  /** Réponse simulée, ou undefined si la commande n'est pas pour ce module. */
  return Object.assign(async function answer(args) {
    const [a, b, c, d] = args;
    if (a === "attachment" && b === "download") {
      const f = files.get(c), dir = flag(args, "--output-dir");
      if (!f) throw Object.assign(new Error("Fichier introuvable dans la démonstration."), { status: 404, stderr: "" });
      await writeFile(join(dir, f.filename), f.get());
      return "";
    }
    if (a !== "issue") return undefined;
    if (b === "comment" && c === "list") {
      const i = tickets.find(d);
      return i && talk(i).filter((x) => Date.parse(x.created_at) <= now() + 500).map((x) => ({ ...x }));
    }
    if (c === "list" && (b === "label" || b === "property")) {
      const i = tickets.find(d);
      if (b === "label") return i?.labels;
      return i?.properties && props.filter((p) => i.properties[p.id] !== undefined).map((p) => ({ property_id: p.id, name: p.name, type: p.type, value: i.properties[p.id], display: p.config?.options?.find((o) => o.id === i.properties[p.id])?.name ?? i.properties[p.id] }));
    }
    if (b === "get") {
      const i = tickets.find(c), brief = ({ id, identifier, title, status }) => ({ id, identifier, title, status });
      if (!i) return undefined;
      const waits = i.blocked_by ?? (i.status === "blocked" ? [{ ...brief(tickets.all[(tickets.all.indexOf(i) + 5) % tickets.all.length]), via: "manual", closed: false }] : []);
      return { ...i, description_revision: 3, attachments: i.attachments ?? [], blocked_by: waits, blocking: i.id === home.id ? [brief(tickets.all.find((x) => x.title === "Traduire la page des tarifs"))] : [] };
    }
    if (b === "children") {
      const i = tickets.find(c), kids = i ? tickets.all.filter((x) => x.parent_issue_id === i.id) : [];
      return { total: kids.length, stages: [], unstaged: kids };
    }
    if (b === "runs") {
      const i = tickets.find(c);
      if (!i) return undefined;
      const old = [40, 300, 1400].map((min, k) => ({ id: uid(8700 + tickets.all.indexOf(i) * 4 + k, "e"), agent_id: (k === 1 ? agents[(tickets.all.indexOf(i) + 6) % agents.length] : agents.find((x) => x.id === i.assignee_id) ?? agents[tickets.all.indexOf(i) % agents.length]).id, kind: "direct", status: k === 2 && tickets.all.indexOf(i) % 5 === 1 ? "failed" : "completed", failure_reason: k === 2 && tickets.all.indexOf(i) % 5 === 1 ? "Démo : l’outil n’a pas répondu à temps." : undefined, created_at: ago(min), started_at: ago(min), completed_at: ago(min - 4 - k * 3), issue_id: i.id, trigger_summary: ["Commentaire de Camille Exemple", "Mention dans la discussion", "Ticket attribué"][k] }));
      return [...liveOf(i).reverse(), ...old];
    }
    if (b === "run-messages") {
      const live = c === liveHome().id || extra.some((r) => r.id === c) || String(c).slice(24, 28) === "aaaa" || /aaaa/.test(String(c));
      if (!live) return undefined;
      const since = Number(flag(args, "--since")) || 0;
      return messages(c).filter((m) => m.seq > since);
    }
    if (b === "timeline") {
      const i = tickets.find(c);
      if (!i) return undefined;
      const one = (min, action, who, details = {}) => ({ type: "activity", action, actor_type: who.user_id ? "member" : "agent", actor_id: who.user_id ?? who.id, actor_name: who.name, created_at: ago(min), details });
      const doer = agents.find((x) => x.id === i.assignee_id) ?? design;
      return [one(1600, "created", me), one(1590, "assignee_changed", me), one(1480, "status_changed", doer, { from: "todo", to: "in_progress" }), one(1100, "priority_changed", members[1], { from: "medium", to: i.priority }), one(620, "label_added", doer), one(400, "due_date_changed", me, { to: i.due_date }), ...(i.status !== "in_progress" ? [one(60, "status_changed", doer, { from: "in_progress", to: i.status })] : []), ...(history.get(i.id) ?? [])];
    }
    // Relire après avoir écrit : la réponse toute faite de la démonstration ne suit pas les changements.
    if (writable && ["label", "property"].includes(b) && c === "list") {
      const i = tickets.find(d), named = (p, v) => p.config?.options?.find((o) => o.id === v)?.name ?? v;
      return i && (b === "label" ? i.labels ?? [] : props.filter((p) => i.properties?.[p.id] !== undefined).map((p) => ({ property_id: p.id, name: p.name, type: p.type, value: i.properties[p.id], display: named(p, i.properties[p.id]) })));
    }
    return writable ? write(args) : undefined;
  }, { decide, threads });
}

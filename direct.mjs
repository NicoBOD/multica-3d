// Écoute de Multica en direct : son flux d'événements (/ws) dit ce qui change au moment où cela change,
// au lieu de relire tout le temps. En option, avec le jeton de multica-api.mjs ; la relecture reste en secours.

import { isId } from "./multica-api.mjs";

const id = (v) => (isId(v) ? v : undefined);
/** Retire les champs absents. */
const tidy = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const word = (v) => (typeof v === "string" && /^[a-z_]{1,40}$/.test(v) ? v : undefined);

/**
 * Un événement de Multica → ce que les pages en savent : { type, issueId, runId, agentId, sessionId… }, avec
 * type parmi issue, comment, run, steps, inbox, chat. Des numéros seulement : aucun texte ne passe par ici.
 * inner : utile au serveur, pas aux pages. null : sans intérêt.
 */
export function translate(event) {
  const kind = event?.type, p = event?.payload && typeof event.payload === "object" ? event.payload : {};
  if (typeof kind !== "string") return null;
  const [family, what = ""] = kind.split(":"), action = word(what.replaceAll("-", "_"));
  const issueId = id(p.issue?.id) ?? id(p.issue_id) ?? id(p.comment?.issue_id) ?? id(p.item?.issue_id);
  const run = { runId: id(p.task_id), agentId: id(p.agent_id), sessionId: id(p.chat_session_id) };
  if (kind === "task:message" || kind === "task:progress") return run.runId ? tidy({ type: "steps", issueId, ...run, seq: Number.isInteger(p.seq) ? p.seq : undefined }) : null;
  if (family === "task") return ["usage", "owner_completed"].includes(what) || !run.runId ? null : tidy({ type: "run", action, issueId, ...run, status: word(p.status) });
  if (/^issue(_metadata|_attachments|_labels|_properties|_reaction)?$/.test(family)) return issueId ? tidy({ type: "issue", action, issueId, status: word(p.issue?.status) }) : null;
  if (family === "comment" || family === "reaction") return issueId ? tidy({ type: "comment", action, issueId, commentId: id(p.comment?.id) ?? id(p.comment_id) }) : null;
  if (family === "inbox" || family === "issue_unread") return tidy({ type: "inbox", action, issueId });
  if (family === "chat") return run.sessionId ? tidy({ type: "chat", action, ...run }) : null;
  if (["autopilot", "agent", "project", "squad", "issue_status"].includes(family)) return tidy({ type: family, action, inner: true, agentId: id(p.agent_id) ?? id(p.agent?.id), scheduleId: id(p.autopilot_id) ?? id(p.autopilot?.id) });
  return null;
}

/** Les étapes d'une exécution arrivent en rafale : une annonce par seconde et par exécution suffit aux pages. */
export function createRelay({ send, everyMs = 1000, setTimer = setTimeout, now = () => Date.now() }) {
  const lately = new Map(); // exécution → { at, timer, last }
  return (ev) => {
    if (ev.type !== "steps") return send(ev);
    const hit = lately.get(ev.runId) ?? { at: -Infinity, timer: null, last: null }, left = hit.at + everyMs - now();
    lately.delete(ev.runId), lately.set(ev.runId, hit);
    if (lately.size > 500) for (const [k, v] of lately) if (!v.timer) { lately.delete(k); break; }
    if (left <= 0 && !hit.timer) return (hit.at = now()), send(ev);
    hit.last = ev;
    hit.timer ??= setTimer(() => {
      hit.timer = null, hit.at = now();
      send(hit.last);
    }, Math.max(left, 0));
  };
}

const PING = 30_000, MUTE = 75_000; // Multica répond « pong » : un long silence veut dire que la ligne est coupée
const REFUSED_WAIT = 15 * 60_000;
/** Attente avant l'essai n (0, 1, 2…) : 1 s, 2 s, 4 s… jusqu'à une minute, un peu au hasard. */
export const backoff = (n, random = Math.random) => Math.round(Math.min(60_000, 1000 * 2 ** Math.min(n, 6)) * (0.8 + random() * 0.4));

/**
 * Reste relié au flux d'un espace de travail. onEvent reçoit chaque événement traduit ; onState(état, phrase)
 * suit la liaison : « on », « waiting » (nouvel essai en cours), « refused » (jeton refusé), « off » (impossible ici).
 */
export function createDirect({ url, token, workspace, onEvent, onState = () => {}, log = console.error, Socket = globalThis.WebSocket, wait = backoff, pingMs = PING, muteMs = MUTE, refusedMs = REFUSED_WAIT }) {
  const address = `${url.replace(/^http/, "ws")}/ws?workspace_id=${encodeURIComponent(workspace)}&client_platform=multica-3d`;
  let socket = null, tries = 0, timer = null, beat = null, heardAt = 0, state = null, closed = false, odd = 0;
  const say = (next, text = "") => {
    if (state === next) return;
    state = next;
    onState(next, text);
  };

  function open() {
    clearTimeout(timer);
    if (closed) return;
    let ws, upAt = 0, refused = "";
    try {
      ws = socket = new Socket(address);
    } catch {
      return void say("off", "L’adresse de Multica ne permet pas l’écoute en direct.");
    }
    let over = false;
    const end = () => { // une seule fin par essai, quel que soit l'ordre de « error » et « close »
      if (over) return;
      over = true;
      clearInterval(beat), clearTimeout(slow);
      try {
        ws.close();
      } catch {}
      if (closed || socket !== ws) return;
      if (upAt && Date.now() - upAt > 30_000) tries = 0; // la ligne avait tenu : on repart de zéro
      say(refused ? "refused" : "waiting", refused || "Multica en direct est coupé, nouvel essai bientôt.");
      timer = setTimeout(open, refused ? refusedMs : wait(tries++));
      timer.unref?.();
    };
    const slow = setTimeout(end, 15_000); // ni acceptée ni refusée : on n'attend pas pour toujours
    slow.unref?.();
    ws.onopen = () => {
      heardAt = Date.now();
      ws.send(JSON.stringify({ type: "auth", payload: { token } })); // premier message attendu : le jeton, jamais dans l'adresse
    };
    ws.onerror = end;
    ws.onclose = end;
    ws.onmessage = ({ data }) => {
      heardAt = Date.now();
      let msg = null;
      try {
        msg = typeof data === "string" ? JSON.parse(data) : null;
      } catch {}
      if (!msg || typeof msg !== "object") {
        if (!odd++) log("écoute en direct : un message illisible de Multica est ignoré.");
        return;
      }
      if (!upAt) {
        if (msg.type === "auth_ack") {
          upAt = Date.now();
          clearTimeout(slow);
          beat = setInterval(() => (Date.now() - heardAt > muteMs ? end() : ws.send('{"type":"ping"}')), pingMs);
          beat.unref?.();
          say("on");
        } else if (typeof msg.error === "string") {
          // Seul un refus du jeton ou de l'accès est durable ; une panne de vérification se retente vite.
          if (!/failed|timeout/i.test(msg.error)) refused = /member|workspace/i.test(msg.error) ? "Ce jeton d’accès ne va pas avec cet espace de travail." : "Multica refuse le jeton d’accès : il a expiré, ou il a été supprimé.";
          end();
        }
        return;
      }
      const ev = translate(msg);
      if (ev) onEvent(ev);
    };
  }

  return {
    start() {
      if (!Socket) return void say("off", "L’écoute en direct demande Node 22 ou plus récent. Le reste marche comme avant.");
      open();
    },
    stop() {
      closed = true;
      clearTimeout(timer), clearInterval(beat);
      try {
        socket?.close();
      } catch {}
    },
    get on() {
      return state === "on";
    },
  };
}

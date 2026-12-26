// Faux serveur de Multica pour les essais : le flux /ws (protocole WebSocket écrit ici, trames de texte
// courtes seulement) et les adresses que l'on donne. Aucun vrai jeton, aucune vraie adresse.
import { createHash } from "node:crypto";
import { createServer } from "node:http";

export const TOKEN = "mul_essai_0123456789abcdef", WORKSPACE = "11111111-2222-4333-8444-555555555555";

const frame = (text, op = 1) => {
  const b = Buffer.from(text), n = b.length;
  const head = n < 126 ? Buffer.from([0x80 | op, n]) : n < 65536 ? Buffer.from([0x80 | op, 126, n >> 8, n & 255]) : null;
  return Buffer.concat([head, b]);
};
export async function fakeMultica({ routes = async () => null, token = TOKEN, mute = false, port = 0 } = {}) {
  const lines = new Set(), asked = [], hello = [];
  let refuse = null;
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const d of req) body += d;
    asked.push({ method: req.method, url: req.url, auth: req.headers.authorization, workspace: req.headers["x-workspace-id"], body: body ? JSON.parse(body) : null });
    const reply = (status, value, headers = {}) => res.writeHead(status, { "content-type": "application/json", ...headers }).end(value === null ? undefined : typeof value === "string" ? value : JSON.stringify(value));
    if (req.headers.authorization !== `Bearer ${token}`) return reply(401, { error: "invalid token" });
    if (!(await routes({ method: req.method, path: req.url, body: body ? JSON.parse(body) : null, reply }))) reply(404, { error: "not found" });
  });
  server.on("upgrade", (req, socket) => {
    hello.push({ url: req.url, origin: req.headers.origin });
    const key = createHash("sha1").update(`${req.headers["sec-websocket-key"]}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${key}\r\n\r\n`);
    socket.on("error", () => {});
    let buf = Buffer.alloc(0), known = false;
    socket.on("data", (d) => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 2) {
        let n = buf[1] & 127, at = 2;
        if (n === 126) (n = buf.readUInt16BE(2)), (at = 4);
        if (buf.length < at + 4 + n) return;
        const mask = buf.subarray(at, at + 4), data = Buffer.from(buf.subarray(at + 4, at + 4 + n)).map((x, i) => x ^ mask[i % 4]), op = buf[0] & 15;
        buf = buf.subarray(at + 4 + n);
        if (op === 8) return socket.end();
        if (op !== 1) continue;
        const msg = JSON.parse(data.toString());
        if (msg.type === "ping" && !mute) socket.write(frame('{"type":"pong"}'));
        if (known || msg.type !== "auth") continue;
        if (refuse ?? (msg.payload.token !== token && '{"error":"invalid token"}')) return socket.write(frame(refuse ?? '{"error":"invalid token"}')), socket.end();
        known = true;
        lines.add(socket);
        socket.on("close", () => lines.delete(socket));
        socket.write(frame('{"type":"auth_ack"}'));
      }
    });
  });
  await new Promise((ok) => server.listen(port, "127.0.0.1", ok));
  return {
    url: `http://127.0.0.1:${server.address().port}`, asked, hello, lines,
    send: (value) => lines.forEach((l) => l.write(frame(typeof value === "string" ? value : JSON.stringify(value)))),
    cut: () => lines.forEach((l) => l.destroy()),
    refuse: (text) => (refuse = text),
    stop: () => new Promise((ok) => (lines.forEach((l) => l.destroy()), server.close(ok), server.closeAllConnections())),
  };
}

import assert from "node:assert/strict";
import { test } from "node:test";
import "./three.mjs";

const { FORMATS, fileName, fit, sizeOf, videoTypes } = await import("../public/photo.js");
const { drawFrame, drawVeil, frameWidth } = await import("../public/photo-draw.js");

test("tailles : le bon rapport, des nombres pairs, et 1080 × 1920 pour un Reel", () => {
  assert.deepEqual(sizeOf("vertical", "video", "belle"), [1080, 1920]);
  assert.deepEqual(sizeOf("vertical", "video", "eco"), [720, 1280]);
  for (const [k, f] of Object.entries(FORMATS)) for (const kind of ["photo", "video"]) for (const q of ["eco", "legere", "belle", "maximale", "inconnue"]) {
    const [w, h] = sizeOf(k, kind, q);
    assert.ok(w % 2 === 0 && h % 2 === 0 && Math.min(w, h) >= 720 && Math.abs(w / h - f.w / f.h) < 0.005, `${k} ${kind} ${q} : ${w}×${h}`);
  }
});

test("l’aperçu tient toujours dans la place libre, au bon format", () => {
  for (const k of Object.keys(FORMATS)) for (const [W, H] of [[1200, 700], [360, 500], [900, 200]]) {
    const [w, h] = fit(k, W, H);
    assert.ok(w <= W && h <= H && w > 0 && h > 0);
    assert.ok(Math.abs(w / h - FORMATS[k].w / FORMATS[k].h) < 0.03);
  }
});

test("le MP4 passe avant le WebM, et un vieux navigateur est reconnu", () => {
  const knows = (...list) => ({ isTypeSupported: (t) => list.some((l) => t.startsWith(l)) });
  assert.match(videoTypes(knows("video/webm", "video/mp4"))[0], /^video\/mp4/);
  assert.match(videoTypes(knows("video/webm"))[0], /^video\/webm/);
  assert.deepEqual(videoTypes(knows()), []);
  assert.deepEqual(videoTypes(undefined), []);
  assert.equal(fileName(new Date(2026, 11, 26, 9, 5), "png"), "multica-3d-2026-12-26-09h05.png");
});

test("le cadre reste au bord, et l’écran neutre n’écrit aucun ticket", () => {
  const texts = [], rects = [];
  const x = new Proxy({}, { get: (o, k) => o[k] ?? ((...a) => (k === "fillText" ? texts.push(a[0]) : k === "strokeRect" ? rects.push(a) : null)), set: (o, k, v) => ((o[k] = v), true) });
  drawFrame(x, 1080, 1920);
  assert.ok(frameWidth(1080, 1920) < 1080 * 0.05, "discret");
  for (const [l, t, w, h] of rects) assert.ok(l >= 0 && t >= 0 && l + w <= 1080 && t + h <= 1920);
  const board = { canvas: { width: 800, height: 450, getContext: () => x }, tex: {} };
  drawVeil(board, { bg: "#000", head: "#fff", row: "#111", dim: "#222", code: ["#a", "#b"] });
  assert.deepEqual(texts, ["Multica 3D"]);
  assert.equal(board.tex.needsUpdate, true);
});

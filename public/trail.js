// Un trajet en ligne brisée, parcouru à la distance d : trail(points).at(d) → { x, y, z, a } (a = cap,
// 0 vers -z comme les personnages). Sert au coursier, au dromadaire et aux scènes du jour.
export function trail(points) {
  const pts = points.filter((p, i) => !i || Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1], p[2] - points[i - 1][2]) > 0.01), far = [0];
  for (let i = 1; i < pts.length; i++) far.push(far[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
  const length = far.at(-1), out = { x: 0, y: 0, z: 0, a: 0 };
  return {
    length,
    points: pts,
    at(d) {
      d = Math.max(0, Math.min(length, d));
      let i = 1;
      while (i < pts.length - 1 && far[i] < d) i++;
      if (pts.length < 2) return Object.assign(out, { x: pts[0][0], y: pts[0][1], z: pts[0][2], a: 0 });
      const p = pts[i - 1], q = pts[i], k = (d - far[i - 1]) / (far[i] - far[i - 1] || 1);
      return Object.assign(out, { x: p[0] + (q[0] - p[0]) * k, y: p[1] + (q[1] - p[1]) * k, z: p[2] + (q[2] - p[2]) * k, a: Math.atan2(p[0] - q[0], p[2] - q[2]) });
    },
  };
}

/** Prévient la page qu'il se passe quelque chose (les sons, par exemple) : « bureau:chat », « bureau:colis »… */
export const tell = (name, detail) => globalThis.dispatchEvent?.(new CustomEvent(`bureau:${name}`, { detail }));

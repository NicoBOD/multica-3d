// L'allure des bêtes, sans dessin : où se pose chaque pied, et comment la patte se plie pour y aller.
// Un pied à terre recule exactement à la vitesse du corps, donc il ne glisse pas.

/** Décalage de chaque patte dans le cycle (0…1) : avant gauche, avant droite, arrière gauche, arrière droite. */
export const GAITS = {
  marche: { phase: [0.25, 0.75, 0, 0.5], duty: 0.64 },
  amble: { phase: [0.14, 0.64, 0, 0.5], duty: 0.62 }, // le dromadaire : les deux pattes d'un côté presque ensemble
  trot: { phase: [0, 0.5, 0.5, 0], duty: 0.47 },
};

/**
 * Place du pied par rapport à l'aplomb de la hanche. cycle = tours accomplis, stride = distance
 * parcourue en un tour. z négatif = devant. → [z, hauteur]
 */
export function footAt(cycle, stride, lift, duty) {
  const u = ((cycle % 1) + 1) % 1, half = (stride * duty) / 2;
  if (u < duty) return [-half + (u / duty) * half * 2, 0];
  const k = (u - duty) / (1 - duty), s = k * k * (3 - 2 * k);
  return [half - s * half * 2, Math.sin(k * Math.PI) * lift * (1 - k * 0.25)];
}

/**
 * Patte à deux os qui vise un pied situé à (z, y) de la hanche (y négatif vers le bas).
 * bend = 1 : le genou part devant (patte avant) ; −1 : le jarret part derrière (patte arrière).
 * → [angle du haut, angle du bas par rapport au haut], autour de x ; positif = vers l'avant (−z).
 */
export function reachLeg(z, y, upper, lower, bend) {
  const far = upper + lower - 1e-4, near = Math.abs(upper - lower) + 1e-3, d = Math.min(far, Math.max(near, Math.hypot(z, y))), aim = Math.atan2(-z, -y);
  const hip = Math.acos(Math.min(1, Math.max(-1, (upper * upper + d * d - lower * lower) / (2 * upper * d)))), knee = Math.PI - Math.acos(Math.min(1, Math.max(-1, (upper * upper + lower * lower - d * d) / (2 * upper * lower))));
  return [aim + bend * hip, -bend * knee];
}

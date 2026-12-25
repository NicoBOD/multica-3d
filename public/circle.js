// Cercle de science, entre maghrib et icha : un enseignant devant le mihrab, face à la salle, et les
// autres en arc de cercle autour de lui. Les places seulement, sans 3D.
export const TEACHER_Z = 2.15;
const WIDE = 1.12; // demi-ouverture des arcs, en radians : personne n'est à côté ni derrière l'enseignant

/**
 * Places d'une salle de largeur w : { teacher, places } dans le repère de la salle. n = nombre de
 * places voulues ; aucune ne dépasse la ligne z = end, où commencent les rangs des femmes.
 */
export function circlePlaces({ w, end, n }) {
  const cx = w / 2;
  let places = [];
  for (const gap of [1.3, 1.15, 1.02]) {
    places = [];
    for (let r = 2.3, ring = 0; TEACHER_Z + r * Math.cos(WIDE) <= end; r += 1.25, ring++) {
      const step = gap / r;
      for (let k = 0; ; k++) {
        // Du milieu vers les bords ; un arc sur deux est décalé, pour voir entre deux têtes.
        const a = ring % 2 ? (Math.floor(k / 2) + 0.5) * step * (k % 2 ? -1 : 1) : Math.ceil(k / 2) * step * (k % 2 ? 1 : -1);
        if (Math.abs(a) > WIDE) break;
        const x = cx + Math.sin(a) * r, z = TEACHER_Z + Math.cos(a) * r;
        if (x > 1.5 && x < w - 1.5 && z <= end) places.push({ x, z, rot: a, ring });
      }
    }
    if (places.length >= n) break;
  }
  return { teacher: { x: cx, z: TEACHER_Z, rot: Math.PI }, places };
}

/**
 * Qui s'assoit où ? mats = places de prière (id → tapis). L'imam enseigne ; les hommes forment le
 * cercle, les femmes suivent depuis leurs rangs. Sans homme, la première d'entre elles enseigne.
 */
export function seatCircle(mats, spots, { teacher, places }) {
  const rank = new Map(spots.filter((s) => s.zone === "barbe").map((s, i) => [s, i])), front = [...mats].sort(([, a], [, b]) => spots.indexOf(a) - spots.indexOf(b));
  const lead = mats.size > 1 ? front.find(([, s]) => s.zone === "imam")?.[0] ?? front[0][0] : null;
  return new Map([...mats].map(([id, s]) => [id, id === lead ? teacher : places[rank.get(s)] ?? { ...s, kind: "study" }]));
}

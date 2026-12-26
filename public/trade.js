// Le métier d'un agent, déduit de son nom et de sa description (français ou anglais), et l'objet qui va avec.
// Des mots seulement, sans three.js : les formes sont dans props.js, et le serveur s'en sert pour vérifier un choix.

/**
 * Objets possibles : { nom affiché, icône, mots }. Un mot est un début de mot sans accent (« redac » reconnaît
 * rédacteur, rédaction) ; « =ux » veut le mot entier ; avec un espace, c'est une expression.
 * À égalité, le premier de la liste gagne : le plus précis d'abord.
 */
export const TOOLS = {
  casque: { label: "Casque", icon: "headset", words: "accueil support client customer helpdesk hotline standard =sav adherent membre reception assistance onboarding conversation discussion callcenter telephon" },
  loupe: { label: "Loupe", icon: "search", words: "audit =seo referencement inspect recherch research enquet investig detect controleu fact-check" },
  palette: { label: "Palette", icon: "palette", words: "design graphi illustr visu bann logo =ui =ux =art artist branding maquett couleur color" },
  ordinateur: { label: "Ordinateur", icon: "laptop", words: "cod develop =dev =devs program logiciel software frontend backend fullstack github gitlab =git =api pull%request relecteur%de%code script" },
  enveloppe: { label: "Enveloppe", icon: "mail", words: "mail email courri inbox messagerie gmail outlook postal" },
  globe: { label: "Globe", icon: "globe", words: "tradu translat langu voyage travel touris international destination geograph interpret locali" },
  crayon: { label: "Crayon", icon: "pencil", words: "redac redig ecri writ copywrit contenu content blog article editeur editorial lettre newsletter plume relect correct proofread texte histoire story" },
  camera: { label: "Appareil photo", icon: "camera", words: "photo video camera reel tiktok youtube film montage podcast image instagram" },
  cle: { label: "Clé à molette", icon: "wrench", words: "maint repar repair fix bug devops infra techni install deplo migr automat integrat =ops sysadmin serve mecani" },
  graphique: { label: "Tableau de chiffres", icon: "chart-column", words: "donnee data statisti chiffre analy tableaux%de%bord tableau%de%bord dashboard report rapport marche market%research kpi metric mesure prevision forecast" },
  porteVoix: { label: "Porte-voix", icon: "megaphone", words: "publicit =pub =pubs marketing reseaux%sociaux campagne campaign =ads annonce announc communication linkedin social%media promo community influenc" },
  bouclier: { label: "Bouclier", icon: "shield", words: "secur sentinel garde guard certificat vulnerab pentest protect antivirus firewall fraud" },
  fiole: { label: "Fiole", icon: "flask-conical", words: "test qualit =qa labo =lab experi protot scienc chimi innovat" },
  balance: { label: "Balance", icon: "scale", words: "juridi legal =loi =lois =law lawyer avocat contrat contract =rgpd =gdpr conformit complian regle reglement ethi" },
  calculette: { label: "Calculette", icon: "calculator", words: "compta account factur invoice financ budget paie payroll tresor impot tax devis depense expense" },
  boite: { label: "Boîte d’archives", icon: "archive", words: "archiv sauvegard backup fichier dossier file stock rangement storage classement inventair document" },
  calendrier: { label: "Calendrier", icon: "calendar-days", words: "agenda calendrier calendar planning planif schedul evenement event rendez-vous reunion meeting assistant secreta organis" },
  jumelles: { label: "Jumelles", icon: "binoculars", words: "prospect =lead =leads veille surveill watch monitor commercial sales vente vendeu =crm contact scout qualifi" },
  journal: { label: "Journal", icon: "newspaper", words: "press actu news journal media" },
  livre: { label: "Livre", icon: "book-open", words: "guide forma cours professeu prof teach tutor learn ecole school biblioth librar wiki knowledge connaissance manu" },
  parapluie: { label: "Parapluie", icon: "umbrella", words: "meteo weather climat pluie forecast%weather" },
};
export const TOOL_IDS = Object.keys(TOOLS);
/** Un choix valable dans une fiche : un objet de la liste, ou « aucun ». Sans choix, l'objet suit le métier. */
export const isTool = (v) => v === "aucun" || Object.hasOwn(TOOLS, v);

const plain = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[’']/g, " ");
const RULES = TOOL_IDS.map((id) => ({ id, tests: TOOLS[id].words.split(" ").map((w) => {
  const text = w.replace(/^=/, "").replaceAll("%", " ");
  return { size: text.includes(" ") ? 2 : 1, re: new RegExp(`(?:^|[^a-z0-9])${text}${w[0] === "=" ? "(?![a-z0-9])" : ""}`) };
}) }));
/** Combien un texte parle de chaque métier. */
function weigh(text, k, out) {
  const s = plain(text);
  if (s) for (const { id, tests } of RULES) for (const { size, re } of tests) if (re.test(s)) out[id] = (out[id] ?? 0) + k * size;
}

const kept = new Map();
/** Objet qui va avec le métier : un nom de TOOLS, ou « aucun » si rien ne se devine. Le nom compte plus que la description. */
export function guessTool({ name = "", description = "" } = {}) {
  const key = `${name}\n${description}`;
  if (!kept.has(key)) {
    if (kept.size > 400) kept.clear();
    const sums = {};
    weigh(name, 3, sums), weigh(description, 1, sums);
    kept.set(key, TOOL_IDS.filter((id) => sums[id]).sort((a, b) => sums[b] - sums[a])[0] ?? "aucun");
  }
  return kept.get(key);
}
/** Ce que porte vraiment un agent : son choix, sinon l'objet de son métier. */
export const toolOf = (agent) => (isTool(agent?.look?.tool) ? agent.look.tool : guessTool(agent));

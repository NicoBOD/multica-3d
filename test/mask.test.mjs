import test from "node:test";
import assert from "node:assert/strict";
import { mask, redact, redactSecrets } from "../mask.mjs";

// Deux listes qui tirent en sens inverse. Une correction du masquage garde les deux vertes. Toutes les valeurs sont inventées.
const HEX = "5ebec30a1b2c3d4e5f60718293a4b5c6d7e8f901", SHA256 = "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08";

const PHONES = [
  "06 12 34 56 78", "0612345678", "06.12.34.56.78", "+33 6 12 34 56 78", "+33612345678", "0033 6 12 34 56 78", "+33 (0)6 12 34 56 78", "+33 1 23 45 67 89",
  "+212 6 12 34 56 78", "+212612345678", "00212612345678", "+212 (0)612-345678", "0612-345-678", "+41 79 123 45 67", "079 123 45 67", "+32 470 12 34 56", "+1 514 555 1234", "+1 (514) 555-1234", "+44 20 7946 0958", "+352 621 123 456",
];
test("les téléphones d'ici et d'ailleurs sont masqués", () => {
  for (const n of PHONES) assert.equal(redact(`Rappeler le ${n}, merci`), "Rappeler le (téléphone), merci", n);
  assert.equal(redact("+1 514 555 1234 56 personnes"), "(téléphone) 56 personnes");
});

test("les e-mails sont masqués, accents compris", () => {
  assert.equal(redact("Écrire à anne@société.fr ou à léa.b@exemple.ma."), "Écrire à a***@société.fr ou à l***@exemple.ma.");
});

const SECRETS = {
  "le jeton de Multica": `mul_${HEX}`,
  "un JWT": "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9P",
  GitLab: "glpat-" + "abcDEF123456ghiJKL78", "GitHub, application": "ghu_abcDEF123456ghiJKL7890", "GitHub, personne": "ghp_abcDEF123456ghiJKL7890", npm: "npm_abcDEF123456ghiJKL7890mnoPQR",
  "Hugging Face": "hf_abcDEFghiJKLmnoPQRstuVWXyz12", webhook: "whsec_abcDEF123456ghiJKL78", Google: "AIzaSyA1234567890abcdefGHIJKLmnopqrstu", Slack: "xoxb-123456789012-abcDEF",
  "une clé sk-": "sk-abcDEF123456ghiJKL7890", "sk-proj": "sk-proj-abc_DEF-123456", "sk-ant": "sk-ant-api03-abc_DEF-123456", Stripe: "sk_live_abcDEF123456", AWS: "AKIAIOSFODNN7EXAMPLE",
  "base 64": "q83vEjRWeJCrze8SNFZ4kKvN7xI0VniQq83vEjRWeJA=", "base 64 avec des barres": "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", "hexadécimal d'une autre longueur": "0a1b2c3d4e5f".repeat(4),
};
test("les clés et les jetons courants sont masqués", () => {
  for (const [what, value] of Object.entries(SECRETS)) {
    assert.equal(redactSecrets(`Voici ${value} pour essayer`), "Voici [secret] pour essayer", what);
    assert.equal(redactSecrets(`GITHUB_TOKEN=${value}`), "GITHUB_TOKEN=[secret]", what);
  }
});

const NAMED = {
  "password: \"avec des espaces\"": "password: \"[secret]\"", "Mot de passe : azerty": "Mot de passe : [secret]", "**Mot de passe :** azerty12": "**Mot de passe :** [secret]", "mot de passe : « soleil 12 »": "mot de passe : «[secret]»",
  "password=12345678": "password=[secret]", "senha: segredo1": "senha: [secret]", "{\"client_secret\":\"soleil\"}": "{\"client_secret\":\"[secret]\"}", "{\\\"token\\\":\\\"abc123def\\\"}": "{\\\"token\\\":\\\"[secret]\\\"}",
  "APP_SECRET=soleil": "APP_SECRET=[secret]", "client_secret=soleilvert": "client_secret=[secret]", "JWT_SECRET: soleil": "JWT_SECRET: [secret]", "?access_token=abcdefgh&page=2": "?access_token=[secret]", "token: abc123": "token: [secret]", [`SESSION_SECRET=${SHA256}`]: "SESSION_SECRET=[secret]", "api_key = 'k1k2k3'": "api_key = '[secret]'",
  "Authorization: Basic dXRpbDptb3Q=": "Authorization: Basic [secret]", "-H 'Authorization: Bearer abc.def-123456'": "-H 'Authorization: Bearer [secret]'", "bearer abcdef123456": "bearer [secret]",
  "postgres://bob:soleil@base:5432/x": "postgres://bob:[secret]@base:5432/x", "https://hooks.slack.com/services/T0123/B0123/abcDEFghi": "https://hooks.slack.com/services/[secret]",
};
test("une valeur annoncée comme secrète est masquée, son nom reste lisible", () => {
  for (const [text, want] of Object.entries(NAMED)) {
    assert.equal(redactSecrets(text), want);
    assert.equal(redactSecrets(want), want, "masquer deux fois ne change rien");
  }
});

const PLAIN = [
  `https://github.com/exemple/projet/commit/${HEX}`, HEX, `sha256:${SHA256}`, `https://github.com/exemple/projet/blob/${HEX}/src/components/App.tsx`,
  "src/components/dashboard/widgets/settings/ChartRenderer.tsx", "packages/api2/src/controllers/v1/UserAccountController.ts", "https://docs.example.com/guide/installation/premiers/pas/sur/linux/index.html",
  "skeleton-loader-component", "sk-learn et skeletonLoader", "task-list-item-checkbox", "risk-assessment-matrix-2026", "uneFonctionAvecUnNomVraimentTresTresLongQuiNeFinitPas",
  "max_token = 4096", "tokens: 128000", "token : le jeton expire vite", "Le secret : bien relire", "password: string;", "mot de passe : obligatoire", "token = await getToken()", "const token = req.body.token;", "password=$DB_PASSWORD", "token=${GITHUB_TOKEN}", "password: process.env.DB_PASSWORD",
  "Bearer authentication", "11111111-2222-4333-8444-555555555555", "npm_config_registry", "https://localhost:3050/a@b",
  "2026-12-31 10:30", "01-12-2026 10:30", "01 12 2026 10 h", "réf. 2026-1231-001", "12 345 678,90 €", "+10 000 000 €", "+1767139200", "version 1.20.300.4000", "192.168.100.200", "react@18.2.0", "@seul", "TASK-1452", "10.0612345678",
];
test("les commits, les chemins, les montants et les dates restent lisibles", () => {
  for (const text of PLAIN) assert.equal(mask(text), text);
});

test("mask masque tout d'un coup, et accepte une valeur absente", () => {
  assert.equal(mask("Clé ghp_abcDEF123456ghiJKL, contact bob@exemple.fr, 06 12 34 56 78"), "Clé [secret], contact b***@exemple.fr, (téléphone)");
  assert.equal(mask(null), "");
});

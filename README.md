# Multica 3D

**Un bureau 3D en direct pour vos agents IA.** Chaque agent de votre espace de travail [Multica](https://multica.ai) devient l’occupant d’un bureau en toit-terrasse, face à la mer. Il rejoint son poste quand il commence une tâche, passe en salle de pause quand il est disponible, se réunit avec d’autres agents et patiente dans une salle à part quand il est bloqué.

![Le bureau vu de l’intérieur](docs/bureau.jpg)

> Version française d’[agent-office-3d](https://github.com/cspgabriel/agent-office-3d), créé par Gabriel Salles sous licence MIT. Projet indépendant, **non affilié à Multica**.
>
> 🇬🇧 *French edition of agent-office-3d, a live 3D office for Multica agents. For English or Portuguese documentation, see the original project.*

## Ce que vous voyez

- **Le bureau en direct** : les agents marchent, s’assoient, travaillent et se saluent. L’état est relu toutes les 2 secondes par défaut.
- **La journée en un coup d’œil** : le nombre d’exécutions du jour par agent, réussies ou échouées.
- **Les tâches planifiées** : prochaines exécutions sur les écrans du bureau, agenda des 24 prochaines heures.
- **L’historique** : exécutions, discussions et tickets, avec le détail de chaque étape.
- **Les réunions** : plusieurs agents réunis sur un même ticket, chacun avec sa salle.
- **Trois décors** : toit-terrasse, front de mer, ou sans décor pour les machines modestes.
- **Un mode muslim**, à activer dans les réglages : voir plus bas.

| Façade | Réunion | Historique |
| --- | --- | --- |
| ![Façade au coucher du soleil](docs/facade.jpg) | ![Salle de réunion](docs/reunion.jpg) | ![Historique des exécutions](docs/historique.jpg) |

Toutes ces images viennent du mode démonstration : les agents et les tâches sont fictifs.

## Se déplacer

- **La barre du bas** mène à chaque lieu en un clic : postes, salle de repos, réunion, dortoir, façade, plage…
- **À la souris** : glisser pour avancer, clic droit et glisser pour tourner, molette pour s’approcher, double-clic pour aller à un endroit précis.
- **Au clavier** : flèches ou ZQSD.
- **À pied** : le bouton « Visiter à pied » (ou la touche V) place la caméra à hauteur d’yeux, à l’intérieur comme dehors. Un clic au sol suffit pour y aller, Échap pour en sortir.

## Le mode muslim

Dans les réglages, activez « Mode muslim ». Le bureau et la ville changent aussitôt, sans rien modifier dans Multica.

- **Les agents** portent une barbe et un qamis, ou un hijab. Le réglage vaut pour tous (mixte, barbe, hijab) ou agent par agent, depuis sa fiche.
- **La salle de repos devient une salle de prière** : tapis, mihrab, minbar et calligraphie. Les agents disponibles qui ont déjà travaillé dans la journée y prient ensemble, imam devant, puis lèvent les mains pour les invocations.
- **Le décor** devient une médina : mosquées, minarets, coupoles, arcades, zellige, palmiers, et un croissant de lune la nuit. Un berger garde son troupeau de moutons à côté du bureau.
- **L’interface** passe au beige et au vert.

| Salle de prière | La médina, le soir | Le troupeau |
| --- | --- | --- |
| ![Agents en prière sur leurs tapis](docs/mode-muslim.jpg) | ![Médina de nuit](docs/mode-muslim-nuit.jpg) | ![Moutons et berger dans leur pré](docs/mode-muslim-moutons.jpg) |

Ce choix est gardé par le navigateur : chaque personne qui ouvre le bureau peut avoir le sien.

## Essayer sans Multica

Il faut [Node.js](https://nodejs.org) 20 ou plus récent, et un navigateur avec WebGL 2. Rien d’autre à installer.

```bash
git clone https://github.com/NicoBOD/multica-3d
cd multica-3d
DEMO=1 npm start
```

Ouvrez ensuite <http://127.0.0.1:3050>. Sous Windows (PowerShell), la dernière ligne devient `$env:DEMO=1; npm start`.

## L’utiliser avec votre espace de travail

1. Installez la [CLI Multica](https://multica.ai) et connectez-vous avec `multica login`.
2. Lancez le bureau :

```bash
MULTICA_WORKSPACE_ID=<identifiant-de-votre-espace> npm start
```

**Il est en lecture seule par défaut.** Sans mot de passe administrateur, le serveur refuse toute action : vous regardez, rien ne change dans Multica. L’historique et les réunions demandent aussi une connexion.

### Activer les actions

Un mot de passe administrateur permet de créer des tâches, commenter, relancer, planifier, réunir des agents ou modifier leur configuration.

```bash
node server.mjs --hash-password 'votre-mot-de-passe'   # affiche une empreinte à copier
MULTICA_WORKSPACE_ID=<identifiant-de-votre-espace> \
ADMIN_PASSWORD_HASH='<empreinte>' \
SESSION_SECRET="$(openssl rand -hex 32)" \
npm start
```

Tout le site demande alors une connexion.

### À savoir avant d’exposer le bureau

- Le bureau agit **avec le compte Multica connecté sur la machine**. Toute personne qui a le mot de passe agit donc en votre nom.
- Sans mot de passe, toute personne qui atteint l’adresse voit les noms des agents, les titres des tickets et des extraits de leur travail.
- Par défaut, il n’écoute que sur la machine locale (`127.0.0.1`). Pour l’ouvrir plus largement, placez-le derrière HTTPS (exemple dans `deploy/Caddyfile.example`) et ajoutez `COOKIE_SECURE=1`.

## Réglages

| Variable | Par défaut | Rôle |
| --- | --- | --- |
| `PORT` / `HOST` | `3050` / `127.0.0.1` | Adresse d’écoute |
| `ALLOWED_HOSTS` | tous | Seuls noms acceptés dans l’adresse, en plus de `localhost`, séparés par des virgules (ex. `multica.3d`) |
| `IDLE_EXIT_MINUTES` | jamais | Éteint le serveur après ce nombre de minutes sans onglet ouvert, pour un usage à la demande |
| `TIMEZONE` | `Europe/Paris` | Fuseau horaire de l’affichage, du compteur du jour et des tâches planifiées |
| `MULTICA_BIN` | `multica` | Chemin de la CLI |
| `MULTICA_WORKSPACE_ID` | celui de la CLI | Espace de travail affiché |
| `POLL_SECONDS` / `FAST_SECONDS` | `30` / `2` | Délai entre deux lectures complètes / deux lectures de l’état |
| `ADMIN_PASSWORD_HASH` | aucun | Empreinte du mot de passe ; active la connexion et les actions |
| `SESSION_SECRET` | aléatoire à chaque démarrage | Clé des sessions ; à fixer pour rester connecté après un redémarrage |
| `SESSION_HOURS` | `168` | Durée d’une session |
| `COOKIE_SECURE` | automatique | `1` impose des cookies réservés à HTTPS |
| `BRAND_NAME` / `BRAND_LOGO` | `Multica 3D` / `/brand/logo.svg` | Nom et logo affichés |
| `ACK_FILE` / `LOOK_FILE` / `MEETING_FILE` | `data/*.json` | Échecs archivés, tenues et réunions, gardés sur la machine |
| `DEMO` | aucun | `1` = agents fictifs, sans Multica |

Pour soulager la machine ou le serveur Multica, augmentez `FAST_SECONDS` (10 par exemple) et choisissez la qualité « Légère » dans les réglages ⚙️.

Le dossier `deploy/` contient un modèle de service systemd et un script de mise à jour facultatif.

## Ce qui change par rapport au projet d’origine

- Interface, mode démonstration et documentation en français.
- Fuseau horaire réglable, heure d’été comprise (l’original affiche l’heure de Rio).
- Compteur du jour jusqu’à 200 exécutions par agent, au lieu de 30.
- three.js fourni avec le projet : la page n’appelle plus aucun site externe.
- Les statuts personnalisés de Multica s’affichent avec leur nom.
- Masquage des numéros de téléphone au format français.
- Personnages articulés aux gestes plus naturels, et mode muslim.
- Bureau sur deux rangées autour d’un patio, visite à pied et barre des lieux.
- Interface redessinée, avec le portrait de chaque agent dans les listes.
- Décor regroupé : environ cinq fois moins d’objets à dessiner à chaque image.
- Arrêt automatique facultatif quand plus personne ne regarde.

## Comment ça marche

- `server.mjs` lit l’espace de travail avec la CLI `multica`, masque les adresses e-mail et les numéros de téléphone, puis envoie les changements au navigateur.
- `actions.mjs`, `admin.mjs`, `meetings.mjs`, `history.mjs` et `manage.mjs` traitent les actions, réservées aux personnes connectées.
- `public/` contient l’interface, en JavaScript simple avec three.js.
- Pas de base de données, pas de compilation, aucune dépendance npm.

```bash
npm test   # la CLI est simulée, aucun compte nécessaire
```

Les commentaires du code d’origine sont restés en portugais, pour pouvoir reprendre facilement les nouveautés du projet d’origine.

## Crédits et licence

- Projet d’origine : [agent-office-3d](https://github.com/cspgabriel/agent-office-3d), Gabriel Salles et contributeurs.
- Code sous [licence MIT](LICENSE).
- Mobilier et ville en 3D : [Kenney](https://kenney.nl) (CC0). Robot : RobotExpressive, Tomás Laulhé / Quaternius (CC0). Icônes : [Lucide](https://lucide.dev) (ISC). Détails dans [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
- Multica est une marque de ses propriétaires. Ce projet n’est affilié ni à Multica ni à Anthropic.

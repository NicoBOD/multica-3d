# Architecture

Pour comprendre le code ou contribuer.

[← Retour au README](../README.md)

## Comment ça marche

Le serveur est à la racine (`*.mjs`), l’interface dans `public/`, les essais dans `test/`. Les premières lignes de chaque fichier disent son rôle ; les listes ci-dessous aident à trouver le bon.

### Le serveur

- `server.mjs` lit l’espace de travail avec la CLI `multica`, puis envoie les changements au navigateur.
- `mask.mjs` masque les e-mails, les téléphones, les clés et les jetons dans tout ce qui part vers la page. Une seule façon de faire, avec deux listes d’exemples dans `test/mask.test.mjs` : « à masquer » et « à laisser ».
- `actions.mjs`, `admin.mjs`, `meetings.mjs`, `history.mjs` et `manage.mjs` traitent les actions, réservées aux personnes connectées.
- `login.mjs` vérifie le mot de passe et tient les sessions.
- `config.mjs` lit et vérifie les réglages (variables), `store.mjs` écrit les petits fichiers de `data/` sans jamais les laisser à moitié écrits.
- `cli.mjs` appelle la commande `multica`, sans passer par un shell : dix programmes au plus à la fois, dont six pour les lectures du bureau lui-même.
- `ticket.mjs` lit et modifie la fiche d’un ticket, `files.mjs` reçoit et rend les fichiers joints, `find.mjs` fait la recherche ; côté page, `public/ticket*.js`.
- `rhythm.mjs` décide quand relire Multica, `health.mjs` dit s’il répond, `static.mjs` compresse les fichiers, pose les en-têtes de protection et sert le code sous une adresse qui porte son empreinte (`/v-1a2b3c4d5e/app.js`) : le navigateur le garde sans rien redemander, et une page ouverte sait qu’une nouvelle version est servie (`public/update.js`). Un script écrit dans une page HTML y est reconnu à son empreinte ; un gestionnaire en ligne (`onclick="…"`) serait refusé par le navigateur.
- `multica-api.mjs`, `direct.mjs` et `chats.mjs` ne servent qu’avec un jeton : suivi en direct et discussions. Sans lui, `public/chat.js` écrit dans un ticket réservé à l’agent (`admin.mjs`). `answers.mjs` met en forme les questions à choix et les réglages proposés par les agents ; seules les réponses aux questions demandent le jeton.
- `push.mjs`, `phone.mjs` et `public/sw.js` : notifications et icône sur téléphone, sans bibliothèque.
- `cat-names.mjs` et `feats.mjs` gardent le nom des chats et les réussites des agents.
- `board.mjs` lit les tickets du tableau Kanban et déplace les cartes ; `public/board*.js` les dessine.
- `catalog*.mjs` contient la liste fermée des lectures et des actions des rubriques de Multica : une commande figée par ligne, chaque champ contrôlé. `wakeups.mjs` réunit les réveils de tous les tickets, en une lecture avec le jeton, ou ticket par ticket (60 au plus, quatre à la fois) sans lui. `public/ref.js` (le numéro d’un ticket) et `public/typed.js` (le nom à recopier avant une suppression) servent au serveur et à la page.
- `todo.mjs`, `notify.mjs`, `usage.mjs` et `weather.mjs` préparent la liste « À toi de jouer », les notifications, la consommation et la météo. `aside.mjs` retient les points réglés ou remis à plus tard, `prices.mjs` les tarifs publics.
- `statuses.mjs` lit les statuts de l’espace, `today.mjs` les exécutions du jour, `context.mjs` ce que fait chaque agent, en quelques mots.
- `reminder.mjs`, `garden.mjs` et `verses.mjs` gèrent le rappel de prière, le jardin et la traduction des versets.
- `demo.mjs` et `demo-*.mjs` jouent la commande `multica` en démonstration : tickets, fiches, rubriques, discussions. `demo-dates.mjs` garde des dates justes quand elle reste allumée.
- Pas de base de données, pas de compilation, aucune dépendance npm.

### L’interface (`public/`)

Du JavaScript simple, avec three.js pour la 3D. Une puce par famille :

- **La page** : `app.js` (l’assemblage), `entries.js` et `entries-bar.js` (la barre du haut), `home.js` (l’accueil), `menu.js`, `address.js` (l’adresse de la page et les étapes de « Retour »), `extras.js` (recherche, fil en direct), `icons.js`, `locale.js` (langue et fuseau), `layouts.js`, `packs.js` et `prepare.js` (dispositions), `first-agent.js` (par où commencer sans aucun agent), `theme.js` (clair, sépia ou sombre).
- **Parler au serveur** : `reach.js` (et dire en français quand il ne répond pas), `presence.js` (quelqu’un est là), `health.js` (Multica ne répond plus), `update.js` (nouvelle version servie), `readonly.js` (lecture seule, et rien n’est encore configuré), `guide.js` (les liens vers le guide), `lazy.js` (un écran se charge à sa première ouverture).
- **Écrire sans rien perdre** : `drafts.js`, `sender.js`, `undo.js`, `reread.js`, `keep-focus.js`, `attach.js`, `mentions.js`, `kept.js` (réglages du navigateur).
- **Petits outils des écrans** : `pick.js`, `dismiss.js` (un clic ailleurs ferme), `toast.js` (messages brefs, dans la fenêtre ouverte s’il y en a une), `keys.js` (raccourcis, quel que soit le clavier) et `shortcuts.js` (leur liste, et de quoi couper ceux d’une lettre), `tips.js` et `tips-data.js` (explications), `markdown.js`, `when.js`, `later.js`, `find.js`, `recent.js`.
- **Tickets** : `ticket*.js` (la fiche), `composer.js` (la réponse), `question-card.js` (questions à choix), `templates.js` (modèles), `starters.js` (qui se met au travail), `statuses.js`, `board*.js` (le tableau).
- **Rubriques et automatismes** : `explore.js`, `ref.js`, `typed.js`, `schedules.js`, `cron.js`.
- **Agents** : `agent-panel.js`, `agent-extra.js`, `chat.js`, `meetings.js`, `history.js`, `work.js` (ce qu’un agent fait), `trade.js` (son métier), `wins.js` (ses souvenirs).
- **Ce qui attend, ce qui s’est passé** : `todo.js`, `rest-scene.js`, `usage.js`, `mural.js`, `mural-data.js`, `replay.js`, `film.js`.
- **Téléphone** : `phone.js`, `subscribe.js`, `sw.js`.
- **La scène** : `office-later.js` (la 3D seulement quand on la demande), `office3d.js`, `floorplan.js`, `interior.js`, `desk.js`, `cozy.js`, `models.js`, `navigate.js`, `follow.js`, `tags.js`, `labels.js`, `glance.js`, `roomlight.js`, `furnish.js`.
- **Dessiner moins** : `pace.js` (la cadence), `render.js` (les qualités), `ladder.js` (« Belle » s’adapte à la machine), `world.js` et `shadows.js` (ne pas recalculer ce qui n’a pas bougé), `order.js` (du premier plan vers le fond), `batch.js` et `gang.js` (regrouper), `tiers.js` et `quarters.js` (alléger ce qui est loin ou hors champ), `stages.js` (construire par étapes), `reflections.js`.
- **Les personnages** : `avatar.js`, `body.js`, `features.js`, `faces.js`, `expression.js`, `poses.js`, `looks.js`, `props.js`, `robe.js`, `tailor.js`, `wardrobe.js`, `me.js` et `me-panel.js` (le vôtre).
- **La vie du bureau** : `visits.js`, `chatter.js`, `moods.js`, `stickers.js`, `courier.js`, `parcels.js`, `keepsakes.js`, `party.js`, `party-data.js`, `delights.js`, `surprise.js`, `scenes.js`, `sounds.js`, `soundscape.js`, `photo.js`, `photo-draw.js`.
- **Façade et enseigne** : `facade-styles.js` décrit chaque façade (fenêtres, mur, reliefs), `facade.js` et `masonry.js` la construisent, `sign.js` et `logos.js` dessinent l’enseigne, `forecourt.js` et `paving.js` le parvis, `outside.js` pose le tout, `facade-prefs.js` et `facade-panel.js` gardent et proposent les choix.
- **Le monde autour** : `rio.js` (l’assemblage), `sky.js`, `mountains.js`, `sea.js`, `boats.js`, `land.js`, `grass.js`, `plants.js`, `season.js`, `weather.js`, `rain.js`, `street.js`, `vehicles.js`, `traffic.js`, `crowd.js`, `people.js`.
- **Les animaux** : `beasts.js`, `cats.js` et `cat-card.js`, `birds.js`, `flock.js`, `caravan.js`, `gait.js`, `trail.js`.
- **Formes et matières** : `shapes.js`, `matter.js`, `noise.js`.
- **Mode muslim** : `muslim.js`, `decor.js`, `salon.js`, `mosque.js`, `souk.js`, `lots.js`, `garden.js`, `beds.js`, `garden-card.js`, `feast.js`, `teapot.js`, `circle.js`, `jumua.js`, `quran.js`, `rites.js`, `prayer.js`, `prayer-panel.js`, `reminder.js`, `calendar.js`, `hijri-calendar.js`, `verse.js`, `verses.js`, `verses-data.js`.

Trois règles que des essais vérifient :

- `kept.js` est le seul fichier qui touche au stockage du navigateur.
- `locale.js` est le seul à écrire une heure dans un fuseau ; les autres passent par lui ou par `when.js`.
- Une feuille de style n’écrit pas de couleur en dur, et ses contrastes sont mesurés. Les jeux de couleurs sont des variables en tête de `styles.css` ; un court script au début d’`index.html` et de `login.html` les pose avant le premier dessin.

### Essayer et mesurer

- `test/serveur.mjs` lance le vrai serveur avec une fausse commande `multica` (`faux-multica.mjs`), ses fichiers rangés dans un dossier d’essai.
- `test/petit-dom.mjs` est un petit navigateur sans image : `screens.test.mjs` y ouvre l’interface entière devant la démonstration et appuie sur ses vrais boutons.
- `scripts/faux-navigateur.mjs` remplace la carte graphique, pour construire la vraie scène et compter ce qu’elle dessine.

```bash
npm test         # la CLI est simulée, aucun compte nécessaire
npm run banc     # compte ce qui est dessiné dans chaque vue, sans navigateur
npm run banc -- --facades   # pèse chaque façade
```

Les essais refusent une nouveauté qui dépasse les plafonds de `scripts/banc.mjs`. Pour savoir d’où vient le poids d’une vue : `npm run banc -- --mode=muslim --views=souk --who=15`.

Les commentaires du code d’origine sont restés en portugais, pour pouvoir reprendre facilement les nouveautés du projet d’origine.

## Ce qui change par rapport au projet d’origine

- Interface, mode démonstration et documentation en français.
- Fuseau horaire réglable, heure d’été comprise (l’original affiche l’heure de Rio).
- Compteur du jour jusqu’à 200 exécutions par agent, au lieu de 30.
- three.js fourni avec le projet : la page n’appelle plus aucun site externe.
- Les statuts personnalisés de Multica s’affichent avec leur nom.
- Masquage des numéros de téléphone, français et étrangers, et des jetons courants.
- Personnages articulés aux gestes plus naturels, chats, et mode muslim : quatre styles d’intérieur, heures de prière, verset du jour, souk, caravane et jardin.
- Bureau sur deux rangées autour d’un patio, pièces déplaçables, visite à pied et menu des lieux.
- Tableau Kanban des tickets, avec couloirs, liste, grille et planning.
- Cinq entrées et une explication sur chaque bouton.
- Toutes les rubriques de l’espace de travail Multica, en lecture et en action.
- Interface redessinée, avec le portrait de chaque agent dans les listes.
- Monde extérieur redessiné : montagnes, ciel, mer, végétation, rue, véhicules, passants et animaux.
- Décor regroupé, cadence qui s’adapte à l’usage et quatre niveaux de qualité, pour ménager la machine.
- Liste « À toi de jouer », notifications, visites des agents, journée revue, réunions filmées, consommation, tableau mural et météo.
- Arrêt automatique facultatif quand plus personne ne regarde.
- Fiche complète des tickets, avec fichiers, mentions, travail en direct, clavier et « Annuler ».
- Recherche dans les tickets, les documents et les projets.
- Écoute de Multica en direct et discussions sans ticket, en option ; sinon, un ticket réservé par agent.
- Accueil sans 3D, icône et notifications pour le téléphone.
- Mobilier dessiné par le code, visages variés, saisons, lumière des pièces.
- Coursier, chats à caresser, souvenirs, fêtes, surprise du jour, sons, photo et vidéo.
- Formes plus simples de loin, fichiers compressés et gardés par le navigateur, écrans chargés à la demande, lectures au repos sans page ouverte.

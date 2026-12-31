# Architecture

Pour comprendre le code ou contribuer.

[← Retour au README](../README.md)

## Comment ça marche

- `server.mjs` lit l’espace de travail avec la CLI `multica`, puis envoie les changements au navigateur.
- `mask.mjs` masque les e-mails, les téléphones, les clés et les jetons dans tout ce qui part vers la page. Une seule façon de faire, avec deux listes d’exemples dans `test/mask.test.mjs` : « à masquer » et « à laisser ».
- `actions.mjs`, `admin.mjs`, `meetings.mjs`, `history.mjs` et `manage.mjs` traitent les actions, réservées aux personnes connectées.
- `login.mjs` vérifie le mot de passe et tient les sessions.
- `cli.mjs` appelle la commande `multica`, sans passer par un shell : dix programmes au plus à la fois, dont six pour les lectures du bureau lui-même.
- `ticket.mjs` lit et modifie la fiche d’un ticket, `files.mjs` reçoit et rend les fichiers joints, `find.mjs` fait la recherche ; côté page, `public/ticket*.js`, `templates.js` (les modèles), `composer.js` et `find.js`.
- `rhythm.mjs` décide quand relire Multica, `health.mjs` dit s’il répond, `static.mjs` compresse les fichiers, pose les en-têtes de protection et sert le code sous une adresse qui porte son empreinte (`/v-1a2b3c4d5e/app.js`) : le navigateur le garde sans rien redemander, et une page ouverte sait qu’une nouvelle version est servie (`public/update.js`). Un script écrit dans une page HTML y est reconnu à son empreinte ; un gestionnaire en ligne (`onclick="…"`) serait refusé par le navigateur.
- `multica-api.mjs`, `direct.mjs` et `chats.mjs` ne servent qu’avec un jeton : suivi en direct et discussions. `answers.mjs` met en forme les questions à choix et les réglages proposés par les agents ; seules les réponses aux questions demandent le jeton.
- `push.mjs` et `public/sw.js` : notifications et icône sur téléphone, sans bibliothèque.
- `cat-names.mjs` et `feats.mjs` gardent le nom des chats et les réussites des agents.
- `board.mjs` lit les tickets du tableau Kanban et déplace les cartes ; `public/board*.js` les dessine.
- `catalog*.mjs` contient la liste fermée des lectures et des actions des rubriques de Multica : une commande figée par ligne, chaque champ contrôlé. `wakeups.mjs` réunit les réveils de tous les tickets, en une lecture avec le jeton, ou ticket par ticket (60 au plus, quatre à la fois) sans lui. `public/ref.js` (le numéro d’un ticket) et `public/typed.js` (le nom à recopier avant une suppression) servent au serveur et à la page.
- `public/entries.js` dit ce que range chaque entrée, `address.js` compose l’adresse de la page et les étapes de « Retour », `layouts.js` ce que chaque disposition met devant, `packs.js` et `prepare.js` ce qu’elle propose de créer ; `tips.js` montre les explications, écrites dans `tips-data.js`.
- `public/kept.js` est le seul fichier qui touche au stockage du navigateur, `locale.js` et `when.js` les seuls à écrire une heure ou une date, `toast.js` montre les messages brefs, dans la fenêtre ouverte s’il y en a une.
- `public/theme.js` garde le choix des couleurs (clair, sépia, sombre). Les jeux sont des variables en tête de `styles.css` ; un court script au début d’`index.html` et de `login.html` les pose avant le premier dessin. Une feuille n’écrit pas de couleur en dur : les essais la refusent, comme un contraste trop faible.
- `todo.mjs`, `notify.mjs`, `usage.mjs` et `weather.mjs` préparent la liste « À toi de jouer », les notifications, la consommation et la météo.
- `reminder.mjs`, `garden.mjs` et `verses.mjs` gèrent le rappel de prière, le jardin et la traduction des versets.
- `public/` contient l’interface, en JavaScript simple avec three.js. `pace.js` règle la cadence, `presence.js` dit au serveur si quelqu’un est là, `world.js` et `shadows.js` évitent de recalculer ce qui n’a pas bougé, `order.js` dessine du premier plan vers le fond, `batch.js` et `gang.js` regroupent les objets, `tiers.js` et `quarters.js` allègent ce qui est loin ou hors champ, `stages.js` construit le décor par étapes et `ladder.js` règle la qualité « Belle » sur la machine. `dismiss.js` ferme un menu dès qu’on clique ailleurs, `keep-focus.js` rend la main au bouton utilisé quand un écran se redessine, `reread.js` relit une fiche ouverte sans refermer ce qu’on y lit, `starters.js` dit quels agents un changement de statut met au travail. `keys.js` lit les raccourcis quel que soit le clavier et sait couper ceux d’une seule lettre, `shortcuts.js` les montre. `first-agent.js` dit par où commencer quand Multica n’a encore aucun agent. `lazy.js` charge un écran à sa première ouverture. `reach.js` parle au serveur et dit en français quand il ne répond pas. `facade-styles.js` décrit chaque façade (forme des fenêtres, mur, reliefs), `facade.js` et `masonry.js` la construisent, `sign.js` et `logos.js` dessinent l’enseigne, `forecourt.js` et `paving.js` le parvis et ses dalles, `mosque.js` les mosquées ; `npm run banc -- --facades` pèse chaque style.
- Pas de base de données, pas de compilation, aucune dépendance npm.

```bash
npm test         # la CLI est simulée, aucun compte nécessaire
npm run banc     # compte ce qui est dessiné dans chaque vue, sans navigateur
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
- Écoute de Multica en direct et discussions sans ticket, en option.
- Accueil sans 3D, icône et notifications pour le téléphone.
- Mobilier dessiné par le code, visages variés, saisons, lumière des pièces.
- Coursier, chats à caresser, souvenirs, fêtes, surprise du jour, sons, photo et vidéo.
- Formes plus simples de loin, fichiers compressés et gardés par le navigateur, écrans chargés à la demande, lectures au repos sans page ouverte.

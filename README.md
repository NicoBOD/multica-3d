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
- **Un tableau Kanban** de tous les tickets, à déplacer d’une colonne à l’autre. Voir plus bas.
- **Les menus « Multica »** : tickets, projets, agents, documents et tout le reste, sans quitter le bureau. Voir plus bas.
- **Les réunions** : plusieurs agents réunis sur un même ticket, chacun avec sa salle. Voir plus bas pour les regarder et en tirer un compte rendu.
- **« À toi de jouer »** : une seule liste de ce qui attend votre réponse. Voir plus bas.
- **Le tableau mural** : objectifs, blocages et tickets en cours, affichés dans l’espace de travail. Un clic l’ouvre en grand.
- **La vie du bureau** : les agents se saluent en se croisant et bavardent autour du thé. Ce qu’ils disent du travail vient des vraies données.
- **La météo** : soleil, nuages, brume ou pluie, au choix dans les réglages.
- **Un étage à votre goût** : chaque pièce se déplace à la souris. Voir plus bas.
- **Trois décors** : toit-terrasse, front de mer, ou sans décor pour les machines modestes.
- **Un monde vivant autour** : montagnes, mer, rue animée, passants et animaux. Voir plus bas.
- **Des chats** : un dans chaque bâtiment, d’autres dans la rue, sur la promenade et devant les mosquées. Ils flânent, font leur toilette et dorment.
- **Un mode muslim**, à activer dans les réglages : voir plus bas.

| Façade | Réunion | Historique |
| --- | --- | --- |
| ![Façade au coucher du soleil](docs/facade.jpg) | ![Salle de réunion](docs/reunion.jpg) | ![Historique des exécutions](docs/historique.jpg) |

Toutes ces images viennent du mode démonstration : les agents et les tâches sont fictifs.

## Savoir quand un agent a besoin de vous

- **« À toi de jouer »** (touche T) réunit les questions des agents, les tickets à décider, bloqués ou à relire, et les tâches en échec. Vous pouvez répondre sur place, ou remettre à plus tard.
- **Les agents viennent vous voir** : quand l’un d’eux a fini ou attend une réponse, il marche jusqu’à la terrasse et vous dit pourquoi. Un clic ouvre le ticket. Un réglage limite ces visites aux demandes, ou les coupe.
- **Les notifications du PC** vous préviennent même si la page est derrière une autre fenêtre. Sur Linux, ajoutez `DESKTOP_NOTIFY=1` : le serveur les envoie avec `notify-send`, tant qu’il est allumé. Ailleurs, le navigateur s’en charge quand la page est ouverte sur `localhost` ou en HTTPS.

![La liste « À toi de jouer », à côté du bureau](docs/a-toi-de-jouer.jpg)

## Suivre, revoir, compter

- **Suivre un agent** : depuis sa fiche, la caméra l’accompagne partout, ou montre ce qu’il voit.
- **Revoir une journée** (touche R) : le bureau rejoue les exécutions du jour choisi en accéléré, heures creuses sautées. Une frise montre les moments les plus chargés.
- **Regarder une réunion** : la caméra va sur la personne qui parle, avec son message en sous-titre. Le compte rendu se lit, se copie ou se télécharge.
- **La consommation** : jetons du jour et du mois, par agent et par modèle, avec une estimation au tarif public. Ce n’est pas une facture : avec un abonnement, vous ne payez pas ce montant.

| Une journée en accéléré | Une réunion filmée | Le tableau mural |
| --- | --- | --- |
| ![Le bureau pendant la lecture d’une journée](docs/journee.jpg) | ![La caméra sur l’agent qui parle](docs/reunion-filmee.jpg) | ![Objectifs, réponses attendues et tickets en cours](docs/tableau.jpg) |

## Le monde autour du bureau

- **La rue** : les passants marchent, s’assoient et traversent au feu vert. Taxis, voitures, bus et calèches ralentissent, freinent et les laissent passer.
- **Les personnages** clignent des yeux, parlent, se servent de leurs mains, et leurs vêtements suivent leurs gestes.
- **Les animaux** : chats, mouettes et chevaux, avec une démarche propre à chacun.
- **Le paysage** : une chaîne de montagnes enneigées, une plage aux vagues qui se brisent, des arbres et de l’herbe qui bougent avec le vent.
- **Le ciel** suit l’heure : nuages, coucher de soleil, étoiles. La lune a la forme qu’elle a ce jour-là dans le calendrier hégirien. Le soir, les réverbères, les phares et les fenêtres s’allument.

| La rue | La plage |
| --- | --- |
| ![Passants, voitures et calèche le long de la promenade](docs/rue.jpg) | ![Vagues, barques et parasols au coucher du soleil](docs/plage.jpg) |

Tout ce décor est dessiné par le code, sauf les immeubles du mode normal.

### Qualité de l’image

Le réglage se trouve dans ⚙️ :

| | Pour qui |
| --- | --- |
| **Très légère** | Un vieux PC, ou un bureau laissé ouvert toute la journée : rue sans passants ni véhicules, image plus simple et moins souvent refaite |
| **Légère** | Une machine modeste : image simple, ombres moins fines, sans herbe ni ombre des passants |
| **Belle** (par défaut) | La plupart des ordinateurs. La finesse baisse toute seule si l’affichage ralentit |
| **Maximale** | Une bonne carte graphique : image et ombres les plus fines, herbe plus dense, toujours fluide. C’est elle qui consomme le plus |

Le bureau ne redessine que ce qu’il faut, quand il le faut. En qualité « Belle », il affiche environ 60 images par seconde pendant que vous vous déplacez, 30 quand vous regardez sans toucher à rien, 12 quand une autre fenêtre est active depuis une minute et 5 après dix minutes sans geste. Dans un onglet caché ou en vue « Liste », la 3D est en pause.

## Se déplacer

- **La barre du bas** mène à chaque lieu en un clic : postes, salle de repos, réunion, dortoir, façade, plage…
- **À la souris** : glisser pour avancer, clic droit et glisser pour tourner, molette pour s’approcher, double-clic pour aller à un endroit précis.
- **Au clavier** : flèches ou ZQSD.
- **À pied** : le bouton « Visiter à pied » (ou la touche V) place la caméra à hauteur d’yeux, à l’intérieur comme dehors. Un clic au sol suffit pour y aller, Échap pour en sortir.

## Aménager le bureau

Le bouton **« Aménager »** de la barre du bas (ou la touche P) ouvre la fenêtre « Aménagement ». Le bureau change sous vos yeux.

- **La place des pièces** : faites glisser une pièce sur le plan pour la changer de rang ou de côté. Au clavier, les flèches font la même chose. Les salles de réunion se déplacent ensemble.
- **Le sol et les séparations**, en mode muslim : quatre styles pour chacun, à combiner comme vous voulez.
- **« Disposition d’origine »** remet les pièces à leur place de départ.

![La fenêtre « Aménagement », à côté du bureau](docs/amenagement.jpg)

Chaque navigateur garde son propre aménagement. Quand une rangée devient trop longue, elle passe à la ligne.

## Le tableau Kanban

L’onglet **Kanban** (touche K) montre tous les tickets de l’espace de travail en colonnes, une par statut, avec les vrais noms, les vraies couleurs et l’ordre de Multica.

![Le tableau Kanban, une carte en cours de déplacement](docs/kanban.jpg)

- **Déplacer une carte** : à la souris, au doigt (appui long) ou depuis son menu. Les colonnes absentes du flux de travail du ticket s’estompent. Si un agent doit se mettre au travail, le tableau le nomme et vous demande d’abord : « Déplacer et lancer » ou « Déplacer sans lancer ».
- **Cinq dispositions** : tableau, couloirs (par projet, responsable ou ticket parent), liste, grille et planning.
- **Colonnes au choix** : par statut, par responsable, par projet ou selon une propriété à choix.
- **Filtres** : statut, priorité, responsable, projet, étiquette, échéance, propriétés, date, avec « est » ou « n’est pas ».
- **Vues enregistrées** : celles de Multica s’ouvrent ici, et vous pouvez y enregistrer votre affichage.
- **Plusieurs tickets à la fois** : cochez les cartes, puis changez leur statut, leur responsable, leur priorité, leur projet, leurs étiquettes ou leur échéance.
- **Au clavier** : flèches pour passer d’une carte à l’autre, Entrée pour ouvrir, X pour choisir, M pour le menu, / pour chercher.

Le tableau ne relit que ce qui a changé, toutes les 12 secondes, et seulement quand il est affiché. Il charge les 4 000 premiers tickets ouverts et les 1 000 derniers tickets terminés.

## Les menus « Multica »

L’onglet **Multica** (touche 4) range en 17 rubriques ce que Multica permet de voir et de faire :

- **Travail** : tickets, projets, vues enregistrées, boîte de réception.
- **Équipe** : agents, équipes, compétences, machines.
- **Automatismes** : tâches planifiées, actions rapides, flux de travail.
- **Contenu** : documents, dépôts.
- **Réglages** : statuts, étiquettes, propriétés, espace de travail.

![Les menus Multica, avec un projet ouvert](docs/menus-multica.jpg)

Chaque fiche a ses onglets et ses boutons : créer, modifier, attribuer, archiver… Une suppression définitive demande de recopier le nom de l’élément. Les actions demandent un [mot de passe administrateur](#activer-les-actions) ; sans lui, les boutons restent visibles mais inactifs.

Toutes les commandes de la CLI 0.17.1 y sont, sauf deux groupes, chacun avec sa rubrique et ses raisons :

- **À faire dans le terminal** : connexion du compte, installation, arrêt des agents d’une machine, clés secrètes, envoi de fichiers.
- **Seulement dans Multica** : ce que la CLI ne sait pas faire, comme les réglages de notification, les services reliés, les droits des membres ou l’abonnement.

Un test compare la liste des commandes de la CLI à celle du bureau : une commande oubliée le fait échouer.

## Le mode muslim

Dans les réglages, activez « Mode muslim ». Le bureau et la ville changent aussitôt, sans rien modifier dans Multica.

- **Les agents** portent une barbe ou un hijab. Le réglage vaut pour tous (mixte, barbe, hijab) ou agent par agent, depuis sa fiche. On y choisit aussi la tenue : qamis, djellaba, burnous, robe ou caftan, avec une calotte ou un turban.
- **La salle de repos devient une salle de prière** : tapis, mihrab, minbar et calligraphie. Les agents disponibles y prient ensemble, imam devant, puis lèvent les mains pour les invocations.
- **Des exemplaires du Coran** sont rangés dans la bibliothèque et ouverts sur des pupitres. Entre deux prières, chacun lit à son rythme, sur un pupitre ou le livre en main.
- **Le décor** devient une médina au pied de l’Atlas : mosquées, minarets, coupoles, arcades, palmiers dattiers et villages en terre. Un berger garde son troupeau de moutons à côté du bureau.
- **Dans la rue**, les passants portent djellabas et hijabs, en famille ou entre amis.
- **L’intérieur** est uni, avec quelques oliviers en jarre. Le salon de thé a ses banquettes et son comptoir en bois, et des lanternes s’allument le soir. Le zellige reste en petites touches : mihrab, fontaine et bassin d’ablutions.
- **L’interface** passe au beige et au vert.
- **Autour du bureau**, il y a aussi un souk, une caravane et un jardin : voir plus bas.

### Quatre styles d’intérieur

| | Sol | Séparations |
| --- | --- | --- |
| **Riad clair** (par défaut) | Enduit sable | Murets blancs |
| **Bois et moucharabieh** | Parquet et pierre | Bois ajouré |
| **Kasbah** | Terre cuite | Murets crénelés |
| **Palais andalou** | Pierre claire | Arcades blanches |

Le sol d’un style va avec les séparations d’un autre : cela fait seize combinaisons, à choisir dans la fenêtre [« Aménagement »](#aménager-le-bureau).

![Les quatre styles : riad clair, bois et moucharabieh, kasbah, palais andalou](docs/interieurs.jpg)

### Les heures de prière

Une pastille en haut de la scène annonce la prochaine prière et la date hégirienne. Un clic ouvre les cinq heures du jour et les réglages.

- **Entre deux prières**, la salle mêle lecture du Coran, invocations et prière individuelle. Un réglage permet de choisir une seule de ces occupations.
- **À chaque prière**, les agents disponibles passent par la fontaine d’ablutions du patio, puis rejoignent la salle. Ceux qui travaillent continuent leur tâche.
- **Le vendredi**, ils vont à la grande mosquée : sermon de l’imam sur le minbar, puis prière avec les fidèles du quartier.
- **Après la prière du vendredi**, un couscous est servi dans le patio, et un agent verse le thé en levant haut la théière. Pas de repas ni de thé en journée pendant le Ramadan.
- **Entre Maghrib et Icha**, un cercle de science réunit les agents disponibles autour d’un enseignant, livres ouverts.
- **Pendant le Ramadan**, des lanternes éclairent le patio et une table d’iftar se remplit au coucher du soleil. Les deux Aïds ont leurs décorations et leur prière du matin.
- **Quand un agent commence une tâche**, il dit « Bismillah » ; quand il la réussit, « Alhamdoulillah ».
- **« Voir tout de suite »** rejoue une prière, un vendredi, un couscous, un cercle de science, une rupture du jeûne ou un matin d’Aïd à n’importe quelle heure.
- **Un rappel** peut vous prévenir 5 à 30 minutes avant les prières de votre choix. Il arrive sur l’ordinateur si `DESKTOP_NOTIFY=1`, sinon dans la page.
- **Le calendrier hégirien** montre un mois à la fois, avec le Ramadan, les deux Aïds, Arafat, Achoura et les jours blancs. Ses dates sont calculées, à un jour près.
- **L’appel à la prière** est coupé par défaut. Une fois activé, il joue une courte phrase de flûte, ou l’enregistrement que vous choisissez sur votre ordinateur.

Les heures de prière sont calculées dans le navigateur, sans aucun service externe. Elles peuvent différer d’une ou deux minutes de celles de votre mosquée, et la date hégirienne dépend de l’annonce de votre pays : un réglage permet de la décaler d’un ou deux jours.

La ville se choisit dans une liste. Si la vôtre n’y est pas, ajoutez-la au démarrage :

```bash
PRAYER_CITY="Brest" PRAYER_LAT=48.39 PRAYER_LON=-4.49 PRAYER_TZ=Europe/Paris PRAYER_METHOD=france npm start
```

| Salle de prière | Lecture du Coran |
| --- | --- |
| ![Agents sur leurs tapis, entre deux prières](docs/mode-muslim.jpg) | ![Trois agents lisent, sur un pupitre ou livre en main](docs/mode-muslim-coran.jpg) |

### Le verset du jour

Un cadre de la salle de prière montre un verset différent chaque jour, avec sa référence. Un clic l’ouvre en grand.

Le texte arabe est celui de [Tanzil](https://tanzil.net), copié sans modification. Chaque verset a été comparé mot par mot avec le Tafsir as-Saadi publié sur [shamela.ws](https://shamela.ws/book/42).

La traduction française de Muhammad Hamidullah est protégée par le droit d’auteur : elle n’est pas dans ce dépôt. Pour l’afficher chez vous, téléchargez-la une fois :

```bash
npm run traduction
```

### Le souk, la caravane et le jardin

- **Le souk** : douze étals entre deux portes, des épices aux tapis, avec un potier, un dinandier, une tisserande et des passants. Il se visite à pied.
- **La caravane** : cinq dromadaires et deux chevaux traversent la médina, boivent au puits près des moutons, puis repartent.
- **Le jardin andalou** : une plate-bande par jour du mois, où les tâches réussies poussent. Une fleur vaut une tâche, un rosier 10, un oranger 50, un palmier 250. Un clic donne le détail d’un jour, et les mois passés restent consultables.

| Le souk | La caravane au puits |
| --- | --- |
| ![Une rue d’étals sous des toiles rayées](docs/mode-muslim-souk.jpg) | ![Dromadaires et moutons près du puits](docs/mode-muslim-caravane.jpg) |

| Le jardin des tâches réussies | Le cercle de science |
| --- | --- |
| ![Une plate-bande fleurie par jour, autour d’une fontaine](docs/mode-muslim-jardin.jpg) | ![Des agents du cercle de science, livres ouverts sur leur pupitre](docs/mode-muslim-cercle.jpg) |

### D’autres images

| La rue, en mode muslim | L’Atlas au coucher du soleil |
| --- | --- |
| ![Familles, calèche et taxi devant le bureau](docs/mode-muslim-rue.jpg) | ![Le bureau devant les montagnes](docs/mode-muslim-soir.jpg) |

| La médina, le soir | Le troupeau |
| --- | --- |
| ![Médina de nuit](docs/mode-muslim-nuit.jpg) | ![Moutons et berger dans leur pré](docs/mode-muslim-moutons.jpg) |

| Ablutions | Prière du vendredi | Iftar |
| --- | --- | --- |
| ![Agents à la fontaine d’ablutions](docs/mode-muslim-ablutions.jpg) | ![Sermon à la grande mosquée](docs/mode-muslim-vendredi.jpg) | ![Table d’iftar dans le patio](docs/mode-muslim-iftar.jpg) |

Ces choix sont gardés par le navigateur : chaque personne qui ouvre le bureau peut avoir le sien. Seuls le rappel sur l’ordinateur et le jardin sont communs, et gardés dans `data/`.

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

**Il est en lecture seule par défaut.** Sans mot de passe administrateur, le serveur refuse toute action : vous regardez, rien ne change dans Multica. Les menus « Multica », l’historique et les réunions demandent aussi une connexion.

**Pour tout lire sans mot de passe sur votre propre ordinateur**, ajoutez `OPEN_READ=1`. Les menus et l’historique s’ouvrent alors en lecture seule. Ce réglage est ignoré si le serveur est joignable depuis une autre machine (`HOST`), ou dès qu’un mot de passe est défini.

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
| `OPEN_READ` | aucun | `1` = tout lire sans mot de passe, depuis cet ordinateur uniquement |
| `SESSION_SECRET` | aléatoire à chaque démarrage | Clé des sessions ; à fixer pour rester connecté après un redémarrage |
| `SESSION_HOURS` | `168` | Durée d’une session |
| `COOKIE_SECURE` | automatique | `1` impose des cookies réservés à HTTPS |
| `PRAYER_CITY` | aucune | Ville des heures de prière, choisie d’office à l’ouverture |
| `PRAYER_LAT` / `PRAYER_LON` / `PRAYER_TZ` | aucun | Coordonnées et fuseau de cette ville, si elle n’est pas dans la liste |
| `PRAYER_METHOD` | `lmi` | Méthode de calcul : `maroc`, `france`, `lmi` (Ligue islamique mondiale), `mecque` ou `egypte` |
| `DESKTOP_NOTIFY` | aucun | `1` = notifications du PC avec `notify-send` (Linux) |
| `PUBLIC_URL` | `http://localhost:PORT` | Adresse ouverte par un clic sur une notification |
| `WAITING_STATUSES` | déduits de leur nom | Statuts qui attendent une décision humaine, séparés par des virgules (ex. `decision,a_valider`) |
| `PRICES_FILE` | tarifs inclus | Fichier JSON de tarifs, de même forme que le tableau de `prices.mjs` |
| `BRAND_NAME` / `BRAND_LOGO` | `Multica 3D` / `/brand/logo.svg` | Nom et logo affichés |
| `ACK_FILE` / `LOOK_FILE` / `MEETING_FILE` / `USAGE_FILE` / `NOTIFY_FILE` | `data/*.json` | Échecs archivés, tenues, réunions, consommation déjà lue et notifications envoyées, gardés sur la machine |
| `REMINDER_FILE` / `GARDEN_FILE` / `TRANSLATION_FILE` | `data/*.json` | Rappel de prière, tâches réussies par jour et traduction française, gardés sur la machine |
| `DEMO` | aucun | `1` = agents fictifs, sans Multica |

**La météo réelle est le seul appel vers un site externe pendant que le bureau tourne**, et elle est coupée par défaut. Si quelqu’un la choisit dans les réglages, le serveur interroge [open-meteo.com](https://open-meteo.com) avec la position de la ville des heures de prière, arrondie à environ 10 km.

Pour soulager la machine ou le serveur Multica, augmentez `FAST_SECONDS` (10 par exemple) et choisissez la qualité « Très légère » dans les réglages ⚙️.

Le dossier `deploy/` contient un modèle de service systemd et un script de mise à jour facultatif.

## Ce qui change par rapport au projet d’origine

- Interface, mode démonstration et documentation en français.
- Fuseau horaire réglable, heure d’été comprise (l’original affiche l’heure de Rio).
- Compteur du jour jusqu’à 200 exécutions par agent, au lieu de 30.
- three.js fourni avec le projet : la page n’appelle plus aucun site externe.
- Les statuts personnalisés de Multica s’affichent avec leur nom.
- Masquage des numéros de téléphone au format français.
- Personnages articulés aux gestes plus naturels, chats, et mode muslim : quatre styles d’intérieur, heures de prière, verset du jour, souk, caravane et jardin.
- Bureau sur deux rangées autour d’un patio, pièces déplaçables, visite à pied et barre des lieux.
- Tableau Kanban des tickets, avec couloirs, liste, grille et planning.
- Menus « Multica » : toutes les rubriques de l’espace de travail, en lecture et en action.
- Interface redessinée, avec le portrait de chaque agent dans les listes.
- Monde extérieur redessiné : montagnes, ciel, mer, végétation, rue, véhicules, passants et animaux.
- Décor regroupé, cadence qui s’adapte à l’usage et quatre niveaux de qualité, pour ménager la machine.
- Liste « À toi de jouer », notifications, visites des agents, journée revue, réunions filmées, consommation, tableau mural et météo.
- Arrêt automatique facultatif quand plus personne ne regarde.

## Comment ça marche

- `server.mjs` lit l’espace de travail avec la CLI `multica`, masque les adresses e-mail et les numéros de téléphone, puis envoie les changements au navigateur.
- `actions.mjs`, `admin.mjs`, `meetings.mjs`, `history.mjs` et `manage.mjs` traitent les actions, réservées aux personnes connectées.
- `cli.mjs` appelle la commande `multica`, sans passer par un shell.
- `board.mjs` lit les tickets du tableau Kanban et déplace les cartes ; `public/board*.js` les dessine.
- `catalog*.mjs` contient la liste fermée des lectures et des actions des menus « Multica » : une commande figée par ligne, chaque champ contrôlé.
- `todo.mjs`, `notify.mjs`, `usage.mjs` et `weather.mjs` préparent la liste « À toi de jouer », les notifications, la consommation et la météo.
- `reminder.mjs`, `garden.mjs` et `verses.mjs` gèrent le rappel de prière, le jardin et la traduction des versets.
- `public/` contient l’interface, en JavaScript simple avec three.js. `pace.js` règle la cadence, `world.js` et `shadows.js` évitent de recalculer ce qui n’a pas bougé, `batch.js` et `gang.js` regroupent les objets.
- Pas de base de données, pas de compilation, aucune dépendance npm.

```bash
npm test   # la CLI est simulée, aucun compte nécessaire
```

Les commentaires du code d’origine sont restés en portugais, pour pouvoir reprendre facilement les nouveautés du projet d’origine.

## Crédits et licence

- Projet d’origine : [agent-office-3d](https://github.com/cspgabriel/agent-office-3d), Gabriel Salles et contributeurs.
- Code sous [licence MIT](LICENSE).
- Mobilier et ville en 3D : [Kenney](https://kenney.nl) (CC0). Robot : RobotExpressive, Tomás Laulhé / Quaternius (CC0). Icônes : [Lucide](https://lucide.dev) (ISC). Texte du Coran : [Tanzil](https://tanzil.net) (CC BY 3.0, sans modification). Détails dans [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
- Multica est une marque de ses propriétaires. Ce projet n’est affilié ni à Multica ni à Anthropic.

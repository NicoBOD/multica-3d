# Le mode muslim

Un décor, des tenues et des heures de prière, à activer dans les réglages. Il ne change rien dans Multica.

[← Retour au README](../README.md)

## Ce qui change

Dans les réglages, activez « Mode muslim ». Le bureau et la ville changent aussitôt, sans rien modifier dans Multica.

- **Les agents** portent une barbe ou un hijab. Le réglage vaut pour tous (mixte, barbe, hijab) ou agent par agent, depuis sa fiche. On y choisit aussi la tenue : qamis, djellaba, burnous, robe ou caftan, avec une calotte ou un turban.
- **La salle de repos devient une salle de prière** : tapis, mihrab, minbar et calligraphie. Les agents disponibles y prient ensemble, imam devant, puis lèvent les mains pour les invocations.
- **Des exemplaires du Coran** sont rangés dans la bibliothèque et ouverts sur des pupitres. Entre deux prières, chacun lit à son rythme, sur un pupitre ou le livre en main.
- **Le décor** devient une médina au pied de l’Atlas : coupoles, arcades, palmiers dattiers et villages en terre. La grande mosquée a un minaret ocre à entrelacs verts, un porche à trois arcs, des toits de tuiles vertes et une esplanade dallée. Un berger garde son troupeau de moutons à côté du bureau.
- **Dans la rue**, les passants portent djellabas et hijabs, en famille ou entre amis.
- **L’intérieur** est uni, avec quelques oliviers en jarre. Le salon de thé a ses banquettes et son comptoir en bois, et des lanternes s’allument le soir. Le zellige reste en petites touches : mihrab, fontaine et bassin d’ablutions.
- **L’interface** passe au beige et au vert.
- **Les petites scènes** changent aussi : un jeune dromadaire dépose les colis devant l’accueil, les souvenirs deviennent une théière, une lanterne et une calligraphie, et les étapes se fêtent avec des lanternes et des dattes, sans confettis. Marchand de dattes, faucon ou enfant au cerf-volant passent en surprise du jour. Rien de tout cela pendant la prière.
- **Les saisons** : les amandiers fleurissent en fin d’hiver et la neige se pose sur l’Atlas.
- **Autour du bureau**, il y a aussi un souk, une caravane et un jardin : [voir](#le-souk-la-caravane-et-le-jardin).

## Quatre styles d’intérieur

| | Sol | Séparations |
| --- | --- | --- |
| **Riad clair** (par défaut) | Enduit sable | Murets blancs |
| **Bois et moucharabieh** | Parquet et pierre | Bois ajouré |
| **Kasbah** | Terre cuite | Murets crénelés |
| **Palais andalou** | Pierre claire | Arcades blanches |

Le sol d’un style va avec les séparations d’un autre : cela fait seize combinaisons, à choisir dans la fenêtre [« Aménagement »](fonctionnalites.md#aménager-le-bureau).

![Les quatre styles : riad clair, bois et moucharabieh, kasbah, palais andalou](interieurs.jpg)

## Les heures de prière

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
- **L’appel à la prière** est coupé par défaut. Une fois activé, il joue une courte phrase de flûte, ou l’enregistrement que vous choisissez sur votre ordinateur. L’heure est annoncée sur tous les écrans du bureau, onglet caché compris, tant que la page est ouverte ; un bouton de l’annonce arrête l’appel. Le navigateur refuse tout son avant un premier clic dans la page : la pastille porte alors un haut-parleur barré, et l’annonce un bouton « Écouter l’appel ».

Les heures de prière sont calculées dans le navigateur, sans aucun service externe. Elles suivent la règle de l’autorité du pays pour le Maroc, la France, l’Arabie saoudite, l’Égypte, la Turquie et la Tunisie, et celle de la Ligue islamique mondiale pour les autres villes. Elles peuvent différer de quelques minutes de celles de votre mosquée, qui restent la référence.

- **À La Mecque et à Médine**, Icha est 90 minutes après Maghrib, et 120 minutes pendant le Ramadan.
- **L’été dans les pays du nord**, Icha ne dépasse pas le premier tiers de la nuit, et Fajr ne vient pas avant le dernier tiers. Des mosquées suivent d’autres règles.
- **Le jour hégirien commence au coucher du soleil** : dès Maghrib, la date affichée est celle du lendemain, et les tarawih commencent la veille du premier jour de jeûne.
- **La date hégirienne** dépend de l’annonce de votre pays : un réglage permet de la décaler d’un ou deux jours.

La ville se choisit dans une liste. Si la vôtre n’y est pas, ajoutez-la au démarrage :

```bash
PRAYER_CITY="Brest" PRAYER_LAT=48.39 PRAYER_LON=-4.49 PRAYER_TZ=Europe/Paris PRAYER_METHOD=france npm start
```

| Salle de prière | Lecture du Coran |
| --- | --- |
| ![Agents sur leurs tapis, entre deux prières](mode-muslim.jpg) | ![Trois agents lisent, sur un pupitre ou livre en main](mode-muslim-coran.jpg) |

## Le verset du jour

Un cadre de la salle de prière montre un verset différent chaque jour, avec sa référence. Un clic l’ouvre en grand.

Le texte arabe est celui de [Tanzil](https://tanzil.net), copié sans modification. Chaque verset a été comparé mot par mot avec le Tafsir as-Saadi publié sur [shamela.ws](https://shamela.ws/book/42).

La traduction française de Muhammad Hamidullah est protégée par le droit d’auteur : elle n’est pas dans ce dépôt. Pour l’afficher chez vous, téléchargez-la une fois :

```bash
npm run traduction
```

## Le souk, la caravane et le jardin

- **Le souk** : douze étals entre deux portes, des épices aux tapis, avec un potier, un dinandier, une tisserande et des passants. Il se visite à pied.
- **La caravane** : cinq dromadaires et deux chevaux traversent la médina, boivent au puits près des moutons, puis repartent.
- **Le jardin andalou** : une plate-bande par jour du mois, où les exécutions réussies poussent. Une fleur vaut une exécution, un rosier 10, un oranger 50, un palmier 250. Un clic donne le détail d’un jour, et les mois passés restent consultables.

| Le souk | La caravane au puits |
| --- | --- |
| ![Une rue d’étals sous des toiles rayées](mode-muslim-souk.jpg) | ![Dromadaires et moutons près du puits](mode-muslim-caravane.jpg) |

| Le jardin des exécutions réussies | Le cercle de science |
| --- | --- |
| ![Une plate-bande fleurie par jour, autour d’une fontaine](mode-muslim-jardin.jpg) | ![Des agents du cercle de science, livres ouverts sur leur pupitre](mode-muslim-cercle.jpg) |

## D’autres images

| La rue, en mode muslim | L’Atlas au coucher du soleil |
| --- | --- |
| ![Familles, calèche et taxi devant le bureau](mode-muslim-rue.jpg) | ![Le bureau devant les montagnes](mode-muslim-soir.jpg) |

| La grande mosquée | La nuit | Le troupeau |
| --- | --- | --- |
| ![Minaret ocre à entrelacs verts et toits de tuiles vertes](mode-muslim-mosquee.jpg) | ![La mosquée et les villages éclairés](mode-muslim-nuit.jpg) | ![Moutons et berger dans leur pré](mode-muslim-moutons.jpg) |

| Ablutions | Prière du vendredi | Iftar |
| --- | --- | --- |
| ![Agents à la fontaine d’ablutions](mode-muslim-ablutions.jpg) | ![Sermon à la grande mosquée](mode-muslim-vendredi.jpg) | ![Table d’iftar dans le patio](mode-muslim-iftar.jpg) |

Ces choix sont gardés par le navigateur : chaque personne qui ouvre le bureau peut avoir le sien. Seuls le rappel sur l’ordinateur et le jardin sont communs, et gardés dans `data/`.

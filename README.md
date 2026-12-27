# Multica 3D

**Un bureau 3D en direct pour vos agents IA.** Chaque agent de votre espace de travail [Multica](https://multica.ai) devient l’occupant d’un bureau en toit-terrasse, face à la mer. Il rejoint son poste quand il commence une tâche, passe en salle de pause quand il est disponible, se réunit avec d’autres agents et patiente dans une salle à part quand il est bloqué.

![Le bureau vu d’en haut, un soir d’hiver](docs/bureau.jpg)

> Version française d’[agent-office-3d](https://github.com/cspgabriel/agent-office-3d), créé par Gabriel Salles sous licence MIT. Projet indépendant, **non affilié à Multica**.
>
> 🇬🇧 *French edition of agent-office-3d, a live 3D office for Multica agents. For English or Portuguese documentation, see the original project.*

## Ce que vous voyez

- **Le bureau en direct** : les agents marchent, s’assoient, travaillent et se saluent. L’état est relu toutes les 2 secondes (10 quand personne n’a touché à la page depuis dix minutes), ou [suivi en direct](#suivre-et-discuter-en-direct) avec un jeton. Sans page ouverte, le bureau se repose : une lecture légère par minute.
- **La journée en un coup d’œil** : le nombre d’exécutions du jour par agent, réussies ou échouées.
- **Les tâches planifiées** : prochaines exécutions sur les écrans du bureau, agenda des 24 prochaines heures.
- **L’historique** : exécutions, discussions et tickets, avec le détail de chaque étape.
- **De loin, des visages ; de près, des noms** : chaque agent porte une pastille avec son portrait, cerclée de vert s’il travaille et de rouge s’il est bloqué. En approchant, son nom et son travail apparaissent. Les tableaux font de même : trois gros chiffres de loin, la liste de près.
- **Un tableau Kanban** de tous les tickets, à déplacer d’une colonne à l’autre. Voir plus bas.
- **La fiche complète d’un ticket** : discussion, fichiers, sous-tickets, propriétés et travail des agents. Voir plus bas.
- **Une recherche** (Ctrl+K) dans tout l’espace de travail. Voir plus bas.
- **Cinq entrées** pour tout trouver, et [une explication sur chaque bouton](#sy-retrouver). Tickets, projets, agents, documents et le reste de Multica s’y rangent, sans quitter le bureau.
- **Les réunions** : plusieurs agents réunis sur un même ticket, chacun avec sa salle. Voir plus bas pour les regarder et en tirer un compte rendu.
- **« À toi de jouer »** : une seule liste de ce qui attend votre réponse. Voir plus bas.
- **Le tableau mural** : objectifs, blocages et tickets en cours, affichés dans l’espace de travail. Un clic l’ouvre en grand.
- **La vie du bureau** : les agents se saluent en se croisant et bavardent autour du thé. Ce qu’ils disent du travail vient des vraies données.
- **La météo** : soleil, nuages, brume ou pluie, au choix dans les réglages.
- **Les saisons** : arbres en fleurs au printemps, feuilles rousses en automne, sommets enneigés et un peu de neige dans le parc en hiver. Elles suivent la date, ou restent sur celle que vous choisissez.
- **Une lumière qui suit la journée** : le soleil entre par les baies, et ses taches s’allongent le soir. À la nuit tombée, une lampe s’allume là où un agent est installé.
- **Un étage à votre goût** : chaque pièce se déplace à la souris. Voir plus bas.
- **Trois décors** : toit-terrasse, front de mer, ou sans décor pour les machines modestes.
- **Un monde vivant autour** : montagnes, mer, rue animée, passants et animaux. Voir plus bas.
- **Un mode muslim**, à activer dans les réglages : voir plus bas.

| Façade | Réunion | Historique |
| --- | --- | --- |
| ![Façade au coucher du soleil](docs/facade.jpg) | ![Salle de réunion](docs/reunion.jpg) | ![Historique des exécutions](docs/historique.jpg) |

Toutes ces images viennent du mode démonstration : les agents et les tâches sont fictifs. Certaines vues en 3D montrent encore les anciens menus.

## Les petites vies du bureau

- **Des chats** : un dans chaque bâtiment, d’autres dans la rue, sur la promenade et devant les mosquées. Un clic les caresse, et une petite fiche permet de leur donner un nom, le même pour tous ceux qui regardent le bureau. De temps en temps, l’un d’eux vient dormir au bord d’un clavier.
- **Le ticket livré en main propre** : à chaque nouveau travail, un petit manchot facteur apporte un colis au bureau de l’agent, avec la référence du ticket. Le colis y reste tant que le travail dure.
- **L’humeur de l’équipe** : une ampoule quand un agent s’y met, une goutte de sueur quand il a beaucoup à faire, un point d’interrogation quand il est bloqué. Tout vient de son vrai état.
- **Un objet par métier** : loupe pour l’auditeur, palette pour le designer, casque pour l’accueil… Il est deviné d’après le nom et la description de l’agent. Vous pouvez en choisir un autre, ou aucun, dans l’onglet « Tenue » de sa fiche.
- **Des bureaux qui racontent une histoire** : à 10, 50 puis 250 tâches réussies, chaque agent gagne un souvenir sur son bureau.
- **Les grandes étapes se fêtent** : toutes les 100 tâches réussies de l’équipe, et à chaque projet terminé.
- **La surprise du jour** : une petite scène tirée de la date, la même pour tous. Elle passe une fois par jour, sans bouger la caméra.

| Un chat qu’on vient de caresser | Des colis, des plantes et des casques aux postes |
| --- | --- |
| ![Un chat assis au bord d’un clavier, entouré de cœurs](docs/chat.jpg) | ![Quatre agents à leur poste, vus de près](docs/postes.jpg) |

Dans les réglages ⚙️ :

- **Petites scènes** et **Surprise du jour** se coupent séparément. Ctrl+K permet de les revoir tout de suite.
- **Sons du bureau** (coupés au départ) : claviers feutrés, vagues, fontaines, oiseaux, et la rumeur du souk en mode muslim. Pas de musique. Plus vous vous approchez, plus on les entend. Ils se taisent pendant la prière et l’appel, et s’arrêtent quand l’onglet est caché.
- **Effet maquette** (coupé au départ) : un léger flou devant et derrière donne au bureau l’air d’une miniature.

## Savoir quand un agent a besoin de vous

- **« À toi de jouer »** (touche T) réunit les questions des agents, les tickets à décider, bloqués ou à relire, et les tâches en échec. Un point après l’autre : répondez, réglez ou reportez, et le suivant s’ouvre. Un report ou un archivage se retrouve dans la boîte de réception de Multica quand le point en vient ; sinon, le bureau s’en souvient. Tout se fait au clavier : `J`/`K` pour passer d’un point à l’autre, `R` répondre, `E` réglé, `H` plus tard, `Z` annuler.
- **Les agents viennent vous voir** : quand l’un d’eux a fini ou attend une réponse, il marche jusqu’à la terrasse et vous dit pourquoi. Un clic ouvre le ticket. Un réglage limite ces visites aux demandes, ou les coupe.
- **Les notifications du PC** vous préviennent même si la page est derrière une autre fenêtre. Sur Linux, ajoutez `DESKTOP_NOTIFY=1` : le serveur les envoie avec `notify-send`, tant qu’il est allumé. Ailleurs, le navigateur s’en charge quand la page est ouverte sur `localhost` ou en HTTPS.
- **Sur votre téléphone**, une notification peut arriver même quand le bureau n’est pas ouvert : voir [plus bas](#sur-votre-téléphone).
- **Si Multica ne répond plus**, un bandeau le dit, avec la durée, la raison et un bouton pour réessayer. L’écran garde le dernier état connu.

![La liste « À toi de jouer », une question ouverte](docs/a-toi-de-jouer.jpg)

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

Tout ce décor est dessiné par le code, mobilier compris, sauf les immeubles du mode normal.

### Qualité de l’image

Le réglage se trouve dans ⚙️ :

| | Pour qui |
| --- | --- |
| **Très légère** | Un vieux PC, ou un bureau laissé ouvert toute la journée : rue sans passants ni véhicules, image plus simple et moins souvent refaite |
| **Légère** | Une machine modeste : image simple, ombres moins fines, sans herbe ni ombre des passants |
| **Belle** (par défaut) | La plupart des ordinateurs. Elle s’adapte toute seule à la machine |
| **Maximale** | Une bonne carte graphique : image et ombres les plus fines, herbe plus dense, toujours fluide. C’est elle qui consomme le plus |

En qualité « Belle », votre réglage ne change pas, mais le bureau s’allège si l’affichage rame : d’abord un peu de finesse, puis les ombres, puis les passants, puis l’herbe. Tout revient quand la machine respire.

Ce qui est loin est toujours dessiné plus simplement, et ce qui est derrière vous ne l’est pas du tout. À l’ouverture, le bureau et les agents apparaissent d’abord, puis la ville et les montagnes se posent autour.

Le bureau ne redessine que ce qu’il faut, quand il le faut. En qualité « Belle », il affiche environ 60 images par seconde pendant que vous vous déplacez, 20 quand vous regardez sans toucher à rien, 12 quand une autre fenêtre est active depuis une minute et 5 après dix minutes sans geste. Le premier geste rend aussitôt la pleine cadence et fait tout relire. Dans un onglet caché ou en vue « Liste », la 3D est en pause. Chaque image est dessinée du premier plan vers le fond, ciel en dernier : ce qui est caché derrière un mur ou un meuble n’est presque plus calculé.

## S’y retrouver

| Entrée | La question | Ce qu’on y trouve |
| --- | --- | --- |
| **Accueil** (1) | Qu’est-ce qui m’attend ? | Votre demande, « À toi de jouer », qui travaille, la boîte de réception, l’historique, la consommation |
| **Bureau** (2) | Que font mes agents ? | La 3D, les lieux, la visite à pied, la photo, l’aménagement |
| **Travail** (3) | Où en est le travail ? | Tableau, tickets, projets, documents, vues, dépôts |
| **Agents** (4) | Qui peut m’aider ? | Qui fait quoi, agents, équipes, compétences, machines, discussions, réunions |
| **Automatismes** (5) | Qu’est-ce qui part tout seul ? | Agenda, tâches planifiées, actions rapides, flux de travail |

![L’accueil, avec l’explication de « Automatismes »](docs/entrees.jpg)

- **« Créer »** (touche N) réunit tout ce qui commence quelque chose : confier un travail, discuter, réunir des agents, programmer une tâche.
- **Une explication sur chaque élément** : restez une demi-seconde dessus, ou allez-y avec Tab. Elle dit à quoi il sert, puis prévient s’il lance un agent, consomme ou efface pour de bon.
- **« Explique-moi »** (touche F1) sert surtout au doigt : touchez un élément, son rôle s’affiche au lieu de l’action. Échap ou « Arrêter » pour finir.
- **Des modèles pour démarrer** : six tâches planifiées (revue de presse, bilan de la semaine, tri des bugs…), trois flux de travail et quatre actions rapides. Ils remplissent le formulaire, sans toucher à ce que vous avez écrit ; rien n’est créé avant votre accord.
- **Les réglages** séparent « Ce bureau » et « Multica » (statuts, étiquettes, propriétés, espace de travail). « Explications » y choisit partout, seulement sur les icônes, ou jamais.

Les noms restent écrits à toutes les tailles d’écran : quand la place manque, ils passent sous les icônes. Les textes des explications ne se chargent qu’à la première utilisation (14 Ko).

## Se déplacer

- **Le bouton « Lieux »** mène à chaque endroit : postes, salle de repos, réunion, dortoir, façade, plage…
- **Le bouton « Se déplacer »** affiche des flèches à l’écran et rappelle les gestes. Votre choix est gardé.
- **À la souris** : glisser pour avancer, clic droit et glisser pour tourner, molette pour s’approcher, double-clic pour aller à un endroit précis.
- **Au clavier** : flèches ou ZQSD.
- **À pied** : le bouton « Visiter à pied » (ou la touche V) place la caméra à hauteur d’yeux, à l’intérieur comme dehors. Un clic au sol suffit pour y aller, Échap pour en sortir.
- **Avec votre personnage** : pendant la visite à pied, le bouton « De dos » (ou la touche Y) montre votre personnage au lieu de regarder par ses yeux. Sa fiche règle le prénom, la silhouette, les cheveux et la tenue, avec qamis, djellaba, burnous ou hijab en mode muslim. Les agents que vous croisez vous saluent par votre prénom. Cette fiche reste dans votre navigateur.

## Prendre une photo ou une vidéo

Le bouton **« Photo »** de la barre du bas (ou la touche C) met le bureau au format vertical, carré ou paysage. Cadrez à la souris, choisissez l’heure, puis gardez une image, ou une vidéo de dix secondes où la caméra tourne lentement.

- **Rien de privé à l’image** : un seul interrupteur masque les noms et les tickets, sur les étiquettes, les écrans, les colis, les tableaux et les enseignes.
- **En mode muslim**, un cadre en zellige peut entourer l’image.
- **La vidéo** est en MP4 si votre navigateur sait l’enregistrer, sinon en WebM. Rien n’est envoyé sur Internet : les fichiers vont dans vos téléchargements.

## Aménager le bureau

Le bouton **« Aménager »** de la barre du bas (ou la touche P) ouvre la fenêtre « Aménagement ». Le bureau change sous vos yeux.

- **La place des pièces** : faites glisser une pièce sur le plan pour la changer de rang ou de côté. Au clavier, les flèches font la même chose. Les salles de réunion se déplacent ensemble.
- **Le sol et les séparations**, en mode muslim : quatre styles pour chacun, à combiner comme vous voulez.
- **« Disposition d’origine »** remet les pièces à leur place de départ.

![La fenêtre « Aménagement », à côté du bureau](docs/amenagement.jpg)

Chaque navigateur garde son propre aménagement. Quand une rangée devient trop longue, elle passe à la ligne.

### Façade et enseigne

L’onglet **« Façade et enseigne »** change l’extérieur. Le bâtiment se transforme aussitôt, et trois boutons montrent l’ensemble, l’enseigne ou l’entrée.

![Changer la façade et l’enseigne](docs/facade-enseigne.jpg)

- **Sept façades dans les deux modes** : Balcons fleuris, Haussmannien, Art déco, Brique et acier, Jardin suspendu, Verre et laiton, Les Orchidées (rubans blancs, verre sombre et angles ronds).
- **Quatre de plus en mode muslim** : Arcades de la médina, Palais andalou, Kasbah, Dentelle d’étoiles. Chaque mode garde la sienne.
- **Votre enseigne** : un texte (32 caractères, accents et arabe compris), une petite ligne, un logo parmi quatorze ou votre image, cinq matières, neuf choix de couleurs, sur le toit, à l’entrée ou nulle part.

![Les onze façades](docs/facades.jpg)

Les sept façades classiques vont aussi avec les coupoles et les minarets du mode muslim :

![Les façades classiques en mode muslim](docs/facades-mode-muslim.jpg)

Ces choix restent dans le navigateur. Votre image (PNG, JPEG ou WebP, 10 Mo au plus) est redessinée en petit par la page et n’est jamais envoyée au serveur. Une photo aux noms masqués remet l’enseigne d’origine, et dans la vue « Quartier » chaque bâtiment porte le nom de sa machine.

| Qualité | Façade |
| --- | --- |
| Très légère, Légère | Murs, fenêtres, balcons et enseigne ; ni pièces derrière les vitres, ni relief peint, ni fleurs |
| Belle | Pièces derrière les vitres et relief ; les fleurs et les petites moulures apparaissent à moins de 60 mètres |
| Maximale | La même chose, visible de deux fois plus loin, et une enseigne plus fine |

## Rechercher

`Ctrl+K` cherche partout : agents, actions du bureau, tickets (jusque dans les commentaires), documents et projets. Champ vide, vos derniers éléments ouverts sont en tête.

![La recherche, avec des tickets et leurs extraits](docs/recherche.jpg)

## La fiche d’un ticket

Cliquez sur un ticket, où que vous soyez : sa fiche s’ouvre avec la description, la discussion, les sous-tickets, les propriétés et le travail des agents. Cliquez sur le titre, la description ou une propriété pour les modifier. Après un changement, « Annuler » reste proposé pendant 8 secondes. Avant de lancer ou d’arrêter un agent, le bureau vous pose la question.

![La fiche d’un ticket : discussion, propriétés et agent au travail](docs/ticket.jpg)

- **Répondre** : tapez « @ » pour appeler un agent, une équipe ou une personne. La fiche indique qui va se mettre au travail avant l’envoi. Si l’envoi échoue, votre texte reste, même après un rechargement de la page.
- **Joindre** : collez, glissez ou choisissez jusqu’à 5 fichiers de 10 Mo. Les images s’affichent dans la fiche, les autres fichiers se téléchargent.
- **Actions rapides** : vos demandes fréquentes en boutons sous le titre, les plus utilisées d’abord. Avant l’envoi, la fiche nomme l’agent et montre la demande. Rien d’enregistré encore ? « Créer une action rapide » propose quatre modèles.
- **Faire revenir** un agent dans une heure, demain à 9 h, régulièrement, ou quand les sous-tickets sont finis ou que la pull request avance.
- **« Plus »** range les gestes rares, avec une phrase pour chacun : doublon, attente, abonnés, questions, jetons, données techniques.
- **Suivre un agent** : l’onglet « En direct » montre ses étapes. « Glisser une consigne » lui transmet un message sans l’arrêter.
- **Partager** : « Copier le lien » donne l’adresse du ticket, par exemple `#t=ABC-123`.

| Touche | Dans la fiche d’un ticket |
| --- | --- |
| `S` `A` `P` | Statut, responsable, priorité |
| `R` `C` | Répondre au dernier message, écrire un nouveau message |
| `Q` | Lancer une action rapide |
| `G` `E` | Glisser une consigne, suivre les exécutions |
| `Z` | Annuler la dernière action |
| `Ctrl` + `Entrée`, `Échap`, `?` | Envoyer, fermer, voir les raccourcis |

## Le tableau Kanban

L’entrée **Travail**, page « Tableau » (touche K), montre tous les tickets de l’espace de travail en colonnes, une par statut, avec les vrais noms, les vraies couleurs et l’ordre de Multica.

![Le tableau Kanban, en mode muslim](docs/kanban.jpg)

- **Déplacer une carte** : à la souris, au doigt (appui long) ou depuis son menu. Les colonnes absentes du flux de travail du ticket s’estompent. Si un agent doit se mettre au travail, le tableau le nomme et vous demande d’abord : « Déplacer et lancer » ou « Déplacer sans lancer ».
- **Cinq dispositions** : tableau, couloirs (par projet, responsable ou ticket parent), liste, grille et planning.
- **Colonnes au choix** : par statut, par responsable, par projet ou selon une propriété à choix.
- **Filtres** : statut, priorité, responsable, projet, étiquette, échéance, propriétés, date, avec « est » ou « n’est pas ».
- **Vues enregistrées** : celles de Multica s’ouvrent ici, et vous pouvez y enregistrer votre affichage.
- **Plusieurs tickets à la fois** : cochez les cartes, puis changez leur statut, leur responsable, leur priorité, leur projet, leurs étiquettes ou leur échéance.
- **Au clavier** : flèches pour passer d’une carte à l’autre, Entrée pour ouvrir, X pour choisir, M pour le menu, / pour chercher.

Le tableau ne relit que ce qui a changé, toutes les 12 secondes, et seulement quand il est affiché. Il charge les 4 000 premiers tickets ouverts et les 1 000 derniers tickets terminés.

## Les rubriques de Multica

Ce que Multica permet de voir et de faire tient en 17 rubriques, rangées dans les entrées :

- **Accueil** : boîte de réception.
- **Travail** : tickets, projets, documents, vues enregistrées, dépôts.
- **Agents** : agents, équipes, compétences, machines.
- **Automatismes** : tâches planifiées, actions rapides, flux de travail.
- **Réglages** : statuts, étiquettes, propriétés, espace de travail.

![La rubrique Projets, avec un projet ouvert](docs/menus-multica.jpg)

Chaque fiche a ses onglets et ses boutons : créer, modifier, attribuer, archiver… Une suppression définitive demande de recopier le nom de l’élément. Les actions demandent un [mot de passe administrateur](#activer-les-actions) ; sans lui, les boutons restent visibles mais inactifs.

Toutes les commandes de la CLI 0.17.1 y sont, sauf deux groupes, chacun avec sa rubrique et ses raisons :

- **À faire dans le terminal** : connexion du compte, installation, arrêt des agents d’une machine, clés secrètes, envoi de fichiers isolés (dans la fiche d’un ticket, ils se joignent directement).
- **Seulement dans Multica** : ce que la CLI ne sait pas faire, comme les réglages de notification, les services reliés, les droits des membres ou l’abonnement.

Un test compare la liste des commandes de la CLI à celle du bureau : une commande oubliée le fait échouer.

## Le mode muslim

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

| La grande mosquée | La nuit | Le troupeau |
| --- | --- | --- |
| ![Minaret ocre à entrelacs verts et toits de tuiles vertes](docs/mode-muslim-mosquee.jpg) | ![La mosquée et les villages éclairés](docs/mode-muslim-nuit.jpg) | ![Moutons et berger dans leur pré](docs/mode-muslim-moutons.jpg) |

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

Ajoutez `DEMO_WRITE=1` pour essayer aussi d’écrire dans les tickets : rien n’est enregistré.

## L’utiliser avec votre espace de travail

1. Installez la [CLI Multica](https://multica.ai) et connectez-vous avec `multica login`.
2. Lancez le bureau :

```bash
MULTICA_WORKSPACE_ID=<identifiant-de-votre-espace> npm start
```

**Il est en lecture seule par défaut.** Sans mot de passe administrateur, le serveur refuse toute action : vous regardez, rien ne change dans Multica. Les rubriques de Multica, l’historique et les réunions demandent aussi une connexion.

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

### Suivre et discuter en direct

En option, le bureau peut écouter Multica au lieu de le relire : un agent qui commence ou finit bouge aussitôt, et les notifications partent tout de suite. Vous pouvez aussi **discuter avec un agent sans créer de ticket** : bouton « Discuter » sur sa fiche, ou Ctrl+K. La réponse s’écrit sous vos yeux, et vous pouvez l’arrêter.

1. Dans Multica, ouvrez **Paramètres → Accès développeur → Jetons API** et créez un jeton. Il commence par `mul_` et ne s’affiche qu’une fois.
2. Donnez-le au bureau par la variable `MULTICA_TOKEN`, dans un fichier lisible par vous seul (celui de `EnvironmentFile`, par exemple). Ajoutez `MULTICA_URL` si la commande `multica` ne connaît pas l’adresse de votre serveur.
3. Redémarrez le bureau. La dernière ligne des réglages ⚙️ dit « suivi en direct », ou ce qui manque.

Ce jeton agit en votre nom, dans tous vos espaces de travail. Il reste sur le serveur du bureau : il n’arrive jamais dans la page ni dans les journaux. **Toute personne qui a le mot de passe du bureau peut lire vos discussions avec les agents et y répondre**, alors que Multica les réserve à vous seul. Pour revenir en arrière, retirez la variable, redémarrez, puis supprimez le jeton dans Multica.

L’écoute demande Node 22 ou plus récent. Avec Node 20, les discussions marchent, et l’état reste relu toutes les 2 secondes.

### Sur votre téléphone

Le bureau s’ouvre sur un accueil sans 3D : ce qui vous attend, les agents au travail, les dernières activités et la recherche. Un bouton mène à la 3D.

![L’accueil, « Explique-moi » sur le tableau et « À toi de jouer », sur un téléphone](docs/telephone.jpg)

L’icône sur l’écran d’accueil et les notifications demandent une adresse HTTPS et un mot de passe administrateur.

1. **Donnez une adresse HTTPS privée au bureau.** Le plus simple est [Tailscale](https://tailscale.com) : installez-le sur l’ordinateur du bureau et sur le téléphone, avec le même compte, puis lancez `tailscale serve --bg 3050`. La commande affiche l’adresse, visible de vos seuls appareils. Avec votre propre nom de domaine, partez de `deploy/Caddyfile.example`.
2. **Ouvrez cette adresse sur le téléphone** et connectez-vous. Si `ALLOWED_HOSTS` est défini, ajoutez-y ce nom.
3. **Ajoutez l’icône** : « Installer » sur Android ; sur iPhone, dans Safari, « Partager » puis « Sur l’écran d’accueil ».
4. **Activez les notifications** : Réglages, « Prévenir cet appareil ». Sur iPhone, ouvrez d’abord le bureau par son icône.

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
| `MULTICA_TOKEN` | aucun | Jeton personnel de Multica : active le suivi en direct et les discussions |
| `MULTICA_URL` | celle de la CLI | Adresse du serveur Multica, utile seulement avec `MULTICA_TOKEN` |
| `POLL_SECONDS` / `FAST_SECONDS` | `30` / `2` | Délai entre deux lectures complètes / deux lectures de l’état |
| `REST_SECONDS` | `60` | Délai entre deux lectures légères quand aucune page n’est ouverte |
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
| `CAT_FILE` / `FEATS_FILE` / `TODO_FILE` / `PUSH_FILE` | `data/*.json` | Noms des chats, réussites par agent, points mis de côté, clés et appareils des notifications, gardés sur la machine |
| `PHONE_APP` | activé | `0` retire l’application et les notifications de tous les appareils |
| `PUSH_CONTACT` | adresse du dépôt | Contact donné au service de notification (`mailto:…` ou `https://…`) |
| `DEMO` | aucun | `1` = agents fictifs, sans Multica |
| `DEMO_WRITE` | aucun | `1` = en démonstration, permettre d’écrire dans les tickets (rien n’est enregistré) |

**Deux options seulement appellent un site externe pendant que le bureau tourne**, et elles sont coupées par défaut :

- **La météo réelle** : le serveur interroge [open-meteo.com](https://open-meteo.com) avec la position de la ville des heures de prière, arrondie à environ 10 km.
- **Les notifications sur téléphone** : le serveur appelle le service de votre navigateur (Google, Mozilla, Apple ou Microsoft). Le message est chiffré et ne contient ni nom ni ticket, sauf si vous le demandez. Ce service voit qu’un message passe, et quand.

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

## Comment ça marche

- `server.mjs` lit l’espace de travail avec la CLI `multica`, masque les adresses e-mail et les numéros de téléphone, puis envoie les changements au navigateur.
- `actions.mjs`, `admin.mjs`, `meetings.mjs`, `history.mjs` et `manage.mjs` traitent les actions, réservées aux personnes connectées.
- `cli.mjs` appelle la commande `multica`, sans passer par un shell.
- `ticket.mjs` lit et modifie la fiche d’un ticket, `files.mjs` reçoit et rend les fichiers joints, `find.mjs` fait la recherche ; côté page, `public/ticket*.js`, `templates.js` (les modèles), `composer.js` et `find.js`.
- `rhythm.mjs` décide quand relire Multica, `health.mjs` dit s’il répond, `static.mjs` compresse les fichiers.
- `multica-api.mjs`, `direct.mjs` et `chats.mjs` ne servent qu’avec un jeton : suivi en direct et discussions.
- `push.mjs` et `public/sw.js` : notifications et icône sur téléphone, sans bibliothèque.
- `cat-names.mjs` et `feats.mjs` gardent le nom des chats et les réussites des agents.
- `board.mjs` lit les tickets du tableau Kanban et déplace les cartes ; `public/board*.js` les dessine.
- `catalog*.mjs` contient la liste fermée des lectures et des actions des rubriques de Multica : une commande figée par ligne, chaque champ contrôlé.
- `public/entries.js` dit ce que range chaque entrée ; `tips.js` montre les explications, écrites dans `tips-data.js`.
- `todo.mjs`, `notify.mjs`, `usage.mjs` et `weather.mjs` préparent la liste « À toi de jouer », les notifications, la consommation et la météo.
- `reminder.mjs`, `garden.mjs` et `verses.mjs` gèrent le rappel de prière, le jardin et la traduction des versets.
- `public/` contient l’interface, en JavaScript simple avec three.js. `pace.js` règle la cadence, `presence.js` dit au serveur si quelqu’un est là, `world.js` et `shadows.js` évitent de recalculer ce qui n’a pas bougé, `order.js` dessine du premier plan vers le fond, `batch.js` et `gang.js` regroupent les objets, `tiers.js` et `quarters.js` allègent ce qui est loin ou hors champ, `stages.js` construit le décor par étapes et `ladder.js` règle la qualité « Belle » sur la machine. `dismiss.js` ferme un menu dès qu’on clique ailleurs. `lazy.js` charge un écran à sa première ouverture. `facade-styles.js` décrit chaque façade (forme des fenêtres, mur, reliefs), `facade.js` et `masonry.js` la construisent, `sign.js` et `logos.js` dessinent l’enseigne, `forecourt.js` et `paving.js` le parvis et ses dalles, `mosque.js` les mosquées ; `npm run banc -- --facades` pèse chaque style.
- Pas de base de données, pas de compilation, aucune dépendance npm.

```bash
npm test         # la CLI est simulée, aucun compte nécessaire
npm run banc     # compte ce qui est dessiné dans chaque vue, sans navigateur
```

Les essais refusent une nouveauté qui dépasse les plafonds de `scripts/banc.mjs`. Pour savoir d’où vient le poids d’une vue : `npm run banc -- --mode=muslim --views=souk --who=15`.

Les commentaires du code d’origine sont restés en portugais, pour pouvoir reprendre facilement les nouveautés du projet d’origine.

## Crédits et licence

- Projet d’origine : [agent-office-3d](https://github.com/cspgabriel/agent-office-3d), Gabriel Salles et contributeurs.
- Code sous [licence MIT](LICENSE).
- Ville en 3D : [Kenney](https://kenney.nl) (CC0) ; mobilier dessiné par le code. Robot : RobotExpressive, Tomás Laulhé / Quaternius (CC0). Icônes : [Lucide](https://lucide.dev) (ISC). Texte du Coran : [Tanzil](https://tanzil.net) (CC BY 3.0, sans modification). Détails dans [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
- Multica est une marque de ses propriétaires. Ce projet n’est affilié ni à Multica ni à Anthropic.

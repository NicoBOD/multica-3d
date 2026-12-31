# Fonctionnalités

Tout ce que fait le bureau, écran par écran. Les images viennent du mode démonstration : agents et tâches sont fictifs.

[← Retour au README](../README.md)

## Ce que vous voyez

- **Le bureau en direct** : les agents marchent, s’assoient, travaillent et se saluent. L’état est relu toutes les 2 secondes (10 sur un [serveur sans écran](configuration.md#sur-votre-ordinateur-ou-sur-un-serveur), ou quand personne n’a touché à la page depuis dix minutes), ou [suivi en direct](configuration.md#suivre-discuter-et-répondre-en-direct) avec un jeton. Sans page ouverte, le bureau se repose : une lecture légère par minute.
- **La journée en un coup d’œil** : le nombre d’exécutions du jour par agent, réussies ou échouées.
- **Les tâches planifiées** : prochaines exécutions sur les écrans du bureau, agenda des 24 prochaines heures.
- **L’historique** : exécutions, discussions et tickets, avec le détail de chaque étape.
- **De loin, des visages ; de près, des noms** : chaque agent porte une pastille avec son portrait, cerclée de vert s’il travaille et de rouge s’il est bloqué. En approchant, son nom et son travail apparaissent. Les tableaux font de même : trois gros chiffres de loin, la liste de près.
- **Un tableau Kanban** de tous les tickets, à déplacer d’une colonne à l’autre : [voir](#le-tableau-kanban).
- **La fiche complète d’un ticket** : discussion, fichiers, sous-tickets, propriétés et travail des agents : [voir](#la-fiche-dun-ticket).
- **Une recherche** (Ctrl+K) dans tout l’espace de travail : [voir](#rechercher).
- **Cinq entrées** pour tout trouver, et [une explication sur chaque bouton](#sy-retrouver). Tickets, projets, agents, documents et le reste de Multica s’y rangent, sans quitter le bureau.
- **Les réunions** : plusieurs agents réunis sur un même ticket, chacun avec sa salle. On peut [les regarder et en tirer un compte rendu](#suivre-revoir-compter).
- **« À toi de jouer »** : une seule liste de ce qui attend votre réponse : [voir](#savoir-quand-un-agent-a-besoin-de-vous).
- **Le tableau mural** : objectifs, blocages et tickets en cours, affichés dans l’espace de travail. Un clic l’ouvre en grand.
- **La vie du bureau** : les agents se saluent en se croisant et bavardent autour du thé. Ce qu’ils disent du travail vient des vraies données.
- **La météo** : soleil, nuages, brume ou pluie, au choix dans les réglages.
- **Les saisons** : arbres en fleurs au printemps, feuilles rousses en automne, sommets enneigés et un peu de neige dans le parc en hiver. Elles suivent la date, ou restent sur celle que vous choisissez.
- **Une lumière qui suit la journée** : le soleil entre par les baies, et ses taches s’allongent le soir. À la nuit tombée, une lampe s’allume là où un agent est installé.
- **Un étage à votre goût** : chaque pièce se déplace à la souris : [voir](#aménager-le-bureau).
- **Trois décors** : toit-terrasse, front de mer, ou sans décor pour les machines modestes.
- **Un monde vivant autour** : montagnes, mer, rue animée, passants et animaux : [voir](#le-monde-autour-du-bureau).
- **Un mode muslim**, à activer dans les réglages : [voir](mode-muslim.md).

| Façade | Réunion | Historique |
| --- | --- | --- |
| ![Façade au coucher du soleil](facade.jpg) | ![Salle de réunion](reunion.jpg) | ![Historique des exécutions](historique.jpg) |

Toutes ces images viennent du mode démonstration : les agents et les tâches sont fictifs.

## S’y retrouver

| Entrée | La question | Ce qu’on y trouve |
| --- | --- | --- |
| **Accueil** (1) | Qu’est-ce qui m’attend ? | Votre demande, « À toi de jouer », qui travaille, la boîte de réception, l’historique, la consommation |
| **Bureau** (2) | Que font mes agents ? | La 3D, les lieux, la visite à pied, la photo, l’aménagement |
| **Travail** (3) | Où en est le travail ? | Tableau, tickets, projets, documents, vues, dépôts |
| **Agents** (4) | Qui peut m’aider ? | Qui fait quoi, agents, équipes, compétences, machines, discussions, réunions |
| **Automatismes** (5) | Qu’est-ce qui part tout seul ? | Agenda, tâches planifiées, actions rapides, flux de travail, réveils |

![L’accueil, avec l’explication de « Automatismes »](entrees.jpg)

- **« Discuter »** est le seul endroit où parler à un agent : tous vos échanges avec lui s’y retrouvent, [avec ou sans jeton](configuration.md#suivre-discuter-et-répondre-en-direct).
- **« Créer »** (touche N) réunit tout ce qui commence quelque chose : confier un travail, discuter, réunir des agents, programmer une tâche.
- **Une explication sur chaque bouton**, et sur les principaux champs : restez une demi-seconde dessus, ou allez-y avec Tab. Elle dit à quoi il sert, puis prévient s’il lance un agent, consomme ou efface pour de bon.
- **« Explique-moi »** (touche F1) sert surtout au doigt : touchez un élément, son rôle s’affiche au lieu de l’action. Échap ou « Arrêter » pour finir.
- **Des modèles pour démarrer** : six tâches planifiées (revue de presse, bilan de la semaine, tri des bugs…), trois flux de travail et quatre actions rapides. Ils remplissent le formulaire, sans toucher à ce que vous avez écrit ; rien n’est créé avant votre accord.
- **Les réglages** séparent « Ce bureau » et « Multica » (statuts, étiquettes, propriétés, espace de travail). « Explications » y choisit partout, seulement sur les icônes, ou jamais.
- **Les couleurs** se choisissent dans les réglages ⚙️ : clair, sépia, sombre, ou comme l’appareil. Le choix reste dans votre navigateur et vaut aussi pour la page de connexion. Le bureau en 3D garde ses couleurs : pour le voir de nuit, changez l’heure de la scène.

Les noms restent écrits à toutes les tailles d’écran : quand la place manque, ils passent sous les icônes. Les textes des explications ne se chargent qu’à la première utilisation (14 Ko).

### Les raccourcis clavier

La touche `?` les rappelle partout. Ils se taisent quand vous écrivez dans un champ. La [fiche d’un ticket](#la-fiche-dun-ticket), le [tableau](#le-tableau-kanban) et [« À toi de jouer »](#savoir-quand-un-agent-a-besoin-de-vous) ont aussi les leurs.

| Touche | Effet |
| --- | --- |
| `Ctrl` + `K` (`Cmd` + `K` sur Mac) | Rechercher partout |
| `/` | Chercher un agent ; dans le tableau, chercher un ticket |
| `1` à `5` | Accueil, Bureau, Travail, Agents, Automatismes |
| `N` | Créer |
| `T` | « À toi de jouer » |
| `K` | Tableau des tickets |
| `F` | Fil en direct : ce qui vient de changer |
| `R` | Revoir une journée ; `Espace` met en pause |
| `B` `M` | L’intérieur du bureau, la façade |
| `V` `Y` | Visiter à pied ; de dos ou par ses yeux |
| `P` | Aménager |
| `C` | Photo ; `Espace` la prend |
| `F1` | « Explique-moi » |
| `Échap` | Fermer ce qui est ouvert |

### Une disposition selon votre usage

Une disposition met devant les pages utiles et range les autres sous « Tout voir ». Elle se choisit sur l’accueil ou dans les réglages, reste dans votre navigateur et ne change rien dans Multica.

| Disposition | Pour | À préparer dans Multica |
| --- | --- | --- |
| **Essentiel** | Débuter, ou un peu de tout | Bilan de la semaine, revue de presse |
| **Développement** | Créer et corriger une application | Tri des bugs, relectures en attente, dépendances, flux « Livraison » |
| **Contenu et marketing** | Articles, campagnes, lettres | Revue de presse, brouillon de la lettre, bilan, flux « Contenu » |
| **Réseaux sociaux** | Idées, publications, réponses | Idées de la semaine, bilan des publications, flux « Publication » |
| **Administration système** | Serveurs, sauvegardes, alertes | Contrôle du matin, sauvegardes, mises à jour, flux « Incident » |
| **Tout afficher** | Toutes les pages, sans tri | |

![L’accueil avec la disposition « Réseaux sociaux »](disposition.jpg)

- **À la première visite**, le bureau s’ouvre avec « Essentiel ». Un navigateur qui le connaît déjà garde toutes les pages.
- **Des demandes prêtes** se posent dans « Que veux-tu faire ? » : complétez-les, puis choisissez « Confier ».
- **« Préparer mon Multica »** montre des actions rapides, des tâches planifiées et un flux à cocher. Rien n’est coché d’avance, chaque consigne se lit avant, et ce qui existe déjà n’est pas créé deux fois.

Pour publier sur un réseau ou agir sur un serveur, un agent a besoin d’un outil relié ou d’un accès : la liste le rappelle.

## Savoir quand un agent a besoin de vous

- **« À toi de jouer »** (touche T) réunit les questions des agents, les tickets à décider, bloqués ou à relire, et les tâches en échec. Un point après l’autre : répondez, réglez ou reportez, et le suivant s’ouvre. Un report ou un archivage se retrouve dans la boîte de réception de Multica quand le point en vient ; sinon, le bureau s’en souvient. Tout se fait au clavier : `J`/`K` pour passer d’un point à l’autre, `R` répondre, `E` réglé, `H` plus tard, `Z` annuler.
- **Répondre en un clic** : quand un agent pose une question à choix, ses propositions sont des boutons, ici et dans la fiche du ticket (touches `1` à `9` dans « À toi de jouer »). Vous avez quatre secondes pour annuler, puis l’agent reprend le travail. S’il pose plusieurs questions, cochez puis envoyez ; vous pouvez aussi écrire votre réponse, ou fermer la question. Cela demande [le jeton Multica du bureau](configuration.md#suivre-discuter-et-répondre-en-direct). Sans jeton, votre choix part comme un message : l’agent le lit, mais la question reste affichée dans Multica.
- **Les agents viennent vous voir** : quand l’un d’eux a fini ou attend une réponse, il marche jusqu’à la terrasse et vous dit pourquoi. Un clic ouvre le ticket. Un réglage limite ces visites aux demandes, ou les coupe.
- **Les notifications du PC** vous préviennent même si la page est derrière une autre fenêtre. Sur Linux, ajoutez `DESKTOP_NOTIFY=1` : le serveur les envoie avec `notify-send`, tant qu’il est allumé. Ailleurs, le navigateur s’en charge quand la page est ouverte sur `localhost` ou en HTTPS.
- **Sur votre téléphone**, une notification peut arriver même quand le bureau n’est pas ouvert : voir [Sur votre téléphone](telephone.md).
- **Si Multica ne répond plus**, un bandeau le dit, avec la durée, la raison et un bouton pour réessayer. L’écran garde le dernier état connu.

![La liste « À toi de jouer », une question ouverte](a-toi-de-jouer.jpg)

## Rechercher

`Ctrl+K` cherche partout : agents, actions du bureau, tickets (jusque dans les commentaires), documents et projets. Champ vide, vos derniers éléments ouverts sont en tête.

![La recherche, avec des tickets et leurs extraits](recherche.jpg)

## La fiche d’un ticket

Cliquez sur un ticket, où que vous soyez : sa fiche s’ouvre avec la description, la discussion, les sous-tickets, les propriétés et le travail des agents. Cliquez sur le titre, la description ou une propriété pour les modifier. Après un changement, « Annuler » reste proposé pendant 8 secondes. Avant de lancer ou d’arrêter un agent, le bureau vous pose la question.

![La fiche d’un ticket : discussion, propriétés et agent au travail](ticket.jpg)

- **Répondre** : tapez « @ » pour appeler un agent, une équipe ou une personne. La fiche indique qui va se mettre au travail avant l’envoi. Si l’envoi échoue, votre texte reste, même après un rechargement de la page.
- **Appliquer ce qu’un agent propose** : terminer le ticket, changer sa priorité, le confier à un autre, le marquer comme doublon ou résoudre la discussion. Ces boutons sous son message marchent sans jeton.
- **Joindre** : collez, glissez ou choisissez jusqu’à 5 fichiers de 10 Mo. Les images s’affichent dans la fiche, les autres fichiers se téléchargent.
- **Actions rapides** : vos demandes fréquentes en boutons sous le titre, les plus utilisées d’abord. Avant l’envoi, la fiche nomme l’agent et montre la demande. Rien d’enregistré encore ? « Créer une action rapide » propose quatre modèles.
- **« Réveil »** fait revenir un agent dans une heure, demain à 9 h, régulièrement, ou quand les sous-tickets sont finis ou que la pull request avance.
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

![Le tableau Kanban](kanban.jpg)

- **Déplacer une carte** : à la souris, au doigt (appui long) ou depuis son menu. Les colonnes absentes du flux de travail du ticket s’estompent. Si un agent doit se mettre au travail, le tableau le nomme et vous demande d’abord : « Déplacer et lancer » ou « Déplacer sans lancer ». Tirer une des cartes choisies emporte toutes les autres.
- **Cinq dispositions** : tableau, couloirs (par projet, responsable ou ticket parent), liste, grille et planning.
- **Colonnes au choix** : par statut, par responsable, par projet ou selon une propriété à choix.
- **Filtres** : statut, priorité, responsable, projet, étiquette, échéance, propriétés, date, avec « est » ou « n’est pas ».
- **Vues enregistrées** : celles de Multica s’ouvrent ici, et vous pouvez y enregistrer votre affichage.
- **Plusieurs tickets à la fois** : cochez les cartes, puis changez leur statut, leur responsable, leur priorité, leur projet, leurs étiquettes ou leur échéance.
- **Au clavier** : flèches pour passer d’une carte à l’autre, Entrée pour ouvrir, X pour choisir, M pour le menu, / pour chercher.

Le tableau ne relit que ce qui a changé, toutes les 12 secondes, et seulement quand il est affiché. Il charge les 4 000 premiers tickets ouverts et les 1 000 derniers tickets terminés.

## Les rubriques de Multica

Ce que Multica permet de voir et de faire tient en 18 rubriques, rangées dans les entrées :

- **Accueil** : boîte de réception.
- **Travail** : tickets, projets, documents, vues enregistrées, dépôts.
- **Agents** : agents, équipes, compétences, machines.
- **Automatismes** : tâches planifiées, actions rapides, flux de travail, réveils.
- **Réglages** : statuts, étiquettes, propriétés, espace de travail.

![La rubrique Projets, avec un projet ouvert](menus-multica.jpg)

Chaque fiche a ses onglets et ses boutons : créer, modifier, attribuer, archiver… Une suppression définitive demande de recopier le nom de l’élément. Les actions demandent un [mot de passe administrateur](configuration.md#activer-les-actions) ; sans lui, les boutons restent visibles mais inactifs.

**Tâches planifiées** : une tâche a une seule fiche, la même depuis l’agenda, l’historique ou cette page. On y lit la fréquence en clair, les prochains départs, les cinquante dernières exécutions, ce qui la lance et les appels reçus d’autres services. Un seul formulaire sert à créer et à modifier : le projet et les membres prévenus sont sous « Plus d’options ». Le fuseau horaire s’y règle aussi à la création ; ensuite, chaque horaire a le sien.

**Réveils** réunit tous les agents qui vont revenir d’eux-mêmes sur un ticket : à une heure prévue, ou quand quelque chose change. « Arrêtés » montre ceux que vous avez désactivés et ceux que Multica a coupés. Avec un [jeton](configuration.md#suivre-discuter-et-répondre-en-direct), la page se lit en une fois et montre aussi vos discussions ; sans jeton, elle regarde les 60 tickets ouverts les plus récents, seulement quand vous l’ouvrez.

![Les réveils à venir](reveils.jpg)

**L’agent chef de projet**, dans la fiche d’un projet, garde l’objectif en tête et peut faire un point régulier : toutes les 30 minutes, toutes les heures, toutes les 4 heures ou une fois par jour, avec des heures de silence. Il n’écrit que si quelque chose mérite votre attention. Multica essaie encore cette fonction : si elle est éteinte dans votre espace, la fiche le dit ([comment l’ouvrir](configuration.md#agent-chef-de-projet)).

Toutes les commandes de la CLI 0.17.4 y sont, sauf deux groupes, chacun avec sa rubrique et ses raisons :

- **À faire dans le terminal** : connexion du compte, installation, arrêt des agents d’une machine, clés secrètes, envoi de fichiers isolés (dans la fiche d’un ticket, ils se joignent directement).
- **Seulement dans Multica** : ce que la CLI ne sait pas faire, comme les réglages de notification, les services reliés, les droits des membres ou l’abonnement.

Un test compare la liste des commandes de la CLI à celle du bureau : une commande oubliée le fait échouer.

## Suivre, revoir, compter

- **Suivre un agent** : depuis sa fiche, la caméra l’accompagne partout, ou montre ce qu’il voit.
- **Revoir une journée** (touche R) : le bureau rejoue les exécutions du jour choisi en accéléré, heures creuses sautées. Une frise montre les moments les plus chargés.
- **Regarder une réunion** : la caméra va sur la personne qui parle, avec son message en sous-titre. Le compte rendu se lit, se copie ou se télécharge. Une réunion passée garde les deux, et se relance avec un message.
- **La consommation** : jetons du jour et du mois, par agent et par modèle, avec une estimation au tarif public. Ce n’est pas une facture : avec un abonnement, vous ne payez pas ce montant.

| Une journée en accéléré | Une réunion filmée | Le tableau mural |
| --- | --- | --- |
| ![Le bureau pendant la lecture d’une journée](journee.jpg) | ![La caméra sur l’agent qui parle](reunion-filmee.jpg) | ![Objectifs, réponses attendues et tickets en cours](tableau.jpg) |

## Se déplacer

- **Le bouton « Lieux »** mène à chaque endroit : postes, salle de repos, réunion, dortoir, façade, plage…
- **Le bouton « Se déplacer »** affiche des flèches à l’écran et rappelle les gestes. Votre choix est gardé.
- **À la souris** : glisser pour avancer, clic droit et glisser pour tourner, molette pour s’approcher, double-clic pour aller à un endroit précis.
- **Au clavier** : flèches ou ZQSD.
- **À pied** : le bouton « Visiter à pied » (ou la touche V) place la caméra à hauteur d’yeux, à l’intérieur comme dehors. Un clic au sol suffit pour y aller, par les portes et les allées ; Échap pour en sortir. Les cloisons arrêtent, les meubles non.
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
- **« Place d’origine »** remet les pièces à leur place de départ.

![La fenêtre « Aménagement », à côté du bureau](amenagement.jpg)

Chaque navigateur garde son propre aménagement. Quand une rangée devient trop longue, elle passe à la ligne.

### Façade et enseigne

L’onglet **« Façade et enseigne »** change l’extérieur. Le bâtiment se transforme aussitôt, et trois boutons montrent l’ensemble, l’enseigne ou l’entrée.

![Changer la façade et l’enseigne](facade-enseigne.jpg)

- **Sept façades dans les deux modes** : Balcons fleuris, Haussmannien, Art déco, Brique et acier, Jardin suspendu, Verre et laiton, Les Orchidées (rubans blancs, verre sombre et angles ronds).
- **Quatre de plus en mode muslim** : Arcades de la médina, Palais andalou, Kasbah, Dentelle d’étoiles. Chaque mode garde la sienne.
- **Votre enseigne** : un texte (32 caractères, accents et arabe compris), une petite ligne, un logo parmi quatorze ou votre image, cinq matières, neuf choix de couleurs, sur le toit, à l’entrée ou nulle part.

![Les onze façades](facades.jpg)

Les sept façades classiques vont aussi avec les coupoles et les minarets du mode muslim :

![Les façades classiques en mode muslim](facades-mode-muslim.jpg)

Ces choix restent dans le navigateur. Votre image (PNG, JPEG ou WebP, 10 Mo au plus) est redessinée en petit par la page et n’est jamais envoyée au serveur. Une photo aux noms masqués remet l’enseigne d’origine, et dans la vue « Quartier » chaque bâtiment porte le nom de sa machine.

| Qualité | Façade |
| --- | --- |
| Très légère, Légère | Murs, fenêtres, balcons et enseigne ; ni pièces derrière les vitres, ni relief peint, ni fleurs |
| Belle | Pièces derrière les vitres et relief ; les fleurs et les petites moulures apparaissent à moins de 60 mètres |
| Maximale | La même chose, visible de deux fois plus loin, et une enseigne plus fine |

## Les petites vies du bureau

- **Des chats** : un dans chaque bâtiment, d’autres dans la rue, sur la promenade et devant les mosquées. Un clic les caresse, et une petite fiche permet de leur donner un nom, le même pour tous ceux qui regardent le bureau. De temps en temps, l’un d’eux vient dormir au bord d’un clavier.
- **Le ticket livré en main propre** : à chaque nouveau travail, un petit manchot facteur apporte un colis au bureau de l’agent, avec la référence du ticket. Le colis y reste tant que le travail dure.
- **L’humeur de l’équipe** : une ampoule quand un agent s’y met, une goutte de sueur quand il a beaucoup à faire, un point d’interrogation quand il est bloqué. Tout vient de son vrai état.
- **Un objet par métier** : loupe pour l’auditeur, palette pour le designer, casque pour l’accueil… Il est deviné d’après le nom et la description de l’agent. Vous pouvez en choisir un autre, ou aucun, dans l’onglet « Tenue » de sa fiche.
- **Des bureaux qui racontent une histoire** : à 10, 50 puis 250 exécutions réussies, chaque agent gagne un souvenir sur son bureau.
- **Les grandes étapes se fêtent** : toutes les 100 exécutions réussies de l’équipe, et à chaque projet terminé.
- **La surprise du jour** : une petite scène tirée de la date, la même pour tous. Elle passe une fois par jour, sans bouger la caméra.

| Un chat qu’on vient de caresser | Des colis, des plantes et des casques aux postes |
| --- | --- |
| ![Un chat assis au bord d’un clavier, entouré de cœurs](chat.jpg) | ![Quatre agents à leur poste, vus de près](postes.jpg) |

Dans les réglages ⚙️ :

- **Petites scènes** et **Surprise du jour** se coupent séparément. Ctrl+K permet de les revoir tout de suite.
- **Sons du bureau** (coupés au départ) : claviers feutrés, vagues, fontaines, oiseaux, et la rumeur du souk en mode muslim. Pas de musique. Plus vous vous approchez, plus on les entend. Ils se taisent pendant la prière et l’appel, et s’arrêtent quand l’onglet est caché.
- **Effet maquette** (coupé au départ) : un léger flou devant et derrière donne au bureau l’air d’une miniature.

## Le monde autour du bureau

- **La rue** : les passants marchent, s’assoient et traversent au feu vert. Taxis, voitures, bus et calèches ralentissent, freinent et les laissent passer.
- **Les personnages** clignent des yeux, parlent, se servent de leurs mains, et leurs vêtements suivent leurs gestes.
- **Les animaux** : chats, mouettes et chevaux, avec une démarche propre à chacun.
- **Le paysage** : une chaîne de montagnes enneigées, une plage aux vagues qui se brisent, des arbres et de l’herbe qui bougent avec le vent.
- **Le ciel** suit l’heure : nuages, coucher de soleil, étoiles. La lune a la forme qu’elle a ce jour-là dans le calendrier hégirien. Le soir, les réverbères, les phares et les fenêtres s’allument.

| La rue | La plage |
| --- | --- |
| ![Passants, voitures et calèche le long de la promenade](rue.jpg) | ![Vagues, barques et parasols au coucher du soleil](plage.jpg) |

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

Le bureau ne redessine que ce qu’il faut, quand il le faut. En qualité « Belle », il affiche environ 60 images par seconde pendant que vous vous déplacez, 20 quand vous regardez sans toucher à rien, et 12 quand une autre fenêtre est active depuis une minute. Après 5 minutes sans geste, la 3D se met en veille : la dernière image reste affichée, plus rien n’est dessiné et la liste des agents continue de se mettre à jour. Le délai se règle dans ⚙️ (1, 5, 15 minutes ou jamais) ; à 15 minutes ou sur « Jamais », la cadence tombe à 5 images par seconde après dix minutes. Le premier geste rend aussitôt la pleine cadence et fait tout relire. Rien ne s’endort pendant une journée revue, une réunion filmée, un agent suivi ou un tournage. Dans un onglet caché ou en vue « Liste », la 3D est en pause. Chaque image est dessinée du premier plan vers le fond, ciel en dernier : ce qui est caché derrière un mur ou un meuble n’est presque plus calculé.

Si votre système demande de réduire les animations, la scène reste immobile : les agents sont directement à leur place, le décor ne bouge pas, et une image n’est redessinée que quand quelque chose change.

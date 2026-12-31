# Configuration

Connexion à Multica, actions, suivi en direct, exposition sur le réseau et variables.

[← Retour au README](../README.md)

## Sur votre ordinateur ou sur un serveur

Le même code sert aux deux : au démarrage, le bureau regarde s’il y a un écran (Linux : `DISPLAY`, `WAYLAND_DISPLAY` ou `XDG_CURRENT_DESKTOP` ; macOS et Windows : toujours un poste) et le dit sur sa première ligne. `PROFIL=poste` ou `PROFIL=serveur` impose le choix.

| | Poste (votre ordinateur) | Serveur (sans écran) |
| --- | --- | --- |
| Rythme de lecture par défaut | toutes les 30 s, l’état toutes les 2 s | toutes les 60 s, l’état toutes les 10 s |
| `DESKTOP_NOTIFY=1` | sous Linux avec `notify-send` : notifications de l’ordinateur ; sinon, navigateur et téléphone | ignoré : navigateur et téléphone |
| Connexion à Multica | `multica login` suffit | `MULTICA_TOKEN` suffit, sans `multica login` |
| Accès | `127.0.0.1`, mot de passe au choix | HTTPS et mot de passe |

Un réglage écrit (`POLL_SECONDS`, `FAST_SECONDS`…) reste toujours le plus fort. Le jeton n’est prêté à la commande `multica` que si elle n’est pas connectée elle-même.

## Activer les actions

Un mot de passe administrateur permet de créer des tâches, commenter, relancer, planifier, réunir des agents ou modifier leur configuration.

1. Affichez l’empreinte de votre mot de passe (8 caractères au moins), puis une clé pour les sessions :

```bash
node server.mjs --hash-password 'votre-mot-de-passe'
node -p "require('crypto').randomBytes(32).toString('hex')"
```

2. Écrivez-les dans un fichier `.env`, à la racine du projet. Git l’ignore : il reste chez vous.

```ini
ADMIN_PASSWORD_HASH='<empreinte>'
SESSION_SECRET=<clé>
```

3. Lancez le bureau avec ce fichier. La commande est la même sous Linux, macOS et Windows :

```bash
node --env-file=.env server.mjs
```

Tout le site demande alors une connexion. Gardez les apostrophes simples autour de l’empreinte, car elle contient des signes `$`. Une empreinte abîmée refuse toute connexion, et le journal le dit. Sans `SESSION_SECRET`, la clé change à chaque démarrage : tout le monde doit se reconnecter.

Le fichier `.env` accepte toutes les [variables ci-dessous](#réglages). Sur un serveur, elles vont dans le fichier du service : voir [Installer sur un serveur](serveur.md).

**Fermer les sessions.** « Se déconnecter » ferme la session de cet appareil. Pour fermer toutes les autres (téléphone perdu, mot de passe connu de trop de monde), changez le mot de passe et redémarrez : les anciennes connexions ne valent plus rien. Changer `SESSION_SECRET` a le même effet.

**Trop d’erreurs.** Cinq mots de passe faux bloquent une adresse pendant 15 minutes. Si votre relais HTTPS tourne sur une autre machine que le bureau, donnez son adresse dans `TRUSTED_PROXY` : sinon, tous les visiteurs comptent pour une seule adresse.

## Suivre, discuter et répondre en direct

En option, le bureau peut écouter Multica au lieu de le relire : un agent qui commence ou finit bouge aussitôt, et les notifications partent tout de suite. Vous pouvez aussi **discuter avec un agent sans créer de ticket** : bouton « Discuter » sur sa fiche, ou Ctrl+K. La réponse s’écrit sous vos yeux, et vous pouvez l’arrêter. Sans jeton, le même bouton marche aussi, mais vos échanges s’écrivent dans un ticket réservé, un par agent. Quand vous ajoutez le jeton, ce ticket reste à relire dans la liste des discussions de l’agent. Enfin, vous **répondez en un clic** aux questions à choix des agents.

1. Dans Multica, ouvrez **Paramètres → Accès développeur → Jetons API** et créez un jeton. Il commence par `mul_` et ne s’affiche qu’une fois.
2. Donnez-le au bureau par la variable `MULTICA_TOKEN`, dans un fichier lisible par vous seul (celui de `EnvironmentFile`, par exemple). Ajoutez `MULTICA_URL` si la commande `multica` ne connaît pas l’adresse de votre serveur.
3. Redémarrez le bureau. La dernière ligne des réglages ⚙️ dit « suivi en direct », ou ce qui manque.

Ce jeton agit en votre nom, dans tous vos espaces de travail. Il reste sur le serveur du bureau : il n’arrive jamais dans la page ni dans les journaux. **Toute personne qui a le mot de passe du bureau peut lire vos discussions avec les agents, y répondre, et répondre en votre nom à leurs questions**, alors que Multica réserve ces discussions à vous seul. Une réponse envoyée remet un agent au travail et ne se reprend pas. Pour revenir en arrière, retirez la variable, redémarrez, puis supprimez le jeton dans Multica.

L’écoute demande Node 22 ou plus récent. Avec Node 20, les discussions marchent, et l’état reste relu à intervalles réguliers (toutes les 2 secondes sur un poste, 10 sur un serveur).

## Agent chef de projet

Cette fonction demande Multica 0.17.2 ou plus récent. Multica l’essaie encore et la laisse éteinte par défaut : l’onglet « Agent chef de projet » d’un projet le dit quand c’est le cas.

Si le serveur de Multica est à vous, ajoutez `FF_MULTICA_V1=true` aux variables du serveur (pas à celles du bureau), puis redémarrez-le. Avec le fichier `docker-compose.selfhost.yml` fourni par Multica, cette variable n’est pas transmise d’avance : ajoutez-la à la rubrique `environment` du serveur. Elle change aussi des écrans du site de Multica pour tout le monde, et peut encore bouger d’une version à l’autre. Pour revenir en arrière, retirez-la et redémarrez.

Sur le service en ligne de Multica, seul Multica peut l’ouvrir.

## À savoir avant d’exposer le bureau

- Le bureau agit **avec le compte Multica connecté sur la machine**. Toute personne qui a le mot de passe agit donc en votre nom.
- Sans mot de passe, toute personne qui atteint l’adresse voit les noms des agents, les titres des tickets et des extraits de leur travail.
- Par défaut, il n’écoute que sur la machine locale (`127.0.0.1`). Pour l’ouvrir plus largement, placez-le derrière HTTPS (exemple dans `deploy/Caddyfile.example`) et ajoutez `COOKIE_SECURE=1`.
- Sans mot de passe, un bureau local n’accepte que `localhost`, une adresse en chiffres, un nom sans point ou de réseau local (`.local`, `.lan`, `.internal`, `.home.arpa`), un nom inventé comme `multica.3d`, un nom Tailscale (`….ts.net`) et celui de `PUBLIC_URL`. Un site malveillant ne peut donc pas lire le bureau en faisant pointer son nom vers votre machine. Derrière un relais avec votre propre nom de domaine, ajoutez ce nom à `ALLOWED_HOSTS` : la page « Adresse non autorisée » le rappelle.
- **N’utilisez jamais `OPEN_READ` derrière un relais ou un tunnel.** Le bureau refuse les demandes qui portent l’en-tête d’un relais (`X-Forwarded-For`, `Via`…) ou qui arrivent en HTTP/1.0, comme derrière un nginx réglé au plus court, mais certains relais ne laissent aucun signe : leurs visiteurs passent alors pour cet ordinateur, et lisent tout. Pour un accès à distance, mettez un mot de passe.

## Réglages

Un réglage « oui ou non » accepte `1`, `true`, `oui`, `yes` ou `on`. Un nombre à virgule s’écrit avec un point ou une virgule. Une valeur que le bureau ne comprend pas est signalée au démarrage, dans la fenêtre ou le journal du service, et la valeur par défaut s’applique.

| Variable | Par défaut | Rôle |
| --- | --- | --- |
| `PORT` / `HOST` | `3050` / `127.0.0.1` | Adresse d’écoute |
| `ALLOWED_HOSTS` | tous, sauf bureau local sans mot de passe (voir plus haut) | Seuls noms acceptés dans l’adresse, en plus de `localhost`, séparés par des virgules (ex. `multica.3d`) |
| `IDLE_EXIT_MINUTES` | jamais | Éteint le serveur après ce nombre de minutes sans onglet ouvert, pour un usage à la demande (voir plus bas) |
| `TIMEZONE` | `Europe/Paris` | Fuseau horaire de l’affichage, du compteur du jour et des tâches planifiées |
| `MULTICA_BIN` | `multica` | Chemin de la CLI |
| `MULTICA_WORKSPACE_ID` | celui de la CLI | Espace de travail affiché ; `multica workspace list` donne les identifiants |
| `MULTICA_TOKEN` | aucun | Jeton personnel de Multica : active le suivi en direct, les discussions et les réponses en un clic |
| `MULTICA_URL` | celle de la CLI | Adresse du serveur Multica, utile seulement avec `MULTICA_TOKEN` |
| `PROFIL` | deviné | `poste` ou `serveur` : ne change que les valeurs par défaut (voir plus haut) |
| `POLL_SECONDS` / `FAST_SECONDS` | `30` / `2` (serveur : `60` / `10`) | Délai entre deux lectures complètes / deux lectures de l’état, en secondes (1 au moins) |
| `REST_SECONDS` | `60` | Délai entre deux lectures légères quand aucune page n’est ouverte |
| `ADMIN_PASSWORD_HASH` | aucun | Empreinte du mot de passe ; active la connexion et les actions |
| `OPEN_READ` | aucun | `1` = tout lire sans mot de passe, depuis cet ordinateur uniquement. Jamais derrière un relais ou un tunnel |
| `SESSION_SECRET` | aléatoire à chaque démarrage | Clé des sessions ; à fixer pour rester connecté après un redémarrage |
| `SESSION_HOURS` | `168` | Durée d’une session, en heures (un nombre seul) |
| `TRUSTED_PROXY` | cet ordinateur | Adresse du relais HTTPS s’il tourne sur une autre machine (plusieurs : séparées par des virgules). Sert à compter les erreurs de mot de passe par visiteur |
| `COOKIE_SECURE` | automatique | `1` impose des cookies réservés à HTTPS |
| `PRAYER_CITY` | aucune | Ville des heures de prière, choisie d’office à l’ouverture. Si elle n’est pas dans la liste, il lui faut ses coordonnées : sinon le journal le dit, et une autre ville est prise |
| `PRAYER_LAT` / `PRAYER_LON` / `PRAYER_TZ` | aucun | Coordonnées et fuseau de cette ville. Pour une ville de la liste, ils remplacent les siens |
| `PRAYER_METHOD` | celle de la ville, ou `lmi` hors de la liste | Méthode de calcul, avec `PRAYER_CITY` seulement : `maroc`, `france`, `lmi` (Ligue islamique mondiale), `mecque`, `egypte`, `turquie` ou `tunisie` |
| `DESKTOP_NOTIFY` | aucun | `1` = notifications du PC avec `notify-send` (Linux). Si ce programme manque ou échoue, le journal le dit et le navigateur prend le relais |
| `PUBLIC_URL` | `http://localhost:PORT` | Adresse ouverte par un clic sur une notification |
| `WAITING_STATUSES` | déduits de leur nom | Statuts qui attendent une décision humaine, séparés par des virgules (ex. `decision,a_valider`) |
| `PRICES_FILE` | tarifs inclus | Fichier JSON de tarifs, de même forme que le tableau de `prices.mjs`. L’écriture du cache y est comptée au tarif de 5 minutes, car Multica ne dit pas sa durée : si vos agents gardent le cache une heure, indiquez pour `write` deux fois le prix d’entrée |
| `BRAND_NAME` / `BRAND_LOGO` | `Multica 3D` / `/brand/logo.svg` | Nom : en haut de la page et sur la page de connexion (sans ce réglage, « Bureau des agents »), titre de l’onglet, icône du téléphone, enseigne, polo et photos. Logo : adresse d’une image |
| `DOCS_URL` | le guide sur GitHub | Dossier où mènent les liens « Voir comment faire » et « Guide du bureau » : l’adresse qui contient `configuration.md` et `telephone.md`, pour une copie du projet |
| `ACK_FILE` / `LOOK_FILE` / `MEETING_FILE` / `USAGE_FILE` / `NOTIFY_FILE` | `data/*.json` | Échecs archivés, tenues, réunions, consommation déjà lue et notifications envoyées, gardés sur la machine |
| `TALK_FILE` | `data/talks.json` | Ticket où s’écrivent vos échanges avec chaque agent quand le bureau n’a pas de jeton, gardé sur la machine |
| `REMINDER_FILE` / `GARDEN_FILE` / `TRANSLATION_FILE` | `data/*.json` | Rappel de prière, exécutions réussies par jour et traduction française, gardés sur la machine |
| `SESSION_FILE` | `data/sessions.json` | Sessions fermées avant l’heure, gardées sur la machine |
| `CAT_FILE` / `FEATS_FILE` / `TODO_FILE` / `SEEN_FILE` / `PUSH_FILE` | `data/*.json` | Noms des chats, réussites par agent, points mis de côté, points déjà annoncés, clés et appareils des notifications, gardés sur la machine |
| `PHONE_APP` | activé | `0` retire l’application et les notifications de tous les appareils |
| `PUSH_CONTACT` | adresse du dépôt | Contact donné au service de notification (`mailto:…` ou `https://…`) |
| `DEMO` | aucun | `1` = agents fictifs, sans Multica |
| `DEMO_WRITE` | aucun | `1` = en démonstration, permettre d’écrire dans les tickets (rien n’est enregistré) |

**Protections de la page.** Le bureau n’exécute que ses propres fichiers, et refuse de s’afficher dans le cadre (`iframe`) d’un autre site.

**Deux options seulement appellent un site externe pendant que le bureau tourne**, et elles sont coupées par défaut :

- **La météo réelle** : le serveur interroge [open-meteo.com](https://open-meteo.com) avec la position de la ville des heures de prière, arrondie à environ 10 km.
- **Les notifications sur téléphone** : le serveur appelle le service de votre navigateur (Google, Mozilla, Apple ou Microsoft). Le message est chiffré et ne contient ni nom ni ticket, sauf si vous le demandez. Ce service voit qu’un message passe, et quand.

Pour soulager la machine ou le serveur Multica, augmentez `FAST_SECONDS` (10 par exemple) et choisissez la qualité « Très légère » dans les réglages ⚙️.

## S’éteindre quand personne ne regarde

`IDLE_EXIT_MINUTES=30` éteint le bureau après 30 minutes sans onglet ouvert. **Rien ne le rallume tout seul** : recharger la page ne suffit pas, il faut le relancer sur sa machine.

- **Sur votre ordinateur** : relancez-le comme d’habitude (`npm start`, ou votre raccourci).
- **Avec le service systemd de `deploy/`** : remplacez `Restart=always` par `Restart=on-failure`. Avec `always`, systemd le rallume cinq secondes après chaque arrêt, et chaque démarrage relit tout Multica : c’est pire que de le laisser allumé. Rallumez-le ensuite avec `sudo systemctl start <service>`.
- **Pour qu’une visite le rallume**, il faut un relais qui garde l’adresse ouverte et démarre le service à la première demande, comme [`systemd-socket-proxyd`](https://www.freedesktop.org/software/systemd/man/latest/systemd-socket-proxyd.html). Ce montage n’est pas fourni.

Sans cette option, un bureau que personne ne regarde ne lit déjà Multica qu’une fois par minute (`REST_SECONDS`), et `REST_SECONDS=600` le ramène à une fois toutes les dix minutes. C’est le plus simple dans la plupart des cas.

## Le service systemd

[Installer sur un serveur](serveur.md) donne les commandes dans l’ordre : service, adresse et mises à jour automatiques, avec les modèles du dossier `deploy/`. Pour un service déjà installé, reprenez du modèle `KillMode=mixed` et `TimeoutStopSec=30`, qui laissent finir l’action en cours avant un arrêt.

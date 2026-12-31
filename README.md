# Multica 3D

**Voyez vos agents IA travailler, dans un bureau en 3D.** Chaque agent de votre espace [Multica](https://multica.ai) rejoint son poste quand il commence une tâche, se réunit avec les autres, et patiente dans une salle à part quand il est bloqué. Vous savez d’un coup d’œil qui fait quoi, et qui attend votre réponse.

[![Essais](https://github.com/NicoBOD/multica-3d/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/NicoBOD/multica-3d/actions/workflows/test.yml)
[![Licence MIT](https://img.shields.io/badge/licence-MIT-2e7d5b)](LICENSE)
[![Node.js 20 ou plus](https://img.shields.io/badge/node-%E2%89%A5%2020-2e7d5b)](https://nodejs.org)
[![Aucune dépendance npm](https://img.shields.io/badge/d%C3%A9pendances%20npm-0-2e7d5b)](package.json)

![Le bureau vu d’en haut : postes, salles de réunion, salle des agents bloqués](docs/bureau.jpg)

> 🇬🇧 **In short:** a live 3D office for your [Multica](https://multica.ai) AI agents. Read-only by default, no npm dependencies, demo mode included. The interface is in French; for English or Portuguese, see the original project, [agent-office-3d](https://github.com/cspgabriel/agent-office-3d).

[Essayer](#essayer-en-30-secondes) · [Fonctions](#ce-que-vous-pouvez-faire) · [Brancher à Multica](#brancher-à-votre-espace-multica) · [Sécurité](#sécurité-et-vie-privée) · [Documentation](#documentation) · [Contribuer](#contribuer)

## Essayer en 30 secondes

Aucun compte n’est nécessaire : le mode démonstration fait vivre 28 agents fictifs. Il faut [Node.js](https://nodejs.org) 20 ou plus récent et un navigateur avec WebGL 2.

```bash
git clone https://github.com/NicoBOD/multica-3d
cd multica-3d
DEMO=1 npm start
```

Ouvrez <http://127.0.0.1:3050>. Sous Windows (PowerShell), la dernière ligne devient `$env:DEMO=1; npm start`.

Ajoutez `DEMO_WRITE=1` pour essayer aussi d’écrire dans les tickets : rien n’est enregistré. Un bureau de démonstration peut rester allumé : ses dates avancent avec les jours.

## C’est quoi, Multica ?

[Multica](https://github.com/multica-ai/multica) est un espace de travail pour agents IA : on confie des tickets à Claude Code, Codex et d’autres, comme à des collègues, sur un tableau partagé. Multica 3D s’y branche et montre ce qui s’y passe. C’est un projet indépendant, **non affilié à Multica**.

## Ce que vous pouvez faire

- **Voir l’équipe en direct** : qui travaille, qui est disponible, qui est bloqué, et sur quel ticket.
- **Répondre au bon moment** : « À toi de jouer » réunit les questions des agents, les décisions à prendre et les échecs dans une seule liste. Une question à choix se règle en un clic.
- **Piloter les tickets** : tableau Kanban, fiche complète, fichiers, mentions, travail de l’agent en direct.
- **Suivre les réunions** : la caméra va sur l’agent qui parle, et le compte rendu se télécharge.
- **Revoir une journée** en accéléré, et suivre la consommation par agent et par modèle.
- **Tout retrouver** avec `Ctrl+K`, et comprendre chaque bouton grâce à son explication.
- **Emporter le bureau** sur votre téléphone, avec des notifications.
- **Choisir vos couleurs** : clair, sépia, sombre, ou comme l’appareil.

| « À toi de jouer » | Le tableau Kanban |
| --- | --- |
| ![Une question d’agent et ses réponses proposées](docs/a-toi-de-jouer.jpg) | ![Les tickets en colonnes, par statut](docs/kanban.jpg) |
| **La fiche d’un ticket** | **Une réunion filmée** |
| ![Un agent au travail sur un ticket](docs/ticket.jpg) | ![La caméra sur l’agent qui parle, avec son message](docs/reunion-filmee.jpg) |

Il y a aussi des saisons, onze façades, une visite à pied, des chats à caresser… Tout est dans [les fonctionnalités](docs/fonctionnalites.md).

### Le mode muslim

Un réglage transforme le bureau en médina au pied de l’Atlas : salle de prière, heures de prière calculées sur place, calendrier hégirien, verset du jour, souk et jardin andalou. [Le découvrir](docs/mode-muslim.md).

![La grande mosquée du mode muslim, devant l’Atlas](docs/mode-muslim-mosquee.jpg)

## Brancher à votre espace Multica

1. Installez la [CLI Multica](https://multica.ai), puis connectez-vous avec `multica login`.
2. Lancez le bureau avec `npm start`, puis ouvrez <http://127.0.0.1:3050>.

Il montre l’espace de travail choisi dans la CLI. Pour un autre espace, `multica workspace list` donne son identifiant :

```bash
MULTICA_WORKSPACE_ID=<identifiant> npm start            # Linux et macOS
$env:MULTICA_WORKSPACE_ID="<identifiant>"; npm start    # Windows (PowerShell)
```

**Il est en lecture seule par défaut** : vous regardez, rien ne change dans Multica. Les tickets, l’historique et les réunions demandent une connexion. Pour tout lire sans mot de passe sur votre propre ordinateur, ajoutez `OPEN_READ=1`. Ce réglage est ignoré si le serveur écoute le réseau (`HOST`), ou dès qu’un mot de passe est défini. Ne le placez jamais derrière un relais ou un tunnel : le bureau ne peut pas toujours les reconnaître.

Pour créer des tickets, répondre ou relancer un agent, [définissez un mot de passe administrateur](docs/configuration.md#activer-les-actions).

## Sécurité et vie privée

- Le serveur n’écoute que sur votre machine (`127.0.0.1`), sauf si vous en décidez autrement.
- Il agit **avec le compte Multica connecté sur la machine** : qui a le mot de passe du bureau agit en votre nom.
- Il masque les adresses e-mail, les numéros de téléphone et les clés ou jetons courants avant de les envoyer au navigateur. C’est une aide, pas une garantie : un format inhabituel peut passer.
- Deux options seulement appellent un site externe, et elles sont coupées par défaut : la météo réelle et les notifications sur téléphone.

Avant d’ouvrir le bureau à d’autres machines, lisez [À savoir avant d’exposer le bureau](docs/configuration.md#à-savoir-avant-dexposer-le-bureau). Pour signaler une faille : [SECURITY.md](SECURITY.md).

## Documentation

| Guide | Ce qu’on y trouve |
| --- | --- |
| [Fonctionnalités](docs/fonctionnalites.md) | Chaque écran, les raccourcis clavier, l’aménagement, les réglages d’image |
| [Configuration](docs/configuration.md) | Mot de passe, suivi en direct, exposition sur le réseau, toutes les variables |
| [Installer sur un serveur](docs/serveur.md) | Service systemd, adresse, mises à jour automatiques |
| [Sur votre téléphone](docs/telephone.md) | Icône et notifications |
| [Mode muslim](docs/mode-muslim.md) | Décors, heures de prière, calendrier, verset du jour |
| [Architecture](docs/architecture.md) | Le rôle de chaque fichier, les essais, les écarts avec le projet d’origine |

## Contribuer

Les idées, les signalements et les pull requests sont bienvenus, même petits. Pas de compilation ni de dépendance à installer : on modifie un fichier, on recharge la page.

- Une idée ou un bug : [ouvrez une issue](https://github.com/NicoBOD/multica-3d/issues/new/choose).
- Une première contribution : [CONTRIBUTING.md](CONTRIBUTING.md) donne des pistes.
- Le projet vous plaît ? Une étoile aide d’autres personnes à le trouver.

## Crédits et licence

Multica 3D est la version française, enrichie, d’[agent-office-3d](https://github.com/cspgabriel/agent-office-3d), créé par **Gabriel Salles** et ses contributeurs. Elle est maintenue par [Nicolas Bodaine](https://github.com/NicoBOD), qui met en place des équipes d’agents IA en entreprise avec [ZamanIA](https://zamania.fr).

- Code sous [licence MIT](LICENSE).
- Ville en 3D : [Kenney](https://kenney.nl) (CC0) ; mobilier dessiné par le code. Robot : RobotExpressive, Tomás Laulhé / Quaternius (CC0). Icônes : [Lucide](https://lucide.dev) (ISC). Texte du Coran : [Tanzil](https://tanzil.net) (CC BY 3.0, sans modification). Détails dans [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
- Multica est une marque de ses propriétaires. Ce projet n’est affilié ni à Multica ni à Anthropic.

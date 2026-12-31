# Contribuer

Les corrections et les idées sont bienvenues, par une issue ou une pull request.

## Essayer en local

```bash
DEMO=1 npm start   # agents fictifs, aucun compte Multica nécessaire
npm test           # la CLI Multica est simulée
npm run banc       # compte ce qui est dessiné dans chaque vue
```

## Par où commencer

- **Sans coder** : essayez la démonstration sur votre machine et signalez ce qui surprend, avec le navigateur et la carte graphique utilisés.
- **Un texte** : les explications des boutons sont dans `public/tips-data.js`.
- **Un décor** : une façade se décrit dans `public/facade-styles.js`, un logo d’enseigne dans `public/logos.js`.
- **Une ville** pour les heures de prière : la liste est dans `public/prayer.js`.
- **Plus gros** : ouvrez d’abord une issue pour en parler. [docs/architecture.md](docs/architecture.md) dit à quoi sert chaque fichier.

## Proposer une pull request

1. Créez une branche à partir de `main`.
2. Un sujet par pull request, avec une capture en mode démonstration si l’écran change.
3. Vérifiez que `npm test` passe : les mêmes essais tournent sur GitHub, sous Linux avec Node 20, 22 et 24, et sous Windows et macOS avec Node 24 (sauf la mise à jour d’un serveur, propre à Linux). Sous Windows, `npm test` demande Node 22.

## Repères

- Aucune dépendance npm et aucune étape de compilation : c’est voulu, merci de garder ce principe.
- Les textes affichés sont en français, avec l’apostrophe « ’ ».
- Une chose, un mot. `test/textes.test.mjs` refuse les anciens :

  | On écrit | Et non |
  | --- | --- |
  | compétence | skill |
  | machine (l’ordinateur), outil d’IA (Claude, Codex…) | runtime, moteur |
  | consignes | instructions, prompt système |
  | réflexion | raisonnement |
  | en même temps | exécutions simultanées |
  | discussion, discuter | chat (c’est l’animal), conversation |
  | ticket ; tâche planifiée | tâche, pour un ticket |
  | exécution réussie (jardin, souvenirs, fêtes) | tâche réussie |
  | jetons (la consommation), jeton d’accès (la clé) | tokens |
  | déclencheur (ce qui lance une tâche planifiée), départ (chaque fois) | passage |
  | appel extérieur, appels reçus | webhook, livraison |
  | réveil (un agent revient sur un ticket) | retour |
  | arrêter une exécution | annuler |
  | ignorée (une exécution sautée) | passée |
  | bureau (l’application) | panneau |

- Un message d’erreur dit ce qui s’est passé, puis quoi faire. Le détail technique va dans le journal du serveur.
- La langue et le fuseau horaire sont dans `public/locale.js`, les libellés de statut dans `public/statuses.js`.
- Les commentaires du code d’origine sont en portugais. Ils sont conservés pour pouvoir reprendre facilement les mises à jour du projet d’origine.
- Une nouvelle commande `multica` doit passer par `execFile` avec des arguments séparés, et chaque valeur reçue du navigateur doit être vérifiée avant.
- Ne publiez jamais d’identifiant d’espace de travail, de jeton ni de capture montrant de vraies données : utilisez le mode démonstration.
- Un nouvel objet dans la scène reste sous les plafonds de `scripts/banc.mjs` ; un nouveau texte dans la scène se cache quand la photo masque les noms.
- Un nouveau fichier du serveur a sa ligne dans `docs/architecture.md`, un nouveau réglage la sienne dans `docs/configuration.md` : les essais le vérifient.
- Un geste important s’essaie dans `test/screens.test.mjs`, qui ouvre l’interface entière sans navigateur.
- Un nouvel écran a sa place dans `public/entries.js`, et une nouvelle action son explication dans `public/tips-data.js` : les essais le vérifient.

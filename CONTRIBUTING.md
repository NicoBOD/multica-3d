# Contribuer

Les corrections et les idées sont bienvenues, par une issue ou une pull request.

## Essayer en local

```bash
DEMO=1 npm start   # agents fictifs, aucun compte Multica nécessaire
npm test           # la CLI Multica est simulée
npm run banc       # compte ce qui est dessiné dans chaque vue
```

## Repères

- Aucune dépendance npm et aucune étape de compilation : c’est voulu, merci de garder ce principe.
- Les textes affichés sont en français, avec l’apostrophe « ’ ».
- La langue et le fuseau horaire sont dans `public/locale.js`, les libellés de statut dans `public/statuses.js`.
- Les commentaires du code d’origine sont en portugais. Ils sont conservés pour pouvoir reprendre facilement les mises à jour du projet d’origine.
- Une nouvelle commande `multica` doit passer par `execFile` avec des arguments séparés, et chaque valeur reçue du navigateur doit être vérifiée avant.
- Ne publiez jamais d’identifiant d’espace de travail, de jeton ni de capture montrant de vraies données : utilisez le mode démonstration.
- Un nouvel objet dans la scène reste sous les plafonds de `scripts/banc.mjs` ; un nouveau texte dans la scène se cache quand la photo masque les noms.
- Un nouvel écran a sa place dans `public/entries.js`, et une nouvelle action son explication dans `public/tips-data.js` : les essais le vérifient.

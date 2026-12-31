# Sécurité

Le bureau agit avec le compte Multica connecté sur la machine : une faille peut donc toucher un vrai espace de travail.

## Signaler une faille

N’ouvrez pas d’issue publique. Utilisez [le signalement privé de GitHub](https://github.com/NicoBOD/multica-3d/security/advisories/new) et décrivez :

- ce qu’une personne malveillante pourrait faire ;
- les étapes pour le reproduire, si possible en mode démonstration (`DEMO=1`) ;
- la version ou le commit (en bas des réglages ⚙️, ou sur la première ligne du journal), et les réglages utilisés (`HOST`, `OPEN_READ`…).

N’envoyez jamais de jeton, de mot de passe ni de vraies données.

## Versions suivies

Seule la branche `main` reçoit des corrections.

## Avant d’exposer le bureau

Lisez [les précautions](docs/configuration.md#à-savoir-avant-dexposer-le-bureau) : mot de passe, HTTPS et `COOKIE_SECURE=1`.

# Sur votre téléphone

Une icône sur l’écran d’accueil et des notifications, même quand le bureau n’est pas ouvert.

[← Retour au README](../README.md)

Le bureau s’ouvre sur un accueil sans 3D : ce qui vous attend, les agents au travail, les dernières activités et la recherche. Un bouton mène à la 3D.

![L’accueil, « Explique-moi » sur le tableau et « À toi de jouer », sur un téléphone](telephone.jpg)

L’icône sur l’écran d’accueil et les notifications demandent une adresse HTTPS et un mot de passe administrateur.

1. **Donnez une adresse HTTPS privée au bureau.** Le plus simple est [Tailscale](https://tailscale.com) : installez-le sur l’ordinateur du bureau et sur le téléphone, avec le même compte, puis lancez `tailscale serve --bg 3050`. La commande affiche l’adresse, visible de vos seuls appareils. Avec votre propre nom de domaine, partez de `deploy/Caddyfile.example`.
2. **Ouvrez cette adresse sur le téléphone** et connectez-vous. Si `ALLOWED_HOSTS` est défini, ajoutez-y ce nom. Sans mot de passe, un nom de domaine à vous doit y être aussi (un nom Tailscale passe tout seul).
3. **Ajoutez l’icône** : « Installer » sur Android ; sur iPhone, dans Safari, « Partager » puis « Sur l’écran d’accueil ».
4. **Activez les notifications, depuis le téléphone** : Réglages ⚙️, « Me prévenir », « Prévenir cet appareil », puis autorisez. Ce bouton abonne l’appareil sur lequel vous touchez : le faire sur l’ordinateur ne prévient pas le téléphone. Sur iPhone, ouvrez d’abord le bureau par son icône.

Un message « Les notifications sont activées » arrive aussitôt. S’il est refusé, fermez le navigateur, rouvrez-le et réessayez ; le journal du serveur donne le service et le code (`notification du téléphone : … refuse ce nouvel abonnement`).

Si le réseau du serveur coupe, la notification repart à son retour, pendant douze heures au plus et seulement si le point attend encore. Ce qui est arrivé pendant un arrêt du bureau s’annonce au démarrage suivant.

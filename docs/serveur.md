# Installer sur un serveur

Garder le bureau allumé sur une machine Linux avec systemd, et le mettre à jour tout seul si vous le voulez.

[← Retour au README](../README.md)

Pour l’essayer sur votre ordinateur, [deux commandes suffisent](../README.md#essayer-en-30-secondes). Ici, tout se fait avec le compte Linux qui utilise déjà la commande `multica` (celui de `multica login`) : le bureau agit avec ses droits.

## 1. Le code

```bash
sudo git clone https://github.com/NicoBOD/multica-3d /opt/multica-3d
sudo chown -R "$USER" /opt/multica-3d
cd /opt/multica-3d
```

## 2. Les réglages privés

Créez un fichier que vous seul pouvez lire :

```bash
sudo install -m 600 /dev/null /etc/multica-3d.env
node server.mjs --hash-password 'votre-mot-de-passe'                    # affiche l’empreinte
node -p "require('crypto').randomBytes(32).toString('hex')"             # affiche une clé
sudo nano /etc/multica-3d.env
```

```ini
ADMIN_PASSWORD_HASH='<empreinte>'
SESSION_SECRET=<clé>
COOKIE_SECURE=1
```

Toutes les autres variables sont dans [Configuration](configuration.md#réglages). `COOKIE_SECURE=1` demande une adresse HTTPS (étape 4) : retirez cette ligne si vous n’en avez pas. Ce fichier est facultatif : sans lui, le bureau démarre en lecture seule, sans mot de passe.

## 3. Le service

```bash
sudo cp deploy/instance.service.template /etc/systemd/system/multica-3d.service
sudo nano /etc/systemd/system/multica-3d.service
```

Remplacez chaque valeur entre `<>` : le nom, le compte Linux, le dossier (`/opt/multica-3d`), le port (`3050`), l’identifiant de l’espace de travail (`multica workspace list` le donne ; la ligne peut aussi être retirée) et `<service>` par `multica-3d`. Vérifiez deux chemins :

- **Node** : si `command -v node` répond un chemin de votre dossier personnel (Node installé avec nvm), écrivez ce chemin entier dans `ExecStart`. Un service ne le trouve pas tout seul.
- **La commande Multica** : `command -v multica` donne la valeur de `MULTICA_BIN`.

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now multica-3d
journalctl -u multica-3d -n 20      # la première ligne donne l’adresse et la version
```

Le modèle limite la mémoire et le processeur, laisse le système en lecture seule et permet de finir l’action en cours avant un arrêt. Pour un service déjà installé, comparez-le avec le vôtre : il ne se met pas à jour tout seul.

## 4. L’adresse

Le bureau n’écoute que sur la machine. Pour y venir d’ailleurs, lisez [les précautions](configuration.md#à-savoir-avant-dexposer-le-bureau), puis choisissez :

- **une adresse privée**, visible de vos seuls appareils : [avec Tailscale](telephone.md) ;
- **votre nom de domaine** : `deploy/Caddyfile.example` montre le relais HTTPS avec [Caddy](https://caddyserver.com).

## 5. Les mises à jour automatiques, si vous le voulez

```bash
sudo install -m 755 deploy/update.sh /usr/local/bin/multica-3d-update
sudo mkdir -p /etc/multica-3d
sudo cp deploy/instances.conf.example /etc/multica-3d/instances.conf
sudo nano /etc/multica-3d/instances.conf          # une ligne par installation ; retirez les exemples en trop
sudo cp deploy/multica-3d-update.service deploy/multica-3d-update.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo multica-3d-update                            # un premier passage, pour voir
sudo systemctl enable --now multica-3d-update.timer
```

- **Ce qui arrive** : chaque changement de la branche `main` est installé dans les cinq minutes, **sans attendre la fin des essais GitHub**.
- **Si la nouvelle version ne démarre pas**, l’ancienne revient, et la version refusée n’est plus essayée avant la suivante. `sudo multica-3d-update --force` la réessaie.
- **Si quelque chose ne va pas** (dossier absent, service mal nommé, fichier modifié à la main), les autres installations sont mises à jour quand même. `systemctl status multica-3d-update` montre l’échec, `journalctl -u multica-3d-update` sa raison.
- **Rester sur une version** : `sudo systemctl disable --now multica-3d-update.timer`, ou retirez la ligne de l’installation dans `instances.conf`. Pour revenir à un commit précis : `git -C /opt/multica-3d reset --hard <commit>`, puis `sudo systemctl restart multica-3d`.
- **Le script lui-même est une copie**, exprès : il tourne en administrateur, alors que le dossier du bureau appartient à votre compte. Un lien donnerait les droits d’administrateur à qui peut écrire dans ce dossier. Quand `deploy/update.sh` a changé, le journal le dit : relisez-le, puis refaites la première commande.

Sans la minuterie, `sudo multica-3d-update` met à jour à la demande.

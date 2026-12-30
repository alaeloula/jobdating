# Mise en ligne de JobDating (T-01)

Guide pas à pas. Plan : `docs/tasks/PLAN-T-01.md`. Scripts : `deploy/`. Pile : `docker-compose.prod.yml`.

**Règles**
- Chaque commande sur le serveur est annoncée et validée avant d'être lancée.
- On ne touche **jamais** au pare-feu, à SSH (port 4222) ni aux services déjà présents sur la machine.
- **Aucune maintenance le jour d'un événement** : les scripts la refusent.
- Aucun secret dans le dépôt, dans un message ou dans une capture d'écran.
- **VPN coupé pendant un script** : l'opération se termine seule. Se reconnecter, puis lire `/opt/jobdating/<installation>/state/sortie.log` avant de relancer quoi que ce soit.
- Les scripts s'appellent toujours avec `bash …`, et le **nom de l'installation** (`recette` ou `prod`) est toujours écrit.

`<commit>` : version affichée par `build.sh`. `<serveur>` : adresse du serveur (VPN connecté).

## 1. Vue d'ensemble

| Élément | Rôle |
|---|---|
| `/opt/jobdating/recette/` et `/opt/jobdating/prod/` | une **installation** par dossier : `compose.env`, `app.env` (secret), `secrets/`, `state/`, `backups/` |
| `127.0.0.1:8080` | **réservé au tunnel Cloudflare** (domaine public) |
| `127.0.0.1:8081` | **réservé au tunnel SSH** (tests depuis ton PC) |
| `bash /opt/jobdating/deploy/jd.sh prod <commande>` | commande Docker Compose sur l'installation nommée (`ps`, `logs`, `exec`…) |

Une seule installation est démarrée à la fois. Recette et production ont une base, des fichiers et des clés **séparés**.

## 2. Préparer et envoyer une version (PC, Git Bash)

```bash
bash deploy/build.sh origin/main
```

Résultat dans `deploy/out/` : les images (`jobdating-<commit>.tar`, environ 200 Mo), les scripts de la même version (`jobdating-scripts-<commit>.tar`) et leurs empreintes.

Envoi (créer d'abord le dossier, la première fois) :

```bash
ssh -p 4222 root@<serveur> "mkdir -p /opt/jobdating/releases"
scp -P 4222 deploy/out/jobdating-<commit>.tar deploy/out/jobdating-<commit>.tar.sha256 deploy/out/jobdating-scripts-<commit>.tar deploy/out/jobdating-scripts-<commit>.tar.sha256 root@<serveur>:/opt/jobdating/releases/
```

Sur le serveur :

```bash
cd /opt/jobdating/releases && sha256sum -c jobdating-scripts-<commit>.tar.sha256 && tar -xf jobdating-scripts-<commit>.tar -C /opt/jobdating
bash /opt/jobdating/deploy/load.sh /opt/jobdating/releases/jobdating-<commit>.tar
```

Ne jamais envoyer une archive par un tuyau PowerShell (`docker save | ssh …`) : les octets sont altérés. Garder les archives sur le PC tant qu'une sauvegarde de cette version existe.

## 3. Installer la recette

1. **Accord du responsable** pour cette machine et pour Docker. Puis Docker depuis le dépôt officiel pour Ubuntu (docs.docker.com/engine/install/ubuntu) et `docker --version`.
2. Envoyer la version (§ 2).
3. Installer :
   ```bash
   bash /opt/jobdating/deploy/install.sh recette <commit>
   ```
   En cas d'échec, corriger puis relancer la même commande : elle reprend à la dernière étape réussie, sans régénérer les secrets.
4. **Copie de secours, tout de suite**, dans ton gestionnaire de mots de passe : `recette/secrets/laravel_key` et `recette/secrets/backup_passphrase`. Sans elles, une sauvegarde ne se relit pas.
5. **Mails** : compléter `MAIL_*` dans `/opt/jobdating/recette/app.env` (toi seul), puis :
   ```bash
   bash /opt/jobdating/deploy/jd.sh recette up -d --force-recreate php worker-default worker-imports scheduler
   ```
6. **Comptes** (identifiants affichés une seule fois) :
   ```bash
   bash /opt/jobdating/deploy/jd.sh recette exec php php artisan admin:create
   bash /opt/jobdating/deploy/jd.sh recette exec php php artisan recette:seed --date=2026-12-22
   ```
   `--date` est **le jour où la CME testera** : les entretiens ne sont ouverts que ce jour-là. Si la recette change de jour, modifier la date de l'événement dans l'application (administrateur) avant les tests.

## 4. Accès

**Tunnel SSH**, depuis ton PC, puis `http://localhost:8081` :

```powershell
ssh -p 4222 -L 8081:127.0.0.1:8081 root@<serveur>
```

**Accès interne temporaire**, recette seulement, pour des testeurs sur le réseau interne ou le VPN, sans domaine :

```bash
bash /opt/jobdating/deploy/acces-interne.sh ouvrir <adresse IP du serveur>
bash /opt/jobdating/deploy/acces-interne.sh fermer
```

- `https://<adresse IP>` : chiffré, avec un certificat auto-signé (30 jours). Le navigateur affiche un avertissement : c'est normal pour une adresse privée. L'empreinte affichée par le script permet de vérifier le certificat.
- `http://<adresse IP>` : les mots de passe circulent en clair. Comptes de test seulement.
- Prévenir le responsable : Docker ouvre les ports 80 et 443 **sans passer par le pare-feu** du serveur.
- Le script refuse la production. **À fermer avant la bascule** (§ 7).

**Domaine derrière le relais de l'établissement**, recette seulement (Cloudflare → relais → port 80 du serveur) :

```bash
bash /opt/jobdating/deploy/acces-domaine.sh ouvrir <domaine> <adresse IP du serveur> <adresse IP du relais>
bash /opt/jobdating/deploy/acces-domaine.sh fermer
```

- Fermer d'abord l'accès interne (`acces-interne.sh fermer`) : un seul accès à la fois.
- Adresse du relais : ouvrir le domaine dans un navigateur, puis `docker logs --since 10m jobdating-recette-web-1 | grep ' 444 '`.
- Seul le relais obtient une réponse. Le script règle l'adresse du site et les cookies sécurisés, contrôle l'application, et remet tout comme avant en cas d'échec.
- Le trajet relais → serveur n'est pas chiffré : à valider avec le responsable avant la production.

**Domaine public.** Le responsable crée un tunnel Cloudflare vers `http://127.0.0.1:8080`. Avant d'ouvrir, à faire **valider par lui** :
- seul son `cloudflared` peut joindre le port 8080. Sinon, toute personne ayant un compte sur la machine peut annoncer une fausse adresse de visiteur et contourner la limite d'essais de connexion. **Il indique par quel moyen il l'isole**, puis on le vérifie depuis un compte local non autorisé : la commande doit **échouer** (toute réponse, même une erreur, veut dire que le port est ouvert à tous) :
  ```bash
  sudo -u nobody curl -s -o /dev/null -m 5 -w '%{http_code}\n' http://127.0.0.1:8080/
  ```
  Tant que ce contrôle manque, le domaine reste fermé ; les tests par le tunnel SSH restent possibles ;
- pas de cache Cloudflare sur `/api` et `/sanctum` ; redirection HTTP vers HTTPS ;
- pendant la recette, accès réservé à l'équipe CME (Cloudflare Access), si possible.

Ensuite, pour l'installation concernée (ici `recette`) :
1. `recette/compose.env` : `PUBLIC_HOST=<domaine>` ;
2. `recette/app.env` : `APP_URL=https://<domaine>`, `FRONTEND_URL=https://<domaine>`, `SANCTUM_STATEFUL_DOMAINS=<domaine>`, `SESSION_SECURE_COOKIE=true` ;
3. `bash /opt/jobdating/deploy/jd.sh recette up -d --force-recreate` ;
4. depuis un téléphone **hors VPN** : connexion, CV, déconnexion ;
5. `bash /opt/jobdating/deploy/jd.sh recette logs --tail 5 web` : la première valeur de la ligne doit être **l'adresse publique du téléphone**, pas `172.30.…`. Sinon, ne pas ouvrir : tous les visiteurs partageraient la même limite d'essais.

Avec `SESSION_SECURE_COOKIE=true`, la connexion par le tunnel SSH en HTTP ne fonctionne plus : c'est normal.

## 5. Mettre à jour

1. Préparer, envoyer et charger la version (§ 2).
2. `bash /opt/jobdating/deploy/deploy.sh recette <commit>` (ou `prod`), puis « oui » si la CI et l'E2E du commit ont réussi.

La page de maintenance s'affiche environ 20 s ; une sauvegarde complète précède la migration.

**Échec d'une mise à jour**
- *Avant la migration* : la version précédente est relancée et le site rouvre.
- *À la migration ou après* : le site reste **fermé** et les tâches de fond sont arrêtées. La sauvegarde de nuit ne le rouvre pas. Restaurer la sauvegarde faite juste avant (§ 6), puis rouvrir :
  ```bash
  bash /opt/jobdating/deploy/reopen.sh prod
  ```
  `reopen.sh` contrôle la base, l'audit et les fichiers, et refuse d'ouvrir une version non saine.

## 6. Sauvegarder et restaurer

**Chaque nuit à 02:30, heure du Maroc** (minuteries du système) :

```bash
cp /opt/jobdating/deploy/systemd/* /etc/systemd/system/ && systemctl daemon-reload
systemctl enable --now jobdating-backup@prod.timer        # ou @recette
systemctl enable --now jobdating-backup-jourj.timer       # 25/12, toutes les 3 h de 9 h à 21 h, prod seulement
systemctl list-timers 'jobdating*'                        # vérifier les prochaines heures
systemctl start jobdating-backup@prod.service && journalctl -u jobdating-backup@prod.service -n 5
```

La sauvegarde complète ferme le site quelques secondes. Le jour d'un événement, elle passe d'elle-même en mode sans interruption. Si l'application ne redémarre pas bien, le site reste fermé et la commande signale une erreur (`systemctl --failed`).

**Copie hors du serveur**, chaque jour, depuis ton PC (VPN connecté) :

```powershell
powershell -File deploy\pull-backup.ps1 -Instance prod -Serveur <serveur> -Destination D:\Sauvegardes-JobDating
```

Elle n'annonce un succès qu'après vérification des trois fichiers. `derniere-copie-verifiee.txt` donne la date de la dernière copie valable.

**Vérifier une sauvegarde** (installation séparée, port 8091, sans envoi ni tâche de fond). La copie et les deux secrets suffisent, même sur un autre serveur :

```bash
bash /opt/jobdating/deploy/restore.sh <dossier de la sauvegarde> --cle <fichier laravel_key> --passphrase <fichier backup_passphrase>
```

Tunnel SSH vers `8091`, connexion, ouverture d'un CV, puis `bash /opt/jobdating/deploy/jd.sh restore down -v`. Effacer du serveur les fichiers de secrets copiés pour l'essai.

**Restaurer l'installation active** : la même commande avec `--cible prod --je-confirme`.
- Une nouvelle base et de nouveaux fichiers sont créés **à côté** des actuels, puis vérifiés. L'ancienne paire n'est jamais modifiée.
- En cas d'échec ou d'arrêt demandé (Ctrl+C), le script revient seul aux données d'avant. Si le VPN coupe, il **continue seul** : se reconnecter et lire `prod/state/sortie.log`. **Dans tous les cas le site reste fermé** jusqu'à `reopen.sh prod`. Chacun devra se reconnecter.
- Après un arrêt brutal, `reopen.sh`, `deploy.sh` et `backup.sh` refusent d'agir. Revenir aux données d'avant :
  ```bash
  bash /opt/jobdating/deploy/restore.sh --annuler prod
  ```
  La même commande sert à revenir en arrière après une restauration réussie.
- `--vider-taches` supprime les tâches restaurées (par exemple des mails déjà partis).
- **Le 25/12**, la commande est refusée sans `--incident`. Décision du responsable seulement : ce qui a été saisi depuis la sauvegarde ne sera plus en service.

## 7. Passer en production (répété le 23/12, exécuté le 24/12)

1. Accès des participants fermé (domaine non relié ou Cloudflare Access), accès interne fermé. Dernière sauvegarde, puis arrêt de la recette :
   ```bash
   bash /opt/jobdating/deploy/acces-interne.sh fermer
   bash /opt/jobdating/deploy/backup.sh recette
   bash /opt/jobdating/deploy/jd.sh recette stop
   ```
2. `bash /opt/jobdating/deploy/install.sh prod <commit>` : base, fichiers et clés **neufs**.
3. Copie de secours des **nouveaux** `prod/secrets/laravel_key` et `prod/secrets/backup_passphrase`.
4. `prod/compose.env` et `prod/app.env` : domaine (§ 4, avec `prod` à la place de `recette`) et compte d'envoi **de l'école**, puis `bash /opt/jobdating/deploy/jd.sh prod up -d --force-recreate`.
5. `bash /opt/jobdating/deploy/jd.sh prod exec php php artisan admin:create` ; recevoir réellement un mail d'activation et un mail de réinitialisation.
6. Vérifier dans l'application : aucun compte `*.recette@example.test`, aucun événement de recette.
7. Vrais imports. Puis `bash /opt/jobdating/deploy/backup.sh prod`, minuteries (§ 6), copie hors du serveur et vérification de cette copie.
8. **Seulement ensuite**, ouverture aux participants.

## 8. Diagnostic

```bash
bash /opt/jobdating/deploy/jd.sh prod ps
bash /opt/jobdating/deploy/jd.sh prod exec php php artisan health:check
bash /opt/jobdating/deploy/jd.sh prod logs --tail 50 php worker-imports web
cat /opt/jobdating/prod/state/operations.log
```

Les liens signés des CV n'apparaissent ni dans le journal d'accès ni dans le journal d'erreurs. Le journal d'erreurs peut contenir l'adresse complète des **autres** requêtes : ne pas le publier.

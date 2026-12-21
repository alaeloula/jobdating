# API des CV de la plateforme CME (contrat partenaire)

Source : documentation `partner-cv-api.md` fournie par les responsables de la plateforme CME, transmise par le responsable technique le 27/11/2026 (PC-26). **Aucun secret dans ce document** : le jeton est fourni à part et n'est placé que dans `backend/.env` (jamais commité).

Adresse : `https://cme.youcode.ma/api/jobdating/cvs` (HTTPS uniquement).

## Appel

`POST /api/jobdating/cvs`

```http
Authorization: Bearer <jeton>
Content-Type: application/json
```

L'e-mail est l'**e-mail de l'école** (e-mail professionnel de l'intranet). Les espaces et la casse de la CNIE et de l'e-mail sont ignorés.

### Un apprenant

```json
{ "cnie": "BK123456", "email": "amina@youcode.ma" }
```

Réponse : **le PDF** lui-même. Nom du fichier : CNIE et nom, par exemple `BK123456-Amina-El-Fassi.pdf`.

### Plusieurs apprenants (100 au plus)

```json
{
  "students": [
    { "cnie": "BK123456", "email": "amina@youcode.ma" },
    { "cnie": "AB654321", "email": "youssef@youcode.ma" }
  ]
}
```

Réponse : **un fichier `cvs.zip`**. Chaque apprenant trouvé y figure sous un fichier nommé de la même façon ; un apprenant envoyé deux fois n'apparaît qu'une fois. `manifest.json` indique qui est revenu et qui ne l'est pas :

```json
{
  "included": [
    { "cnie": "BK123456", "email": "amina@youcode.ma", "file": "BK123456-Amina-El-Fassi.pdf" }
  ],
  "missing": [
    { "cnie": "AB654321", "email": "youssef@youcode.ma" }
  ]
}
```

`missing` ne contient que la CNIE et l'e-mail des apprenants non inclus ; **le motif n'est pas donné**. Si **personne** ne correspond, la réponse est **`404`**.

## Points non précisés par la documentation (à confirmer avec les responsables)

- seuls les CV **validés** sont-ils renvoyés ?
- limites d'appels (nombre de requêtes par minute) ;
- corps et format exacts des erreurs (401, 404, 422, 429, 5xx) ;
- environnement de test : aucun ; les essais manuels se font avec la vraie API et de vrais CV, en local seulement.

Les exemples de ce document (noms, CNIE, e-mails) sont ceux de la documentation partenaire et sont fictifs.

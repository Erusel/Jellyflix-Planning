# Jellyflix Planning

Planning des séances entre amis. Module de **Jellyflix** pour Jellyfin, chargé par [Jellyflix Core](https://github.com/Erusel/Jellyflix-Core).

- Séances répétables : une fois, chaque semaine (un ou plusieurs jours), une semaine sur N, avec début / fin et heure
- Contenu : une série (épisodes dans l'ordre), une liste de films / épisodes ou une séance libre — y compris des titres hors médiathèque (TMDB / IMDb, épisodes via TVmaze)
- Vue calendrier, liste, séances passées ; « quel épisode on regarde » calculé pour chaque séance
- Bloc « Au programme » sur l'accueil, rappel avant la séance, bouton Lancer, export .ics
- Fiche du film, de la série ou de l'épisode en un clic depuis le planning
- Suppression définitive d'une date (rétablissable) ou des séances terminées
- Journal des modifications (qui, quand, quoi) et liste noire : des profils peuvent être privés de planning
- Modifiable par les administrateurs (page Réglages, section « Jellyflix » du menu du tableau de bord, Studio)

## Prérequis

- Jellyfin **10.11** ou **12.x**, client web (navigateur, Jellyfin Media Player…)
- [**Jellyflix Core**](https://github.com/Erusel/Jellyflix-Core) **1.1.0 ou plus** : c'est lui qui charge les scripts de ce module
- le [thème CSS Jellyflix](https://github.com/Erusel/Jellyflix) (une ligne dans *Tableau de bord → Général → CSS personnalisé*)

## Installation

1. *Tableau de bord → Extensions → Dépôts* : ajouter le dépôt Jellyflix

   ```
   https://raw.githubusercontent.com/Erusel/Jellyflix-Repository/main/manifest.json
   ```

2. *Catalogue* : installer **Jellyflix Core** et **Jellyflix Planning**.
3. Redémarrer Jellyfin, puis recharger la page du navigateur (Ctrl + F5).

Installation à la main : prendre le zip de la [dernière release](https://github.com/Erusel/Jellyflix-Planning/releases/latest) (le fichier en `.11.zip` pour Jellyfin 10.11, en `.12.zip` pour 12.x), le décompresser dans un dossier du répertoire `plugins` du serveur, redémarrer.

## Stockage

Tout est enregistré sur le serveur, dans `plugins/configurations/` :

| Fichier | Contenu |
|---|---|
| `Jellyflix.Planning.json` | le planning |
| `Jellyflix.Planning.access.json` | la liste noire (identifiants des profils privés de planning) |
| `Jellyflix.Planning.journal.json` | le journal (les 1000 dernières modifications) |

| Requête | Accès |
|---|---|
| `GET /Jellyflix/Planning` | utilisateurs connectés, sauf ceux de la liste noire (403) |
| `GET /Jellyflix/Planning/Me` | utilisateurs connectés : `{ allowed, admin }` |
| `POST /Jellyflix/Planning` | administrateurs (`?note=…` : ce qui a changé, pour le journal) |
| `GET` / `POST /Jellyflix/Planning/Access` | administrateurs : `{ "blocked": ["id", …] }` |
| `GET` / `DELETE /Jellyflix/Planning/Journal` | administrateurs |

Le journal note le nom de l'utilisateur d'après sa connexion (pas d'après ce qu'envoie la page). Un administrateur garde toujours l'accès, même s'il figure dans la liste noire.

Avant le plugin, le planning était caché dans la « mention de connexion » (Branding), lisible par n'importe qui, même sans compte. Il est déplacé tout seul sur le serveur à la première visite d'un administrateur, puis retiré de la mention de connexion.

## Fichiers

| Fichier | Rôle |
|---|---|
| `src/Web/700-planning.js` | le planning (`window.nfPlanning`) |
| `src/Api/PlanningController.cs` | stockage sur le serveur : planning, liste noire, journal (`/Jellyflix/Planning`) |

Les scripts de `src/Web/` sont intégrés à la DLL ; Jellyflix Core les assemble avec ceux des autres modules, dans l'ordre du numéro qui commence leur nom (tous modules confondus : Core 0xx, 350 pour le lecteur et 8xx pour les notifications, Interface 1xx à 4xx et 900, Studio 600, Planning 700).

## Compiler

```sh
dotnet build src/Jellyflix.Planning.csproj -p:JellyfinVersion=12.0.0    # Jellyfin 12.x  (net10.0)
dotnet build src/Jellyflix.Planning.csproj -p:JellyfinVersion=10.11.0   # Jellyfin 10.11 (net9.0)
./scripts/package.sh 1.0.0                                   # les deux zips dans dist/
```

Publier une version : compléter `CHANGELOG.md`, puis `git tag v1.0.1 && git push --tags`. GitHub Actions compile les deux variantes et crée la release ; le catalogue [Jellyflix-Repository](https://github.com/Erusel/Jellyflix-Repository) la reprend automatiquement.

## Licence

MIT

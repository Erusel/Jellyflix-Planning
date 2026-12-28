# Jellyflix Planning

Planning des séances entre amis. Module de **Jellyflix** pour Jellyfin, chargé par [Jellyflix Core](https://github.com/Erusel/Jellyflix-Core).

- Séances répétables : une fois, chaque semaine (un ou plusieurs jours), une semaine sur N, avec début / fin et heure
- Contenu : une série (épisodes dans l'ordre), une liste de films / épisodes ou une séance libre — y compris des titres hors médiathèque (TMDB / IMDb, épisodes via TVmaze)
- Vue calendrier, liste, séances passées ; « quel épisode on regarde » calculé pour chaque séance
- Bloc « Au programme » sur l'accueil, rappel avant la séance, bouton Lancer, export .ics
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

Le planning est enregistré sur le serveur dans `plugins/configurations/Jellyflix.Planning.json` :

| Requête | Accès |
|---|---|
| `GET /Jellyflix/Planning` | utilisateurs connectés |
| `POST /Jellyflix/Planning` | administrateurs |

Avant le plugin, le planning était caché dans la « mention de connexion » (Branding), lisible par n'importe qui, même sans compte. Il est déplacé tout seul sur le serveur à la première visite d'un administrateur, puis retiré de la mention de connexion.

## Fichiers

| Fichier | Rôle |
|---|---|
| `src/Web/700-planning.js` | le planning (`window.nfPlanning`) |
| `src/Api/PlanningController.cs` | stockage du planning sur le serveur (`/Jellyflix/Planning`) |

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

# Changelog

## [1.0.1] - 2026-12-28

- Fichiers renumérotés (`700-planning.js`) : Jellyflix Core 1.1.0 assemble les scripts de tous les modules dans l'ordre de ce numéro, comme l'ancien bundle.
- Nécessite Jellyflix Core 1.1.0 ou plus.

## [1.0.0] - 2026-12-28

- Première version en vrai plugin Jellyfin, reprise de jellyflix-planning.js (ancien bundle collé dans JS Injector).
- Les options et boutons s'ajoutent au panneau ⚙ via `Jellyflix.settings` (Jellyflix Core).
- Le planning est enregistré sur le serveur par le plugin (`/Jellyflix/Planning`) au lieu de la mention de connexion, qui était lisible sans compte. Migration automatique à la première visite d’un administrateur.

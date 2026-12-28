# Changelog

## [1.0.0] - 2026-12-28

- Première version en vrai plugin Jellyfin, reprise de jellyflix-planning.js (ancien bundle collé dans JS Injector).
- Les options et boutons s'ajoutent au panneau ⚙ via `Jellyflix.settings` (Jellyflix Core).
- Le planning est enregistré sur le serveur par le plugin (`/Jellyflix/Planning`) au lieu de la mention de connexion, qui était lisible sans compte. Migration automatique à la première visite d’un administrateur.

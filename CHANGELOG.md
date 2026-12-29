# Changelog

## [1.1.0] - 2026-12-29

- **Fiches** : le titre d'une séance (carte, grande affiche, onglet Séances), le bouton **Fiche** et chaque épisode / film de la séance ouvrent sa fiche. Avant, seules les séances de série avaient un bouton Fiche. Sur l'accueil, bouton ⓘ sur les cartes « Au programme ».
- **Supprimer définitivement une date** (« Cette date » → « Supprimer cette date », ou sur une séance annulée / masquée) : elle disparaît du calendrier, de l'accueil et des rappels, et le suivi des épisodes l'ignore. Rétablissable depuis l'onglet Séances (« tout rétablir »). Pour une séance à date unique, c'est la séance entière qui part.
- **Supprimer les séances terminées** d'un coup (onglet Séances).
- **Journal** (onglet admin) : chaque modification, avec qui l'a faite et quand, notée par le serveur (les 1000 dernières), avec un filtre et un bouton Vider.
- **Accès / liste noire** (onglet admin) : décocher un profil lui retire le planning : plus de page Planning, de lien dans la barre, de bloc « Au programme », de rappels ni de raccourci dans les Réglages. Le serveur refuse aussi de lui envoyer le planning (403). Les administrateurs gardent toujours l'accès.
- Nouvelles routes : `GET /Jellyflix/Planning/Me`, `GET|POST /Jellyflix/Planning/Access`, `GET|DELETE /Jellyflix/Planning/Journal`. `POST /Jellyflix/Planning` accepte `?note=` pour le journal.
- Accueil : une séance film n'affiche plus « Inception · Inception ».

## [1.0.2] - 2026-12-28

- Accès « Planning » depuis la section « Jellyflix » du menu du tableau de bord (Jellyflix Core 1.3.0) à la place du bouton flottant. Avec un Core plus ancien, le bouton flottant reste.
- Le raccourci de la page Réglages (ancien panneau ⚙) est inchangé.

## [1.0.1] - 2026-12-28

- Fichiers renumérotés (`700-planning.js`) : Jellyflix Core 1.1.0 assemble les scripts de tous les modules dans l'ordre de ce numéro, comme l'ancien bundle.
- Nécessite Jellyflix Core 1.1.0 ou plus.

## [1.0.0] - 2026-12-28

- Première version en vrai plugin Jellyfin, reprise de jellyflix-planning.js (ancien bundle collé dans JS Injector).
- Les options et boutons s'ajoutent au panneau ⚙ via `Jellyflix.settings` (Jellyflix Core).
- Le planning est enregistré sur le serveur par le plugin (`/Jellyflix/Planning`) au lieu de la mention de connexion, qui était lisible sans compte. Migration automatique à la première visite d’un administrateur.

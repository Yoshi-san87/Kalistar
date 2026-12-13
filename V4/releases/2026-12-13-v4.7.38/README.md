# Kalistar 4.7.38

## Perimetre

Integration du fond de cuir vert approuve derriere l'album Collection.
Un WebP statique de 230 488 octets, sans animation permanente, nouveau script
de production ou modification des dimensions de l'album. Le lecteur partage
ce fond. Le HUD, la pagination et les douze emplacements sont preserves.

La [provenance](../../revisions/2026-12-13-collection-desk/README.md)
enregistre le prompt, les empreintes et le choix valide. Le registre runtime
ajoute exactement un media ; les medias Map 1.40 et les cartes sont inchanges.
Pas de modification de compte, de sauvegarde, de base de donnees ou de gameplay.

## Controles de livraison

- Organisation apres staging : OK.
- CI locale : 107 invocations, 2 319 tests, aucun echec.
- Suite locale/native/PostgreSQL : 15 invocations, 167 tests, aucun echec.
- Album sous Chrome : sept formats de 320 x 360 a 3440 x 1440, portrait
  et paysage. Galerie debut/milieu/fin, filtre vide et lecteur valides.
  Le fond decode a 1672 x 941 ; aucun defilement ou changement des donnees.

La sortie figee du commit est controlee avant envoi a Cloudflare : smoke
Collection/Decks/Arene/sauvegarde et contrat Album PC/Razr. Le login public
et le refus des ressources privees sont controles apres publication.
Preuves temporaires sous `work/qa/collection-desk/`, hors Git.

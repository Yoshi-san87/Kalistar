# Architecture du jeu V4

Le jeu actif est servi sous `/jeu/`. Le serveur local et le build public
consomment le meme catalogue V4. Aucun fallback vers le jeu ou `data.js` V3.

[Guide de reprise](../../docs/GUIDE_REPRISE.md) |
[Regles actuelles](../docs/REGLES_JEU.md) |
[Validation](../../docs/VALIDATION.md) |
[Publication](../deploy/README.md)

## Entree et orchestration

- `index.html`, `site-config.js`, `boot.js` : shell, resolution du prefixe,
  chargement du catalogue et ordre de dependances. Conserver l'ordre des modules.
- `login.html/js/css`, `cloud-session.js`, `auth-guard.js/css` : entree par
  email/mot de passe et reprise de session avant tout chargement du jeu heberge.
  `../deploy/access-worker.mjs` protege aussi les fichiers bruts cote Cloudflare.
- `startup.js/css` : frontiere preparation/activation. Les donnees et un petit
  budget d'images peuvent charger ; aucun controleur de vue ni commande de jeu
  ne demarre avant la fin du film, le clic Entrer et le retour au premier plan. `KALISTAR_PREPARED`
  signifie donnees pretes, `KALISTAR_READY` signifie interface active.
- `startup-reading.js/css` : accueil de chargement, une carte aleatoire du
  catalogue et son recit deja publie. Un seul PNG est demande, recadre en CSS
  suivant le cadre natif ; les originaux restent intacts. Entrer apparait quand
  la preparation est terminee. Les animations finies ne tournent pas en boucle,
  respectent Reduced Motion et la visibilite. Une image absente laisse le dos
  de carte et n'empeche pas l'entree. La lecture ne se rejoue pas au changement
  de vue, seulement au demarrage d'un document de jeu.
- `login-intro.js/css` : film anime contemplatif de trente secondes apres le seul login
  explicite reussi, avec skip, son et coupe portrait. Reprise/reload et Reduced
  Motion ne le rejouent pas. Le jeu se prepare dans le meme document sans monter
  ses vues sous le film.
  [Contrat du lecteur](../docs/INTRO_CONNEXION.md).
- `app.js` : orchestration des vues et des commandes. Les regles restent dans
  les modules purs, pas dans le DOM.
- `gaming-book.js/css` : ouverture plein ecran apres la victoire Momo 4,
  messages de scene verifies, retour navigateur et marque-page par compte.
  `gaming-book/runtime-files.json` autorise uniquement le lecteur de production.
  Aucun acces Auth ou attribution dans la scene ; voir son README.
- `ui-system.js/css`, `positions.js/css`, `navigation.css` : langage visuel commun.
- `home-screen.js`, `page-transitions.js`, `phone-preview.js/css` :
  accueil, transitions et preview Razr. Le desktop garde sa navigation propre.

Home utilise une peinture panoramique et son export portrait dans `assets/home/`,
avec les cartes et emblemes reels en DOM. `home-screen.css` est l'unique
proprietaire de sa mise en page. Le carrousel garde huit cartes au plus et
respecte focus, popup, visibilite et Reduced Motion. Son resume de composition
vient de l'etat local fourni par app.js, jamais d'un jeu de donnees decoratif.
Sur PC, le decor couvre au moins la hauteur disponible et la taille des cartes
s'adapte a cette hauteur (plafond 720 px), sans agrandir les polices avec le
viewport. Le mode telephone garde son propre cadrage et le defilement vertical.

Les menus "..." general et Arene utilisent `showMenu`, `menuGroup` et
`menuItem` dans app.js, avec un seul habillage dans navigation.css. Toute
nouvelle destination ou commande passe par ces lignes communes. Story utilise
le cristal rainbow approuve, pas l'icone de Library. L'entete et la fermeture
restent visibles pendant le defilement interne, avec Retour et Echap natifs.
Ne pas recreer de variantes de menu dans mobile.css ou les CSS de parcours.

Le menu propose aussi [Astraball](../astraball/README.md), jeu de sport tactique
independant sous `/jeu/astraball/`. Sa liste runtime est explicite. Il reutilise
la connexion et les icones Kalistar, sans charger le moteur de cartes ni modifier
les collections, recompenses ou sauvegardes du jeu principal.

Les vues publiques sont Home, Collection, Decks, Equipements, Arene,
Statistiques, Book, Map, Guide, Library, Story et Mon compte. Le serveur local garde en plus
l'Atelier ; il ne fait pas partie du build public.

`site-config.js` definit aussi `KalistarSite.atlas`, source unique de la Map.
La variable CSS `--kalistar-atlas-image` reprend cette URL pour les vues qui
utilisent l'atlas. Collection utilise desormais ses propres textures d'album ;
une publication Map ne modifie pas son cadrage ni les cartes.

Dans Map, Ctrl + molette zoome autour du pointeur, uniquement dans la zone
de carte. La molette seule et le comportement du navigateur hors carte sont
preserves, ainsi que les boutons, le clavier et le tactile. Le zoom reste
borne de 1 a 8 ; le listener non passif est retire au demontage de la vue.

Les huit fiches de villes affichent les vues validees dans
`../map/city-portraits.json`. Un apercu WebP est demande seulement a l'ouverture
de sa fiche ; la vue detaillee ne charge qu'au clic. Le lecteur modal natif
conserve le focus, Echap et la fermeture tactile, sans quitter Map. Un echec
d'image ne masque pas la description. Les images, les noms et le terrain de
l'atlas restent independants. La peinture des villes ne remplace pas la gravure
sepia ; originaux et prompts restent dans le lot de propositions, sauvegarde
hors du checkout avant publication.

## Regles et sauvegardes

| Domaine | Modules principaux |
| --- | --- |
| Combat et transitions d'etat | `engine.js`, `turn-order.js`, `combat-timeline.js` |
| Decision IA | `ai-strategies.js` |
| Equipements | `weapons.js`, `defensive-equipment.js`, `equipment.js` |
| Reliques | `relic-ultimates.js`, `ultimate-definitions.js`, `ultimate-runtime.js` |
| Indice et agregation | `performance-index.js`, `match-metrics.js`, `statistics.js` |
| Possession et persistance | `ownership.js`, `local-db.js`, `deck-library.js` |

Le moteur ne depend pas du DOM. UI, calcul, definitions d'objets et animations
restent separes. Les matchs figent cartes, equipements et politiques IA ;
ne pas leur substituer les definitions courantes au reload.
Les regles de jeu, des emplacements et de l'indice restent dans les documents
actifs indexes par [docs/INDEX.md](../../docs/INDEX.md).

IndexedDB `kalistar-v4-cards` et cles `kalistar.v4.*` vivent dans le navigateur.
Conserver les schemas, identifiants stables et validations des anciens imports.
Ne pas tester sur les possessions ou parties reelles.

`cloud-config.js`, `cloud-registry.js` et `cloud-registry-ui.js/css` ajoutent un
registre distant independant. Le SDK officiel partage la session de connexion.
`#account/profile`, `transfers`, `settings`, `billing` et `contact` sont les
rubriques de la vraie page Mon compte, sans galerie dupliquant Collection.
La page occupe toute la surface disponible sous la navigation, sans largeur
maximale centree. Seuls les formulaires gardent une largeur de lecture ; le
defilement reste dans `#app`, au-dessus de la barre mobile.
Les formulaires utilisent toujours les RPC du registre. Les certificats,
l'activation et l'emission admin restent accessibles depuis Transferts.
Les pages Facturation et Contact indiquent leur indisponibilite tant que les
services ne sont pas ouverts ; ne jamais simuler un paiement ni publier les
emails prives comme adresse de support. La navigation detruit les secrets
transitoires et ignore les resultats d'une ancienne rubrique.
Sur le site heberge, seule l'identite autorisee par le serveur choisit le profil
local Paris/Tokyo ; le selecteur de profils reste reserve au developpement local.
`cloud-player.js`, `cloud-archives.js`, `cloud-ownership.js` et `cloud-sync.js/css` ajoutent collections
serveur, progression par compte, outbox IndexedDB, revisions et reprise explicite
entre appareils. L'ancienne base de demonstration n'est jamais effacee. Ne pas
confondre compte Auth, profil local et exemplaire emis ; ne jamais certifier
un resultat local par simple import. Voir le [contrat du registre](../docs/REGISTRE_EN_LIGNE.md).

Les archives cloud immuables sont synchronisees par pages, separement du
document courant. Les transactions IndexedDB ordinaires ne relisent que les
domaines ou cles touches ; les mutations du registre local conservent leur
graphe atomique complet. La retention des metadonnees ne supprime jamais un
brouillon en attente. Tester le cas volumineux et les changements d'appareil.

`card-media.js` conserve au plus 48 recadrages ou 24 Mio de Blob lorsque les
visuels inutilises sont liberables. Les images encore connectees au DOM sont
protegees, y compris `currentSrc` pendant un remplacement ; elles peuvent donc
depasser temporairement cette cible. Les URL stables permettent une reinsertion
apres eviction. `dispose()` debranche l'observateur, les listeners et les URL,
sans laisser une ancienne promesse recreer un cache apres destruction.

`journey-definitions.js`, `journey-combat.js`, `journey-client.js` et
`journey-view.js/css` separent livres, commandes moteur, transport et rendu.
La route `#journeys` est Story (les Gaming Books) ; `#story` est Book
(le roman). Les routes et progressions restent stables. `#library` reste les regles joueur.
Chaque livre comporte quatre combats. Le Worker execute le meme moteur et
Supabase conserve la progression faisant autorite. Voir le
[contrat des parcours](../docs/PARCOURS_BIBLIOTHEQUE.md). Les essais admin sont
explicitement sans progression, archive de match ou recompense.

La conversion des profils d'equipement se fait profil par profil : une carte
archivee hors du catalogue ne bloque pas la migration d'un profil connu.
Si un porteur ou un equipement historique manque, garder ce profil intact et
afficher sa fiche en lecture seule. Ne jamais supprimer ces attributions pour
faire reussir une conversion. Les sauvegardes et snapshots de match restent
independants des modifications d'equipement.

## Parcours et presentation

Les cartes collectionnables Protection placent illustration, medaillon,
puissance et vignette du porteur a droite ; description, activation et noms
des porteurs a gauche. Armes et Reliques gardent leur disposition originale.
`weapon-cards.js` projette les zones depuis le crop avec
`zone(nom,categorie)`, y compris la zone cliquable du porteur dans
`weapons-ui.js`. Seul le cadre est retourne : images et textes restent
dans leur orientation d'origine. Les ancres d'equipement en arene ne changent pas.

| Vue | Modules |
| --- | --- |
| Collection | `catalogue.js`, `collection-binder.js/css` |
| Composition | `deck-builder.js/css`, `team-composition.js/css`, `formation-drag.js` |
| Equipements | `weapons-ui.js`, `weapon-cards.js/css` |
| Avant-match | `matchmaking.js`, `pre-match.js/css`, `lineup-intro.js/css` |
| Arene | `duel-focus.js`, `combat-effects.js`, `combat-departure.js`, `arena-ambience.js`, `elemental-roll.js` |
| Presentation d'equipement | `equipment-presentation.js`, `ultimate-ui.js/css` |
| Panneau et score | `duel-console.css`, `arena-console-skin.css`, `scoreboard.css`, `turn-timeline.css` |
| Fin et bilan | `arena-finale.js`, `match-report.js`, `battle-report.js`, `trophies.js` |
| Lecture et monde | `story-reader.js`, `map-view.js`, `guide-scenario.js`, `guide-view.js`, `library-view.js` |

Les commandes du Guide et de l'Arene partagent le vocabulaire et les symboles
de `duel-decisions.js`. Le Guide reproduit la selection attaquant, cible,
puis validation du duel. Pour un don, le sceau prend la couleur du soutien :
la source et les destinataires s'eclairent sans modifier la formation. Un
destinataire qui possede deja cette charge garde un contour plus discret,
sans alteration des coups legaux. Les impulsions sont finies et facultatives
avec Reduced Motion. Le panneau du duel garde les totaux ; son bouton
de calcul ouvre le detail dans le dialogue existant.

Le theme officiel est gere par `theme-music.js`, active seulement apres Entrer,
sans requete audio pendant le film ni l'accueil de lecture. Ses reglages sont
locaux a l'appareil ; aucun ajout au schema cloud. Voir
[Introduction et musique](../docs/INTRO_CONNEXION.md) pour le cycle de vie et
les medias de production.
Le menu de l'arene affiche les variantes compactes de `controls(...,{menu:true})`
pour musique et bruitages. Elles utilisent les memes controleurs, evenements
et preferences locales que Mon compte ; aucun nouvel etat ni lecteur audio.

`arena-audio.js` porte les effets courts JRPG : cinq textures de combat,
douze impacts elementaires et une dissipation. Les MP3 sont prepares uniquement apres activation
de l'arene ; le decodage et la lecture attendent un geste reel. Cache fixe,
quatre voix au plus, volume local et suspension du contexte au repos. Les
evenements viennent des actions confirmees, jamais du rendu ou du reload.
Le mix calibre chaque echantillon et applique un trim global de .42 sans
reecrire le volume choisi. Un impact coupe les preparatifs encore audibles ;
le son de disparition remplace le cumul impact + ancien son de defaite.
`arena-prompts.css` porte le contour circulant de l'action centrale, sans
deplacer sa cible. `arena.css` garde la penombre du resultat jusqu'a Poursuivre
le combat. `KalistarFocus.spotlight` eclaire temporairement les destinataires
de soutien et d'equipement, avec liberation referencee et annulable.
`combat-departure.js` observe uniquement les nouvelles eliminations du moteur :
texture reelle de carte, 72/96 fragments, horloge partagee a 30 images/s,
canvas local a DPR plafonne 1.25 et duree inferieure a une seconde.
Reraise/esquive/reload ne rejouent aucune mort. Reduced Motion utilise un
fondu bref ; abort, changement de vue, resize et arriere-plan nettoient l'effet.

La Collection est un album de douze emplacements fixes par page d'album,
meme lorsque le filtre retourne moins de cartes. Une double page PC place
six pochettes de chaque cote.
Chaque version a son propre emplacement. La pagination remplace le defilement ;
le nombre d'emplacements ne depend pas du viewport. Le rectangle disponible
du workbench choisit la silhouette adaptee par container query, sans l'etirer.
Sur PC, chaque feuille contient six pochettes, trois colonnes et deux rangees
en paysage ou deux colonnes et trois rangees en portrait. Sur une zone etroite
et verticale, un folio unique de trois colonnes et quatre rangees agrandit les
douze cartes sans rogner les PNG natifs ni creer des bandes vides enormes.
`collection-binder.js/css` possede seul cette disposition et le lecteur.
La couche historique `collection-pedestal.css` reste preservee mais n'est plus
chargee par index.html. Aucun override Collection dans mobile.css ou les CSS
statistiques/equipements. Les nouveaux albums alpha v2 sous `assets/album/`
reprennent les matieres de la proposition ; aucun fond rectangulaire opaque.
Le workbench pose cet album sur un cuir vert statique approuve, partage entre
galerie et lecteur. Un seul WebP de 225 Kio, en cover, sans calque anime ni
nouvelle mesure de mise en page. Provenance :
[fond du collectionneur](../revisions/2026-12-13-collection-desk/README.md).
La pochette utilise un contour CSS fin, sans le cadre blanc v1. Les noms connus
sont imprimes dans le PNG et restent aussi accessibles en DOM ; les inconnus
gardent leur nom visible sur le dos. Le HUD n'etire plus de cadre bitmap autour
de chaque commande. Les cartes, icones et controles restent des elements DOM.

La pagination est attachee au livre. Sa reserve tactile fixe et une marge de
8 px sont soustraites de la zone des cartes ; le bord du livre ne peut pas la
repousser hors champ. HTML, body Collection et le workbench sont en clip, pas
en conteneurs defilables caches que le focus pourrait decaler.

Le clic ouvre une double page : carte a gauche, recit a droite, y compris sur
telephone. La fenetre de texte fragmente son contenu en colonnes mesurees,
accessibles par boutons et clavier ; aucun texte n'est supprime pour tenir.
Fiche, carriere et exemplaires utilisent ce meme lecteur pagine. Les versions
sont disponibles dans le selecteur du lecteur, jamais fondues en un seul slot.
Les filtres et le sommaire gardent leurs dialogues natifs et le Retour mobile.
Le re-rendu d'un filtre conserve son scroll et le radio selectionne. En
lecteur bas, un bouton de 44 px ouvre les outils de carte dans un dialogue
natif ; les vrais controles sont deplaces puis restitues, sans duplication
du PNG ou du selecteur. Echap et Retour ferment les outils avant de quitter.
Le lecteur bas masque temporairement l'en-tete et le menu bas, comme une vue
de lecture immersive ; son bouton Retour les restitue. Le lecteur conserve
ses pages gauche/droite, meme si la galerie precedente utilisait un folio.
Les controles compacts suivent la taille du livre (`album-book`), y compris
quand sa largeur limite sa hauteur. Les tres petits livres empilent les deux
fleches du texte en conservant leurs cibles de 44 px.

Dans le Catalogue, une version est revelee apres sa premiere acquisition et
reste connue apres transfert. La projection dans cloud-registry.js utilise les
possessions et transferts acceptes existants ; pas de nouvelle table ni reset.
Le role administrateur vient de kalistar_me, jamais du pseudo. Une version
inconnue ne charge ni illustration ni titre/recit dans les apercus ou le lecteur.
Ce masquage visuel n'est pas un DRM des definitions necessaires aux combats IA.

Le changement de page anime une seule feuille en 3D, pendant 720 ms, avec
recto/verso et ancienne page sous-jacente. Resize, filtre, changement de vue,
arriere-plan et Reduced Motion interrompent et liberent cette couche. Pas de
boucle au repos. Le changement de geometrie galerie/lecteur utilise un fondu
de 180 ms plutot qu'une feuille aux dimensions de l'ancienne vue.
Les images sont chargees seulement pour les emplacements
visibles, le lecteur ouvert et le sommaire explicitement demande. Le PNG natif
reste telechargeable sans modification. Contrats de dimensions, sources et
prompts courants : ../revisions/2026-11-22-album-layout-lock/. Les composants
de premiere generation restent preserves dans leur lot d'origine.
La preparation avant-match utilise une seule zone de defilement dans
`pre-match.css` : capitaines face a face et reglages lateraux sur PC, puis
blocs successifs sur telephone. Entete et lancement restent fixes, meme en
paysage et avec les options avancees ouvertes. Le formulaire garde les memes
choix, validations et snapshots de composition ; cette presentation ne change
ni les profils IA, ni la cohesion, ni les bonus du terrain.
Verifier les tailles reelles, petits ecrans, clavier, tactile et Reduced Motion.
Les timers/listeners/observateurs de vue doivent etre nettoyes a sa destruction.
Les effets d'ambiance et les cristaux en attente dessinent autour de 30 Hz,
sans polling RAF a la frequence maximale de l'ecran. Hors champ, en arriere-plan
ou derriere un dialogue, leurs boucles s'arretent ; les jets actifs gardent leur
animation propre. Les effets CSS decoratifs utilisent transform/opacity autant
que possible. Ne pas ajouter un timer permanent pour un effet purement visuel.

L'arene masque la navigation generale sur PC et telephone, sans imposer le
plein ecran du navigateur. Son toolbar garde sortie et menu de combat. Le
plateau se dimensionne dans la hauteur restante, y compris le contexte Story ;
seuls les contenus longs du bilan ou des calculs peuvent defiler dans leur zone.
`duel-focus.js` conserve l'horloge d'une transition en cours quand le plateau
est recree sans changer sa destination. Une nouvelle disposition annule le tween
precedent ; `duel-focus.browser.test.cjs` verifie continuite, resize et commandes.

## Images et contenu

`card-media.js` charge les PNG V4 valides, puis applique le crop natif
`{left:50, top:50, width:797, height:1388}` en memoire. Ne pas modifier les PNG
pour ajouter un effet d'equipement ; les overlays suivent les ancrages natifs.

- `assets/` : medias optimises du runtime, pas des PSD ou dossiers de staging.
- `story-content.json` : texte autorise du roman et ancres d'illustrations.
- `rules-documents.js` : bundle joueur genere depuis `../docs/joueurs/`.

Apres une modification des regles, revoir les explications joueur puis executer
`node V4/site/rules-documents.cjs` depuis la racine. Le build verifie les hashes
techniques/joueur. Ne pas transformer la Library en documentation de maintenance.

## Tester sans encombrer

Tests purs `sujet.test.cjs` a cote du module et inscrits dans la suite CI/locale.
Tests interactifs `sujet.browser.test.cjs`, decouverts par le lanceur commun.
Captures intermediaires dans `work/qa/`, preuves retenues dans la livraison.
[Commandes et prerequis](../../docs/VALIDATION.md).

L'ancien historique detaille par version est preserve dans
[les snapshots documentaires](../../docs/historique/README.md).
Ce fichier explique l'architecture actuelle, pas chaque modification passee.

# Décisions techniques

Ce document explique le *pourquoi* des choix non-évidents du moteur d'édition (`backend/app/pdf_engine/`). Le code a des commentaires courts sur le *quoi* ; ici c'est le contexte complet — souvent découvert en testant contre de vrais PDF, pas en lisant la doc PyMuPDF. Si tu retouches ce fichier, relis la section correspondante avant de « simplifier » quelque chose : plusieurs de ces détours existent parce que la version évidente produisait un bug silencieux.

## Réécriture réelle vs overlay

**Le problème** : la façon standard de « modifier » un PDF (la plupart des outils en ligne) est de poser un rectangle blanc sur l'ancien texte et d'écrire le nouveau par-dessus. Ça a l'air correct à l'écran mais le texte d'origine reste dans le flux du document — recherche et copier-coller renvoient encore l'ancienne valeur, et un fond coloré ou un tableau se retrouve avec un carré qui jure.

**Ce qu'on fait** : `page.add_redact_annot(rect, fill=None)` + `page.apply_redactions()` supprime réellement les opérateurs de dessin de glyphes qui touchent le rectangle — validé en vérifiant après coup que l'ancien texte n'est plus dans `page.get_text()`. C'est la seule partie du pipeline qui n'a pas de compromis : c'est une vraie suppression, pas un cache.

**Limite acceptée** : la redaction supprime *tout* contenu dans le rectangle, y compris un éventuel remplissage vectoriel (fond de cellule coloré). Non rencontré sur les blocs de texte courants (dates, noms, paragraphes), mais un tableau avec des cellules éditables sur fond coloré perdrait ce fond.

## Regroupement bloc vs ligne

**Le problème** : `page.get_text("dict")` de PyMuPDF renvoie déjà une hiérarchie bloc → ligne → span, mais son algorithme de blocs ne connaît pas la notion de colonne de tableau — il regroupe purement par proximité verticale. Sur un vrai document, une table entière (4 lignes × 8 colonnes) peut atterrir comme **un seul bloc** avec 34 « lignes » à l'intérieur. Éditer ce bloc en entier (comportement initial) effaçait toute la table pour la remplacer par le contenu d'une seule cellule.

**Ce qu'on a vérifié** : à l'inverse, les *lignes* de PyMuPDF à l'intérieur de ce bloc géant correspondent déjà exactement à une cellule chacune (bbox serrée, texte correct) — PyMuPDF sépare bien deux runs de texte dès que l'écart horizontal est significatif (vérifié empiriquement : un écart d'environ une taille de police suffit pour que PyMuPDF démarre une nouvelle « ligne », largement en dessous d'un écart de mise en page volontaire du type `"Nom :          DUPONT"`), seul le regroupement en *blocs* est trop permissif verticalement.

**Ce qu'on fait** (`extract_structure`) : on ignore complètement le regroupement en *blocs* de PyMuPDF et on édite **chaque ligne indépendamment**, tout le temps (`id` du type `b{i}l{j}`) — jamais de fusion multi-lignes. Voir la section suivante pour l'historique de pourquoi une version antérieure tentait de fusionner intelligemment certaines lignes, et pourquoi cette idée a été abandonnée.

**Piège à ne pas réintroduire** : ne pas se fier à l'ordre des blocs dans `raw["blocks"]` pour deviner l'ordre de lecture — on a vu un bloc situé visuellement en haut de page apparaître après un bloc du milieu de page dans le tableau retourné par PyMuPDF.

## Pourquoi pas juste réutiliser la police d'origine

**Hypothèse de départ, invalidée par un test** : `doc.extract_font(xref)` renvoie les bytes de la police embarquée dans le PDF ; l'idée naturelle est de la redonner telle quelle à `insert_text(fontfile=...)`. Testé sur ce document réel → glyphes complètement illisibles (des carrés), pour n'importe quel texte nouveau.

**Pourquoi** : la plupart des PDF générés par Word/imprimante virtuelle embarquent leurs polices en sous-ensemble **Identity-H** (CID-keyed) — le sous-ensemble ne contient que les glyphes déjà utilisés dans le document, et surtout n'a **pas de table `cmap`** exploitable (vérifié avec `fontTools` : `post` format 3.0, aucun nom de glyphe, aucune table `cmap`). Sans cmap, impossible de savoir quel code correspond à quelle lettre pour du texte *nouveau* — MuPDF interprète alors les codes de caractères comme des index de glyphe bruts, d'où le résultat illisible. C'est un phénomène général à ce type de police, pas un bug ponctuel : dans le PDF de test, 5 polices sur 8 étaient dans ce cas.

**Ce qu'on fait** (`_font_covers_text`) : avant de réutiliser une police embarquée, on vérifie via `fontTools` qu'elle a un `cmap` couvrant tous les caractères du nouveau texte. Si non → on ne l'utilise jamais, on passe directement au repli. C'est un garde-fou générique, pas un cas spécial pour Identity-H — n'importe quelle police sans cmap exploitable est exclue de la même façon.

## Police de repli : polices système plutôt que Base-14

**Ce qu'on a essayé d'abord** : les polices Base-14 intégrées à PyMuPDF (`helv`, `tiro`, `cour`...). Ça marche, mais deux problèmes découverts en testant : (1) elles ne couvrent pas le symbole `€` (rendu en `?` ou en glyphe manquant selon le point d'entrée utilisé — vérifié aussi bien avec `insert_text` qu'`insert_textbox`) ; (2) elles n'ont aucun rapport visuel avec la police d'origine (Helvetica à la place d'un Arial Narrow condensé → texte visiblement plus large, signalé par l'utilisateur en test réel).

**Ce qu'on fait** (`_SYSTEM_FAMILIES`, `_FAMILY_ALIASES`) : on utilise les vraies polices système présentes sur macOS (`/System/Library/Fonts/Supplemental/*.ttf` — Arial, Arial Narrow, Times New Roman, Courier New, Georgia, Verdana, Tahoma), qui couvrent un jeu de caractères bien plus large (testé : `€`, accents, guillemets `«»`, `£`, `°` tous présents). On essaie d'abord de faire correspondre le **nom** de la police d'origine (ex. `"ArialNarrow"` détecté dans le nom PDF → vraie `Arial Narrow.ttf`, pas juste une police sans-serif générique) ; sinon on choisit une famille générique par catégorie (`_generic_family_for_flags` : sans-serif/serif/monospace selon les `flags`).

**Non portable, résolu avant le déploiement** : ces chemins sont spécifiques à macOS — sur Render (Linux), `_SYSTEM_FONT_DIR` n'existe simplement pas. `_system_font_path` essaie maintenant un second répertoire, `_BUNDLED_FONT_DIR` (`backend/app/fonts/liberation/`), qui embarque les polices Liberation Sans/Serif/Mono (licence SIL OFL, libre de redistribution) — métriquement identiques à Arial/Times New Roman/Courier New (même chasse de caractère, glyphe par glyphe), donc même en dernier recours le texte reflow comme l'aurait fait la vraie police. `georgia`/`verdana`/`tahoma` n'ont pas d'équivalent Liberation dédié et retombent sur la famille bundlée la plus proche (`verdana`/`tahoma` → Liberation Sans, `georgia` → Liberation Serif) — toujours strictement mieux que Base-14, qui reste le tout dernier recours si même les polices bundlées manquent (ne devrait jamais arriver, elles sont commit dans le repo). Validé par un test de bout en bout dans le vrai conteneur Docker Linux de déploiement (voir `backend/tests/test_pdf_engine.py::BundledFontFallbackTests`).

## Compensation métrique (`_metric_match_scale`)

**Le problème, remonté par l'utilisateur en test réel** : même avec une police de repli raisonnable, Helvetica est plus large qu'Arial Narrow — un champ édité avait l'air « élargi » par rapport à l'original.

**Ce qu'on fait** : on mesure la largeur qu'occuperait le texte **d'origine** (pas le nouveau texte — la police et le texte d'origine, comme référence indépendante de ce que l'utilisateur va taper) avec la police de repli choisie, et on compare à sa largeur réelle dans le PDF (`span.bbox`). Le ratio donne un facteur d'échelle horizontale (`pymupdf.Matrix(scale_x, 1)` passé en `morph`), borné à `[0.6, 1.4]` pour ne jamais compresser/étirer au point de devenir illisible.

## Une seule cellule = jamais de croissance verticale

**Bug réel rencontré** : la première version faisait grandir la boîte (largeur *et* hauteur) quand le texte ne rentrait pas, en boucle jusqu'à ce que `insert_textbox` réussisse. Sur une cellule de tableau, `insert_textbox` demandait systématiquement bien plus de hauteur que la ligne d'origine (constaté empiriquement : besoin d'environ 3× la hauteur de ligne pour qu'un texte d'une ligne soit accepté) — la boîte grandissait donc vers le bas, et la redaction qui l'accompagne effaçait une partie de la ligne du tableau juste en dessous.

**Ce qu'on fait** (`apply_block_edit`) : pour un bloc d'une seule ligne (donc très probablement un champ court, cellule de tableau ou équivalent), on ne fait jamais grandir la boîte. Si le texte ne rentre pas en largeur, on réduit la taille de police par paliers de 10 % (jusqu'à 50 % de la taille d'origine) plutôt que d'agrandir quoi que ce soit — ça ne peut jamais mordre sur une ligne ou une colonne voisine. Les blocs multi-lignes (vrais paragraphes) gardent le droit de grandir vers le bas : c'est le comportement de reflow demandé, et un paragraphe n'est en général pas collé à un voisin comme l'est une ligne de tableau.

## Position verticale : la vraie ligne de base, pas une estimation

**Bug réel, remonté par l'utilisateur** : la première version plaçait le texte à `y0 + fontsize * 0.8` (estimation de la ligne de base à partir du haut de la bbox). Résultat : le texte édité « remontait » visiblement par rapport aux lignes non éditées du même tableau — décalage de quelques points, mais très visible sur une colonne de dates.

**Ce qu'on fait** : PyMuPDF donne directement la ligne de base exacte de chaque span d'origine (`span["origin"]`, capturé dans `Span.origin`). On l'utilise telle quelle comme point d'insertion, et l'espacement entre lignes d'un bloc multi-lignes est mesuré ligne de base à ligne de base sur les lignes d'origine (pas bbox-haut à bbox-haut, qui varie avec la hauteur des ascendantes) — alignement pixel-parfait avec l'original, plus besoin de deviner.

## `insert_text` ligne par ligne plutôt que le wrap de `insert_textbox`

**Bug réel** : `insert_textbox` fait son propre retour à la ligne automatique, et pour ça marque en interne ses points de coupure potentiels en remplaçant l'espace normal par une espace insécable (U+00A0) et le trait d'union par un trait d'union conditionnel (U+00AD) — **même quand ce point n'est finalement pas utilisé comme coupure**. Résultat vérifié : un nom du type « DURAND-LEFEBVRE » ressortait de l'extraction comme `DURAND\xadLEFEBVRE`, cassant une recherche/copie sur le texte exact tapé par l'utilisateur.

**Ce qu'on fait** : puisque l'utilisateur tape déjà ses propres retours à la ligne (`\n`) pour un bloc multi-lignes, on n'a pas besoin que MuPDF redécide où couper — `new_text.split("\n")` puis un appel `page.insert_text(...)` par ligne, à une position explicite (voir section ligne de base ci-dessus). Zéro logique de wrap interne déclenchée, zéro substitution de caractère.

## `set_simple=1` : correct pour l'espace/tiret, dangereux pour `€`

**Suite du bug précédent** : même avec `insert_text` (pas de wrap), le simple fait d'utiliser une police *embarquée fraîchement* (`fontfile=...`) déclenchait la même substitution espace→U+00A0 et tiret→U+00AD à l'extraction — indépendamment de tout wrap. Testé et confirmé : le paramètre `set_simple=1` d'`insert_text` corrige ça (encodage « simple » plutôt qu'un CID généré à la volée pour l'embarquement).

**Mais** : `set_simple=1` limite l'encodage à Latin-1 (code point ≤ 255). Testé caractère par caractère : `€`, tiret cadratin `—`, guillemets typographiques `'` `"` (tous des code points > 255) redeviennent illisibles (`·`) sous `set_simple=1`, alors que `£`, `°`, `«»`, les lettres accentuées (`é`, `ñ`...) restent corrects (ils sont dans Latin-1).

**Ce qu'on fait** : `set_simple=1` seulement quand tous les caractères du texte à insérer sont `ord(c) <= 255` ; sinon encodage par défaut (`set_simple=0`), qui gère `€` et les guillemets correctement au prix de la substitution espace/tiret dans l'extraction pour *cette* édition précise. Compromis choisi consciemment : mieux vaut un espace normal qui devient un caractère invisible équivalent visuellement, que perdre carrément le symbole monétaire.

## Un nom de ressource police unique par édition

**Bug réel, le plus retors de la série** : le `€` fonctionnait en isolation, recommençait à casser (`?`) uniquement après plusieurs éditions successives sur le même document, avec des polices de repli différentes. Cause : le nom de ressource passé à `fontname=` (ex. `"sys-arial_narrow"`) est réutilisé tel quel par PyMuPDF comme identifiant interne de ressource dans le PDF — si un **précédent** appel avait déjà enregistré ce même nom en `set_simple=1` (encodage restreint), un appel ultérieur avec le même nom mais `set_simple=0` réutilisait silencieusement la ressource déjà posée, encodage restreint compris, malgré la demande explicite.

**Ce qu'on fait** : chaque appel à `pick_font` génère un tag aléatoire (`uuid.uuid4().hex[:8]`) et l'utilise comme nom de ressource (`f{unique}`), garantissant qu'aucune édition ne peut jamais entrer en collision avec une ressource posée par une édition précédente — même quand les deux tombent sur la même police physique. Coût : le PDF final embarque plusieurs copies de la même police (une par édition qui l'utilise) au lieu d'une seule partagée. Négligeable en taille pour un usage d'édition ponctuelle ; à revisiter (cache par `(chemin, set_simple)`) si la taille de fichier devient un problème sur un document avec beaucoup d'éditions.

## Pourquoi la fusion multi-lignes a été abandonnée

**Design initial** : une fonction `_is_coherent_paragraph` essayait de distinguer "ces lignes forment un seul paragraphe qui a wrappé" (à garder fusionné en un bloc, pour permettre le reflow — utile sur une adresse) de "ce sont des cellules de tableau que PyMuPDF a regroupées par erreur" (à éditer ligne par ligne), en se basant sur l'alignement des bords gauche/droit des lignes.

**Pourquoi ça n'a pas tenu, malgré deux itérations de durcissement** :

1. *Bug réel n°1* : sur un avis fiscal réel, deux lignes de titre indépendantes ("IMPOT SUR LES REVENUS DE L'ANNEE 2025" et "AVIS DE SITUATION DÉCLARATIVE ÉTABLI EN 2026", même police, même taille, toutes deux alignées à gauche) étaient fusionnées en un seul bloc — elles partagent le même bord gauche, exactement le signal utilisé pour reconnaître un paragraphe qui a wrappé. Éditer le "2026" éditait donc le bloc entier, effaçant silencieusement le "2025" au-dessus. Correctif : exiger en plus qu'un vrai wrap remplisse chaque ligne (sauf la dernière) jusqu'à une marge commune, un vrai paragraphe reliant deux lignes qui autrement s'arrêteraient chacune où bon leur semble.
2. *Bug réel n°2, découvert immédiatement après* : le même correctif appliqué en miroir à l'alignement à droite laissait passer une colonne de valeurs de tableau (numéro de référence / numéro d'ordre / date), alignées à droite par coïncidence de mise en page plutôt que par justification — éditer une valeur corrompait les trois.

**La leçon tirée** : l'alignement (gauche, droite, ou les deux) est une propriété bien trop commune dans un vrai document — titres, adresses, colonnes de tableau justifiées, numéros alignés à droite — pour, à elle seule, prouver qu'il s'agit d'un paragraphe qui a wrappé plutôt que de plusieurs lignes indépendantes qui partagent juste une mise en page. Chaque durcissement de l'heuristique a corrigé le cas trouvé, mais rien ne garantissait qu'un troisième vrai document n'allait pas trouver un troisième angle mort — et le coût d'un faux positif ici (perte silencieuse de contenu) est bien plus grave que celui d'un faux négatif (un peu plus de clics).

**Ce qu'on fait maintenant** : plus aucune fusion. `extract_structure` édite toujours ligne par ligne (voir section précédente), y compris pour un vrai paragraphe qui wrappe (une adresse se modifie désormais en plusieurs clics, un par ligne). Ce choix élimine toute cette classe de bug par construction, au prix d'un peu de confort en moins sur les champs multi-lignes légitimes — compromis assumé : mieux vaut plus de friction qu'un outil qui peut, sur un document qu'on n'a pas encore rencontré, corrompre silencieusement un champ qu'on n'a pas touché.

**Bonus obtenu gratuitement** : PyMuPDF sépare déjà de lui-même, en *lignes* distinctes, deux runs de texte sur la même ligne visuelle dès que l'écart horizontal dépasse environ une taille de police (vérifié empiriquement : un écart de 1 à 8pt à 10pt de corps reste un seul `line` avec plusieurs `spans`, un écart de 10pt ou plus démarre déjà une nouvelle `line`) — largement en dessous de l'écart d'un vrai champ "Label :          VALEUR". En éditant toujours au niveau ligne, on obtient donc aussi "un grand espace entre deux textes → deux blocs séparés" sans code de détection dédié.

## Un bloc ne doit jamais redacter le territoire d'un voisin

**Bug réel, découvert juste après le précédent** : même une fois les deux lignes de titre correctement séparées en deux blocs indépendants (section précédente), éditer la ligne du BAS ("AVIS DE SITUATION...") effaçait quand même la ligne du HAUT ("IMPOT SUR LES REVENUS..."). Cause : dans le document réel, les bbox des deux lignes se chevauchent physiquement de ~2,9pt (`title.bbox[3]=56.30` > `avis.bbox[1]=53.38`) — un interlignage serré, courant sur un document dense, fait que PyMuPDF mesure le bas du bbox d'une ligne comme débordant légèrement sur le haut du bbox de la suivante. La redaction d'un bloc utilise son propre bbox tel quel comme rectangle ; ce rectangle touchait donc physiquement quelques points du bloc voisin. `page.apply_redactions()` supprime un run de texte **entier** dès qu'il touche ne serait-ce qu'un point du rectangle — pas seulement la portion qui chevauche — d'où la ligne entière du voisin qui disparaît.

**Piège** : le correctif précédent (`_next_block_top`) ne protège que dans un sens (ne pas grandir/redacter vers le bas au-delà du voisin suivant). Il ne protège pas contre le sens inverse : le bloc édité peut avoir un bbox qui déborde déjà, à l'état naturel, sur le voisin du DESSUS — sans qu'aucune croissance ne soit en cause.

**Ce qu'on fait** (`_prev_block_bottom`, symétrique de `_next_block_top`) : avant de poser le rectangle de redaction, on cherche aussi le voisin du dessus qui chevauche horizontalement ce bloc. Si son bord bas dépasse le bord haut naturel du bloc édité, on remonte le bord haut du rectangle de redaction juste après ce chevauchement (`prev_bottom + 0.25`) au lieu d'utiliser le bord haut naturel du bloc. Le nouveau texte est toujours inséré à la baseline d'origine (`first_origin`, indépendante du rectangle de redaction) — seul le rectangle qui *supprime* l'ancien contenu est raboté, jamais la position du texte réinséré.

**Limite acceptée** : cette troncature peut, en théorie, laisser un minuscule fragment de l'ancien glyphe non supprimé dans la zone de chevauchement (quelques points en haut du bloc édité). En pratique le nouveau texte est redessiné au même endroit et le recouvre presque toujours. C'est un compromis délibéré, dans la même logique que le reste du fichier : accepter une imperfection cosmétique mineure sur le bloc qu'on édite plutôt que de risquer d'effacer un bloc qu'on n'édite pas.

**Test de non-régression** : les trois blocs du cas réel (titre, sous-titre, "pour justifier") ont chacun été édités individuellement, en vérifiant à chaque fois que les deux AUTRES survivent intacts — dans les deux sens (bloc du dessus édité, bloc du dessous édité) — en plus du paragraphe adresse qui doit toujours pouvoir grandir vers le bas sans se faire lui-même bloquer par ce garde-fou.

**Généralisation à l'horizontal** : le même risque existe entre deux cellules de tableau côte à côte dont les bbox se touchent (colonnes serrées) — pas seulement entre lignes empilées. `_next_block_top`/`_prev_block_bottom` ont été fusionnées en une seule fonction générique `_sibling_bound(block, all_blocks, edge)` paramétrée par bord (`"top"`/`"bottom"`/`"left"`/`"right"`), utilisée pour les 4 côtés du rectangle de redaction — y compris pour la largeur utilisée par la réduction de police (`safe_width`), pas seulement pour la redaction, afin que le nouveau texte ne chevauche pas non plus visuellement un voisin proche même quand rien n'a été effacé de son côté. Couvert par `backend/tests/test_pdf_engine.py`.

**Suite de tests** : ces garanties (et celles de la section précédente) sont maintenant figées dans `backend/tests/test_pdf_engine.py` (`unittest`, zéro nouvelle dépendance — lancer avec `.venv/bin/python -m unittest discover -s tests -v` depuis `backend/`). Avant leur ajout, chaque itération de ce fichier de décisions avait été validée à la main, une fois, dans le terminal — aucune garantie qu'un futur changement ne les recasse pas silencieusement.

## "Chevauchement perpendiculaire" ne suffit pas à définir un voisin

**Bug réel, introduit par la généralisation horizontale ci-dessus** : dans une colonne de valeurs à 3 lignes serrées ("310 12 47 5907959789 3" / "2" / "28/04/2026", le même cas que la section "Alignement à gauche..."), éditer la date ("2026" → "2099") laissait l'ancien dernier caractère ("6") non supprimé, visiblement plus grand que le nouveau texte à côté.

**Cause** : `_sibling_bound` considérait tout bloc qui chevauche perpendiculairement (même ligne pour un test horizontal, même colonne pour un test vertical) comme un "voisin" légitime sur ce bord, sans vérifier la taille du chevauchement. Or le "2", à interligne serré, chevauche verticalement ET la ligne du dessus ET celle du dessous — exactement le pattern déjà identifié plus haut. Utilisé comme signal de "voisin horizontal" pour la ligne "date" (dont il chevauche aussi la portion perpendiculaire), le "2" a été détecté comme "voisin à droite" de la date alors que son bbox est presque entièrement **imbriqué à l'intérieur** de celui de la date (x0="2" = 229.0, alors que la date s'étend de 188.96 à 233.996) — pas à côté. Le rectangle de redaction de la date a donc été raboté juste avant son propre dernier caractère.

**Ce qu'on fait** : un candidat ne compte comme "le prochain bloc sur ce bord" que si le chevauchement (le cas échéant) reste petit par rapport à la taille des deux blocs sur cet axe — au plus la moitié de l'étendue du plus petit des deux (`_sibling_bound._not_too_nested`). Un vrai espacement positif (un blanc normal avant le bloc suivant) est toujours accepté, quelle que soit sa taille ; seul un chevauchement *important* (imbrication, pas un simple contact de bord) est rejeté. Validé sur les coordonnées exactes du cas réel : le "2" n'est plus jamais considéré comme voisin horizontal de la date, tout en restant correctement identifié comme voisin vertical du bloc au-dessus (le "310 12 47...").

**Leçon** : généraliser un correctif géométrique par symétrie (vertical → horizontal) sans revalider les vrais cas limites du domaine a introduit un nouveau bug d'un coup. Toute nouvelle géométrie de garde-fou doit être testée contre TOUS les cas déjà connus, pas seulement le cas qui l'a motivée — d'où la suite de tests de la section précédente, étendue avec ce cas précis.

## Isoler le parsing PDF dans un sous-processus

**Le problème** : PyMuPDF est un binding Python autour de MuPDF, une bibliothèque C. Ouvrir/traiter un PDF qu'on n'a pas produit soi-même (upload utilisateur) avec une bibliothèque C a un historique de bugs mémoire (MuPDF a son lot de CVEs sur des fichiers malformés). Un PDF pathologique qui fait planter, boucler à l'infini, ou exploser la mémoire de MuPDF ferait planter tout le process FastAPI — donc toutes les requêtes en cours d'autres utilisateurs, sur un déploiement partagé (Render).

**Ce qu'on fait** (`backend/app/isolation.py`) : toute opération qui touche des bytes PDF non produits par ce process (`worker_validate_pdf`, `worker_extract_structure`, `worker_apply_edit` dans `pdf_engine.py`) tourne dans un sous-processus jetable (`multiprocessing`, contexte `spawn`), avec :

- une limite mémoire (`RLIMIT_AS`) et CPU (`RLIMIT_CPU`) posées dans l'enfant avant d'exécuter quoi que ce soit,
- un timeout mur (`TIMEOUT_SECONDS`) côté parent — si l'enfant ne répond pas à temps, il est `terminate()`/`kill()`.

Le pire qu'un PDF hostile peut faire est donc de gâcher un sous-processus de courte durée ; le process API n'est jamais impacté. Configurable via `SANDBOX_MAX_MEMORY_MB`, `SANDBOX_MAX_CPU_SECONDS`, `SANDBOX_TIMEOUT_SECONDS` (env vars, defaults 512/8/15).

**Pourquoi `spawn` et pas `fork`** : `fork` copierait les descripteurs de fichiers et l'état déjà chargé des extensions C du process parent (uvicorn, threads inclus) — dangereux à combiner avec des threads, et ça viderait une partie de l'intérêt de l'isolation. `spawn` redémarre un interpréteur propre à chaque appel : plus lent (~quelques dizaines à centaines de ms de coût d'import par appel), mais chaque appel part d'un état vierge.

**Mise à jour : `forkserver` avec préchargement, plus `spawn`.** En production, chaque opération prenait environ 3 secondes (chaque upload, chaque changement de page), alors que le téléchargement du PDF prenait 0,17 s : le réseau n'y était pour rien. `spawn` démarre un interpréteur neuf qui réimporte PyMuPDF, fontTools et tout le moteur à chaque appel, et sur le petit processeur de Render ce chargement coûtait l'essentiel du temps. Désormais, `forkserver` démarre une fois un processus serveur propre (lancé à neuf, pas copié depuis l'API), qui précharge `app.pdf_engine` (`set_forkserver_preload`) ; chaque opération est une copie (`fork`) de CE processus. Les objections à `fork` ci-dessus ne s'appliquent pas : le serveur n'a qu'un seul thread et ne détient ni les sockets ni les descripteurs de l'API, seulement les modules préchargés. Chaque opération reste un processus jetable, avec ses limites mémoire et CPU et son dossier temporaire. Mesuré en local : 122 ms → 11 ms par opération. Le serveur est démarré au lancement de l'API (`warm_up()` dans le `lifespan` de `main.py`), pour que le premier visiteur ne paie pas ce démarrage.

**Le sous-processus est traité comme potentiellement compromis** (ajouté après un audit de sécurité) : un PDF qui exploiterait une faille mémoire de MuPDF contrôlerait l'enfant. Or `multiprocessing` renvoie normalement les résultats en pickle, et dépickler des données qu'on ne contrôle pas revient à exécuter du code : l'enfant compromis aurait pu exécuter du code dans le process API, ce qui annule l'isolation. Désormais :

- chaque worker renvoie `(meta, blob)` : des métadonnées JSON et des octets bruts (le PDF ré-enregistré) ou rien ;
- les deux transitent par `send_bytes`/`recv_bytes`, deux trames dont la taille est bornée (`SANDBOX_MAX_RESULT_MB`) ;
- le parent ne fait que `json.loads`, puis valide `meta` avec les modèles Pydantic de réponse avant de s'en servir (`_validated` dans `main.py`).

Le pickle ne sert plus que dans le sens parent → enfant (le passage des arguments de l'appel), où c'est l'émetteur qui est de confiance.

**Délai de garde plutôt que `poll`** : un enfant qui envoie l'en-tête de longueur d'une trame puis se bloque laisserait `recv_bytes` attendre indéfiniment. Un `threading.Timer` tue l'enfant au bout de `TIMEOUT_SECONDS`, ce qui ferme le pipe et débloque la lecture avec `EOFError`.

**Dossier temporaire par appel** : `pdf_engine/fonts.py` écrit des fichiers temporaires (polices extraites du PDF, que PyMuPDF veut sous forme de chemin). Ils vont dans un dossier propre à l'appel (`tempfile.tempdir` de l'enfant). Le parent supprime toujours ce dossier, même quand il a dû tuer l'enfant : avant, un worker tué sur timeout laissait ses fichiers dans `/tmp`. Le dossier est en RAM (`/dev/shm`) quand la plateforme en a un, ce qui est le cas sur Linux en production.

**Limite assumée** : c'est une frontière de ressources, pas d'isolation au sens système. L'enfant tourne avec le même utilisateur et garde l'accès au système de fichiers et au réseau. Aller plus loin demanderait seccomp, des namespaces ou un conteneur par appel.

**Limite connue, acceptée** : `RLIMIT_AS` n'est pas fiable sur macOS (utilisé en dev local) — `_set_limits()` avale l'erreur silencieusement dans ce cas et retombe uniquement sur le timeout. Sur Linux (Render, la cible de déploiement), les deux limites s'appliquent normalement.

## PDF protégés par mot de passe : rejeter tôt, avec un message clair

**Le problème** : PyMuPDF ouvre sans broncher un PDF chiffré/protégé par mot de passe et répond même correctement à `doc.page_count` — mais toute opération réelle dessus (`get_text`, redaction...) échoue ensuite avec une erreur opaque MuPDF ("document closed or encrypted"). Sans garde-fou, l'upload aurait semblé réussir, et l'échec ne serait apparu qu'au premier clic sur un champ, avec un message incompréhensible pour l'utilisateur.

**Ce qu'on fait** (`worker_validate_pdf`) : on vérifie `doc.needs_pass` juste après l'ouverture, avant même de renvoyer `page_count`, et on rejette l'upload immédiatement avec un message explicite ("password-protected PDFs are not supported"). Le problème est signalé au bon moment (à l'upload), pas plus tard au premier clic.

## Police Type3 d'origine : mesurer la graisse réelle au lieu de la deviner

**Signalé par l'utilisateur en test réel** : sur un document produit (assurance), un champ édité ("Gris Clair" → "Rouge Clair") est ressorti nettement plus épais que le texte environnant, alors que `flags` (0, non-gras) et le facteur d'échelle métrique (~1.02, négligeable) étaient corrects.

**Cause identifiée** (vérifiée en rendant les deux versions directement avec PyMuPDF, indépendamment du navigateur — donc pas un artefact d'affichage pdf.js, un vrai écart dans le PDF produit) : la police d'origine de ce champ est une **police Type3** (`Type3 (32 0 R)` dans le PDF) — un format où chaque glyphe est un programme de dessin vectoriel arbitraire, sans table `OS/2`/`name` d'aucune sorte. `_font_covers_text` échoue dessus (pas de cmap exploitable) → substitution automatique, comportement normal. Mais `flags=0` ici ne signifie pas "confirmé non-gras" comme pour une vraie police TrueType : ça signifie "aucune information de graisse n'existe dans la source". Choisir aveuglément une graisse Regular par défaut, seule option avant ce correctif, tombait donc systématiquement à côté dès que l'original était en réalité une police fine/light.

**L'idée du correctif** : un Type3 n'a beau avoir aucune métadonnée, ses glyphes sont réellement dessinés sur la page — on peut donc **mesurer leur poids visuel** au lieu de deviner. `_ink_ratio(page, bbox)` rend la zone en question à haute résolution et calcule la fraction de pixels qui diffèrent nettement de la couleur dominante (le fond) — une police plus grasse a proportionnellement plus d'encre. `_closest_weight_by_ink` compare ce ratio à celui du même texte rendu dans trois graisses d'une police embarquée (`fonts/opensans/`, voir plus bas), puis **interpole** une valeur continue sur l'axe `wght` (300-800) entre les deux graisses encadrantes plutôt que de se limiter aux trois échantillons (`_interpolate_weight`) — un original mesuré à 20 % du chemin entre Regular et Bold donne une police à ~460, pas un saut brutal vers Bold (700). `_instantiate_weight` génère cette graisse précise à la volée via `fontTools.varLib.instancer` à partir d'une police variable bundlée (`OpenSans-Variable.ttf`), sauf quand le résultat est à moins de 10 unités de Regular (400) — dans ce cas on réutilise directement le fichier statique pré-généré, par souci de performance (l'instanciation à la volée coûte ~150ms).

**Pourquoi la mesure par couleur dominante et pas un seuil de noirceur fixe** : un seuil fixe ("sombre si <128") suppose du texte noir sur fond blanc — faux pour du texte blanc sur fond coloré (rencontré plus tôt dans le projet, ex. "Montant total" en blanc sur fond bleu). Se calibrer sur la couleur la plus fréquente dans la zone (forcément le fond, qui occupe plus de place que les traits des glyphes) fonctionne quelle que soit la combinaison de couleurs — validé sur les deux cas (texte noir/fond blanc et texte blanc/fond bleu, mêmes proportions Light < Regular < Bold dans les deux).

**La police embarquée** (`fonts/opensans/OpenSans-{Light,Regular,Bold}.ttf`, SIL OFL) : Google ne publie plus Open Sans qu'en police variable (un seul fichier, axe de graisse continu), donc ces trois fichiers statiques sont générés une fois avec `fontTools.varLib.instancer.instantiateVariableFont` (`wght=300/400/700`) puis committés. Deux pièges rencontrés en les générant :

- Sans `updateFontNames=True`, les trois instances gardent le nom interne ("name" table) de la police variable d'origine — les trois fichiers rapportaient "OpenSans-Regular" quelle que soit leur vraie graisse, alors que les glyphes eux-mêmes étaient corrects (vérifié par hash SHA256 des octets embarqués). Un vrai piège : la sélection de police fonctionnait déjà, seul le nom rapporté après coup était trompeur.
- La police variable d'origine a `OS/2.sFamilyClass`/`panose` à zéro (non classifié) — MuPDF interprète cette absence comme "serif" pour cette police précise. Corrigé en copiant les valeurs de `LiberationSans-Regular.ttf` (`panose bFamilyType=2, bSerifStyle=11`, `sFamilyClass=2053`), qui elle est correctement classée sans-serif.

**Portée volontairement limitée** : ne s'applique que quand la famille générique déduite des `flags` est déjà "arial" (sans-serif) — la seule pour laquelle on a trois graisses calibrées. Une police Type3 avec `FLAG_SERIF`/`FLAG_MONOSPACE` retombe sur l'ancien comportement (Regular/Bold système ou bundlé). Le mécanisme `flags`-based existant pour les polices normales (non-Type3) est inchangé — aucune régression attendue sur les cas déjà qui fonctionnaient.

**Piège de robustesse rencontré en testant le correctif lui-même** : `_ink_ratio_for_candidate` réutilisait un nom de ressource fixe (`"fref"`) pour chaque police candidate — exactement le bug déjà documenté plus haut ("un nom de ressource police unique par édition"), le cache de police de MuPDF est global au process, pas par `Document`. Corrigé en générant un nom unique par appel, comme partout ailleurs dans ce fichier. Détecté uniquement parce que le test automatisé appelait `_closest_weight_by_ink` deux fois de suite (une fois pour vérifier, une fois via `apply_block_edit`) — une bonne illustration de pourquoi le test de bout en bout (pas seulement la fonction isolée) est celui qui compte.

**Second piège, découvert en testant sur le vrai document** : une fois la graisse corrigée, la taille de police s'est mise à rétrécir visiblement sur ce même champ ("Gris Clair" → "Gris foncée"). Cause : `dominant_span` ne représente qu'un sous-mot du champ ("Clair", 23pt de large) quand un bloc a plusieurs spans (ici "Gris"/" "/"Clair", trois spans Type3 distincts pour un seul champ) — mais ce n'était pas la cause principale ici. La vraie cause : la police Open Sans de repli est mesurablement plus large par caractère que la police Type3 compacte d'origine, et "foncée" est plus long que "Clair" — le nouveau texte avait besoin de 58pt là où l'original en occupait 46,6. Le code réduisait alors la police par paliers de 10 % (`Une seule cellule = jamais de croissance verticale` appliquait la même prudence à la largeur : "growing sideways risks spilling into the next table column"), *même quand `_sibling_bound` confirmait qu'il n'y avait aucun voisin réel à moins de 250pt à droite*.

**Ce qu'on fait** : la largeur n'est plus un plafond dur pour le nouveau texte. On autorise le bloc à s'étendre jusqu'à 3× sa largeur d'origine, mais seulement jusqu'au voisin réel le plus proche (`_sibling_bound(..., "right")`) s'il existe — exactement la même logique que la croissance verticale déjà en place pour les paragraphes multi-lignes, appliquée à l'horizontale. Le rétrécissement de police ne reste qu'un dernier recours, si même cette marge généreuse ne suffit pas.

**Limite acceptée** : `extract_structure` ne connaît que les blocs de texte, pas les images ni les éléments graphiques (bordures, logos) — grandir de 3× sans qu'un bloc de texte voisin ne s'y oppose ne protège pas contre un chevauchement avec un élément non-textuel proche. Même compromis déjà accepté pour la croissance verticale, appliqué ici à l'horizontale par cohérence.

**Troisième piège, remonté par l'utilisateur après les deux premiers** : même une fois la taille corrigée, le résultat restait visiblement un peu trop épais par rapport à l'original. Deux causes cumulées, découvertes en diagnostiquant à plusieurs résolutions sur le vrai document :

1. **Résolution de rendu insuffisante** : `_ink_ratio` rendait à 4× — assez pour des traits normaux/gras, pas assez pour distinguer fidèlement des traits fins. Sur le champ réel, ça faisait un quasi pile-ou-face entre Regular et Bold (écarts de 0,0316 vs 0,0312, une différence de 1,3 %, pur bruit de mesure) ; le même calcul refait à 8×, 12×, 24× tombait systématiquement et clairement sur Regular. Passé à 12× (`_INK_RATIO_ZOOM`).
2. **Biais entre les deux moitiés de la comparaison** : `_ink_ratio_for_candidate` calculait la boîte de recadrage de la police candidate à la main (`font.text_length()` + marges d'ascendante/descendante fixes) au lieu de lire le bbox réellement extrait par PyMuPDF, comme le fait l'original. Cette boîte "faite main" était systématiquement plus large (marge inutilisée) que le bbox serré de l'original — plus de pixels de fond dilués dans le calcul, donc un ratio d'encre artificiellement plus bas pour *chaque* candidat, quelle que soit sa graisse. Vérifié en comparant un original et un candidat utilisant très exactement le même fichier de police : l'écart aurait dû être nul, il ne l'était pas (0,0178) avant correctif, exactement nul après (en relisant le bbox extrait de la page candidate au lieu de l'estimer).

**Conséquence directe** : ces deux biais combinés faisaient systématiquement pencher la mesure vers une graisse trop lourde — cohérent avec le retour de l'utilisateur ("toujours un peu trop épais"), pas un hasard. Une fois les deux corrigés, le même champ réel donne une graisse de repli à 448 sur l'axe 300-800 (à peine au-dessus de Regular), au lieu d'un signal ambigu proche de Bold.

**Devenu inutile après ces deux correctifs** : la logique de marge de sécurité ("si l'écart avec Regular est trop faible, retomber sur Regular par défaut", `_pick_weight_from_diffs`) compensait le bruit de la mesure à 4×, pas une propriété réelle du problème. Une fois la mesure fiable, l'interpolation continue absorbe naturellement les petites variations proches d'un point d'échantillon (une petite dérive près de Regular reste proche de 400) sans avoir besoin d'un cas particulier — supprimée, `_closest_weight_by_ink` interpole désormais toujours.

## Type3 vs TrueType : un biais de rendu, pas un vrai écart de poids

**Signalé par l'utilisateur, encore, après les trois correctifs précédents** : le résultat restait perceptiblement trop épais. Diagnostic décisif : "Vélo route Cyclotourisme RC120 Disque" (38 caractères) et "Gris Clair" (10 caractères) utilisent **exactement la même ressource de police Type3** (`Type3 (32 0 R)`) dans le document réel — et leurs ratios d'encre mesurés (à 12×) sont quasiment identiques (0,1495 vs 0,1503, moins de 1 % d'écart). Autrement dit : ces deux textes sont, par construction du PDF lui-même, très exactement la même graisse. Le premier est manifestement le texte "normal" du document (nom de produit) — donc "Gris Clair" est *lui aussi* en graisse normale, sans ambiguïté.

**Pourtant**, comparer directement l'un ou l'autre à nos polices Open Sans de référence les plaçait systématiquement entre 15 et 25 % du chemin vers Bold, jamais pile sur Regular. La conclusion s'impose : ce n'est pas le texte qui est plus gras qu'il ne devrait, c'est **le rendu Type3 qui produit mécaniquement un ratio d'encre plus élevé qu'une police TrueType de graisse pourtant identique**, à la résolution utilisée. Un écart de technologie de rendu, pas un fait typographique — comparer une police Type3 à une police TrueType, même de la "même" graisse visuelle, n'est donc pas une comparaison directement valide en valeur absolue.

**Ce qu'on fait** (`_find_calibration_text`) : avant de comparer le champ édité aux polices Open Sans, on cherche sur la page un autre passage de texte utilisant l'**exacte même ressource de police Type3**, et on prend le plus long trouvé. C'est *lui* qu'on compare aux polices Open Sans (pas le champ édité directement) — le résultat sert ensuite de graisse pour le champ édité. Deux bénéfices en un : un échantillon plus long est statistiquement plus stable (moins exposé aux bizarreries d'un seul mot, cf. section précédente sur "Clair" vs "Gris"), et surtout, comparer un texte plus représentatif du "poids normal" du document à Open Sans réduit mécaniquement l'influence du biais Type3-vs-TrueType sur le résultat final, sans avoir besoin de le quantifier ou de le corriger explicitement. Sur le cas réel : 448 (sans calibration) → 426 (calibré sur le texte de référence) → tombe dans la marge de "quasiment indiscernable de Regular" pour l'œil.

**Limite acceptée** : suppose qu'une ressource de police Type3 partagée == même graisse visuelle partout où elle apparaît sur la page. Hypothèse raisonnable (un même objet de police PDF représente typiquement un seul style), mais pas garantie à 100 % — si un même Type3 était réutilisé avec des transformations de graisse (rare, non rencontré), la calibration serait trompeuse. Si aucun autre texte ne partage la ressource, on retombe sur le comportement précédent (comparaison directe du champ édité lui-même).

## Après calibration, toujours trop gras : décision pragmatique (Light par défaut)

**Signalé par l'utilisateur, une quatrième fois** : même avec la calibration ci-dessus (poids mesuré à 448, puis 450 sur des tests répétés — quasiment identique à Regular), le résultat restait visiblement trop épais. Confirmé dans **trois environnements de rendu indépendants** : l'éditeur (pdf.js dans le navigateur), le rendu direct PyMuPDF de ce projet, et Aperçu/Quartz sur macOS après téléchargement du fichier — ce dernier étant décisif, puisqu'il élimine l'hypothèse "c'est juste un artefact d'aperçu pdf.js".

**Ce qui a été vérifié et écarté** avant de renoncer à corriger la mesure elle-même :

- Pas de bit `ForceBold` ni `head.macStyle`/`OS2.fsSelection` incohérent dans la police générée à la volée (`_instantiate_weight`) — les métadonnées sont propres, cohérentes avec "Regular, non gras".
- `_instantiate_weight(450)` testé en isolation, comparé à la police statique Regular (400) et Bold (700) : le rendu PyMuPDF de 450 ressemble bien à un poids intermédiaire raisonnable, pas à un saut vers le gras.
- `_instantiate_weight(400)` (dynamique) donne un ratio d'encre **identique au bit près** à la police statique Regular pré-générée — la génération à la volée est cohérente avec les fichiers statiques.
- Le facteur de compression métrique (`scale_x`) mesuré sur le cas réel est ~0,99 — négligeable, pas une cause de densité visuelle apparente.

**Aucune cause technique supplémentaire identifiée** après cette investigation. Hypothèse restante, non tranchée : différence de rendu/hinting entre moteurs (MuPDF vs Quartz vs pdf.js) à ces poids précis, ou particularité de l'espace de conception de cette police variable spécifique — dans les deux cas, pas quelque chose qu'on peut corriger avec certitude sans plus de données.

**Décision pragmatique, par encadrement empirique** : chaque test réel de cette session, sans exception, avait montré un résultat trop épais par rapport à l'attendu — jamais trop fin. Plutôt que de continuer à raffiner une mesure qui ne convergeait pas de façon fiable vers ce que montrent les vrais lecteurs PDF, `pick_font` a d'abord basculé sur la graisse la plus fine du jeu bundlé (`OpenSans-Light.ttf`, 300) pour toute police Type3 sans-serif, sans calcul. Retesté sur le même document réel : cette fois signalé **trop fin**. Avec un point "trop épais" (~450, calibré) et un point "trop fin" (300, Light), la vraie valeur est encadrée entre les deux — `pick_font` utilise maintenant `OpenSans-Regular.ttf` (400), le poids "normal" propre de la police plutôt qu'une nouvelle valeur devinée, comme prochain point de test.

La mesure par encre (`_closest_weight_by_ink`, `_find_calibration_text`, `_interpolate_weight`, `_instantiate_weight`) reste dans le fichier, testée et fonctionnelle — elle documente une investigation réelle et pourrait resservir si un futur cas montre qu'un Type3 est parfois *authentiquement* gras (ex. une police Type3 dédiée aux libellés en gras, déjà rencontrée plus tôt dans une autre section de ce document) — mais n'est plus appelée depuis `pick_font` pour l'instant.

**Limite acceptée** : ce choix suppose que TOUT Type3 sans-serif édité correspond en réalité à peu près à la graisse "Regular" standard — vrai pour tous les cas réels rencontrés jusqu'ici. Encadré par bisection manuelle sur le même document réel : 300 (Light) → trop fin, ~450 (calibré) → trop épais, 375 → confirmé correct. `_TYPE3_DEFAULT_WEIGHT` (dans `pdf_engine.py`) est la valeur unique lue à la fois par `pick_font` et par les tests, pour que les deux restent synchronisés si ce chiffre est retouché plus tard. Si un futur document a un champ Type3 authentiquement très gras ou très fin, ce défaut produira un résultat à côté — à revoir avec de vraies données à l'appui à chaque fois, pas en devinant à l'avance.

## Un bloc peut mélanger plusieurs polices : ne pas les écraser en une seule

**Signalé par l'utilisateur en test réel** : sur un contrat, une ligne du type *"...ci-après dénommée « TotalEnergies Marketing France » ou « **TEMF** »..."* a des **trois segments** de police différents à l'intérieur d'une seule ligne PyMuPDF : texte normal, "TEMF" en `Calibri-Bold`, texte normal. En éditant *n'importe quoi* dans cette phrase — même à l'autre bout, sans toucher à "TEMF" — le gras de "TEMF" disparaissait systématiquement après l'édition.

**Cause** : `Block.dominant_span` choisit **un seul** span "représentatif" du bloc entier (celui avec le plus de caractères) pour déterminer la police/couleur/taille de toute la réinsertion. Sur cette ligne, le texte normal (plusieurs dizaines de caractères) l'emporte largement sur "TEMF" (4-5 caractères) — tout le nouveau texte est donc réinséré dans la police normale, gras y compris "TEMF" perdu, même quand "TEMF" n'a pourtant pas changé.

**Ce qu'on fait** (`_build_formatted_segments`, `_char_span_map`) : avant de réinsérer, on compare (`difflib.SequenceMatcher`) l'ancien texte du bloc et le nouveau texte tapé par l'utilisateur. Les portions **identiques** entre les deux sont associées au span d'origine exact qui les a produites (recoupé aux frontières de span si une portion inchangée traverse plusieurs styles) ; les portions réellement modifiées retombent sur la police "de repli" habituelle (`pick_font` sur le span dominant, comme avant). Chaque portion est réinsérée avec sa propre police, positionnée bout à bout sur la ligne (`apply_block_edit` fait maintenant plusieurs `insert_text` par ligne au lieu d'un seul).

**Raccourci abandonné ensuite (octobre 2026)** : la première version réutilisait la police d'une portion « identique » sans revérifier sa couverture, au motif que ce span avait déjà rendu ce texte. C'était faux. L'original dessine des numéros de glyphes, alors que la réinsertion passe par la table Unicode (cmap) de la police. **Bug réel** : sur un courrier, « Chère Adhérente, » était composé dans un sous-ensemble ArialNarrow sans aucune cmap. L'utilisateur modifiait la fin de la ligne, et le début intact devenait un seul carré `.notdef`, introuvable aussi à la recherche (rechercher-remplacer ne trouvait plus « Chère »). Désormais, chaque portion passe par `pick_font` appliqué à son propre span : la police d'origine si sa cmap couvre le texte, sinon la même famille, dans le style de ce span (un mot en gras reste en gras), avec compensation de largeur. Test : `CmaplessOriginalFontTests`, qui retire la cmap et les noms de glyphes d'une police embarquée, comme dans un vrai sous-ensemble.

**Piège rencontré en implémentant** : plusieurs portions "de repli" (texte réellement modifié) partagent le **même** objet `FontChoice`, donc le même nom de ressource PDF — recalculer `set_simple` indépendamment pour chacune (selon SON propre texte) a réintroduit exactement le bug déjà documenté plus haut ("premier appel gagne pour tout le tag partagé") : un segment tout-Latin-1 enregistrait la ressource partagée en encodage simple, corrompant silencieusement un segment ultérieur contenant un `€` sous ce même nom. Corrigé en décidant `set_simple` **une seule fois** pour l'ensemble du texte de repli, comme avant l'introduction des segments multiples — seules les polices réutilisées par span (toujours un nom de ressource neuf par `_extract_span_font`) peuvent se permettre un calcul par segment sans risque de partage.

**Limite initiale, corrigée juste après** : la première version ne préservait que les portions **inchangées mot pour mot** — remonté par l'utilisateur presque immédiatement : remplacer "TEMF" par un autre sigle ("GDPR") perdait quand même le gras, puisque le nouveau mot n'est par définition jamais "identique" à l'ancien.

**Ce qu'on fait en plus** (`_span_for_change`) : pour une portion réellement modifiée (pas "equal"), on vérifie si l'intégralité de l'ancien texte remplacé tombe **dans un seul et même span d'origine** (ex. l'ancien "TEMF" complet, entièrement à l'intérieur du span gras, sans déborder sur le texte normal autour). Si oui, la nouvelle valeur ("GDPR") hérite du style de ce span — contrairement au cas "equal", ce texte n'a jamais été réellement rendu par cette police avant, donc `_font_covers_text` est revérifié (pas de raccourci comme pour les portions inchangées). Si le changement déborde sur plusieurs spans à la fois (ambigu — quel style garder ?), on retombe sur la police de repli, sans deviner.

## Tests qui ont vraiment servi

Aucun test automatisé n'est committé dans le repo (`backend/smoke_test.py` est un script de vérification manuelle, pas une suite CI). Ce qui a permis de trouver chacun des bugs ci-dessus :

- Toujours tester sur un **vrai** document (celui de l'utilisateur, `interialeortheses.pdf`), jamais seulement un PDF de test synthétique à une ligne — plusieurs bugs (tableau fusionné, collision de ressource police après plusieurs éditions) ne se manifestent que sur un document réel avec plusieurs polices et plusieurs éditions séquentielles.
- Après chaque édition, vérifier `page.get_text()` sur le résultat — pas seulement un rendu visuel — pour confirmer que l'ancien texte a bien disparu et que le nouveau est exactement celui tapé (caractère par caractère), pas une approximation qui a l'air correcte à l'œil.

## `pdf_engine.py` éclaté en package

**Demandé par l'utilisateur** : le moteur avait grossi jusqu'à ~1100 lignes dans un seul fichier au fil des sections ci-dessus — assez pour rendre une reprise ou un debug futur plus lent que nécessaire. Éclaté en `backend/app/pdf_engine/`, un module par responsabilité :

- `types.py` — le modèle Span/Line/Block et les petits types partagés (`EncryptedPdfError`).
- `structure.py` — `extract_structure` (page PyMuPDF → modèle ci-dessus).
- `fonts.py` — sélection de police (`pick_font`), extraction de police embarquée, correspondance métrique.
- `type3_weight.py` — toute la mesure par encre pour les polices Type3 (voir section ci-dessus).
- `geometry.py` — `_sibling_bound`.
- `formatting_diff.py` — préservation du formatage par diff (`_build_formatted_segments`, `_span_for_change`).
- `editor.py` — `apply_block_edit`, qui orchestre tout ce qui précède.
- `workers.py` — les trois points d'entrée appelés depuis le sous-processus isolé (`worker_validate_pdf`, `worker_extract_structure`, `worker_apply_edit`).

`__init__.py` réexporte l'intégralité de l'ancienne surface du module, y compris les noms privés (`_TYPE3_DEFAULT_WEIGHT`, `_system_font_path`, etc.) — `app/main.py` et `backend/tests/test_pdf_engine.py` continuent de faire `from .pdf_engine import ...` / `pdf_engine.X` sans aucun changement. Aucune logique n'a été modifiée, uniquement déplacée ; les 24 tests existants passent à l'identique.

**Piège rencontré** : un test (`BundledFontFallbackTests`) monkeypatchait `pdf_engine._SYSTEM_FONT_DIR` pour simuler l'absence de polices système macOS. Une fois `fonts.py` extrait, cette variable n'existe plus comme un seul binding global — `pdf_engine._SYSTEM_FONT_DIR` (la réexportation) et `pdf_engine.fonts._SYSTEM_FONT_DIR` (celle que `_system_font_path` lit réellement) sont deux noms séparés après l'import ; patcher le premier n'a plus d'effet sur le second. Le test a été corrigé pour patcher `pdf_engine.fonts._SYSTEM_FONT_DIR` directement — la seule cible qui marche pour ce genre de monkeypatch une fois le moteur découpé en sous-modules.

## Signature : type détecté par octets, pas par nom de fichier

**Demandé par l'utilisateur** : pouvoir placer une signature sur la page, soit en dessinant à main levée (canvas), soit en important un fichier existant. Deux tailles de fichiers possibles à traiter : un fichier PDF (une signature exportée/scannée en un seul document) ou une image (PNG/JPEG) — dont l'export du canvas de dessin fait lui-même partie (`canvas.toBlob(..., "image/png")`).

**Ce qu'on fait** (`pdf_engine/signature.py`, `apply_signature`) : le type du fichier reçu est déterminé en lisant ses premiers octets (`%PDF-`, la signature PNG, ou le marqueur JPEG) plutôt qu'en faisant confiance à l'extension du fichier ou au `Content-Type` déclaré par le navigateur — les deux sont des métadonnées que le client contrôle et peut se tromper dessus (ou falsifier), cohérent avec la façon dont `worker_validate_pdf` traite déjà le PDF principal comme non fiable. Le fichier de signature passe par le même sous-processus isolé (`app.isolation`) que toute autre opération touchant des octets non produits par ce backend.

**Deux mécanismes d'incrustation, pas un seul** : un PDF source est placé avec `page.show_pdf_page(rect, src, 0)` — il reste vectoriel, net à n'importe quel zoom, exactement comme le texte réinséré par `apply_block_edit`. Une image (PNG/JPEG, y compris le dessin du canvas) est placée avec `page.insert_image(rect, stream=...)`. Les deux étirent leur source pour remplir exactement le rectangle donné par le frontend — pas de logique de préservation de ratio côté backend, puisque le cadre de placement (`components/SignaturePlacer.tsx`) est librement redimensionnable par l'utilisateur ; ce que montre l'aperçu pendant le placement est ce qui sera réellement incrusté.

**Limite acceptée** : rien n'empêche l'utilisateur d'étirer une signature hors de ses proportions d'origine en redimensionnant le cadre de façon asymétrique — pas de verrouillage du ratio (ex. touche Maj) pour l'instant. Idem pour l'aperçu d'un PDF importé dans le cadre de placement : sans rendu pdf.js à la volée, seul un espace réservé générique ("PDF") s'affiche pendant le placement, contrairement à l'aperçu image en direct pour un PNG/JPEG ou un dessin — l'utilisateur voit le rendu réel seulement après validation.

## Catalogue de polices libres embarquées

**Demandé par l'utilisateur** : embarquer un maximum de polices libres. Avant, le repli ne connaissait que 7 familles (Arial, Arial Narrow, Times New Roman, Courier New, Georgia, Verdana, Tahoma), servies par les polices système macOS en local et par Liberation en production (Linux). Tout le reste (Calibri, Roboto, Montserrat…) retombait sur une famille générique, et le rendu différait entre la machine de dev et Render.

**Ce qu'on fait** (`pdf_engine/font_catalog.py`) : un catalogue unique d'environ 240 familles, chacune avec ses alias de nom, sa catégorie, son répertoire sous `app/fonts/` et sa source de téléchargement. `fonts.py` s'en sert à l'exécution ; `scripts/fetch_fonts.py` s'en sert pour télécharger les fichiers. Deux types d'entrées :

- **La police d'origine elle-même** (`same_typeface=True`) : familles Google Fonts, Latin Modern (documents LaTeX : `CMR10` et les autres polices Computer Modern), DejaVu. Le frontend n'affiche alors **pas** l'avertissement de substitution, puisque ce n'en est pas une du point de vue de l'utilisateur. La compensation métrique reste active quand même : un PDF en Montserrat SemiBold rendu en Montserrat Bold a besoin de ce petit correctif de chasse.
- **Un clone métrique d'une police propriétaire** (`same_typeface=False`) : Carlito ↔ Calibri, Caladea ↔ Cambria, Gelasio ↔ Georgia, Nimbus Sans Narrow ↔ Arial/Helvetica Narrow (ce qui comble le trou noté plus haut : avant, Arial Narrow n'avait aucune chasse condensée en production), et les URW base35 (Palatino, Century Schoolbook, Century Gothic/Avant Garde, Bookman, Zapf Chancery). Même chasse glyphe par glyphe quand le clone est métriquement compatible.

**Correspondance des noms** (`match_family`) : les alias sont testés du plus long au plus court, pour que `robotomono` gagne sur `roboto`, `arialnarrow` sur `arial` et `cormorantgaramond` sur `garamond`. Un alias de 6 caractères ou plus est cherché n'importe où dans le nom (`AdobeGaramondPro`, `ITCFranklinGothic`, `NeueHaasHelvetica`). Un alias plus court ne marche qu'en préfixe : sinon `inter` matcherait dans `WinterSans` et `cmr` dans n'importe quel nom contenant ces trois lettres.

**Ordre de repli** : famille nommée (police système exacte sur macOS, sinon catalogue) → famille générique de la catégorie (la catégorie vient du catalogue si le nom est connu, sinon des `flags`, que beaucoup de producteurs PDF ne remplissent pas) → DejaVu (couverture Unicode bien plus large : grec, cyrillique, symboles comme `✓` qui manquent à Liberation) → Base-14. Un style absent (famille sans italique, par exemple Oswald) se dégrade vers le style le plus proche, en gardant le gras plutôt que l'italique.

**Pourquoi tout n'est pas commité** : le catalogue complet pèse environ 95 Mo. Le commiter alourdirait chaque clone du dépôt de façon permanente. Seuls Liberation et Open Sans sont commités : c'est le plancher garanti, dont dépendent aussi les tests existants et la mesure Type3. Le reste est téléchargé par `scripts/fetch_fonts.py`, lancé au build Docker et une fois en local (le script est idempotent). Une famille absente du disque est simplement sautée à l'exécution, sans erreur.

**Intégrité des téléchargements** (ajouté après un audit de sécurité) : ces fichiers sont lus par FreeType et MuPDF, deux parseurs C. Une police piégée (miroir compromis, branche réécrite) est donc un vecteur d'attaque. Or `mirrors.ctan.org` redirige vers des miroirs tenus par des tiers, et les sources GitHub pointaient sur `master`. Désormais, `scripts/fonts.lock.json` (commité) fixe pour chaque fichier son URL exacte et son SHA-256 :
- le build installe uniquement depuis ce fichier, et une empreinte qui ne correspond pas fait échouer le build (le fichier est supprimé) ;
- `--refresh` est le seul mode qui fait confiance aux sources : il les résout de nouveau et réécrit le verrou, dont le diff se relit comme une mise à jour de dépendance ;
- les sources elles-mêmes sont épinglées sur des commits fixes (URW, Selawik, licences Google Fonts) ;
- les URL Google (`fonts.gstatic.com/s/<famille>/v<N>/…`) sont versionnées, donc stables. Les tests qui ont besoin d'une famille téléchargée se marquent `skip` si elle manque.

**Sources** : l'API CSS de Google Fonts sert des TTF statiques complets, sans découpage `unicode-range`, à un client qui n'envoie pas de User-Agent ; c'est ce qui évite d'avoir à instancier nous-mêmes les polices variables. Les autres sources : URW base35 (GitHub Artifex), DejaVu et Selawik (archives de release GitHub), Latin Modern (CTAN). `mirrors.ctan.org` redirige vers un miroir aléatoire, dont certains ont un certificat TLS invalide, d'où les tentatives multiples dans le script. Les familles CJK et arabes (Noto Sans JP, Amiri…) sont volontairement exclues : plusieurs Mo par fichier, pour des écritures que le moteur ne gère de toute façon pas (pas de shaping, pas de RTL).

## Borner la mémoire et la concurrence

**Trouvé par un audit de sécurité** : le store en mémoire (`documents.py`) n'oubliait jamais rien. Pas d'expiration, un historique d'annulation sans plafond (chaque édition = une copie complète du PDF), et le frontend n'appelait jamais `DELETE`. Une boucle d'uploads de 20 Mo suffisait à faire tomber le process API, celui-là même que la sandbox protège. Séparément, aucune limite ne bornait le nombre de sandboxes simultanées : avec 40 threads dans le pool, 40 requêtes parallèles pouvaient demander jusqu'à 40 × 512 Mo.

**Ce qu'on fait** :
- un document inactif depuis `DOCUMENT_TTL_MINUTES` (30) est supprimé ;
- le frontend appelle `DELETE` à la fermeture de l'onglet (`pagehide`, avec `keepalive`, sauf si la page part dans le cache avant/arrière) et quand un nouveau PDF remplace le courant. Pas dans le nettoyage d'un `useEffect` : le StrictMode de React l'exécute dès le montage en dev, ce qui supprimerait le document en cours d'édition ;
- l'historique d'un document est plafonné à `DOCUMENT_MAX_MB` (60), en abandonnant d'abord les plus vieux états d'annulation ;
- le store entier est plafonné à `STORE_MAX_MB` (200) et `MAX_DOCUMENTS` (200). Au-delà, l'upload ou l'édition reçoit un `503`. On n'évince pas le document de quelqu'un d'autre, sinon un attaquant pourrait vider les sessions des autres en uploadant en boucle. Une édition sacrifie d'abord son propre historique d'annulation avant d'être refusée ;
- les envois (upload, vérificateur, signature) sont traités `MAX_CONCURRENT_UPLOADS` (4) à la fois : chaque corps (jusqu'à 20 Mo) reste en mémoire pendant tout son traitement, et une rafale d'envois simultanés pouvait dépasser la RAM de l'instance (512 Mo sur Render). Les suivants attendent 10 s, puis reçoivent un `503` ;
- un même visiteur ne peut pas avoir plus de `MAX_DOCUMENTS_PER_OWNER` (10) documents ouverts : sans ça, l'audit d'octobre 2026 a rempli les 200 places en 5 secondes avec 200 PDF de 800 octets, et bloqué tout le monde. Le visiteur est identifié par son IP, prise à gauche de `X-Forwarded-For` (Vercel l'écrase avec la vraie IP, Render ajoute son propre saut à droite). Le store ne garde qu'un HMAC de l'IP, avec une clé tirée au démarrage. Limite : un appel direct au backend peut falsifier l'en-tête, tant que le backend n'est pas réservé à Vercel ;
- toutes les opérations du store passent par un verrou, puisque les routes tournent dans un pool de threads ;
- au plus `SANDBOX_MAX_CONCURRENCY` (2) sandboxes tournent en même temps. Les requêtes suivantes attendent une place jusqu'à `SANDBOX_QUEUE_TIMEOUT_SECONDS` (20), puis reçoivent un `503`.

Valeurs par défaut pensées pour une instance de 512 Mo à 1 Go : 2 × 512 Mo de sandbox (plafond rarement atteint) + 200 Mo de store.

## Uploads en corps brut, pas en multipart

**Trouvé par un audit de sécurité** : le parseur multipart de Starlette (`UploadFile`) écrit sur disque, dans un fichier temporaire, toute partie de plus de 1 Mo, alors que le site promet que rien n'est écrit sur disque. Et la limite de 20 Mo n'était vérifiée qu'après réception complète : un envoi de plusieurs Go remplissait `/tmp` avant d'être refusé.

**Ce qu'on fait** : le PDF (et le fichier de signature) part en corps brut (`Content-Type: application/pdf`, ou le type de l'image). Le rectangle de la signature passe en paramètres de requête. `_read_body` (`main.py`) refuse d'emblée un `Content-Length` trop grand, puis lit le flux en mémoire et coupe dès que la limite est dépassée, ce qui couvre aussi un envoi chunked sans `Content-Length`. `python-multipart` n'est plus une dépendance.

## Site bilingue : des URL distinctes, le pays seulement comme premier choix

**Demandé par l'utilisateur** : afficher le site en anglais pour les visiteurs dont l'IP n'est pas en France ou dans un territoire français.

**Pourquoi pas la même URL avec un contenu adapté au pays** : Google explore surtout depuis les États-Unis. Il n'aurait vu que la version anglaise de `/`, et la page française aurait disparu des résultats. Les deux langues ont donc chacune leur URL : le français sans préfixe (`/`, `/editor`, inchangées pour ne pas casser les liens existants), l'anglais sous `/en`. Elles se déclarent l'une l'autre (`hreflang`, avec `x-default` vers l'anglais) dans les balises et dans le sitemap.

**Ce qu'on fait** (`proxy.ts`, le nouveau nom du middleware depuis Next 16) : pour une URL sans préfixe, le cookie `glyph-lang` du bouton FR/EN passe en premier, puis les robots d'indexation (jamais redirigés), puis le pays fourni par Vercel dans `x-vercel-ip-country`. Aucune adresse IP n'est lue ni stockée par l'application, ce qui reste cohérent avec le « sans traçage » du site. Le cookie est une préférence fonctionnelle, pas un traceur, donc pas de bandeau de consentement. Une URL `/en/...` explicite n'est jamais redirigée : un lien partagé ou indexé s'ouvre dans la langue où il a été partagé, même pour un visiteur en France.

**Liste des pays « français »** : `FR` ne suffit pas. Chaque département et collectivité d'outre-mer a son propre code ISO (`GP`, `MQ`, `GF`, `RE`, `YT`, `PM`, `BL`, `MF`, `WF`, `PF`, `NC`, `TF`), et Monaco s'y ajoute. Belgique, Suisse, Luxembourg et Québec reçoivent volontairement l'anglais (choix de l'utilisateur) : y basculer en français toucherait aussi les néerlandophones, germanophones et anglophones de ces pays.

**Pièges rencontrés** :
- un `openGraph` défini dans une page remplace celui du layout au lieu de s'y ajouter : `og:locale` et `og:site_name` avaient disparu. `localeOpenGraph()` (`lib/i18n/metadata.ts`) renvoie maintenant le bloc complet ;
- `not-found.tsx` ne reçoit pas de paramètres : la langue de la 404 vient de `next/root-params`. Une route attrape-tout (`app/[lang]/[...rest]`) appelle `notFound()`, pour qu'une URL inconnue reçoive la 404 traduite avec un vrai statut 404 ;
- le bouton de langue est masqué dans l'éditeur dès qu'un document est ouvert, puisque changer de page déclenche `pagehide`, qui supprime le document.

**Limite assumée** : hors de Vercel (en local, ou sur un autre hébergeur), l'en-tête pays n'existe pas et tout le monde reçoit le français jusqu'au clic sur le bouton. L'en-tête `Accept-Language` du navigateur n'est pas utilisé, conformément à la demande (le pays, pas la langue du navigateur).

## L'éditeur sur mobile

**Constaté en simulant un iPhone 13 (390 px)** : la barre du haut faisait 529 px et poussait le bouton Télécharger hors de l'écran. La page PDF était dessinée à une échelle fixe (×1,5, soit 893 px pour un A4), d'où un défilement horizontal permanent. À la densité de pixels d'un iPhone (×3), ce dessin pesait environ 10 millions de pixels, près de la limite au-delà de laquelle Safari laisse un canvas vide (environ 16,7 millions).

**Ce qu'on fait** :
- **Ajustement à la largeur** (`PdfPage`, `availableWidth`) : la page prend la largeur disponible, plafonnée à ×1,5 (l'ancienne taille sur ordinateur, inchangée). Les boutons − / + multiplient cette échelle (100 à 300 %). La largeur est mesurée par un `ResizeObserver`, qui ignore les variations de moins de 16 px pour ne pas boucler quand une barre de défilement apparaît.
- **Taille du dessin plafonnée** à 12 millions de pixels (`MAX_CANVAS_PIXELS`) : au-delà, c'est la densité de pixels qui baisse, pas la taille affichée.
- **Champ d'édition à 16 px minimum** : iOS zoome toute la page dès qu'un champ de saisie a un texte plus petit, et reste zoomé après. Sous ce seuil, le champ est construit à 16 px puis réduit visuellement par une transformation CSS : même apparence, plus de zoom.
- **Barre du haut compacte** sous 720 px : libellés courts (`only-wide` / `only-narrow`), téléchargement en icône ; `100dvh` au lieu de `100vh`, qui sur iPhone incluait la zone sous la barre d'adresse ; messages en bas d'écran ; poignée de redimensionnement de la signature à 28 px sur écran tactile (`pointer: coarse`).

**Limite** : la simulation tourne sur le moteur de Chrome. Le zoom d'iOS, la limite des canvas et `dvh` relèvent de Safari et restent à vérifier sur un vrai iPhone.

## PDF dont le texte est illisible : retaper la ligne, pas la deviner

**Signalé par l'utilisateur sur une vraie fiche de paie** : la ligne « Emploi : INGENIEUR SYSTEME » modifiée devenait « environnement » seul, dans une autre police, et « Emploi » et « : » disparaissaient.

**Cause** : ce PDF n'a pas de texte lisible par la machine, sans être chiffré ni protégé par mot de passe. Ses polices sont des sous-ensembles TrueType en encodage `Identity-H` (codes sur 2 octets = numéros de glyphes), sans table de caractères ni noms de glyphes (`glyph00001`…). La table `ToUnicode` existe, mais elle est écrite avec les numéros de glyphes de la police **complète** (3 = espace, 0x24 = « A », comme dans Courier New), alors que le sous-ensemble a renuméroté ses glyphes à partir de 1 : les codes réellement utilisés par la page ne correspondent pas, et la table ne couvre de toute façon qu'une partie des lettres (presque aucune minuscule). Faute de correspondance, le code brut sort tel quel : l'espace (glyphe 1) devient U+0001, « Emploi » devient « 6T:SVR ». C'est un défaut du logiciel qui a généré le fichier plutôt qu'une protection volontaire. La page s'affiche normalement, mais le champ d'édition affichait ce charabia. L'utilisateur a tapé par-dessus et a effacé sans le savoir le libellé de la ligne. Reconstruire le vrai texte demanderait de la reconnaissance optique (OCR).

Second défaut révélé par ce fichier : ses quatre polices portent toutes le même nom sans signification (`font000000003072ff07`) et sont toutes marquées « serif », alors que deux sont proportionnelles et deux à chasse fixe (type Courier). Le nom et les drapeaux ne permettaient donc pas de choisir une police de remplacement adaptée.

**Ce qu'on fait** :
- `Block.text_reliable` vaut `False` dès que le texte extrait contient des caractères de contrôle ou U+FFFD. L'API le transmet ; l'éditeur ouvre alors le champ **vide**, avec une explication au-dessus, sans décaler le champ hors de la ligne. Laisser ce champ vide annule l'édition au lieu d'effacer la ligne ;
- côté moteur, une ligne illisible n'est pas comparée au texte d'origine (pas de « portions inchangées » à préserver) : elle est réécrite en entier ;
- la chasse fixe est **mesurée sur la page** (`types._is_monospaced`, à partir des positions des caractères fournies par `rawdict`) : si chaque caractère avance de la même distance, le drapeau « monospace » est ajouté, quoi que disent le nom ou le descripteur de la police ;
- la compensation de largeur mesure, à la place du charabia (des caractères de contrôle sans largeur, qui étiraient la ligne d'environ 40 %), une chaîne de même longueur : il y a un caractère par glyphe dessiné, donc la largeur est exacte en chasse fixe ;
- une police générique (Courier New pour une police inconnue à chasse fixe) n'est jamais considérée comme « la police d'origine », même si c'est un vrai fichier système : l'avertissement de substitution s'affiche.

**Testé sur le fichier réel** : la ligne retapée « Emploi : INGENIEUR environnement » s'aligne sur « Niveau » et « Emploi type », dans une police de même chasse.

## Courier : Nimbus Mono PS plutôt que Liberation Mono

**Signalé par l'utilisateur** : une ligne de fiche de paie retapée était parfaite en local et paraissait « en gras » en production. En local, macOS fournit le vrai Courier New. Sur Render (Linux), le moteur prenait Liberation Mono : même chasse de 0,6 em (donc un alignement parfait), mais un trait bien plus épais que celui de Courier New, et la ligne ressortait à côté de ses voisines en Courier fin.

**Comparaison faite sur le fichier réel** : Courier New (référence), Liberation Mono (trop épaisse), Cutive Mono (traits fins mais dessin de machine à écrire différent, chasse de 0,605 em), Nimbus Mono PS (le clone de Courier publié par URW, même dessin, chasse exacte de 0,600 em, trait à peine plus appuyé). C'est Nimbus Mono PS qui est retenue pour la famille « courier new » (et donc pour toute police inconnue à chasse fixe).

**Secours** : Nimbus Mono PS est téléchargée au build, comme le reste du catalogue. Si elle manque, le nouveau champ `FontFamily.fallback` renvoie vers Liberation Mono, commitée, pour ne jamais retomber sur une police générique.

## Zoom au geste dans la page

**Demandé par l'utilisateur** : zoomer dans le PDF lui-même, au geste, et pas seulement avec les boutons − / +, qui zooment par paliers depuis le haut de la page.

**Ce qu'on fait** (`components/usePinchZoom.ts`) : le pincement à deux doigts, le pincement du trackpad (envoyé comme Ctrl + molette par Chrome, Firefox et Edge, et comme événements `gesture*` propres à Safari) et Ctrl + molette zooment **la page**, entre 50 et 400 %, centrés sous les doigts ou le curseur. Le zoom natif du navigateur, lui, agrandirait toute l'interface ; il est bloqué sur cette zone (`touch-action: pan-x pan-y` et `preventDefault`). La molette seule continue de faire défiler.

- **Pendant le geste**, seule une transformation CSS agrandit la page : c'est instantané.
- **À la fin du geste**, `PdfPage` redessine la page nettement à la nouvelle échelle. Le rendu se fait **hors écran** puis remplace l'ancien d'un coup (`onRendered`) : la transformation est retirée et le défilement corrigé dans la même image, pour que le point visé reste sous les doigts. Ce rendu hors écran supprime aussi le blanc qui apparaissait pendant chaque redessin (changement de page, édition).
- Un nouveau geste est ignoré tant que le rendu du précédent n'est pas affiché : la page porte encore sa transformation et la mesurer serait faux.

**Vérifié** par simulation (Ctrl + molette sur ordinateur, vrai pincement à deux doigts sur iPhone 13 via le protocole de débogage de Chrome) : la même ligne reste sous le curseur ou les doigts avant et après le zoom, et elle reste cliquable. Reste à confirmer sur un vrai iPhone et dans Safari sur Mac.

## Caviardage, nettoyage et vérificateur : la même promesse que l'édition

**Constat réel** : une fiche de paie « anonymisée » avec des rectangles noirs gardait le nom et le matricule du salarié dans ses mots-clés. Les rectangles, eux, étaient de vrais caviardages. Masquer à l'écran ne suffit pas : il faut retirer du fichier, et pouvoir le vérifier.

**Caviardage** (`pdf_engine/redaction.py`, `redact_areas`) : annotations de caviardage PyMuPDF appliquées aussitôt, avec `images=PDF_REDACT_IMAGE_PIXELS` (on efface les pixels sous la zone, pas l'image entière : un logo à côté d'un nom survit), `graphics=PDF_REDACT_LINE_ART_REMOVE_IF_COVERED` (seuls les tracés entièrement couverts partent ; une bordure de tableau qui traverse la zone reste) et `text=PDF_REDACT_TEXT_REMOVE`. Enregistrement avec `garbage=3` : aucun objet orphelin ne garde une copie de ce qui a été supprimé (vérifié par un test qui cherche le texte dans tous les flux décompressés).

**Nettoyage** (`sanitize_document`) : `Document.scrub` avec `reset_fields=False` (ne jamais vider un formulaire rempli) et `remove_links=False` (un lien est du contenu), puis `set_metadata({})` et un enregistrement complet (`garbage=4`, `clean=True`) qui élimine les versions précédentes d'un fichier enregistré par ajout. `redactions=True` applique les caviardages marqués par un autre logiciel mais jamais appliqués : leur intention était claire. `redact_images=0` est voulu : `hidden_text=True` pose des zones sur la couche OCR d'un scan, et effacer les pixels dessous effacerait le scan lui-même.

**Vérificateur** (`inspect_document`) : la question est « ce texte est-il recouvert par quelque chose dessiné **après** lui ? ». `get_texttrace()` et `get_drawings()` donnent un `seqno` (ordre de dessin) commun ; `get_bboxlog()` liste tout dans ce même ordre, ce qui permet d'y ajouter les images (son index est le `seqno`, vérifié). Un fond de cellule dessiné avant le texte n'est donc pas un faux positif. Seuil : 60 % de la boîte du texte couverte. Exclusions : les images avec masque de transparence (un tampon laisse voir le texte) ; une image de la taille de la page (80 %) dessinée par-dessus du texte est un scan, et ce texte est sa couche OCR : compté comme invisible, pas comme caché.

**Limites assumées** : pas de détection d'un rectangle posé sur un scan (le texte est en pixels), d'un texte de la couleur du fond, ni d'un texte hors de la page. Elles sont écrites sur la page du vérificateur.

## Rechercher-remplacer : une suite d'éditions de ligne, une sandbox par page

**Pourquoi pas un moteur à part** : chaque ligne trouvée passe par `apply_block_edit`, exactement comme une édition manuelle. On hérite de tout ce qui a été réglé (police d'origine ou la plus proche, mise en forme des mots non touchés, voisins jamais empiétés) et de la garantie que l'ancien texte quitte le fichier.

**Boucle infinie** (`replace_on_page`) : les lignes cibles sont listées une fois, au départ (position, texte actuel, nouveau texte). Chacune est ensuite retrouvée dans une extraction fraîche, par texte identique et position à 2 points près, juste avant son édition : une édition peut renuméroter les lignes de la page. Remplacer « Dupont » par « Dupont-Martin » ne repasse donc jamais sur une ligne déjà traitée.

**Ligatures** : beaucoup de PDF stockent « fichier » avec la ligature « ﬁ ». La recherche se fait sur le texte normalisé NFKC (et `casefold` sans « respecter la casse »), avec une table qui ramène chaque caractère normalisé à son caractère d'origine. Une occurrence qui commencerait ou finirait au milieu d'une ligature est ignorée plutôt que de casser les lettres voisines.

**Budget CPU** : la sandbox coupe à 8 s de CPU, et le serveur Render est lent. La route lance donc une exécution pour trouver les pages, puis une par page (60 lignes au plus), et n'empile qu'une version à la fin : **un seul Annuler** défait tout le remplacement. Plafond de 300 lignes **et de 20 pages** par requête, signalé par `truncated`. Le plafond de pages vient de l'audit de sécurité d'octobre 2026 : sans lui, une requête sur un PDF de 300 pages lançait 301 exécutions, soit environ 5 minutes sur l'une des 2 places de la sandbox, et deux requêtes suffisaient à bloquer le site.

**Résultats validés** : les deux workers renvoient du JSON qui sort d'un processus ayant lu un PDF non fiable ; il passe par `_validated` (`FindResult`, `PageReplaceResult`) avant usage, comme le reste.

## Pages de contenu : peu de pages, toutes utiles

**Contexte** : le site ne remontait pas sur Google. La force de Glyph (« modifier réellement, pas par-dessus ») se cherche avec des requêtes précises : modifier le texte d'un PDF, caviarder, anonymiser, remplacer un mot, signer.

**Ce qu'on fait** : une page par outil réel, trois guides et un article, chacun en français et en anglais avec un slug traduit et des `hreflang` croisés. Pas de pages générées en masse (« modifier un PDF à Lyon »…) : Google les traite comme des pages satellites. Chaque page d'outil ouvre l'éditeur directement sur l'outil (`lib/pending-upload.ts`), dit honnêtement où va le fichier (serveur, en mémoire, supprimé) et liste les vraies limites.

**Usage responsable** : les pages qui touchent à des documents sensibles renvoient aux conditions d'utilisation (faux et usage de faux interdits). La page « Signer » précise qu'il s'agit d'une signature manuscrite apposée, pas d'une signature électronique eIDAS.

**Contenu en TypeScript, pas en Markdown** : les deux langues ont la même structure, vérifiée par le typecheck, et un lien interne vise un identifiant de page (`@redact`), pas une URL : il suit le bon slug dans chaque langue et se désactive tant que la page cible n'est pas publiée.

## pdf.js : fournir ses ressources, sinon les scans perdent leur texte

**Bug réel** (novembre 2026) : une facture scannée par une imprimante Canon s'affichait presque vide dans l'éditeur, avec le fond coloré mais sans le texte. Le PDF ne contient aucun texte : une image de fond en couleur, plus six masques noir et blanc compressés au format fax (CCITT) qui portent les écritures. MuPDF, côté serveur, l'affichait correctement.

**Cause** : depuis la version 6, pdf.js décode les images CCITT et JBIG2 avec un module WebAssembly (`jbig2.wasm`) qu'il charge à la demande, à l'adresse donnée par l'option `wasmUrl`. Sans elle, il **ignore ces images sans erreur visible** (un simple avertissement dans la console). Même chose, en plus discret, pour les tables de caractères CJK (`cMapUrl`), les polices standard non embarquées (`standardFontDataUrl`), les images JPEG 2000 (`openjpeg.wasm`) et les profils de couleur (`iccUrl`).

**Ce qu'on fait** : `scripts/copy-pdfjs-assets.mjs` copie `wasm/`, `cmaps/`, `standard_fonts/` et `iccs/` du paquet `pdfjs-dist` installé vers `public/pdfjs/`, avant chaque `dev` et chaque `build` (scripts `predev` / `prebuild`). Les fichiers correspondent ainsi toujours à la version installée, et ne sont pas commités (`.gitignore`). `lib/pdf-setup.ts` (`pdfjsResourceOptions`) donne ces adresses à `getDocument`, en URL absolues : c'est le worker de pdf.js qui les télécharge, et son propre script vit sous `/_next/`.

**Vérifié** en faisant tourner pdf.js dans Node sur le vrai fichier : sans les options, les six images sont ignorées ; avec, la facture est complète.

## Fusion de PDF : un seul corps brut, des vignettes côté navigateur

**Plusieurs fichiers sans multipart** : les envois sont lus en mémoire, en corps brut, pour ne jamais passer par le parseur multipart de Starlette qui écrit les gros fichiers sur disque (voir « Uploads en corps brut, pas en multipart »). Une fusion envoie donc un « bundle » (`app/bundles.py`) : la longueur du manifeste sur 4 octets, le manifeste JSON (tailles des fichiers, ordre des pages, rotations), puis les fichiers bout à bout. Le serveur vérifie que les tailles annoncées correspondent exactement au corps reçu.

**Une seule opération** : l'ordre est une liste explicite `(fichier, page, rotation)`. Fusionner, réordonner, retirer une page (l'omettre) et pivoter sont la même opération, `assemble_pages`.

**Ressources partagées copiées une fois** (bug trouvé par le test) : `insert_pdf` est appelé par suite de pages consécutives d'un même fichier. Mais avec un ordre inversé ou des fichiers entremêlés, chaque page devient sa propre suite, et une image ou une police commune à 20 pages était copiée 20 fois (66 Ko au lieu de 13 Ko). `final=0` garde la table des objets déjà copiés de chaque source entre deux appels.

**Vignettes dans le navigateur** : pdf.js dessine chaque page en miniature, une à la fois, avant tout envoi. Les fichiers ne partent qu'au clic sur Fusionner, et le résultat revient aussitôt : rien n'est stocké, ce qui évite aussi de consommer les 10 places de documents du visiteur.

**Mémoire** : une fusion garde plusieurs copies de ses fichiers en même temps (corps reçu, entrée du sous-processus, résultat). D'où 50 Mo au plus, et une opération lourde à la fois (`MAX_CONCURRENT_HEAVY`, partagé avec la compression et les images), en plus des places d'envoi.

**Grille réordonnable maison** (`SortableGrid`) : événements pointeur, sans bibliothèque, comme le caviardage et le zoom. À la souris, on glisse après 5 px ; au doigt, après un appui long de 250 ms, pour qu'un simple balayage fasse toujours défiler la page (le défilement tactile est ensuite bloqué pendant le glisser) ; au clavier, flèches ← et →, avec une annonce pour les lecteurs d'écran.

## Compression : MuPDF ne divise la résolution que par 2, 4…

**Mesuré** sur une photo pleine page à 290 dpi : avec une cible de 150 dpi, `rewrite_images` ne réduisait **pas** l'image (2400 × 3200 px conservés, simplement recompressés en JPEG) : 1,9 Mo et plus lent. Avec n'importe quelle cible entre 100 et 145 dpi, l'image passait à 1200 × 1600 px (618 Ko) ; à 72 dpi, à 600 × 800 px. MuPDF ne sous-échantillonne que par un facteur entier (en pratique 2, 4…).

**Niveaux retenus** (`pdf_engine/compress.py`) : « recommandé » vise 144 dpi (un 300 dpi devient 150 dpi), « fort » 72 dpi (un 300 dpi devient 75 dpi) avec un JPEG plus fort, « léger » ne touche pas aux images. Tous réécrivent le fichier avec `garbage=4`, `clean` et des flux d'objets compressés (sans perte), ce qui retire aussi les anciennes versions d'un PDF enregistré par ajout.

**Les images noir et blanc ne sont jamais recompressées** (`bitonal=False`) : dans les scans d'imprimante, ce sont elles qui portent le texte (masques au format fax sur une photo de fond, voir « pdf.js : fournir ses ressources »). Vérifié sur une vraie facture scannée : les six masques restent intacts à tous les niveaux ; seul le fond est allégé.

**Jamais plus lourd** : si le résultat n'est pas plus petit, l'original revient tel quel (`X-Optimized: 0`), et la page le dit.

**Budget de calcul** : réencoder des photos coûte cher (jusqu'à 4 s pour une dizaine de pages ici, 3 à 5 fois plus sur Render). `run_isolated` accepte maintenant des limites propres à un appel (`cpu_seconds`, `timeout_seconds`) : la compression a 30 s de calcul, et une seule opération lourde tourne à la fois.

## Images en PDF : préparées dans le navigateur

**Pourquoi** : une photo de téléphone porte son orientation dans ses données EXIF, que le navigateur applique à l'affichage mais que MuPDF ignorerait ; les photos d'iPhone sont en HEIC, que le serveur ne lit pas. Le navigateur redessine donc chaque image (`createImageBitmap` avec `imageOrientation: "from-image"`), la réduit à 3000 px de grand côté (un A4 à environ 250 dpi) et la réencode en PNG (si c'en était un) ou en JPEG qualité 0,85. Le PDF ressemble ainsi exactement aux vignettes, et le serveur ne reçoit que du JPEG ou du PNG, vérifiés par leurs premiers octets.

**Sens de rotation** : `insert_image(rotate=…)` de PyMuPDF tourne dans le sens **inverse** des aiguilles d'une montre, alors que le bouton ↻ du site tourne dans le sens horaire. Le serveur convertit (`360 - r`). Un test vérifie le sens avec une image moitié rouge, moitié bleue.

**Photos d'iPhone (HEIC)** : seul Safari sait les lire. Ailleurs (Chrome, Firefox, Windows, Android), `createImageBitmap` échoue ; si le fichier est bien un HEIF (extension, type, ou la marque après `ftyp` au début du fichier, pour une photo renommée en `.jpg`), le paquet `heic-to` (libheif compilé en WebAssembly, LGPL-3.0, compatible AGPL) la décode en JPEG qualité 0,95, puis elle suit le même chemin que les autres. Il est chargé par un `import()` dynamique : seuls les visiteurs qui déposent une photo HEIC hors de Safari le téléchargent. Le décodage reste dans le navigateur, donc la promesse « rien n'est envoyé avant de créer le PDF » tient aussi pour elles. Le champ de fichier accepte explicitement `.heic` et `.heif`, que certains systèmes ne rangent pas sous `image/*`.


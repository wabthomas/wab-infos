# Prompt — Module CV des collaborateurs (v2)

> Statut : **proposition à valider**. Rien n'est implémenté avant ta validation (« oui » ou corrections).
> La v2 intègre tes précisions du 03/12 : le CV comme **document administratif**, la **demande par la RH**, plusieurs entrées dans chaque rubrique, la **signature** avec conversion en PNG transparent, et l'export **PDF ou PNG signé**.

## 1. Objectif

Créer un **module CV** dans la plateforme RH. Le CV devient une **pièce administrative du dossier** du collaborateur, ce qui répond à la réforme administrative et au besoin de traçabilité.

1. La RH **demande** un CV à un collaborateur, ou à une équipe entière.
2. Le collaborateur le **remplit selon les normes d'un CV professionnel**, avec la structure FlowCV des captures.
3. Il le **signe** : signature dessinée, importée et rendue transparente automatiquement, ou tapée.
4. Il le **soumet**.
5. La RH le **valide**, ou le **renvoie avec un motif**.
6. La version validée est **figée, référencée et vérifiable** (QR code).
7. Le CV se télécharge en **PDF ou en PNG signé**, avec un rendu professionnel aux couleurs WAB.

Règles du dépôt appliquées :
- rien n'est inventé, ni par l'application ni par l'IA ;
- toute décision est humaine ;
- une donnée manquante reste vide ;
- un CV non rempli ne déclenche aucune sanction, seulement des rappels.

## 2. Ergonomie reprise de FlowCV (captures)

| FlowCV | Chez nous |
|---|---|
| Carte d'identité en tête (nom, email, téléphone, ville, photo, crayon) | Même carte, **pré-remplie depuis la fiche RH** (« Reprendre ma fiche RH »), puis modifiable dans le CV |
| Rubriques repliables : Profil professionnel, Expérience, Formations, Langues, Compétences, Références, Certificats, Déclaration | Mêmes rubriques, plus Réalisations et publications, Projets, Bénévolat, Centres d'intérêt, Liens, et **Rubrique personnalisée** |
| **Plusieurs entrées par rubrique** (8 entrées « Profil professionnel » sur la capture), poignées, œil, « Add Entry » | **Autant d'entrées que voulu dans chaque rubrique** (expériences, formations, certificats…) : réordonner (glisser sur ordinateur, ↑↓ sur mobile), **masquer sans supprimer**, dupliquer, supprimer |
| « Edit Heading », corbeille de la rubrique | Renommer la rubrique, la masquer, la supprimer (avec confirmation), l'ajouter plusieurs fois |
| « Edit Entry » : B / I / U, puces, lien, alignements | Éditeur **TipTap** (déjà dans le projet), limité à ces mêmes outils, puis « Terminé » en dégradé de la marque |
| Improve Writing · Grammar Check · Shorter · Get Tips | **Améliorer · Corriger · Raccourcir · Traduire FR↔EN** (§8) et **Conseils** par rubrique |
| Aperçu A4 en direct, « 1 / 2 », Download, « Resume No. 1 » | Aperçu en direct, pagination, **PDF / PNG**, plusieurs CV (« CV administratif » et CV libres) |
| Modèle de la capture : bandeau clair, photo ronde, nom serif en capitales, contacts avec icônes, expérience sur 2 colonnes (dates et lieu à gauche, poste et puces à droite) | Repris comme modèle **« Classique »**, avec l'accent rouge WAB |

## 3. Deux types de CV

- **CV administratif** : un seul par collaborateur et par langue, c'est celui que la RH demande.
  - Il suit un **circuit** : Demandé → Brouillon → Soumis (signé) → Validé ou À corriger.
  - Il porte une **référence** et un **QR de vérification**.
  - Chaque version validée est conservée.
- **CV libres**, 4 au maximum : pour un usage personnel (candidature, appel d'offres, presse). Même éditeur, même signature et mêmes exports, mais sans circuit de validation ni QR.
  - Le pied de page indique « Document personnel, non validé par la RH ».

## 4. Circuit administratif et traçabilité

| Étape | Qui | Effet |
|---|---|---|
| **Demander un CV** | RH (`hr_manage`), pour une personne, une équipe ou tous | Date limite facultative, message, notification in-app, push et email (catégorie « documents ») |
| **Brouillon** | Collaborateur | Enregistrement automatique ; **indicateur de complétude** (§9) |
| **Signer et soumettre** | Collaborateur | Case « Je certifie l'exactitude des informations de ce CV », lieu, date et signature (§5). Le contenu est **figé** (copie, empreinte SHA-256) |
| **Valider** | RH (`hr_manage`) | La version devient la **version de référence** : référence `CV-AAAA-NNNN`, QR, date et nom du valideur |
| **Renvoyer pour correction** | RH | **Motif obligatoire**, le collaborateur est notifié et la signature est retirée. Il corrige, puis **signe à nouveau** |
| **Rappels** | Automatiques (J-3 et à l'échéance), sans sanction | Notification seulement |

- **La RH ne modifie jamais le contenu** : seul le collaborateur écrit et certifie son CV.
- Toute modification après signature **annule la signature**. Il faut re-signer avant de soumettre.
- **Historique** : les versions validées sont conservées et ne sont jamais écrasées. Un nouveau CV validé remplace le précédent, qui passe à l'état « Remplacé ».
- **Journal d'audit** : demande, soumission, validation, renvoi avec motif, consultation et téléchargement par la RH.

## 5. Signature

Trois façons de signer, au choix du collaborateur :
1. **Dessiner** au doigt ou à la souris, en réutilisant `VisualSignature` des contrats. Le PNG est transparent dès le départ.
2. **Importer une photo ou un scan** de la signature sur papier. Elle est **automatiquement convertie en PNG transparent** :
   - **détection** : si l'image a déjà un fond transparent, elle est gardée telle quelle ;
   - **sinon, détourage** :
     - redressement des contrastes, puis estimation du fond (papier blanc, crème, quadrillé, ombre légère) ;
     - **seuil automatique** (méthode d'Otsu) et suppression des petites taches ;
     - **transparence proportionnelle à l'encre**, pour des bords lissés et non crénelés ;
   - **recadrage serré** sur la signature, avec une couleur d'encre au choix : **originale, noire ou bleue** (bleu de signature de l'organisation) ;
   - **aperçu sur damier** avant / après, avec un réglage « Plus fin / Plus épais » si le seuil est imparfait. Le collaborateur **valide** le résultat ;
   - **par défaut, le traitement se fait sur notre serveur** (sharp, déjà installé), sans envoyer la signature à un service extérieur : c'est la donnée la plus sensible du dossier.
3. **Taper** son nom, rendu en écriture manuscrite comme pour les contrats.

- La **signature validée est enregistrée** dans le dossier personnel, réutilisable d'un CV à l'autre et remplaçable à tout moment.
- Elle n'est **jamais reprise automatiquement** ailleurs (contrats, etc.).
- Elle apparaît sous la rubrique « Déclaration » : « Fait à {lieu}, le {date} », puis la signature, puis le nom.

## 6. Exports professionnels

- **PDF** (A4) en **vectoriel** : texte sélectionnable et lisible par les logiciels de recrutement, liens cliquables, fichier léger.
  - Pagination « 1 / 2 ». Une entrée n'est pas coupée quand c'est évitable, et un titre ne reste jamais seul en bas de page.
- **PNG** en haute définition (300 dpi, soit 2480 × 3508 px par page) : une image par page, pour le partage sur WhatsApp ou l'impression.
  - Si le CV a plusieurs pages, on obtient `CV-Prenom-Nom-p1.png`, `-p2.png`, etc.
- **Un seul moteur de mise en page** dessine sur deux sorties : jsPDF pour le PDF et Canvas pour le PNG et l'aperçu. L'aperçu, le PDF et le PNG sont donc **identiques**.
![Profil professionnel sur toute la largeur, expérience avec sa colonne de dates](apercus/cv-profil-pleine-largeur.png)

![Photo ronde dans le bandeau dégradé, profil sur toute la largeur](apercus/cv-photo.png)

- **La photo et le dégradé ne sont pas affectés par la mise en page du texte.** La photo du profil s'affiche en haut à droite du bandeau (modèle WAB) ou à gauche (modèle Classique), en rond ou en carré selon le réglage ; elle est absente du modèle Sobre, qui n'a pas de bandeau. Le dégradé d'en-tête reste `#a4213d → #1d4ed8` (bordeaux vers bleu), identique sur l'aperçu, le PNG et le PDF.
- **Une image illisible ne bloque jamais l'export.** Si la photo ne se charge pas (fichier tronqué, format que le navigateur ne décode pas), le chargement abandonne après huit secondes et le document est produit sans elle, au lieu d'attendre indéfiniment.
- **La colonne des dates n'existe que pour les rubriques datées.** Expérience, formation, réalisations, projets, bénévolat, certificats et références réservent à gauche la place des dates et du lieu ; ailleurs (profil, compétences, langues, centres d'intérêt, rubrique personnalisée) le texte part de la marge et occupe toute la largeur. Une rubrique sans date ne laisse donc jamais de vide à gauche.
- Pied de page du CV administratif validé : « Réf. CV-2026-0042 · validé le … » et le **QR de vérification**.
  - Un brouillon porte le filigrane **« BROUILLON — NON VALIDÉ »**.
- Téléchargement via `deliverRhDocument`, qui fonctionne aussi dans l'application Android.

## 7. Vérification par QR (traçabilité externe)

Pour chaque CV administratif validé, le QR mène à `/verification/rh/cv/{jeton}`, sur le modèle du registre des émissions officielles déjà en place.

- La page affiche : nom, poste, organisation, référence, date de validation, statut (**Valide**, **Remplacé** ou **Retiré**) et l'empreinte SHA-256 de la version.
- **Le contenu du CV n'est pas affiché** : la page atteste seulement que la version existe et qu'elle a été validée.
- Le jeton est aléatoire. Seule son empreinte est stockée. La page n'est pas indexée par les moteurs de recherche.

## 8. IA (aide à la rédaction, jamais automatique)

- **Boutons par entrée** : Améliorer, Corriger, Raccourcir, Traduire FR↔EN. Le serveur s'appuie sur `completeJson` / `getRedactionAiConfig`, comme le rapport mensuel.
- **Consigne stricte** : ne jamais ajouter de fait, de chiffre, de date, d'employeur, de diplôme ni de compétence absents du texte.
- La proposition s'affiche **à côté** du texte d'origine, avec **« Remplacer »** ou **« Garder l'original »**. Aucun remplacement automatique.
- On envoie seulement le texte de l'entrée, jamais le dossier RH, la signature, la photo ou le téléphone.
- Si l'IA n'est pas disponible, les boutons sont grisés et l'édition manuelle reste possible.

## 9. Idées en plus (proposées)

1. **Indicateur de complétude** : une barre en %, avec ce qu'il manque pour un CV administratif (identité, profil, au moins une expérience, formation, langues, déclaration signée). C'est une **aide**, pas une note RH.
2. **Contrôles de cohérence non bloquants** :
   - une date de fin antérieure au début ;
   - un poste « en cours » en double ;
   - une période vide de plus de 12 mois, signalée seulement au collaborateur, sous forme d'info.
3. **Pièces justificatives** facultatives sur les formations, certificats et expériences : diplôme, attestation (PDF ou image, 5 Mo maximum).
   - La RH peut marquer « Pièce vue » et elle est notée « Justifié » dans le dossier.
   - Les pièces ne sont **pas** imprimées dans le CV.
4. **Suivi de campagne RH** (écran Gestion RH → CV) :
   - un tableau par équipe : Demandé, Brouillon, Soumis, Validé, À corriger, avec des pastilles de filtre et la file « À valider » (même interface que la révision 5) ;
   - un bouton « Relancer » ;
   - un export de la liste au format CSV.
5. **Suggestion depuis la plateforme** : proposer l'entrée « {Poste} — WAB Infos, depuis {date d'entrée} » et les langues de la fiche. Rien n'est ajouté sans validation.
6. **Version anglaise** : « Dupliquer en anglais », qui traduit les intitulés fixes et propose la traduction IA entrée par entrée, avec validation.
7. **Modèles** :
   - **Classique** (FlowCV) ;
   - **WAB** (bandeau en dégradé rouge → bleu) ;
   - **Sobre** (une colonne, idéal pour l'administration et les logiciels de tri) ;
   - et des réglages : couleur, police, espacements, photo ronde, carrée ou masquée, format des dates.

## 10. Où le trouver

- **Collaborateur** : Mon compte → « Mon profil » → **Mon CV** (`/mon-rh/cv`). Une bannière s'affiche à l'accueil quand un CV est demandé ou à corriger (« CV demandé par la RH · avant le 15/12 »).
  - Écrans titrés, avec la flèche retour et sans barre basse, comme les autres sous-écrans.
  - Éditeur sur mobile en 3 onglets : **Contenu · Mise en forme · Aperçu**.
  - Sur ordinateur : l'éditeur à gauche et l'aperçu A4 à droite.
- **Gestion RH** :
  - Mon compte → **CV des collaborateurs** (`/rh/cv`) : files « À valider », suivi, demandes ;
  - sur la fiche du collaborateur : onglet **CV** (version de référence, historique, pièces) ;
  - accès en lecture avec `team_read`, demande et validation avec `hr_manage`.
- Le module est masquable par l'option de configuration `REDACTION_RH_CV_ENABLED`.

## 11. Données et sécurité

- **Migration** `docs/sql/rh-cv.sql`, à appliquer manuellement, avec les tables :
  - `cv_documents` : brouillons, contenu et réglages en JSON, version ;
  - `cv_requests` : demandes, échéance, statut ;
  - `cv_versions` : copies soumises ou validées, empreinte, référence, jeton, statut, valideur, motif ;
  - `cv_attachments` : pièces justificatives ;
  - et la colonne de signature dans le dossier personnel.
- **Validation serveur** stricte : types de rubrique connus, longueurs maximales, liens `http(s)` ou `mailto` seulement, et **HTML filtré par liste blanche**.
- **Accès** :
  - le collaborateur ne voit et ne modifie que les siens ;
  - la RH lit (`team_read`), demande et valide (`hr_manage`) ;
  - personne d'autre.
- Le CV n'a **aucun effet** sur la paie, les contrats ou les évaluations.

## 12. Découpage proposé

- **6a — Socle et contenu** :
  - migration et API (avec contrôle de version) ;
  - « Mes CV » et l'éditeur Contenu (toutes les rubriques, plusieurs entrées, rubriques personnalisées) ;
  - pré-remplissage, modèle Classique, aperçu, **PDF et PNG**, indicateur de complétude, tests.
- **6b — Signature et circuit administratif** :
  - signature (dessin, import avec **PNG transparent automatique**, texte) ;
  - demandes de la RH, soumission, validation ou renvoi avec motif, versions figées ;
  - référence et QR de vérification, notifications et rappels, écran RH et file « À valider », audit.
- **6c — Finitions** :
  - modèles WAB et Sobre, réglages de mise en forme, IA avec comparaison ;
  - version anglaise, pièces justificatives, contrôles de cohérence, export CSV du suivi.

## 13. Décisions à valider

1. **Circuit** : Demandé → Brouillon → Signé et soumis → Validé ou À corriger (motif obligatoire). La RH ne modifie jamais le contenu. *Recommandé.*
2. **PNG transparent** : traitement automatique **sur notre serveur** (détection, détourage, recadrage, couleur d'encre), avec un aperçu et la validation du collaborateur, **sans envoyer la signature à un service IA extérieur**. *Recommandé.*
3. **Version validée figée** avec référence `CV-AAAA-NNNN` et **QR de vérification** public qui n'affiche pas le contenu du CV. *Recommandé.*
4. **PNG** : une image haute définition par page, et le **même moteur** pour l'aperçu, le PDF et le PNG. *Recommandé.*
5. **Idées en plus** (§9) : complétude, cohérence, pièces justificatives, suivi de campagne, version anglaise. *Recommandé.*
6. **Découpage 6a → 6b → 6c**. *Recommandé.*

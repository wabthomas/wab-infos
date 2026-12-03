# Prompt — CV des collaborateurs (inspiration FlowCV, charte WAB)

> Statut : **proposition à valider**. Rien n'est implémenté avant ta validation (« oui » ou corrections).

## 1. Objectif

Donner à chaque collaborateur un **éditeur de CV** dans *Mon espace RH*. Il s'inspire de l'ergonomie de FlowCV (contenu en sections, aperçu A4 en direct, export PDF), garde **notre charte** (rouge `#c41e3a` → bleu `#1d3557`, cartes arrondies, Mon compte, en-tête avec flèche sur mobile) et laisse le collaborateur **libre d'ajouter** des sections, des entrées, des liens et des rubriques personnalisées.

Le CV appartient au collaborateur. La Gestion RH peut le **consulter et le télécharger**. Rien n'est inventé : l'IA propose, le collaborateur accepte ou refuse.

## 2. Ce qu'on reprend de FlowCV (captures du 03/12)

| FlowCV | Chez nous |
|---|---|
| Onglets « Overview · Content · Customize · AI Tools » | Onglets **Contenu · Mise en forme · Aperçu** (les outils IA sont intégrés dans chaque entrée) |
| Sélecteur « Resume No. 1 » | **Plusieurs CV** par collaborateur (ex. « CV FR – Monteur », « CV EN »), 5 au maximum : dupliquer, renommer, supprimer |
| Carte d'identité en tête (nom, email, téléphone, ville, photo, bouton crayon) | Même carte, **pré-remplie depuis la fiche RH** (bouton « Reprendre ma fiche RH »), puis modifiable dans le CV seulement |
| Sections repliables (Profil professionnel, Expérience, Formations, Langues, Compétences, Références, Certificats, Déclaration) | Même liste, plus **Réalisations et publications** (articles, émissions, vidéos), **Projets**, **Bénévolat**, **Centres d'intérêt**, **Liens et réseaux**, et **Section personnalisée** (titre libre) |
| « Add Content » | Bouton **« Ajouter une section »** (feuille du bas sur mobile) avec le catalogue et « Personnalisée » |
| Dans une section : poignées de déplacement, œil (masquer), « Add Entry », corbeille, « Edit Heading » | Identique : **réordonner** (glisser sur ordinateur, flèches ↑↓ sur mobile), **masquer** une entrée sans la perdre, **ajouter**, **supprimer** (avec confirmation), **renommer le titre** de la section |
| « Edit Entry » : texte riche B / I / U, puces, lien, alignements, « Get Tips », masquer, supprimer, « Done » | Éditeur riche **TipTap** (déjà dans le projet) limité à : gras, italique, souligné, puces, liste numérotée, lien, alignement. **Conseils** par type de section. Bouton **« Terminé »** en dégradé de la marque |
| Boutons IA « Improve Writing · Grammar Check · Shorter » | **Améliorer · Corriger · Raccourcir · Traduire (FR ↔ EN)** via le fournisseur IA déjà configuré (voir §7) |
| Aperçu A4 à droite, pagination « 1 / 2 » | **Aperçu en direct** à droite sur ordinateur et onglet « Aperçu » sur mobile. Pagination « 1 / 2 » |
| « Download » | **Télécharger le PDF** (A4, texte sélectionnable, lisible par les logiciels de recrutement) |
| Modèle : bandeau gris, photo ronde, nom en capitales serif, ligne de contacts avec icônes, sections avec icône et titre souligné, expérience sur deux colonnes (dates et lieu à gauche, poste et puces à droite) | Repris tel quel comme modèle **« Classique »**, avec nos couleurs en accent (voir §6) |

## 3. Où le trouver

- **Collaborateur** : *Mon compte* → groupe « Mon profil » → **Mon CV** (`/mon-rh/cv`).
  - Écran titré « Mon CV » avec la flèche retour et sans barre basse, comme les autres sous-écrans.
  - Liste des CV, puis l'éditeur `/mon-rh/cv/[id]`, titré du nom du CV.
- **Gestion RH** (droit `team_read`) : sur la fiche du collaborateur, ajout de **« CV »** en lecture seule, avec l'aperçu et « Télécharger le PDF ».
  - Pas de modification par la RH dans cette version (voir les décisions).
- Accès masqué par un drapeau `REDACTION_RH_CV_ENABLED`, comme les autres modules.

## 4. Écrans

### Mobile (prioritaire)
1. **Mes CV** : une carte par CV (titre, langue, date de mise à jour, miniature), bouton fixé en bas **« Nouveau CV »**. Menu ⋯ : Renommer · Dupliquer · Supprimer.
2. **Éditeur**, en 3 onglets segmentés :
   - **Contenu** : la carte d'identité, puis les sections repliables (icône et titre en capitales comme FlowCV). Dans une section : les entrées en cartes (aperçu sur 2 lignes, ↑↓, œil), « + Ajouter une entrée », « Renommer », corbeille. En bas, **« + Ajouter une section »** en bouton dégradé.
   - **Mise en forme** : modèle, couleur, police, taille, espacements, photo, format des dates, ordre des sections.
   - **Aperçu** : rendu A4 réel, zoomable, et « Télécharger le PDF ».
3. **Modifier une entrée**, en feuille du bas plein écran : les champs propres au type (§5), l'éditeur riche, les boutons IA, les conseils, puis « Terminé ». Le retour du téléphone ferme la feuille, comme les autres panneaux.

### Ordinateur
Deux colonnes, comme sur la capture : l'éditeur à gauche (environ 520 px) et l'aperçu A4 à droite, mis à jour en direct. La barre du haut contient le sélecteur de CV, les onglets « Contenu / Mise en forme » et « Télécharger ».

Enregistrement **automatique** environ 1 s après la dernière frappe (« Enregistré · 14:02 »). Si quelqu'un a modifié le CV entre-temps (numéro de version différent), un message propose de recharger : on n'écrase jamais en silence.

## 5. Contenu et liberté d'ajout

**En-tête** : prénom, nom, titre du poste, photo (celle de la fiche RH, ou masquée), email, téléphone, ville et pays, date de naissance (facultative, masquée par défaut), et **liens libres** (site, LinkedIn, GitHub, YouTube, X, portfolio… icône choisie automatiquement selon l'adresse, ou libellé libre).

**Types de section et champs d'une entrée** :

| Section | Champs |
|---|---|
| Profil professionnel | texte riche |
| Expérience professionnelle | poste, employeur, ville, début (mois/année), fin ou « en cours », texte riche (puces) |
| Formations | diplôme, établissement, ville, début, fin, mention, texte riche |
| Langues | langue, niveau (Langue maternelle · C2 · C1 · B2 · B1 · A2 · A1, ou texte libre) |
| Compétences | compétence, niveau facultatif (1–5 ou texte), regroupement facultatif (ex. « Montage ») |
| Réalisations et publications | titre, média ou support, date, lien, texte |
| Certificats | intitulé, organisme, date, lien |
| Projets / Bénévolat | intitulé, rôle, dates, lien, texte riche |
| Références | nom, fonction, organisation, contact, ou la mention « Disponibles sur demande » |
| Centres d'intérêt | texte court |
| Déclaration | texte riche, lieu, date et nom (la signature n'est pas reprise automatiquement) |
| **Personnalisée** | titre libre et entrées libres (titre, sous-titre, dates, lien, texte riche) |

Chaque section se renomme, se masque, se réordonne, se supprime et peut être ajoutée plusieurs fois (ex. deux sections personnalisées).

**Pré-remplissage, toujours proposé, jamais imposé** : « Reprendre ma fiche RH » copie le nom, le poste, la photo, l'email du compte, le téléphone, la ville et les langues de la fiche. Une **suggestion d'expérience** « {Poste} — WAB Infos, depuis {date d'entrée} » est aussi proposée ; elle est ajoutée seulement si le collaborateur la valide. Un champ vide reste vide : rien n'est inventé et rien ne s'écrit dans la fiche RH.

## 6. Mise en forme (charte WAB)

- **3 modèles** :
  - **Classique** : la mise en page FlowCV de la capture (bandeau clair, photo ronde, expérience sur deux colonnes).
  - **WAB** : bandeau en dégradé rouge → bleu, nom en blanc, titres de section en rouge marque.
  - **Sobre** : une colonne sans photo ni couleur, pour les recruteurs et les logiciels de tri.
- **Couleur d'accent** : Rouge WAB `#c41e3a` (par défaut), Bleu WAB `#1d3557`, Anthracite, ou une couleur libre.
- **Police** : titres serif ou sans-serif ; taille du texte S / M / L ; espacement compact / normal / aéré.
- **Photo** : ronde, carrée ou masquée. **Dates** : « Sep 2014 », « 09/2014 » ou « 2014 ».
- Langue des intitulés fixes (« Présent », « Page 1 / 2 ») : **français ou anglais** selon le CV.

## 7. IA (aide à la rédaction, jamais automatique)

- **Boutons par entrée** :
  - Améliorer : style plus professionnel et verbes d'action ;
  - Corriger : orthographe et grammaire ;
  - Raccourcir ;
  - Traduire FR ↔ EN.
- Le serveur s'appuie sur `completeJson` / `getRedactionAiConfig`, comme le rapport mensuel.
- **Consigne stricte** :
  - ne jamais ajouter de fait, de chiffre, de date, d'employeur, de diplôme ni de compétence absents du texte ;
  - garder la langue, sauf pour « Traduire » ;
  - renvoyer uniquement le texte réécrit.
- **Validation humaine** : la proposition s'affiche à côté du texte d'origine, avec **« Remplacer »** ou **« Garder l'original »**. Aucun remplacement automatique.
- Si l'IA n'est pas configurée ou ne répond pas, les boutons sont grisés avec un message. L'édition manuelle reste possible.
- **Confidentialité** : on envoie seulement le texte de l'entrée, jamais le dossier RH, ni les montants, ni le téléphone.
- **« Conseils »** : des astuces fixes par type de section (ex. « Commencez chaque puce par un verbe d'action, chiffrez vos résultats s'ils sont réels »). Ce n'est pas de l'IA.

## 8. PDF

- Le PDF est généré en **vectoriel avec jsPDF**, déjà utilisé pour les contrats. Le texte est sélectionnable et les liens sont cliquables. Le même code produit l'aperçu et le PDF, pour éviter les écarts.
- A4, pages multiples avec pagination « 1 / 2 ». Une entrée n'est pas coupée en deux quand c'est évitable, et un titre ne reste jamais seul en bas de page.
- Les polices standard ne couvrent pas certains caractères : ils sont normalisés comme dans le rapport mensuel (apostrophes typographiques, etc.).
- Le fichier se télécharge sous le nom `CV-Prenom-Nom.pdf`, via `deliverRhDocument` pour fonctionner aussi dans l'application Android.

## 9. Données, droits, sécurité

- **Migration SQL** `docs/sql/rh-cv.sql`, à appliquer manuellement, avec la table `redaction_rh.cv_documents` :
  - colonnes `id`, `collaborator_id`, `title`, `language` (fr/en), `template`, `settings jsonb`, `content jsonb`, `version`, `created_at`, `updated_at` ;
  - limite de 5 CV par personne et de 200 Ko de contenu.
- **Validation serveur** stricte du JSON : types de section connus, longueurs maximales, liens `http(s)` ou `mailto` seulement.
- **Texte riche** : HTML filtré par liste blanche (`p, strong, em, u, ul, ol, li, a[href], br` et l'alignement). Tout le reste est supprimé.
- **Accès** :
  - le collaborateur lit et modifie **ses** CV (liaison du compte) ;
  - la RH avec `team_read` peut seulement les lire ;
  - aucun autre accès.
- **Journal d'audit** : création, suppression et consultation par la RH. Les modifications du collaborateur ne sont pas journalisées une à une, pour éviter le bruit.
- Le CV n'a aucun effet sur la paie, les contrats ou les évaluations.

## 10. Découpage proposé

- **6a — Socle** :
  - migration, API (liste, création, lecture, mise à jour avec version, suppression, duplication) et validation ;
  - écran « Mes CV », onglet Contenu avec tous les types de section ;
  - pré-remplissage depuis la fiche RH ;
  - aperçu et PDF avec le modèle **Classique** ;
  - entrée dans Mon compte, tests.
- **6b — Mise en forme et IA** :
  - modèles WAB et Sobre, couleurs, polices, espacements, photo, dates, anglais ;
  - boutons IA avec comparaison avant remplacement, conseils.
- **6c — Côté RH** :
  - « CV » sur la fiche du collaborateur (lecture et PDF), audit des consultations ;
  - éventuellement un compteur « CV renseignés » dans Collaborateurs.

## 11. Hors périmètre (pour l'instant)

Lien public de partage, import d'un CV PDF ou LinkedIn existant, lettres de motivation, modification par la RH, statistiques de consultation.

## 12. Décisions à valider

1. **Lecture RH** : la RH (`team_read`) peut consulter et télécharger les CV, sans les modifier. *Recommandé.*
2. **Plusieurs CV** par collaborateur, 5 au maximum. *Recommandé.*
3. **IA** : 4 boutons (Améliorer, Corriger, Raccourcir, Traduire), avec comparaison et validation obligatoire. *Recommandé.*
4. **PDF vectoriel jsPDF** plutôt qu'une capture d'image (texte sélectionnable, fichiers légers). *Recommandé.*
5. **Découpage 6a → 6b → 6c**. *Recommandé.*

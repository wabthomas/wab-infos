# Prompt : barre basse mobile flottante et onglet « Vous » (espaces RH)

> Statut : **validé par le demandeur et implémenté** (révision 2 incluse).

## Rôle
Tu es développeur front-end senior sur l'application de rédaction Wab-infos (`apps/redaction` : Next.js 16, React 19, Tailwind CSS 4, icônes lucide-react). Tu modernises la navigation mobile des espaces RH en t'inspirant de la capture « Mon compte » fournie par le demandeur.

## Demande d'origine
« Change le style de la barre du bas des pages RH en mobile : flottante en bas, moderne, avec des bords arrondis. Remplace “Plus” par “Profil (Vous)”, qui ouvre plusieurs options comme sur la capture. »

## Ce qu'il faut reproduire de la capture « Mon compte »
- Une **carte d'en-tête** en haut :
  - grande photo ronde avec un petit badge crayon pour la modifier ;
  - nom en gras ;
  - e-mail en gris ;
  - puce de rôle arrondie et colorée.
- Des **listes d'options** dans des cartes blanches très arrondies. Chaque ligne comporte :
  - à gauche, une tuile d'icône carrée arrondie de couleur pastel (une couleur par option) ;
  - un titre en gras et, dessous, une courte description grise d'une ligne ;
  - un chevron « › » à droite ;
  - un fin séparateur entre les lignes.
- Une ligne **« Se déconnecter » en rouge**, avec une icône rouge, en bas de la page.
- Une ambiance claire, aérée, aux coins arrondis, avec des ombres très légères.

## Existant
- **Barre basse mobile :** `components/redaction/redaction-shell.tsx` (`<nav className="… redaction-mobile-nav …">`). Elle est collée au bord de l'écran, sur toute la largeur, avec une bordure en haut. Ses listes d'onglets :
  - gestion RH `/rh` (`RH_MOBILE_ADMIN`) : RH, Équipe, Présence, Paiement, **Plus** ;
  - espace personnel `/mon-rh` (`RH_MOBILE_MY`) : Mon RH, Présence, Prestations, Paiement, **Plus** ;
  - rédaction (`MOBILE_NAV`) : **hors sujet, ne pas modifier**.
- **« Plus »** ouvre une simple grille de liens : `app/(editor)/rh/plus/page.tsx` et `app/(editor)/mon-rh/plus/page.tsx`.
- **Menu latéral ordinateur des espaces RH :** `components/redaction/rh/rh-section-shell.tsx`.
- **Photo du collaborateur :** `GET /api/redaction/rh/mon-espace/fiche` (`profile.photo`). Le menu du haut `my-rh-topbar.tsx` la charge déjà.
- **Déconnexion :** `POST /api/redaction/auth/logout`, puis redirection vers `/login`.
- **Droits :** les rubriques dépendent des drapeaux RH (`getRhFlags`) et des droits (`getRhCapabilities`).

## Travail demandé

### A. Barre basse flottante (espaces `/rh` et `/mon-rh`, mobile seulement)
1. Détacher la barre des bords : marge d'environ 12 px à gauche et à droite, et un espace sous la barre qui respecte la zone gestuelle (`env(safe-area-inset-bottom)`).
2. En faire une seule capsule aux coins très arrondis (environ 30 px) :
   - fond `background` légèrement translucide avec flou d'arrière-plan ;
   - bordure fine et ombre douce ;
   - plus de bordure pleine largeur.
3. Onglets :
   - icône au-dessus d'un libellé court ;
   - onglet actif dans une pastille arrondie `bg-primary/10 text-primary`, avec `aria-current="page"` ;
   - les compteurs existants sont conservés.
4. Le dernier onglet devient **« Vous »**. Il affiche la photo de la fiche RH dans un petit cercle, cerclé de la couleur principale quand il est actif. À défaut de photo, il affiche l'avatar d'auteur, puis une icône utilisateur.
5. Remonter les boutons flottants (chat RH, paramètres) et la marge basse du contenu : rien ne doit passer sous la barre.
6. Garder le comportement actuel :
   - barre masquée dans le chat RH et à l'impression ;
   - invisible sur ordinateur ;
   - la barre de la rédaction ne change pas.

### B. Page « Vous » (« Mon compte »)
1. Routes conservées : `/mon-rh/plus` et `/rh/plus`, pour ne casser aucun lien. Le libellé « Vous » s'affiche partout : barre basse, titre mobile, menu latéral ordinateur.
2. **Carte d'en-tête**, comme sur la capture :
   - photo ronde (initiales sur fond dégradé s'il n'y a pas de photo) avec un badge crayon ;
   - nom (NOM Prénom de la fiche RH, sinon nom d'utilisateur) ;
   - e-mail du compte ;
   - puce de rôle : poste du collaborateur, ou Administrateur / Gestionnaire RH / Gestionnaire finances / Consultation RH côté gestion ;
   - un toucher ouvre la fiche.
3. **Groupes d'options**, chacun avec un petit titre en majuscules au-dessus de sa carte. Lignes au format de la capture (tuile colorée, titre, description, chevron, zone tactile d'au moins 44 px).
   - **Espace personnel** `/mon-rh/plus` :
     - *Mon profil* : Photo et informations, Ma fiche, Carte de service, Profil rédaction (sauf compte « RH seulement »), Préférences ;
     - *Mon travail* : Ma présence, Mes prestations, Mes congés, Chat RH ;
     - *Finances* : Mes rémunérations, Mes retraits, Anciens paiements ;
     - *Documents et suivi* : Mes contrats, Mes documents, Mes notifications, Mes contestations.
   - **Gestion RH** `/rh/plus` :
     - *Mon compte* : Mon espace RH, Mon profil, Retour à la rédaction ;
     - *Équipe et suivi* : Vue d'ensemble, Collaborateurs, Prestations, Présence, Congés ;
     - *Finances* : Rémunérations, Retraits, Paiements historiques ;
     - *Administration* : Rapports, Contrats CDD/CDI, Documents, Correspondance RH, Contestations, Bibliothèque des médias, Journal, Paramètres RH.
4. **« Se déconnecter »** en rouge, dans sa propre carte en bas de page. L'état « Déconnexion… » s'affiche pendant l'envoi.
5. **Photo** chargée une seule fois et partagée entre la barre, le menu du haut et la page (cache court). Elle est rafraîchie dès que le collaborateur change sa photo.

## Contraintes
- Une rubrique désactivée par un drapeau ou non autorisée par les droits **n'apparaît pas**.
- **Aucune donnée inventée.** Sans fiche RH liée : nom d'utilisateur, initiales, pas de lien vers la fiche.
- Textes en français. Rendu correct en thème clair et sombre, lisible de 320 px à 430 px de large, contrastes accessibles.
- La construction des menus est centralisée dans un seul module, réutilisé par les deux pages.
- **Tests :** ne pas casser les tests existants (`tests/rh-chat-mobile.test.mjs`, `tests/rh-chat-unread-push.test.mjs`, `tests/rh-keyboard-inset-forms.test.mjs`). Ils vérifient des chaînes exactes de `redaction-shell.tsx`, notamment `redaction-mobile-nav`, le bouton IA mobile et le bouton de retour vers l'espace RH.
- **Typage :** pas de nouvelle erreur TypeScript.

## Critères d'acceptation
- [ ] Sur mobile, `/rh` et `/mon-rh` affichent une barre flottante arrondie. La barre de la rédaction est inchangée.
- [ ] Le dernier onglet s'appelle « Vous », montre la photo quand elle existe et ouvre la page « Mon compte ».
- [ ] La page reprend la capture : carte profil, groupes d'options à tuiles colorées, « Se déconnecter » en rouge.
- [ ] Les options affichées respectent drapeaux et droits.
- [ ] Aucun bouton flottant ni contenu n'est caché par la barre.
- [ ] Rendu correct en clair et en sombre.
- [ ] Le typage passe et les tests RH mobiles sont au vert.

## Livrables
- Le code modifié (shell, pages « Vous », composant de page compte, module des menus, cache photo).
- Un aperçu avec des données fictives pour valider le rendu avant la mise en production.
- Un résumé en français des changements et des points à vérifier sur un vrai téléphone.

## Hors périmètre
- La barre de la rédaction.
- Le contenu des pages cibles (fiche, congés…).
- Les nouvelles fonctions de compte (changement d'e-mail, suppression de compte).

## Révision 2 — options « Notifications » et « Préférences » (validée et appliquée)

### Constat du demandeur
« Il manque des options importantes : notifications, préférences. »
- Côté **gestion RH** (`/rh/plus`), ni les notifications ni les préférences n'apparaissent.
- Côté **espace personnel** (`/mon-rh/plus`), elles existent mais sont noyées : « Préférences » est en fin de *Mon profil*, « Mes notifications » est tout en bas de *Documents et suivi*, et elles disparaissent si le drapeau `notificationsEnabled` est coupé.

### Existant à réutiliser
- `/mon-rh/notifications` : liste des notifications RH (drapeau `notificationsEnabled`). Le compteur de non-lus vient de `GET /api/redaction/rh/mon-espace/notifications` (`readAt` vide).
- `/mon-rh/parametres` (`MySettings`) : changement de mot de passe et réglage des alertes push (`ProfilePushSettings`).
- `/profil` : contient aussi `ProfilePushSettings` pour les comptes de la rédaction.
- `ThemeSettings` (`components/redaction/theme-settings.tsx`) : choix Clair / Sombre / Système via `next-themes`.

### Travail demandé
1. **Nouveau groupe « Notifications et préférences »**, placé juste sous la carte profil, en 2ᵉ position. Il est présent **dans les deux espaces**, avec le même style de lignes.
   - **Notifications** → `/mon-rh/notifications`, avec la description « Alertes RH et messages non lus ».
     - Une pastille rouge indique le nombre de non-lus, à droite avant le chevron (« 99+ » au-delà de 99). Pas de pastille à zéro.
     - Visible si `notificationsEnabled` et qu'une fiche RH est liée au compte.
   - **Notifications push** → réglage des alertes sur ce téléphone, avec la description « Recevoir les alertes sur cet appareil ».
     - Mène à `/mon-rh/parametres#notifications` si une fiche RH est liée, sinon à `/profil` (comptes de la rédaction).
     - Toujours visible, même quand le drapeau `notificationsEnabled` est coupé.
   - **Apparence** : choix **Clair / Sombre / Système** directement dans la ligne (sélecteur segmenté compact). Aucune page à ouvrir ; le choix est appliqué immédiatement.
   - **Préférences du compte** → mot de passe et sécurité, avec la description « Mot de passe et sécurité ».
     - Mène à `/mon-rh/parametres` si une fiche RH est liée, sinon à `/profil`.
2. **Supprimer les doublons** : retirer « Préférences » de *Mon profil* et « Mes notifications » de *Documents et suivi*.
3. **Page `/mon-rh/parametres`** : ajouter l'ancre `id="notifications"` sur la section Notifications, pour que le lien y arrive directement.
4. **Côté gestion RH** : « Paramètres RH » (entreprise, documents, accès) reste dans *Administration*, réservé aux administrateurs. Il ne remplace pas les préférences personnelles.

### Contraintes supplémentaires
- **Compteur de non-lus** : chargé côté client, en silence. En cas d'erreur, aucune pastille ; jamais de « 0 » inventé.
- **Apparence** : pas de clignotement au chargement (afficher un emplacement neutre tant que le thème n'est pas connu).
- **Lisibilité** : le sélecteur reste lisible à 320 px de large (icônes, avec les libellés si la place le permet).
- **Tests** : les tests de l'onglet « Vous » vérifient le nouveau groupe, son ordre (2ᵉ position) et l'absence de doublons.

### Critères d'acceptation (révision 2)
- [ ] Le groupe « Notifications et préférences » apparaît sous la carte profil, dans `/mon-rh/plus` **et** `/rh/plus`.
- [ ] « Notifications » affiche le bon nombre de non-lus et ouvre la liste.
- [ ] « Notifications push » arrive directement sur le réglage push.
- [ ] Le thème change instantanément depuis la ligne « Apparence ».
- [ ] « Préférences du compte » ouvre le changement de mot de passe.
- [ ] Plus aucun doublon de ces options ailleurs dans la page.

## Révision 3 — en-tête par écran avec flèche retour, et page « Préférences » en groupes (à valider)

### Constat du demandeur
- Sur mobile, quand on ouvre un écran RH (ex. Documents), il est difficile de revenir en arrière : il n'y a pas de flèche retour.
- L'en-tête mobile est statique partout (« ESPACE RH » + nom du compte). Le titre de l'écran n'apparaît pas.
- La page Préférences doit être organisée en groupes, comme sur la capture « Préférences » fournie :
  - **Notifications** : activer ou désactiver chaque type de notification ;
  - **Sécurité** : connexion biométrique, changer le mot de passe… ;
  - **Apparence** : Thème → choix ;
  - **Langue** : si disponible.

### Ce qu'il faut reproduire de la capture « Préférences »
- **En-tête :** flèche ← à gauche, titre de l'écran centré en gras, action facultative à droite (aide « ? »).
- **Groupes :** chaque groupe est une carte arrondie.
  - Elle a un **liseré coloré sur le bord gauche**.
  - En haut, une **tuile d'icône** suivie du nom du groupe, puis un séparateur.
- **Lignes :** petite icône grise, titre en gras, description grise (sur deux lignes si besoin).
  - À droite, soit un **interrupteur** (activé = couleur principale), soit la **valeur actuelle avec un chevron ›** (ex. Thème → « Clair », Langue → « Français »).
- **Enregistrement :** un grand bouton **« Enregistrer »** pleine largeur, fixé en bas, au-dessus de la zone gestuelle.

### Existant
- **Shell :** l'en-tête mobile se trouve dans `redaction-shell.tsx` (`redaction-mobile-header`). Seul le Chat RH a une flèche (vers `/mon-rh`).
  - La table `RH_MOBILE_TITLES` existe mais n'est pas utilisée. `rh-section-shell.tsx` a ses propres titres (`ADMIN_TITLES`, `MY_TITLES`).
- **Écrans RH :**
  - `/rh` : equipe, equipe/[id]/fiche, equipe/[id]/carte, prestations, presence, conges, remunerations, retraits, paiements-anciens, documents, medias, contrats, correspondance, contestations, rapports, audit, acces, parametres, plus ;
  - `/mon-rh` : presence, prestations, conges, fiche, carte-service, chat, remunerations, retraits, paiements-anciens, recu/[id], contrats, documents, contestations, notifications, parametres, plus.
- **Préférences actuelles :** `/mon-rh/parametres` (`MySettings`) contient le changement de mot de passe, le réglage push global (`ProfilePushSettings`) et trois raccourcis.
- **Notifications RH :** les types existent (`RhNotificationType` pour les collaborateurs, `RhManagerEventType` pour les gestionnaires). Les envois push et e-mail partent de `lib/redaction/rh/database.ts`.
  - **Aucune préférence par type n'existe aujourd'hui** : tout est envoyé.
- **Biométrie :** **aucune prise en charge aujourd'hui.** Il n'y a ni plugin Capacitor ni WebAuthn.
- **Langues :** l'application est **uniquement en français** (pas de système de traduction).

### Travail demandé

#### A. En-tête mobile propre à chaque écran RH
1. Sur mobile, dans `/rh/*` et `/mon-rh/*`, l'en-tête affiche :
   - une **flèche ←** à gauche (zone tactile d'au moins 44 px, `aria-label="Retour"`) ;
   - le **titre de l'écran centré** (ex. « Documents », « Mes congés », « Préférences ») ;
   - à droite, les actions utiles et compactes (cloche des notifications).
   - Le libellé statique « ESPACE RH + nom » disparaît de ces écrans.
2. **Une seule table de titres**, partagée par le shell mobile et le menu latéral ordinateur, avec gestion des routes dynamiques :
   - `/rh/equipe/[id]/fiche` → « Fiche collaborateur » ;
   - `/rh/equipe/[id]/carte` → « Carte de service » ;
   - `/mon-rh/recu/[id]` → « Reçu de paiement ».
   - Titre par défaut : celui de la rubrique parente.
3. **Comportement de la flèche :**
   - s'il y a une page précédente dans l'application, elle revient en arrière (historique) ;
   - sinon (lien ouvert depuis une notification, page rechargée), elle va à la **page parente logique** :
     - fiche ou carte → Collaborateurs ;
     - reçu → Mes rémunérations ;
     - rubrique → accueil de l'espace (`/mon-rh` ou `/rh`) ;
     - Préférences → « Vous ».
   - Le **bouton retour du téléphone** joue exactement le même rôle que la flèche (voir A bis).
4. **Où la flèche apparaît :**
   - Pas de flèche sur l'**accueil** de chaque espace (`/mon-rh`, qui garde son en-tête actuel, et `/rh`).
   - Les onglets de la barre basse (Présence, Prestations, Paiement, Vous) **ont la flèche** : elle ramène à l'accueil de l'espace.
5. **Chat RH :** il garde son en-tête vert actuel, avec sa flèche.

#### A bis. Bouton retour du téléphone = flèche retour (exigence du demandeur)
**Règle :** appuyer sur le bouton retour du téléphone (ou faire le geste retour Android) donne **toujours le même résultat** que toucher la flèche ← de l'écran.

**Existant :** l'application Android de la rédaction (`apps/reader-android`, `MainActivity.java`, `onKeyDown`) fait `webView.goBack()` s'il y a un historique, sinon elle **ferme l'application**. Deux défauts en découlent :
- un écran ouvert depuis une notification ou un lien direct n'a pas d'historique : le bouton retour **ferme l'application** au lieu d'aller à la page parente ;
- un panneau ou une fenêtre ouverte (ex. choix du thème, formulaire) n'est pas fermé par le bouton retour : c'est l'écran entier qui change.

**Comportement attendu, dans cet ordre :**
1. Si un **panneau, une fenêtre ou un menu** est ouvert (choix du thème ou de la langue, formulaire, menu du compte), le bouton retour **le ferme** et reste sur l'écran, comme la croix ou un toucher à l'extérieur.
2. S'il y a des **changements non enregistrés** (Préférences, formulaires), la même confirmation que pour la flèche s'affiche.
3. Sinon, on revient à l'**écran précédent** ; s'il n'y en a pas (ouverture depuis une notification, page rechargée), on va à la **page parente**, exactement comme la flèche.
4. Sur l'**accueil d'un espace** (`/mon-rh`, `/rh`), le comportement actuel est conservé : le bouton retour sort de l'application.

**Mise en œuvre demandée, en deux niveaux :**
- **Niveau 1, côté web**, sans nouvel APK :
  - quand un écran RH s'ouvre sans écran précédent dans l'application, la page parente est **insérée dans l'historique** juste avant l'écran courant. Le `goBack()` natif actuel et la flèche aboutissent alors au même endroit ;
  - chaque panneau ouvert ajoute une **entrée d'historique** ; le retour la consomme et ferme le panneau ;
  - la flèche et le bouton retour utilisent **la même fonction** de retour.
- **Niveau 2, natif**, avec une nouvelle version de l'APK : `MainActivity` demande d'abord à la page si elle gère le retour (`window.__wabHandleBack()` via `evaluateJavascript`). Si la page répond « non géré », on garde `goBack()` puis la sortie de l'application. Cela fiabilise le comportement (gestes Android 13+ compris) et prépare la biométrie, qui demande aussi un nouvel APK.

**Tests :**
- fonction de retour unique (panneau, puis confirmation, puis historique, puis parent) ;
- insertion de la page parente dans l'historique ;
- présence du point d'entrée `window.__wabHandleBack` ;
- non-régression du Chat RH (qui gère déjà son propre retour entre la liste et une conversation).

#### A ter. Barre basse affichée seulement là où elle sert (exigence du demandeur)
**Règle :** la barre basse flottante **est masquée sur tous les écrans qui ont la flèche retour, sauf « Vous »**.
- **Barre visible :**
  - l'accueil de chaque espace (`/mon-rh`, `/rh`), qui n'a pas de flèche ;
  - la page **« Vous »** (`/mon-rh/plus`, `/rh/plus`), qui a la flèche **et** la barre ;
  - selon le point à trancher n° 6, les autres destinations de la barre (Présence, Prestations, Paiement, Équipe).
- **Barre masquée :** tous les autres écrans RH, par exemple Documents, Mes congés, Fiche, Préférences, Notifications, Contrats, Reçu ou Fiche collaborateur. Ils s'affichent en plein écran, avec leur en-tête (titre et flèche).
- **Chat RH :** déjà sans barre, inchangé.

**Conséquences à gérer :**
- Quand la barre est masquée :
  - la marge basse du contenu redevient minimale (zone gestuelle seulement) ;
  - les boutons flottants (bulle du Chat RH, paramètres) redescendent près du bas, avec `safe-area`.
- Le bouton « Enregistrer » des Préférences est fixé en bas sans chevaucher de barre.
- La règle (« barre visible ? ») est calculée **à un seul endroit**, à partir de la même table que les titres et les parents. Cela évite toute incohérence entre la flèche et la barre.
- Les tests existants qui vérifient le masquage de la barre dans le Chat RH restent valides.
- **Nouveaux tests :** barre visible sur l'accueil et sur « Vous », masquée sur Documents, Préférences et Fiche collaborateur.

#### B. Page « Préférences » (`/mon-rh/parametres`) en groupes, au style de la capture
1. **Notifications :** un interrupteur par catégorie.
   - Pour tous les collaborateurs :
     - Congés et absences (`absence*`) ;
     - Prestations (`prestation*`) ;
     - Paiements et rémunérations (`remuneration`, `retrait`, `historical`) ;
     - Documents et carte de service (`document_available`, `service_card`) ;
     - Présence et corrections (`attendance_correction*`) ;
     - Contestations (`dispute*`) ;
     - Messages du Chat RH.
   - Pour les gestionnaires RH seulement : **Nouvelles demandes à traiter** (`RhManagerEventType`).
   - En tête du groupe, une ligne **« Notifications sur cet appareil »** rappelle l'état de l'autorisation push et permet de l'activer (réutilise `ProfilePushSettings`).
   - **Règle importante :** couper une catégorie arrête **le push et l'e-mail** de cette catégorie. La notification reste **toujours visible dans « Mes notifications »**, car les événements RH officiels restent traçables.
2. **Sécurité :**
   - **Changer le mot de passe** → ouvre le formulaire actuel dans un panneau.
   - **Connexion biométrique** (empreinte / Face ID) → affichée **seulement dans l'application Android** quand l'appareil la prend en charge ; ailleurs, la ligne est absente (voir les points à trancher).
   - **Protéger paiements et documents** (biométrie demandée avant d'ouvrir rémunérations, retraits, reçus et documents) → mêmes conditions que la connexion biométrique.
3. **Apparence :** ligne **Thème** avec la valeur actuelle (« Clair », « Sombre » ou « Système ») et un chevron. Elle ouvre un petit panneau à trois choix, appliqués immédiatement sur l'appareil.
4. **Langue :** ligne **Langue → « Français »**. Elle ouvre un panneau qui ne liste que les langues réellement disponibles (aujourd'hui, uniquement Français) : on n'affiche aucune langue factice.
5. **Bouton « Enregistrer »** fixé en bas, actif seulement s'il y a des changements.
   - Il enregistre les interrupteurs Notifications et Sécurité.
   - Le thème, réglage de l'appareil, s'applique tout de suite.
   - Un message confirme l'enregistrement.
   - Si l'on quitte avec des changements non enregistrés, une confirmation est demandée.
6. Les trois raccourcis actuels (Ma fiche, moyens de retrait, documents) quittent cette page : ils sont déjà dans « Vous ».

#### C. Données et serveur
- **Nouvelle table** `redaction_rh.notification_preferences` (compte, catégorie, activé, date de mise à jour), avec un script SQL dans `docs/sql/`, à appliquer manuellement comme les autres migrations.
  - **Une catégorie absente de la table = activée**, ce qui garde le comportement actuel.
- **API** `GET` / `PUT /api/redaction/rh/mon-espace/preferences` (catégories validées côté serveur, journal d'audit).
- **Envoi des notifications** (`database.ts`) : avant chaque push ou e-mail RH, vérifier la préférence de la catégorie. L'enregistrement dans « Mes notifications » ne change pas.
- La page « Vous » (groupe « Notifications et préférences ») renvoie vers cette page Préférences, sur les bons groupes.

### Contraintes
- **Rien de faux :** pas de biométrie simulée ni de langue factice. Une option non disponible n'est pas affichée comme active.
- **Thèmes :** clair et sombre. Le liseré et les interrupteurs utilisent la couleur principale de l'application.
- **Tailles :** lisible de 320 px à 430 px de large. Zones tactiles d'au moins 44 px. Interrupteurs accessibles (`role="switch"`, `aria-checked`).
- **Ordinateur :** le menu latéral et l'en-tête ordinateur ne changent pas, sauf l'utilisation de la table de titres commune.
- **Tests :** ne pas casser les tests existants du shell (chat mobile, IA mobile, retour vers l'espace RH). Ajouter des tests pour les titres et les parents, pour les préférences par défaut (absence = activée) et pour le filtre d'envoi.

### Critères d'acceptation (révision 3)
- [ ] Chaque écran RH mobile affiche son propre titre et une flèche ← qui ramène à l'écran précédent ou au parent.
- [ ] L'accueil de chaque espace n'a pas de flèche. Le Chat RH garde son en-tête.
- [ ] La barre basse n'apparaît que sur l'accueil de chaque espace et sur « Vous » (et sur les autres onglets selon le point n° 6). Elle est masquée sur tous les autres écrans à flèche, et rien ne reste décalé pour elle.
- [ ] Le bouton retour du téléphone fait **exactement** comme la flèche : il ferme d'abord un panneau ouvert, sinon il revient à l'écran précédent ou au parent. Il ne ferme plus l'application depuis un écran ouvert par notification.
- [ ] La page Préférences présente les groupes Notifications, Sécurité, Apparence et Langue au style de la capture, avec le bouton « Enregistrer ».
- [ ] Couper une catégorie stoppe le push et l'e-mail correspondants, sans retirer la notification de « Mes notifications ».
- [ ] La biométrie et les autres langues n'apparaissent que si elles sont réellement disponibles.
- [ ] Le typage passe et tous les tests RH concernés sont au vert.

### Points à trancher par le demandeur (proposition par défaut entre parenthèses)
1. **Couleur de l'en-tête :** bande de la couleur principale avec texte blanc, comme la capture, ou fond clair actuel ? (*proposition : couleur principale, texte blanc*)
2. **Biométrie :** elle demande un plugin natif et une **nouvelle version de l'APK Android**. Options :
   - (a) l'ajouter maintenant ;
   - (b) prévoir les lignes et la structure, et activer la biométrie dans une étape séparée.

   (*proposition : b*)
3. **Langue :** afficher la ligne avec seulement « Français », ou la masquer tant qu'il n'y a qu'une langue ? (*proposition : l'afficher, comme la capture*)
4. **Bouton d'aide « ? »** à droite de l'en-tête : à prévoir, ou non ? (*proposition : non, garder la cloche*)
5. **Bouton retour du téléphone :** niveau 1 seul (côté web, effet immédiat sans nouvel APK), ou niveaux 1 + 2 (avec la nouvelle version de l'APK) ? (*proposition : niveau 1 maintenant, niveau 2 dans la même nouvelle version de l'APK que la biométrie*)
6. **Onglets Présence, Prestations, Paiement (et Équipe côté gestion) :**
   - (a) appliquer la règle à la lettre : ces écrans ont la flèche et **pas de barre** ; la barre ne se voit que sur l'accueil et sur « Vous » ;
   - (b) les traiter comme « Vous » : flèche **et** barre.

   (*proposition : b, pour que la barre ne disparaisse pas quand on touche un de ses propres onglets*)

---

# Révision 4 — En-têtes en dégradé, « Mon compte », salutation, mobile admin, bascule rédaction

> Statut : **proposition à valider** (aucun code modifié).

## Demande (reformulée)
1. La barre de titre des écrans RH (mobile) reprend le **dégradé rouge → bleu** déjà utilisé sur l’accueil RH.
2. L’écran « Vous » s’appelle **« Mon compte »** et **n’a pas de flèche retour**.
3. Accueil RH collaborateur : **3 photos de profil** visibles (menu profil en haut, grande carte, onglet « Vous » de la barre). On **retire la grande photo** et on la remplace par une **salutation selon l’heure** : « Bonjour Thomas », « Bon après-midi Thomas », « Bonsoir Thomas ».
4. Le mobile **admin (Gestion RH)** est en retard sur le mobile collaborateur : l’aligner.
5. Ajouter dans « Mon compte » (collaborateur) une **bascule vers la Rédaction**.

## Constat dans le code
- Dégradé de l’accueil : `bg-gradient-to-br from-[#c41e3a] via-[#9e172e] to-[#1d3557]` (`my-rh-dashboard.tsx`). La barre de titre des autres écrans (`rh-mobile-header.tsx`) est un aplat `bg-primary`.
- « Vous » : titre `Vous` dans `rh-screens.ts` (`/mon-rh/plus`, `/rh/plus`), avec flèche (car ce n’est pas l’accueil).
- Accueil collaborateur : avatar 64 px dans la carte (`my-rh-dashboard.tsx`), + avatar du menu profil dans le bandeau, + avatar de l’onglet « Vous ».
- Accueil admin (`rh-dashboard.tsx`) sur mobile : en-tête blanc générique « Espace RH / nom », puis une grille de 4 KPI, deux cartes (Soldes, Retraits à traiter) et des « Accès rapides » en grosses tuiles. Pas de bandeau, pas de carte d’accueil, pas de masquage des soldes, pas de grille d’icônes comme côté collaborateur.
- « Mon compte » collaborateur : seulement « Profil rédaction » (`/profil`) ; **aucun lien vers la Rédaction** ni vers la Gestion RH (alors que l’admin a « Retour à la rédaction » et « Mon espace RH »).

## Proposition

### A. Barre de titre en dégradé (tous les écrans RH avec titre)
- `RhMobileHeader` : `bg-primary` → `bg-gradient-to-r from-[#c41e3a] via-[#9e172e] to-[#1d3557]`, texte blanc (inchangé). Constante partagée `RH_BRAND_GRADIENT` réutilisée par l’accueil collaborateur et l’accueil admin pour ne pas dupliquer les couleurs.
- Le Chat RH garde son en-tête vert (style messagerie) — inchangé.

### B. « Mon compte » sans flèche
- `/mon-rh/plus` et `/rh/plus` : titre **« Mon compte »** (aussi dans le menu latéral ordinateur et l’onglet de la barre reste « Vous »).
- Nouvelle propriété `showBack: false` pour ces deux écrans : en-tête dégradé avec le titre centré, cloche à droite, **pas de flèche** ; la barre basse reste visible.
- Bouton retour du téléphone sur « Mon compte » : écran précédent s’il existe, sinon l’accueil de l’espace (comportement d’un onglet de la barre).

### C. Accueil collaborateur : salutation au lieu de la grande photo
- La carte garde le nom complet, poste · équipe et « Gérer mon profil », mais **sans avatar**. En tête de carte (ou dans le bandeau) : **« Bonjour Thomas 👋 »** en grand.
- Règle selon l’heure **de l’appareil** : 5 h – 11 h 59 → « Bonjour » ; 12 h – 17 h 59 → « Bon après-midi » ; 18 h – 4 h 59 → « Bonsoir ». Prénom de la fiche RH.
- Calcul côté appareil après affichage (pas de décalage serveur/fuseau) ; mise à jour si l’application reste ouverte au changement de tranche.
- Les deux autres photos (menu profil du bandeau, onglet « Vous ») restent.

### D. Mobile admin aligné sur le collaborateur (ordinateur inchangé)
**Phase 1 (cette révision)** :
1. **Accueil `/rh`** sur mobile, même construction que l’accueil collaborateur :
   - bandeau en dégradé « WAB Infos · Gestion RH » avec thème, cloche, menu profil (l’en-tête blanc générique disparaît sur cet écran) ;
   - carte d’accueil superposée : salutation selon l’heure + badge de rôle (Administrateur / Gestionnaire RH…), sans grande photo ;
   - compteurs « À traiter » cliquables : Absences · Retraits · Contestations (chacun mène à son écran) + « Collaborateurs actifs » ;
   - deux boutons principaux : « Valider les présences » et « Traiter les retraits » (selon les droits) ;
   - « Soldes disponibles » avec le bouton œil Masquer / Afficher comme côté collaborateur ;
   - « Actions rapides » en grille d’icônes 4 colonnes (mêmes rubriques et mêmes droits qu’aujourd’hui) ;
   - « Retraits à traiter » : liste en cartes (5 derniers), lien « Tout afficher ».
2. **« Mon compte » admin** : même rendu que le collaborateur (déjà commun), + groupe « Changer d’espace » (point E).
3. **Collaborateurs (`/rh/equipe`)** : liste en cartes mobiles (photo/initiales, nom, poste · équipe, état du compte) avec recherche en haut — si la liste actuelle n’est pas déjà adaptée, sans changer les données affichées ni les droits.

**Phase 2 (révision suivante, sur votre accord)** : Présence, Retraits, Congés, Prestations admin (tableaux → cartes, filtres en puces, actions en bas d’écran).

Règles inchangées : aucun montant inventé, « Non établi » quand il n’y a pas de donnée (jamais 0), mêmes droits et drapeaux qu’aujourd’hui, aucune action automatique.

### E. Bascule d’espace dans « Mon compte »
- Nouveau groupe en tête (sous la carte profil), dans les **deux** « Mon compte » : **« Changer d’espace »** avec seulement les espaces autorisés :
  - **Rédaction** (`/`) — « Articles, commentaires et statistiques » — masqué pour les comptes RH uniquement ;
  - **Mon espace RH** (`/mon-rh`) — si une fiche RH est liée ;
  - **Gestion RH** (`/rh`) — si l’utilisateur a des droits de gestion RH.
- L’espace courant n’apparaît pas (ou marqué « Vous êtes ici »).
- Côté admin, la ligne existante « Retour à la rédaction » et « Mon espace RH » passent dans ce groupe (pas de doublon).

## Tests prévus
- Titres « Mon compte », `showBack` faux pour les deux écrans, barre visible.
- Fonction pure `greetingFor(heure)` : 4 h 59 → Bonsoir, 5 h → Bonjour, 12 h → Bon après-midi, 18 h → Bonsoir.
- Groupe « Changer d’espace » : visibilité selon `rhOnly`, fiche liée, droits ; pas de doublon admin.
- En-tête : classe du dégradé partagée ; plus d’avatar dans la carte d’accueil.
- Accueil admin : compteurs liés aux bons écrans, « Non établi » conservé.

## Points à valider
1. Salutation : **dans la carte** (sous le bandeau) ou **dans le bandeau** en blanc ? (proposition : dans la carte, plus lisible).
2. Tranches horaires : 5 h / 12 h / 18 h, OK ?
3. Admin : **phase 1** (accueil + Mon compte + Collaborateurs) maintenant, phase 2 ensuite — OK ?
4. « Changer d’espace » : groupe en tête de « Mon compte » dans les deux espaces — OK ?

## Décisions (validées)
1. Salutation **sous le bandeau**, dans la carte d’accueil.
2. Tranches 5 h / 12 h / 18 h : oui.
3. Admin : phase 1 maintenant, phase 2 ensuite : oui.
4. « Changer d’espace » en tête de « Mon compte », dans les deux espaces : oui.
5. **Ajout** : le **Chat RH** prend aussi la charte graphique (dégradé rouge → bleu, rouge `#c41e3a`, bleu `#1d3557`) à la place du vert messagerie, **y compris le bouton/icône flottant du chat**.

---

# Révision 5 — Phase 2 du mobile admin : Présence, Retraits, Congés, Prestations

> Statut : **proposition à valider** (aucun code modifié).

## Demande
Aligner sur le mobile collaborateur les quatre écrans admin restants : **Présence**, **Retraits**, **Congés**, **Prestations** (cartes au lieu de tableaux, filtres en pastilles, actions en bas d’écran). Ordinateur : inchangé.

## Constat dans le code
| Écran | Composant | État mobile actuel |
|---|---|---|
| Congés `/rh/conges` | `absences.tsx` | Il faut **choisir un collaborateur** dans une liste avant de voir quoi que ce soit ; décisions = liens texte « Approuver / Refuser / Annuler » ; formulaire d’ajout long en bas de page. |
| Prestations `/rh/prestations` | `submission-review.tsx`, `activities.tsx`, `youtube-performance-admin.tsx` | **3 sections empilées** (YouTube, déclarations, relevés) → page très longue ; déclarations et relevés aussi **par collaborateur** uniquement. |
| Retraits `/rh/retraits` | `withdrawal-review.tsx` (589 lignes) | Choix du collaborateur obligatoire ; filtre « À traiter / Payés / Tous » en liste déroulante ; décision de paiement (date, référence, reçu) déjà complète. |
| Présence `/rh/presence` | `attendance-review.tsx` | **Déjà en cartes sur mobile** (tableau seulement sur ordinateur) ; filtre des corrections en liste déroulante ; « Correction directe » en panneau. |

Le principal frein mobile n’est pas visuel : **on ne voit pas ce qui attend une décision sans ouvrir chaque collaborateur un par un**. Les API actuelles exigent un `collaboratorId` (sauf contestations : `listOpenDisputes` liste déjà toute l’équipe).

## Proposition

### 1. Composants communs (réutilisés par les 4 écrans)
- `RhFilterChips` : pastilles horizontales défilantes (remplacent les listes déroulantes de filtre), avec compteur.
- `RhQueueCard` : carte de demande — photo/initiales, nom, type, dates ou montant, statut en pastille colorée, chevron.
- `RhDecisionSheet` : panneau bas (le `RhFormModal` existant) : détail de la demande, champ **motif**, boutons **Approuver** / **Refuser** (grands, en bas). Le bouton retour du téléphone le ferme (déjà géré).
- `RhStickyAction` : bouton principal fixé en bas sur mobile (« + Enregistrer une demande », « Correction directe », « Déclarer pour un collaborateur »), qui ouvre le formulaire dans un panneau au lieu d’un long formulaire en bas de page.
- Onglets segmentés `RhSegmentedTabs` sur mobile : **« À traiter »** (par défaut) | **« Par collaborateur »** (la vue actuelle, inchangée).

### 2. Files « À traiter » pour toute l’équipe (lecture seule, nouvelles requêtes)
Sur le modèle de `listOpenDisputes` (dossiers non archivés, plus anciennes d’abord, 100 max) :
- `listPendingAbsences()` → `GET /api/redaction/rh/absences?file=a-traiter` — droit `hr_manage` (identique à aujourd’hui).
- `listPendingSubmissions()` → `GET /api/redaction/rh/declarations?file=a-traiter` — droit `hr_manage`.
- `listWithdrawalsToProcess()` → `GET /api/redaction/rh/retraits?file=a-traiter` — droit `finance_read` ; coordonnées de paiement **seulement** avec `finance_manage` (même règle que `adminWithdrawalView`).
- Les décisions passent par les **mêmes routes PATCH qu’aujourd’hui** : mêmes contrôles, même journal d’audit, mêmes notifications. Rien n’est validé automatiquement.
- Bonus : l’accueil Gestion RH utilise ces requêtes pour ses compteurs au lieu d’une boucle par collaborateur (plus rapide, mêmes chiffres).

### 3. Écran par écran (mobile)
- **Congés** : onglet « À traiter » = demandes en attente de toute l’équipe en cartes → toucher ouvre le panneau de décision (motif obligatoire pour refuser, comme aujourd’hui ; « Annuler la demande » reste disponible pour une demande approuvée). Onglet « Par collaborateur » = vue actuelle avec cartes et pastilles de statut. « + Enregistrer une demande » en bas → panneau.
- **Prestations** : 3 onglets mobiles **« À valider »** (déclarations en attente de toute l’équipe, décision en panneau, lien vidéo YouTube conservé) | **« Relevés »** (relevés journaliers par collaborateur, en cartes) | **« YouTube »** (si le module est actif). « Déclarer pour un collaborateur » en bas → panneau. Ordinateur : sections empilées comme aujourd’hui.
- **Retraits** : onglet « À traiter » = retraits en attente / approuvés de toute l’équipe (nom, montant, devise, canal, statut) ; toucher **ouvre le dossier du collaborateur** dans la vue actuelle, déjà positionné sur la demande — la décision et le paiement (date, référence, reçu) restent dans l’écran existant, déjà complet et contrôlé. Filtre « À traiter / Payés / Tous » en pastilles. Montants masquables avec l’œil (comme l’accueil).
- **Présence** : garder les cartes existantes ; filtre des corrections en pastilles (En attente · Approuvées · Refusées · Toutes) avec compteurs ; les 4 indicateurs du mois deviennent cliquables (filtrent la liste) ; « Correction directe » en bouton fixé en bas.

### 4. Petits correctifs liés
- La cloche de gestion renvoie aujourd’hui vers `/rh#leave`, `/rh#activity`, `/rh#withdrawals`, `/rh#access` (ancres qui n’existent plus) → renvoyer vers l’onglet « À traiter » de l’écran concerné (`/rh/conges`, `/rh/prestations`, `/rh/retraits`, `/rh/contestations`).
- Les compteurs « À traiter » de l’accueil ouvrent directement l’onglet « À traiter ».

## Règles conservées
Aucune décision automatique ; validation humaine ; motif obligatoire pour un refus là où il l’est déjà ; droits inchangés ; audit inchangé ; aucune donnée inventée ; une donnée absente n’est jamais affichée comme 0.

## Tests prévus
- Requêtes de file : dossiers archivés exclus, tri, limite, droits (`hr_manage` / `finance_read`), coordonnées masquées sans `finance_manage`.
- Validation du paramètre `file` (toute autre valeur → comportement actuel avec `collaboratorId`).
- Pastilles et onglets : « À traiter » par défaut sur mobile, vue ordinateur inchangée.
- Panneau de décision : refus impossible sans motif, mêmes routes PATCH.
- Liens de la cloche corrigés.

## Découpage proposé
- **5a** : composants communs + files « À traiter » + **Congés** et **Prestations**.
- **5b** : **Retraits** et **Présence** + correctifs de la cloche et des compteurs.

## Points à valider
1. Onglets mobiles « À traiter » (par défaut) | « Par collaborateur » : OK ?
2. Retraits : la décision et le paiement restent dans la vue existante (la carte ouvre le dossier) plutôt que dans un nouveau panneau — OK ?
3. Prestations en 3 onglets sur mobile (« À valider » | « Relevés » | « YouTube ») : OK ?
4. Découpage 5a puis 5b, ou tout en une fois ?

## Décisions (validées — « oui »)
1. Onglets mobiles « À traiter » (par défaut) | « Par collaborateur » : oui.
2. Retraits : la carte ouvre le dossier existant (décision et paiement inchangés) : oui.
3. Prestations en 3 onglets mobiles « À valider » | « Relevés » | « YouTube » : oui.
4. Découpage : **5a** (communs + files + Congés + Prestations) puis **5b** (Retraits + Présence + correctifs).

## Révision 5b — livrée

- **Retraits** : onglets mobiles « À traiter » | « Par collaborateur ». La file de toute l’équipe est lue via `GET /api/redaction/rh/retraits?file=a-traiter`, avec le même droit `finance_read` et le même drapeau ; elle ne contient aucune coordonnée de paiement. Une carte ouvre le dossier existant, défile jusqu’à la demande et la met en surbrillance. Décision, paiement et reçu ne changent pas. Les montants peuvent être masqués (bouton œil).
- **Présence** : filtres des corrections sous forme de pastilles sur mobile. Les indicateurs « Sorties manquantes » et « Après 07:00 » filtrent la liste (affichage seulement, aucune sanction). « Correction directe » est fixé au-dessus de la barre basse ; pas de bouton flottant sur cet écran.
- **Cloche de gestion** : chaque alerte ouvre son écran (`/rh/prestations`, `/rh/conges`, `/rh/retraits`, `/rh/contestations`) au lieu des anciennes ancres `/rh#…`.
- **Accueil** : compteurs exacts par requête d’équipe (`countRhQueues`) et retraits à traiter via `listWithdrawalsToProcess`. Si la lecture échoue, on affiche « — », jamais 0.
- Ordinateur, droits et journal d’audit inchangés.

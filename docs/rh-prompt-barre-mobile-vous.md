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

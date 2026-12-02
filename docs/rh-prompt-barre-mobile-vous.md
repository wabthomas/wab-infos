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

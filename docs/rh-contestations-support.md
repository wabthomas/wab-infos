# Contestations RH — Architecture Support Chat (style Hostinger / PlanetHoster)

Documentation technique et UI/UX du module **Contestations** (`/mon-rh/contestations` côté collaborateur et `/rh/contestations` côté gestion RH).

---

## 1. Résolution du blocage d’envoi des messages

### Cause identifiée
1. **Validation trop stricte sur les retours à la ligne (`disputeText`)** :  
   Dans `apps/redaction/src/lib/redaction/rh/disputes.ts`, l’expression régulière `/[\u0000-\u001f\u007f]/` rejetait les caractères `\n` (`\u000a`), `\r` (`\u000d`) et `\t` (`\u0009`). Dès qu’un utilisateur saisissait un message sur plusieurs lignes dans la zone de texte, la validation côté client **et** côté API renvoyait systématiquement `400 Vérifiez le sujet et le message`.
2. **Sensibilité transactionnelle aux migrations de notifications** :  
   Dans `createMyDispute()`, l’insertion dans `redaction_rh.notifications` (`dispute_created`) s’exécutait dans la transaction principale sans `SAVEPOINT`. Si la contrainte `notifications_event_type_check` d’une base n’était pas encore alignée, toute la création du dossier était annulée (`503`).
3. **Comparaison stricte de casse sur `account_email`** :  
   Les jointures `account_links` comparent désormais `lower(l.account_email) = lower($2)` pour éviter tout refus en cas de majuscules enregistrées côté liaison.
4. **Génération d’UUID côté client en contexte non HTTPS** :  
   `safeUuid()` utilise `crypto.randomUUID()` avec repli sur `crypto.getRandomValues()` afin d’éviter toute erreur sur les environnements locaux HTTP.

### Correctif appliqué
- `disputeText()` normalise `\r\n` / `\r` en `\n`, trimme le contenu, utilise désormais une limite par défaut de `5000` caractères (configurable par l’administrateur jusqu’à `50 000`) et n’interdit plus que les caractères de contrôle dangereux (`[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]`).
- Les insertions de notifications dans `disputes-db.ts` utilisent un `SAVEPOINT` PostgreSQL pour ne jamais bloquer l’ouverture ou la réponse à un dossier.

---

## 2. Expérience UI/UX « Support Chat » (Hostinger / PlanetHoster)

### 2.1 Architecture à deux colonnes & vue mobile dédiée
- **Bureau (`md+`)** : disposition maître-détail (`grid-cols-[20.5rem_minmax(0,1fr)]`) inspirée des centres de support Hostinger et PlanetHoster :
  - **Colonne gauche** : liste des dossiers avec bouton **Nouveau**, barre de recherche (par n° de dossier `DOS-YYYY-NNNN`, sujet, message ou collaborateur) et onglets segmentés **`Ouverts` / `Fermés` / `Tous`**.
  - **Colonne droite** : fil chronologique du dossier actif (avec bannière d’ouverture, bulles distinctes Collaborateur / Service RH, statut d’envoi e-mail, bannière de clôture) ou assistant d’ouverture d’un nouveau dossier.
- **Mobile (`< md`)** : bascule fluide entre la liste des dossiers et le fil de discussion (`mobileView: 'list' | 'thread'`), avec bouton retour `←` dans l’en-tête du dossier.
- **Bouton flottant Chat RH masqué sur cet écran** (`RH_NO_FAB_SCREENS` dans `rh-screens.ts`) pour ne jamais recouvrir le bouton circulaire **Envoyer** sur mobile.

### 2.2 Titres en casse normale
Tous les titres et en-têtes de section dans `disputes.tsx` conservent une casse naturelle sans transformation `uppercase` (`Mes dossiers`, `Nouvelle contestation`, `Dossiers à traiter`, `Service RH`).

### 2.3 Liste de choix de sujets avec masquage dynamique
Dans `SubjectPicker` (`disputes.tsx`) :
1. À l’ouverture d’un nouveau dossier, les **4 sujets** (`Rémunération`, `Prestation`, `Rapport d’activité`, `Autre`) sont présentés dans une liste de choix descriptive (`role="radiogroup"`).
2. Dès qu’un sujet est sélectionné, **les autres choix sont masqués** pour laisser place à la zone de conversation.
3. Un bloc compact affiche le sujet retenu accompagné du bouton **`Changer de sujet`**, permettant de réafficher la liste à tout moment avant l’envoi.

### 2.4 Champ de saisie emprunté au Chat RH et élévation au-dessus du clavier mobile
- **Composant `SupportComposer`** :
  - Conteneur pilule `rounded-[1.4rem]` identique à `chat.tsx`, `<textarea rows={1}>` auto-extensible jusqu’à `144px` (`max-h-36`), compteur de caractères intégré dynamique (`N/{maxChars}`, `5000` par défaut), bouton d’envoi circulaire avec dégradé charte RH (`#c41e3a → #1d3557`).
  - Raccourcis : `Entrée` envoie sur ordinateur (`min-width: 768px`), `Maj + Entrée` et le clavier mobile conservent le retour à la ligne.
- **Gestion du clavier actif sur mobile (`useSupportChatHeight`)** :
  - Utilise `useEditorKeyboardInset()` (`__wabImeBottom` / `--wab-ime-bottom` sur APK Android edge-to-edge + `navigator.virtualKeyboard`) combiné à `window.visualViewport`.
  - Calcule `viewportBottom = Math.min(visualBottom, keyboardBottom)` afin que la hauteur du conteneur se réduise exactement au-dessus du clavier actif sans jamais passer dessous ni provoquer de double décalage.

---

## 3. Numéro de dossier, échanges multiples, clôture et e-mails

### 3.1 Numérotation des dossiers (`DOS-YYYY-NNNN`)
- Séquence PostgreSQL `redaction_rh.dispute_number_seq` générant un identifiant unique lisible (`DOS-2026-0001`, `DOS-2026-0002`, etc.).
- Les dossiers existants avant la migration reçoivent automatiquement un numéro rétroactif chronologique.
- Si une base n’a pas encore exécuté la migration `rh-contestations-support.sql`, un identifiant déterministe de repli (`DOS-YYYY-XXXXXX`) est affiché sans erreur.

### 3.2 Échanges multiples et clôture d’un dossier ouvert
- **Table `redaction_rh.dispute_messages`** : stocke chaque message du fil (`sender_role`: `'collaborator' | 'rh'`, `sender_email`, `body`, `emailed_at`, `created_at`).
- Tant que le statut est `'open'`, le collaborateur et le service RH peuvent échanger plusieurs messages successifs (`action: 'reply'`).
- **Fermeture du dossier (`action: 'close'`)** : disponible pour le collaborateur **et** pour l’administrateur RH depuis l’en-tête du dossier. Le dossier passe à `status = 'closed'`, enregistre `resolved_at`, `closed_at` et `closed_by`, et verrouille le compositeur tout en conservant l’historique en lecture seule.
- **Compatibilité descendante** : les appels historiques `PATCH` sans `action` (`answerDispute`) et `action: 'cancel'` restent pleinement pris en charge.

### 3.3 Envoi automatique par e-mail à chaque message répondu
- À chaque réponse du service RH (`replyDisputeAsRh`, `closeDisputeAsRh`, `answerDispute`) :
  1. Une notification in-app (`redaction_rh.notifications`) et une notification push FCM (si autorisée par les préférences) sont émises.
  2. Un e-mail HTML/texte aux couleurs de la charte RH (`sendRhNotificationEmail`) est envoyé au collaborateur avec :
     - Le **numéro du dossier** (`DOS-YYYY-NNNN`), le **sujet** et le **statut** (`Dossier ouvert` ou `Dossier fermé`),
     - Le **contenu complet du message répondu** (avec sauts de ligne conservés via `white-space:pre-line`),
     - Un bouton d’accès direct vers `/mon-rh/contestations?dossier=<id>` qui ouvre automatiquement le dossier concerné.
  3. Lorsque l’envoi SMTP/Brevo réussit, `emailed_at` est horodaté sur le message et un badge **`E-mail envoyé`** s’affiche dans la bulle correspondante.
- Côté collaborateur, l’ouverture d’un dossier ou l’envoi d’une nouvelle réponse notifie les gestionnaires RH (cloche de gestion, push et e-mail avec lien direct `/rh/contestations?dossier=<id>`).

---

## 4. Déploiement base de données & fichiers modifiés

- **Migration SQL à appliquer** :
  - [`docs/sql/rh-contestations-support.sql`](./sql/rh-contestations-support.sql) (idempotente — dossiers numérotés, fil `dispute_messages`, clôture).
  - [`docs/sql/rh-contestations-chat-transfer.sql`](./sql/rh-contestations-chat-transfer.sql) (idempotente — colonnes de traçabilité Chat RH → Contestations).
  - [`docs/sql/rh-message-limits.sql`](./sql/rh-message-limits.sql) (idempotente — passage de `disputes`, `dispute_messages` et `chat_messages` en `text` pour supporter 5 000+ caractères).

---

## 6. Limites de caractères configurables et pastilles sur les Actions rapides RH

- **Limites Contestations & Chat RH (`5 000` par défaut, configurables au-delà)** :
  - `apps/redaction/src/lib/redaction/rh/message-limits-config.ts` & `message-limits.ts` : défaut `5 000`, plage administrable `500..50 000` caractères stockée dans `redaction_rh.organization_settings` (`disputeMaxChars`, `chatMaxChars`).
  - L’administrateur règle indépendamment les limites Contestations et Chat RH dans **`/rh/parametres` → Fonctionnalités → Limites de caractères (Messages)** (avec boutons rapides `5 000`, `10 000`, `20 000`, `50 000`).
  - Les routes API et l’interface (`disputes.tsx`, `chat.tsx`, `rh-chat-inbox.tsx`) utilisent `maxChars` dynamiquement et élèvent `readBody` (`RH_MESSAGE_BODY_MAX_BYTES = 262144`) afin que les messages longs passent sans erreur.
- **Notifications sur les icônes « Actions rapides » des accueils RH** :
  - `RhQuickActionTile` affiche un badge rouge chiffré sur l’icône ainsi que le compteur entre parenthèses (ex. `Contestations (2)`) sur `/rh` (`Prestations`, `Congés`, `Retraits`, `Contestations`, `Équipe`) et `/mon-rh` (`Présences`, `Prestations`, `Anciens paiements`, `Retraits`, `Rémunérations`, `Documents`, `Carte de service`, `Contestations`, `Notifications`).

---

## 5. Transfert Chat RH → Contestations, réouverture, retour Admin et APK

### 5.1 Transfert d’un message privé Chat RH vers Contestations (`admin` uniquement)
- Depuis `/rh/chat` (`RhChatInbox`) ou `/mon-rh/chat` (`RhChat`, en conversation privée), un administrateur (`access_manage`) dispose du bouton **Transférer aux Contestations** sur les messages privés envoyés par un collaborateur.
- La modale (`forward-to-disputes-modal.tsx`) permet de :
  1. **Annexer à un dossier existant** du collaborateur (qu’il soit **ouvert** ou **fermé**).
  2. **Rouvrir un dossier fermé** (`reopen = true`) pour poursuivre l’échange, ou **rouvrir directement un dossier fermé** depuis `/rh/contestations` via le bouton **Rouvrir le dossier** (`PATCH action: 'reopen'`).
  3. **Créer un nouveau dossier** (`DOS-YYYY-NNNN`) si le collaborateur n’en a pas encore ou si le sujet est distinct.
- **Traçabilité complète** : `dispute_messages` conserve `source_chat_message_id`, `source_chat_room_id`, `forwarded_by`, `forwarded_at`, `origin_created_at` et `forward_note`, et `audit_log` journalise `dispute_forward_chat` / `dispute_reopen`.

### 5.2 Retour Chat RH côté administrateur
- Un administrateur sans fiche collaborateur personnelle (ou entré dans `/mon-rh/chat?from=rh` depuis `/rh`) est désormais renvoyé vers **`/rh` (Accueil RH)** par la flèche retour mobile, le bouton retour matériel Android et le lien d’en-tête bureau (`redaction-shell.tsx`, `rh-section-shell.tsx`, `rh-chat-fab.tsx`), au lieu d’être redirigé de `/mon-rh` vers `/profil`.

### 5.3 Suppression du Pull-to-Refresh intrusif dans l’APK Android
- Dans `MainActivity.java`, `SwipeRefreshLayout` est désactivé sur les écrans de messagerie, contestations, formulaires et éditeurs (`isPullRefreshRouteAllowed`), ainsi que dès qu’un dialogue (`[role="dialog"]`) ou un conteneur marqué `data-no-pull-refresh="true"` est affiché, et `computeCanScrollUp()` inspecte les conteneurs internes défilants (`.overflow-y-auto`, champs de saisie) afin que le défilement dans les messages ne déclenche plus de rechargement involontaire.

- **Fichiers applicatifs** :
  - `apps/redaction/src/lib/redaction/rh/disputes.ts` (validation multiligne, types `DisputeMessage`, formatage `DOS-YYYY-NNNN`)
  - `apps/redaction/src/lib/redaction/rh/disputes-db.ts` (requêtes dossiers, fil de messages, clôture, notifications & e-mails)
  - `apps/redaction/src/lib/redaction/rh/database.ts` (ré-exports compatibles)
  - `apps/redaction/src/lib/redaction/rh/email-template.ts` (conservation des sauts de ligne dans le corps d’e-mail)
  - `apps/redaction/src/lib/redaction/rh/rh-screens.ts` (masquage du FAB Chat sur `/mon-rh/contestations` et `/rh/contestations`)
  - `apps/redaction/src/app/api/redaction/rh/mon-espace/contestations/route.ts`
  - `apps/redaction/src/app/api/redaction/rh/contestations/route.ts`
  - `apps/redaction/src/components/redaction/rh/disputes.tsx`
  - `apps/redaction/src/components/redaction/rh/rh-section-shell.tsx`

# Notifications WhatsApp RH

> Six événements partent sur WhatsApp, en complément de l'application (cloche « Mes notifications ») et de l'e-mail. Audit et décisions appliquées en décembre 2026.

## 1. Ce qui part sur WhatsApp

| Événement | Modèle sans montant | Modèle avec montant | Écran ouvert par le message |
|---|---|---|---|
| Paiement (rémunération validée, paiement historique) | `wab_rh_paiement` | `wab_rh_paiement_montant` | `/mon-rh/remunerations` |
| Rapport d'activité disponible | `wab_rh_rapport_disponible` | — | `/mon-rh/notifications` |
| Retrait payé | `wab_rh_retrait_reussi` | `wab_rh_retrait_reussi_montant` | `/mon-rh/remunerations` |
| Retrait refusé | `wab_rh_retrait_echoue` | `wab_rh_retrait_echoue_montant` | `/mon-rh/remunerations` |
| Retrait annulé | `wab_rh_retrait_annule` | `wab_rh_retrait_annule_montant` | `/mon-rh/remunerations` |
| Nouveau message du Chat RH | `wab_rh_nouveau_message` | — | `/mon-rh/chat` |

Tous les modèles sont de catégorie **Utility**, en français, avec une seule variable `{{1}}` = prénom (et `{{2}}` = montant, `{{3}}` = devise pour les variantes `_montant`). Aucun motif, aucune donnée bancaire, aucune coordonnée de paiement.

## 2. Règles Meta à connaître

- Hors d'une fenêtre de 24 h ouverte par un message du collaborateur, seuls des **modèles approuvés** peuvent être envoyés. Un texte libre est refusé.
- Depuis le 1er octobre 2026, les messages sont facturés **à l'unité, dans et hors fenêtre**, y compris les modèles Utility. Pour la RDC (« Rest of Africa »), compter **0,004 USD par message livré**, plus la marge éventuelle de l'agrégateur.
- Un **consentement explicite** du destinataire est obligatoire. Sans lui, Meta peut bloquer le numéro et suspendre le compte.
- Les messages entrants du collaborateur ne sont pas facturés.

## 3. Consentement et numéro

Le numéro n'est pas dupliqué : il vient de `employee_profiles.phone`, que la fiche RH alimente déjà. Le consentement seul est stocké, avec sa date et sa version de texte (`whatsapp_consents.version`). **Augmenter `WHATSAPP_CONSENT_VERSION` invalide tous les accords existants** : ils doivent être reconfirmés, ce qui garantit qu'un changement de texte est vu par chacun.

Le collaborateur donne son accord dans **Mon espace RH → Paramètres → Notifications WhatsApp** : numéro au format international (l'indicatif est obligatoire, un numéro commençant par 0 est refusé), texte de consentement, puis six interrupteurs par événement. Il peut retirer son accord à tout moment ; les messages en file sont alors marqués `skipped` sans être envoyés.

## 4. Montants

Désactivés par défaut, à deux niveaux qui doivent **tous deux** être favorables :

1. le service RH active « Autoriser les montants » dans Paramètres RH → WhatsApp ;
2. le collaborateur accepte depuis ses préférences.

Sans ces deux accords, le message est envoyé **sans aucun chiffre**. Le montant est résolu au moment de l'envoi (jamais stocké dans la file), formaté à la française (`15 000,00 CDF`), et refusé s'il n'est pas numérique ou supérieur à deux décimales : on n'invente jamais de montant.

## 5. Préférences existantes respectées

L'envoi WhatsApp obéit aussi aux réglages déjà en place :

- une catégorie coupée (`notification_preferences`) arrête WhatsApp comme le push et l'e-mail ;
- `whatsapp_event_settings` ajoute un choix fin par événement ;
- le flag `notificationsEnabled` conditionne la file.

## 6. File d'attente et reprise

`whatsapp_outbox` garde une trace de chaque envoi (jamais le numéro en clair, seulement `243 •••••• 78`).

- L'envoi est tenté immédiatement après l'action métier.
- En cas d'échec non définitif (réseau, 5xx), la ligne reste `pending` avec un report exponentiel ; quatre tentatives au maximum.
- Un refus explicite de Meta (400, 403, 404) ou de Twilio marque `failed` sans insuivre de tentatives.
- La route `POST /api/redaction/rh/whatsapp/file` (en-tête `x-revalidation-secret`, variable `REDACTION_RH_WHATSAPP_CRON_SECRET`) traite la file restante. Un cron horaire suffit.

## 7. Fournisseur : Meta Cloud API

Meta Cloud API est le seul transport. Une seule variable permet de pointer un proxy d'entreprise : `REDACTION_WHATSAPP_GRAPH_BASE` (par défaut `https://graph.facebook.com`).

Les réglages se saisissent dans **Paramètres RH → WhatsApp** (réservés à `access_manage`) ; les variables d'environnement servent de repli : `REDACTION_WHATSAPP_ENABLED`, `REDACTION_WHATSAPP_PHONE_NUMBER_ID`, `REDACTION_WHATSAPP_BUSINESS_ACCOUNT_ID`, `REDACTION_WHATSAPP_TOKEN`, `REDACTION_WHATSAPP_GRAPH_VERSION`, `REDACTION_WHATSAPP_TEMPLATE_LANGUAGE`, `REDACTION_WHATSAPP_AMOUNTS`.

Le jeton n'est jamais renvoyé au navigateur (`tokenSet` seulement), et chaque enregistrement est journalisé (`whatsapp_settings_update`).

## 8. Mise en service

1. Appliquer `docs/sql/rh-whatsapp-notifications.sql` et `docs/sql/rh-notification-retrait-issues.sql`.
2. Créer les dix modèles listés en section 1 (catégorie Utility, langue `fr`) et attendre l'approbation de Meta.
3. Renseigner les réglages WhatsApp dans Paramètres RH.
4. Programmer l'appel à `/api/redaction/rh/whatsapp/file` avec le secret.
5. Demander aux collaborateurs concernés de donner leur accord depuis leur espace.

## 9. Comment tester

Trois niveaux, du moins risqué au plus réel.

### 9.1 Où trouver chaque valeur

| Valeur | Où | Lien direct |
|---|---|---|
| Jeton temporaire (essai, ~24 h, commence par `EAA`) | Tableau de bord de l’application → **WhatsApp → API Setup** → bouton **Generate access token** | https://developers.facebook.com/apps/ puis l’application, onglet WhatsApp → API Setup |
| Jeton permanent (utilisateur système) | **Business settings → Utilisateurs → Utilisateurs système** → *Assign assets* → **Generate token** | https://business.facebook.com/latest/settings/system_users |
| Identifiant du numéro (*phone number ID*) | **API Setup**, sous la liste **From** (ce n’est pas le numéro de téléphone) | — |
| Compte WhatsApp Business (*WABA ID*) | **API Setup**, en haut du panneau ; ou **Business settings → Comptes → Comptes WhatsApp Business** | https://business.facebook.com/latest/settings/whatsapp_accounts |
| Vérification par API | `GET /{WABA_ID}/phone_numbers` renvoie l’identifiant à côté du numéro lisible | https://developers.facebook.com/tools/explorer/ |

Le jeton temporaire de la page API Setup est régénéré à chaque visite et expire en ~24 h : il ne sert qu’au premier essai. Pour la production, créer un **utilisateur système**, lui donner **Full control** sur l’application *et* sur le compte WhatsApp, puis générer un jeton avec les permissions `business_management`, `whatsapp_business_messaging` et `whatsapp_business_management`, expiration **Jamais**.

### 9.2 Numéro de test Meta (aucun coût, aucun client touché)

Dans le tableau de bord Meta, **WhatsApp → API Setup**, Meta fournit un numéro de test, son *phone number ID*, un WABA de test et un jeton temporaire (valable environ 24 h).

1. Dans le champ **To**, ajouter le numéro qui doit recevoir les messages, puis saisir le code reçu sur WhatsApp. Ce numéro doit figurer dans la liste : un message vers un autre numéro échoue.
2. Enregistrer dans Paramètres RH → WhatsApp l'ID de test, le WABA de test et le jeton.
3. Cliquer **Vérifier chez Meta** : le compte doit apparaître joignable.
4. Envoyer `hello_world` depuis le tableau de bord Meta ou avec le bouton **Envoyer le test**, puis répondre depuis le téléphone : la réponse ouvre une fenêtre de 24 h.
5. À partir de là, les modèles `wab_rh_*` peuvent être testés.

Le numéro de test ne peut pas devenir le numéro de production : ses identifiants sont remplacés à la mise en service, sans changement de code.

### 9.3 Vérification et envoi de test dans l'application

**Paramètres RH → WhatsApp → Vérifier chez Meta** appelle `GET /{phone_number_id}` et `GET /{WABA}/message_templates` :

- compte joignable (numéro affiché, nom vérifié, qualité du numéro) ;
- état réel de chaque modèle : approuvé, en attente, refusé, en pause — avec la mention « introuvable » si le nom ou la langue ne correspond pas.

**Envoyer le test** envoie un vrai modèle à un numéro choisi. Le message est facturé (environ 0,004 USD). Les paramètres de test sont le prénom « Test » et, pour les variantes `_montant`, « 0,00 USD ». Le refus de Meta est affiché tel quel.

### 9.4 Parcours réel de bout en bout

1. Le collaborateur donne son accord depuis Mon espace RH → Paramètres → Notifications WhatsApp.
2. Un gestionnaire provoque l'événement : approuver puis payer un retrait, refuser un retrait, envoyer un rapport mensuel, écrire dans le Chat RH.
3. Vérifier la ligne dans `whatsapp_outbox` (statut, modèle, numéro masqué) et l'arrivée sur le téléphone.

### 9.5 Codes d'erreur Meta les plus fréquents

| Code | Signification | Ce qu'il faut faire |
|---|---|---|
| 190 | Jeton expiré ou révoqué | C'est le cas du jeton temporaire du numéro de test, valable environ 24 h. Créer un jeton permanent via un utilisateur système. |
| 131030 | Destinataire absent de la liste autorisée | Ajouter et confirmer le numéro dans API Setup (numéro de test uniquement). |
| 132001 | Nom ou langue du modèle inconnu | Vérifier le nom exact `wab_rh_…` et la langue (`fr`) ; la vérification des modèles le montre. |
| 131047 | Message libre hors fenêtre de 24 h | Envoyer un modèle approuvé ; ne jamais envoyer de texte libre. |
| 131026 | Destinataire non joignable | Numéro sans WhatsApp, conditions d'utilisation non acceptées, application trop ancienne, ou numéro bloqué. |

Un numéro national avec un zéro initial est refusé par l'application avant l'appel : c'est la première cause de faux 131026.

## 10. Ce qui n'a pas été retenu

- **Aucun envoi sans consentement**, même pour les gestionnaires : le projet ne dispose pas d'un accord WhatsApp pour eux et Meta l'exige.
- **Twilio** : écarté au profit de Meta Cloud API, pour éviter une marge par message.
- **Pas de texte libre** : la fenêtre de 24 h ne dépend pas de nous, un modèle approuvé est la seule voie fiable.
- **Pas de montant dans le corps du message hors accord double** : le téléphone peut être partagé.

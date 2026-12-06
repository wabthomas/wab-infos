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

## 7. Fournisseurs

Le transport est interchangeable, sans changement de code métier :

| Fournisseur | Réglages | Remarque |
|---|---|---|
| Meta Cloud API (défaut) | ID du numéro, version Graph, jeton permanent | Direct, au tarif Meta. `REDACTION_WHATSAPP_GRAPH_BASE` permet de pointer un proxy. |
| Twilio | Account SID (format `AC…`), numéro expéditeur, Auth Token | Marge par message en plus du tarif Meta. |

Les réglages se saisissent dans **Paramètres RH → WhatsApp** (réservés à `access_manage`) ; les variables d'environnement servent de repli : `REDACTION_WHATSAPP_ENABLED`, `REDACTION_WHATSAPP_PROVIDER`, `REDACTION_WHATSAPP_PHONE_NUMBER_ID`, `REDACTION_WHATSAPP_BUSINESS_ACCOUNT_ID`, `REDACTION_WHATSAPP_TOKEN`, `REDACTION_WHATSAPP_GRAPH_VERSION`, `REDACTION_WHATSAPP_TEMPLATE_LANGUAGE`, `REDACTION_WHATSAPP_AMOUNTS`.

Le jeton n'est jamais renvoyé au navigateur (`tokenSet` seulement), et chaque enregistrement est journalisé (`whatsapp_settings_update`).

## 8. Mise en service

1. Appliquer `docs/sql/rh-whatsapp-notifications.sql` et `docs/sql/rh-notification-retrait-issues.sql`.
2. Créer les dix modèles listés en section 1 (catégorie Utility, langue `fr`) et attendre l'approbation de Meta.
3. Renseigner les réglages WhatsApp dans Paramètres RH.
4. Programmer l'appel à `/api/redaction/rh/whatsapp/file` avec le secret.
5. Demander aux collaborateurs concernés de donner leur accord depuis leur espace.

## 9. Ce qui n'a pas été retenu

- **Aucun envoi sans consentement**, même pour les gestionnaires : le projet ne dispose pas d'un accord WhatsApp pour eux et Meta l'exige.
- **Pas de texte libre** : la fenêtre de 24 h ne dépend pas de nous, un modèle approuvé est la seule voie fiable.
- **Pas de montant dans le corps du message hors accord double** : le téléphone peut être partagé.

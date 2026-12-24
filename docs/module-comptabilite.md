# Module comptabilité — socle et intégration RH (phases 1 et 2)

Ce document décrit l'implémentation réellement livrée des **phases 1 et 2** du cahier des charges
[`rh-prompt-comptabilite.md`](./rh-prompt-comptabilite.md). Il ne remplace pas la validation d'un
expert-comptable RDC : le plan de comptes et les règles fiscales restent des propositions.

## 1. Périmètre livré

- schéma PostgreSQL `redaction_compta`, sans modification des tables `redaction_rh` ni Strapi ;
- entité comptable, exercice, périodes mensuelles ;
- plan comptable de départ (classes OHADA, 43 comptes) et 10 journaux ;
- écritures et lignes, brouillons, validation, contre-passation, numérotation séquentielle ;
- grand livre et balance par devise (CDF et USD séparées) ;
- audit append-only, rôles comptables, drapeaux de fonctionnalités ;
- écrans `/compta`, journaux, écritures, plan comptable, balance, grand livre, périodes, audit et paramètres ;
- exports CSV de la balance ;
- **phase 2** : lecture seule RH, lots de paie, propositions d'écritures de paie, retraits payés, ajustements validés,
  reprise des soldes initiaux, rapprochement RH/comptabilité par mois et par devise ;
- correspondances comptables configurables (`payroll_expense`, `payroll_payable`, règlements, ajustements, reprise).

Non livré (phases suivantes) : ventes/achats/TVA, trésorerie, prêts, notes de frais,
immobilisations, stocks, clôture et états financiers complets, budgets.

## 2. Migrations

Ordre d'exécution, avec un rôle propriétaire de base, après sauvegarde :

```text
docs/sql/compta-initial.sql
docs/sql/compta-plan-comptable.sql
docs/sql/compta-ecritures.sql
docs/sql/compta-indexes.sql
docs/sql/compta-rh-posting-links.sql
docs/sql/compta-grants.sql   # à adapter : rôle applicatif réel
```

- `compta-initial.sql` crée le schéma et les tables de référence, y compris le journal d'audit append-only.
- `compta-plan-comptable.sql` amorce l'entité `Wab-infos`, l'exercice 2026, les 12 périodes, le plan comptable et les journaux.
- `compta-ecritures.sql` crée les écritures, les lignes et les déclencheurs d'immutabilité/équilibre.
- `compta-indexes.sql` ajoute les index de lecture.
- `compta-rh-posting-links.sql` ajoute les correspondances comptables, les lots de paie et leurs lignes (phase 2).
- `compta-grants.sql` accorde les droits au rôle applicatif, y compris la lecture seule des tables RH nécessaires.
  Le rôle `redaction_compta_app` est un **placeholder** : remplacez-le par le rôle réellement utilisé par l'application.

Les migrations sont **réexécutables** : tables, index et déclencheurs utilisent des gardes `IF NOT EXISTS` ou
`DROP TRIGGER IF EXISTS`, et l'amorçage du plan comptable utilise des identifiants déterministes avec
`ON CONFLICT DO NOTHING`. Une réexécution ne doit ni dupliquer les données ni casser les écritures existantes.
En revanche, elle ne migre pas un schéma déjà modifié manuellement : toute évolution de structure doit passer
par une nouvelle migration.

## 3. Modèle de données

Tables principales :

| Table | Rôle |
|---|---|
| `entities` | entité comptable, devise fonctionnelle, identifiants légaux (à compléter) |
| `fiscal_years` | exercices |
| `periods` | périodes mensuelles ouvertes/clôturées |
| `accounts` | plan comptable |
| `journals` | journaux |
| `sequences` | numérotation par journal et par année |
| `journal_entries` | en-têtes d'écritures |
| `journal_lines` | lignes débit/crédit |
| `audit_log` | journal d'audit en ajout seul |
| `role_grants` | rôles comptables par compte |
| `feature_settings` | drapeaux persistés en base |
| `third_parties`, `cost_centers`, `tax_codes`, `attachments` | référentiels prêts pour les phases suivantes |
| `account_mappings` | correspondance usage comptable → compte (phase 2) |
| `payroll_batches` | lots de paie par période et devise (phase 2) |
| `payroll_batch_lines` | rémunérations rattachées à un lot (phase 2) |

Les montants sont stockés en **centimes** (`bigint`), jamais en flottants. La devise d'une ligne est contrainte
à être celle de son écriture.

## 4. Invariants SQL

- une écriture validée ou contre-passée n'est ni modifiée ni supprimée ;
- les lignes d'une écriture validée ne sont ni modifiées ni supprimées ;
- une période fermée refuse les nouvelles écritures (la contre-passation reste possible dans une période ouverte) ;
- à la validation, le nombre de lignes, les totaux et l'équilibre débit/crédit sont vérifiés ;
- le journal d'audit refuse toute mise à jour ou suppression ;
- une ligne ne peut pas changer de devise par rapport à son écriture ;
- la numérotation est réservée par verrou de séquence à la validation.

## 5. Rôles et permissions

| Rôle | Lecture | Saisie | Validation | Contre-passation | Clôture | Paramètres | Audit | Export |
|---|---|---|---|---|---|---|---|---|
| `compta_manager` | oui | oui | oui | oui | oui | oui | oui | oui |
| `compta_viewer` | oui | non | non | non | non | non | non | oui |
| `compta_auditor` | oui | non | non | non | non | non | oui | oui |
| `compta_admin` | oui | oui | oui | oui | oui | oui | oui | oui |

Les super-admins Redaction disposent de tous les droits. Un collaborateur RH non habilité ne voit jamais le
grand livre. La validation de sa propre écriture est refusée sauf activation explicite de
`REDACTION_COMPTA_ALLOW_SELF_VALIDATION=true`.

Les rôles sont enregistrés dans `redaction_compta.role_grants` et gérés depuis `/compta/parametres`.

## 6. Drapeaux et configuration

Variables serveur (voir `.env.example`) :

- `REDACTION_COMPTA_ENABLED` : active le module (sinon 403 sur les routes) ;
- `REDACTION_COMPTA_ROLES_ENABLED` : active les rôles délégués ;
- `REDACTION_COMPTA_DATABASE_URL` : URL de la base comptable ; à défaut, `REDACTION_RH_DATABASE_URL` ;
- `REDACTION_COMPTA_ALLOWED_ORIGINS` : origines autorisées pour les routes comptables ;
- `REDACTION_COMPTA_AUTHORIZED_CURRENCIES` : `CDF,USD` par défaut ;
- `REDACTION_COMPTA_*_ENABLED` : modules optionnels (paie, ventes, achats, banque, immobilisations, stocks, budgets, clôture) ;
- `REDACTION_COMPTA_ALLOW_SELF_VALIDATION` : à laisser à `false` en production.

Les valeurs en base (`feature_settings`) surchargent les valeurs d'environnement. Le module est désactivé par défaut
dans l'environnement ; l'amorçage du plan comptable active le drapeau global en base.

## 7. Routes et écrans

Routes API principales :

```text
GET/POST   /api/redaction/compta/context
GET/POST   /api/redaction/compta/accounts
PUT        /api/redaction/compta/accounts/[id]
GET        /api/redaction/compta/journals
GET/POST   /api/redaction/compta/entries
GET/PUT/DELETE /api/redaction/compta/entries/[id]
POST       /api/redaction/compta/entries/[id]/validate
POST       /api/redaction/compta/entries/[id]/reverse
GET        /api/redaction/compta/ledger
GET        /api/redaction/compta/trial-balance
GET        /api/redaction/compta/periods
POST       /api/redaction/compta/periods/[id]/close
POST       /api/redaction/compta/periods/[id]/reopen
GET        /api/redaction/compta/audit
GET/PUT    /api/redaction/compta/settings/entity
GET/POST/DELETE /api/redaction/compta/settings/roles
GET/POST   /api/redaction/compta/settings/fiscal-years
GET        /api/redaction/compta/export/trial-balance
GET        /api/redaction/compta/rh/remunerations
GET        /api/redaction/compta/rh/retraits
GET        /api/redaction/compta/rh/ajustements
GET        /api/redaction/compta/rh/soldes-initiaux
GET/POST   /api/redaction/compta/rh/lots
POST       /api/redaction/compta/rh/lots/[id]/valider
POST       /api/redaction/compta/rh/retraits/[id]/proposer
POST       /api/redaction/compta/rh/ajustements/[id]/proposer
POST       /api/redaction/compta/rh/soldes-initiaux/[id]/proposer
GET        /api/redaction/compta/rh/rapprochement
GET/PUT    /api/redaction/compta/settings/account-mappings
```

Écrans : `/compta`, `/compta/journaux`, `/compta/journal/[id]`, `/compta/ecritures`,
`/compta/ecritures/nouvelle`, `/compta/ecritures/[id]`, `/compta/ecritures/[id]/modifier`,
`/compta/plan-comptable`, `/compta/rapports/balance`, `/compta/rapports/grand-livre`, `/compta/periodes`,
`/compta/audit`, `/compta/parametres`, `/compta/rh`, `/compta/rh/lots`, `/compta/rh/remunerations`,
`/compta/rh/retraits`, `/compta/rh/ajustements`, `/compta/rh/soldes-initiaux`, `/compta/rh/rapprochement`.

## 8. Tests

```bash
npm run test:compta
npm run typecheck --workspace=apps/redaction
npm run build --workspace=apps/redaction
```

`tests/compta-schema.test.mjs` exécute les migrations dans PGlite et vérifie les invariants SQL, y compris
les lots de paie et les correspondances comptables.
`tests/compta-rules.test.mjs` vérifie les montants exacts, la validation d'écriture, les dates et la numérotation.
`tests/compta-security.test.mjs` vérifie les rôles, l'origine et la limitation de débit.

## 9. Mise en production — checklist

1. Sauvegarder la base.
2. Appliquer d'abord les migrations RH nécessaires (rémunérations, retraits, ajustements, soldes initiaux),
   puis les migrations comptables dans l'ordre, avec le rôle propriétaire.
3. Adapter `compta-grants.sql` au rôle applicatif réel et vérifier qu'il ne peut ni modifier l'audit ni supprimer des écritures.
4. Configurer `REDACTION_COMPTA_DATABASE_URL` (recommandé) ou réutiliser la base RH, avec le schéma séparé.
   Vérifier que le rôle comptable a bien `SELECT` sur les tables RH listées dans `compta-grants.sql`.
5. Renseigner les identifiants légaux de l'entité depuis `/compta/parametres` (ils ne sont pas inventés).
6. Activer `REDACTION_COMPTA_ENABLED=true`, attribuer les rôles, puis tester une écriture manuelle équilibrée.
7. Pour la phase 2, valider les 8 correspondances comptables dans `/compta/parametres`, activer
   `REDACTION_COMPTA_PAYROLL_ENABLED=true`, puis tester un lot de paie sur un mois pilote.
8. Vérifier les sauvegardes et la restauration avant toute exploitation.

## 10. Points restant `[À VALIDER]`

Les points ouverts de la section 18.3 du cahier des charges ne bloquent pas la phase 1 : régime et taux de TVS,
comptes bancaires et formats de relevés, date de reprise, comptabilisation des ajustements, outil de facturation
externe, seuil de capitalisation et durées de vie, activation des modules optionnels, durées de conservation,
raison sociale/ID.NAT/RCCM. Ils doivent être tranchés avec l'expert-comptable avant d'activer les phases concernées.

## 11. Phase 2 — intégration RH / paie

- lecture seule des rémunérations, retraits, ajustements et soldes initiaux RH ;
- lots de paie par mois et devise, avec lignes détaillées par collaborateur ;
- proposition d'écriture de paie : débit charge de personnel, crédit rémunérations dues ;
- proposition de règlement des retraits payés : débit rémunérations dues, crédit banque/Mobile Money/caisse ;
- proposition d'ajustements validés et de reprise des soldes initiaux ;
- rapprochement RH/comptabilité par mois et devise, avec écarts visibles ;
- aucune écriture automatique sauf activation explicite de `autoPostPayroll` / `autoPostPayments` ;
- aucune écriture dans `redaction_rh` : le rôle comptable y a uniquement un droit de lecture.

Les correspondances comptables sont configurables dans `/compta/parametres`. Les valeurs amorcées sont des
propositions à faire valider par l'expert-comptable.

## 12. Démo interactive

Une démonstration autonome est servie sur **`/demo/compta`** (redirige vers `/demo/compta.html`).

- fichier statique unique `apps/redaction/public/demo/compta.html` : aucun build, aucune base, aucune authentification réelle ;
- données fictives en mémoire, réinitialisables depuis l'interface ;
- illustre les flux : création d'une vente, validation, contre-passation, lot de paie, balance par devise, export CSV, audit, rapprochement RH.

**Identifiants de démonstration** (affichés sur l'écran d'accès) :

| Champ | Valeur |
| --- | --- |
| E-mail | `demo@wab-infos.local` |
| Mot de passe | `Compta2026` |

> **Attention :** cet écran d'accès est un simple contrôle de présentation. Le fichier est statique et public,
> son code est lisible et contournable. Il ne protège aucune donnée et ne doit jamais servir
> de mécanisme de sécurité. Le module réel `/compta` reste protégé par l'authentification Strapi
> et les rôles `redaction_compta.role_grants`.

## 13. Prochaine étape

Phase 3 : tiers, factures, avoirs, paiements, TVA collectée/déductible et déclarations de travail.

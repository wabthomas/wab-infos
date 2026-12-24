# Prompt — Module de comptabilité générale pour les entreprises en RDC

> **Statut : proposition à valider.** Aucune ligne de code de ce module n'est implémentée. Ce document est à la fois un cahier des charges et un prompt prêt à l'emploi pour un assistant IA de codage.
>
> **Version du prompt :** 1.0 — 24 décembre 2026.
> **Module cible :** `apps/redaction`, espace `/compta`, schéma PostgreSQL `redaction_compta`, intégration avec le schéma `redaction_rh`.
> **Pays de référence :** République démocratique du Congo (RDC).
> **Référentiel comptable :** SYSCOHADA / Plan Comptable OHADA, version révisée, à confirmer par un expert-comptable agréé en RDC.

---

## Avertissement préalable

Ce document décrit un **logiciel de comptabilité**, pas un avis juridique, fiscal ou comptable. Les taux, barèmes, comptes, obligations déclaratives, délais et traitements comptables mentionnés sont des **hypothèses de conception** marquées `[À VALIDER]`. Ils doivent être confirmés par :

- un expert-comptable ou un cabinet comptable agréé en RDC ;
- la Direction générale des impôts (DGI) ou un conseil fiscal pour les obligations déclaratives ;
- un juriste pour les aspects sociaux, contractuels et de protection des données ;
- le responsable informatique et le responsable sécurité pour l'hébergement, les sauvegardes et les accès.

Le système ne doit **jamais** affirmer qu'il est conforme à la loi, qu'il produit une déclaration officielle valide, ou qu'il remplace un expert-comptable. Il produit des **pistes de travail**, des **brouillons** et des **exports** soumis à validation humaine.

---

## 0. Mode d'emploi de ce prompt

1. Donner ce document à l'assistant IA **avec le dépôt complet** `wab-infos`.
2. Lui demander de **lire d'abord** les fichiers listés en section 2, puis de produire :
   - un plan technique détaillé ;
   - une liste de décisions à faire valider ;
   - un plan de migrations SQL ;
   - un plan de tests ;
   - un découpage en phases livrables.
3. **Ne pas coder avant validation du plan.** Le prompt est volontairement exhaustif pour éviter les réinventions et les approximations juridiques.
4. Implémenter ensuite **phase par phase**, avec migrations, tests et documentation à chaque phase.
5. Chaque hypothèse fiscale, sociale ou comptable reste marquée `[À VALIDER]` dans le code, la documentation et l'interface.
6. Toute nouvelle règle métier doit être **paramétrable en base** et **datée**, jamais codée en dur.
7. Le module est **désactivé par défaut** (`REDACTION_COMPTA_ENABLED=false`) et ne modifie aucun comportement RH existant tant qu'il n'est pas activé.

---

## 1. Prompt d'appel — à copier-coller

```text
Tu es l'ingénieur en charge du nouveau module de comptabilité générale de Wab-infos, une plateforme de média établie en RDC. Le module s'appuie sur le système RH déjà en place dans apps/redaction et doit suivre exactement ses conventions.

OBJECTIF
Créer un module de comptabilité générale complet pour une ou plusieurs entreprises en RDC, utilisant le référentiel OHADA/SYSCOHADA (Plan Comptable OHADA, classes 1 à 9), en partie double, multi-devises CDF/USD, avec journaux, grand livre, balance, bilan, compte de résultat, TVA, paie intégrée au RH, trésorerie, rapprochement bancaire, immobilisations, stocks, budgets, analytique, clôture et exports. Le module doit fonctionner avec le système RH existant, sans le casser et sans exposer de données RH au-delà du nécessaire.

CONTEXTE WAB
WAB est un média établi en RDC (rédaction et production audiovisuelle). Le MVP est mono-entité, en CDF avec USD autorisé, avec un plan OHADA adapté au média. Les rémunérations RH validées sont le montant dû au collaborateur ; la comptabilité en propose les écritures, validées par un humain. Les retraits RH payés sont la source des règlements du personnel. Les modules stocks, financements, budgets et notes de frais sont livrés derrière drapeaux, désactivés au départ. Voir la section 18 pour les décisions complètes.

CONTRAINTES NON NÉGOCIABLES
- Aucune règle fiscale, sociale ou comptable codée en dur : taux, barèmes, comptes et échéances sont en base, datés, versionnés et validés par un humain.
- Aucune affirmation de conformité légale. Toute règle incertaine est marquée [À VALIDER].
- Aucune écriture comptable n'est supprimée : on corrige par écriture inverse ou contre-passation, avec motif et audit.
- Toute écriture est équilibrée par devise : somme des débits = somme des crédits.
- Les montants sont des entiers en unités mineures (bigint), jamais des flottants. Les API acceptent des chaînes, jamais des nombres.
- Aucun accès comptable sans authentification, autorisation serveur et contrôle d'origine. Aucune API publique.
- Le module est désactivé par défaut et livré derrière des drapeaux.
- Le collaborateur RH n'a aucun accès au grand livre. Il ne voit que ses propres documents RH existants.
- Ne pas toucher aux tables Strapi. Le module vit dans un schéma PostgreSQL dédié.
- Ne pas inventer de taux : TVA, IPR, INSS, ONEM, INPP, retenues et IS sont des paramètres à confirmer.

MÉTHODE
1. Lis le dépôt, en particulier docs/module-rh-redaction.md, docs/rh-prompt-*.md, apps/redaction/src/lib/redaction/rh/, docs/sql/rh-*.sql et ce document.
2. Produis un plan technique : architecture, modèle de données, migrations, API, écrans, permissions, tests, phasage.
3. Reprends les décisions déjà fixées en section 18 et liste uniquement celles qui restent ouvertes en section 18.3 (taux, régime de TVA, comptes bancaires, cutover, etc.).
4. Attends ma validation avant d'écrire le code.
5. Ensuite, implémente phase par phase, avec migrations SQL, tests, documentation et drapeaux éteints par défaut.
6. À chaque phase, fournis : les fichiers créés/modifiés, les migrations, les tests exécutés, les limites connues et les points à valider.

PREMIÈRE RÉPONSE ATTENDUE
Un plan technique structuré, une liste de questions ouvertes, un plan de migrations et un plan de tests. Pas de code avant validation.

INTERDICTIONS
- Ne pas coder en dur de taux ou de comptes.
- Ne pas supprimer ou modifier une écriture validée.
- Ne pas additionner CDF et USD dans un même solde.
- Ne pas convertir automatiquement une devise sans taux daté et validé.
- Ne pas créer d'écriture à partir d'un brouillon RH non validé.
- Ne pas permettre à un utilisateur de valider sa propre écriture ou son propre lot de paie.
- Ne pas exposer de secret, de jeton ou de données personnelles au navigateur.
- Ne pas utiliser d'IA pour décider d'une écriture, d'un taux ou d'une déclaration.
```

---

## 2. Contexte du dépôt et conventions à respecter

### 2.1 Stack et emplacement

| Élément | Choix existant |
|---|---|
| Application | `apps/redaction` — Next.js 16 (App Router), React 19, TypeScript 5 |
| Style | Tailwind CSS 4, composants mobiles-first existants |
| Base de données | PostgreSQL via `pg`, schéma RH `redaction_rh` |
| Authentification | JWT Rédaction + rôles RH, `server-only` |
| Tests | `node --conditions=react-server --import tsx --test tests/*.test.mjs` |
| PDF | `jspdf`, `pdfjs-dist` déjà présents |
| Graphiques | `recharts` déjà présent |
| Heure de référence | `Africa/Kinshasa` |
| Langue | Français, vouvoiement, libellés métier |
| Monnaies | `CDF` et `USD`, montants exacts en centièmes (`bigint`) |

### 2.2 Fichiers à lire avant de commencer

- `docs/module-rh-redaction.md` — cahier des charges RH, règles de sécurité, état actuel.
- `docs/rh-prompt-cv-collaborateurs.md`, `docs/rh-prompt-rapport-mensuel.md`, `docs/rh-prompt-barre-mobile-vous.md` — style de prompt et conventions.
- `apps/redaction/src/lib/redaction/rh/` — permissions, flags, database, money, remunerations, withdrawals, adjustments, opening-balances, financial-ledger, organization, official-documents.
- `apps/redaction/src/lib/redaction/rh/permissions.ts` — modèle de rôles et capacités.
- `apps/redaction/src/lib/redaction/rh/flags.ts` — drapeaux de fonctionnalités.
- `apps/redaction/src/lib/redaction/rh/api.ts` — réponses JSON, contrôle d'origine, erreurs.
- `apps/redaction/src/lib/redaction/rh/database.ts` — pool PostgreSQL, transactions, audit.
- `apps/redaction/src/lib/redaction/rh/money.ts` — convention des montants exacts.
- `docs/sql/rh-*.sql` — schéma RH, migrations, contraintes, droits.
- `docs/architecture.md` — architecture générale.
- `apps/redaction/src/app/(editor)/rh/` et `apps/redaction/src/app/(editor)/mon-rh/` — navigation, écrans, mobile.
- `apps/redaction/src/components/redaction/rh/` — composants UI réutilisables.

### 2.3 Conventions à reprendre

- Imports `server-only` pour tout ce qui touche la base ou les secrets.
- Pas de logique métier dans les composants clients : les composants clients appellent les routes API.
- Validation manuelle des entrées, comme dans le RH (pas de dépendance lourde imposée).
- Une route = une responsabilité ; les erreurs sont normalisées par un helper commun.
- Chaque opération sensible est journalisée dans un journal d'audit **en ajout seul**.
- Les migrations SQL sont exécutées **une seule fois** par un propriétaire de base, après sauvegarde, et documentées dans `docs/sql/`.
- Les rôles applicatifs PostgreSQL ont le **moindre privilège** : pas de `DELETE`, `TRUNCATE`, `ALTER` ni de propriété des tables.
- Les écrans sont en français, mobiles d'abord, avec vouvoiement, états vides, erreurs compréhensibles et confirmation avant action destructive.
- Les exports CSV sont protégés contre l'injection de formules et journalisés.

### 2.4 Ce qu'il ne faut pas casser

- L'authentification Rédaction et les rôles RH existants.
- Les écrans `/rh` et `/mon-rh`.
- Les paiements, retraits, rémunérations, ajustements et soldes RH.
- Les notifications, e-mails, WhatsApp et push RH.
- Les migrations RH déjà appliquées : le module comptable est **additif**, pas une réécriture.
- Les tables Strapi et les API CMS.

---

## 3. Objectif, périmètre et non-périmètre

### 3.1 Objectif

Fournir une **comptabilité générale exploitable** pour une entreprise en RDC, conforme au référentiel OHADA/SYSCOHADA dans ses grandes lignes, capable de :

1. enregistrer les opérations en partie double, par journal et par devise ;
2. produire un grand livre, une balance, un bilan et un compte de résultat ;
3. gérer la TVA et les principales déclarations sous forme de **travaux à valider** ;
4. intégrer la paie et les paiements du personnel issus du RH ;
5. suivre la trésorerie, les banques, les Mobile Money et le rapprochement ;
6. gérer les immobilisations, les stocks, les budgets et l'analytique ;
7. clôturer un exercice et verrouiller les périodes ;
8. exporter des pièces et des états pour un expert-comptable ;
9. tout cela avec audit, permissions, séparation des tâches et confidentialité.

### 3.2 Périmètre fonctionnel

- Comptabilité générale en partie double.
- Plan comptable OHADA paramétrable et importable.
- Journaux comptables et saisie d'écritures.
- Grand livre, balance auxiliaire, balance générale.
- Tiers : clients, fournisseurs, personnel, banques, État, organismes sociaux.
- Factures clients, avoirs, factures fournisseurs, avoirs fournisseurs.
- Règlements clients et fournisseurs.
- TVA collectée, TVA déductible, déclarations de travail.
- Paie : fiche de paie, lots, rapprochement avec les rémunérations RH.
- Retraits et paiements du personnel issus du RH.
- Ajustements de solde RH.
- Reprise d'ouverture et rapprochement RH/comptabilité.
- Trésorerie : banques, caisses, Mobile Money.
- Rapprochement bancaire et Mobile Money.
- Financements : emprunts, échéanciers, intérêts, remboursements du capital.
- Notes de frais et avances professionnelles.
- Immobilisations : registre, amortissements, cessions.
- Stocks : articles, mouvements, valorisation, inventaire.
- Budgets et comptabilité analytique par centres de coûts.
- Clôture : régularisations, amortissements, TVA, change, report à nouveau.
- États financiers : bilan, compte de résultat, tableau de flux de trésorerie, annexe.
- Exports CSV/PDF et exports pour expert-comptable.
- Journal d'audit et rapport de contrôle.
- Tableau de bord.

### 3.3 Non-périmètre (à dire explicitement)

- Télédéclaration officielle automatique à la DGI.
- Certification ou légalisation d'états financiers.
- Remplacement d'un expert-comptable ou d'un commissaire aux comptes.
- Audit légal, commissariat aux comptes, certification des comptes.
- Paie officielle avec déclarations sociales automatisées (le module prépare, l'humain valide).
- Déclaration TVA officielle, paiement de TVA, e-facturation officielle.
- Conformité garantie à la loi congolaise, à l'OHADA ou aux normes IFRS.
- Gestion fiscale individuelle des collaborateurs au-delà de la paie.
- Rapprochement bancaire automatique par API bancaire (peut venir plus tard).
- Gestion de trèsorerie prévisionnelle avancée, trésorerie de groupe, consolidation multi-sociétés.
- Gestion des congés, de la performance, des contrats : ces données restent dans le RH.
- Paiement automatique des salaires via agrégateur : le RH a ses propres passerelles ; la compta enregistre les faits, ne déclenche pas les paiements.

### 3.4 Personas

| Persona | Besoins | Accès |
|---|---|---|
| Super-administrateur Rédaction | Configurer, auditer, débloquer | Tout, avec audit |
| Comptable responsable (`compta_manager`) | Saisir, valider, clôturer, paramétrer | Écriture, validation, clôture |
| Comptable (`compta_viewer`) | Consulter, chercher, exporter | Lecture seule |
| Auditeur (`compta_auditor`) | Vérifier, exporter, lire l'audit | Lecture + audit + exports |
| Gestionnaire financier RH (`finance_manager`) | Voir les flux, rapprocher, pas saisir | Lecture comptable optionnelle |
| Collaborateur | Voir ses propres documents RH | Aucun accès comptable |
| Expert-comptable externe | Recevoir les exports | Export contrôlé, pas d'accès direct |

---

## 4. Référentiel comptable RDC / OHADA

### 4.1 Cadre général

- La RDC est un État partie à l'OHADA. Le référentiel comptable applicable est le **SYSCOHADA** (Acte uniforme relatif au droit comptable), dans sa version révisée, avec le **Plan Comptable OHADA**.
- La version exacte applicable, les textes pris en charge et les obligations déclaratives doivent être confirmés par un expert-comptable en RDC `[À VALIDER]`.
- Le système implémente un **sous-ensemble fonctionnel** du référentiel : classes de comptes, journaux, écritures, états de base. Il ne prétend pas couvrir toutes les normes OHADA.
- Le plan comptable est **paramétrable** : le système fournit un plan de base, mais l'expert-comptable peut importer, ajuster, désactiver et créer des comptes auxiliaires.
- Les intitulés et numéros de comptes présentés ci-dessous sont une **proposition de départ**, pas une vérité légale.

### 4.2 Classes du Plan Comptable OHADA

| Classe | Intitulé | Usage dans le module |
|---|---|---|
| 1 | Capitaux propres et ressources assimilées | Capital, réserves, report à nouveau, résultat, subventions, provisions |
| 2 | Actif immobilisé | Immobilisations incorporelles, corporelles, financières, amortissements |
| 3 | Stocks et en-cours | Stocks de marchandises, matières, produits finis, en-cours |
| 4 | Comptes de tiers | Clients, fournisseurs, personnel, organismes sociaux, État, banques |
| 5 | Comptes financiers | Banques, caisses, Mobile Money, effets, concordants |
| 6 | Comptes de charges | Achats, services, charges de personnel, impôts, frais financiers |
| 7 | Comptes de produits | Ventes, prestations, produits annexes, produits financiers |
| 8 | Comptes spéciaux | Comptes d'attente, de liaison, de centralisation |
| 9 | Comptes analytiques | Centres de coûts, axes analytiques, imputations |

### 4.3 Journaux comptables

Le système doit gérer au minimum :

| Code | Journal | Usage |
|---|---|---|
| `VE` | Ventes | Factures clients, avoirs |
| `AC` | Achats | Factures fournisseurs, avoirs |
| `BQ` | Banque | Mouvements bancaires |
| `CA` | Caisse | Espèces |
| `MM` | Mobile Money | Airtel Money, Orange Money, M-Pesa, Africell Money |
| `PA` | Paie | Rémunérations, retenues, paiements du personnel |
| `OD` | Opérations diverses | Manuel, régularisations, clôture |
| `IM` | Immobilisations | Acquisitions, amortissements, cessions |
| `ST` | Stocks | Entrées, sorties, ajustements |
| `TX` | Taxes | TVA, IPR, IS, retenues |

Chaque journal a un code unique par entité, un type, un compte de trésorerie associé éventuel, et une numérotation propre.

### 4.4 Devise, exercice et états

- **Devise fonctionnelle par défaut :** `CDF` `[À VALIDER]`. La devise `USD` est autorisée pour les opérations et les balances, mais aucun total ne mélange les deux devises.
- **Exercice par défaut :** du 1er janvier au 31 décembre `[À VALIDER]`, configurable par entité.
- **Taux de change :** table `fx_rates` datée, avec source (`banque`, `BCC`, `manuel`, `contrat`), sens (`CDF/USD`, `USD/CDF`), valeur `numeric`, et date d'effet. Aucun taux n'est codé en dur.
- **Conversion :** chaque ligne en devise étrangère porte le taux utilisé et le montant en devise fonctionnelle. Les écarts de change sont enregistrés dans des comptes dédiés `[À VALIDER]`.
- **États cibles :** bilan, compte de résultat, tableau de flux de trésorerie, annexe, balance générale, balance auxiliaire, grand livre. Les formats exacts sont à valider avec l'expert-comptable.

### 4.5 Fiscalité et charges sociales — paramètres, pas constantes

| Paramètre | Traitement logiciel | Statut |
|---|---|---|
| TVA collectée | Taux par code de taxe, date d'effet, compte de collecte | Taux normal usuel en RDC : **16 %** `[À VALIDER]` |
| TVA déductible | Taux par code, compte de déduction, règles d'éligibilité | `[À VALIDER]` |
| Impôt sur les sociétés (IS) | Taux, base, reports, acomptes | Taux usuel : **30 %** `[À VALIDER]` |
| Impôt professionnel sur la rémunération (IPR) | Barème progressif par tranches, abattements, retenues | `[À VALIDER]` |
| INSS | Taux employeur et employé, plafonds, assiette | `[À VALIDER]` |
| ONEM | Taux, assiette | `[À VALIDER]` |
| INPP | Taux, assiette | `[À VALIDER]` |
| Retenues à la source | Taux, bénéficiaire, certificat | `[À VALIDER]` |
| Droits et timbres | Taux forfaitaire ou proportionnel | `[À VALIDER]` |

Règles :

- Chaque paramètre a `effective_from`, `effective_to`, `version`, `validated_by`, `validated_at`.
- Aucun calcul ne prend un taux sans date d'effet applicable à la date de l'opération.
- Un changement de taux ne modifie pas les écritures déjà validées.
- Les échéances déclaratives sont paramétrables par entité et par taxe.
- Le système produit des **états de travail** et des **exports**, jamais une déclaration officielle sans validation humaine.

### 4.6 Principes comptables à implémenter

1. **Partie double** : chaque écriture a au moins deux lignes, un débit et un crédit, équilibrés par devise.
2. **Montants exacts** : entiers en centièmes, arrondi demi-centime au-dessus, jamais de flottants.
3. **Pièces justificatives** : chaque écriture peut avoir une ou plusieurs pièces jointes ; l'absence de pièce est signalée, pas bloquante par défaut.
4. **Périodes** : une écriture ne peut être validée que dans une période ouverte.
5. **Immuabilité** : une écriture validée n'est ni modifiée ni supprimée ; on crée une écriture inverse.
6. **Numérotation chronologique** : sans trou, par journal et par exercice, attribuée à la validation.
7. **Séparation des tâches** : le créateur d'une écriture ne la valide pas, sauf règle paramétrée et auditée.
8. **Traçabilité** : qui a créé, modifié, validé, annulé, exporté, consulté.
9. **Confidentialité** : les données de paie et de banque sont les plus sensibles ; accès minimal.
10. **Rapprochement** : la comptabilité doit réconcilier avec le RH, les banques, les Mobile Money et les déclarations.

---

## 5. Acteurs, rôles et droits

### 5.1 Nouveaux rôles comptables

Le module ajoute des rôles dédiés, **distincts** des rôles RH :

| Rôle | Description |
|---|---|
| `compta_manager` | Saisit, corrige, valide, clôture, paramètre |
| `compta_viewer` | Consulte, recherche, exporte |
| `compta_auditor` | Consulte tout, lit l'audit, exporte, ne écrit pas |
| `compta_admin` | Administre les rôles et paramètres comptables (ou réservé au super-admin) |

Les rôles RH `finance_manager` et `finance_viewer` **ne donnent aucun droit comptable par défaut**. Une option `mapFinanceToComptaRead` peut accorder la lecture aux gestionnaires financiers, mais jamais l'écriture.

### 5.2 Capacités

| Capacité | Description |
|---|---|
| `compta_read` | Lire le tableau de bord, les journaux, le grand livre, la balance, les états |
| `compta_write` | Créer et modifier des brouillons |
| `compta_validate` | Valider et publier des écritures |
| `compta_reverse` | Créer des écritures inverses |
| `compta_close` | Clôturer les périodes et l'exercice |
| `compta_settings` | Modifier le plan comptable, les journaux, les taux, les paramètres |
| `compta_audit` | Lire le journal d'audit et les rapports de contrôle |
| `compta_export` | Exporter des CSV, PDF et exports expert-comptable |
| `compta_payroll` | Préparer et valider les lots de paie |
| `compta_bank` | Importer et rapprocher les relevés |

### 5.3 Matrice des droits

| Action | Super-admin | `compta_manager` | `compta_viewer` | `compta_auditor` | `finance_manager` | `finance_viewer` | Collaborateur |
|---|---|---|---|---|---|---|---|
| Voir le tableau de bord | Oui | Oui | Oui | Oui | Option lecture | Option lecture | Non |
| Lire les écritures | Oui | Oui | Oui | Oui | Option lecture | Option lecture | Non |
| Créer un brouillon | Oui | Oui | Non | Non | Non | Non | Non |
| Modifier un brouillon | Oui | Oui | Non | Non | Non | Non | Non |
| Valider une écriture | Oui | Oui, sauf la sienne | Non | Non | Non | Non | Non |
| Émettre une écriture inverse | Oui | Oui, avec motif | Non | Non | Non | Non | Non |
| Clôturer une période | Oui | Oui, avec confirmation | Non | Non | Non | Non | Non |
| Paramétrer les comptes et taux | Oui | Oui, avec audit | Non | Non | Non | Non | Non |
| Lire l'audit | Oui | Oui | Non | Oui | Non | Non | Non |
| Exporter | Oui | Oui | Oui | Oui | Option lecture | Option lecture | Non |
| Préparer un lot de paie | Oui | Oui | Non | Non | Non | Non | Non |
| Valider un lot de paie | Oui | Oui, sauf si concerné | Non | Non | Non | Non | Non |
| Voir sa propre fiche de paie | — | — | — | — | — | — | Oui, via RH |

### 5.4 Séparation des tâches

- Le créateur d'une écriture **ne peut pas la valider**.
- Le créateur d'un lot de paie **ne peut pas le valider**.
- Un utilisateur lié au dossier du collaborateur concerné **ne peut pas** approuver sa propre paie, son propre retrait ou son propre ajustement.
- La clôture annuelle exige une **double confirmation** (comptable + super-admin ou expert désigné) et un rapport de contrôle.
- Si l'équipe est trop petite pour séparer les rôles, une option explicite `allowSelfValidation` peut être activée, mais elle doit être **désactivée par défaut**, journalisée et signalée dans l'audit.
- La révocation d'un rôle prend effet immédiatement ; les sessions actives sont revérifiées à chaque requête.

---

## 6. Architecture technique

### 6.1 Schéma et base de données

- Nouveau schéma PostgreSQL : **`redaction_compta`**.
- Recommandation : **même instance PostgreSQL que le RH**, avec un rôle applicatif distinct, pour permettre les transactions et les sauvegardes communes tout en isolant les droits.
- Alternative : base dédiée, avec un pont en lecture seule vers le RH. À trancher en phase 0 `[À VALIDER]`.
- Le rôle applicatif comptable dispose :
  - `USAGE` sur `redaction_compta` ;
  - `SELECT, INSERT, UPDATE` sur les tables métier, sauf tables en ajout seul (`audit_log`, `journal_entries` validées, `journal_lines`) où seuls `SELECT, INSERT` sont accordés ;
  - `SELECT` uniquement sur les vues RH nécessaires (`rh_remunerations_view`, `rh_withdrawals_view`, `rh_adjustments_view`, `rh_opening_balances_view`, `rh_collaborators_view`, `rh_organization_view`) ;
  - aucun `DELETE`, `TRUNCATE`, `ALTER`, `DROP`, ni propriété des tables.
- Aucune table Strapi n'est touchée.
- Les vues RH sont créées dans `redaction_compta` ou dans `redaction_rh` avec des droits de lecture limités ; elles n'exposent que les colonnes nécessaires.

### 6.2 Variables d'environnement

À ajouter dans `.env.example`, côté serveur uniquement :

```dotenv
# Comptabilité — désactivé par défaut
REDACTION_COMPTA_ENABLED=false
REDACTION_COMPTA_DATABASE_URL=
REDACTION_COMPTA_ALLOWED_ORIGINS=
REDACTION_COMPTA_CURRENCY=CDF
REDACTION_COMPTA_FISCAL_YEAR_START=01-01
REDACTION_COMPTA_TIMEZONE=Africa/Kinshasa

# Sous-modules
REDACTION_COMPTA_PAYROLL_ENABLED=false
REDACTION_COMPTA_SALES_ENABLED=false
REDACTION_COMPTA_PURCHASES_ENABLED=false
REDACTION_COMPTA_BANK_ENABLED=false
REDACTION_COMPTA_ASSETS_ENABLED=false
REDACTION_COMPTA_INVENTORY_ENABLED=false
REDACTION_COMPTA_BUDGET_ENABLED=false
REDACTION_COMPTA_CLOSING_ENABLED=false
REDACTION_COMPTA_ROLES_ENABLED=false

# Comportements sensibles
REDACTION_COMPTA_AUTO_POST_PAYROLL=false
REDACTION_COMPTA_AUTO_POST_PAYMENTS=false
REDACTION_COMPTA_ALLOW_SELF_VALIDATION=false

# Secrets et planification
REDACTION_COMPTA_CRON_SECRET=
```

Aucune variable `NEXT_PUBLIC_` ne doit contenir de secret comptable. Les montants, taux et écritures ne sont jamais exposés au bundle client.

### 6.3 Arborescence cible

```text
apps/redaction/src/
├── app/
│   ├── (editor)/compta/
│   │   ├── layout.tsx
│   │   ├── page.tsx
│   │   ├── journal/page.tsx
│   │   ├── journal/[id]/page.tsx
│   │   ├── grand-livre/page.tsx
│   │   ├── balance/page.tsx
│   │   ├── plan-comptable/page.tsx
│   │   ├── tiers/page.tsx
│   │   ├── factures/page.tsx
│   │   ├── factures/nouvelle/page.tsx
│   │   ├── factures/[id]/page.tsx
│   │   ├── achats/page.tsx
│   │   ├── tva/page.tsx
│   │   ├── tresorerie/page.tsx
│   │   ├── rapprochement/page.tsx
│   │   ├── immobilisations/page.tsx
│   │   ├── stocks/page.tsx
│   │   ├── paie/page.tsx
│   │   ├── paie/[id]/page.tsx
│   │   ├── budgets/page.tsx
│   │   ├── analytique/page.tsx
│   │   ├── cloture/page.tsx
│   │   ├── etats/page.tsx
│   │   ├── exports/page.tsx
│   │   ├── audit/page.tsx
│   │   ├── parametres/page.tsx
│   │   └── plus/page.tsx
│   └── api/redaction/compta/
│       ├── accounts/route.ts
│       ├── journals/route.ts
│       ├── entries/route.ts
│       ├── entries/[id]/route.ts
│       ├── entries/[id]/validate/route.ts
│       ├── entries/[id]/reverse/route.ts
│       ├── ledger/route.ts
│       ├── trial-balance/route.ts
│       ├── statements/balance-sheet/route.ts
│       ├── statements/income-statement/route.ts
│       ├── statements/cash-flow/route.ts
│       ├── third-parties/route.ts
│       ├── invoices/route.ts
│       ├── invoices/[id]/route.ts
│       ├── invoices/[id]/pdf/route.ts
│       ├── payments/route.ts
│       ├── bank-accounts/route.ts
│       ├── bank-statements/route.ts
│       ├── bank-statements/[id]/lines/route.ts
│       ├── reconciliations/route.ts
│       ├── assets/route.ts
│       ├── assets/[id]/depreciate/route.ts
│       ├── inventory/items/route.ts
│       ├── inventory/moves/route.ts
│       ├── payroll/batches/route.ts
│       ├── payroll/batches/[id]/route.ts
│       ├── payroll/batches/[id]/post/route.ts
│       ├── tax/declarations/route.ts
│       ├── budgets/route.ts
│       ├── closing/route.ts
│       ├── rh/reconciliation/route.ts
│       ├── exports/route.ts
│       ├── audit/route.ts
│       └── settings/route.ts
├── components/redaction/compta/
│   ├── compta-shell.tsx
│   ├── compta-dashboard.tsx
│   ├── compta-entry-form.tsx
│   ├── compta-table.tsx
│   ├── compta-filters.tsx
│   ├── compta-money.tsx
│   ├── compta-account-picker.tsx
│   ├── compta-journal-picker.tsx
│   ├── compta-balance-bar.tsx
│   ├── compta-statement.tsx
│   ├── compta-export-button.tsx
│   └── compta-empty-state.tsx
└── lib/redaction/compta/
    ├── authorization.ts
    ├── flags.ts
    ├── database.ts
    ├── money.ts
    ├── accounts.ts
    ├── journals.ts
    ├── entries.ts
    ├── ledger.ts
    ├── trial-balance.ts
    ├── statements.ts
    ├── third-parties.ts
    ├── invoices.ts
    ├── payments.ts
    ├── vat.ts
    ├── treasury.ts
    ├── reconciliation.ts
    ├── assets.ts
    ├── inventory.ts
    ├── payroll.ts
    ├── budgets.ts
    ├── closing.ts
    ├── fx.ts
    ├── numbering.ts
    ├── audit.ts
    ├── csv.ts
    ├── pdf.ts
    ├── rh-bridge.ts
    ├── rh-reconciliation.ts
    ├── validation.ts
    └── types.ts
```

### 6.4 Couches et responsabilités

| Couche | Responsabilité | Ne doit pas |
|---|---|---|
| Route API | Authentification, autorisation, validation, appeler le service, renvoyer JSON | Contenir la logique comptable |
| Service `lib/` | Règles métier, transactions, calculs | Accéder à `req`/`res` |
| Requêtes SQL | Lecture/écriture, contraintes | Masquer une règle métier |
| Composants | Affichage, formulaires, appels API | Calculer un solde légal |
| Migrations | Structure, contraintes, index, droits | Être réexécutées sans garde |

### 6.5 Transactions et concurrence

- Toute écriture validée est créée dans **une transaction** : insertion de l'en-tête, des lignes, du numéro, de l'audit, et mise à jour des soldes si nécessaire.
- Les opérations RH → compta utilisent une **clé d'idempotence** unique : `(source_type, source_id, source_version)`.
- Les numéros de pièces sont attribués sous verrou de ligne (`SELECT ... FOR UPDATE` sur `sequences`) dans la même transaction ; un rollback annule le numéro.
- Les lots de paie et les clôtures verrouillent les périodes concernées.
- Les écritures concurrentes sur le même compte ne posent pas de problème de solde (on calcule à la lecture), mais les rapprochements et clôtures doivent sérialiser.
- Aucun `UPSERT` silencieux sur une écriture validée.

### 6.6 Traitement en arrière-plan

- Les imports CSV, la génération d'états et les exports volumineux peuvent être asynchrones.
- Les rappels d'échéances (TVA, IS, paie, clôture) utilisent un secret de cron, comme le RH (`REDACTION_COMPTA_CRON_SECRET`).
- Aucun envoi automatique de déclaration officielle.
- Les notifications comptables restent en interne ; pas de notification au collaborateur pour une écriture comptable.

---

## 7. Modèle de données

### 7.1 Principes

- Toutes les tables ont `id uuid PRIMARY KEY`, `created_at timestamptz NOT NULL DEFAULT now()`, et, quand c'est utile, `updated_at`, `version`.
- Les montants sont `bigint` en centièmes, avec une devise `varchar(3)` contrainte à `CDF` ou `USD`.
- Les taux et quantités sont `numeric`, jamais `float`.
- Les dates d'opération sont `date` ; les horodatages sont `timestamptz`.
- Les tables d'audit et d'écritures validées sont en **ajout seul** (pas de `UPDATE`/`DELETE` applicatif).
- Les tables de paramètres sont versionnées et datées.
- Les clés étrangères vers le RH pointent vers des UUID ; aucune donnée RH n'est dupliquée sauf nécessité documentaire.
- Toutes les tables métier portent `entity_id` pour permettre le multi-entités.

### 7.2 Socle

| Table | Rôle | Colonnes clés / contraintes |
|---|---|---|
| `entities` | Sociétés | `name`, `legal_name`, `tax_id` (ID.NAT), `rccm`, `address`, `phone`, `email`, `functional_currency`, `fiscal_year_start`, `active`, `logo_asset_key` |
| `fiscal_years` | Exercices | `entity_id`, `code`, `start_date`, `end_date`, `status` (`open`, `closed`), `closed_at`, `version` ; unique `(entity_id, code)` |
| `periods` | Périodes mensuelles | `entity_id`, `fiscal_year_id`, `year`, `month`, `status` (`open`, `closed`), `closed_at` ; unique `(entity_id, year, month)` |
| `accounts` | Plan comptable | `entity_id`, `code`, `label`, `class` (1–9), `type` (`asset`, `liability`, `equity`, `income`, `expense`, `memo`), `normal_side`, `is_active`, `is_reconcilable`, `parent_id`, `is_leaf` ; unique `(entity_id, code)` |
| `journals` | Journaux | `entity_id`, `code`, `label`, `type` (`sales`, `purchases`, `bank`, `cash`, `mobile_money`, `payroll`, `misc`, `assets`, `inventory`, `tax`), `is_active`, `default_account_id` ; unique `(entity_id, code)` |
| `sequences` | Numérotation | `entity_id`, `scope` (`journal`, `invoice`, `payment`, `asset`, …), `scope_id`, `year`, `last_value` ; unique `(entity_id, scope, scope_id, year)` |
| `settings` | Paramètres | `entity_id`, `key`, `value jsonb`, `updated_by`, `updated_at` ; unique `(entity_id, key)` |
| `feature_settings` | Drapeaux en base | `feature_key`, `enabled`, `updated_by`, `updated_at` |
| `fx_rates` | Taux de change | `entity_id`, `date`, `from_currency`, `to_currency`, `rate numeric(18,8)`, `source`, `is_manual` ; unique `(entity_id, date, from_currency, to_currency)` |
| `cost_centers` | Centres de coûts | `entity_id`, `code`, `label`, `is_active` ; unique `(entity_id, code)` |
| `third_parties` | Tiers | `entity_id`, `kind` (`client`, `supplier`, `employee`, `tax_authority`, `bank`, `other`), `code`, `name`, `legal_name`, `tax_id`, `rccm`, `address`, `phone`, `email`, `currency`, `payment_terms_days`, `is_active`, `rh_collaborator_id` nullable |
| `audit_log` | Audit | `id bigint identity`, `entity_id`, `actor_id`, `actor_email`, `action`, `object_type`, `object_id`, `before jsonb`, `after jsonb`, `request_id`, `ip_hash`, `created_at` ; ajout seul |
| `attachments` | Pièces jointes | `entity_id`, `entry_id` nullable, `invoice_id` nullable, `document_type`, `file_name`, `mime_type`, `size_bytes`, `storage_key`, `sha256`, `uploaded_by`, `created_at` ; stockage privé |
| `imports` | Imports | `entity_id`, `kind`, `file_name`, `rows_total`, `rows_ok`, `rows_error`, `status`, `created_by`, `created_at` |

### 7.3 Écritures

| Table | Rôle | Colonnes clés / contraintes |
|---|---|---|
| `journal_entries` | En-tête d'écriture | `entity_id`, `journal_id`, `entry_number`, `entry_date`, `period_id`, `description`, `reference`, `source_type` (`manual`, `rh_payroll`, `rh_withdrawal`, `rh_adjustment`, `rh_opening`, `invoice`, `payment`, `bank`, `asset`, `inventory`, `closing`, `reversal`), `source_id`, `source_version`, `status` (`draft`, `posted`, `reversed`, `void`), `currency`, `total_debit_minor`, `total_credit_minor`, `posted_at`, `posted_by`, `reversal_of`, `reversed_by`, `version` ; unique `(entity_id, journal_id, entry_number)` ; unique `(entity_id, source_type, source_id, source_version)` quand renseigné |
| `journal_lines` | Lignes d'écriture | `entry_id`, `line_no`, `account_id`, `label`, `debit_minor`, `credit_minor`, `currency`, `fx_rate numeric(18,8)`, `amount_functional_minor`, `third_party_id` nullable, `cost_center_id` nullable, `due_date` nullable, `reconciliation_id` nullable, `tax_code_id` nullable, `is_reconciled` ; `CHECK ((debit_minor > 0) <> (credit_minor > 0))` ; `CHECK (debit_minor >= 0 AND credit_minor >= 0)` |

Contraintes et déclencheurs :

- `CHECK (total_debit_minor = total_credit_minor)` par devise, ou contrôle différé dans la transaction.
- Déclencheur interdisant la modification ou la suppression d'une écriture `posted`.
- Déclencheur interdisant la validation dans une période fermée.
- Déclencheur interdisant les lignes sans compte actif.
- Index sur `(entity_id, entry_date)`, `(entity_id, journal_id, entry_number)`, `(account_id, entry_date)`, `(third_party_id, entry_date)`, `(period_id)`, `(source_type, source_id)`.

### 7.4 Cycle ventes / achats

| Table | Rôle | Colonnes clés |
|---|---|---|
| `invoices` | Factures et avoirs | `entity_id`, `invoice_number`, `kind` (`customer_invoice`, `customer_credit_note`, `supplier_invoice`, `supplier_credit_note`, `proforma`), `third_party_id`, `issue_date`, `due_date`, `currency`, `status` (`draft`, `validated`, `sent`, `partially_paid`, `paid`, `cancelled`), `subtotal_minor`, `tax_amount_minor`, `total_minor`, `amount_paid_minor`, `notes`, `validated_at`, `validated_by` ; unique `(entity_id, invoice_number)` |
| `invoice_lines` | Lignes de facture | `invoice_id`, `line_no`, `account_id`, `description`, `quantity numeric(18,4)`, `unit_price_minor`, `discount_minor`, `tax_code_id`, `tax_amount_minor`, `total_minor` |
| `payments` | Règlements | `entity_id`, `payment_number`, `kind` (`customer_receipt`, `supplier_payment`, `payroll_payment`, `tax_payment`, `other`), `third_party_id`, `invoice_id` nullable, `payment_date`, `currency`, `amount_minor`, `method` (`bank`, `cash`, `mobile_money`, `check`, `other`), `bank_account_id` nullable, `reference`, `status` (`draft`, `validated`, `reconciled`, `cancelled`), `rh_withdrawal_id` nullable |
| `tax_codes` | Codes de taxe | `entity_id`, `code`, `label`, `rate numeric(7,4)`, `kind` (`vat_collected`, `vat_deductible`, `withholding`, `other`), `account_collected_id`, `account_deductible_id`, `effective_from`, `effective_to`, `is_active` |
| `tax_declarations` | Déclarations de travail | `entity_id`, `tax_code_id`, `period_id`, `due_date`, `status` (`draft`, `computed`, `validated`, `filed`, `paid`), `base_minor`, `tax_minor`, `credit_minor`, `amount_due_minor`, `filed_at`, `reference`, `notes` |
| `expense_reports` | Notes de frais | `entity_id`, `reference`, `employee_collaborator_id`, `date`, `currency`, `status` (`draft`, `submitted`, `validated`, `paid`, `rejected`), `total_minor`, `advance_minor`, `balance_minor`, `validated_by`, `validated_at` |
| `expense_report_lines` | Lignes de note de frais | `expense_report_id`, `line_no`, `date`, `category`, `description`, `account_id`, `amount_minor`, `tax_code_id`, `attachment_id` nullable |

### 7.5 Trésorerie et financements

| Table | Rôle | Colonnes clés |
|---|---|---|
| `bank_accounts` | Comptes bancaires, caisses, Mobile Money | `entity_id`, `label`, `kind` (`bank`, `cash`, `mobile_money`), `provider`, `bank_name`, `account_number_masked`, `account_number_encrypted` (optionnel), `currency`, `opening_balance_minor`, `is_active` |
| `bank_statements` | Relevés importés | `entity_id`, `bank_account_id`, `statement_date`, `opening_balance_minor`, `closing_balance_minor`, `source_file`, `imported_at`, `status` |
| `bank_statement_lines` | Lignes de relevé | `statement_id`, `line_no`, `date`, `description`, `amount_minor`, `currency`, `reference`, `matched_entry_id`, `matched_payment_id`, `status` (`unmatched`, `matched`, `ignored`), `match_confidence numeric(5,2)` |
| `reconciliations` | Rapprochements | `entity_id`, `bank_account_id`, `period_id`, `statement_id`, `start_date`, `end_date`, `status` (`draft`, `validated`, `closed`), `difference_minor`, `reconciled_at`, `reconciled_by` |
| `loans` | Emprunts et financements | `entity_id`, `reference`, `lender_name`, `kind` (`bank_loan`, `shareholder_loan`, `leasing`, `other`), `principal_minor`, `currency`, `start_date`, `end_date`, `interest_rate numeric(7,4)`, `status` (`active`, `closed`, `early_repaid`), `bank_account_id` nullable |
| `loan_schedules` | Échéanciers | `loan_id`, `installment_no`, `due_date`, `principal_minor`, `interest_minor`, `fees_minor`, `total_minor`, `paid_minor`, `status` (`pending`, `paid`, `overdue`) ; unique `(loan_id, installment_no)` |

### 7.6 Immobilisations et stocks

| Table | Rôle | Colonnes clés |
|---|---|---|
| `assets` | Registre des immobilisations | `entity_id`, `code`, `label`, `category`, `acquisition_date`, `acquisition_cost_minor`, `currency`, `residual_value_minor`, `useful_life_months`, `depreciation_method` (`linear`, `declining`), `depreciation_start`, `accumulated_depreciation_minor`, `status` (`active`, `disposed`, `fully_depreciated`), `disposal_date`, `disposal_amount_minor`, `asset_account_id`, `depreciation_account_id`, `expense_account_id` |
| `asset_depreciations` | Dotations | `asset_id`, `period_id`, `amount_minor`, `entry_id`, `status` ; unique `(asset_id, period_id)` |
| `inventory_items` | Articles | `entity_id`, `sku`, `label`, `unit`, `stock_account_id`, `expense_account_id`, `valuation_method` (`fifo`, `cmup`), `is_active` |
| `stock_moves` | Mouvements | `item_id`, `date`, `kind` (`in`, `out`, `adjustment`), `quantity numeric(18,4)`, `unit_cost_minor`, `total_cost_minor`, `reference`, `entry_id`, `third_party_id` |

### 7.7 Paie et intégration RH

| Table | Rôle | Colonnes clés |
|---|---|---|
| `payroll_batches` | Lots de paie | `entity_id`, `period_id`, `reference`, `status` (`draft`, `computed`, `validated`, `posted`, `reversed`), `currency`, `gross_minor`, `deductions_minor`, `net_minor`, `validated_by`, `validated_at`, `entry_id` |
| `payroll_batch_lines` | Lignes de paie | `batch_id`, `collaborator_id`, `rh_remuneration_id`, `rh_remuneration_version`, `gross_minor`, `social_employee_minor`, `ipr_minor`, `other_deductions_minor`, `net_minor`, `employer_charges_minor`, `account_net_id`, `account_social_id`, `account_ipr_id`, `account_expense_id` |
| `rh_posting_links` | Liaison idempotente RH → compta | `entity_id`, `source_type`, `source_id`, `source_version`, `entry_id`, `status`, `created_at` ; unique `(source_type, source_id, source_version)` |
| `opening_balance_lines` | Reprise d'ouverture | `entity_id`, `fiscal_year_id`, `account_id`, `currency`, `debit_minor`, `credit_minor`, `source`, `created_by` |
| `rh_reconciliation_runs` | Rapprochement RH/compta | `entity_id`, `period_id`, `currency`, `rh_balance_minor`, `accounting_balance_minor`, `difference_minor`, `status`, `created_at` |

### 7.8 Budgets et analytique

| Table | Rôle | Colonnes clés |
|---|---|---|
| `budgets` | Budgets | `entity_id`, `fiscal_year_id`, `label`, `status` (`draft`, `approved`, `closed`), `version` |
| `budget_lines` | Lignes budgétaires | `budget_id`, `account_id`, `cost_center_id` nullable, `period_id` nullable, `amount_minor`, `currency` |
| `cost_allocations` | Imputations analytiques | `entity_id`, `entry_line_id`, `cost_center_id`, `amount_minor`, `basis`, `created_at` |

### 7.9 Clôture

| Table | Rôle | Colonnes clés |
|---|---|---|
| `closing_runs` | Clôtures | `entity_id`, `fiscal_year_id`, `status` (`draft`, `checking`, `ready`, `closed`), `started_by`, `started_at`, `closed_by`, `closed_at`, `checklist jsonb` |
| `closing_checks` | Contrôles | `closing_run_id`, `code`, `label`, `status` (`ok`, `warning`, `blocking`), `details jsonb` |

### 7.10 Immuabilité et audit

- `journal_entries` et `journal_lines` validées : déclencheur `BEFORE UPDATE OR DELETE` qui lève une exception.
- `audit_log` : aucun `UPDATE`/`DELETE` applicatif ; déclencheur de protection.
- Les corrections passent par `journal_entries.reversal_of` et une nouvelle écriture.
- Les exports et consultations sensibles sont journalisés (qui, quoi, quand, filtres, nombre de lignes).
- Les journaux applicatifs ne contiennent ni montants détaillés, ni coordonnées bancaires, ni données de paie.

---

## 8. Règles métier et calculs

### 8.1 Écritures

1. Une écriture a un journal, une date, une période, une devise, une description et au moins deux lignes.
2. Chaque ligne a un compte, un libellé, un débit **ou** un crédit strictement positif, jamais les deux.
3. Le total débit = total crédit par devise. Une écriture multi-devises est autorisée seulement si chaque devise est équilibrée et si les montants fonctionnels sont renseignés.
4. Une écriture en brouillon peut être modifiée ou supprimée (si jamais validée).
5. Une écriture validée reçoit un numéro définitif, un horodatage et un auteur.
6. Une écriture validée ne peut pas être modifiée ; on crée une écriture inverse avec le motif obligatoire.
7. La date d'écriture doit appartenir à une période ouverte.
8. La validation d'une écriture est refusée si le compte est inactif, si la période est fermée, si l'écriture n'est pas équilibrée ou si l'utilisateur n'a pas le droit.
9. La suppression d'un brouillon est autorisée et journalisée.
10. Les écritures automatiques (paie, facture, paiement, clôture) ont un `source_type` et un `source_id` uniques.

### 8.2 Numérotation

- Un compteur par entité, par journal et par exercice.
- Attribution dans la transaction de validation.
- Aucun trou : si la transaction est annulée, le numéro est annulé avec elle.
- Format paramétrable, par défaut `{JOURNAL}-{AAAA}-{SEQ:6}`.
- Les factures ont une numérotation légale distincte, chronologique, sans trou, par entité et par série.
- Les avoirs ont une série distincte, mais restent traçables à la facture d'origine.

### 8.3 Montants et arrondis

- Unité minimale : centime (0,01) pour CDF et USD.
- Toute saisie est convertie en entier, jamais en flottant.
- Arrondi : demi-centime au-dessus, cohérent avec `rh/money.ts`.
- Les totaux de facture sont la somme des lignes, pas l'inverse.
- Les taxes sont calculées par ligne, puis additionnées.
- Les écarts d'arrondi sont affectés à une ligne de report explicite, jamais cachés.

### 8.4 Devises

- Chaque écriture a une devise principale ; chaque ligne a une devise.
- Les lignes en devise étrangère portent le taux et le montant fonctionnel.
- Aucun solde global ne mélange CDF et USD.
- Les balances sont ventilées par devise.
- Les écarts de change sont calculés à la clôture ou au règlement, selon une règle validée.
- Aucune conversion automatique sans taux daté et validé.

### 8.5 TVA

- Chaque ligne de facture porte un code de taxe.
- La TVA collectée et déductible est calculée par ligne.
- Les déclarations de travail agrègent par période et par code.
- Le crédit de TVA et le report sont gérés explicitement.
- Aucune déclaration n'est envoyée automatiquement.
- Les taux sont datés et versionnés.

### 8.6 Paie

- La paie se prépare en **lot** par période et par entité.
- Chaque ligne de lot est liée à une rémunération RH validée (`rh_remuneration_id`, `rh_remuneration_version`).
- Le lot comporte : brut, cotisations employé, IPR, autres retenues, net, charges employeur.
- Le net calculé doit correspondre à la rémunération RH validée. Tout écart bloque la validation et est signalé.
- Le module ne déduit jamais le brut à partir du net sans une fiche de paie saisie et validée.
- Les comptes de contrepartie (personnel, organismes sociaux, État, charges) sont paramétrables.
- Un lot ne peut être validé que par une personne différente de son créateur.
- Un lot déjà validé n'est pas réédité : on crée un nouveau lot correctif.
- Les paiements du personnel (retraits RH) génèrent des propositions d'écritures de règlement, jamais des paiements automatiques.

### 8.7 Factures et règlements

- Une facture validée génère une écriture dans le journal des ventes ou des achats.
- Un avoir génère une écriture inverse, liée à la facture d'origine.
- Un règlement valide génère une écriture de trésorerie.
- Un paiement partiel laisse un solde à payer.
- Une facture soldée ne peut pas recevoir un nouveau règlement sans dépassement contrôlé.
- Les factures et avoirs ont des mentions obligatoires à valider `[À VALIDER]`.
- Les PDF sont générés côté serveur, avec un filigrane « Brouillon » tant que la facture n'est pas validée.

### 8.8 Trésorerie et rapprochement

- Chaque compte bancaire, caisse ou Mobile Money a un compte de trésorerie.
- Les relevés sont importés en CSV avec un modèle de colonnes configurable.
- Le rapprochement rapproche les lignes de relevé des écritures et des paiements.
- Une ligne non rapprochée reste visible et doit être justifiée ou ignorée avec motif.
- Un rapprochement validé est verrouillé pour la période.
- Les frais bancaires sont enregistrés dans un compte de frais dédié.
- Les soldes intermédiaires de gestion sont signalés, jamais présentés comme un résultat officiel.

### 8.9 Immobilisations

- Chaque immobilisation a une fiche, une date d'acquisition, un coût, une valeur résiduelle, une durée et une méthode.
- Les amortissements sont calculés par période, avec prorata temporis si nécessaire.
- Une dotation est unique par immobilisation et par période.
- Une cession génère une écriture de cession et constate un gain ou une perte.
- Le registre est exportable.

### 8.10 Stocks

- Chaque article a un compte de stock et un compte de charge.
- Les entrées et sorties sont valorisées selon la méthode choisie (`FIFO` ou `CMUP`).
- Un inventaire physique génère des écritures d'ajustement.
- La valorisation est rapprochée du grand livre.
- Le module peut être désactivé si l'entreprise ne veut pas de stocks.

### 8.11 Budgets et analytique

- Un budget est une prévision par compte, période et éventuellement centre de coût.
- Le réalisé est comparé au budget.
- Les imputations analytiques sont traçables et réversibles.
- Aucun budget ne modifie les écritures comptables.

### 8.12 Clôture

Contrôles avant clôture :

- toutes les écritures sont équilibrées ;
- aucun brouillon non traité ;
- toutes les périodes sont fermées ;
- les rapprochements bancaires sont validés ;
- les dotations aux amortissements sont passées ;
- les régularisations de charges et produits sont passées ;
- la TVA est arrêtée et rapprochée ;
- la paie est validée et rapprochée du RH ;
- les écarts de change sont traités ;
- les comptes d'attente sont vidés ou justifiés ;
- le rapprochement RH/comptabilité est à zéro ou documenté.

Ensuite :

- écritures de clôture (amortissements, régularisations, TVA, change, impôt) ;
- calcul du résultat ;
- écriture de report à nouveau ;
- verrouillage de l'exercice ;
- édition des états ;
- archivage.

Aucune clôture ne supprime d'écriture. Une réouverture exige une nouvelle procédure, un motif et un audit.

### 8.13 Corrections et annulations

- Une écriture validée se corrige par **contre-passation** : nouvelle écriture inverse, liée à l'original, avec motif obligatoire.
- Une facture annulée reçoit un avoir, jamais une suppression.
- Un paiement annulé reçoit une écriture inverse.
- Un lot de paie annulé reçoit un lot correctif.
- Toutes les corrections sont auditées.

### 8.14 Idempotence et reprises

- Une rémunération RH validée ne peut générer qu'une seule écriture de paie par version.
- Si la version change, une nouvelle écriture est créée, l'ancienne est contre-passée si nécessaire.
- Un retrait RH payé ne peut générer qu'une seule écriture de règlement.
- Les imports CSV rejettent les doublons par empreinte (hash) et par référence.
- Les reprises d'ouverture ne sont pas rejouées deux fois.

### 8.15 Financements et emprunts

- Chaque emprunt a un contrat, un capital, un taux, une durée et un échéancier.
- Les intérêts sont calculés selon la méthode validée `[À VALIDER]` et enregistrés en charges financières.
- Le remboursement du capital réduit la dette ; les intérêts sont imputés à la période due.
- Une échéance payée génère une écriture de trésorerie et met à jour l'échéancier.
- Une échéance en retard est signalée, sans pénalité automatique.
- Un remboursement anticipé génère une écriture de clôture partielle, avec frais éventuels.
- Le rapprochement avec le relevé bancaire est obligatoire.

### 8.16 Notes de frais et avances

- Une note de frais est soumise par un collaborateur, validée par un responsable, puis payée.
- Chaque ligne a une catégorie, un compte de charge, une date, un montant et une pièce justificative.
- Une avance est enregistrée séparément et imputée sur la note de frais.
- Le solde (à rembourser ou à payer) est calculé et validé par un humain.
- Une note de frais rejetée n'est pas supprimée : elle est marquée et archivée.
- Les notes de frais sont rapprochées des paiements et des comptes de trésorerie.

---

## 9. Intégration avec le système RH

### 9.1 Principe directeur

Le **RH est la source des faits de paie et de paiement** ; la **comptabilité est la source des écritures**. Le module comptable lit le RH, ne l'écrit pas, et ne modifie jamais une rémunération, un retrait ou un ajustement RH.

Le pont se fait par :

- des vues PostgreSQL en lecture seule (`rh_*_view`) ;
- des fonctions serveur `rh-bridge.ts` ;
- une table de liaison `rh_posting_links` pour l'idempotence ;
- un rapprochement périodique `rh_reconciliation_runs`.

### 9.2 Correspondance des objets

| Objet RH | Table RH | Usage comptable | Écriture proposée |
|---|---|---|---|
| Collaborateur | `redaction_rh.collaborators` | Identification du tiers « personnel » | Aucune |
| Lien compte | `redaction_rh.account_links` | Vérifier l'identité, pas de duplication | Aucune |
| Rémunération validée | `redaction_rh.remunerations` | Charge de personnel et dette envers le personnel | Débit charges / crédit 421 et organismes/État |
| Retrait payé | `redaction_rh.withdrawals` | Règlement du personnel | Débit 421 / crédit trésorerie |
| Ajustement validé | `redaction_rh.balance_adjustments` | Correction de solde | Écriture paramétrable selon le motif |
| Solde initial | `redaction_rh.opening_balances` | Reprise d'ouverture et rapprochement | Aucune automatique ; rapprochement |
| Paiement historique | `redaction_rh.historical_payments` | Reprise historique | Aucune automatique ; revue |
| Moyen de paiement | `redaction_rh.payout_methods` | Rapprochement des destinations | Aucune |
| Paramètres d'organisation | `redaction_rh.organization_settings` | En-tête des factures et états | Aucune |
| Journal financier RH | `financial-ledger` (lecture) | Contrôle de cohérence | Aucune |

### 9.3 Flux paie — pas à pas

1. La RH valide une rémunération (`status='validated'`).
2. Le module comptable détecte la rémunération validée non encore liée (`rh_posting_links` sans entrée).
3. Il crée une **proposition** de lot de paie ou une proposition d'écriture, jamais une écriture définitive automatique par défaut.
4. Le comptable complète la fiche de paie : brut, cotisations, IPR, autres retenues, charges employeur.
5. Le système vérifie que le net correspond à la rémunération RH validée.
6. Le comptable valide le lot ; un second valideur peut être requis.
7. L'écriture est créée dans le journal `PA`, avec `source_type='rh_payroll'`, `source_id=rh_remuneration_id`, `source_version=version`.
8. La liaison est enregistrée dans `rh_posting_links`.
9. Toute modification ultérieure de la rémunération RH crée une nouvelle version et une nouvelle proposition, jamais une réécriture.

### 9.4 Flux retrait / paiement

1. La RH enregistre un retrait payé (`status='paid'`).
2. Le module comptable crée une proposition d'écriture de règlement.
3. Le comptable vérifie la date, la référence, le moyen et le compte de trésorerie.
4. L'écriture est validée : débit 421 / crédit 5xx (banque, caisse, Mobile Money).
5. La liaison est enregistrée avec `source_type='rh_withdrawal'`.
6. Un annulation RH ultérieure entraîne une écriture inverse, jamais une suppression.

### 9.5 Flux ajustement

1. La RH valide un ajustement (`credit` ou `debit`).
2. Le module comptable propose une écriture selon un **mapping configurable par motif**.
3. Par défaut :
   - crédit → débit charges / crédit 421 ;
   - débit → débit 421 / crédit charges ou compte d'écart.
4. Le motif et la pièce justificative sont obligatoires.
5. Un ajustement validé RH ne peut pas être supprimé ; une correction est un nouvel ajustement.

### 9.6 Reprise d'ouverture et cutover

- Fixer une **date de cutover** comptable (`compta_go_live_date`).
- Les rémunérations validées avant cette date sont **incluses dans le solde d'ouverture**, pas repostées.
- Les retraits payés avant cette date sont **inclus dans le solde d'ouverture**, pas repostés.
- Les soldes RH (`opening_balances`) servent de point de départ pour le rapprochement avec le compte 421.
- Le rapprochement d'ouverture est une **revue humaine** : écarts documentés, ventilation par devise, validation par un responsable.
- Aucun écart n'est automatiquement imputé à un compte de charges ou de produits sans décision.
- Un rapport de reprise est produit et archivé.

### 9.7 Rapprochement RH / comptabilité

À chaque période :

- solde RH par collaborateur et par devise : ouverture + rémunérations validées + crédits d'ajustement − débits d'ajustement − retraits payés ;
- solde comptable 421 par collaborateur et par devise ;
- comparaison, écarts, statut (`ok`, `warning`, `blocking`) ;
- les écarts ne sont jamais corrigés automatiquement ;
- un rapport est signé par le comptable.

### 9.8 Données personnelles et confidentialité

- Le module comptable ne lit que les colonnes RH nécessaires.
- Les noms des collaborateurs ne sont pas recopiés partout : on stocke l'UUID et, si nécessaire, un libellé daté pour les documents.
- Les coordonnées bancaires et Mobile Money ne sont jamais exposées dans les exports grand public.
- Les fiches de paie sont accessibles uniquement aux rôles habilités et au collaborateur concerné via le RH.
- Les exports expert-comptable sont journalisés et limités aux colonnes nécessaires.
- Aucune donnée de paie dans les logs, les URL, les titres de page ou les messages d'erreur.

### 9.9 Ce qu'il ne faut pas faire

- Ne pas créer une écriture comptable à partir d'un brouillon RH.
- Ne pas modifier une rémunération, un retrait ou un ajustement RH depuis la comptabilité.
- Ne pas additionner les devises.
- Ne pas reposter une rémunération déjà incluse dans l'ouverture.
- Ne pas automatiser un paiement.
- Ne pas exposer le grand livre au collaborateur.
- Ne pas dupliquer les données RH dans la comptabilité sans nécessité.

---

## 10. Périmètre fonctionnel et écrans

### 10.1 Espace `/compta`

| Route | Écran | Rôle minimal | Contenu |
|---|---|---|---|
| `/compta` | Tableau de bord | `compta_read` | Trésorerie, CA, charges, résultat, TVA, échéances, écritures à valider, alertes, ratios (marge, trésorerie nette, délai clients/fournisseurs) |
| `/compta/journal` | Journaux | `compta_read` | Liste des journaux, dernières écritures, filtres |
| `/compta/journal/[id]` | Écriture | `compta_read` | Détail, lignes, pièces, historique, actions |
| `/compta/grand-livre` | Grand livre | `compta_read` | Compte, période, mouvements, solde cumulé |
| `/compta/balance` | Balance | `compta_read` | Balance générale et auxiliaire, par devise |
| `/compta/plan-comptable` | Plan comptable | `compta_read` | Arbre des comptes, recherche, activation |
| `/compta/tiers` | Tiers | `compta_read` | Clients, fournisseurs, personnel, banques, État |
| `/compta/factures` | Factures | `compta_read` | Liste, statuts, échéances, exports |
| `/compta/factures/nouvelle` | Nouvelle facture | `compta_write` | Formulaire, lignes, taxes, aperçu |
| `/compta/factures/[id]` | Facture | `compta_read` | Détail, PDF, avoir, règlements |
| `/compta/achats` | Achats | `compta_read` | Factures fournisseurs, avoirs |
| `/compta/frais` | Notes de frais | `compta_read` | Notes, avances, validations, paiements |
| `/compta/tva` | TVA | `compta_read` | Collectée, déductible, déclarations de travail |
| `/compta/tresorerie` | Trésorerie | `compta_read` | Banques, caisses, Mobile Money, soldes |
| `/compta/financements` | Financements | `compta_read` | Emprunts, échéanciers, intérêts, remboursements |
| `/compta/rapprochement` | Rapprochement | `compta_bank` | Import, rapprochement, écarts |
| `/compta/immobilisations` | Immobilisations | `compta_read` | Registre, amortissements, cessions |
| `/compta/stocks` | Stocks | `compta_read` | Articles, mouvements, valorisation |
| `/compta/paie` | Paie | `compta_payroll` | Lots, fiches, rapprochement RH |
| `/compta/paie/[id]` | Lot de paie | `compta_payroll` | Lignes, contrôles, validation |
| `/compta/budgets` | Budgets | `compta_read` | Budgets, réalisé vs budget |
| `/compta/analytique` | Analytique | `compta_read` | Centres de coûts, imputations |
| `/compta/cloture` | Clôture | `compta_close` | Checklist, régularisations, verrouillage |
| `/compta/etats` | États | `compta_read` | Bilan, compte de résultat, TFT, annexe |
| `/compta/exports` | Exports | `compta_export` | CSV, PDF, exports expert-comptable |
| `/compta/audit` | Audit | `compta_audit` | Journal, filtres, export |
| `/compta/parametres` | Paramètres | `compta_settings` | Entités, exercices, journaux, taux, comptes |
| `/compta/plus` | Mon compte | `compta_read` | Profil, préférences, déconnexion |

### 10.2 Espace collaborateur `/mon-rh`

- Aucun accès au grand livre, aux journaux, à la balance, aux états ou aux écritures.
- Les écrans existants restent : rémunérations, reçus, relevés, retraits, documents.
- Si nécessaire, une vue « bulletin de paie » détaillée peut être ajoutée au RH, mais elle reste dans `/mon-rh`, pas dans `/compta`.
- Le collaborateur ne voit jamais les comptes, les taux, les écritures ou les autres collaborateurs.

### 10.3 Navigation

- Nouvel espace `/compta` avec son propre layout et sa navigation, réutilisant les composants mobiles du RH (`rh-mobile-kit`, `rh-section-shell`, `rh-table-controls`, `rh-form-modal`).
- Un lien depuis le tableau de bord RH vers `/compta` pour les rôles habilités.
- Un lien retour vers `/rh` ou `/`.
- Le menu se construit selon les capacités et les drapeaux, comme `rh-admin-nav.ts`.
- Les écrans de lecture seule n'affichent pas les actions d'écriture.
- Les écrans d'écriture affichent un bouton d'action fixé en bas sur mobile, comme les écrans RH.

### 10.4 Règles UX

- Français, vouvoiement, intitulés métier.
- Mobile d'abord, tablettes et ordinateur ensuite.
- Aucun montant dans le titre de page ou l'URL.
- États vides explicites : « Aucune écriture pour cette période », « Aucun relevé importé ».
- Erreurs compréhensibles : « Période fermée », « Écriture non équilibrée », « Droits insuffisants », « Base comptable non configurée ».
- Confirmation avant validation, clôture, annulation.
- Aucune action destructive sans motif.
- Les tableaux ont recherche, filtres, tri et pagination ; pas de défilement horizontal forcé sur mobile.
- Les formulaires de saisie d'écriture affichent en direct l'équilibre débit/crédit.
- Les montants sont affichés avec la devise, jamais mélangés.
- Les exports sont déclenchés par un bouton, avec un état de chargement et un message de confirmation.
- L'accessibilité : labels, focus visible, contrastes, navigation clavier, messages d'erreur associés aux champs.

---

## 11. API

### 11.1 Conventions

- Base : `/api/redaction/compta`.
- Authentification : JWT Rédaction + rôles comptables.
- Chaque route appelle `requireComptaPermission(...)` côté serveur.
- Contrôle d'origine via `REDACTION_COMPTA_ALLOWED_ORIGINS`.
- Réponses JSON, `Cache-Control: private, no-store`.
- Aucun détail SQL, aucune pile technique, aucune donnée personnelle dans les erreurs.
- `Idempotency-Key` obligatoire pour les créations sensibles (écriture, facture, paiement, lot de paie).
- Pagination par curseur, `limit` max 200.
- Filtres : dates, journal, compte, devise, statut, tiers, texte.
- Exports : `format=csv|pdf`, journalisés, protégés contre l'injection de formules.
- Limite de taille des corps de requête, comme le RH.

### 11.2 Endpoints

| Méthode | Route | Rôle | Description |
|---|---|---|---|
| GET | `/accounts` | `compta_read` | Plan comptable |
| POST | `/accounts` | `compta_settings` | Créer un compte |
| PATCH | `/accounts/[id]` | `compta_settings` | Modifier un compte |
| GET | `/journals` | `compta_read` | Journaux |
| GET | `/entries` | `compta_read` | Liste des écritures |
| POST | `/entries` | `compta_write` | Créer un brouillon |
| GET | `/entries/[id]` | `compta_read` | Détail |
| PATCH | `/entries/[id]` | `compta_write` | Modifier un brouillon |
| DELETE | `/entries/[id]` | `compta_write` | Supprimer un brouillon |
| POST | `/entries/[id]/validate` | `compta_validate` | Valider |
| POST | `/entries/[id]/reverse` | `compta_reverse` | Écriture inverse |
| GET | `/ledger` | `compta_read` | Grand livre |
| GET | `/trial-balance` | `compta_read` | Balance |
| GET | `/statements/balance-sheet` | `compta_read` | Bilan |
| GET | `/statements/income-statement` | `compta_read` | Compte de résultat |
| GET | `/statements/cash-flow` | `compta_read` | Tableau de flux de trésorerie |
| GET/POST | `/third-parties` | `compta_read` / `compta_write` | Tiers |
| GET/POST | `/invoices` | `compta_read` / `compta_write` | Factures |
| GET | `/invoices/[id]` | `compta_read` | Détail |
| POST | `/invoices/[id]/validate` | `compta_validate` | Valider |
| GET | `/invoices/[id]/pdf` | `compta_read` | PDF |
| GET/POST | `/payments` | `compta_read` / `compta_write` | Règlements |
| GET/POST | `/expense-reports` | `compta_read` / `compta_write` | Notes de frais |
| POST | `/expense-reports/[id]/validate` | `compta_validate` | Valider une note de frais |
| GET/POST | `/loans` | `compta_read` / `compta_write` | Emprunts |
| POST | `/loans/[id]/repay` | `compta_validate` | Enregistrer un remboursement |
| GET/POST | `/bank-accounts` | `compta_read` / `compta_bank` | Comptes de trésorerie |
| GET/POST | `/bank-statements` | `compta_bank` | Import de relevés |
| GET | `/bank-statements/[id]/lines` | `compta_bank` | Lignes |
| POST | `/reconciliations` | `compta_bank` | Rapprochement |
| GET/POST | `/assets` | `compta_read` / `compta_write` | Immobilisations |
| POST | `/assets/[id]/depreciate` | `compta_validate` | Amortissement |
| GET/POST | `/inventory/items` | `compta_read` / `compta_write` | Articles |
| GET/POST | `/inventory/moves` | `compta_read` / `compta_write` | Mouvements |
| GET/POST | `/payroll/batches` | `compta_payroll` | Lots de paie |
| GET | `/payroll/batches/[id]` | `compta_payroll` | Détail |
| POST | `/payroll/batches/[id]/post` | `compta_payroll` | Comptabiliser |
| GET/POST | `/tax/declarations` | `compta_read` / `compta_validate` | Déclarations de travail |
| GET/POST | `/budgets` | `compta_read` / `compta_write` | Budgets |
| POST | `/closing` | `compta_close` | Clôture |
| GET | `/rh/reconciliation` | `compta_read` | Rapprochement RH |
| GET | `/exports` | `compta_export` | Exports |
| GET | `/audit` | `compta_audit` | Audit |
| GET/POST | `/settings` | `compta_read` / `compta_settings` | Paramètres |

### 11.3 Codes d'erreur

| Code | Signification |
|---|---|
| 400 | Entrée invalide |
| 401 | Non authentifié |
| 403 | Droits insuffisants |
| 404 | Ressource introuvable |
| 409 | Conflit de version ou doublon |
| 422 | Règle métier violée (écriture non équilibrée, période fermée, écart de paie) |
| 423 | Période ou exercice verrouillé |
| 429 | Trop de requêtes |
| 503 | Service ou base indisponible |

### 11.4 Exports

- CSV : UTF-8 avec BOM, séparateur `;`, protection contre les formules (`=`, `+`, `-`, `@`, tabulation, retour chariot), nom de fichier daté, journalisation.
- PDF : génération serveur, en-tête de l'entité, référence, date, filigrane « Document de travail » pour les brouillons.
- Export expert-comptable : balance, grand livre, journaux, écritures, TVA, paie, immobilisations, rapprochements, avec un manifeste et un hash.
- Aucun export ne contient de données RH inutiles.

---

## 12. Sécurité, audit et confidentialité

### 12.1 Authentification et autorisation

- Authentification Rédaction obligatoire.
- Rôles comptables vérifiés côté serveur à chaque requête.
- Contrôle d'origine strict.
- Révocation immédiate des rôles.
- Aucune route comptable publique.
- Aucun jeton privilégié dans le navigateur.
- Aucun accès direct à Strapi pour la comptabilité.

### 12.2 Séparation des tâches et validation

- Créateur ≠ valideur.
- Créateur de lot ≠ valideur de lot.
- Concerné ≠ approbateur.
- Clôture = double confirmation.
- Toute exception est paramétrée, désactivée par défaut, journalisée et signalée.

### 12.3 Données sensibles

| Donnée | Classification | Mesures |
|---|---|---|
| Salaires et retenues | Très sensible | Accès restreint, masquage, audit, pas de logs |
| Coordonnées bancaires | Très sensible | Masquage, chiffrement au repos si possible, pas d'URL |
| Numéros de compte | Sensible | Masquage, dernier 4 chiffres seulement |
| Pièces justificatives | Sensible | Stockage privé, URL signées courtes, contrôle MIME |
| Écritures comptables | Interne | Accès par rôle, audit |
| États financiers | Confidentiel | Export contrôlé, filigrane, journalisation |
| Données RH | Personnel | Minimisation, vues limitées, pas de duplication |

### 12.4 Stockage des pièces

- Stockage privé, pas de dossier public.
- Contrôle de type (PDF, JPEG, PNG), taille maximale (5 Mo par défaut, paramétrable).
- Calcul d'empreinte SHA-256.
- URL signées courtes, révoquables.
- Pas d'analyse antivirus native : prévoir un contrôle ou un fournisseur avant usage réel `[À VALIDER]`.
- Durées de conservation et suppression à définir `[À VALIDER]`.

### 12.5 Journal d'audit

Événements à journaliser :

- création, modification, suppression d'un brouillon ;
- validation, annulation, contre-passation ;
- import de relevé, rapprochement ;
- création de facture, avoir, paiement ;
- lot de paie, validation, comptabilisation ;
- clôture, réouverture ;
- modification des paramètres, taux, comptes, rôles ;
- export, consultation de documents sensibles ;
- échec d'autorisation sur une ressource comptable.

Contenu : acteur, action, objet, avant/après (données minimales), identifiant de requête, horodatage. Pas de montants détaillés ni de données personnelles inutiles.

### 12.6 Sauvegardes et reprise

- Sauvegardes chiffrées, testées régulièrement.
- Point de reprise à une date/heure.
- Procédure de restauration documentée.
- Test de restauration avant mise en production.
- Conservation des exports et des journaux selon une politique validée.

### 12.7 Protection des exports

- CSV : neutraliser les formules, échapper les guillemets, forcer le texte, limiter les lignes.
- PDF : pas de script, pas de lien externe non maîtrisé, filigrane pour les brouillons.
- Téléchargements : contrôle d'autorisation à chaque requête, pas d'URL publique permanente.
- Journalisation de chaque export.

### 12.8 Checklist sécurité avant production

- [ ] Toutes les routes vérifient l'authentification et le rôle.
- [ ] Aucun accès direct à une autre entité ou à un autre dossier.
- [ ] Aucun identifiant devinable dans les URL.
- [ ] Contrôle d'origine actif.
- [ ] Limitation de débit active.
- [ ] Pas de secret dans le code, les logs ou le client.
- [ ] Base avec rôle applicatif minimal, pas de `DELETE`/`TRUNCATE`.
- [ ] Écritures validées immuables (déclencheurs).
- [ ] Audit en ajout seul.
- [ ] Sauvegardes chiffrées et restauration testée.
- [ ] Exports protégés et journalisés.
- [ ] Tests d'intrusion / revue de code.
- [ ] Procédure de réponse à incident.

---

## 13. Migrations, déploiement et drapeaux

### 13.1 Fichiers SQL prévus

| Fichier | Contenu |
|---|---|
| `docs/sql/compta-initial.sql` | Schéma, extension, tables socle, index de base |
| `docs/sql/compta-plan-comptable.sql` | Plan comptable de départ (classes 1–9), comptes proposés |
| `docs/sql/compta-journaux.sql` | Journaux, séquences, paramètres |
| `docs/sql/compta-ecritures.sql` | `journal_entries`, `journal_lines`, contraintes, déclencheurs |
| `docs/sql/compta-tiers-factures.sql` | Tiers, factures, lignes, paiements |
| `docs/sql/compta-tva.sql` | Codes de taxe, déclarations |
| `docs/sql/compta-tresorerie.sql` | Banques, caisses, Mobile Money, relevés, rapprochements |
| `docs/sql/compta-immobilisations.sql` | Immobilisations, amortissements |
| `docs/sql/compta-stocks.sql` | Articles, mouvements |
| `docs/sql/compta-paie-rh.sql` | Lots de paie, liaisons RH, rapprochement |
| `docs/sql/compta-budget.sql` | Budgets, analytique |
| `docs/sql/compta-cloture.sql` | Clôture, contrôles |
| `docs/sql/compta-audit.sql` | Audit, journalisation |
| `docs/sql/compta-indexes.sql` | Index de performance |
| `docs/sql/compta-grants.sql` | Droits du rôle applicatif, vues RH |

### 13.2 Ordre d'exécution

1. Sauvegarde complète.
2. `compta-initial.sql`.
3. `compta-plan-comptable.sql`.
4. `compta-journaux.sql`.
5. `compta-ecritures.sql`.
6. `compta-tiers-factures.sql`.
7. `compta-tva.sql`.
8. `compta-tresorerie.sql`.
9. `compta-immobilisations.sql`.
10. `compta-stocks.sql`.
11. `compta-paie-rh.sql`.
12. `compta-budget.sql`.
13. `compta-cloture.sql`.
14. `compta-audit.sql`.
15. `compta-indexes.sql`.
16. `compta-grants.sql`.
17. Vérification des droits effectifs.
18. Activation progressive des drapeaux.

Chaque script :

- est transactionnel (`BEGIN` / `COMMIT`) ;
- est exécuté **une seule fois** par un propriétaire ;
- ne modifie pas les tables RH existantes, sauf ajout de vues en lecture seule ;
- documente son retour arrière ;
- est testé sur une copie avant production.

### 13.3 Droits du rôle applicatif

- `USAGE` sur `redaction_compta`.
- `SELECT, INSERT, UPDATE` sur les tables métier autorisées.
- `SELECT, INSERT` sur les tables en ajout seul.
- `SELECT` sur les vues RH.
- Pas de `DELETE`, `TRUNCATE`, `ALTER`, `DROP`, `GRANT`.
- Pas de propriété des tables.
- Vérifier les droits avec `\dp` ou une requête `information_schema`.

### 13.4 Déploiement

- Le module est livré derrière `REDACTION_COMPTA_ENABLED=false`.
- Les sous-modules sont éteints par défaut.
- L'activation se fait par entité, après validation des migrations et des tests.
- Un runbook décrit : sauvegarde, migration, activation, vérification, retour arrière.
- Un environnement de préproduction avec une copie anonymisée est obligatoire.
- Aucune activation en production sans validation d'un expert-comptable et d'un responsable sécurité.

### 13.5 Supervision

- Journal des erreurs comptables.
- Alertes sur les écritures non équilibrées (ne devrait jamais arriver).
- Alertes sur les imports en échec.
- Alertes sur les rapprochements en retard.
- Tableau de bord des échéances fiscales.
- Suivi des exports volumineux.

---

## 14. Tests

### 14.1 Tests unitaires

- Équilibre débit/crédit.
- Rejet d'une ligne débit et crédit simultanés.
- Rejet d'un montant négatif ou nul.
- Calcul TVA par ligne et arrondi.
- Calcul d'amortissement linéaire et dégressif.
- Calcul CMUP/FIFO.
- Conversion de devise et montant fonctionnel.
- Numérotation sans trou.
- Période ouverte/fermée.
- Immuabilité d'une écriture validée.
- Contre-passation.
- Idempotence RH.
- Rapprochement RH/compta.
- Protection CSV.
- Matrice de permissions.
- Validation des entrées (types, longueurs, caractères).

### 14.2 Tests d'intégration

- Migration complète sur base vide.
- Contraintes SQL.
- Déclencheurs d'immuabilité.
- Transactions et rollback.
- Deux validations concurrentes du même lot de paie : une seule aboutit.
- Deux retraits RH concurrents : une seule écriture.
- Clôture concurrente : une seule aboutit.
- Lecture RH via vues, sans écriture.
- Restauration d'une sauvegarde.

### 14.3 Tests HTTP

- Accès anonyme refusé.
- Accès avec rôle insuffisant refusé.
- Accès à une autre entité refusé.
- Contrôle d'origine.
- Création, modification, validation, annulation.
- Export CSV et PDF.
- Pagination et filtres.
- Limitation de débit.
- Erreurs normalisées, sans fuite.

### 14.4 Tests de bout en bout

Scénarios :

1. Créer un client, une facture, la valider, encaisser, rapprocher.
2. Créer un fournisseur, une facture d'achat, payer, rapprocher.
3. Préparer un lot de paie, le rapprocher du RH, le valider, payer un retrait.
4. Importer un relevé bancaire, rapprocher, traiter les écarts.
5. Passer les amortissements, clôturer, produire le bilan et le compte de résultat.
6. Vérifier que le bilan et le compte de résultat tiennent avec la balance.
7. Vérifier que le rapprochement RH/compta est à zéro sur un jeu de données maîtrisé.

### 14.5 Tests de sécurité

- IDOR sur les identifiants.
- Accès direct à une URL d'export.
- Injection SQL.
- XSS dans les libellés.
- Injection de formules CSV.
- Téléchargement de fichier non autorisé.
- Rejeu de requête.
- Escalade de rôle.
- Fuite de données dans les logs.
- Énumération de comptes.

### 14.6 Tests de performance

- 100 000 lignes d'écritures.
- Grand livre sur un compte actif.
- Balance sur un exercice.
- Export volumineux.
- Index et temps de réponse.

### 14.7 Commandes

```bash
# Tests unitaires et d'intégration
node --conditions=react-server --import tsx --test tests/compta-*.test.mjs

# Tests HTTP, avec une base de test dédiée
RH_TEST_HTTP_URL=http://127.0.0.1:53001 node --test tests/compta-http-integration.test.mjs

# Typecheck
npm run typecheck --workspace=apps/redaction

# Build
npm run build --workspace=apps/redaction
```

---

## 15. Phasage

### Phase 0 — Cadrage et validation (pas de code)

Livrables :

- validation du référentiel OHADA applicable ;
- plan comptable de départ validé ;
- taux et barèmes confirmés ;
- devise fonctionnelle et gestion du change ;
- mapping RH/paie validé ;
- choix base unique ou base dédiée ;
- maquettes mobiles ;
- plan de migration et de cutover ;
- liste des risques.

Critère de sortie : un document signé par le responsable métier, l'expert-comptable et le responsable technique.

### Phase 1 — Socle comptable

- schéma, entités, exercices, périodes ;
- plan comptable, journaux ;
- écritures, lignes, numérotation ;
- grand livre, balance ;
- audit, permissions, drapeaux ;
- écran `/compta`, journal, grand livre, balance, plan comptable.

Critère de sortie : une écriture manuelle équilibrée peut être saisie, validée, retrouvée au grand livre et à la balance, avec audit.

### Phase 2 — Intégration RH / paie

- vues RH ;
- lots de paie ;
- propositions d'écritures de paie ;
- retraits, ajustements ;
- reprise d'ouverture ;
- rapprochement RH/compta.

Critère de sortie : une rémunération RH validée génère une proposition, le net réconcilie, l'écriture est validée sans doublon.

### Phase 3 — Ventes, achats, TVA

- tiers ;
- factures, avoirs ;
- paiements ;
- TVA collectée/déductible ;
- déclarations de travail.

Critère de sortie : une facture validée produit une écriture équilibrée, un encaissement rapproché, une déclaration TVA cohérente.

### Phase 4 — Trésorerie, financements et rapprochement

- banques, caisses, Mobile Money ;
- import CSV ;
- rapprochement ;
- frais bancaires ;
- emprunts, échéanciers, intérêts ;
- notes de frais et avances.

Critère de sortie : un relevé importé est rapproché, les écarts sont visibles, la période peut être verrouillée ; un échéancier d'emprunt est suivi ; une note de frais est validée et payée.

### Phase 5 — Immobilisations et stocks

- registre, amortissements, cessions ;
- articles, mouvements, valorisation.

Critère de sortie : une dotation aux amortissements est unique par période, une cession est enregistrée, un inventaire est valorisé.

### Phase 6 — Clôture et états

- checklist de clôture ;
- régularisations ;
- change ;
- report à nouveau ;
- bilan, compte de résultat, TFT, annexe.

Critère de sortie : la clôture est bloquée si un contrôle échoue ; les états tiennent avec la balance ; l'exercice est verrouillé.

### Phase 7 — Budgets et analytique

- budgets ;
- réalisé vs budget ;
- centres de coûts ;
- imputations.

Critère de sortie : un budget est comparé au réalisé, les imputations sont traçables.

### Phase 8 — Exports, durcissement et mise en production

- exports expert-comptable ;
- exports PDF/CSV ;
- revue sécurité ;
- tests de restauration ;
- formation ;
- activation progressive.

Critère de sortie : un expert-comptable peut travailler à partir des exports ; la sécurité est validée ; la production est activée par entité.

---

## 16. Critères d'acceptation

### Fonctionnels

- [ ] Une écriture est équilibrée par devise.
- [ ] Une écriture validée est immuable.
- [ ] Une correction se fait par écriture inverse avec motif.
- [ ] La numérotation est chronologique et sans trou.
- [ ] Les périodes fermées refusent les écritures.
- [ ] Le grand livre et la balance sont cohérents.
- [ ] Le bilan et le compte de résultat tiennent avec la balance.
- [ ] La TVA est calculée par ligne et par code.
- [ ] Une facture validée produit une écriture.
- [ ] Un règlement met à jour le solde de la facture.
- [ ] Un relevé bancaire peut être importé et rapproché.
- [ ] Un emprunt a un échéancier suivi et des intérêts enregistrés.
- [ ] Une note de frais est validée, imputée et payée.
- [ ] Une immobilisation est amortie une seule fois par période.
- [ ] Un stock est valorisé et ajusté.
- [ ] Un lot de paie réconcilie avec la rémunération RH.
- [ ] Un retrait RH payé génère une écriture de règlement unique.
- [ ] Un ajustement RH validé génère une écriture paramétrée.
- [ ] La reprise d'ouverture est rapprochée et documentée.
- [ ] Le rapprochement RH/compta est disponible par période et par devise.
- [ ] La clôture vérifie tous les contrôles.
- [ ] Les exports sont disponibles en CSV et PDF.

### Techniques

- [ ] Migrations testées sur base vide.
- [ ] Contraintes SQL et déclencheurs testés.
- [ ] Idempotence testée.
- [ ] Concurrence testée.
- [ ] Permissions testées.
- [ ] Contrôle d'origine testé.
- [ ] Limitation de débit testée.
- [ ] Aucun montant en flottant.
- [ ] Aucun secret côté client.
- [ ] Aucun accès direct à Strapi.
- [ ] Typecheck et build passent.
- [ ] Tests unitaires, intégration, HTTP et sécurité passent.

### Documentation

- [ ] Runbook de migration.
- [ ] Runbook de restauration.
- [ ] Guide administrateur.
- [ ] Guide comptable.
- [ ] Glossaire OHADA.
- [ ] Liste des hypothèses `[À VALIDER]`.
- [ ] Registre des risques.
- [ ] Procédure de clôture.
- [ ] Procédure de rapprochement RH/compta.

---

## 17. Livrables

1. **Code** : module `apps/redaction/src/lib/redaction/compta`, routes API, écrans `/compta`, composants.
2. **Migrations** : fichiers `docs/sql/compta-*.sql`, ordre d'exécution, droits, retour arrière.
3. **Tests** : `tests/compta-*.test.mjs`, fixtures, scénarios de bout en bout.
4. **Documentation** : `docs/compta-*.md` (guide, runbook, glossaire, hypothèses).
5. **Plan comptable** : fichier de données initial, importable et ajustable.
6. **Matrice de droits** : rôles, capacités, séparation des tâches.
7. **Rapport de sécurité** : revue, tests, résidus.
8. **Plan de cutover** : date, reprise, rapprochement, formation.
9. **Formation** : comptable, administrateur, auditeur.

---

## 18. Points à valider — décisions retenues pour WAB

Cette section remplace la liste de questions ouvertes par des **décisions fondées sur le fonctionnement actuel de WAB**, tel qu'il ressort du dépôt. Les points que le dépôt ne permet pas de trancher sont regroupés en 18.3 et doivent être confirmés par la direction, la finance ou l'expert-comptable.

### 18.1 Ce que le dépôt établit sur WAB

- **WAB est un média professionnel établi en RDC**, avec une rédaction et une production audiovisuelle : journalistes, cadreurs, monteurs, techniciens vidéo, présentateurs, animateurs, photographes (`docs/module-rh-redaction.md`, `docs/rh-prompt-rapport-mensuel.md`).
- **Les activités visibles dans le produit** : articles et rubriques, émissions et vidéos, chaîne YouTube, emplacements publicitaires, newsletter et abonnés (`apps/cms/src/api/`, `docs/architecture.md`). Ce sont des pistes de produits à facturer : publicité, production audiovisuelle, contenus, événements, partenariats.
- **Les rémunérations sont mensuelles**, en CDF ou USD, avec un montant de référence, saisies puis validées par l'administration (`docs/sql/rh-remunerations.sql`, `docs/module-rh-redaction.md`).
- **Les paiements passent par les retraits RH** : Mobile Money, virement, espèces ou autre. L'administration paie hors système, puis enregistre la date, le moyen et la référence ; aucun transfert automatique n'est prévu dans la version actuelle (`docs/sql/rh-retraits.sql`, `docs/module-rh-redaction.md`).
- **Les soldes initiaux et les ajustements sont déjà gérés** par collaborateur et par devise, avec rapprochement manuel (`docs/sql/rh-soldes-initiaux.sql`, `docs/sql/rh-ajustements.sql`).
- **Les rôles financiers existent** : `finance_manager` et `finance_viewer`, distincts des rôles RH (`docs/sql/rh-roles.sql`, `docs/sql/rh-role-views.sql`).
- **Les moyens et banques déjà prévus dans l'interface** : Airtel Money, Orange Money, M-Pesa, Africell Money, Rawbank, Equity BCDC, TMB, FBNBank, Access Bank, Standard Bank (`apps/redaction/src/lib/redaction/rh/organization.ts`).
- **L'identité de l'entreprise est centralisée** dans `redaction_rh.organization_settings` et `organization_assets` : nom, adresse, téléphone, e-mail, site, ID.NAT, RCCM, nom et titre du DG, signature, logo, sceau, en-tête et pied de page (`apps/redaction/src/lib/redaction/rh/organization.ts`, `docs/sql/rh-fiches.sql`).
- **La base RH est isolée** dans le schéma `redaction_rh`, avec un rôle applicatif restreint, des migrations manuelles et des sauvegardes (`docs/module-rh-redaction.md`).
- **Les documents RH sont en français**, avec l'identité visuelle WAB, et les signatures sont des images déclaratives, pas des signatures électroniques qualifiées (`docs/module-rh-redaction.md`).

### 18.2 Décisions retenues pour le module WAB

| # | Sujet | Décision retenue pour WAB | Fondement / remarque |
|---|---|---|---|
| 1 | **Multi-entités** | **Mono-entité WAB au départ.** Le modèle prévoit `entities`, mais une seule entité est créée et activée. | Un seul jeu de paramètres d'organisation et une seule marque dans le dépôt. Le multi-entités reste possible sans refonte si une seconde société est créée. |
| 2 | **Devise fonctionnelle** | **CDF comme devise fonctionnelle**, USD autorisé pour les opérations. Les deux devises restent séparées, sans conversion automatique. | Le RH gère déjà CDF et USD séparément, sans taux automatique (`docs/sql/rh-remunerations.sql`, `docs/module-rh-redaction.md`). |
| 3 | **Plan comptable** | **Plan OHADA de base, adapté aux activités média** : comptes auxiliaires pour publicité, production audiovisuelle, contenus, événements, YouTube et partenariats. | Le référentiel OHADA est applicable en RDC ; les activités du dépôt sont celles d'un média. Le plan exact est à valider avec l'expert-comptable. |
| 4 | **Taux** | **TVA 16 %, IS 30 %, IPR/INSS/ONEM/INPP selon les textes en vigueur**, tous paramétrés, datés et validés par l'expert-comptable. Aucun taux codé en dur. | Taux usuels en RDC ; le dépôt ne contient pas les taux effectivement appliqués par WAB. |
| 5 | **Régime de TVA** | **À confirmer par l'expert-comptable.** Le système gère mensuel, trimestriel, franchise et exonération. | Non documenté dans le dépôt. |
| 6 | **Paie** | **Le montant de référence validé dans le RH est le montant crédité au collaborateur et utilisé pour son solde ; ce n'est pas un brut légal.** La comptabilité ne recalcule pas de retenues non saisies. Si WAB veut un bulletin détaillé, une fiche de paie validée sera ajoutée au module. | Le RH indique explicitement que « le traitement de paie, les calculs légaux et les retenues n'existent pas » (`docs/module-rh-redaction.md`). |
| 7 | **Intégration paie** | **Proposition d'écriture à partir des rémunérations validées**, avec validation humaine. Pas d'écriture définitive automatique par défaut. | Le RH valide manuellement les rémunérations et prévoit aucun transfert automatique. |
| 8 | **Retraits** | **Les retraits RH payés sont la source des règlements du personnel.** La comptabilité enregistre le règlement ; elle ne déclenche pas le paiement. | `docs/sql/rh-retraits.sql`, `docs/module-rh-redaction.md`. |
| 9 | **Ajustements** | **Mapping configurable par motif.** Par défaut : crédit = charge/dette envers le personnel ; débit = réduction de la dette. Le motif et la pièce justificative sont obligatoires. | `docs/sql/rh-ajustements.sql` ; le traitement exact est à valider avec la finance. |
| 10 | **Reprise d'ouverture** | **Utiliser les soldes initiaux RH comme point de départ du rapprochement du compte 421.** Date de cutover à fixer ; aucune réécriture automatique des opérations antérieures. | `docs/sql/rh-soldes-initiaux.sql` ; le RH impose déjà un rapprochement manuel. |
| 11 | **Facturation** | **Créer et enregistrer les factures WAB** : publicité, production, contenus, événements, partenariats. Chaque facture validée génère une écriture. Prévoir un import CSV si WAB utilise déjà un outil externe. | Aucun module de facturation n'existe dans le dépôt ; les activités sont celles d'un média. |
| 12 | **Achats** | **Saisie manuelle et import CSV.** Pas d'API fournisseur dans le MVP. | Pas d'intégration fournisseur existante. |
| 13 | **Banques et Mobile Money** | **Comptes configurables.** Démarrer avec les comptes réellement utilisés par WAB. Mobile Money : Airtel, Orange, M-Pesa, Africell. Banques : Rawbank, Equity BCDC, TMB, FBNBank, Access Bank, Standard Bank. | Ces moyens sont déjà prévus dans l'interface RH (`organization.ts`). La liste exacte et les formats de relevés sont à fournir par la finance. |
| 14 | **Immobilisations** | **Registre activé**, amortissement linéaire par défaut, seuil de capitalisation et durées à définir. Concerne le matériel audiovisuel, informatique, mobilier et véhicules. | L'activité de production audiovisuelle implique des immobilisations. Les durées exactes sont à valider. |
| 15 | **Stocks** | **Désactivé par défaut.** Activer seulement si WAB a des stocks significatifs (consommables, marchandises, pièces). | Le dépôt ne contient pas de gestion de stocks ; l'activité principale est un média. |
| 16 | **Financements** | **Module livré mais désactivé par défaut.** Activer si WAB contracte des emprunts ou financements. | Non documenté dans le dépôt. |
| 17 | **Notes de frais** | **Module livré mais désactivé par défaut.** Activer si WAB rembourse des frais professionnels (déplacements, missions, cachets). | Non documenté dans le dépôt ; l'activité terrain peut le justifier. |
| 18 | **Budgets** | **Désactivé par défaut.** Activer si la direction veut un suivi budgétaire par compte, centre de coût ou projet. | Non documenté dans le dépôt. |
| 19 | **Analytique** | **Axes : équipe (RH), rubrique/émission (CMS), client/annonceur, projet de production.** | Le RH gère les équipes ; le CMS gère les rubriques et émissions ; les emplacements publicitaires identifient les annonceurs. |
| 20 | **Clôture** | **Exercice calendaire**, périodes mensuelles, clôture mensuelle par le comptable, clôture annuelle avec validation de la direction et de l'expert-comptable. | Rythme mensuel du RH ; exigence OHADA d'un exercice annuel. |
| 21 | **Exports** | **CSV et PDF.** Export expert-comptable avec balance, journaux, grand livre, TVA, paie, immobilisations et rapprochements. XLSX seulement si une bibliothèque est ajoutée et justifiée. | `jspdf` est déjà présent ; aucune bibliothèque XLSX dans le dépôt. |
| 22 | **Hébergement** | **Même instance PostgreSQL que le RH**, schéma `redaction_compta`, rôle applicatif distinct, vues RH en lecture seule. | Cohérent avec le modèle de sécurité du RH (`docs/module-rh-redaction.md`). |
| 23 | **Conservation** | **Aucune suppression par défaut.** Durées de conservation à fixer avec l'expert-comptable et le juriste. | Le module est en ajout seul ; la loi et les obligations de conservation sont à confirmer. |
| 24 | **Langue** | **Français uniquement.** | Toute l'application RH et les documents sont en français. |
| 25 | **Signature** | **Pas de signature électronique qualifiée.** Signatures et images déclaratives comme dans le RH ; factures et états signés par le DG (image ou impression). | Le RH précise que ses signatures ne sont pas qualifiées (`docs/module-rh-redaction.md`). |
| 26 | **Audit externe** | **Accès en lecture et exports pour l'expert-comptable ou le commissaire aux comptes**, avec le rôle `compta_auditor`. Aucun droit d'écriture. | Séparation des tâches et confidentialité. |
| 27 | **Formation** | **Finance, direction et administrateurs** formés par le responsable du projet ; support par le RSSI. | Gouvernance interne. |

### 18.3 Ce qui reste à confirmer, et par qui

| Point | Qui confirme | Pourquoi |
|---|---|---|
| Régime de TVA et taux exacts | Expert-comptable / DGI | Le dépôt ne contient pas le régime de WAB. |
| Liste des comptes bancaires et formats de relevés | Finance | Les logos sont là, pas les coordonnées ni les formats. |
| Date de cutover et soldes repris | Finance + expert-comptable | Les soldes initiaux RH existent, mais la date de bascule comptable n'est pas fixée. |
| Traitement comptable des ajustements par motif | Finance | Le RH stocke le motif, pas le compte comptable. |
| Existence d'un outil de facturation externe | Direction / Finance | Le dépôt n'a pas de module de facturation. |
| Seuil de capitalisation et durées d'amortissement | Expert-comptable | Le matériel audiovisuel a des durées spécifiques. |
| Activation des stocks, financements, budgets, notes de frais | Direction | Ces modules sont livrés mais désactivés par défaut. |
| Durées de conservation | Expert-comptable / Juriste | Obligations légales et archivage. |
| Dénomination sociale, ID.NAT, RCCM | Direction / Finance | Les valeurs par défaut du dépôt sont vides ; elles sont saisies dans Paramètres RH → Entreprise. |

### 18.4 Conséquence pour le MVP WAB

Le MVP retenu est donc :

- **mono-entité WAB**, devise fonctionnelle **CDF**, USD autorisé ;
- plan **OHADA adapté au média**, comptes auxiliaires publicité/production/événements/YouTube ;
- **paie RH en montant dû**, propositions d'écritures validées par un humain ;
- **facturation WAB** et **achats** en saisie/CSV ;
- **banques et Mobile Money** configurables ;
- **immobilisations activées** ;
- **stocks, financements, budgets et notes de frais livrés derrière drapeaux**, désactivés au départ ;
- **clôture mensuelle et annuelle**, exports CSV/PDF ;
- **analytique** par équipe, rubrique/émission, client et projet.

Les modules désactivés restent dans le code et les migrations, mais ne sont pas exposés tant que la direction ne les active pas. Cela évite de payer aujourd'hui la complexité de fonctionnalités que WAB n'utilise pas encore, sans fermer la porte à demain.

---

## 19. Interdictions et garde-fous

- Ne pas coder en dur un taux, un barème, un compte ou une échéance.
- Ne pas affirmer la conformité légale ou fiscale.
- Ne pas produire une déclaration officielle sans validation humaine.
- Ne pas supprimer une écriture validée.
- Ne pas modifier une écriture validée.
- Ne pas mélanger CDF et USD dans un solde.
- Ne pas convertir automatiquement sans taux daté.
- Ne pas créer une écriture à partir d'un brouillon RH.
- Ne pas laisser un créateur valider sa propre écriture ou son propre lot.
- Ne pas exposer de données comptables au collaborateur.
- Ne pas exposer de secret ou de jeton au navigateur.
- Ne pas utiliser Strapi pour les données comptables.
- Ne pas utiliser d'IA pour décider d'une écriture, d'un taux, d'une déclaration ou d'une clôture.
- Ne pas stocker de flottants pour les montants.
- Ne pas mettre de données sensibles dans les URL, les logs, les titres de page ou les messages d'erreur.
- Ne pas exporter de CSV sans protection contre les formules.
- Ne pas activer un sous-module en production sans migration, tests et validation.
- Ne pas réactiver un module désactivé sans vérifier les droits et les sauvegardes.

---

## 20. Annexe — exemples d'écritures

> Les comptes ci-dessous sont des **intitulés de démonstration**. Les numéros exacts sont fournis par le plan comptable importé et validé. Les montants sont des exemples, pas des règles.

### 20.1 Paie (exemple simplifié)

| Compte | Intitulé | Débit | Crédit |
|---|---|---|---|
| 6xx | Charges de personnel — salaires | 1 000,00 | |
| 421 | Personnel — rémunérations dues | | 800,00 |
| 431 | INSS (part employé) | | 50,00 |
| 432 | ONEM (part employé) | | 20,00 |
| 44x | État — IPR | | 130,00 |
| | **Total** | **1 000,00** | **1 000,00** |

Les charges employeur sont enregistrées en plus, dans un compte de charges dédié, avec la contrepartie au(x) compte(s) d'organismes sociaux. Les taux et assiettes sont `[À VALIDER]`.

### 20.2 Paiement d'un retrait RH

| Compte | Intitulé | Débit | Crédit |
|---|---|---|---|
| 421 | Personnel — rémunérations dues | 800,00 | |
| 5xx | Banque / caisse / Mobile Money | | 800,00 |

### 20.3 Facture client

| Compte | Intitulé | Débit | Crédit |
|---|---|---|---|
| 411 | Clients — factures à recevoir | 1 160,00 | |
| 7xx | Ventes / prestations | | 1 000,00 |
| 44x | TVA collectée | | 160,00 |

Le taux de TVA est un exemple ; il est paramétrable et `[À VALIDER]`.

### 20.4 Encaissement client

| Compte | Intitulé | Débit | Crédit |
|---|---|---|---|
| 5xx | Banque | 1 160,00 | |
| 411 | Clients — factures à recevoir | | 1 160,00 |

### 20.5 Dotation aux amortissements

| Compte | Intitulé | Débit | Crédit |
|---|---|---|---|
| 68x | Dotations aux amortissements | 100,00 | |
| 28x | Amortissements des immobilisations | | 100,00 |

### 20.6 Clôture — résultat

| Compte | Intitulé | Débit | Crédit |
|---|---|---|---|
| 7xx | Produits | X | |
| 6xx | Charges | | X |
| 12x | Résultat de l'exercice | écart | écart |

Le report à nouveau et les comptes exacts sont à valider avec l'expert-comptable.

---

## 21. Signature du prompt

Ce prompt est une **base de travail**. Il sera corrigé, complété et validé avant toute implémentation. La section 18.2 fixe les décisions retenues pour WAB ; la section 18.3 liste les derniers points à confirmer par la direction, la finance ou l'expert-comptable.

**Prochaine étape proposée :** confirmer les points de la section 18.3, puis demander à l'assistant IA un plan technique détaillé de la phase 1 (socle comptable), sans code, avant de lancer le développement.

---

## État d'implémentation (phase 1)

La **phase 1 (socle comptable)** est implémentée : schéma et migrations `docs/sql/compta-*.sql`, bibliothèque
`apps/redaction/src/lib/redaction/compta/`, routes `/api/redaction/compta/*`, écrans `/compta/*`, tests
`tests/compta-*.test.mjs`. Le détail, l'ordre de déploiement, les rôles, les drapeaux et les points restant
`[À VALIDER]` sont documentés dans [`module-comptabilite.md`](./module-comptabilite.md).

La **phase 2 (intégration RH / paie)** est également implémentée : lecture seule RH, lots de paie, propositions
d'écritures de paie, retraits payés, ajustements, reprise des soldes initiaux et rapprochement RH/comptabilité.
Les phases 3 à 8 ne sont pas implémentées. Aucune écriture RH n'est générée automatiquement sauf activation
explicite des drapeaux `autoPostPayroll` / `autoPostPayments`.

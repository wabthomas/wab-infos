-- Comptabilité WAB — entité, exercice 2026, plan comptable OHADA de départ et journaux.
-- À exécuter après compta-initial.sql, une seule fois, par un propriétaire de base.
-- Le plan comptable ci-dessous est une PROPOSITION de départ : il doit être validé
-- et ajusté par l'expert-comptable de WAB avant usage réel.
BEGIN;

-- Entité WAB. Les identifiants légaux (ID.NAT, RCCM) sont repris des paramètres RH
-- pour les documents ; ils peuvent aussi être renseignés ici pour les exports comptables.
INSERT INTO redaction_compta.entities (id, name, legal_name, functional_currency, fiscal_year_start, active)
VALUES (md5('compta-wab-entity')::uuid, 'Wab-infos', 'Wab-infos', 'CDF', '01-01', true)
ON CONFLICT (id) DO NOTHING;

-- Exercice 2026. Pour un autre exercice, adapter les dates et le code, ou utiliser
-- la fonction applicative de création d'exercice prévue en phase 1.
INSERT INTO redaction_compta.fiscal_years (id, entity_id, code, start_date, end_date, status)
SELECT md5('compta-wab-fiscal-year-2026')::uuid,
       e.id, '2026', DATE '2026-01-01', DATE '2026-12-31', 'open'
FROM redaction_compta.entities e
WHERE e.name = 'Wab-infos'
ON CONFLICT (entity_id, code) DO NOTHING;

-- Douze périodes mensuelles ouvertes.
INSERT INTO redaction_compta.periods (id, entity_id, fiscal_year_id, year, month, status)
SELECT md5('compta-wab-period-2026-' || lpad(m::text, 2, '0'))::uuid,
       e.id,
       fy.id,
       2026,
       m,
       'open'
FROM redaction_compta.entities e
JOIN redaction_compta.fiscal_years fy ON fy.entity_id = e.id AND fy.code = '2026'
CROSS JOIN generate_series(1, 12) AS m
WHERE e.name = 'Wab-infos'
ON CONFLICT (entity_id, year, month) DO NOTHING;

-- Plan comptable OHADA de départ. Les numéros sont indicatifs et paramétrables.
INSERT INTO redaction_compta.accounts (id, entity_id, code, label, class, type, normal_side, is_reconcilable, is_leaf)
SELECT md5('compta-wab-account-' || v.code)::uuid,
       e.id, v.code, v.label, v.class, v.type, v.normal_side, v.reconcilable, true
FROM (
  VALUES
    ('101','Capital social',1,'equity','credit',false),
    ('106','Réserves',1,'equity','credit',false),
    ('110','Report à nouveau',1,'equity','credit',false),
    ('120','Résultat de l’exercice',1,'equity','credit',false),
    ('151','Provisions pour risques et charges',1,'liability','credit',false),
    ('161','Emprunts et dettes financières',1,'liability','credit',true),
    ('211','Immobilisations incorporelles',2,'asset','debit',false),
    ('241','Immobilisations corporelles',2,'asset','debit',false),
    ('281','Amortissements des immobilisations',2,'asset','credit',false),
    ('311','Stocks de marchandises',3,'asset','debit',true),
    ('321','Stocks de matières et fournitures',3,'asset','debit',true),
    ('351','Stocks de produits finis',3,'asset','debit',true),
    ('401','Fournisseurs',4,'liability','credit',true),
    ('411','Clients',4,'asset','debit',true),
    ('421','Personnel — rémunérations dues',4,'liability','credit',true),
    ('431','INSS',4,'liability','credit',true),
    ('432','ONEM',4,'liability','credit',true),
    ('433','INPP',4,'liability','credit',true),
    ('441','État — IPR',4,'liability','credit',true),
    ('442','État — impôt sur les sociétés',4,'liability','credit',true),
    ('4451','TVA déductible',4,'asset','debit',true),
    ('4457','TVA collectée',4,'liability','credit',true),
    ('467','Débiteurs et créditeurs divers',4,'asset','debit',true),
    ('471','Comptes d’attente',4,'asset','debit',true),
    ('512','Banques',5,'asset','debit',true),
    ('531','Caisses',5,'asset','debit',true),
    ('54','Mobile Money',5,'asset','debit',true),
    ('601','Achats de marchandises',6,'expense','debit',false),
    ('611','Services extérieurs',6,'expense','debit',false),
    ('621','Autres services extérieurs',6,'expense','debit',false),
    ('631','Impôts, taxes et versements assimilés',6,'expense','debit',false),
    ('641','Charges de personnel',6,'expense','debit',false),
    ('651','Autres charges de gestion courante',6,'expense','debit',false),
    ('661','Charges financières',6,'expense','debit',false),
    ('681','Dotations aux amortissements et provisions',6,'expense','debit',false),
    ('701','Ventes de produits et services',7,'income','credit',false),
    ('711','Production vendue',7,'income','credit',false),
    ('721','Revenus des services',7,'income','credit',false),
    ('751','Autres produits de gestion courante',7,'income','credit',false),
    ('761','Produits financiers',7,'income','credit',false),
    ('781','Reprises sur amortissements et provisions',7,'income','credit',false),
    ('81','Comptes spéciaux',8,'memo','debit',false),
    ('91','Centres de coûts',9,'memo','debit',false)
) AS v(code, label, class, type, normal_side, reconcilable)
CROSS JOIN redaction_compta.entities e
WHERE e.name = 'Wab-infos'
ON CONFLICT (entity_id, code) DO NOTHING;

-- Journaux de base.
INSERT INTO redaction_compta.journals (id, entity_id, code, label, type, is_active)
SELECT md5('compta-wab-journal-' || v.code)::uuid,
       e.id, v.code, v.label, v.type, true
FROM (
  VALUES
    ('VE','Ventes','sales'),
    ('AC','Achats','purchases'),
    ('BQ','Banque','bank'),
    ('CA','Caisse','cash'),
    ('MM','Mobile Money','mobile_money'),
    ('PA','Paie','payroll'),
    ('OD','Opérations diverses','misc'),
    ('IM','Immobilisations','assets'),
    ('ST','Stocks','inventory'),
    ('TX','Taxes','tax')
) AS v(code, label, type)
CROSS JOIN redaction_compta.entities e
WHERE e.name = 'Wab-infos'
ON CONFLICT (entity_id, code) DO NOTHING;

-- Compte de trésorerie par défaut de chaque journal.
UPDATE redaction_compta.journals j
SET default_account_id = a.id
FROM redaction_compta.accounts a
WHERE a.entity_id = j.entity_id
  AND a.code = CASE j.code
    WHEN 'VE' THEN '701'
    WHEN 'AC' THEN '601'
    WHEN 'BQ' THEN '512'
    WHEN 'CA' THEN '531'
    WHEN 'MM' THEN '54'
    WHEN 'PA' THEN '421'
    WHEN 'OD' THEN '471'
    WHEN 'IM' THEN '241'
    WHEN 'ST' THEN '311'
    WHEN 'TX' THEN '4457'
  END
  AND j.entity_id = (SELECT id FROM redaction_compta.entities WHERE name = 'Wab-infos' LIMIT 1);

-- Drapeaux : le socle est activé, les sous-modules arrivent phase par phase.
INSERT INTO redaction_compta.feature_settings (feature_key, enabled, updated_by) VALUES
  ('comptaEnabled', true, 'bootstrap'),
  ('rolesEnabled', true, 'bootstrap'),
  ('payrollEnabled', false, 'bootstrap'),
  ('salesEnabled', false, 'bootstrap'),
  ('purchasesEnabled', false, 'bootstrap'),
  ('bankEnabled', false, 'bootstrap'),
  ('assetsEnabled', false, 'bootstrap'),
  ('inventoryEnabled', false, 'bootstrap'),
  ('budgetEnabled', false, 'bootstrap'),
  ('closingEnabled', false, 'bootstrap'),
  ('autoPostPayroll', false, 'bootstrap'),
  ('autoPostPayments', false, 'bootstrap'),
  ('allowSelfValidation', false, 'bootstrap')
ON CONFLICT (feature_key) DO NOTHING;

COMMIT;

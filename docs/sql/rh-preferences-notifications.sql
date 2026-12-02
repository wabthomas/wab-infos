-- Préférences de notifications RH par compte et par catégorie (révision 3 de l'onglet « Vous »).
-- Exécuter manuellement, après sauvegarde, après rh-initial.sql et rh-account-links.sql.
-- Ne jamais exécuter automatiquement en production.
-- Règle : une catégorie absente de la table est ACTIVÉE (comportement historique : tout est envoyé).
-- Une catégorie coupée arrête le push et l'e-mail ; la notification reste visible dans « Mes notifications ».
BEGIN;
CREATE TABLE IF NOT EXISTS redaction_rh.notification_preferences (
  account_email varchar(320) NOT NULL CHECK (account_email = lower(account_email)),
  category varchar(40) NOT NULL CHECK (category IN ('conges','prestations','paiements','documents','presence','contestations','chat','demandes_gestion')),
  enabled boolean NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_email, category)
);
COMMIT;

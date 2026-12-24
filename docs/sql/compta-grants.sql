-- Comptabilité WAB — droits du rôle applicatif.
-- À adapter : remplacer redaction_compta_app par le rôle PostgreSQL réel de l'application.
-- À exécuter par un propriétaire de base, après les migrations.
-- Le rôle ne doit jamais être propriétaire des tables et ne doit pas recevoir
-- DELETE, TRUNCATE, ALTER, DROP ni GRANT sur le schéma.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'redaction_compta_app') THEN
    EXECUTE 'GRANT USAGE ON SCHEMA redaction_compta TO redaction_compta_app';
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA redaction_compta TO redaction_compta_app';
    EXECUTE 'REVOKE TRUNCATE, ALTER, DROP ON ALL TABLES IN SCHEMA redaction_compta FROM redaction_compta_app';
    EXECUTE 'GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA redaction_compta TO redaction_compta_app';
  END IF;
END $$;

-- L'audit reste en ajout seul : le rôle applicatif ne peut ni le modifier ni le supprimer.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'redaction_compta_app') THEN
    EXECUTE 'REVOKE UPDATE, DELETE, TRUNCATE ON redaction_compta.audit_log FROM redaction_compta_app';
    EXECUTE 'GRANT SELECT, INSERT ON redaction_compta.audit_log TO redaction_compta_app';
  END IF;
END $$;

-- Phase 2 : lecture seule des données RH nécessaires à la comptabilisation.
-- Le rôle comptable ne doit jamais écrire dans redaction_rh.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'redaction_compta_app') THEN
    EXECUTE 'GRANT USAGE ON SCHEMA redaction_rh TO redaction_compta_app';
    EXECUTE 'GRANT SELECT ON redaction_rh.collaborators, redaction_rh.remunerations, redaction_rh.withdrawals, redaction_rh.balance_adjustments, redaction_rh.opening_balances TO redaction_compta_app';
    EXECUTE 'REVOKE INSERT, UPDATE, DELETE, TRUNCATE, ALTER, DROP ON redaction_rh.collaborators, redaction_rh.remunerations, redaction_rh.withdrawals, redaction_rh.balance_adjustments, redaction_rh.opening_balances FROM redaction_compta_app';
  END IF;
END $$;

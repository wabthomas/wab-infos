import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';

const readSql = (name) => readFile(new URL(`../docs/sql/${name}`, import.meta.url), 'utf8');

test('comptabilité : migrations, amorçage et invariants', async () => {
  const db = new PGlite();
  try {
    await db.exec(await readSql('compta-initial.sql'));
    await db.exec(await readSql('compta-plan-comptable.sql'));
    await db.exec(await readSql('compta-ecritures.sql'));
    await db.exec(await readSql('compta-indexes.sql'));

    const entity = (await db.query('SELECT id, functional_currency FROM redaction_compta.entities LIMIT 1')).rows[0];
    assert.ok(entity?.id);
    assert.equal(entity.functional_currency, 'CDF');

    const counts = (await db.query(`
      SELECT
        (SELECT COUNT(*)::int FROM redaction_compta.accounts) AS accounts,
        (SELECT COUNT(*)::int FROM redaction_compta.journals) AS journals,
        (SELECT COUNT(*)::int FROM redaction_compta.periods) AS periods,
        (SELECT COUNT(*)::int FROM redaction_compta.fiscal_years) AS fiscal_years,
        (SELECT COUNT(*)::int FROM redaction_compta.feature_settings) AS flags
    `)).rows[0];
    assert.equal(counts.accounts, 43);
    assert.equal(counts.journals, 10);
    assert.equal(counts.periods, 12);
    assert.equal(counts.fiscal_years, 1);
    assert.ok(counts.flags >= 13);

    const journal = (await db.query(
      "SELECT id FROM redaction_compta.journals WHERE code='OD' LIMIT 1",
    )).rows[0];
    const period = (await db.query(
      "SELECT id FROM redaction_compta.periods WHERE year=2026 AND month=1 LIMIT 1",
    )).rows[0];
    const accounts = (await db.query(
      "SELECT id, code FROM redaction_compta.accounts WHERE code IN ('241','471') ORDER BY code",
    )).rows;
    assert.equal(accounts.length, 2);
    const [charge, tva] = accounts;

    const entryId = randomUUID();
    await db.query(
      `INSERT INTO redaction_compta.journal_entries
         (id, entity_id, journal_id, entry_number, entry_date, period_id, description, source_type, status, currency, total_debit_minor, total_credit_minor, created_by)
       VALUES ($1,$2,$3,'BROUILLON-TEST','2026-01-15',$4,'Achat de mobilier de test','manual','draft','CDF',10000,10000,'test@wab-infos.com')`,
      [entryId, entity.id, journal.id, period.id],
    );
    await db.query(
      `INSERT INTO redaction_compta.journal_lines (id, entry_id, line_no, account_id, debit_minor, credit_minor, currency)
       VALUES ($1,$2,1,$3,10000,0,'CDF'), ($4,$2,2,$5,0,10000,'CDF')`,
      [randomUUID(), entryId, charge.id, randomUUID(), tva.id],
    );

    await assert.rejects(
      db.query(
        `INSERT INTO redaction_compta.journal_lines (id, entry_id, line_no, account_id, debit_minor, credit_minor, currency)
         VALUES ($1,$2,3,$3,100,0,'USD')`,
        [randomUUID(), entryId, charge.id],
      ),
      /devise de la ligne/i,
      'une ligne ne doit pas changer de devise par rapport à son écriture',
    );

    await db.query(
      `UPDATE redaction_compta.journal_lines SET debit_minor=9000 WHERE entry_id=$1 AND line_no=1`,
      [entryId],
    );
    await assert.rejects(
      db.query(
        `UPDATE redaction_compta.journal_entries SET status='posted', posted_at=now(), posted_by='test@wab-infos.com' WHERE id=$1`,
        [entryId],
      ),
      /non équilibrée/i,
      'la validation doit refuser des lignes déséquilibrées',
    );

    await db.query(
      `UPDATE redaction_compta.journal_lines SET debit_minor=10000 WHERE entry_id=$1 AND line_no=1`,
      [entryId],
    );
    await db.query(
      `UPDATE redaction_compta.journal_entries SET status='posted', posted_at=now(), posted_by='test@wab-infos.com' WHERE id=$1`,
      [entryId],
    );

    await assert.rejects(
      db.query(`UPDATE redaction_compta.journal_entries SET description='modifiée' WHERE id=$1`, [entryId]),
      /validée non modifiable/i,
      'une écriture validée ne doit pas être modifiée',
    );
    await assert.rejects(
      db.query(`DELETE FROM redaction_compta.journal_entries WHERE id=$1`, [entryId]),
      /non supprimable/i,
      'une écriture validée ne doit pas être supprimée',
    );
    await assert.rejects(
      db.query(`UPDATE redaction_compta.journal_lines SET label='modifiée' WHERE entry_id=$1`, [entryId]),
      /non modifiables/i,
      'les lignes validées ne doivent pas être modifiées',
    );

    const reversalId = randomUUID();
    await db.query(
      `INSERT INTO redaction_compta.journal_entries
         (id, entity_id, journal_id, entry_number, entry_date, period_id, description, reference, source_type, source_id, source_version, status, currency, total_debit_minor, total_credit_minor, created_by, posted_at, posted_by, reversal_of)
       VALUES ($1,$2,$3,'OD-2026-000002','2026-01-20',$4,'Contre-passation : Achat de mobilier de test','Erreur de compte','reversal',$5,1,'posted','CDF',10000,10000,'test@wab-infos.com',now(),'test@wab-infos.com',$6)`,
      [reversalId, entity.id, journal.id, period.id, entryId, entryId],
    );
    await db.query(
      `INSERT INTO redaction_compta.journal_lines (id, entry_id, line_no, account_id, debit_minor, credit_minor, currency)
       VALUES ($1,$2,1,$3,0,10000,'CDF'), ($4,$2,2,$5,10000,0,'CDF')`,
      [randomUUID(), reversalId, charge.id, randomUUID(), tva.id],
    );
    await db.query(
      `UPDATE redaction_compta.journal_entries SET status='reversed', reversed_by=$2, version=version+1, updated_at=now() WHERE id=$1`,
      [entryId, reversalId],
    );

    const totals = (await db.query(`
      SELECT SUM(l.debit_minor)::text AS debit, SUM(l.credit_minor)::text AS credit
        FROM redaction_compta.journal_lines l
        JOIN redaction_compta.journal_entries e ON e.id=l.entry_id
       WHERE e.status IN ('posted','reversed')
    `)).rows[0];
    assert.equal(totals.debit, totals.credit);
    assert.equal(BigInt(totals.debit), BigInt(20000));

    await db.query(`UPDATE redaction_compta.periods SET status='closed', closed_at=now() WHERE id=$1`, [period.id]);
    await assert.rejects(
      db.query(
        `INSERT INTO redaction_compta.journal_entries
           (id, entity_id, journal_id, entry_number, entry_date, period_id, description, source_type, status, currency, total_debit_minor, total_credit_minor, created_by)
         VALUES ($1,$2,$3,'OD-2026-000003','2026-01-25',$4,'Après clôture','manual','draft','CDF',100,100,'test@wab-infos.com')`,
        [randomUUID(), entity.id, journal.id, period.id],
      ),
      /Période comptable fermée/i,
      'une période fermée doit refuser les nouvelles écritures',
    );

    await db.query(
      `INSERT INTO redaction_compta.audit_log (entity_id, actor_email, action, object_type, object_id, after)
       VALUES ($1,'test@wab-infos.com','test','journal_entry',$2,'{"ok":true}'::jsonb)`,
      [entity.id, entryId],
    );
    await assert.rejects(
      db.query(`UPDATE redaction_compta.audit_log SET action='modifié' WHERE object_id=$1`, [entryId]),
      /append-only|audit/i,
      'le journal d’audit doit être en ajout seul',
    );

    // Réexécution des migrations : elles doivent rester sans erreur et préserver les données.
    await db.exec(await readSql('compta-initial.sql'));
    await db.exec(await readSql('compta-plan-comptable.sql'));
    await db.exec(await readSql('compta-ecritures.sql'));
    await db.exec(await readSql('compta-indexes.sql'));
    const afterRerun = (await db.query('SELECT COUNT(*)::int AS count FROM redaction_compta.journal_entries')).rows[0];
    assert.equal(afterRerun.count, 2);
  } finally {
    await db.close();
  }
});

test('comptabilité RH : correspondances et lots de paie', async () => {
  const db = new PGlite();
  try {
    await db.exec(await readSql('compta-initial.sql'));
    await db.exec(await readSql('compta-plan-comptable.sql'));
    await db.exec(await readSql('compta-ecritures.sql'));
    await db.exec(await readSql('compta-indexes.sql'));
    await db.exec(await readSql('compta-rh-posting-links.sql'));

    const entity = (await db.query('SELECT id FROM redaction_compta.entities LIMIT 1')).rows[0];
    const mappings = (await db.query('SELECT purpose FROM redaction_compta.account_mappings WHERE entity_id=$1 ORDER BY purpose', [entity.id])).rows;
    assert.equal(mappings.length, 8);
    assert.ok(mappings.some((row) => row.purpose === 'payroll_expense'));
    assert.ok(mappings.some((row) => row.purpose === 'payroll_payable'));
    assert.ok(mappings.some((row) => row.purpose === 'withdrawal_bank'));

    const first = randomUUID();
    await db.query(
      `INSERT INTO redaction_compta.payroll_batches (id, entity_id, period, currency, status, created_by)
       VALUES ($1,$2,'2026-01-01','CDF','draft','test@wab-infos.com')`,
      [first, entity.id],
    );
    await assert.rejects(
      db.query(
        `INSERT INTO redaction_compta.payroll_batches (id, entity_id, period, currency, status, created_by)
         VALUES ($1,$2,'2026-01-01','CDF','draft','test@wab-infos.com')`,
        [randomUUID(), entity.id],
      ),
      /payroll_batches_active_unique|duplicate key/i,
      'un seul lot actif par période et devise',
    );

    await db.query(`UPDATE redaction_compta.payroll_batches SET status='cancelled' WHERE id=$1`, [first]);
    await db.query(
      `INSERT INTO redaction_compta.payroll_batches (id, entity_id, period, currency, status, created_by)
       VALUES ($1,$2,'2026-01-01','CDF','draft','test@wab-infos.com')`,
      [randomUUID(), entity.id],
    );

    const second = (await db.query("SELECT id FROM redaction_compta.payroll_batches WHERE status='draft' LIMIT 1")).rows[0];
    const remunerationId = randomUUID();
    await db.query(
      `INSERT INTO redaction_compta.payroll_batch_lines (id, batch_id, remuneration_id, collaborator_id, amount_minor, currency, source_version)
       VALUES ($1,$2,$3,$4,1000,'CDF',1)`,
      [randomUUID(), second.id, remunerationId, randomUUID()],
    );
    await assert.rejects(
      db.query(
        `INSERT INTO redaction_compta.payroll_batch_lines (id, batch_id, remuneration_id, collaborator_id, amount_minor, currency, source_version)
         VALUES ($1,$2,$3,$4,1000,'CDF',1)`,
        [randomUUID(), second.id, remunerationId, randomUUID()],
      ),
      /duplicate key|unique/i,
      'une rémunération ne doit pas être lotie deux fois',
    );

    // Réexécution de la migration phase 2.
    await db.exec(await readSql('compta-rh-posting-links.sql'));
  } finally {
    await db.close();
  }
});

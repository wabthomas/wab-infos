import 'server-only';
import { Pool, type PoolClient } from 'pg';

let pool: Pool | undefined;

export function comptaConfigured(): boolean {
  return Boolean(process.env.REDACTION_COMPTA_DATABASE_URL || process.env.REDACTION_RH_DATABASE_URL);
}

export function db(): Pool {
  const connectionString = process.env.REDACTION_COMPTA_DATABASE_URL || process.env.REDACTION_RH_DATABASE_URL;
  if (!connectionString) throw new Error('Comptabilité non configurée');
  return (pool ??= new Pool({
    connectionString,
    max: Number(process.env.REDACTION_COMPTA_POOL_SIZE) || 4,
    connectionTimeoutMillis: 5000,
    options: '-c statement_timeout=15000',
  }));
}

export async function withComptaTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

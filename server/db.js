import 'dotenv/config';
import pg from 'pg';

const { Pool } = pg;

// Connects as non-superuser `erp_app` role so PostgreSQL strictly enforces FORCE RLS policies
export const pool = new Pool({
  connectionString: process.env.DATABASE_URL || 'postgres://erp_app:erp_app_secret@localhost:5432/school_erp',
  max: 15,
  idleTimeoutMillis: 30000,
});

/**
 * Executes a callback inside a transaction scoped strictly to a single tenant.
 * SET LOCAL resets automatically when the transaction commits or rolls back,
 * preventing cross-tenant context leaks across pooled connections.
 */
export async function withTenant(tenantId, fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.is_super_admin', 'false', true)`);
    await client.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [tenantId]);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Executes a callback inside a transaction with Super Admin RLS context.
 */
export async function withSuperAdmin(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.current_tenant_id', '', true)`);
    await client.query(`SELECT set_config('app.is_super_admin', 'true', true)`);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createPool, initSchema } from '../src/db.js';

function getSqlitePath() {
  const argIdx = process.argv.indexOf('--sqlite');
  if (argIdx !== -1 && process.argv[argIdx + 1]) {
    return path.resolve(process.argv[argIdx + 1]);
  }
  return path.resolve(process.env.SQLITE_PATH ?? path.join(process.cwd(), 'data', 'bank.db'));
}

async function main() {
  const sqlitePath = getSqlitePath();
  if (!fs.existsSync(sqlitePath)) {
    throw new Error(`SQLite database file not found at: ${sqlitePath}`);
  }

  const sqlite = new DatabaseSync(sqlitePath, { readOnly: true });
  const pool = createPool();

  try {
    await initSchema(pool);

    const accounts = sqlite
      .prepare(
        'SELECT id, account_number, holder_name, email, password_hash, balance_cents, created_at FROM accounts ORDER BY id ASC',
      )
      .all();

    const transactions = sqlite
      .prepare(
        `SELECT id, reference_id, type, from_account_id, to_account_id, amount_cents,
                sender_balance_after_cents, recipient_balance_after_cents, description, created_at
         FROM transactions ORDER BY id ASC`,
      )
      .all();

    const client = await pool.connect();
    let insertedAccounts = 0;
    let insertedTransactions = 0;

    try {
      await client.query('BEGIN');

      for (const acc of accounts) {
        const res = await client.query(
          `INSERT INTO accounts (id, account_number, holder_name, email, password_hash, balance_cents, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (id) DO NOTHING`,
          [
            acc.id,
            acc.account_number,
            acc.holder_name,
            acc.email,
            acc.password_hash,
            acc.balance_cents,
            acc.created_at,
          ],
        );
        insertedAccounts += res.rowCount ?? 0;
      }

      for (const tx of transactions) {
        const res = await client.query(
          `INSERT INTO transactions (
             id, reference_id, type, from_account_id, to_account_id, amount_cents,
             sender_balance_after_cents, recipient_balance_after_cents, description, created_at
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
           ON CONFLICT (id) DO NOTHING`,
          [
            tx.id,
            tx.reference_id,
            tx.type,
            tx.from_account_id,
            tx.to_account_id,
            tx.amount_cents,
            tx.sender_balance_after_cents,
            tx.recipient_balance_after_cents,
            tx.description,
            tx.created_at,
          ],
        );
        insertedTransactions += res.rowCount ?? 0;
      }

      await client.query(
        `SELECT setval(pg_get_serial_sequence('accounts', 'id'), COALESCE((SELECT MAX(id) FROM accounts), 1), true)`,
      );
      await client.query(
        `SELECT setval(pg_get_serial_sequence('transactions', 'id'), COALESCE((SELECT MAX(id) FROM transactions), 1), true)`,
      );

      await client.query('COMMIT');
      console.log(
        JSON.stringify({
          status: 'ok',
          sqlitePath,
          sourceAccounts: accounts.length,
          sourceTransactions: transactions.length,
          insertedAccounts,
          insertedTransactions,
        }),
      );
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  } finally {
    sqlite.close();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('SQLite-to-PostgreSQL migration failed:', err);
  process.exit(1);
});

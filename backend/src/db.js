import { Pool } from 'pg';

export function createPool(config = {}) {
  const connectionString = config.connectionString ?? process.env.DATABASE_URL;
  const sslEnabled =
    config.ssl ??
    (process.env.PGSSL === 'true' || process.env.PGSSLMODE === 'require');

  const poolConfig = connectionString
    ? {
        connectionString,
        ...(sslEnabled ? { ssl: { rejectUnauthorized: false } } : {}),
      }
    : {
        host: config.host ?? process.env.PGHOST ?? 'localhost',
        port: Number(config.port ?? process.env.PGPORT ?? 5432),
        user: config.user ?? process.env.PGUSER ?? 'vaultflow',
        password: config.password ?? process.env.PGPASSWORD ?? 'vaultflow',
        database: config.database ?? process.env.PGDATABASE ?? 'vaultflow',
        ...(sslEnabled ? { ssl: { rejectUnauthorized: false } } : {}),
      };

  return new Pool({
    ...poolConfig,
    max: config.max ?? Number(process.env.PGPOOL_MAX ?? 10),
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
  });
}

export async function initSchema(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS accounts (
      id SERIAL PRIMARY KEY,
      account_number VARCHAR(32) NOT NULL UNIQUE,
      holder_name VARCHAR(100) NOT NULL,
      email VARCHAR(255) NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      balance_cents BIGINT NOT NULL CHECK (balance_cents >= 0),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id SERIAL PRIMARY KEY,
      reference_id VARCHAR(64) NOT NULL UNIQUE,
      type VARCHAR(20) NOT NULL CHECK (type IN ('TRANSFER', 'DEPOSIT')),
      from_account_id INTEGER NULL REFERENCES accounts(id) ON DELETE RESTRICT,
      to_account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
      amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
      sender_balance_after_cents BIGINT NULL CHECK (sender_balance_after_cents IS NULL OR sender_balance_after_cents >= 0),
      recipient_balance_after_cents BIGINT NOT NULL CHECK (recipient_balance_after_cents >= 0),
      description VARCHAR(200) NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_accounts_email ON accounts(email);
    CREATE INDEX IF NOT EXISTS idx_accounts_number ON accounts(account_number);
    CREATE INDEX IF NOT EXISTS idx_transactions_from_account ON transactions(from_account_id);
    CREATE INDEX IF NOT EXISTS idx_transactions_to_account ON transactions(to_account_id);
    CREATE INDEX IF NOT EXISTS idx_transactions_created_at ON transactions(created_at DESC);
  `);
}

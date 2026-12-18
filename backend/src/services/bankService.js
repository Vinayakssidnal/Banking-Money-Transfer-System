import crypto from 'node:crypto';
import {
  ConflictError,
  InsufficientFundsError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../errors.js';
import { hashPassword, signToken, verifyPassword } from '../utils/auth.js';

function mapAccount(row) {
  const balanceCents = Number(row.balance_cents);
  return {
    id: row.id,
    accountNumber: row.account_number,
    holderName: row.holder_name,
    email: row.email,
    balanceCents,
    balance: Number((balanceCents / 100).toFixed(2)),
    createdAt:
      row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
  };
}

function mapTransaction(row, viewerAccountId) {
  const isDeposit = row.type === 'DEPOSIT';
  const isDebit = viewerAccountId !== undefined && row.from_account_id === viewerAccountId;

  const balanceAfterCents = isDebit
    ? row.sender_balance_after_cents
    : row.recipient_balance_after_cents;

  let direction = 'DEPOSIT';
  if (!isDeposit) {
    direction = isDebit ? 'DEBIT' : 'CREDIT';
  }

  const amountCents = Number(row.amount_cents);

  return {
    id: row.id,
    referenceId: row.reference_id,
    type: row.type,
    direction,
    fromAccountId: row.from_account_id,
    fromAccountNumber: row.from_account_number,
    fromHolderName: row.from_holder_name,
    toAccountId: row.to_account_id,
    toAccountNumber: row.to_account_number,
    toHolderName: row.to_holder_name,
    amountCents,
    amount: Number((amountCents / 100).toFixed(2)),
    balanceAfter:
      balanceAfterCents !== null && balanceAfterCents !== undefined
        ? Number((Number(balanceAfterCents) / 100).toFixed(2))
        : null,
    description: row.description,
    createdAt:
      row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
  };
}

export function toCents(amount, allowZero = false) {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) {
    throw new ValidationError('Amount must be a valid finite number.');
  }
  if (allowZero ? amount < 0 : amount <= 0) {
    throw new ValidationError(
      allowZero ? 'Amount cannot be negative.' : 'Amount must be greater than zero.',
    );
  }
  const rounded = Math.round(amount * 100);
  if (Math.abs(amount * 100 - rounded) > 1e-6) {
    throw new ValidationError('Amount cannot have more than 2 decimal places.');
  }
  if (!allowZero && rounded <= 0) {
    throw new ValidationError('Amount must be at least $0.01.');
  }
  return rounded;
}

function generateAccountNumber() {
  return Array.from({ length: 12 }, () => crypto.randomInt(0, 10)).join('');
}

function generateReferenceId() {
  const suffix = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `TXN-${Date.now().toString(36).toUpperCase()}-${suffix}`;
}

const TRANSACTION_SELECT_SQL = `
  SELECT
    t.id,
    t.reference_id,
    t.type,
    t.from_account_id,
    fa.account_number AS from_account_number,
    fa.holder_name AS from_holder_name,
    t.to_account_id,
    ta.account_number AS to_account_number,
    ta.holder_name AS to_holder_name,
    t.amount_cents,
    t.sender_balance_after_cents,
    t.recipient_balance_after_cents,
    t.description,
    t.created_at
  FROM transactions t
  LEFT JOIN accounts fa ON fa.id = t.from_account_id
  INNER JOIN accounts ta ON ta.id = t.to_account_id
`;

export class BankService {
  constructor(pool) {
    this.pool = pool;
  }

  async getAccountById(id) {
    if (!Number.isInteger(id) || id <= 0) {
      throw new ValidationError('Account ID must be a positive integer.');
    }
    const { rows } = await this.pool.query(
      'SELECT id, account_number, holder_name, email, balance_cents, created_at FROM accounts WHERE id = $1',
      [id],
    );

    if (rows.length === 0) {
      throw new NotFoundError(`Account #${id} not found.`);
    }
    return mapAccount(rows[0]);
  }

  async listRecipients(excludeAccountId) {
    const { rows } = await this.pool.query(
      'SELECT id, account_number, holder_name, email FROM accounts WHERE id != $1 ORDER BY holder_name ASC',
      [excludeAccountId],
    );
    return rows.map((row) => ({
      id: row.id,
      accountNumber: row.account_number,
      holderName: row.holder_name,
      email: row.email,
    }));
  }

  async registerAccount(input) {
    const holderName = String(input.holderName ?? '').trim();
    const email = String(input.email ?? '').trim().toLowerCase();
    const password = String(input.password ?? '');

    if (holderName.length < 2 || holderName.length > 100) {
      throw new ValidationError('Account holder name must be between 2 and 100 characters.');
    }
    if (!email || !email.includes('@')) {
      throw new ValidationError('A valid email address is required.');
    }
    if (password.length < 6) {
      throw new ValidationError('Password must be at least 6 characters.');
    }

    const initialBalanceCents = toCents(input.initialBalance ?? 0, true);
    const accountNumber = generateAccountNumber();
    const passwordHash = hashPassword(password);

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      const existing = await client.query('SELECT id FROM accounts WHERE email = $1', [email]);
      if (existing.rows.length > 0) {
        throw new ConflictError('An account with this email already exists.');
      }

      const { rows } = await client.query(
        `INSERT INTO accounts (account_number, holder_name, email, password_hash, balance_cents)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, account_number, holder_name, email, balance_cents, created_at`,
        [accountNumber, holderName, email, passwordHash, initialBalanceCents],
      );

      const account = mapAccount(rows[0]);

      if (initialBalanceCents > 0) {
        await client.query(
          `INSERT INTO transactions (
             reference_id, type, from_account_id, to_account_id, amount_cents,
             sender_balance_after_cents, recipient_balance_after_cents, description
           )
           VALUES ($1, 'DEPOSIT', NULL, $2, $3, NULL, $4, $5)`,
          [
            generateReferenceId(),
            account.id,
            initialBalanceCents,
            initialBalanceCents,
            'Opening account deposit',
          ],
        );
      }

      await client.query('COMMIT');

      const token = signToken({
        accountId: account.id,
        email: account.email,
        holderName: account.holderName,
      });

      return { token, account };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      if (error?.code === '23505') {
        throw new ConflictError('An account with this email already exists.');
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async login(input) {
    const email = String(input.email ?? '').trim().toLowerCase();
    const password = String(input.password ?? '');

    if (!email || !password) {
      throw new ValidationError('Email and password are required.');
    }

    const { rows } = await this.pool.query(
      'SELECT id, account_number, holder_name, email, password_hash, balance_cents, created_at FROM accounts WHERE email = $1',
      [email],
    );

    const row = rows[0];
    if (!row || !verifyPassword(password, row.password_hash)) {
      throw new UnauthorizedError('Invalid email or password.');
    }

    const account = mapAccount(row);
    const token = signToken({
      accountId: account.id,
      email: account.email,
      holderName: account.holderName,
    });

    return { token, account };
  }

  async depositMoney({ accountId, amount, description }) {
    const amountCents = toCents(amount, false);
    const note = String(description ?? '').trim().slice(0, 200) || 'Account deposit';

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      const { rows: accountRows } = await client.query(
        'SELECT id, balance_cents FROM accounts WHERE id = $1 FOR UPDATE',
        [accountId],
      );

      if (accountRows.length === 0) {
        throw new NotFoundError(`Account #${accountId} not found.`);
      }

      const newBalanceCents = Number(accountRows[0].balance_cents) + amountCents;
      const depositUpdate = await client.query(
        'UPDATE accounts SET balance_cents = $1 WHERE id = $2',
        [newBalanceCents, accountId],
      );
      if (depositUpdate.rowCount !== 1) {
        throw new Error(`Expected 1 updated account row during deposit, got ${depositUpdate.rowCount}`);
      }

      const { rows: txInsertRows } = await client.query(
        `INSERT INTO transactions (
           reference_id, type, from_account_id, to_account_id, amount_cents,
           sender_balance_after_cents, recipient_balance_after_cents, description
         )
         VALUES ($1, 'DEPOSIT', NULL, $2, $3, NULL, $4, $5)
         RETURNING id`,
        [generateReferenceId(), accountId, amountCents, newBalanceCents, note],
      );

      const txId = txInsertRows[0].id;
      await client.query('COMMIT');

      const { rows: txRows } = await this.pool.query(
        `${TRANSACTION_SELECT_SQL} WHERE t.id = $1`,
        [txId],
      );

      return {
        transaction: mapTransaction(txRows[0], accountId),
        account: await this.getAccountById(accountId),
        transactions: await this.listTransactions(accountId),
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }

  async listTransactions(accountId, directionFilter) {
    await this.getAccountById(accountId);
    const { rows } = await this.pool.query(
      `${TRANSACTION_SELECT_SQL}
       WHERE t.from_account_id = $1 OR t.to_account_id = $1
       ORDER BY t.id DESC`,
      [accountId],
    );

    const mapped = rows.map((row) => mapTransaction(row, accountId));
    if (directionFilter && ['DEPOSIT', 'CREDIT', 'DEBIT'].includes(directionFilter)) {
      return mapped.filter((tx) => tx.direction === directionFilter);
    }
    return mapped;
  }

  async transferMoney({ fromAccountId, recipientIdentifier, toAccountId, amount, description }) {
    const amountCents = toCents(amount, false);
    const note = String(description ?? '').trim().slice(0, 200) || 'Account transfer';

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      // Resolve recipient account ID before acquiring row locks
      let resolvedToId = toAccountId ?? null;
      if (resolvedToId === null && recipientIdentifier) {
        const clean = String(recipientIdentifier).trim();
        const { rows: foundRows } = await client.query(
          'SELECT id FROM accounts WHERE LOWER(email) = LOWER($1) OR account_number = $1 LIMIT 1',
          [clean],
        );
        if (foundRows.length > 0) {
          resolvedToId = foundRows[0].id;
        }
      }

      if (!resolvedToId) {
        throw new NotFoundError('Recipient account not found.');
      }

      if (resolvedToId === fromAccountId) {
        throw new ValidationError('Source and destination accounts must be different.');
      }

      // Deterministic ascending lock order prevents deadlocks under concurrent transfers
      const lockIds = [fromAccountId, resolvedToId].sort((a, b) => a - b);
      const { rows: lockedRows } = await client.query(
        `SELECT id, account_number, holder_name, email, balance_cents
         FROM accounts
         WHERE id = ANY($1::int[])
         ORDER BY id ASC
         FOR UPDATE`,
        [lockIds],
      );

      const fromRow = lockedRows.find((r) => r.id === fromAccountId);
      if (!fromRow) {
        throw new NotFoundError(`Source account #${fromAccountId} not found.`);
      }

      const toRow = lockedRows.find((r) => r.id === resolvedToId);
      if (!toRow) {
        throw new NotFoundError('Recipient account not found.');
      }

      const senderBalanceCents = Number(fromRow.balance_cents);
      const recipientBalanceCents = Number(toRow.balance_cents);

      if (senderBalanceCents < amountCents) {
        const available = (senderBalanceCents / 100).toFixed(2);
        const requested = (amountCents / 100).toFixed(2);
        throw new InsufficientFundsError(
          `Insufficient balance. Available: $${available}, Requested: $${requested}.`,
        );
      }

      const newSenderBalance = senderBalanceCents - amountCents;
      const newRecipientBalance = recipientBalanceCents + amountCents;

      const senderUpdate = await client.query(
        'UPDATE accounts SET balance_cents = $1 WHERE id = $2',
        [newSenderBalance, fromRow.id],
      );
      if (senderUpdate.rowCount !== 1) {
        throw new Error(`Expected 1 updated sender row, got ${senderUpdate.rowCount}`);
      }

      const recipientUpdate = await client.query(
        'UPDATE accounts SET balance_cents = $1 WHERE id = $2',
        [newRecipientBalance, toRow.id],
      );
      if (recipientUpdate.rowCount !== 1) {
        throw new Error(`Expected 1 updated recipient row, got ${recipientUpdate.rowCount}`);
      }

      const { rows: txInsertRows } = await client.query(
        `INSERT INTO transactions (
           reference_id, type, from_account_id, to_account_id, amount_cents,
           sender_balance_after_cents, recipient_balance_after_cents, description
         )
         VALUES ($1, 'TRANSFER', $2, $3, $4, $5, $6, $7)
         RETURNING id`,
        [
          generateReferenceId(),
          fromRow.id,
          toRow.id,
          amountCents,
          newSenderBalance,
          newRecipientBalance,
          note,
        ],
      );

      const txId = txInsertRows[0].id;
      await client.query('COMMIT');

      const { rows: txRows } = await this.pool.query(
        `${TRANSACTION_SELECT_SQL} WHERE t.id = $1`,
        [txId],
      );

      return {
        transaction: mapTransaction(txRows[0], fromRow.id),
        fromAccount: await this.getAccountById(fromRow.id),
        toAccount: {
          id: toRow.id,
          accountNumber: toRow.account_number,
          holderName: toRow.holder_name,
        },
        transactions: await this.listTransactions(fromRow.id),
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }

  async seedDemoDataIfEmpty() {
    // Seed only the known demo identities that are missing. Never reset or
    // overwrite existing accounts, balances, passwords, or user transactions.
    const demoAccounts = [
      {
        key: 'alice',
        holderName: 'Alice Johnson',
        email: 'alice@vaultflow.dev',
        password: 'Password123!',
        initialBalance: 5000,
      },
      {
        key: 'bob',
        holderName: 'Bob Martinez',
        email: 'bob@vaultflow.dev',
        password: 'Password123!',
        initialBalance: 2500,
      },
      {
        key: 'carol',
        holderName: 'Carol Chen',
        email: 'carol@vaultflow.dev',
        password: 'Password123!',
        initialBalance: 1200,
      },
    ];

    const seeded = {};
    for (const demo of demoAccounts) {
      const { rows } = await this.pool.query(
        'SELECT id FROM accounts WHERE email = $1',
        [demo.email],
      );
      if (rows.length > 0) {
        seeded[demo.key] = { id: rows[0].id };
        continue;
      }

      const { account } = await this.registerAccount(demo);
      seeded[demo.key] = account;
    }

    const sampleTransfers = [
      {
        fromAccountId: seeded.alice.id,
        toAccountId: seeded.bob.id,
        amount: 350,
        description: 'Monthly rent split',
      },
      {
        fromAccountId: seeded.bob.id,
        toAccountId: seeded.carol.id,
        amount: 125.5,
        description: 'Design consultation fee',
      },
    ];

    for (const transfer of sampleTransfers) {
      const { rows } = await this.pool.query(
        `SELECT id FROM transactions
         WHERE type = 'TRANSFER'
           AND from_account_id = $1
           AND to_account_id = $2
           AND description = $3
         LIMIT 1`,
        [transfer.fromAccountId, transfer.toAccountId, transfer.description],
      );
      if (rows.length === 0) {
        await this.transferMoney(transfer);
      }
    }
  }}

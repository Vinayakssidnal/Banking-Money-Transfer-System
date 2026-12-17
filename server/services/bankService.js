import crypto from 'node:crypto';
import {
  InsufficientFundsError,
  NotFoundError,
  ValidationError,
} from '../errors.js';

function mapAccount(row) {
  return {
    id: row.id,
    accountNumber: row.account_number,
    holderName: row.holder_name,
    balanceCents: row.balance_cents,
    balance: Number((row.balance_cents / 100).toFixed(2)),
    createdAt: row.created_at,
  };
}

function mapTransaction(row) {
  return {
    id: row.id,
    referenceId: row.reference_id,
    type: row.type,
    fromAccountId: row.from_account_id,
    fromAccountNumber: row.from_account_number,
    fromHolderName: row.from_holder_name,
    toAccountId: row.to_account_id,
    toAccountNumber: row.to_account_number,
    toHolderName: row.to_holder_name,
    amountCents: row.amount_cents,
    amount: Number((row.amount_cents / 100).toFixed(2)),
    description: row.description,
    createdAt: row.created_at,
  };
}

/**
 * Converts a dollar amount into integer cents while rejecting NaN, Infinity,
 * or values with more than 2 decimal places to prevent floating-point drift.
 */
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
  const part1 = crypto.randomInt(1000, 9999);
  const part2 = crypto.randomInt(1000, 9999);
  return `VF-${part1}-${part2}`;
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
    t.description,
    t.created_at
  FROM transactions t
  LEFT JOIN accounts fa ON fa.id = t.from_account_id
  INNER JOIN accounts ta ON ta.id = t.to_account_id
`;

export class BankService {
  constructor(db) {
    this.db = db;
  }

  listAccounts() {
    const rows = this.db
      .prepare(
        'SELECT id, account_number, holder_name, balance_cents, created_at FROM accounts ORDER BY id DESC',
      )
      .all();
    return rows.map(mapAccount);
  }

  getAccountById(id) {
    if (!Number.isInteger(id) || id <= 0) {
      throw new ValidationError('Account ID must be a positive integer.');
    }
    const row = this.db
      .prepare(
        'SELECT id, account_number, holder_name, balance_cents, created_at FROM accounts WHERE id = ?',
      )
      .get(id);

    if (!row) {
      throw new NotFoundError(`Account #${id} not found.`);
    }
    return mapAccount(row);
  }

  createAccount(input) {
    const holderName = String(input.holderName ?? '').trim();
    if (holderName.length < 2 || holderName.length > 100) {
      throw new ValidationError('Account holder name must be between 2 and 100 characters.');
    }

    const initialBalanceCents = toCents(input.initialBalance, true);
    const accountNumber = generateAccountNumber();

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const insertResult = this.db
        .prepare(
          'INSERT INTO accounts (account_number, holder_name, balance_cents) VALUES (?, ?, ?)',
        )
        .run(accountNumber, holderName, initialBalanceCents);

      const accountId = Number(insertResult.lastInsertRowid);

      if (initialBalanceCents > 0) {
        this.db
          .prepare(
            `INSERT INTO transactions (reference_id, type, from_account_id, to_account_id, amount_cents, description)
             VALUES (?, 'INITIAL_DEPOSIT', NULL, ?, ?, ?)`,
          )
          .run(generateReferenceId(), accountId, initialBalanceCents, 'Opening account deposit');
      }

      this.db.exec('COMMIT');
      return this.getAccountById(accountId);
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  listTransactions(accountId) {
    if (accountId !== undefined) {
      this.getAccountById(accountId);
      const rows = this.db
        .prepare(
          `${TRANSACTION_SELECT_SQL}
           WHERE t.from_account_id = ? OR t.to_account_id = ?
           ORDER BY t.id DESC`,
        )
        .all(accountId, accountId);
      return rows.map(mapTransaction);
    }

    const rows = this.db.prepare(`${TRANSACTION_SELECT_SQL} ORDER BY t.id DESC`).all();
    return rows.map(mapTransaction);
  }

  transferMoney(input) {
    const { fromAccountId, toAccountId, amount } = input;
    const description = String(input.description ?? '').trim().slice(0, 200) || 'Account transfer';

    if (!Number.isInteger(fromAccountId) || fromAccountId <= 0) {
      throw new ValidationError('Source account ID must be a positive integer.');
    }
    if (!Number.isInteger(toAccountId) || toAccountId <= 0) {
      throw new ValidationError('Destination account ID must be a positive integer.');
    }
    if (fromAccountId === toAccountId) {
      throw new ValidationError('Source and destination accounts must be different.');
    }

    const amountCents = toCents(amount, false);

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const fromRow = this.db
        .prepare(
          'SELECT id, account_number, holder_name, balance_cents, created_at FROM accounts WHERE id = ?',
        )
        .get(fromAccountId);

      if (!fromRow) {
        throw new NotFoundError(`Source account #${fromAccountId} not found.`);
      }

      const toRow = this.db
        .prepare(
          'SELECT id, account_number, holder_name, balance_cents, created_at FROM accounts WHERE id = ?',
        )
        .get(toAccountId);

      if (!toRow) {
        throw new NotFoundError(`Destination account #${toAccountId} not found.`);
      }

      if (fromRow.balance_cents < amountCents) {
        const available = (fromRow.balance_cents / 100).toFixed(2);
        const requested = (amountCents / 100).toFixed(2);
        throw new InsufficientFundsError(
          `Insufficient balance in ${fromRow.holder_name}'s account (${fromRow.account_number}). Available: $${available}, Requested: $${requested}.`,
        );
      }

      this.db
        .prepare('UPDATE accounts SET balance_cents = balance_cents - ? WHERE id = ?')
        .run(amountCents, fromAccountId);

      this.db
        .prepare('UPDATE accounts SET balance_cents = balance_cents + ? WHERE id = ?')
        .run(amountCents, toAccountId);

      const referenceId = generateReferenceId();
      const txInsert = this.db
        .prepare(
          `INSERT INTO transactions (reference_id, type, from_account_id, to_account_id, amount_cents, description)
           VALUES (?, 'TRANSFER', ?, ?, ?, ?)`,
        )
        .run(referenceId, fromAccountId, toAccountId, amountCents, description);

      const txId = Number(txInsert.lastInsertRowid);
      this.db.exec('COMMIT');

      const transactionRow = this.db
        .prepare(`${TRANSACTION_SELECT_SQL} WHERE t.id = ?`)
        .get(txId);

      return {
        transaction: mapTransaction(transactionRow),
        fromAccount: this.getAccountById(fromAccountId),
        toAccount: this.getAccountById(toAccountId),
        transactions: this.listTransactions(),
      };
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  seedDemoDataIfEmpty() {
    const countRow = this.db.prepare('SELECT COUNT(*) AS count FROM accounts').get();
    if (countRow.count > 0) {
      return;
    }

    const alice = this.createAccount({ holderName: 'Alice Johnson', initialBalance: 5000 });
    const bob = this.createAccount({ holderName: 'Bob Martinez', initialBalance: 2500 });
    const carol = this.createAccount({ holderName: 'Carol Chen', initialBalance: 1200 });

    this.transferMoney({
      fromAccountId: alice.id,
      toAccountId: bob.id,
      amount: 350,
      description: 'Monthly rent split',
    });

    this.transferMoney({
      fromAccountId: bob.id,
      toAccountId: carol.id,
      amount: 125.5,
      description: 'Design consultation fee',
    });
  }
}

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
  return {
    id: row.id,
    accountNumber: row.account_number,
    holderName: row.holder_name,
    email: row.email,
    balanceCents: row.balance_cents,
    balance: Number((row.balance_cents / 100).toFixed(2)),
    createdAt: row.created_at,
  };
}

function mapRecipient(row) {
  return {
    id: row.id,
    accountNumber: row.account_number,
    holderName: row.holder_name,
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

  listRecipients(excludeAccountId) {
    const rows = excludeAccountId
      ? this.db
          .prepare(
            'SELECT id, account_number, holder_name FROM accounts WHERE id != ? ORDER BY holder_name ASC',
          )
          .all(excludeAccountId)
      : this.db
          .prepare('SELECT id, account_number, holder_name FROM accounts ORDER BY holder_name ASC')
          .all();
    return rows.map(mapRecipient);
  }

  getAccountById(id) {
    if (!Number.isInteger(id) || id <= 0) {
      throw new ValidationError('Account ID must be a positive integer.');
    }
    const row = this.db
      .prepare(
        'SELECT id, account_number, holder_name, email, balance_cents, created_at FROM accounts WHERE id = ?',
      )
      .get(id);

    if (!row) {
      throw new NotFoundError(`Account #${id} not found.`);
    }
    return mapAccount(row);
  }

  registerAccount(input) {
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

    const existing = this.db.prepare('SELECT id FROM accounts WHERE email = ?').get(email);
    if (existing) {
      throw new ConflictError('An account with this email already exists.');
    }

    const initialBalanceCents = toCents(input.initialBalance, true);
    const accountNumber = generateAccountNumber();
    const passwordHash = hashPassword(password);

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const insertResult = this.db
        .prepare(
          'INSERT INTO accounts (account_number, holder_name, email, password_hash, balance_cents) VALUES (?, ?, ?, ?, ?)',
        )
        .run(accountNumber, holderName, email, passwordHash, initialBalanceCents);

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

      const account = this.getAccountById(accountId);
      const token = signToken({
        accountId: account.id,
        email: account.email,
        holderName: account.holderName,
      });

      return { token, account };
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  login(input) {
    const email = String(input.email ?? '').trim().toLowerCase();
    const password = String(input.password ?? '');

    if (!email || !password) {
      throw new ValidationError('Email and password are required.');
    }

    const row = this.db
      .prepare(
        'SELECT id, account_number, holder_name, email, password_hash, balance_cents, created_at FROM accounts WHERE email = ?',
      )
      .get(email);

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
          'SELECT id, account_number, holder_name, email, balance_cents, created_at FROM accounts WHERE id = ?',
        )
        .get(fromAccountId);

      if (!fromRow) {
        throw new NotFoundError(`Source account #${fromAccountId} not found.`);
      }

      const toRow = this.db
        .prepare(
          'SELECT id, account_number, holder_name, email, balance_cents, created_at FROM accounts WHERE id = ?',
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
        toAccount: mapRecipient(this.getAccountById(toAccountId)),
        transactions: this.listTransactions(fromAccountId),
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

    const { account: alice } = this.registerAccount({
      holderName: 'Alice Johnson',
      email: 'alice@vaultflow.dev',
      password: 'Password123!',
      initialBalance: 5000,
    });
    const { account: bob } = this.registerAccount({
      holderName: 'Bob Martinez',
      email: 'bob@vaultflow.dev',
      password: 'Password123!',
      initialBalance: 2500,
    });
    const { account: carol } = this.registerAccount({
      holderName: 'Carol Chen',
      email: 'carol@vaultflow.dev',
      password: 'Password123!',
      initialBalance: 1200,
    });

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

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
    amountCents: row.amount_cents,
    amount: Number((row.amount_cents / 100).toFixed(2)),
    balanceAfter:
      balanceAfterCents !== null && balanceAfterCents !== undefined
        ? Number((balanceAfterCents / 100).toFixed(2))
        : null,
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
  const digits = Array.from({ length: 12 }, () => crypto.randomInt(0, 10)).join('');
  return digits;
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
  constructor(db) {
    this.db = db;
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

  listRecipients(excludeAccountId) {
    const rows = this.db
      .prepare(
        'SELECT id, account_number, holder_name, email FROM accounts WHERE id != ? ORDER BY holder_name ASC',
      )
      .all(excludeAccountId);
    return rows.map((row) => ({
      id: row.id,
      accountNumber: row.account_number,
      holderName: row.holder_name,
      email: row.email,
    }));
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

    const initialBalanceCents = toCents(input.initialBalance ?? 0, true);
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
            `INSERT INTO transactions (reference_id, type, from_account_id, to_account_id, amount_cents, sender_balance_after_cents, recipient_balance_after_cents, description)
             VALUES (?, 'DEPOSIT', NULL, ?, ?, NULL, ?, ?)`,
          )
          .run(
            generateReferenceId(),
            accountId,
            initialBalanceCents,
            initialBalanceCents,
            'Opening account deposit',
          );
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

  depositMoney({ accountId, amount, description }) {
    const amountCents = toCents(amount, false);
    const note = String(description ?? '').trim().slice(0, 200) || 'Account deposit';

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const row = this.db
        .prepare('SELECT id, balance_cents FROM accounts WHERE id = ?')
        .get(accountId);

      if (!row) {
        throw new NotFoundError(`Account #${accountId} not found.`);
      }

      const newBalanceCents = row.balance_cents + amountCents;
      this.db
        .prepare('UPDATE accounts SET balance_cents = ? WHERE id = ?')
        .run(newBalanceCents, accountId);

      const txInsert = this.db
        .prepare(
          `INSERT INTO transactions (reference_id, type, from_account_id, to_account_id, amount_cents, sender_balance_after_cents, recipient_balance_after_cents, description)
           VALUES (?, 'DEPOSIT', NULL, ?, ?, NULL, ?, ?)`,
        )
        .run(generateReferenceId(), accountId, amountCents, newBalanceCents, note);

      const txId = Number(txInsert.lastInsertRowid);
      this.db.exec('COMMIT');

      const txRow = this.db.prepare(`${TRANSACTION_SELECT_SQL} WHERE t.id = ?`).get(txId);
      return {
        transaction: mapTransaction(txRow, accountId),
        account: this.getAccountById(accountId),
        transactions: this.listTransactions(accountId),
      };
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  listTransactions(accountId, directionFilter) {
    this.getAccountById(accountId);
    const rows = this.db
      .prepare(
        `${TRANSACTION_SELECT_SQL}
         WHERE t.from_account_id = ? OR t.to_account_id = ?
         ORDER BY t.id DESC`,
      )
      .all(accountId, accountId);

    const mapped = rows.map((row) => mapTransaction(row, accountId));
    if (directionFilter && ['DEPOSIT', 'CREDIT', 'DEBIT'].includes(directionFilter)) {
      return mapped.filter((tx) => tx.direction === directionFilter);
    }
    return mapped;
  }

  transferMoney({ fromAccountId, recipientIdentifier, toAccountId, amount, description }) {
    const amountCents = toCents(amount, false);
    const note = String(description ?? '').trim().slice(0, 200) || 'Account transfer';

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const fromRow = this.db
        .prepare(
          'SELECT id, account_number, holder_name, email, balance_cents FROM accounts WHERE id = ?',
        )
        .get(fromAccountId);

      if (!fromRow) {
        throw new NotFoundError(`Source account #${fromAccountId} not found.`);
      }

      let toRow;
      if (toAccountId !== undefined && toAccountId !== null) {
        toRow = this.db
          .prepare(
            'SELECT id, account_number, holder_name, email, balance_cents FROM accounts WHERE id = ?',
          )
          .get(toAccountId);
      } else if (recipientIdentifier) {
        const clean = String(recipientIdentifier).trim();
        toRow = this.db
          .prepare(
            'SELECT id, account_number, holder_name, email, balance_cents FROM accounts WHERE LOWER(email) = LOWER(?) OR account_number = ?',
          )
          .get(clean, clean);
      }

      if (!toRow) {
        throw new NotFoundError('Recipient account not found.');
      }

      if (toRow.id === fromRow.id) {
        throw new ValidationError('Source and destination accounts must be different.');
      }

      if (fromRow.balance_cents < amountCents) {
        const available = (fromRow.balance_cents / 100).toFixed(2);
        const requested = (amountCents / 100).toFixed(2);
        throw new InsufficientFundsError(
          `Insufficient balance. Available: $${available}, Requested: $${requested}.`,
        );
      }

      const newSenderBalance = fromRow.balance_cents - amountCents;
      const newRecipientBalance = toRow.balance_cents + amountCents;

      this.db
        .prepare('UPDATE accounts SET balance_cents = ? WHERE id = ?')
        .run(newSenderBalance, fromRow.id);

      this.db
        .prepare('UPDATE accounts SET balance_cents = ? WHERE id = ?')
        .run(newRecipientBalance, toRow.id);

      const txInsert = this.db
        .prepare(
          `INSERT INTO transactions (reference_id, type, from_account_id, to_account_id, amount_cents, sender_balance_after_cents, recipient_balance_after_cents, description)
           VALUES (?, 'TRANSFER', ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          generateReferenceId(),
          fromRow.id,
          toRow.id,
          amountCents,
          newSenderBalance,
          newRecipientBalance,
          note,
        );

      const txId = Number(txInsert.lastInsertRowid);
      this.db.exec('COMMIT');

      const transactionRow = this.db
        .prepare(`${TRANSACTION_SELECT_SQL} WHERE t.id = ?`)
        .get(txId);

      return {
        transaction: mapTransaction(transactionRow, fromRow.id),
        fromAccount: this.getAccountById(fromRow.id),
        toAccount: {
          id: toRow.id,
          accountNumber: toRow.account_number,
          holderName: toRow.holder_name,
        },
        transactions: this.listTransactions(fromRow.id),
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

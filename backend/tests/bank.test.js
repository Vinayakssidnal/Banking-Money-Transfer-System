import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { signToken, validateAuthConfig } from '../src/utils/auth.js';

const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ??
  process.env.DATABASE_URL ??
  'postgresql://vaultflow:vaultflow@localhost:5435/vaultflow_test';

describe('VaultFlow Banking API (PostgreSQL)', () => {
  let ctx;

  beforeEach(async () => {
    ctx = await createApp({
      dbConfig: { connectionString: TEST_DB_URL },
      seedDemo: false,
    });
    await ctx.pool.query('TRUNCATE TABLE transactions, accounts RESTART IDENTITY CASCADE');
  });

  afterEach(async () => {
    if (ctx) {
      await ctx.close();
      ctx = null;
    }
  });

  it('registers a user account with 12-digit account number, logs in, and records opening deposit', async () => {
    const res = await request(ctx.app).post('/api/auth/register').send({
      holderName: 'Alice Johnson',
      email: 'alice@example.com',
      password: 'Password123!',
      initialBalance: 1500.75,
    });

    assert.equal(res.status, 201);
    assert.ok(res.body.token);
    assert.equal(res.body.account.balance, 1500.75);
    assert.match(res.body.account.accountNumber, /^\d{12}$/);
    assert.equal(res.body.account.passwordHash, undefined);

    const badLogin = await request(ctx.app).post('/api/auth/login').send({
      email: 'alice@example.com',
      password: 'WrongPassword',
    });
    assert.equal(badLogin.status, 401);

    const goodLogin = await request(ctx.app).post('/api/auth/login').send({
      email: 'alice@example.com',
      password: 'Password123!',
    });
    assert.equal(goodLogin.status, 200);
    assert.ok(goodLogin.body.token);

    const txRes = await request(ctx.app)
      .get('/api/transactions')
      .set('Authorization', `Bearer ${goodLogin.body.token}`);
    assert.equal(txRes.status, 200);
    assert.equal(txRes.body.transactions.length, 1);
    assert.equal(txRes.body.transactions[0].direction, 'DEPOSIT');
    assert.equal(txRes.body.transactions[0].balanceAfter, 1500.75);
  });

  it('supports adding money via POST /api/deposits and rejects invalid deposit amounts', async () => {
    const reg = await request(ctx.app).post('/api/auth/register').send({
      holderName: 'Alice',
      email: 'alice@example.com',
      password: 'Password123!',
      initialBalance: 100,
    });

    const negDep = await request(ctx.app)
      .post('/api/deposits')
      .set('Authorization', `Bearer ${reg.body.token}`)
      .send({ amount: -25 });
    assert.equal(negDep.status, 400);

    const zeroDep = await request(ctx.app)
      .post('/api/deposits')
      .set('Authorization', `Bearer ${reg.body.token}`)
      .send({ amount: 0 });
    assert.equal(zeroDep.status, 400);

    const dep = await request(ctx.app)
      .post('/api/deposits')
      .set('Authorization', `Bearer ${reg.body.token}`)
      .send({ amount: 250.5, description: 'Salary top-up' });

    assert.equal(dep.status, 201);
    assert.equal(dep.body.account.balance, 350.5);
    assert.equal(dep.body.transaction.direction, 'DEPOSIT');
    assert.equal(dep.body.transaction.balanceAfter, 350.5);
    assert.equal(dep.body.transactions.length, 2);
  });

  it('transfers money atomically by recipient email or ID and updates both accounts and history', async () => {
    const aliceReg = await request(ctx.app).post('/api/auth/register').send({
      holderName: 'Alice',
      email: 'alice@example.com',
      password: 'Password123!',
      initialBalance: 500,
    });
    const bobReg = await request(ctx.app).post('/api/auth/register').send({
      holderName: 'Bob',
      email: 'bob@example.com',
      password: 'Password123!',
      initialBalance: 200,
    });

    const transferRes = await request(ctx.app)
      .post('/api/transfers')
      .set('Authorization', `Bearer ${aliceReg.body.token}`)
      .send({
        recipientIdentifier: 'bob@example.com',
        amount: 133.33,
        description: 'Invoice #42',
      });

    assert.equal(transferRes.status, 201);
    assert.equal(transferRes.body.fromAccount.balance, 366.67);
    assert.equal(transferRes.body.transaction.direction, 'DEBIT');
    assert.equal(transferRes.body.transaction.balanceAfter, 366.67);

    const bobMe = await request(ctx.app)
      .get('/api/accounts/me')
      .set('Authorization', `Bearer ${bobReg.body.token}`);
    assert.equal(bobMe.status, 200);
    assert.equal(bobMe.body.account.balance, 333.33);
    assert.equal(bobMe.body.transactions[0].direction, 'CREDIT');
    assert.equal(bobMe.body.transactions[0].balanceAfter, 333.33);
  });

  it('prevents transfers exceeding available balance and rolls back cleanly', async () => {
    const aliceReg = await request(ctx.app).post('/api/auth/register').send({
      holderName: 'Alice',
      email: 'alice@example.com',
      password: 'Password123!',
      initialBalance: 100,
    });
    const bobReg = await request(ctx.app).post('/api/auth/register').send({
      holderName: 'Bob',
      email: 'bob@example.com',
      password: 'Password123!',
      initialBalance: 50,
    });

    const transferRes = await request(ctx.app)
      .post('/api/transfers')
      .set('Authorization', `Bearer ${aliceReg.body.token}`)
      .send({
        toAccountId: bobReg.body.account.id,
        amount: 100.01,
      });

    assert.equal(transferRes.status, 422);
    assert.equal(transferRes.body.error.code, 'INSUFFICIENT_FUNDS');

    const aliceMe = await request(ctx.app)
      .get('/api/accounts/me')
      .set('Authorization', `Bearer ${aliceReg.body.token}`);
    const bobMe = await request(ctx.app)
      .get('/api/accounts/me')
      .set('Authorization', `Bearer ${bobReg.body.token}`);
    assert.equal(aliceMe.body.account.balance, 100);
    assert.equal(bobMe.body.account.balance, 50);
    assert.equal(aliceMe.body.transactions.length, 1);
    assert.equal(bobMe.body.transactions.length, 1);
  });

  it('handles concurrent transfers and concurrent overdraft attempts safely with SELECT ... FOR UPDATE', async () => {
    const aliceReg = await request(ctx.app).post('/api/auth/register').send({
      holderName: 'Alice',
      email: 'alice@example.com',
      password: 'Password123!',
      initialBalance: 100,
    });
    const bobReg = await request(ctx.app).post('/api/auth/register').send({
      holderName: 'Bob',
      email: 'bob@example.com',
      password: 'Password123!',
      initialBalance: 50,
    });

    const attempts = Array.from({ length: 5 }, (_, idx) =>
      request(ctx.app)
        .post('/api/transfers')
        .set('Authorization', `Bearer ${aliceReg.body.token}`)
        .send({
          toAccountId: bobReg.body.account.id,
          amount: 40,
          description: `Concurrent #${idx + 1}`,
        }),
    );

    const results = await Promise.all(attempts);
    const successes = results.filter((r) => r.status === 201);
    const rejections = results.filter((r) => r.status === 422);

    assert.equal(successes.length, 2);
    assert.equal(rejections.length, 3);

    const aliceMe = await request(ctx.app)
      .get('/api/accounts/me')
      .set('Authorization', `Bearer ${aliceReg.body.token}`);
    const bobMe = await request(ctx.app)
      .get('/api/accounts/me')
      .set('Authorization', `Bearer ${bobReg.body.token}`);

    assert.equal(aliceMe.body.account.balance, 20);
    assert.equal(bobMe.body.account.balance, 130);
  });

  it('enforces auth, expired tokens, production secret validation, duplicate email, invalid amounts, and self-transfers', async () => {
    const unauth = await request(ctx.app).get('/api/accounts/me');
    assert.equal(unauth.status, 401);

    const badToken = await request(ctx.app)
      .get('/api/accounts/me')
      .set('Authorization', 'Bearer invalid.token');
    assert.equal(badToken.status, 401);

    const expiredToken = signToken(
      { accountId: 1, email: 'alice@example.com', holderName: 'Alice' },
      -1000,
    );
    const expRes = await request(ctx.app)
      .get('/api/accounts/me')
      .set('Authorization', `Bearer ${expiredToken}`);
    assert.equal(expRes.status, 401);

    // Production startup validation check
    const prevNodeEnv = process.env.NODE_ENV;
    const prevSecret = process.env.JWT_SECRET;
    try {
      process.env.NODE_ENV = 'production';
      process.env.JWT_SECRET = 'change-me-in-production';
      assert.throws(() => validateAuthConfig(), /JWT_SECRET/);
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      if (prevSecret === undefined) delete process.env.JWT_SECRET;
      else process.env.JWT_SECRET = prevSecret;
    }

    const aliceReg = await request(ctx.app).post('/api/auth/register').send({
      holderName: 'Alice',
      email: 'alice@example.com',
      password: 'Password123!',
      initialBalance: 500,
    });
    const token = aliceReg.body.token;

    const dup = await request(ctx.app).post('/api/auth/register').send({
      holderName: 'Alice 2',
      email: 'alice@example.com',
      password: 'Password123!',
    });
    assert.equal(dup.status, 409);

    const selfTransfer = await request(ctx.app)
      .post('/api/transfers')
      .set('Authorization', `Bearer ${token}`)
      .send({ toAccountId: aliceReg.body.account.id, amount: 10 });
    assert.equal(selfTransfer.status, 400);

    const negTransfer = await request(ctx.app)
      .post('/api/transfers')
      .set('Authorization', `Bearer ${token}`)
      .send({ toAccountId: 999, amount: -5 });
    assert.equal(negTransfer.status, 400);

    const zeroTransfer = await request(ctx.app)
      .post('/api/transfers')
      .set('Authorization', `Bearer ${token}`)
      .send({ toAccountId: 999, amount: 0 });
    assert.equal(zeroTransfer.status, 400);

    const precisionError = await request(ctx.app)
      .post('/api/transfers')
      .set('Authorization', `Bearer ${token}`)
      .send({ toAccountId: 999, amount: 10.123 });
    assert.equal(precisionError.status, 400);

    const missingDest = await request(ctx.app)
      .post('/api/transfers')
      .set('Authorization', `Bearer ${token}`)
      .send({ recipientIdentifier: 'nobody@example.com', amount: 10 });
    assert.equal(missingDest.status, 404);
  });

  it('persists accounts, balances, and transactions across server restarts', async () => {
    const aliceReg = await request(ctx.app).post('/api/auth/register').send({
      holderName: 'Alice',
      email: 'alice@example.com',
      password: 'Password123!',
      initialBalance: 300,
    });
    await request(ctx.app)
      .post('/api/deposits')
      .set('Authorization', `Bearer ${aliceReg.body.token}`)
      .send({ amount: 50, description: 'Bonus' });

    await ctx.close();
    ctx = await createApp({
      dbConfig: { connectionString: TEST_DB_URL },
      seedDemo: false,
    });

    const loginRes = await request(ctx.app).post('/api/auth/login').send({
      email: 'alice@example.com',
      password: 'Password123!',
    });
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.body.account.balance, 350);

    const txRes = await request(ctx.app)
      .get('/api/transactions')
      .set('Authorization', `Bearer ${loginRes.body.token}`);
    assert.equal(txRes.status, 200);
    assert.equal(txRes.body.transactions.length, 2);
  });
});

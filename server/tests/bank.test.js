import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import request from 'supertest';
import { createApp } from '../app.js';

describe('Banking Money Transfer API (Authenticated)', () => {
  let ctx;

  beforeEach(() => {
    ctx = createApp({ dbPath: ':memory:', seedDemo: false });
  });

  afterEach(() => {
    ctx.close();
  });

  it('registers a bank account with initial balance, returns token, and records opening deposit', async () => {
    const res = await request(ctx.app)
      .post('/api/auth/register')
      .send({
        holderName: 'Alice Johnson',
        email: 'alice@example.com',
        password: 'Password123!',
        initialBalance: 1500.75,
      });

    assert.equal(res.status, 201);
    assert.ok(res.body.token);
    assert.equal(res.body.account.holderName, 'Alice Johnson');
    assert.equal(res.body.account.email, 'alice@example.com');
    assert.equal(res.body.account.balance, 1500.75);
    assert.match(res.body.account.accountNumber, /^VF-\d{4}-\d{4}$/);

    const txRes = await request(ctx.app)
      .get('/api/transactions')
      .set('Authorization', `Bearer ${res.body.token}`);
    assert.equal(txRes.status, 200);
    assert.equal(txRes.body.transactions.length, 1);
    assert.equal(txRes.body.transactions[0].type, 'INITIAL_DEPOSIT');
    assert.equal(txRes.body.transactions[0].amount, 1500.75);
  });

  it('prevents unauthenticated access and rejects duplicate emails or invalid logins', async () => {
    const unauth = await request(ctx.app).get('/api/accounts/me');
    assert.equal(unauth.status, 401);

    await request(ctx.app).post('/api/auth/register').send({
      holderName: 'Alice',
      email: 'alice@example.com',
      password: 'Password123!',
      initialBalance: 100,
    });

    const dup = await request(ctx.app).post('/api/auth/register').send({
      holderName: 'Alice 2',
      email: 'alice@example.com',
      password: 'Password123!',
      initialBalance: 100,
    });
    assert.equal(dup.status, 409);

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
  });

  it('transfers money atomically from logged-in user and updates both accounts', async () => {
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

    const aliceToken = aliceReg.body.token;
    const bobToken = bobReg.body.token;
    const bobId = bobReg.body.account.id;

    const transferRes = await request(ctx.app)
      .post('/api/transfers')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        toAccountId: bobId,
        amount: 133.33,
        description: 'Invoice #42',
      });

    assert.equal(transferRes.status, 201);
    assert.equal(transferRes.body.fromAccount.balance, 366.67);
    assert.equal(transferRes.body.transaction.type, 'TRANSFER');
    assert.equal(transferRes.body.transaction.amount, 133.33);
    assert.equal(transferRes.body.transaction.description, 'Invoice #42');
    assert.equal(transferRes.body.transactions.length, 2);

    const bobMe = await request(ctx.app)
      .get('/api/accounts/me')
      .set('Authorization', `Bearer ${bobToken}`);
    assert.equal(bobMe.status, 200);
    assert.equal(bobMe.body.account.balance, 333.33);
    assert.equal(bobMe.body.transactions.length, 2);
  });

  it('prevents transfers exceeding available balance and leaves balances unchanged', async () => {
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
        description: 'Overdraft attempt',
      });

    assert.equal(transferRes.status, 422);
    assert.equal(transferRes.body.error.code, 'INSUFFICIENT_FUNDS');

    const aliceMe = await request(ctx.app)
      .get('/api/accounts/me')
      .set('Authorization', `Bearer ${aliceReg.body.token}`);
    assert.equal(aliceMe.body.account.balance, 100);
  });

  it('rejects self-transfers, >2 decimal amounts, and unknown recipients', async () => {
    const aliceReg = await request(ctx.app).post('/api/auth/register').send({
      holderName: 'Alice',
      email: 'alice@example.com',
      password: 'Password123!',
      initialBalance: 500,
    });
    const token = aliceReg.body.token;
    const aliceId = aliceReg.body.account.id;

    const selfTransfer = await request(ctx.app)
      .post('/api/transfers')
      .set('Authorization', `Bearer ${token}`)
      .send({ toAccountId: aliceId, amount: 10 });
    assert.equal(selfTransfer.status, 400);

    const precisionError = await request(ctx.app)
      .post('/api/transfers')
      .set('Authorization', `Bearer ${token}`)
      .send({ toAccountId: 999, amount: 10.123 });
    assert.equal(precisionError.status, 400);

    const missingDest = await request(ctx.app)
      .post('/api/transfers')
      .set('Authorization', `Bearer ${token}`)
      .send({ toAccountId: 999, amount: 10 });
    assert.equal(missingDest.status, 404);
  });
});

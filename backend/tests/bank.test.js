import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import request from 'supertest';
import { createApp } from '../src/app.js';

describe('VaultFlow Banking API (Node.js + Express.js)', () => {
  let ctx;

  beforeEach(() => {
    ctx = createApp({ dbPath: ':memory:', seedDemo: false });
  });

  afterEach(() => {
    ctx.close();
  });

  it('registers a user account with 12-digit account number and opening deposit', async () => {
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

    const txRes = await request(ctx.app)
      .get('/api/transactions')
      .set('Authorization', `Bearer ${res.body.token}`);
    assert.equal(txRes.status, 200);
    assert.equal(txRes.body.transactions.length, 1);
    assert.equal(txRes.body.transactions[0].direction, 'DEPOSIT');
    assert.equal(txRes.body.transactions[0].balanceAfter, 1500.75);
  });

  it('supports adding money via POST /api/deposits and updates balanceAfter', async () => {
    const reg = await request(ctx.app).post('/api/auth/register').send({
      holderName: 'Alice',
      email: 'alice@example.com',
      password: 'Password123!',
      initialBalance: 100,
    });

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

  it('transfers money atomically by recipient email or ID and updates both accounts', async () => {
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
      });

    assert.equal(transferRes.status, 422);
    assert.equal(transferRes.body.error.code, 'INSUFFICIENT_FUNDS');

    const aliceMe = await request(ctx.app)
      .get('/api/accounts/me')
      .set('Authorization', `Bearer ${aliceReg.body.token}`);
    assert.equal(aliceMe.body.account.balance, 100);
  });

  it('enforces auth, rejects duplicate email, self-transfers, >2 decimals, and unknown recipients', async () => {
    const unauth = await request(ctx.app).get('/api/accounts/me');
    assert.equal(unauth.status, 401);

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
});

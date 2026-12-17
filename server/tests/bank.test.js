import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import request from 'supertest';
import { createApp } from '../app.js';

describe('Banking Money Transfer API', () => {
  let ctx;

  beforeEach(() => {
    ctx = createApp({ dbPath: ':memory:', seedDemo: false });
  });

  afterEach(() => {
    ctx.close();
  });

  it('creates bank accounts with initial balance and records opening deposit', async () => {
    const res = await request(ctx.app)
      .post('/api/accounts')
      .send({ holderName: 'Alice Johnson', initialBalance: 1500.75 });

    assert.equal(res.status, 201);
    assert.equal(res.body.account.holderName, 'Alice Johnson');
    assert.equal(res.body.account.balance, 1500.75);
    assert.equal(res.body.account.balanceCents, 150075);
    assert.match(res.body.account.accountNumber, /^VF-\d{4}-\d{4}$/);

    const txRes = await request(ctx.app).get(`/api/accounts/${res.body.account.id}/transactions`);
    assert.equal(txRes.status, 200);
    assert.equal(txRes.body.transactions.length, 1);
    assert.equal(txRes.body.transactions[0].type, 'INITIAL_DEPOSIT');
    assert.equal(txRes.body.transactions[0].toAccountId, res.body.account.id);
    assert.equal(txRes.body.transactions[0].amount, 1500.75);
  });

  it('allows creating an account with zero initial balance without a deposit transaction', async () => {
    const res = await request(ctx.app)
      .post('/api/accounts')
      .send({ holderName: 'Zero Balance User', initialBalance: 0 });

    assert.equal(res.status, 201);
    assert.equal(res.body.account.balance, 0);

    const txRes = await request(ctx.app).get(`/api/accounts/${res.body.account.id}/transactions`);
    assert.equal(txRes.status, 200);
    assert.equal(txRes.body.transactions.length, 0);
  });

  it('rejects invalid account creation payloads', async () => {
    const negative = await request(ctx.app)
      .post('/api/accounts')
      .send({ holderName: 'Bob', initialBalance: -50 });
    assert.equal(negative.status, 400);

    const shortName = await request(ctx.app)
      .post('/api/accounts')
      .send({ holderName: 'A', initialBalance: 100 });
    assert.equal(shortName.status, 400);
  });

  it('transfers money atomically and returns updated transaction list', async () => {
    const aliceRes = await request(ctx.app)
      .post('/api/accounts')
      .send({ holderName: 'Alice', initialBalance: 500 });
    const bobRes = await request(ctx.app)
      .post('/api/accounts')
      .send({ holderName: 'Bob', initialBalance: 200 });

    const aliceId = aliceRes.body.account.id;
    const bobId = bobRes.body.account.id;

    const transferRes = await request(ctx.app)
      .post('/api/transfers')
      .send({
        fromAccountId: aliceId,
        toAccountId: bobId,
        amount: 133.33,
        description: 'Invoice #42',
      });

    assert.equal(transferRes.status, 201);
    assert.equal(transferRes.body.fromAccount.balance, 366.67);
    assert.equal(transferRes.body.toAccount.balance, 333.33);
    assert.equal(transferRes.body.transaction.type, 'TRANSFER');
    assert.equal(transferRes.body.transaction.fromAccountId, aliceId);
    assert.equal(transferRes.body.transaction.toAccountId, bobId);
    assert.equal(transferRes.body.transaction.amount, 133.33);
    assert.equal(transferRes.body.transaction.description, 'Invoice #42');

    // Updated transaction list returned immediately (1 transfer + 2 initial deposits)
    assert.equal(transferRes.body.transactions.length, 3);
    assert.equal(transferRes.body.transactions[0].id, transferRes.body.transaction.id);

    const aliceCheck = await request(ctx.app).get(`/api/accounts/${aliceId}`);
    assert.equal(aliceCheck.body.account.balance, 366.67);
    assert.equal(aliceCheck.body.transactions.length, 2);
  });

  it('prevents transfers exceeding available balance and leaves balances unchanged', async () => {
    const aliceRes = await request(ctx.app)
      .post('/api/accounts')
      .send({ holderName: 'Alice', initialBalance: 100 });
    const bobRes = await request(ctx.app)
      .post('/api/accounts')
      .send({ holderName: 'Bob', initialBalance: 50 });

    const aliceId = aliceRes.body.account.id;
    const bobId = bobRes.body.account.id;

    const transferRes = await request(ctx.app)
      .post('/api/transfers')
      .send({
        fromAccountId: aliceId,
        toAccountId: bobId,
        amount: 100.01,
        description: 'Overdraft attempt',
      });

    assert.equal(transferRes.status, 422);
    assert.equal(transferRes.body.error.code, 'INSUFFICIENT_FUNDS');

    const aliceCheck = await request(ctx.app).get(`/api/accounts/${aliceId}`);
    const bobCheck = await request(ctx.app).get(`/api/accounts/${bobId}`);
    assert.equal(aliceCheck.body.account.balance, 100);
    assert.equal(bobCheck.body.account.balance, 50);

    const allTx = await request(ctx.app).get('/api/transactions');
    assert.equal(allTx.body.transactions.length, 2);
  });

  it('rejects self-transfers, non-positive amounts, >2 decimals, and unknown accounts', async () => {
    const aliceRes = await request(ctx.app)
      .post('/api/accounts')
      .send({ holderName: 'Alice', initialBalance: 500 });
    const aliceId = aliceRes.body.account.id;

    const selfTransfer = await request(ctx.app)
      .post('/api/transfers')
      .send({ fromAccountId: aliceId, toAccountId: aliceId, amount: 10 });
    assert.equal(selfTransfer.status, 400);

    const zeroTransfer = await request(ctx.app)
      .post('/api/transfers')
      .send({ fromAccountId: aliceId, toAccountId: 999, amount: 0 });
    assert.equal(zeroTransfer.status, 400);

    const precisionError = await request(ctx.app)
      .post('/api/transfers')
      .send({ fromAccountId: aliceId, toAccountId: 999, amount: 10.123 });
    assert.equal(precisionError.status, 400);

    const missingDest = await request(ctx.app)
      .post('/api/transfers')
      .send({ fromAccountId: aliceId, toAccountId: 999, amount: 10 });
    assert.equal(missingDest.status, 404);
  });
});

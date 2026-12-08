'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {createStore} = require('../song-commerce');

const planIds = {THREE: crypto.randomUUID(), EIGHT: crypto.randomUUID()};

async function fixture(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'px-one-time-plan-'));
  t.after(() => fs.rm(dir, {recursive: true, force: true}));
  return createStore(dir, {plan_ids: planIds});
}

function paidOrder(key, total) {
  return {
    _id: crypto.randomUUID(),
    subscriptionId: crypto.randomUUID(),
    planId: planIds[key],
    buyer: {memberId: 'member-plan'},
    type: 'ONLINE',
    lastPaymentStatus: 'PAID',
    currentCycle: {index: 1},
    pricing: {
      singlePaymentUnlimited: true,
      prices: [{duration: {cycleFrom: 1, numberOfCycles: 1}, price: {total, currency: 'CAD'}}]
    }
  };
}

test('paid one-time orders stack and a replay cannot grant more credits', async t => {
  const store = await fixture(t);
  const three = paidOrder('THREE', '9.99');
  const eight = paidOrder('EIGHT', '19.99');
  assert.equal((await store.grantCycle(three)).credits, 3);
  assert.deepEqual(await store.grantCycle(three), {ok: true, duplicate: true, credits: 3});
  assert.equal((await store.grantCycle(eight)).credits, 11);
  assert.equal((await store.grantCycle(paidOrder('THREE', '9.99'))).credits, 14);
  await assert.rejects(store.grantCycle({...three, buyer: {memberId: 'other-member'}}));
  assert.equal((await store.list('member-plan')).credits, 14);
});

test('monthly, unpaid, offline, later-cycle, and incorrectly priced orders do not grant credits', async t => {
  const store = await fixture(t);
  const order = paidOrder('THREE', '9.99');
  const recurring = {subscription: {cycleDuration: {unit: 'MONTH', count: 1}}, prices: order.pricing.prices};
  for (const invalid of [
    {...order, pricing: recurring},
    {...order, lastPaymentStatus: 'UNPAID'},
    {...order, type: 'OFFLINE'},
    {...order, currentCycle: {index: 2}},
    paidOrder('THREE', '19.99')
  ]) {
    await assert.rejects(store.grantCycle(invalid));
  }
  assert.equal((await store.list('member-plan')).credits, 0);
});

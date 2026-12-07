'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {createStore}=require('../song-commerce');
async function setup(t){const dir=await fs.mkdtemp(path.join(os.tmpdir(),'px-bundle-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));return {dir,s:createStore(dir,{})};}
async function buy(s,owner='member-bundle',amount=3999){const intent=await s.reserveBundle(owner,'FORTY',amount),payment={id:crypto.randomUUID(),amount:amount/100,currency:'CAD'};await s.bindPayment(owner,intent.intent_id,payment);return {intent,payment,event:{payment,transactionId:crypto.randomUUID(),status:'Successful'}};}
test('one verified successful payment adds exactly 40 credits once',async t=>{const {s}=await setup(t),x=await buy(s);assert.equal((await s.list('member-bundle')).credits,0);await s.paymentEvent(x.event);assert.equal((await s.list('member-bundle')).credits,40);assert.equal((await s.paymentEvent(x.event)).duplicate,true);assert.equal((await s.list('member-bundle')).credits,40);});
test('pending, failed and cancelled payments do not grant any credits',async t=>{for(const status of ['Pending','Failed','Cancelled']){const {s}=await setup(t),x=await buy(s);await s.paymentEvent({...x.event,status});assert.equal((await s.list('member-bundle')).credits,0);}});
test('wrong amount/currency and changed transaction evidence fail closed',async t=>{const {s}=await setup(t),x=await buy(s);await assert.rejects(s.paymentEvent({...x.event,payment:{...x.payment,amount:1}}));await assert.rejects(s.paymentEvent({...x.event,payment:{...x.payment,currency:'USD'}}));await s.paymentEvent(x.event);await assert.rejects(s.paymentEvent({...x.event,transactionId:crypto.randomUUID()}));assert.equal((await s.list('member-bundle')).credits,40);});
test('event arriving before binding grants only after exact owner binding',async t=>{const {s}=await setup(t),i=await s.reserveBundle('member-a','FORTY',3999),payment={id:crypto.randomUUID(),amount:39.99,currency:'CAD'},event={payment,transactionId:crypto.randomUUID(),status:'Successful'};await s.paymentEvent(event);assert.equal((await s.list('member-a')).credits,0);await assert.rejects(s.bindPayment('member-b',i.intent_id,payment));await s.bindPayment('member-a',i.intent_id,payment);assert.equal((await s.list('member-a')).credits,40);assert.equal((await s.list('member-b')).credits,0);});
test('checkout retries reuse the exact bound payment without double charging',async t=>{const {s}=await setup(t),x=await buy(s);const retry=await s.reserveBundle('member-bundle','FORTY',3999);assert.equal(retry.create,false);assert.equal(retry.payment_id,x.payment.id);await s.bindPayment('member-bundle',x.intent.intent_id,x.payment);await s.paymentEvent(x.event);assert.equal((await s.list('member-bundle')).credits,40);});
test('pending quote cannot be silently repriced after live price changes',async t=>{const {s}=await setup(t),x=await buy(s);await assert.rejects(s.reserveBundle('member-bundle','FORTY',8999));await s.paymentEvent(x.event);assert.equal((await s.list('member-bundle')).credits,40);const next=await s.reserveBundle('member-bundle','FORTY',8999);assert.equal(next.amount_minor,8999);assert.notEqual(next.intent_id,x.intent.intent_id);});
test('the customer can deliberately buy a second 40-credit bundle',async t=>{const {s}=await setup(t);const first=await buy(s);await s.paymentEvent(first.event);const second=await buy(s);await s.paymentEvent(second.event);assert.notEqual(first.payment.id,second.payment.id);assert.equal((await s.list('member-bundle')).credits,80);});
test('simultaneous tabs cannot create two unbound bundle intents',async t=>{const {s}=await setup(t);const result=await Promise.allSettled([s.reserveBundle('member-a','FORTY',3999),s.reserveBundle('member-a','FORTY',3999)]);assert.equal(result.filter(r=>r.status==='fulfilled').length,1);});
test('malformed amount and caller supplied bundle tiers do not grant credits',async t=>{const {s}=await setup(t);for(const amount of [0,-1,39.99,'3999',null])await assert.rejects(s.reserveBundle('member-a','FORTY',amount));await assert.rejects(s.reserveBundle('member-a','THIRTY',3999));assert.equal((await s.list('member-a')).credits,0);});
test('refund or chargeback holds the account for review without more credits',async t=>{for(const status of ['Refunded','PartiallyRefunded','Chargeback']){const {s}=await setup(t),x=await buy(s);await s.paymentEvent(x.event);await s.paymentEvent({...x.event,status});await assert.rejects(s.reserveBundle('member-bundle','FORTY',3999));assert.equal((await s.list('member-bundle')).credits,40);}});
test('refund received before binding prevents a credit grant',async t=>{const {s}=await setup(t),intent=await s.reserveBundle('member-a','FORTY',3999),payment={id:crypto.randomUUID(),amount:39.99,currency:'CAD'},event={payment,transactionId:crypto.randomUUID(),status:'Successful'};await s.paymentEvent(event);await s.paymentEvent({...event,status:'Refunded'});await s.bindPayment('member-a',intent.intent_id,payment);assert.equal((await s.list('member-a')).credits,0);});
test('one approved song consumes one purchased bundle credit through existing delivery authority',async t=>{const {s}=await setup(t),x=await buy(s);await s.paymentEvent(x.event);const r={owner:'member-bundle',selection_id:crypto.randomUUID(),review_id:crypto.randomUUID(),order_id:'PXO-999999',run_id:'PXR-999999',product:'VOICE_CLONE',title:'Synthetic Song',master_sha256:'a'.repeat(64),preview_sha256:'b'.repeat(64),duration:180,watermarks:[{sha256:'c'.repeat(64),at:10,duration:2},{sha256:'d'.repeat(64),at:60,duration:2},{sha256:'e'.repeat(64),at:120,duration:2}]};await s.publish(r);await s.approve(r.owner,r.review_id,r.preview_sha256,'CREDIT');await s.approve(r.owner,r.review_id,r.preview_sha256,'CREDIT');assert.equal((await s.list(r.owner)).credits,39);const auth=await s.delivery(r.owner,r.review_id);assert.equal(auth.authorization.kind,'CREDIT');assert.equal(auth.authorization.credits_remaining_after_redemption,39);});

test('THREE and EIGHT grant their advertised credits once and export the correct quantities', async t => {
  const {s} = await setup(t);
  const owner = 'member-multiple-bundles';
  let expectedBalance = 0;
  for (const [bundle, credits, amount] of [['THREE', 3, 999], ['EIGHT', 8, 1999]]) {
    const intent = await s.reserveBundle(owner, bundle, amount, {buyer_email: 'buyer@example.invalid'});
    const payment = {id: crypto.randomUUID(), amount: amount / 100, currency: 'CAD'};
    await s.bindPayment(owner, intent.intent_id, payment);
    assert.equal((await s.list(owner)).credits, expectedBalance);
    const event = {payment, transactionId: crypto.randomUUID(), status: 'Successful'};
    await s.paymentEvent(event);
    assert.equal((await s.paymentEvent(event)).duplicate, true);
    expectedBalance += credits;
    assert.equal((await s.list(owner)).credits, expectedBalance);
    const sale = (await s.salesRecords()).sales.find(row => row.payment_id === payment.id);
    assert.equal(sale.credits, credits);
    assert.equal(sale.amount_minor, amount);
  }
});

test('THREE and EIGHT reject a swapped price or inconsistent regular price', async t => {
  const {s} = await setup(t);
  await assert.rejects(s.reserveBundle('member-a', 'THREE', 1999));
  await assert.rejects(s.reserveBundle('member-a', 'EIGHT', 999));
  await assert.rejects(s.reserveBundle('member-a', 'THREE', 999, {regular_amount_minor: 1999}));
  await assert.rejects(s.reserveBundle('member-a', 'TWENTY', 3999));
  assert.equal((await s.list('member-a')).credits, 0);
});

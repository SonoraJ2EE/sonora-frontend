import test from 'node:test';
import assert from 'node:assert/strict';
import { createPremiumRepository, freeSubscription, normalizeSubscription, normalizePlans, normalizeOrder, verifiedPaymentState, validatePaymentUrl } from '../../features/subscription/api/premium-repository.js';
const memory = () => { const data = new Map(); return { getItem: key => data.get(key) ?? null, setItem: (key,value) => data.set(key,value) }; };
const json = (body, status = 200) => new Response(JSON.stringify(body), {status, headers:{'content-type':'application/json'}});
const order = (status = 'PENDING') => ({id:'order-1',planId:'premium-month',planName:'Premium',amount:29000,currency:'VND',status,createdAt:new Date().toISOString()});
const active = () => ({status:'ACTIVE',planId:'premium-month',planName:'Premium',expiresAt:new Date(Date.now()+86400000).toISOString(),autoRenew:false,playlistLimit:null});
test('Spring checkout uses a plan code and maps direct order DTOs throughout', async () => {
    const payload = {
        orderRef: 'spring-order', planId: 2, amountVnd: 49000, currency: 'VND', status: 'PENDING',
        createdAt: '2026-12-01T12:00:00Z', provider: 'VNPAY', checkoutMethod: 'GET',
        paymentUrl: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?signed=value'
    };
    const repo = createPremiumRepository({mode: 'api', apiContract: 'spring', csrfToken: 'test-csrf'}, {
        fetcher: async (url, request) => {
            if (url === '/api/payments/create') {
                assert.equal(request.method, 'POST');
                assert.deepEqual(JSON.parse(request.body), {planCode: 'PREMIUM_MONTHLY'});
                assert.equal(request.headers['Idempotency-Key'], 'request-key');
                assert.equal(request.headers['X-CSRF-TOKEN'], 'test-csrf');
                return json(payload, 201);
            }
            if (url === '/api/payments') return json([{...payload, status: 'CANCELED', provider: 'SEPAY'}]);
            assert.equal(url, '/api/payments/spring-order');
            return json({...payload, status: 'SUCCESS'});
        }
    });
    const checkout = await repo.createCheckout('2', 'request-key', 'PREMIUM_MONTHLY');
    assert.equal(checkout.paymentUrl, payload.paymentUrl);
    assert.equal(checkout.order.id, 'spring-order');
    assert.equal(checkout.order.amount, 49000);
    assert.equal((await repo.getOrders())[0].status, 'CANCELLED');
    assert.equal(verifiedPaymentState(await repo.getOrder('spring-order'), null, true), 'SUCCESS');
});
test('demo checkout is pending and replaying the same request does not duplicate orders', async()=>{
    const repo=createPremiumRepository({}, {storage:memory()});
    const a=await repo.createCheckout('premium-month','request-1'); const b=await repo.createCheckout('premium-month','request-1');
    assert.equal(a.order.id,b.order.id); assert.equal(a.paymentUrl,null); assert.equal((await repo.getOrders()).length,1); assert.equal((await repo.getSubscription()).status,'FREE');
    await assert.rejects(repo.createCheckout('premium-year','request-1'));
});

test('missing server identities cannot normalize into the strings undefined or null',()=>{
    assert.throws(()=>normalizeOrder({...order(),id:undefined}));
    assert.throws(()=>normalizeOrder({...order(),planId:null}));
    assert.throws(()=>normalizeSubscription({...active(),planId:undefined}));
    assert.throws(()=>normalizePlans([{name:'Premium',amount:29000,currency:'VND',periodDays:30}]));
});

test('cancelled and expired demo payments preserve the free subscription',async()=>{
    const repo=createPremiumRepository({}, {storage:memory()});
    for (const status of ['CANCELLED','EXPIRED']) {
        const {order:pending}=await repo.createCheckout('premium-month',`request-${status}`);
        await repo.simulate(pending.id,status);
        assert.equal(verifiedPaymentState(await repo.getOrder(pending.id),await repo.getSubscription()),status);
        assert.equal((await repo.getSubscription()).status,'FREE');
    }
});
test('demo success is explicit, persisted and immutable; no upgrade from failure',async()=>{
    const storage=memory(); const repo=createPremiumRepository({}, {storage});
    const {order:a}=await repo.createCheckout('premium-month','request-1');
    await repo.simulate(a.id,'FAILED'); assert.equal((await repo.getSubscription()).status,'FREE'); await assert.rejects(repo.simulate(a.id,'SUCCESS'));
    const {order:b}=await repo.createCheckout('premium-year','request-2'); await repo.simulate(b.id,'SUCCESS');
    assert.equal(verifiedPaymentState(await repo.getOrder(b.id),await repo.getSubscription()),'SUCCESS');
    const restored=createPremiumRepository({}, {storage}); assert.equal((await restored.getSubscription()).status,'ACTIVE'); assert.equal((await restored.getOrders()).length,2);
});
test('paid status alone or an unrelated active subscription cannot grant success',()=>{
    assert.equal(verifiedPaymentState(order('SUCCESS'),active()),'ACTIVATING');
    assert.equal(verifiedPaymentState({...order('SUCCESS'),entitlementApplied:true},freeSubscription()),'ACTIVATING');
    assert.equal(verifiedPaymentState({...order('SUCCESS'),entitlementApplied:true},{...active(),planId:'other'}),'ACTIVATING');
    assert.equal(verifiedPaymentState({...order('SUCCESS'),entitlementApplied:true},active()),'SUCCESS');
    assert.equal(verifiedPaymentState(order('PENDING'),active()),'PENDING');
});
test('expired subscription loses premium even if server marks it active',()=>{
    assert.equal(normalizeSubscription({...active(),expiresAt:'2020-01-01T00:00:00Z'}).status,'EXPIRED');
    assert.throws(()=>normalizeSubscription({...active(),expiresAt:'bad'}));
    assert.equal(normalizeSubscription({status:'FREE',playlistLimit:10}).playlistLimit,10);
});

test('backend Artist benefits need no paid plan or expiry and survive normalization',()=>{
    const artist = normalizeSubscription({tier:'ARTIST',premiumUntil:null,playlistLimit:null,autoRenew:false});
    assert.equal(artist.status,'ACTIVE'); assert.equal(artist.expiresAt,null); assert.equal(artist.planId,null);
    assert.equal(artist.playlistLimit,null); assert.deepEqual(normalizeSubscription(artist),artist);
    assert.equal(verifiedPaymentState({...order('SUCCESS'),entitlementApplied:true},artist),'ACTIVATING');
});

test('backend tier DTO handles free, active and expired Premium without inventing a payment identity',()=>{
    assert.deepEqual(normalizeSubscription({tier:'FREE',playlistLimit:5}),freeSubscription());
    const premium=normalizeSubscription({tier:'PREMIUM',premiumUntil:new Date(Date.now()+86400000).toISOString(),playlistLimit:null});
    assert.equal(premium.status,'ACTIVE'); assert.equal(premium.planId,null); assert.equal(premium.playlistLimit,null);
    assert.deepEqual(normalizeSubscription(premium),premium);
    assert.equal(verifiedPaymentState({...order('SUCCESS'),entitlementApplied:true},premium),'ACTIVATING');
    assert.equal(normalizeSubscription({tier:'PREMIUM',premiumUntil:'2020-01-01T00:00:00Z'}).status,'EXPIRED');
    assert.throws(()=>normalizeSubscription({tier:'PREMIUM',premiumUntil:null}));
});
test('gateway redirect requires exact configured HTTPS host and no credentials or port',()=>{
    assert.equal(validatePaymentUrl('https://gateway.example/pay?order=1',['gateway.example']),'https://gateway.example/pay?order=1');
    for(const url of ['http://gateway.example/pay','https://gateway.example.evil/pay','https://user@gateway.example/pay','https://gateway.example:8443/pay','javascript:bad','//gateway.example/pay']) assert.throws(()=>validatePaymentUrl(url,['gateway.example']));
    assert.throws(()=>validatePaymentUrl('https://gateway.example/pay',[]));
});
test('API checkout sends only plan identity, CSRF and stable request identity, never client price',async()=>{
    let captured;
    const repo=createPremiumRepository({mode:'api',csrfToken:'csrf',paymentHosts:['gateway.example']},{fetcher:async(url,options)=>{captured={url,options};return json({order:order(),paymentUrl:'https://gateway.example/pay'});}});
    await repo.createCheckout('premium-month','same-request');
    assert.equal(captured.url,'/api/payments/vnpay/create'); assert.deepEqual(JSON.parse(captured.options.body),{planId:'premium-month'});
    assert.equal(captured.options.headers['Idempotency-Key'],'same-request'); assert.equal(captured.options.headers['X-CSRF-TOKEN'],'csrf');
    await assert.rejects(repo.simulate('order-1','SUCCESS'));
});
test('API order identity must match the requested order, including callback recovery',async()=>{
    const repo=createPremiumRepository({mode:'api'},{fetcher:async()=>json(order())});
    await assert.rejects(repo.getOrder('different')); await assert.rejects(repo.getOrder('../admin')); assert.equal((await repo.getOrder('order-1')).status,'PENDING');
});
test('API cannot fall back to demo plans or subscription on errors',async()=>{
    const repo=createPremiumRepository({mode:'api'},{fetcher:async()=>json({},403)});
    await assert.rejects(repo.getPlans()); await assert.rejects(repo.getSubscription()); await assert.rejects(repo.getOrders());
});
test('malformed prices and unsupported currency are rejected',()=>{
    for(const plan of [{id:'x',name:'X',amount:-1,currency:'VND',periodDays:30},{id:'x',name:'X',amount:2.5,currency:'VND',periodDays:30},{id:'x',name:'X',amount:100,currency:'USD',periodDays:30}]) assert.throws(()=>normalizePlans([plan]));
});
test('settled idempotent API response recovers its result without redirecting to pay again',async()=>{
    const repo=createPremiumRepository({mode:'api'},{fetcher:async()=>json({order:{...order('SUCCESS'),entitlementApplied:true}})});
    assert.equal((await repo.createCheckout('premium-month','same-request')).paymentUrl,null);
});
test('blocked storage does not report a successful demo order',async()=>{
    const repo=createPremiumRepository({}, {storage:{getItem:()=>null,setItem(){throw new Error('denied');}}});
    await assert.rejects(repo.createCheckout('premium-month','request-1')); assert.equal((await repo.getOrders()).length,0);
});

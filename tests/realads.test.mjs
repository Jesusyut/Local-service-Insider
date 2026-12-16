import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {realAdsCheckoutUrl,realAdsBooking,realAdsConversion,realAdsPayment,verifyRealAdsCal,verifyRealAdsStripe} from '../server/realads.mjs';

test('all three Stripe links record a purchase only after the configured amount is paid', () => {
 const event={type:'checkout.session.completed',created:1796688000,data:{object:{
  id:'cs_example',payment_link:'plink_standard',payment_status:'paid',currency:'usd',
  amount_subtotal:29700,amount_total:32076,customer_details:{email:'Buyer@Example.com'}
 }}};
 const session=event.data.object;
 const parse=()=>realAdsPayment(event,'plink_newsletter','plink_standard','plink_card');
 const checkout=realAdsCheckoutUrl('https://buy.stripe.com/example',new URLSearchParams('utm_source=facebook&utm_campaign=paver&other=drop'));
 session.client_reference_id=checkout.searchParams.get('client_reference_id');
 assert.equal(checkout.searchParams.get('other'),null);
 assert.equal(parse().utm,'utm_source=facebook&utm_campaign=paver');
 assert.equal(parse().value,320.76);
 session.payment_status='unpaid';
 assert.equal(parse(),null);
 session.payment_status='paid';
 session.payment_link='plink_unrelated';
 assert.equal(parse(),null);
 session.payment_link='plink_newsletter';
 assert.equal(parse(),null);
 session.amount_subtotal=session.amount_total=29000;
 event.type='checkout.session.async_payment_succeeded';
 const payment=parse();
 const purchase=realAdsConversion('Purchase','stripe-'+payment.id,payment.time,payment.email,{currency:'USD',value:payment.value});
 assert.equal(purchase.event_id,'stripe-cs_example');
 assert.equal(purchase.event_time,event.created);
 assert.deepEqual(purchase.custom_data,{currency:'USD',value:290});
 assert.match(purchase.user_data.em[0],/^[a-f0-9]{64}$/);
 assert.doesNotMatch(JSON.stringify(purchase),/buyer@example\.com/);
 session.payment_link='plink_card';
 assert.equal(parse(),null);
 session.amount_subtotal=session.amount_total=49700;
 assert.equal(parse().value,497);
 session.payment_link="plink_starter";
 assert.equal(realAdsPayment(event,"plink_newsletter","plink_standard","plink_card","plink_starter").value,497);
});

test('webhook signatures are checked against the raw body and Stripe timestamps expire', () => {
 const raw=Buffer.from('{"name":"fixture"}'),secret='mock-signing-secret';
 const time=Math.floor(Date.now()/1000);
 const stripe=createHmac('sha256',secret).update(time+'.').update(raw).digest('hex');
 const cal=createHmac('sha256',secret).update(raw).digest('hex');
 assert.equal(verifyRealAdsStripe(raw,`t=${time},v1=${stripe}`,secret,time*1000),true);
 assert.equal(verifyRealAdsStripe(raw,`t=${time},v1=${stripe}`,secret,(time+301)*1000),false);
 assert.equal(verifyRealAdsCal(raw,cal,secret),true);
 assert.equal(verifyRealAdsCal(Buffer.concat([raw,Buffer.from(' ')]),cal,secret),false);
});

test('starter offer omits direct booking and keeps Cal webhook tracking', () => {
 const booking={uid:'fixture-booking-1',status:'ACCEPTED',type:'strategy-session',attendees:[{email:'owner@example.com'}]};
 const event={triggerEvent:'BOOKING_CREATED',createdAt:'2026-12-08T00:00:00Z',payload:booking};
 const server=realAdsBooking(event,'8177052');
 assert.equal(server.event_name,'Schedule');
 assert.equal(realAdsBooking({...event,payload:{...booking,status:'PENDING'}},'8177052'),null);
 assert.equal(realAdsBooking({...event,triggerEvent:'BOOKING_RESCHEDULED'},'8177052'),null);
 const html=readFileSync(new URL('../public/realads/index.html',import.meta.url),'utf8');
 assert.doesNotMatch(html,/bookingSuccessfulV2|cal-inline/);
 assert.equal([...html.matchAll(/REALADS_STARTER_CHECKOUT/g)].length,2);
 assert.doesNotMatch(html,/REALADS_STANDARD_CHECKOUT|\/realads\/checkout|\$297|\$2,997/);
 assert.deepEqual(realAdsBooking(event,'8177052'),server);
 assert.equal(server.event_id,'cal-fixture-booking-1');
});

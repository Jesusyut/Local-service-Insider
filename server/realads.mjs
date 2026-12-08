import {createHash, createHmac, timingSafeEqual} from 'node:crypto';

const realAdsPrice = 29000;

export function realAdsEmail(value) {
 const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
 return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

export function realAdsNewsletterReady() {
 const calendar = URL.parse(process.env.REALADS_PAID_CALENDAR_URL || '');
 return Boolean(process.env.REALADS_NEWSLETTER_ENABLED==='true' && process.env.BREVO_API_KEY &&
  /^[1-9]\d*$/.test(process.env.REALADS_BREVO_LIST_ID || '') &&
  /^[1-9]\d*$/.test(process.env.REALADS_BREVO_PAID_LIST_ID || '') &&
  process.env.REALADS_BREVO_PAID_LIST_ID !== process.env.REALADS_BREVO_LIST_ID &&
  /^plink_\w+$/.test(process.env.REALADS_STRIPE_PAYMENT_LINK_ID || '') &&
  process.env.REALADS_STRIPE_WEBHOOK_SECRET && process.env.REALADS_BOOKING_SENDER &&
  calendar?.protocol === 'https:' && calendar.hostname === 'cal.com');
}

export function realAdsSignupKey(email) {
 return 'realads-newsletter-' + createHash('sha256').update(email).digest('hex');
}

export function verifyRealAdsStripe(raw, header, secret, now = Date.now()) {
 const fields = String(header || '').split(',');
 const timestamp = fields.find(field => /^t=\d+$/.test(field))?.slice(2);
 if (!secret || !timestamp || Math.abs(now / 1000 - Number(timestamp)) > 300) return false;
 const expected = createHmac('sha256', secret).update(timestamp + '.').update(raw).digest();
 return fields.some(field => /^v1=[a-f\d]{64}$/i.test(field) &&
  timingSafeEqual(expected, Buffer.from(field.slice(3), 'hex')));
}

export function realAdsPayment(event, paymentLinkId) {
 if (!['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event?.type)) return null;
 const session = event.data?.object;
 if (!paymentLinkId || session?.payment_link !== paymentLinkId || session.payment_status !== 'paid' ||
     session.currency !== 'usd' || session.amount_subtotal !== realAdsPrice ||
     !Number.isSafeInteger(session.amount_total) || session.amount_total < realAdsPrice) return null;
 const email = realAdsEmail(session.customer_details?.email || session.customer_email);
 if (!email || !/^cs_\w+$/.test(session.id || '')) return null;
 return {id: session.id, email};
}

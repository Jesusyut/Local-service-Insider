import {createHash, createHmac, timingSafeEqual} from 'node:crypto';

const realAdsPrice = 29000;
const realAdsStandardPrice = 29700;
export const realAdsPixelId = '3101428330208007';

const utmKeys = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"];

export function realAdsUtm(params) {
 const result = new URLSearchParams();
 for (const key of utmKeys) {
  const value = params.get(key);
  if (value && value.length <= 250) result.set(key,value);
 }
 return result;
}

export function realAdsCheckoutUrl(base, params) {
 const url = new URL(base);
 const utm = realAdsUtm(params);
 for (const [key,value] of utm) url.searchParams.set(key,value);
 if (utm.size) {
  const values = utmKeys.map(key => utm.get(key));
  const reference = "lsi_" + Buffer.from(JSON.stringify(values)).toString("base64url");
  if (reference.length <= 200) url.searchParams.set("client_reference_id",reference);
 }
 return url;
}

function realAdsBookingUtm(reference) {
 if (!/^lsi_[\w-]{1,196}$/.test(reference || "")) return "";
 try {
  const values = JSON.parse(Buffer.from(reference.slice(4),"base64url"));
  if (!Array.isArray(values) || values.length !== utmKeys.length) return "";
  return realAdsUtm(new URLSearchParams(utmKeys.flatMap((key,index) =>
   typeof values[index] === "string" ? [[key,values[index]]] : []))).toString();
 } catch { return ""; }
}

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

export function realAdsPayment(event, paymentLinkId, standardPaymentLinkId, cardPaymentLinkId, starterLinkId) {
 if (!['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event?.type)) return null;
 const session = event.data?.object;
 const expectedPrice = session?.payment_link && [cardPaymentLinkId, starterLinkId].includes(session.payment_link) ? 49700 :
  session?.payment_link && session.payment_link === standardPaymentLinkId ? realAdsStandardPrice :
  session?.payment_link && session.payment_link === paymentLinkId ? realAdsPrice : null;
 if (!expectedPrice || session.payment_status !== 'paid' ||
     session.currency !== 'usd' || session.amount_subtotal !== expectedPrice ||
     !Number.isSafeInteger(session.amount_total) || session.amount_total < expectedPrice) return null;
 const email = realAdsEmail(session.customer_details?.email || session.customer_email);
 if (!email || !/^cs_\w+$/.test(session.id || '')) return null;
 const starter = session.payment_link === starterLinkId;
 const utm = starter || expectedPrice === realAdsStandardPrice ? realAdsBookingUtm(session.client_reference_id) : "";
 return {id: session.id, email, value: session.amount_total / 100, time: event.created, ...(utm && {utm}), ...(starter && {starter})};
}

export function realAdsConversion(name, id, time, email, customData) {
 return {
  event_name: name,
  event_id: id,
  event_time: Number.isSafeInteger(time) && time > 0 ? time : Math.floor(Date.now()/1000),
  action_source: 'other',
  user_data: {em: [createHash('sha256').update(email).digest('hex')]},
  ...(customData ? {custom_data: customData} : {})
 };
}

export function verifyRealAdsCal(raw, signature, secret) {
 if (!secret || typeof signature !== 'string' || !/^[a-f\d]{64}$/i.test(signature)) return false;
 return timingSafeEqual(createHmac('sha256', secret).update(raw).digest(), Buffer.from(signature, 'hex'));
}

export function realAdsBooking(event, eventTypeId) {
 const booking = event?.payload;
 const strategySession = booking?.type === 'strategy-session' ||
  (eventTypeId && String(booking?.eventTypeId) === eventTypeId);
 if (event?.triggerEvent !== 'BOOKING_CREATED' || !strategySession || booking.status !== 'ACCEPTED' ||
     !/^[\w-]{4,128}$/.test(booking.uid || '')) return null;
 const email = realAdsEmail(booking.attendees?.[0]?.email);
 if (!email) return null;
 return realAdsConversion('Schedule', 'cal-'+booking.uid, Math.floor(Date.parse(event.createdAt)/1000), email);
}

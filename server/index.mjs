import {dataMoonPage} from './datamoon.mjs';
import {realAdsCheckoutUrl,realAdsUtm,realAdsBooking,realAdsConversion,realAdsEmail,realAdsNewsletterReady,realAdsPayment,realAdsSignupKey,verifyRealAdsCal,verifyRealAdsStripe} from './realads.mjs';
import {isArchived,archiveTarget,archiveHTML,legacyPosts} from './funnel-archive.mjs';
import {startYard} from './yard-runtime.mjs';
import {loadTireInventory} from './tire-inventory.mjs';
import http from 'node:http';
import {renderSearchPage,seoPath,siteOrigin} from './seo.mjs';
import {createSpamCheck} from './spam-check.mjs';
import {captureDeals,dealsInterest} from './deals.mjs';
import {capturePreview} from './starlight-preview.mjs';
import {starlightConfig,placeStarlightOrder,findCode,stripeWebhook} from './starlight.mjs';
import {ensureStarlitTemplate} from './brevo-template.mjs';
import {starlitLink} from './starlit-links.mjs';
import {tickStarlit,enrollStarlit,rescheduleStarlit} from './starlit-sequence.mjs';
import {captureIntake,completeIntake,rateIntake,requestQuote,localToday} from './intake.mjs';
import {readFile} from 'node:fs/promises';
import {randomUUID,createHmac,timingSafeEqual,randomBytes} from 'node:crypto';
import {query,transaction,init} from './db.mjs';
import {services,options,types,drivers,newsletterConsent,leadConsent,copy} from './catalog.mjs';
import {market} from './seeds.mjs';
import {reportEmail} from './report-copy.mjs';
import {computeRange,verdict,validZip,withExpectedAddons} from './pricing.mjs';
import {enqueue,drain,hash,meta,deliver} from './integrations.mjs';
const now=()=>new Date().toISOString();
const production=process.env.NODE_ENV==='production';
if(production&&!process.env.SESSION_SECRET)throw new Error('SESSION_SECRET is required');
const secret=process.env.SESSION_SECRET||randomBytes(32).toString('hex');
const sign=s=>createHmac('sha256',secret).update(s).digest('hex');
function equal(a,b){const x=Buffer.from(a||''),y=Buffer.from(b||'');return x.length===y.length&&timingSafeEqual(x,y);}
function fail(message,status=400){throw Object.assign(new Error(message),{status});}
function text(v,max=100){return String(v||'').trim().slice(0,max);}
async function realAdsWebhookBody(req){
 const chunks=[];
 let length=0;
 for await(const part of req){
  length+=part.length;
  if(length>500000)fail('Request too large',413);
  chunks.push(part);
 }
 return Buffer.concat(chunks);
}
const realAdsStandardCheckout=URL.parse(process.env.REALADS_STANDARD_CHECKOUT_URL||'');
const realAdsStarterCheckout=URL.parse(process.env.REALADS_STARTER_CHECKOUT_URL||"");
const realAdsHasStarterCheckout=realAdsStarterCheckout?.origin==="https://buy.stripe.com" &&
 /^plink_\w+$/.test(process.env.REALADS_STRIPE_STARTER_LINK_ID||"");
const realAdsCardCheckout=URL.parse(process.env.REALADS_CARD_CHECKOUT_URL||'');
const realAdsHasCardCheckout=realAdsCardCheckout?.origin==='https://buy.stripe.com' &&
 /^plink_\w+$/.test(process.env.REALADS_STRIPE_CARD_LINK_ID||'');
const realAdsHasStandardCheckout=realAdsStandardCheckout?.origin==='https://buy.stripe.com' &&
 /^plink_\w+$/.test(process.env.REALADS_STRIPE_STANDARD_LINK_ID||'');
function session(req){const token=(req.headers.cookie||'').split('; ').find(c=>c.startsWith('admin='))?.slice(6)||'';const [expiry,sig]=token.split('.');return Number(expiry)>Date.now()&&equal(sig,sign(expiry));}
function json(res,data,status=200,headers={}){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store',...headers});res.end(JSON.stringify(data));}
async function body(req){let s='';for await(const part of req){s+=part;if(s.length>20000)fail('Request too large',413);}try{return JSON.parse(s||'{}');}catch{fail('Invalid JSON');}}
const limits=new Map();
function rate(req,scope,max=30){const ip=(req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',').pop().trim();const key=scope+ip;let record=limits.get(key);if(!record||record.until<Date.now())record={count:0,until:Date.now()+600000};record.count++;limits.set(key,record);if(record.count>max)fail('Please wait a few minutes before trying again.',429);if(limits.size>10000)for(const [k,v]of limits)if(v.until<Date.now())limits.delete(k);}
const spamCheck=createSpamCheck({siteKey:process.env.TURNSTILE_SITE_KEY,secretKey:process.env.TURNSTILE_SECRET_KEY});
const turnstile=token=>spamCheck.verify(token);
function validateCheck(b){const year=Number(b.year),amount=b.noQuote?null:Number(b.amount);if(!Number.isInteger(year)||year<1990||year>new Date().getFullYear()+1)fail('Choose a valid vehicle year.');if(!text(b.make)||!text(b.model)||!types.includes(b.vehicleType)||!options.some(o=>o.id===b.option))fail('Complete your vehicle and service details.');if(amount!==null&&(!Number.isFinite(amount)||amount<=0||amount>100000))fail('Enter a quote between $1 and $100,000.');return {market,year,make:text(b.make),model:text(b.model),vehicleType:b.vehicleType,option:b.option,amount,shopName:text(b.shopName),source:Object.fromEntries(['utm_source','utm_medium','utm_campaign','utm_content','utm_term','fbclid'].map(k=>[k,text(b.source?.[k],200)]))};}
async function rangeFor(option,type){
 const cutoff=new Date();cutoff.setFullYear(cutoff.getFullYear()-1);
 const [a,b,f]=await Promise.all([
 query("SELECT q.amount,q.zip,c.payload FROM quotes q JOIN checks c ON c.quote_id=q.id WHERE q.service_option_id=$1 AND q.vehicle_type=$2 AND q.status='approved' AND q.amount IS NOT NULL AND q.created_at >= $3",[option,type,cutoff.toISOString()]),
 query('SELECT low,typical,high,updated_at,source_note FROM market_price_ranges WHERE market=$1 AND service_option_id=$2 AND vehicle_type=$3',[market,option,type]),
 query('SELECT low,typical,high,updated_at,source_note FROM market_service_ranges WHERE market=$1 AND service_id=$2 AND vehicle_type=$3',[market,option.split(':')[0],type])]);
 const values=a.rows.filter(r=>JSON.parse(r.payload).market===market&&(r.zip===''||validZip(r.zip))).map(r=>Number(r.amount));
 const exact=computeRange(values,b.rows[0]||null);if(exact)return withExpectedAddons(option,exact);
 // An unspecified coating duration can use the broader coating/body-type range.
 // Coverage-specific tint/PPF/wrap options must not inherit unrelated job scopes.
 if(f.rows[0])return withExpectedAddons(option,{...f.rows[0],source:'service-fallback',samples:values.length});
 return null;
}
let catalogCache;
async function publicCatalog(){if(catalogCache&&catalogCache.until>Date.now())return catalogCache.value;
 const availability={};await Promise.all(options.map(async o=>{availability[o.id]=(await Promise.all(types.map(async t=>await rangeFor(o.id,t)?t:null))).filter(Boolean);}));
 const visible=services.map(s=>({...s,options:s.options.filter(([id])=>availability[s.id+':'+id].length)})).filter(s=>s.options.length);
 const value={services:visible,availability,types:types.filter(t=>Object.values(availability).some(v=>v.includes(t)))};catalogCache={value,until:Date.now()+60000};return value;
}
async function checkRecord(id){const c=(await query('SELECT * FROM checks WHERE id=$1',[id])).rows[0];if(!c||JSON.parse(c.payload).market!==market)fail('This report is no longer available in this area. Start a new local check.',404);return c;}
async function matchingShops(p,zip){if(zip&&!validZip(zip))return [];const {rows}=await query('SELECT s.*,COALESCE(pp.paid_active,0) AS paid_active FROM shops s JOIN partner_placements pp ON pp.shop_id=s.id WHERE s.vetted=1 AND pp.market=$1 ORDER BY s.id',[market]);return rows.filter(s=>JSON.parse(s.services).includes(p.option.split(':')[0])&&(!zip||JSON.parse(s.zips).includes(zip)||JSON.parse(s.zips).includes('*')));}
function dealCards(shops){const eligible=shops.filter(s=>s.paid_active===1&&s.deal_active===1&&s.deal_text.trim()).slice(0,3);return eligible.length>=2?eligible.map(s=>({id:s.id,name:s.name,deal:s.deal_text})):[];}
async function priceDrivers(option){const row=(await query('SELECT drivers FROM service_content WHERE service_id=$1',[option.split(':')[0]])).rows[0];return row?JSON.parse(row.drivers):drivers;}
async function emailStatus(id){if(!process.env.RESEND_API_KEY||!process.env.EMAIL_FROM)return 'not-configured';const j=(await query('SELECT status FROM outbox WHERE id=$1',['report-'+id])).rows[0];return j?.status==='sent'?'sent':'queued';}
async function resume(id){const c=await checkRecord(id);if(!c.subscriber_id||Date.now()-Date.parse(c.created_at)>30*86400000)fail('This report link has expired. Start a new check.',404);const s=(await query('SELECT * FROM subscribers WHERE id=$1',[c.subscriber_id])).rows[0],p=JSON.parse(c.payload),shops=await matchingShops(p,s.zip);return {...JSON.parse(c.report),vehicle:p,firstName:s.first_name,email:s.email,zip:s.zip,drivers:await priceDrivers(p.option),emailStatus:await emailStatus(id),shops:dealCards(shops),quoteRequestsAvailable:shops.length>0,partners:[]};}
const cache=new Map();
async function vehicleData(url){const hit=cache.get(url);if(hit&&hit.until>Date.now())return hit.data;const r=await fetch('https://vpic.nhtsa.dot.gov/api/vehicles/'+url,{signal:AbortSignal.timeout(12000)});if(!r.ok)fail('Vehicle lookup is temporarily unavailable. You can type your vehicle below.',502);const data=(await r.json()).Results;cache.set(url,{data,until:Date.now()+86400000});return data;}
let databaseReady=true;
try{await init();await publicCatalog();}catch(error){databaseReady=false;console.error('Database unavailable:',error.code||error.message);}
let yardApp=null;
if(databaseReady&&process.env.DATABASE_URL){try{yardApp=await startYard({secret});}catch(error){console.error('Yard services unavailable:',error.code||error.message);}}
const server=http.createServer(async(req,res)=>{try{
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');res.setHeader('X-Frame-Options','DENY');
 res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' https://challenges.cloudflare.com https://connect.facebook.net; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https://www.facebook.com; frame-src https://challenges.cloudflare.com; connect-src 'self' https://www.facebook.com https://challenges.cloudflare.com https://hooks.zapier.com; base-uri 'self'; form-action 'self'");
 const url=new URL(req.url,'http://localhost'),path=url.pathname;
 if(!['GET','HEAD'].includes(req.method)){const origin=req.headers.origin;if(origin&&origin!==`http://${req.headers.host}`&&origin!==`https://${req.headers.host}`&&origin!==process.env.PUBLIC_URL)fail('Invalid request origin',403);}
 if(['GET','HEAD'].includes(req.method)&&['/visitor-privacy.js','/visitor-privacy.css'].includes(path)){
  const asset=await readFile(new URL('../public'+path,import.meta.url));
  res.writeHead(200,{'Content-Type':path.endsWith('.js')?'text/javascript':'text/css','Cache-Control':'no-cache'});
  return res.end(req.method==='HEAD'?undefined:asset);
 }
 if(path.startsWith('/yard-api/')){if(!yardApp)return json(res,{error:'Yard API requires Postgres.'},503);req.originalUrl=req.url;req.url=req.url.slice('/yard-api'.length);return yardApp(req,res);}
 if(isArchived()&&req.method==='POST'&&legacyPosts.has(path))return json(res,{error:'This funnel is archived and no longer accepts new submissions.'},410);
 if(isArchived()&&['GET','HEAD'].includes(req.method)){
  if(path==='/archive/car-care'||path==='/archive/starlight'){const html=dataMoonPage(req,res,await archiveHTML(path.endsWith('starlight')?'starlight':'car-care'));res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','X-Robots-Tag':'noindex, nofollow'});return res.end(req.method==='HEAD'?undefined:html);}
  const target=archiveTarget(path)||(path===seoPath?'/archive/car-care':null);if(target){res.writeHead(302,{Location:target,'Cache-Control':'no-store','X-Robots-Tag':'noindex'});return res.end();}
  const staticFiles={'/':'index.html','/css/lead-saver.css':'css/lead-saver.css','/js/lead-saver.js':'js/lead-saver.js','/turf/':'turf/index.html','/turf/index.html':'turf/index.html','/turf/book.html':'turf/book.html','/turf/thanks.html':'turf/thanks.html','/yard/privacy':'turf/privacy.html','/yard/terms':'turf/terms.html','/archive.css':'public/archive.css'};
  const safeAsset=/^\/turf\/(?:css\/turf\.css|js\/(?:config|quiz|book|thanks)\.js)$/.test(path)?path.slice(1):null;
  const file=staticFiles[path]||safeAsset;if(file){const raw=await readFile(new URL('../'+file,import.meta.url));const data=file.endsWith('.html')?dataMoonPage(req,res,raw):raw;res.writeHead(200,{'Content-Type':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html; charset=utf-8','Cache-Control':'no-cache'});return res.end(req.method==='HEAD'?undefined:data);}
  if(path==='/sitemap.xml'){res.writeHead(200,{'Content-Type':'application/xml'});return res.end('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>'+siteOrigin()+'/</loc></url></urlset>');}
 }
 if(path==='/healthz'){if(databaseReady)await query('SELECT 1');return json(res,{ok:true,database:databaseReady});}
 if(process.env.MAINTENANCE_MODE==='true'){res.setHeader('Retry-After','120');return json(res,{error:'We are updating the price checker. Please try again shortly.'},503);}
 if(path==='/api/p-street-inventory'&&req.method==='GET'){rate(req,'tire-inventory',60);try{return json(res,await loadTireInventory(url.searchParams.get('sheet')||process.env.PSTREET_INVENTORY_CSV_URL||''));}catch{return json(res,{error:'Unable to load inventory. Check the published CSV link and required columns.'},400);}}
 if(path==='/tire-inventory-sample.csv'&&req.method==='GET'){const csv=await readFile(new URL('../public/tire-inventory-sample.csv',import.meta.url));res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="tire-inventory-sample.csv"','Cache-Control':'no-cache'});return res.end(csv);}
 if((path==="/preview/chocos"||path==="/preview/chocos/")&&["GET","HEAD"].includes(req.method)){
  const page=await readFile(new URL("../public/chocos-preview.html",import.meta.url));
  res.writeHead(200,{
   "Content-Type":"text/html; charset=utf-8",
   "X-Robots-Tag":"noindex, nofollow",
   "Cache-Control":"no-cache",
   "Content-Security-Policy":"default-src 'none'; script-src 'self' 'unsafe-inline' https://connect.facebook.net; style-src 'unsafe-inline'; frame-src https://www.facebook.com; img-src https://www.facebook.com; connect-src 'self' https://www.facebook.com; base-uri 'none'; form-action 'none'"
  });
  return res.end(req.method==="HEAD"?undefined:page);
 }
 if(path==="/preview/chocos-lead.js"&&["GET","HEAD"].includes(req.method)){
  const script=await readFile(new URL("../public/chocos-lead.js",import.meta.url));
  res.writeHead(200,{"Content-Type":"text/javascript; charset=utf-8","Cache-Control":"no-cache"});
  return res.end(req.method==="HEAD"?undefined:script);
 }
 if(path==="/api/advertising-inquiry"&&req.method==="POST"){
  rate(req,"advertising-inquiry",10);
  if(req.headers.origin&&![siteOrigin(),"https://localserviceinsider.com"].includes(req.headers.origin))fail("Open the inquiry form on Local Service Insider.",403);
  const payload=await body(req);
  const name=text(payload?.name,100),business=text(payload?.business,120),goal=text(payload?.goal,600);
  const email=realAdsEmail(payload?.email), eventId=payload?.eventId;
  if(payload?.website||!name||!business||!goal||!email||typeof eventId!=="string"||!/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(eventId))fail("Enter your name, business, email and service area.");
  const to=process.env.ADMIN_EMAIL||process.env.REALADS_BOOKING_SENDER;
  if(!to)fail("The inquiry form is temporarily unavailable.",503);
  const emailJob={to,subject:"New advertising inquiry",text:[name,business,email,goal,"Source: Choco’s landing page preview"].join("\n")};
  const conversion=realAdsConversion("Lead",eventId,undefined,email,{content_name:"Advertising inquiry"});
  const userAgent=text(req.headers["user-agent"],500);
  if(userAgent){
   conversion.action_source="website";
   conversion.event_source_url="https://localserviceinsider.com/preview/chocos";
   conversion.user_data.client_user_agent=userAgent;
  }
  await transaction(async q=>{
   for(const [kind,job] of [["lead-email",emailJob],["realads-meta",conversion]]){
    await q("INSERT INTO outbox(id,kind,payload,status,created_at) VALUES($1,$2,$3,$4,$5) ON CONFLICT(id) DO NOTHING",
     ["advertising-"+kind+"-"+eventId,kind,JSON.stringify(job),"pending",now()]);
   }
  });
  void drain().catch(()=>{});
  return json(res,{ok:true,eventId});
 }
 if(path==='/realads' || path==='/realads/'){
  const template = await readFile(new URL('../public/realads/index.html',import.meta.url),'utf8');
  const utm = realAdsUtm(url.searchParams).toString().replaceAll("&","&amp;");
  const checkout = "/realads/starter-checkout" + (utm ? "?" + utm : "");
  const page = template.replaceAll("<!-- REALADS_STARTER_CHECKOUT -->", realAdsHasStarterCheckout
   ? '<a class="btn" href="' + checkout + '">Get started for $497</a>' : "");
  res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'unsafe-inline' https://app.cal.com https://connect.facebook.net; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: https://www.facebook.com; frame-src https://cal.com https://app.cal.com; connect-src 'self' https://www.facebook.com https://cal.com https://app.cal.com; base-uri 'none'; form-action 'none'");
  const html=dataMoonPage(req,res,page);
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache'});
  return res.end(req.method==='HEAD'?undefined:html);
 }
 if((path==='/realads2'||path==='/realads2/')&&['GET','HEAD'].includes(req.method)){
  const template=await readFile(new URL('../public/realads/card.html',import.meta.url),'utf8');
  const page=template.replace('<!-- REALADS_CARD_CHECKOUT -->',realAdsHasCardCheckout ?
   '<a href="/realads2/checkout">Pay $497 online</a>' : '');
  res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'unsafe-inline' https://connect.facebook.net; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' https://www.facebook.com; connect-src https://www.facebook.com; base-uri 'none'; form-action 'none'");
  const html=dataMoonPage(req,res,page);
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache'});
  return res.end(req.method==='HEAD'?undefined:html);
 }
 if(path==="/realads/starter-checkout"&&["GET","HEAD"].includes(req.method)){
  if(!realAdsHasStarterCheckout)fail("Checkout is unavailable",404);
  const checkout=realAdsCheckoutUrl(realAdsStarterCheckout,url.searchParams);
  res.writeHead(303,{"Location":checkout.href,"Cache-Control":"no-store"});
  return res.end();
 }
 if(path==='/realads2/checkout'&&['GET','HEAD'].includes(req.method)){
  if(!realAdsHasCardCheckout)fail('Checkout is unavailable',404);
  res.writeHead(303,{'Location':realAdsCardCheckout.href,'Cache-Control':'no-store'});
  return res.end();
 }
 if(path==='/realads/checkout'&&['GET','HEAD'].includes(req.method)){
  if(!realAdsHasStandardCheckout)fail('Checkout is unavailable',404);
  res.writeHead(303,{'Location':realAdsCheckoutUrl(realAdsStandardCheckout,url.searchParams).href,'Cache-Control':'no-store'});
  return res.end();
 }
 if(path==='/api/realads/newsletter'&&req.method==='POST'){
  rate(req,'realads-newsletter',6);
  if(!realAdsNewsletterReady())fail('Newsletter is temporarily unavailable',503);
  const email=realAdsEmail((await body(req))?.email);
  if(!email)fail('Enter a valid email address');
  const eventId=randomUUID();
  const result=await query("INSERT INTO outbox(id,kind,payload,status,created_at) VALUES($1,$2,$3,$4,$5) ON CONFLICT(id) DO NOTHING RETURNING id",
   [realAdsSignupKey(email),'realads-newsletter',JSON.stringify({email}),'pending',now()]);
  void drain().catch(()=>{});
  return json(res,{ok:true,...(result.rows.length?{eventId}:{})});
 }
 if(path==='/api/realads/stripe-webhook'&&req.method==='POST'){
  const raw=await realAdsWebhookBody(req);
  if(!verifyRealAdsStripe(raw,req.headers['stripe-signature'],process.env.REALADS_STRIPE_WEBHOOK_SECRET))fail('Bad signature',400);
  let event;
  try{event=JSON.parse(raw);}catch{fail('Invalid JSON');}
  const payment=realAdsPayment(event,process.env.REALADS_STRIPE_PAYMENT_LINK_ID,process.env.REALADS_STRIPE_STANDARD_LINK_ID,process.env.REALADS_STRIPE_CARD_LINK_ID,process.env.REALADS_STRIPE_STARTER_LINK_ID);
  if(payment){
   const purchaseId='stripe-'+payment.id;
   const purchase=realAdsConversion('Purchase',purchaseId,payment.time,payment.email,{currency:'USD',value:payment.value});
   await enqueue('realads-meta',purchase,'realads-meta-'+purchaseId);
   await enqueue('realads-paid',{email:payment.email,utm:payment.utm,starter:payment.starter},'realads-paid-'+payment.id);
   void drain().catch(()=>{});
  }
  return json(res,{received:true});
 }
 if(path==='/api/realads/cal-webhook'&&req.method==='POST'){
  const raw=await realAdsWebhookBody(req);
  if(!verifyRealAdsCal(raw,req.headers['x-cal-signature-256'],process.env.REALADS_CAL_WEBHOOK_SECRET))fail('Bad signature',400);
  let event;
  try{event=JSON.parse(raw);}catch{fail('Invalid JSON');}
  const booking=realAdsBooking(event,process.env.REALADS_CAL_EVENT_TYPE_ID);
  if(booking){
   await enqueue('realads-meta',booking,'realads-meta-'+booking.event_id);
   void drain().catch(()=>{});
  }
  return json(res,{received:true});
 }
 if(/^\/realads\/img\/(gb[123]|ryan)\.jpg$/.test(path)){
  const image = await readFile(new URL('../public'+path,import.meta.url));
  res.writeHead(200,{'Content-Type':'image/jpeg','Cache-Control':'public, max-age=86400'});
  return res.end(req.method==='HEAD'?undefined:image);
 }
 if(path==='/api/config')return json(res,{localToday:localToday(),...(await publicCatalog()),copy,drivers,newsletterConsent,leadConsent,turnstileSiteKey:spamCheck.siteKey,metaPixelId:process.env.META_PIXEL_ID||'',yearMax:new Date().getFullYear()+1});
 if(path==='/api/starlight')return json(res,{...starlightConfig(),turnstileSiteKey:spamCheck.siteKey,metaPixelId:process.env.META_PIXEL_ID||''});
 if(path==='/api/starlight-code'){rate(req,'starlight-code',30);const c=findCode(url.searchParams.get('code'));return c?json(res,c):json(res,{error:'That code isn’t valid.'},404);}
 if(path==='/api/stripe-webhook'&&req.method==='POST'){let raw='';for await(const part of req){raw+=part;if(raw.length>500000)fail('Request too large',413);}const result=await stripeWebhook(raw,req.headers['stripe-signature']);void drain().catch(()=>{});return json(res,result);}
 if(path==='/api/starlight-order'&&req.method==='POST'){rate(req,'starlight',20);const result=await placeStarlightOrder(await body(req),{turnstile});void drain().catch(()=>{});return json(res,result);}
 if(path==='/api/deals/interest'&&req.method==='POST'){rate(req,'deals-interest',30);const result=await dealsInterest(await body(req));void drain().catch(()=>{});return json(res,result);}
 if(path==='/api/starlight-preview'&&req.method==='POST'){rate(req,'preview',15);const result=await capturePreview(await body(req),{turnstile});void drain().catch(()=>{});return json(res,result);}
 if(path==='/api/deals'&&req.method==='POST'){rate(req,'deals',15);const result=await captureDeals(await body(req),{turnstile});void drain().catch(()=>{});return json(res,result);}
 if(path==='/api/intake'&&req.method==='POST'){rate(req,'intake',15);const result=await captureIntake(await body(req),{turnstile});void drain().catch(()=>{});return json(res,result);}
 if(path==='/api/intake/rate'&&req.method==='POST'){rate(req,'intake-rate',30);const result=await rateIntake(await body(req),{rangeFor});void drain().catch(()=>{});return json(res,result);}
 if(path==='/api/intake/quote'&&req.method==='POST'){rate(req,'intake-quote',10);const result=await requestQuote(await body(req),{turnstile});void drain().catch(()=>{});return json(res,result);}
 if(path==='/api/intake/estimate'&&req.method==='POST'){rate(req,'intake-estimate',30);const result=await completeIntake(await body(req),{rangeFor});void drain().catch(()=>{});return json(res,result);}
 if(path==='/api/resume'&&req.method==='GET'){rate(req,'resume',40);res.setHeader('Referrer-Policy','no-referrer');return json(res,await resume(url.searchParams.get('id')));}
 if(path==='/api/delivery'&&req.method==='GET'){rate(req,'delivery',100);const c=await checkRecord(url.searchParams.get('id'));if(!c.subscriber_id)fail('Not found',404);return json(res,{emailStatus:await emailStatus(c.id)});}
 if(path==='/api/vehicles'){rate(req,'vehicles',100);const make=text(url.searchParams.get('make')),year=Number(url.searchParams.get('year'));if(make){if(!Number.isInteger(year)||year<1990||year>new Date().getFullYear()+1)fail('Invalid year');return json(res,(await vehicleData(`GetModelsForMakeYear/make/${encodeURIComponent(make)}/modelyear/${year}?format=json`)).map(r=>r.Model_Name).sort());}return json(res,(await vehicleData('GetMakesForVehicleType/car?format=json')).map(r=>r.MakeName).sort());}
 if(path==='/api/events'&&req.method==='POST'){rate(req,'events',100);const b=await body(req);if(!['ViewContent','CheckStarted','VehicleViewed','VehicleTypeViewed','ServiceViewed','ServiceOptionsViewed','QuoteViewed','GateViewed','ResultViewed','QuoteTimingViewed','QuoteZipViewed','QuoteContactViewed','QuoteThanksViewed'].includes(b.name))fail('Invalid event');const id=randomUUID();await query('INSERT INTO events(id,name,campaign,created_at) VALUES($1,$2,$3,$4)',[id,b.name,text(b.campaign),now()]);if(b.name==='ViewContent')await meta(b.name,id,process.env.PUBLIC_URL||process.env.RENDER_EXTERNAL_URL||'http://localhost:3000',{client_user_agent:req.headers['user-agent'],client_ip_address:String(req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',')[0].trim()});return json(res,{eventId:id});}
 if(path==='/api/check'&&req.method==='POST'){rate(req,'check');const p=validateCheck(await body(req));const range=await rangeFor(p.option,p.vehicleType);if(!range)fail('This option is not available yet. Choose a priced local service.',409);const result={...verdict(p.amount,range),range};if(p.option.startsWith('smog:'))result.explanation=copy[p.amount!==null&&p.amount>range.high?'result.smog.over':'result.smog.fair'];const id=randomUUID();await query('INSERT INTO checks(id,payload,report,created_at) VALUES($1,$2,$3,$4)',[id,JSON.stringify(p),JSON.stringify(result),now()]);return json(res,{id,verdict:result.verdict,explanation:result.explanation});}
 if(path==='/api/report'&&req.method==='POST'){
  rate(req,'report',15);const b=await body(req);await turnstile(b.turnstileToken);if(b.disclosureVersion!=='weekly-deals-alerts-v5-local')fail('Please refresh to view the current email disclosure.');const email=text(b.email,254).toLowerCase(),name=text(b.firstName,80),zip='';if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!name)fail('Enter your name and a valid email.');const c=await checkRecord(b.id),p=JSON.parse(c.payload),report=JSON.parse(c.report);
  let subscriberId,quoteId=c.quote_id;await transaction(async q=>{const fresh=(await q("SELECT * FROM checks WHERE id=$1"+(process.env.DATABASE_URL?" FOR UPDATE":""),[c.id])).rows[0];quoteId=fresh.quote_id;const existing=(await q('SELECT id FROM subscribers WHERE email=$1',[email])).rows[0];subscriberId=existing?.id||randomUUID();const saved=await q('INSERT INTO subscribers(id,first_name,email,zip,consent_at,consent_text,source,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(email) DO UPDATE SET first_name=excluded.first_name,consent_at=excluded.consent_at,consent_text=excluded.consent_text RETURNING id',[subscriberId,name,email,zip,now(),newsletterConsent,JSON.stringify(p.source),now()]);subscriberId=saved.rows[0].id;if(c.subscriber_id&&c.subscriber_id!==subscriberId)fail('Start a new check for another email.',409);if(!quoteId){quoteId=randomUUID();const flagged=report.range&&p.amount!==null&&(p.amount>report.range.typical*3||p.amount<report.range.typical/3)?1:0;await q('INSERT INTO quotes(id,subscriber_id,service_option_id,vehicle_year,make,model,vehicle_type,amount,shop_name,zip,status,flagged,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)',[quoteId,subscriberId,p.option,p.year,p.make,p.model,p.vehicleType,p.amount,p.shopName,zip,'pending',flagged,now()]);await q('UPDATE checks SET subscriber_id=$1,quote_id=$2 WHERE id=$3',[subscriberId,quoteId,c.id]);}});
  const shops=await matchingShops(p,zip);
  if(!c.subscriber_id){
   const option=options.find(o=>o.id===p.option),base=process.env.PUBLIC_URL||process.env.RENDER_EXTERNAL_URL||'http://localhost:3000';
   await enqueue('telegram',{id:c.id,stage:'Price report requested',firstName:name,email,service:option.service,option:p.option,year:p.year,make:p.make,model:p.model,vehicleType:p.vehicleType,amount:p.amount,shopName:p.shopName,range:report.range,newsletterConsent,source:p.source,capturedAt:now()},'telegram-report-'+c.id);
   await enqueue('report',reportEmail({name,email,p,report,service:option.service,link:base.replace(/\/$/,'')+'/price-check#request='+encodeURIComponent(c.id)}),'report-'+c.id);
   await enqueue('newsletter',{email,reactivate_existing:false,send_welcome_email:false,utm_source:p.source.utm_source,utm_medium:p.source.utm_medium,utm_campaign:p.source.utm_campaign,custom_fields:[{name:'vehicle',value:p.year+' '+p.make+' '+p.model},{name:'service',value:option.service},{name:'verdict',value:report.verdict},{name:'zip',value:zip}],subscription_tags:[option.serviceId]});
   await query('INSERT INTO events(id,name,campaign,created_at) VALUES($1,$2,$3,$4)',[c.id,'Lead',p.source.utm_campaign,now()]);
   await meta('Lead',c.id,process.env.PUBLIC_URL||process.env.RENDER_EXTERNAL_URL||'http://localhost:3000',{em:[hash(email)]});
  }
  void drain().catch(()=>{});
  return json(res,{...report,vehicle:p,quoteId,drivers:await priceDrivers(p.option),emailStatus:await emailStatus(c.id),zipNotice:null,eventId:c.id,shops:dealCards(shops),quoteRequestsAvailable:shops.length>0,partners:[]});
 }
 if(path==='/api/partners'&&req.method==='POST'){rate(req,'partners',30);const b=await body(req),c=await checkRecord(b.id),zip=text(b.zip,5);if(!c.subscriber_id)fail('Get your report first.',403);if(!validZip(zip))fail('Enter a ZIP code in our service area.');const shops=await matchingShops(JSON.parse(c.payload),zip);return json(res,{partners:shops.slice(0,3).map(s=>({id:s.id,name:s.name}))});}
 if(path==='/api/lead'&&req.method==='POST'){rate(req,'lead',10);const b=await body(req);await turnstile(b.turnstileToken);const c=await checkRecord(b.id);if(!c.subscriber_id)fail('Get your report first.',403);if(b.consent!==true)fail('Please agree to contact from the named partner shops.');const phone=text(b.phone,30).replace(/\D/g,'');if(!/^(1)?\d{10}$/.test(phone)||!['week','month','research'].includes(b.timing))fail('Enter a US phone number and preferred timing.');const p=JSON.parse(c.payload),s=(await query('SELECT * FROM subscribers WHERE id=$1',[c.subscriber_id])).rows[0],zip=text(b.zip,5);if(!validZip(zip))fail('Enter a ZIP code in our service area.');const available=await matchingShops(p,zip);if(!Array.isArray(b.partnerIds)||!b.partnerIds.length||b.partnerIds.length>3||new Set(b.partnerIds).size!==b.partnerIds.length)fail('Refresh your report to confirm the partner shops.',409);const partners=b.partnerIds.map(id=>available.find(s=>s.id===id));if(partners.some(s=>!s))fail('Partner availability changed. Refresh your report.',409);if(!partners.length)fail('There are no vetted partner shops for this request yet. Please check back.',409);const existing=(await query('SELECT id FROM leads WHERE quote_id=$1',[c.quote_id])).rows[0];if(existing)return json(res,{ok:true,eventId:existing.id});await query('UPDATE subscribers SET zip=$1 WHERE id=$2',[zip,c.subscriber_id]);await query('UPDATE quotes SET zip=$1 WHERE id=$2',[zip,c.quote_id]);const id=randomUUID(),consent=`${leadConsent}\nPartners: ${partners.map(s=>s.name).join(', ')}`;await query('INSERT INTO leads(id,subscriber_id,quote_id,phone,timing,consent_text,consent_at,status,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[id,c.subscriber_id,c.quote_id,phone,b.timing,consent,now(),'new',now()]);await enqueue('telegram',{id,stage:'Partner quote requested',firstName:s.first_name,email:s.email,phone,service:p.option,option:p.option,year:p.year,make:p.make,model:p.model,vehicleType:p.vehicleType,amount:p.amount,shopName:p.shopName,zip,timing:b.timing,contactConsent:consent,source:p.source,capturedAt:now()},'telegram-partner-'+id);const msg={subject:'New Local Price Check quote request',text:`${s.first_name}\n${phone}\nZIP ${zip}\n${p.year} ${p.make} ${p.model}\n${p.option}\nTiming: ${b.timing}\nConsent: ${consent}`};for(const to of new Set([process.env.ADMIN_EMAIL,...partners.map(s=>s.contact)].filter(Boolean)))await enqueue('lead-email',{...msg,to});await query('INSERT INTO events(id,name,campaign,created_at) VALUES($1,$2,$3,$4)',[id,'QuoteRequest',p.source.utm_campaign,now()]);await meta('QuoteRequest',id,process.env.PUBLIC_URL||process.env.RENDER_EXTERNAL_URL||'http://localhost:3000',{em:[hash(s.email)],ph:[hash(phone.length===10?'1'+phone:phone)]});void drain().catch(()=>{});return json(res,{ok:true,eventId:id});}
 if(path==='/api/admin/login'&&req.method==='POST'){rate(req,'login',6);const b=await body(req);if(!process.env.ADMIN_PASSWORD)fail('Set ADMIN_PASSWORD in the server environment to enable admin access.',503);if(!equal(b.password,process.env.ADMIN_PASSWORD))fail('Incorrect password',401);const expiry=String(Date.now()+8*3600000);return json(res,{ok:true},200,{'Set-Cookie':`admin=${expiry}.${sign(expiry)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${production?'; Secure':''}`});}
 if(path.startsWith('/api/admin/')){if(!session(req))fail('Sign in to continue',401);
  if(path==='/api/admin/logout')return json(res,{ok:true},200,{'Set-Cookie':'admin=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'});
  if(path==='/api/admin/data'){const results=await Promise.all(['market_price_ranges','quotes','leads','shops','outbox'].map(t=>t==='market_price_ranges'?query('SELECT * FROM market_price_ranges WHERE market=$1',[market]):query(`SELECT * FROM ${t}`)));const events=(await query('SELECT name,campaign,SUBSTR(created_at,1,10) AS day,COUNT(*) AS count FROM events GROUP BY name,campaign,SUBSTR(created_at,1,10)')).rows;return json(res,{intakes:(await query('SELECT i.*,s.first_name,s.email,q.preferred_time,q.consent_at AS quote_requested_at FROM intake_leads i JOIN subscribers s ON s.id=i.subscriber_id LEFT JOIN intake_quote_requests q ON q.intake_id=i.id ORDER BY i.created_at DESC')).rows,ranges:results[0].rows,quotes:results[1].rows,leads:results[2].rows,shops:results[3].rows,outbox:results[4].rows.map(({payload,...r})=>r),events,options,types,services,placements:(await query('SELECT * FROM partner_placements WHERE market=$1',[market])).rows,fallbacks:(await query('SELECT * FROM market_service_ranges WHERE market=$1',[market])).rows,content:(await query('SELECT * FROM service_content')).rows});}
  if(path==='/api/admin/range'&&req.method==='POST'){const b=await body(req);const lo=Number(b.low),typ=Number(b.typical),hi=Number(b.high);if(!options.some(o=>o.id===b.option)||!types.includes(b.type)||![lo,typ,hi].every(Number.isFinite)||lo<=0||lo>typ||typ>hi||!text(b.sourceNote))fail('Enter ordered, positive prices and a source note.');await query('INSERT INTO market_price_ranges(market,service_option_id,vehicle_type,low,typical,high,source_note,updated_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(market,service_option_id,vehicle_type) DO UPDATE SET low=excluded.low,typical=excluded.typical,high=excluded.high,source_note=excluded.source_note,updated_at=excluded.updated_at',[market,b.option,b.type,lo,typ,hi,text(b.sourceNote,2000),now()]);catalogCache=null;return json(res,{ok:true});}
  if(path==='/api/admin/drivers'&&req.method==='POST'){const b=await body(req);if(!services.some(s=>s.id===b.service)||!Array.isArray(b.drivers)||!b.drivers.length||b.drivers.length>8||!b.drivers.every(d=>typeof d==='string'&&d.trim()&&d.length<=100))fail('Enter a service and up to eight price factors.');await query('INSERT INTO service_content(service_id,drivers) VALUES($1,$2) ON CONFLICT(service_id) DO UPDATE SET drivers=excluded.drivers',[b.service,JSON.stringify(b.drivers.map(d=>d.trim()))]);return json(res,{ok:true});}
  if(path==='/api/admin/review'&&req.method==='POST'){const b=await body(req);if(!['approved','rejected','pending'].includes(b.status))fail('Invalid status');await query('UPDATE quotes SET status=$1 WHERE id=$2',[b.status,b.id]);catalogCache=null;return json(res,{ok:true});}
  if(path==='/api/admin/lead'&&req.method==='POST'){const b=await body(req);if(!['new','sold','contacted'].includes(b.status))fail('Invalid status');const paid=b.pricePaid===''?null:Number(b.pricePaid);if(paid!==null&&(!Number.isFinite(paid)||paid<0))fail('Invalid price');if(b.buyer&&!(await query('SELECT id FROM shops WHERE id=$1',[b.buyer])).rows.length)fail('Select a valid buyer');await query('UPDATE leads SET status=$1,buyer_shop_id=$2,price_paid=$3 WHERE id=$4',[b.status,b.buyer||null,paid,b.id]);return json(res,{ok:true});}
  if(path==='/api/admin/shop'&&req.method==='POST'){const b=await body(req);if(!text(b.name)||!Array.isArray(b.services)||!b.services.every(s=>services.some(v=>v.id===s))||!Array.isArray(b.zips)||!b.zips.every(z=>z==='*'||validZip(z))||!/^\S+@\S+\.\S+$/.test(b.contact||''))fail('Provide shop name, valid services, ZIPs, and contact email.');const shopId=b.id||randomUUID();await query('INSERT INTO shops(id,name,services,zips,contact,deal_text,deal_active,vetted) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(id) DO UPDATE SET name=excluded.name,services=excluded.services,zips=excluded.zips,contact=excluded.contact,deal_text=excluded.deal_text,deal_active=excluded.deal_active,vetted=excluded.vetted',[shopId,text(b.name),JSON.stringify(b.services),JSON.stringify(b.zips),text(b.contact,254),text(b.deal,500),b.active?1:0,b.vetted?1:0]);await query('INSERT INTO partner_placements(shop_id,paid_active,market) VALUES($1,$2,$3) ON CONFLICT(shop_id) DO UPDATE SET paid_active=excluded.paid_active,market=excluded.market',[shopId,b.paid?1:0,market]);return json(res,{ok:true});}
  if(path==='/api/admin/retry'&&req.method==='POST'){await query("UPDATE outbox SET attempts=0 WHERE status='pending'");void drain();return json(res,{ok:true});}
  if(path==='/api/admin/export'){const {rows}=await query('SELECT leads.*,subscribers.first_name,subscribers.zip,quotes.service_option_id FROM leads JOIN subscribers ON leads.subscriber_id=subscribers.id JOIN quotes ON leads.quote_id=quotes.id');const safe=v=>'"'+String(v??'').replace(/^[=+@\-\t\r]/,"'$&").replaceAll('"','""')+'"';const keys=Object.keys(rows[0]||{id:''});res.writeHead(200,{'Content-Type':'text/csv','Content-Disposition':'attachment; filename="local-leads.csv"'});return res.end([keys.map(safe).join(','),...rows.map(r=>keys.map(k=>safe(r[k])).join(','))].join('\r\n'));}
 }
 if(req.method!=='GET'&&req.method!=='HEAD')fail('Not found',404);
 if(path==='/images/google-stars.png'||/^\/fonts\/barlow-(latin-(400|500|600)|semi-condensed-latin-(600|700))-normal\.woff2$/.test(path)){const bytes=await readFile(new URL('../public'+path,import.meta.url));res.writeHead(200,{'Content-Type':path.endsWith('.png')?'image/png':'font/woff2','Cache-Control':'public, max-age=604800'});return res.end(req.method==='HEAD'?undefined:bytes);}
 // Starlit gallery media. Video supports byte ranges (iPhone Safari needs them to play).
 const media=path.match(/^\/media\/(starlit-install(?:-[2-5])?-poster\.jpg|starlit-install(?:-[2-5])?\.mp4)$/);
 if(media){const bytes=await readFile(new URL('../public/media/'+media[1],import.meta.url)),type=media[1].endsWith('.mp4')?'video/mp4':'image/jpeg',head={'Content-Type':type,'Cache-Control':'public, max-age=86400','Accept-Ranges':'bytes'};
  const range=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range||'');
  if(range&&type==='video/mp4'){let start=range[1]===''?bytes.length-Number(range[2]):Number(range[1]),end=range[1]!==''&&range[2]!==''?Number(range[2]):bytes.length-1;end=Math.min(end,bytes.length-1);
   if(start<0||start>end){res.writeHead(416,{'Content-Range':'bytes */'+bytes.length});return res.end();}
   res.writeHead(206,{...head,'Content-Range':`bytes ${start}-${end}/${bytes.length}`,'Content-Length':end-start+1});return res.end(bytes.subarray(start,end+1));}
  res.writeHead(200,{...head,'Content-Length':bytes.length});return res.end(bytes);}
 if(/^\/images\/(tint|detail|ceramic|body|starlight|oil|smog|lighting)\.webp$/.test(path)){const bytes=await readFile(new URL('../public'+path,import.meta.url));res.writeHead(200,{'Content-Type':'image/webp','Cache-Control':'public, max-age=86400'});return res.end(req.method==='HEAD'?undefined:bytes);}
 if(path===seoPath+'/'){res.writeHead(301,{Location:seoPath+url.search});return res.end();}
 if(path===seoPath){const html=dataMoonPage(req,res,renderSearchPage());res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache'});return res.end(req.method==='HEAD'?undefined:html);}
 // Starlit Interiors on its own domain (STARLIGHT_HOST): root serves the store, nothing gets indexed.
 const starlitHost=process.env.STARLIGHT_HOST&&(req.headers.host||'').split(':')[0].toLowerCase()===process.env.STARLIGHT_HOST.toLowerCase();
 if(starlitHost&&path==='/robots.txt'){res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8'});return res.end('User-agent: *\nDisallow: /\n');}
 if(starlitHost&&path==='/'&&!isArchived()){const html=await readFile(new URL('../public/starlight.html',import.meta.url));res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-cache','X-Robots-Tag':'noindex'});return res.end(html);}
 // Short personal Starlit link from a lead id (first 8+ hex chars): /q/3bb09784
 const q=path.match(/^\/q\/([0-9a-f]{8}[0-9a-f-]{0,28})$/i);
 if(q){const row=(await query("SELECT s.first_name,s.email,i.phone,i.vehicle_year,i.make,i.model,i.desired_date,r.preferred_time FROM intake_leads i JOIN subscribers s ON s.id=i.subscriber_id LEFT JOIN intake_quote_requests r ON r.intake_id=i.id WHERE i.id LIKE $1 ORDER BY i.created_at DESC LIMIT 1",[q[1].toLowerCase()+'%'])).rows[0];
  const extra=Object.fromEntries(['stars'].map(k=>[k,url.searchParams.get(k)]).filter(([,v])=>/^\d{3,4}$/.test(v||'')));
  const to=row?starlitLink({firstName:row.first_name,email:row.email,phone:row.phone,year:row.vehicle_year,make:row.make,model:row.model,desiredDate:row.desired_date,timeWindow:row.preferred_time,...extra}).replace(/^https?:\/\/[^/]+/,''):'/starlit?code=INSIDER';
  res.writeHead(302,{Location:to,'Cache-Control':'no-store','X-Robots-Tag':'noindex'});return res.end();}
 if(path==='/robots.txt'){res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8'});return res.end(req.method==='HEAD'?undefined:'User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\nSitemap: '+siteOrigin()+'/sitemap.xml\n');}
 if(path==='/sitemap.xml'){res.writeHead(200,{'Content-Type':'application/xml; charset=utf-8'});return res.end(req.method==='HEAD'?undefined:'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>'+siteOrigin()+seoPath+'</loc></url></urlset>');}
 if(path==='/pick'){res.writeHead(301,{Location:'/'+url.search,'Cache-Control':'no-cache'});return res.end();}
 const files={'/p-street-tires/shop':'tire-shop.html','/tire-shop.css':'tire-shop.css','/tire-shop.js':'tire-shop.js','/tire-catalog.js':'tire-catalog.js','/p-street-tires':'tire-shop.html','/p-street-tires.js':'p-street-tires.js','/p-street-tires.css':'p-street-tires.css','/images/p-street-front.jpg':'images/p-street-front.jpg','/images/p-street-shop.jpg':'images/p-street-shop.jpg','/images/p-street-wheels.jpg':'images/p-street-wheels.jpg','/images/tire-shop-demo.jpg':'images/tire-shop-demo.jpg','/checkout-template':'checkout-template.html','/checkout-template.js':'checkout-template.js','/checkout-template.css':'checkout-template.css','/':'index.html','/deals':'deals.html','/deals.js':'deals.js','/images/starlit-compare.jpg':'images/starlit-compare.jpg','/starlit':'starlight.html','/preview':'preview.html','/preview.js':'preview.js','/starlit/link':'starlit-link.html','/starlit-link.js':'starlit-link.js','/starlight.js':'starlight.js','/starlight.css':'starlight.css','/insider.css':'insider.css','/insider.js':'insider.js','/price-check':'price-check.html','/home.js':'home.js','/home.css':'home.css','/app.js':'app.js','/intake.js':'intake.js','/tracking.js':'tracking.js','/style.css':'style.css','/campaign.css':'campaign.css','/admin':'admin.html','/admin.js':'admin.js','/privacy':'privacy.html','/terms':'terms.html'};const file=files[path];if(!file)fail('Not found',404);const raw=await readFile(new URL('../public/'+file,import.meta.url));const data=file.endsWith('.html')?dataMoonPage(req,res,raw):raw;res.writeHead(200,{'Content-Type':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.jpg')?'image/jpeg':'text/html','Cache-Control':file.endsWith('.jpg')?'public, max-age=86400':'no-cache'});res.end(req.method==='HEAD'?undefined:data);
 }catch(e){if(!e.status)console.error('Request failed:',e.code||e.name);json(res,{error:e.status?e.message:'Something went wrong. Please try again.'},e.status||500);}});
server.listen(Number(process.env.PORT||3000),'0.0.0.0',()=>console.log(`Local Car Care ready at http://localhost:${process.env.PORT||3000}`));
// One-off sends: STARLIT_SEND="email|Name|$2,000;email2|Name2|$1,600" queues template STARLIT_TEMPLATE_ID once per email (outbox id dedupes across deploys).
if(!isArchived()&&process.env.STARLIT_SEND&&process.env.STARLIT_TEMPLATE_ID)(async()=>{for(const entry of process.env.STARLIT_SEND.split(';')){const [email,name,high]=entry.split('|').map(x=>(x||'').trim());if(!/^\S+@\S+$/.test(email))continue;await enqueue('brevo-template',{templateId:Number(process.env.STARLIT_TEMPLATE_ID),email,name,params:{NAME:name,...(high?{HIGH:high}:{})},sender:{name:'Caesar at Local Car Care',email:process.env.BREVO_SENDER_EMAIL||'us@localserviceinsider.com'}},'starlit-send2-'+email.toLowerCase());}const {rows}=await query("SELECT * FROM outbox WHERE kind='brevo-template' AND status='pending' AND id LIKE 'starlit-send2-%'");for(const j of rows){try{await deliver(j);await query("UPDATE outbox SET status='sent',last_error=NULL WHERE id=$1",[j.id]);console.log('Starlit sent:',j.id);}catch(e){await query('UPDATE outbox SET attempts=attempts+1,last_error=$1 WHERE id=$2',[e.message,j.id]);console.error('Starlit send error:',j.id,e.message);}}})().catch(e=>console.error('Starlit send failed:',e.message));
// Starlit sequence: check for due emails every 5 minutes. People in STARLIT_SEND already got the quote email, so they join at step 2.
if(!isArchived()&&process.env.NODE_ENV!=='test'){
 (async()=>{for(const entry of (process.env.STARLIT_SEND||'').split(';')){const [email,name]=entry.split('|').map(x=>(x||'').trim());if(!/^\S+@\S+$/.test(email))continue;const lead=(await query('SELECT i.id FROM intake_leads i JOIN subscribers s ON s.id=i.subscriber_id WHERE lower(s.email)=$1 ORDER BY i.created_at DESC LIMIT 1',[email.toLowerCase()])).rows[0];await enrollStarlit(query,{email,firstName:name,requestId:lead?.id||null,fromStep:2,start:new Date(Date.parse('2026-11-15T02:37:00Z'))});}})().catch(e=>console.error('Starlit enroll failed:',e.message));
 rescheduleStarlit().then(n=>n&&console.log('Starlit rescheduled:',n)).catch(e=>console.error('Starlit reschedule failed:',e.message));
 setTimeout(()=>tickStarlit().catch(e=>console.error('Starlit tick failed:',e.message)),20000);
 setInterval(()=>tickStarlit().catch(e=>console.error('Starlit tick failed:',e.message)),300000);
}
if(!isArchived()&&process.env.NODE_ENV!=='test')ensureStarlitTemplate().then(r=>console.log('Brevo Starlit template:',r)).catch(e=>console.error('Brevo Starlit template failed:',e.message));
if(process.env.MAINTENANCE_MODE!=='true')setInterval(()=>void drain().catch(()=>console.error('Delivery queue error')),60000).unref();
process.on('SIGTERM',()=>server.close(()=>process.exit(0)));

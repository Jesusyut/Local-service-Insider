import {createHmac} from 'node:crypto';
import bcrypt from 'bcryptjs';
export async function startYard({secret}){
 process.env.PUBLIC_SITE_URL=process.env.PUBLIC_URL||process.env.RENDER_EXTERNAL_URL||process.env.PUBLIC_SITE_URL;
 process.env.API_BASE_URL=process.env.PUBLIC_SITE_URL;
 process.env.MAGIC_LINK_SECRET=process.env.MAGIC_LINK_SECRET||createHmac('sha256',secret).update('local-insider-yard-magic-links').digest('hex');
 if(!process.env.ADMIN_PASSWORD_HASH&&process.env.ADMIN_PASSWORD)process.env.ADMIN_PASSWORD_HASH=await bcrypt.hash(process.env.ADMIN_PASSWORD,12);
 process.env.SMS_ENABLED=process.env.YARD_SMS_ENABLED==='true'?'true':'false';
 process.env.EMAIL_ENABLED=process.env.YARD_EMAIL_ENABLED==='true'?'true':'false';
 process.env.META_ENABLED=process.env.YARD_META_ENABLED==='true'?'true':'false';
 process.env.YARD_EMBEDDED='true';
 const {migrate}=await import('../api/src/migrate.js');await migrate();
 const {createApp}=await import('../api/src/server.js');const {tick,deliver}=await import('../api/src/services/scheduler.js');
 let running=false;const run=async full=>{if(running)return;running=true;try{await(full?tick():deliver());}catch(e){console.error('Yard delivery:',e.code||e.name);}finally{running=false;}};
 const deliveryTimer=setInterval(()=>void run(false),2000),tickTimer=setInterval(()=>void run(true),300000);deliveryTimer.unref();tickTimer.unref();
 const app=createApp();app.locals.stopYardWorkers=()=>{clearInterval(deliveryTimer);clearInterval(tickTimer);};return app;
}

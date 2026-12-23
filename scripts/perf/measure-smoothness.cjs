// Measures startup weight, conversation switching, background requests and socket count
// against the e2e backend: start it with `E2E_SKIP_BUILD=1 node e2e/server.mjs` in mail-vue, then
// node scripts/perf/measure-smoothness.cjs <label> [desktop|phone]   (LAT=300 adds API latency).
const { chromium, devices } = require('playwright');
const BASE='http://127.0.0.1:8788', API=BASE+'/api';
const label=process.argv[2], phone=process.argv[3]==='phone';
(async()=>{
 const token=(await (await fetch(API+'/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'owner@example.com',password:'Passw0rd!123'})})).json()).data.token;
 const browser=await chromium.launch();
 const out={};
 const ctx=await browser.newContext(phone?{...devices['iPhone 13'],serviceWorkers:'block'}:{viewport:{width:1440,height:900},serviceWorkers:'block'});
 await ctx.addInitScript(t=>{localStorage.setItem('token',t);window.__lt=[];new PerformanceObserver(l=>l.getEntries().forEach(e=>window.__lt.push(e.duration))).observe({type:'longtask',buffered:true});
   const W=window.WebSocket;window.__ws=0;window.WebSocket=class extends W{constructor(...a){super(...a);window.__ws++;}};},token);
 const page=await ctx.newPage(); const cdp=await ctx.newCDPSession(page);
 if(phone) await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
 if(process.env.LAT) await page.route('**/api/**', async r=>{await new Promise(x=>setTimeout(x,+process.env.LAT)); await r.continue();});
 let reqs=[];page.on('request',r=>{if(r.url().includes('/api/'))reqs.push(r.url().replace(API,'').split('?')[0])});
 let t=Date.now(); await page.goto(BASE+'/mail-chat'); await page.locator('.contact').first().waitFor(); out.firstList=Date.now()-t;
 await page.waitForTimeout(4000);
 const res=await page.evaluate(()=>performance.getEntriesByType('resource').filter(r=>!['fetch','xmlhttprequest'].includes(r.initiatorType)));
 out.startupKB=Math.round(res.reduce((a,r)=>a+r.transferSize,0)/1024); out.tinymceAtStartup=res.some(r=>r.name.includes('tinymce')&&r.initiatorType!=='link');
 out.startupLongTaskMs=Math.round(await page.evaluate(()=>window.__lt.reduce((a,b)=>a+b,0)));
 out.startupApi=reqs.length; reqs=[];
 const click=async(name,sel)=>{t=Date.now();await page.locator('.contact').filter({hasText:name}).click();await page.waitForFunction(s=>!!document.querySelector(s),sel,{polling:'raf'});await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));return Date.now()-t;};
 out.openConvMs=await click('palmer','.mail-message'); await page.waitForTimeout(2000); out.openConvApi=reqs.length; reqs=[];
 if(phone){await page.goBack();await page.locator('.contact').first().waitFor();}
 out.switchConvMs=await click('files','.mail-message'); await page.waitForTimeout(2000); reqs=[];
 if(phone){await page.goBack();await page.locator('.contact').first().waitFor();}
 // reopen: time until palmer's message visible
 t=Date.now();await page.locator('.contact').filter({hasText:'palmer'}).click();await page.waitForFunction(()=>[...document.querySelectorAll('.mail-message')].some(e=>e.textContent.includes('Hello back')),null,{polling:'raf'});out.reopenConvMs=Date.now()-t;
 await page.waitForTimeout(2000);
 if(phone){await page.goBack();await page.locator('.contact').first().waitFor();await page.waitForTimeout(500);}
 // navigate in-app to Mail via link
 const mailLink=page.locator(phone?'.site-tabbar a':'.site-rail a').filter({hasText:'Mail'}).first();
 t=Date.now(); await mailLink.click(); await page.waitForURL(u=>!u.pathname.startsWith('/mail-chat'));await page.locator('.layout').waitFor(); out.navMailMs=Date.now()-t;
 reqs=[]; await page.waitForTimeout(35000);
 out.idle35sOnMailApi=reqs.length; out.idleDetail=reqs.reduce((o,r)=>(o[r]=(o[r]||0)+1,o),{});
 out.websockets=await page.evaluate(()=>window.__ws);
 console.log(label, phone?'phone':'desktop', JSON.stringify(out));
 await browser.close();
})();

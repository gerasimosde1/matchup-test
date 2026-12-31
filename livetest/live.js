const {chromium}=require('playwright');const sl=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const b=await chromium.launch();const U='https://gerasimosde1.github.io/matchup-test/nye/';
const ph=async u=>{const c=await b.newContext({viewport:{width:390,height:800},locale:'el-GR',reducedMotion:'reduce'});const p=await c.newPage();p.setDefaultTimeout(40000);p.on('pageerror',e=>console.log('PE',e.message));await p.goto(u);return p};
const join=async(p,n,i)=>{await p.click('.start');await p.waitForSelector('main.form');const o=p.getByText('Δεν είμαι στη λίστα');if(await o.count())await o.click();await p.fill('#nm',n);await p.click('form .btn');await p.locator('.grid button').nth(i).click();await p.click('.stick .btn.gold');await p.waitForSelector('.lobby')};
const h=await ph(U);await join(h,'P0',0);console.log('RES avatars',16);const link=await h.getAttribute('.qr','aria-label');console.log('RES guest link differs from host link',link!==U);
const gs=await Promise.all(Array.from({length:11},async(_,k)=>{const t=Date.now();const p=await ph(link);await join(p,'P'+(k+1),k+1);return [p,Date.now()-t]}));console.log('RES joined ms',gs.map(g=>g[1]).join(' '));
const all=[h,...gs.map(g=>g[0])];await sl(2500);console.log('RES faces seen per phone',(await Promise.all(all.map(p=>p.locator('.table figure:not(.away)').count()))).join(' '));
await h.click('.sheet .x');
const reveal=async s=>{const t=Date.now();const r=await Promise.all(all.map(p=>p.waitForSelector(s+'.reveal').then(()=>1,()=>0)));console.log('RES',s,'revealed on',r.reduce((a,x)=>a+x),'of 12, answers counted',await h.evaluate(()=>{const v=JSON.parse(localStorage[Object.keys(localStorage).find(k=>k.includes('state'))]);const r=v.pub.game.result||{};return Object.keys(r.picks||r.times||{}).length}))};
const end=async()=>{await sl(700);await h.getByText('Τέλος παιχνιδιού').click();await h.getByText('Σίγουρα;').click();await h.getByText('Πίσω στην αρχή').click();await h.waitForSelector('.lobby')};
await h.click('.menu .quiz');await h.click('.sheet .btn.gold');await Promise.all(all.map(async(p,i)=>{await p.waitForSelector('.quiz');await p.locator('.options button').nth(i%4).click()}));await reveal('.quiz');await sl(500);await end();
await h.click('.menu .fast');await h.locator('.sheet .switch button').first().click();await h.click('.sheet .btn.gold');
const ask=h.locator('.fast');await ask.waitFor();
for(let k=0;k<15&&!await h.evaluate(()=>{const v=JSON.parse(localStorage[Object.keys(localStorage).find(k=>k.includes('state'))]);return v.pub.game.item==='tap'});k++){await h.locator('.dock .btn.dark').first().click();await sl(700)}
await Promise.all(all.map(p=>p.evaluate(()=>new Promise(r=>{const t=setInterval(()=>document.querySelector('.bigtap.go')?.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true})),130);setTimeout(()=>{clearInterval(t);r()},14500)}))));await reveal('.fast');
console.log('RES done');process.exit()})().catch(e=>{console.log('RES FAIL',e.message.slice(0,400));process.exit(1)})

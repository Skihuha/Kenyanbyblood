// Drives the real app (npm run build, then scripts/e2e-server.ts, invented people) and saves each screen as static HTML for the film.
// After a new capture, put +254700000000 in place of the random phone number in book3.html.
const {chromium}=require('playwright'),fs=require('fs');const B='http://localhost:8090';
(async()=>{const b=await chromium.launch();const o={viewport:{width:390,height:844},timezoneId:'Africa/Nairobi',locale:'en-KE',hasTouch:true};
const save=async(p,n)=>{await p.waitForLoadState('networkidle').catch(()=>{});await p.evaluate(async()=>{for(let y=0;y<document.body.scrollHeight;y+=500){scrollTo(0,y);await new Promise(r=>setTimeout(r,120))}scrollTo(0,0)});await p.waitForTimeout(1200);
 await p.screenshot({path:`st/f-${n}.png`,fullPage:true});let h=await p.content();h=h.replace(/<script[\s\S]*?<\/script>/g,'').replace(/<link[^>]*(modulepreload|manifest)[^>]*>/g,'');fs.writeFileSync(`screens/${n}.html`,h);console.log(n,h.length)};
const css=async p=>{for(const u of await p.evaluate(()=>[...document.querySelectorAll('link[rel=stylesheet]')].map(l=>l.href)))console.log('css',u)};
const c=await b.newContext(o),p=await c.newPage();p.setDefaultTimeout(9000);const press=n=>p.getByRole('button',{name:n,exact:true}).click();
const ev=Object.values(await(await c.request.get(B+'/api/v1/public/events')).json()).filter(x=>x&&x.event_id);const N=Date.now().toString().slice(-6),val=ev.at(-1),up=ev[0];
try{
await p.goto(B+'/register');await p.getByLabel('Phone number').fill('0711'+N);await press('Continue');const code=await p.getByTestId('test-code').innerText();await p.locator('input[autocomplete="one-time-code"]').first().fill(code);await press('Continue');
await p.getByLabel('First name').fill('Mkenya');await p.getByLabel('Last name').fill('Daima');await p.getByLabel('Date of birth').fill('1998-05-06');await p.getByLabel('Sex').selectOption('F');await p.getByLabel('ID number').fill('4'+N+'1');await p.getByLabel('County',{exact:true}).selectOption('Nairobi');await p.getByLabel('Sub-county').selectOption({index:1});await press('Continue');await p.waitForTimeout(500);
for(const x of await p.getByRole('checkbox').all())if(/I agree/.test(await x.locator('..').innerText()))await x.check();await p.getByLabel('Choose a password').fill('ndizi-tamu-barabara');await press('Continue');await press('Create my account');await p.getByText('Welcome, Grace!').waitFor();
await p.goto(B+'/me');await save(p,'me');await css(p);
await p.goto(B+'/events');await save(p,'events');await p.getByLabel('County').selectOption('Nairobi');await p.waitForTimeout(800);await save(p,'events-nairobi');
await p.goto(B+'/events/'+val.event_id);await save(p,'event');
await p.goto(B+`/events/${val.event_id}/book`);await p.waitForTimeout(1500);await save(p,'book1');
const t=p.getByRole('radio').first();if(await t.count()){await p.getByRole('radio').nth(3).locator('..').click()}await save(p,'book1b');await press('Continue');await p.waitForTimeout(600);
for(const r of await p.getByRole('radio',{name:'No',exact:true}).all())await r.locator('..').click();await press('Continue');await p.waitForTimeout(600);await save(p,'book3');await press('Confirm my place');await p.getByText('You are pre-registered!').waitFor();await save(p,'booked');
await p.goto(B+'/me');await save(p,'me-booked');await p.goto(B+'/me/events');await save(p,'myevents');
await p.goto(B+'/at/'+up.event_id);await p.waitForTimeout(1200);for(const r of await p.getByRole('radio',{name:'No',exact:true}).all())await r.locator('..').click();await press('Register and get my number');await p.waitForTimeout(1500);await save(p,'queue');await p.goto(B+'/me/card');await save(p,'card');
}catch(e){console.log('ERR',p.url(),e.message.slice(0,400));await p.screenshot({path:"st/err.png",fullPage:true})}
const d=await b.newContext(o),q=await d.newPage();await q.goto(B+'/login');await q.waitForTimeout(800);await q.locator('input').nth(0).fill('0700100000');await q.locator('input[type=password]').first().fill('maziwa-lala-treni-7');await q.keyboard.press('Enter');await q.waitForURL(/\/me/);await q.goto(B+'/me/history');await save(q,'history');await q.goto(B+'/me/card');await save(q,'card2');
await b.close()})()

import {b,open} from './lib.mjs';
const btn=async f=>console.log(await f.evaluate(()=>[...document.querySelectorAll('#view button, .view button, main button')].map(e=>e.innerText.replace(/\s+/g,' ').slice(0,30)).filter(Boolean).join(' | ')));
let x=await open('parking');await x.go('parking');await x.snap('p-1');await btn(x.f);
for(const [t,n] of [['Parked now','p-now'],['Slot map','p-slot'],['Monthly passes','p-pass']]){const q=x.f.getByText(t,{exact:true}).first();if(await q.count()){await q.click();await x.p.waitForTimeout(1500);await x.snap(n);}else console.log('no',t);}
x=await open('bus');await x.go('bus');await x.snap('b-1');await btn(x.f);
const g=await open('bus',true);await g.go('bus');await g.snap('b-ph');const h=await open('parking',true);await h.go('parking');await h.snap('p-ph');
await b.close();

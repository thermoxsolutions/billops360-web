import {b,open} from './lib.mjs';
const btn=async f=>console.log(await f.evaluate(()=>[...document.querySelectorAll('button')].filter(e=>e.offsetParent).map(e=>e.innerText.replace(/\s+/g,' ').slice(0,26)).filter(Boolean).join(' | ')));
let x=await open('bus');await x.go('bus');await x.f.locator('tr',{hasText:'Ranchi - Palamu'}).first().click();await x.p.waitForTimeout(2200);await x.snap('b-seat');await btn(x.f);
let g=await open('bus',true);await g.go('bus');await g.snap('b-ph');await btn(g.f);const t=g.f.getByText('In the bus',{exact:true}).first();await t.click();await g.p.waitForTimeout(2000);await g.snap('b-ph2');await btn(g.f);
g=await open('parking',true);await g.go('parking');await g.snap('p-ph');await g.f.locator('input').first().fill('JH01KL2045');await g.f.getByText('4-Wheeler / Car').first().click();await g.f.getByRole('button',{name:'Check in or out'}).click();await g.p.waitForTimeout(3000);await g.snap('p-ph2');await btn(g.f);await g.papers('p-paper');
await b.close();

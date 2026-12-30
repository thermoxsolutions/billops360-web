import {b,open} from './lib.mjs';
let x=await open('retail');await x.go('dashboard');await x.snap('r-dash');await x.go('retail');for(const t of ['Atta','Toor','Tea 250','Bath','Milk'])await x.f.locator('.prod',{hasText:t}).first().click();await x.p.waitForTimeout(1200);await x.snap('r-till');await x.go('customers');await x.snap('r-khata');await x.go('reports');await x.snap('r-rep');
x=await open('restaurant');await x.go('dining');await x.snap('d-floor');await x.go('kds');await x.snap('d-kds');await x.go('dashboard');await x.snap('d-dash');
x=await open('parking');await x.snap('p-0');console.log(await x.f.evaluate(()=>[...document.querySelectorAll('.tab,[role=tab],.tabs button')].map(e=>e.innerText).join('|')));await x.go('dashboard');await x.snap('p-dash');
x=await open('bus');await x.snap('b-0');console.log(await x.f.evaluate(()=>[...document.querySelectorAll('.tab,[role=tab],.tabs button')].map(e=>e.innerText).join('|')));
await b.close();

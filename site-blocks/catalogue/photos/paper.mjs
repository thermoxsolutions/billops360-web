import { chromium } from '/home/claude/rig/node_modules/playwright-core/index.mjs'; import fs from 'node:fs';
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--allow-file-access-from-files']});
const p=await b.newPage();p.on('pageerror',e=>console.log('ERR',e.message));await p.goto('file:///home/claude/prev/home.html');
const url=f=>'data:image/png;base64,'+fs.readFileSync(f).toString('base64');
const out=await p.evaluate(async([sb])=>{
 const ld=u=>new Promise(r=>{const i=new Image();i.onload=()=>r(i);i.src=u;});
 const ink=i=>{const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const g=c.getContext('2d');g.drawImage(i,0,0);const m=g.getImageData(0,0,c.width,c.height),a=m.data;for(let k=0;k<a.length;k+=4){const l=(a[k]+a[k+1]+a[k+2])/3;a[k]=30;a[k+1]=28;a[k+2]=36;a[k+3]=255-l;}g.putImageData(m,0,0);return c;};
 const R={};
 {const k=ink(await ld(sb)),c=document.createElement('canvas');c.width=2700;c.height=3000;const g=c.getContext('2d');const G={w:[.462,.294],d:[1.0,-.43],h:[-.10,-.90],v:[.614,.789],lean:1.50,wide:640,dots:576,loop:560,r:92};
  TXR.sheet(g,1,566,712+800,k,k.height+430,0,G);R.p101=c.toDataURL();}
 {const bill=TXR.burn({name:'Your Shop Name',left:'Bill 108',right:'30 Dec 4:15 pm',head:['Item','Qty','Amount'],rows:[['Atta 5 kg','1','245'],['Tea 250 g','2','270'],['Bath soap','3','114']],total:['Total','\u20b9629'],note:['Thank you. Visit again.']});R.b2=bill.toDataURL();}
 {const bill=TXR.burn({name:'Your Shop Name',left:'Bill 108',right:'30 Dec 4:15 pm',head:['Item','Qty','Amount'],rows:[['Atta 5 kg','1','245'],['Tea 250 g','2','270'],['Bath soap','3','114']],total:['Total','\u20b9629'],qr:true,note:['Thank you. Visit again.']});const pk=TXR.burn({name:'PARKING SLIP',sub:['JH 01 AB 2045'],left:'Car, slot A2',right:'4:15 pm',qr:true,note:['Keep this slip safe'],fast:1});
  const K=432/464,G={w:[K,0],d:[.56*K,-.50*K],h:[.03*K,-.80*K],lean:1.46,wide:464,dots:384,loop:500,r:82,v:[.848,.530]};
  for(const [n,k] of [['p103',bill],['p103b',pk]]){const c=document.createElement('canvas');c.width=2800;c.height=3400;TXR.sheet(c.getContext('2d'),2,660,756+1100,k,500+k.height,0,G);R[n]=c.toDataURL();}}
 return R;},[url('../a/sbill.png')]);
for(const k in out)fs.writeFileSync(k+'.png',Buffer.from(out[k].split(',')[1],'base64'));await b.close();

import { chromium } from '/home/claude/rig/node_modules/playwright-core/index.mjs';
import fs from 'node:fs';
export const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--no-proxy-server']});
export async function open(k,ph){const c=await b.newContext(ph?{viewport:{width:390,height:800},deviceScaleFactor:2,isMobile:true,hasTouch:true}:{viewport:{width:1366,height:830},deviceScaleFactor:1.6});await c.route('**/fonts.g*/**',x=>x.abort());
 const p=await c.newPage();p.on('pageerror',e=>console.log(k,'ERR',e.message));p.on('console',m=>{if(m.type()==='error')console.log(k,m.text().slice(0,200))});await p.goto('http://127.0.0.1:8075/k-'+k+'/host.html');await p.waitForTimeout(6500);const f=p.frames()[1];
 await f.addStyleTag({content:'.delta,.toast,.toasts{display:none!important}*{scrollbar-width:none!important}'});
 return {p,f,n:0,go:async h=>{await f.evaluate(x=>{location.hash='#/'+x},h);await p.waitForTimeout(2600);},snap:async n=>{await p.screenshot({path:'s/'+n+'.png'});},papers:async n=>{(await p.evaluate(()=>PAPERS)).forEach((x,i)=>fs.writeFileSync('s/'+n+i+'.png',Buffer.from(x.split(',')[1],'base64')));}};}

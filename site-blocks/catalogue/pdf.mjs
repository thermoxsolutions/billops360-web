import { chromium } from '/home/claude/rig/node_modules/playwright-core/index.mjs';
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--allow-file-access-from-files']});
const p=await b.newPage();p.on('requestfailed',r=>console.log('MISSING',r.url()));await p.goto('file:///home/claude/kat/h.html');await p.waitForTimeout(700);
await p.pdf({path:process.argv[2],preferCSSPageSize:true,printBackground:true});await b.close();

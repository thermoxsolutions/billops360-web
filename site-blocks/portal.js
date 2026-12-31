/* The customer's account: overview, orders, quotations, invoices, details and password. */
document.addEventListener('DOMContentLoaded',function(){
  var w=document.querySelector('.o_portal_wrap');if(!w||!/\/my(\/|$)/.test(location.pathname))return;
  document.body.classList.add('tx-acct');
  var I={"house": "<path d=\"M216,120v96H152V152H104v64H40V120a8,8,0,0,1,2.34-5.66l80-80a8,8,0,0,1,11.32,0l80,80A8,8,0,0,1,216,120Z\" opacity=\".2\"/><path d=\"M219.31,108.68l-80-80a16,16,0,0,0-22.62,0l-80,80A15.87,15.87,0,0,0,32,120v96a8,8,0,0,0,8,8h64a8,8,0,0,0,8-8V160h32v56a8,8,0,0,0,8,8h64a8,8,0,0,0,8-8V120A15.87,15.87,0,0,0,219.31,108.68ZM208,208H160V152a8,8,0,0,0-8-8H104a8,8,0,0,0-8,8v56H48V120l80-80,80,80Z\"/>", "package": "<path d=\"M128,129.09V232a8,8,0,0,1-3.84-1l-88-48.18a8,8,0,0,1-4.16-7V80.18a8,8,0,0,1,.7-3.25Z\" opacity=\".2\"/><path d=\"M223.68,66.15,135.68,18a15.88,15.88,0,0,0-15.36,0l-88,48.17a16,16,0,0,0-8.32,14v95.64a16,16,0,0,0,8.32,14l88,48.17a15.88,15.88,0,0,0,15.36,0l88-48.17a16,16,0,0,0,8.32-14V80.18A16,16,0,0,0,223.68,66.15ZM128,32l80.34,44-29.77,16.3-80.35-44ZM128,120,47.66,76l33.9-18.56,80.34,44ZM40,90l80,43.78v85.79L40,175.82Zm176,85.78h0l-80,43.79V133.82l32-17.51V152a8,8,0,0,0,16,0V107.55L216,90v85.77Z\"/>", "file-text": "<path d=\"M208,88H152V32Z\" opacity=\".2\"/><path d=\"M213.66,82.34l-56-56A8,8,0,0,0,152,24H56A16,16,0,0,0,40,40V216a16,16,0,0,0,16,16H200a16,16,0,0,0,16-16V88A8,8,0,0,0,213.66,82.34ZM160,51.31,188.69,80H160ZM200,216H56V40h88V88a8,8,0,0,0,8,8h48V216Zm-32-80a8,8,0,0,1-8,8H96a8,8,0,0,1,0-16h64A8,8,0,0,1,168,136Zm0,32a8,8,0,0,1-8,8H96a8,8,0,0,1,0-16h64A8,8,0,0,1,168,168Z\"/>", "receipt": "<path d=\"M224,56V208l-32-16-32,16-32-16L96,208,64,192,32,208V56a8,8,0,0,1,8-8H216A8,8,0,0,1,224,56Z\" opacity=\".2\"/><path d=\"M72,104a8,8,0,0,1,8-8h96a8,8,0,0,1,0,16H80A8,8,0,0,1,72,104Zm8,40h96a8,8,0,0,0,0-16H80a8,8,0,0,0,0,16ZM232,56V208a8,8,0,0,1-11.58,7.15L192,200.94l-28.42,14.21a8,8,0,0,1-7.16,0L128,200.94,99.58,215.15a8,8,0,0,1-7.16,0L64,200.94,35.58,215.15A8,8,0,0,1,24,208V56A16,16,0,0,1,40,40H216A16,16,0,0,1,232,56Zm-16,0H40V195.06l20.42-10.22a8,8,0,0,1,7.16,0L96,199.06l28.42-14.22a8,8,0,0,1,7.16,0L160,199.06l28.42-14.22a8,8,0,0,1,7.16,0L216,195.06Z\"/>", "user-circle": "<path d=\"M224,128a95.76,95.76,0,0,1-31.8,71.37A72,72,0,0,0,128,160a40,40,0,1,0-40-40,40,40,0,0,0,40,40,72,72,0,0,0-64.2,39.37h0A96,96,0,1,1,224,128Z\" opacity=\".2\"/><path d=\"M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24ZM74.08,197.5a64,64,0,0,1,107.84,0,87.83,87.83,0,0,1-107.84,0ZM96,120a32,32,0,1,1,32,32A32,32,0,0,1,96,120Zm97.76,66.41a79.66,79.66,0,0,0-36.06-28.75,48,48,0,1,0-59.4,0,79.66,79.66,0,0,0-36.06,28.75,88,88,0,1,1,131.52,0Z\"/>", "lock-key": "<path d=\"M208,88H48a8,8,0,0,0-8,8V208a8,8,0,0,0,8,8H208a8,8,0,0,0,8-8V96A8,8,0,0,0,208,88Zm-80,72a20,20,0,1,1,20-20A20,20,0,0,1,128,160Z\" opacity=\".2\"/><path d=\"M208,80H176V56a48,48,0,0,0-96,0V80H48A16,16,0,0,0,32,96V208a16,16,0,0,0,16,16H208a16,16,0,0,0,16-16V96A16,16,0,0,0,208,80ZM96,56a32,32,0,0,1,64,0V80H96ZM208,208H48V96H208V208Zm-80-96a28,28,0,0,0-8,54.83V184a8,8,0,0,0,16,0V166.83A28,28,0,0,0,128,112Zm0,40a12,12,0,1,1,12-12A12,12,0,0,1,128,152Z\"/>", "credit-card": "<path d=\"M232,96v96a8,8,0,0,1-8,8H32a8,8,0,0,1-8-8V96Z\" opacity=\".2\"/><path d=\"M224,48H32A16,16,0,0,0,16,64V192a16,16,0,0,0,16,16H224a16,16,0,0,0,16-16V64A16,16,0,0,0,224,48Zm0,16V88H32V64Zm0,128H32V104H224v88Zm-16-24a8,8,0,0,1-8,8H168a8,8,0,0,1,0-16h32A8,8,0,0,1,208,168Zm-64,0a8,8,0,0,1-8,8H120a8,8,0,0,1,0-16h16A8,8,0,0,1,144,168Z\"/>", "truck": "<path d=\"M248,120v64a8,8,0,0,1-8,8H216a24,24,0,0,0-48,0H104a24,24,0,0,0-48,0H32a8,8,0,0,1-8-8V144H184V120Z\" opacity=\".2\"/><path d=\"M255.42,117l-14-35A15.93,15.93,0,0,0,226.58,72H192V64a8,8,0,0,0-8-8H32A16,16,0,0,0,16,72V184a16,16,0,0,0,16,16H49a32,32,0,0,0,62,0h50a32,32,0,0,0,62,0h17a16,16,0,0,0,16-16V120A7.94,7.94,0,0,0,255.42,117ZM192,88h34.58l9.6,24H192ZM32,72H176v64H32ZM80,208a16,16,0,1,1,16-16A16,16,0,0,1,80,208Zm81-24H111a32,32,0,0,0-62,0H32V152H176v12.31A32.11,32.11,0,0,0,161,184Zm31,24a16,16,0,1,1,16-16A16,16,0,0,1,192,208Zm48-24H223a32.06,32.06,0,0,0-31-24V128h48Z\"/>", "whatsapp-logo": "<path d=\"M128,32A96,96,0,0,0,44.89,176.07L32.42,213.46a8,8,0,0,0,10.12,10.12l37.39-12.47A96,96,0,1,0,128,32Zm24,152a80,80,0,0,1-80-80,32,32,0,0,1,32-32l16,32-12.32,18.47a48.19,48.19,0,0,0,25.85,25.85L152,136l32,16A32,32,0,0,1,152,184Z\" opacity=\".2\"/><path d=\"M187.58,144.84l-32-16a8,8,0,0,0-8,.5l-14.69,9.8a40.55,40.55,0,0,1-16-16l9.8-14.69a8,8,0,0,0,.5-8l-16-32A8,8,0,0,0,104,64a40,40,0,0,0-40,40,88.1,88.1,0,0,0,88,88,40,40,0,0,0,40-40A8,8,0,0,0,187.58,144.84ZM152,176a72.08,72.08,0,0,1-72-72A24,24,0,0,1,99.29,80.46l11.48,23L101,118a8,8,0,0,0-.73,7.51,56.47,56.47,0,0,0,30.15,30.15A8,8,0,0,0,138,155l14.62-9.74,23,11.48A24,24,0,0,1,152,176ZM128,24A104,104,0,0,0,36.18,176.88L24.83,210.93a16,16,0,0,0,20.24,20.24l34.05-11.35A104,104,0,1,0,128,24Zm0,192a87.87,87.87,0,0,1-44.06-11.81,8,8,0,0,0-6.54-.67L40,216,52.47,178.6a8,8,0,0,0-.66-6.54A88,88,0,1,1,128,216Z\"/>"},path=location.pathname.replace(/^\/(?!my\b)[a-z]{2}(_[A-Z]{2})?(?=\/)/,''),inside=!document.querySelector('header#top a[href*="/web/login"]');
  var TRACK='/track';
  function el(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!==undefined)e.textContent=x;return e;}
  function ico(n){var s=el('span','ti');s.setAttribute('aria-hidden','true');s.innerHTML='<svg viewBox="0 0 256 256" fill="currentColor">'+I[n]+'</svg>';return s;}
  function link(href,icon,title,text,c){var a=el('a',c||'');a.href=href;var d=el('div');d.append(el('b','',title));if(text)d.append(el('span','',text));a.append(ico(icon),d);if(/^http/.test(href)){a.target='_blank';a.rel='noopener';}return a;}
  function chat(t){return 'https://wa.me/917070372411?text='+encodeURIComponent(t);}

  /* one bar to go from one part of the account to another */
  var box=w.querySelector('.container');
  if(inside&&box){
    var nav=el('nav','tx-tabs');nav.setAttribute('aria-label','My account');
    [['/my/home','house','Overview'],['/my/orders','package','Orders'],['/my/quotes','file-text','Quotations'],['/my/invoices','receipt','Invoices'],['/my/account','user-circle','My details'],['/my/security','lock-key','Password']].forEach(function(t){
      var a=el('a');a.href=t[0];a.append(ico(t[1]),el('span','',t[2]));
      if(path===t[0]||path.indexOf(t[0]+'/')===0||(t[0]==='/my/home'&&/^\/my\/?$/.test(path)))a.setAttribute('aria-current','page');nav.append(a);});
    var bc=document.querySelector('.o_portal_submenu'),top=bc&&!w.contains(bc)&&bc.closest('.container');(top||box).prepend(nav);if(top)nav.classList.add('up');var on=nav.querySelector('[aria-current]');if(on)nav.scrollLeft=on.offsetLeft-20;
  }

  /* plain words for the headings */
  var SAY={'Sales Orders':'Your orders','Invoices & Bills':'Your invoices','Quotations':'Your quotations','Quotations / Sales Orders':'Your quotations','Your Orders':'Your orders','Your Invoices':'Your invoices','Our Invoices':'Bills you sent us','Connection & Security':'Password and safety','Configure your connection parameters':'Change your password, sign out everywhere','Follow, view or pay your orders':'See what you bought','Follow, download or pay your invoices':'Download or pay a bill','Follow, download or pay our invoices':'For our suppliers','Manage your payment methods':'Your saved ways to pay','Change Password':'Change password','Password:':'Current password','New Password:':'New password','Verify New Password:':'New password, once more'};
  function plain(root){if(!root)return;var it=document.createTreeWalker(root,4),n;while((n=it.nextNode())){var k=n.textContent.replace(/\s+/g,' ').trim();if(SAY[k])n.textContent=SAY[k];}}
  plain(document.querySelector('.o_portal_submenu'));plain(w.querySelector('.o_portal_docs'));plain(w.querySelector('.o_portal_security_body'));

  /* overview */
  var docs=w.querySelector('.o_portal_docs');
  if(docs){
    var who=w.querySelector('.o_portal_contact_img+div h5'),h=w.querySelector('h3'),n=who&&who.textContent.trim();
    if(h){var t=[].filter.call(h.childNodes,function(x){return x.nodeType===3&&x.textContent.trim();})[0];if(t)t.textContent=n?'Hello, '+n:'My account';h.classList.add('tx-hello');h.querySelectorAll('button').forEach(function(x){x.classList.add('hide');});w.querySelectorAll('[data-bs-target="#accountOffCanvas"]').forEach(function(x){x.classList.add('hide');});}
    var PIC=[['/my/orders','package'],['/my/quotes','file-text'],['/my/invoices','receipt'],['/my/payment','credit-card'],['/my/security','lock-key']];
    docs.querySelectorAll('.o_portal_index_card>a').forEach(function(a){
      var p=PIC.filter(function(x){return (a.getAttribute('href')||'').indexOf(x[0])>-1;})[0],i=ico(p?p[1]:'file-text'),old=a.querySelector('.o_portal_icon');
      if(old){old.replaceWith(i);var f=[].filter.call(a.querySelectorAll('div,h5,span'),function(x){return [].some.call(x.childNodes,function(c){return c.nodeType===3&&c.textContent.trim();});})[0];if(f)f.classList.add('tt');}else{a.prepend(i);if(!a.querySelector('.btn'))a.append(el('span','go','See it'));}
    });
    var more=el('div','tx-more');more.append(link(TRACK,'truck','Track your parcel','See where it is right now'),link(chat('Hello ThermoX, I need help with my account.'),'whatsapp-logo','Ask us on WhatsApp','70703 72411, 24\u00d77'));docs.append(more);
  }

  /* lists: each cell knows its own heading, and the whole row opens */
  w.querySelectorAll('table.o_list_table').forEach(function(t){
    var hd=[].map.call(t.querySelectorAll('thead th'),function(x){return x.textContent.replace(/\s+/g,' ').trim();});
    t.querySelectorAll('tbody tr').forEach(function(r){
      [].forEach.call(r.children,function(c,i){var l=(hd[i]||'').replace(/^(Sales Order|Invoice|Quotation) #$/,'Number');if(l)c.setAttribute('data-l',l);if(!c.textContent.trim()&&!c.querySelector('a,input'))c.classList.add('none');});
      r.querySelectorAll('td span').forEach(function(x){if(!x.children.length&&/^\s*\d{1,2}:\d\d(:\d\d)?\s*$/.test(x.textContent))x.remove();});
      var a=r.querySelector('a[href*="/my/"]');if(!a)return;r.classList.add('open');
      r.addEventListener('click',function(e){if(!e.target.closest('a,button,input')&&!String(getSelection()))location.href=a.href;});
    });
  });
  if(box&&!docs&&!w.querySelector('table.o_list_table')&&/^\/my\/(orders|quotes|invoices)$/.test(path)){
    var a0=w.querySelector('.alert')||box.appendChild(el('div'));a0.className='tx-none';a0.replaceChildren(ico(/inv/.test(path)?'receipt':/quo/.test(path)?'file-text':'package'),el('b','',/inv/.test(path)?'No invoices yet':/quo/.test(path)?'No quotations yet':'No orders yet'),el('p','','When you buy from us, it shows here.'));
    var s=el('a','','See products');s.href='/shop';a0.append(s);
  }

  /* one order or one invoice */
  var side=w.querySelector('#sidebar_content');
  if(side){
    var inv=/invoices/.test(path),ref=((w.querySelector('#intro_row h2 em')||w.querySelector('.breadcrumb-item.active')||{}).textContent||'').replace(/^\s*(Sales Order|Quotation)\s*/,'').trim();
    side.querySelectorAll('.o_print_btn').forEach(function(b){b.lastChild.textContent=' Print or save as PDF';});
    var tel=w.querySelector('#customer_info [itemprop="telephone"], .o_portal_address [itemprop="telephone"]'),four=tel?tel.textContent.replace(/\D/g,'').slice(-4):'';
    var help=el('div','tx-help');help.append(el('b','ht',inv?'A question about this bill?':'A question about this order?'),link(chat('Hello ThermoX, I have a question about '+(inv?'invoice ':'order ')+ref+'.'),'whatsapp-logo','Ask on WhatsApp','The number is already in the message'),(function(){var a=link(TRACK+'?o='+encodeURIComponent(ref),'truck','Track your parcel','');if(!inv&&four.length===4)a.addEventListener('click',function(){try{sessionStorage.setItem('tx-track',JSON.stringify({ref:ref,last4:four}));}catch(e){}});return a;})());
    var small=side.querySelector('.small');if(small)small.before(help);else side.append(help);
    var terms=w.querySelector('#terms'),em=terms&&terms.querySelector('em');
    if(em&&em.textContent.length>300){var d=el('details'),sm=el('summary','','Terms and conditions');em.before(d);d.append(sm,em);var th=terms.querySelector('h4,h3');if(th&&!d.contains(th))th.remove();var hr=terms.querySelector('hr');if(hr&&!d.contains(hr))hr.remove();}
    var talk=w.querySelector('#sale_order_communication>h3,#invoice_communication>h3');if(talk){talk.textContent='Messages';talk.after(el('p','tx-say','Write to us here. We answer on this page and by email.'));}
    w.querySelectorAll('#sales_order_table tbody tr').forEach(function(r){var hs=w.querySelectorAll('#sales_order_table thead th');if(r.children.length===hs.length)[].forEach.call(r.children,function(c,i){c.setAttribute('data-l',hs[i].textContent.replace(/\s+/g,' ').trim());});});
  }
});
/* a way to the desk, on every page, for the owner alone: only somebody of the shop has Odoo's own corner button */
document.addEventListener('DOMContentLoaded',function(){
  if(window.top!==window||/^\/(dispatch|odoo|web)/.test(location.pathname)||!document.querySelector('.o_frontend_to_backend_nav'))return;
  var a=document.createElement('a');a.className='tx-desk';a.href='/dispatch';a.textContent='My desk';document.body.append(a);
});

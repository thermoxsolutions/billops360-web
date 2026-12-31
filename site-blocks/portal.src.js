/* The customer's account: overview, orders, quotations, invoices, details and password. */
document.addEventListener('DOMContentLoaded',function(){
  var w=document.querySelector('.o_portal_wrap');if(!w||!/\/my(\/|$)/.test(location.pathname))return;
  document.body.classList.add('tx-acct');
  var I=__ICONS__,path=location.pathname.replace(/^\/(?!my\b)[a-z]{2}(_[A-Z]{2})?(?=\/)/,''),inside=!document.querySelector('header#top a[href*="/web/login"]');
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

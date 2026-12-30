/* From the cart to the thank you page. Cash on Delivery is one choice: the delivery charge and the way to pay always agree. */
document.addEventListener('DOMContentLoaded',function(){
  var w=document.querySelector('#wrap'),path=location.pathname.replace(/^\/(?!shop\b)[a-z]{2}(_[A-Z]{2})?(?=\/)/,'');
  var page=/^\/shop\/cart/.test(path)?'cart':/^\/shop\/(checkout|address)/.test(path)?'delivery':/^\/shop\/payment/.test(path)?'payment':/^\/shop\/confirmation/.test(path)?'done':/^\/payment\/status/.test(path)?'wait':'';
  if(!w||!page)return;
  document.body.classList.add('tx-buy','bx-'+page);
  var I={"truck": "<path d=\"M248,120v64a8,8,0,0,1-8,8H216a24,24,0,0,0-48,0H104a24,24,0,0,0-48,0H32a8,8,0,0,1-8-8V144H184V120Z\" opacity=\".2\"/><path d=\"M255.42,117l-14-35A15.93,15.93,0,0,0,226.58,72H192V64a8,8,0,0,0-8-8H32A16,16,0,0,0,16,72V184a16,16,0,0,0,16,16H49a32,32,0,0,0,62,0h50a32,32,0,0,0,62,0h17a16,16,0,0,0,16-16V120A7.94,7.94,0,0,0,255.42,117ZM192,88h34.58l9.6,24H192ZM32,72H176v64H32ZM80,208a16,16,0,1,1,16-16A16,16,0,0,1,80,208Zm81-24H111a32,32,0,0,0-62,0H32V152H176v12.31A32.11,32.11,0,0,0,161,184Zm31,24a16,16,0,1,1,16-16A16,16,0,0,1,192,208Zm48-24H223a32.06,32.06,0,0,0-31-24V128h48Z\"/>", "shield-check": "<path d=\"M216,56v56c0,96-88,120-88,120S40,208,40,112V56a8,8,0,0,1,8-8H208A8,8,0,0,1,216,56Z\" opacity=\".2\"/><path d=\"M208,40H48A16,16,0,0,0,32,56v56c0,52.72,25.52,84.67,46.93,102.19,23.06,18.86,46,25.26,47,25.53a8,8,0,0,0,4.2,0c1-.27,23.91-6.67,47-25.53C198.48,196.67,224,164.72,224,112V56A16,16,0,0,0,208,40Zm0,72c0,37.07-13.66,67.16-40.6,89.42A129.3,129.3,0,0,1,128,223.62a128.25,128.25,0,0,1-38.92-21.81C61.82,179.51,48,149.3,48,112l0-56,160,0ZM82.34,141.66a8,8,0,0,1,11.32-11.32L112,148.69l50.34-50.35a8,8,0,0,1,11.32,11.32l-56,56a8,8,0,0,1-11.32,0Z\"/>", "whatsapp-logo": "<path d=\"M128,32A96,96,0,0,0,44.89,176.07L32.42,213.46a8,8,0,0,0,10.12,10.12l37.39-12.47A96,96,0,1,0,128,32Zm24,152a80,80,0,0,1-80-80,32,32,0,0,1,32-32l16,32-12.32,18.47a48.19,48.19,0,0,0,25.85,25.85L152,136l32,16A32,32,0,0,1,152,184Z\" opacity=\".2\"/><path d=\"M187.58,144.84l-32-16a8,8,0,0,0-8,.5l-14.69,9.8a40.55,40.55,0,0,1-16-16l9.8-14.69a8,8,0,0,0,.5-8l-16-32A8,8,0,0,0,104,64a40,40,0,0,0-40,40,88.1,88.1,0,0,0,88,88,40,40,0,0,0,40-40A8,8,0,0,0,187.58,144.84ZM152,176a72.08,72.08,0,0,1-72-72A24,24,0,0,1,99.29,80.46l11.48,23L101,118a8,8,0,0,0-.73,7.51,56.47,56.47,0,0,0,30.15,30.15A8,8,0,0,0,138,155l14.62-9.74,23,11.48A24,24,0,0,1,152,176ZM128,24A104,104,0,0,0,36.18,176.88L24.83,210.93a16,16,0,0,0,20.24,20.24l34.05-11.35A104,104,0,1,0,128,24Zm0,192a87.87,87.87,0,0,1-44.06-11.81,8,8,0,0,0-6.54-.67L40,216,52.47,178.6a8,8,0,0,0-.66-6.54A88,88,0,1,1,128,216Z\"/>", "credit-card": "<path d=\"M232,96v96a8,8,0,0,1-8,8H32a8,8,0,0,1-8-8V96Z\" opacity=\".2\"/><path d=\"M224,48H32A16,16,0,0,0,16,64V192a16,16,0,0,0,16,16H224a16,16,0,0,0,16-16V64A16,16,0,0,0,224,48Zm0,16V88H32V64Zm0,128H32V104H224v88Zm-16-24a8,8,0,0,1-8,8H168a8,8,0,0,1,0-16h32A8,8,0,0,1,208,168Zm-64,0a8,8,0,0,1-8,8H120a8,8,0,0,1,0-16h16A8,8,0,0,1,144,168Z\"/>", "money": "<path d=\"M160,128a32,32,0,1,1-32-32A32,32,0,0,1,160,128Zm40-64a48.85,48.85,0,0,0,40,40V64Zm0,128h40V152A48.85,48.85,0,0,0,200,192ZM16,152v40H56A48.85,48.85,0,0,0,16,152Zm0-48A48.85,48.85,0,0,0,56,64H16Z\" opacity=\".2\"/><path d=\"M128,88a40,40,0,1,0,40,40A40,40,0,0,0,128,88Zm0,64a24,24,0,1,1,24-24A24,24,0,0,1,128,152ZM240,56H16a8,8,0,0,0-8,8V192a8,8,0,0,0,8,8H240a8,8,0,0,0,8-8V64A8,8,0,0,0,240,56ZM24,72H45.37A40.81,40.81,0,0,1,24,93.37Zm0,112V162.63A40.81,40.81,0,0,1,45.37,184Zm208,0H210.63A40.81,40.81,0,0,1,232,162.63Zm0-38.35A56.78,56.78,0,0,0,193.65,184H62.35A56.78,56.78,0,0,0,24,145.65v-35.3A56.78,56.78,0,0,0,62.35,72h131.3A56.78,56.78,0,0,0,232,110.35Zm0-52.28A40.81,40.81,0,0,1,210.63,72H232Z\"/>", "check-circle": "<path d=\"M224,128a96,96,0,1,1-96-96A96,96,0,0,1,224,128Z\" opacity=\".2\"/><path d=\"M173.66,98.34a8,8,0,0,1,0,11.32l-56,56a8,8,0,0,1-11.32,0l-24-24a8,8,0,0,1,11.32-11.32L112,148.69l50.34-50.35A8,8,0,0,1,173.66,98.34ZM232,128A104,104,0,1,1,128,24,104.11,104.11,0,0,1,232,128Zm-16,0a88,88,0,1,0-88,88A88.1,88.1,0,0,0,216,128Z\"/>"},ONLINE=1,COD=4,FREE=599;
  function el(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!==undefined)e.textContent=x;return e;}
  function ico(n){var s=el('span','ti');s.setAttribute('aria-hidden','true');s.innerHTML='<svg viewBox="0 0 256 256" fill="currentColor">'+I[n]+'</svg>';return s;}
  function rs(n){return '\u20b9'+n.toLocaleString('en-IN');}
  function num(e){return e?parseFloat(e.textContent.replace(/[^\d.]/g,''))||0:0;}
  function row(icon,t,s){var d=el('div','ln'),b=el('div');b.append(el('b','',t));if(s)b.append(el('span','',s));d.append(ico(icon),b);return d;}
  var h=w.querySelector('.oe_cart h3,.oe_cart h1,h3,h1'),physical=!!w.querySelector('#order_delivery');

  /* where you are: cart, delivery, payment */
  var wiz=w.querySelector('.o_wizard');
  if(wiz){
    var at={cart:0,delivery:1,payment:2}[page],ol=el('ol','tx-steps');
    [['Cart','/shop/cart'],['Delivery','/shop/checkout'],['Payment','']].forEach(function(s,i){
      var li=el('li',i<at?'was':i===at?'now':''),x=el(i<at?'a':'span');if(i<at)x.href=s[1];x.append(el('i','',i<at?'':String(i+1)),el('b','',s[0]));if(i===at)li.setAttribute('aria-current','step');li.append(x);ol.append(li);});
    wiz.replaceWith(ol);
  }

  /* what we promise, under the total */
  var card=w.querySelector('.o_total_card');
  if(card&&page!=='done'){
    var safe=el('div','tx-safe');
    if(physical)safe.append(row('truck','Delivery in 3 to 7 working days','Packed in 1 to 2 working days'));
    safe.append(row('shield-check','Safe payment','UPI, card and netbanking by Razorpay'));
    var a=el('a','ln'),t=el('div');a.href='https://wa.me/917070372411?text='+encodeURIComponent('Hello ThermoX, I need help with my order on your website.');a.target='_blank';a.rel='noopener';t.append(el('b','','Need help? Ask on WhatsApp'),el('span','','70703 72411, 24\u00d77'));a.append(ico('whatsapp-logo'),t);safe.append(a);
    var acc=card.closest('#o_wsale_total_accordion');var small=matchMedia('(max-width:991px)').matches,body=w.querySelector('.oe_cart');if(small&&acc&&body)body.append(safe);else if(acc)acc.append(safe);else card.after(safe);
  }

  if(page==='cart'){
    if(h)h.textContent='Your cart';
    /* how far to free delivery */
    var bar=el('div','tx-free');
    var far=function(){
      var tot=num(w.querySelector('#order_total .oe_currency_value,#order_total .monetary_field'))-num(w.querySelector('#order_delivery .oe_currency_value,#order_delivery .monetary_field')),box=w.querySelector('#cart_total');if(!box||!physical||!tot){bar.remove();return;}
      var left=Math.ceil(FREE-tot),m=left>0?'Add '+rs(left)+' more and delivery is free':'Your delivery is free';
      if(bar.dataset.m!==m){bar.dataset.m=m;bar.classList.toggle('ok',left<=0);bar.replaceChildren(el('b','',m),el('u'));bar.lastChild.style.setProperty('--p',Math.min(100,tot/FREE*100)+'%');}
      if(bar.nextElementSibling!==box)box.before(bar);
    };
    far();var sum=w.querySelector('#o_cart_summary');if(sum)new MutationObserver(far).observe(sum,{childList:true,subtree:true,characterData:true});
  }

  if(page==='delivery'){
    w.querySelectorAll('[name="o_delivery_method"]').forEach(function(li){
      var r=li.querySelector('input'),l=li.querySelector('label');if(!r||!l)return;var id=+r.dataset.dmId;
      if(id!==ONLINE&&id!==COD)return;
      l.replaceChildren(el('b','',id===COD?'Cash on Delivery':'Pay online'),el('span','',id===COD?'Pay in cash when it reaches you. Normal delivery plus \u20b999 COD charge.':'UPI, card or netbanking. Only the normal delivery charge.'));
      li.querySelector('.form-check').prepend(ico(id===COD?'money':'credit-card'));
    });
    var f=w.querySelector('#o_delivery_form h4');if(f&&w.querySelector('#o_delivery_4'))f.textContent='How do you want to pay?';
    var d=w.querySelector('#delivery_address_row h4');if(d)d.textContent='Where should we send it?';
  }

  if(page==='payment'){
    if(h)h.textContent='Payment';
    var pm=w.querySelector('#payment_method'),form=w.querySelector('#o_payment_form');
    if(form){
      var opts=[].slice.call(form.querySelectorAll('[name="o_payment_option"]')),isCod=function(li){var r=li.querySelector('input[name="o_payment_radio"]');return !!r&&r.dataset.paymentMethodCode==='wire_transfer';};
      var cash=opts.filter(isCod)[0],net=opts.filter(function(x){return !isCod(x);});
      var title=form.querySelector('#o_payment_methods>h4');if(title&&title.firstChild)title.firstChild.textContent='Choose how to pay ';
      if(cash){
        pm.classList.add('tx-hold');
        var free=function(){pm.classList.remove('tx-hold');};var guard=setTimeout(free,7000);
        fetch('/shop/checkout',{credentials:'same-origin'}).then(function(r){return r.text();}).then(function(x){
          var doc=new DOMParser().parseFromString(x,'text/html'),rd=[].slice.call(doc.querySelectorAll('input[name="o_delivery_radio"]')),ids=rd.map(function(r){return +r.dataset.dmId;}),on=rd.filter(function(r){return r.hasAttribute('checked');})[0],cod=!!on&&+on.dataset.dmId===COD;
          clearTimeout(guard);
          if(rd.length&&!on){free();return;}
          var can=ids.indexOf(COD)>-1;
          /* the two ways to pay; changing it changes the delivery charge too */
          if(can&&ids.indexOf(ONLINE)>-1&&net.length){
            var sw=el('div','tx-way');sw.setAttribute('role','group');sw.setAttribute('aria-label','How do you want to pay?');
            [[false,'credit-card','Pay online','UPI, card, netbanking'],[true,'money','Cash on Delivery','\u20b999 COD charge']].forEach(function(o){
              var b=el('button'),t=el('div');b.type='button';b.setAttribute('aria-pressed',String(o[0]===cod));t.append(el('b','',o[2]),el('span','',o[3]));b.append(ico(o[1]),t);
              b.addEventListener('click',function(){
                if(o[0]===cod)return;pm.classList.add('tx-hold');say.textContent='';
                fetch('/shop/set_delivery_method',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',method:'call',params:{dm_id:o[0]?COD:ONLINE}})}).then(function(r){return r.json();}).then(function(j){
                  if(j.error)throw new Error();location.replace('/shop/payment');
                }).catch(function(){free();say.textContent='We could not change it here. Go back to Delivery, choose it there, and come back.';});
              });sw.append(b);});
            var say=el('p','tx-oops');say.setAttribute('role','alert');pm.prepend(sw,say);
          }
          (cod?net:[cash]).forEach(function(li){li.classList.add('tx-gone');});
          var go=function(li){var r=li&&li.querySelector('input[name="o_payment_radio"]');if(r&&!r.checked)r.click();};
          if(cod){
            if(title)title.classList.add('tx-gone');
            var lab=cash.querySelector('.o_payment_option_label');if(lab)lab.textContent='Pay in cash when it reaches you';
            var tot=w.querySelector('#order_total .monetary_field,#order_total .oe_currency_value');if(tot){var n=el('p','tx-cash');n.append('Keep ',el('b','',rs(num(tot))),' ready for the courier.');cash.append(n);}cash.querySelectorAll('img').forEach(function(x){x.classList.add('tx-gone');});
            var btn=w.querySelectorAll('button[name="o_payment_submit_button"]');btn.forEach(function(b){b.textContent='Place the order';});
          }
          setTimeout(function(){go(cod?cash:net.filter(function(li){return li.querySelector('[data-payment-method-code="upi"]');})[0]||net[0]);free();},250);
        }).catch(function(){clearTimeout(guard);free();});
      }
    }
  }

  if(page==='wait'&&/in cash/i.test(w.textContent)){
    var hd=[].filter.call(w.querySelectorAll('h1,h2,h3'),function(x){return /finalize/i.test(x.textContent);})[0];if(hd)hd.textContent='Placing your order';
    var sk=[].filter.call(w.querySelectorAll('a'),function(x){return /^\s*skip/i.test(x.textContent);})[0];
    if(sk&&sk.getAttribute('href')){w.classList.add('tx-cod');setTimeout(function(){location.replace(sk.href);},1400);}
  }

  if(page==='done'){
    var main=w.querySelector('.oe_cart');
    if(main){
      var top=el('div','tx-ok'),ref=(main.querySelector('h5 em')||{}).textContent||'';
      top.append(ico('check-circle'),(function(){var d=el('div');d.append(el('h1','','Thank you. We have your order.'),el('p','',ref.replace(/\s+/g,' ').trim()));return d;})());
      main.prepend(top);main.classList.add('has');
      var nx=el('ol','tx-next');(physical?[['We pack it','In 1 to 2 working days'],['The courier takes it','We send you the tracking number'],['It reaches you','In 3 to 7 working days']]:[['We set it up','Our team makes your account'],['You get the login','On WhatsApp and email'],['You start billing','On your phone or computer']]).forEach(function(s,i){var li=el('li');li.append(el('i','',String(i+1)),el('b','',s[0]),el('span','',s[1]));nx.append(li);});
      top.after(nx);if(physical){var tr=el('a','tx-follow','Track this order');tr.href='/track?o='+encodeURIComponent(ref.replace(/^\s*Order\s*/,'').trim());nx.after(tr);}
      main.querySelectorAll('.oe_website_sale_tx_status .card *').forEach(function(x){if(!x.children.length&&/^\s*Communication:/.test(x.textContent)){var p=x.closest('div,p');if(p)p.classList.add('tx-gone');}});
    }
  }
});

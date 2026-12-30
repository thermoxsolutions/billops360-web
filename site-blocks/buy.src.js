/* From the cart to the thank you page. Cash on Delivery is one choice: the delivery charge and the way to pay always agree. */
document.addEventListener('DOMContentLoaded',function(){
  var w=document.querySelector('#wrap'),path=location.pathname.replace(/^\/(?!shop\b)[a-z]{2}(_[A-Z]{2})?(?=\/)/,'');
  var page=/^\/shop\/cart/.test(path)?'cart':/^\/shop\/(checkout|address)/.test(path)?'delivery':/^\/shop\/payment/.test(path)?'payment':/^\/shop\/confirmation/.test(path)?'done':/^\/payment\/status/.test(path)?'wait':'';
  if(!w||!page)return;
  document.body.classList.add('tx-buy','bx-'+page);
  var I=__ICONS__,ONLINE=1,COD=4,FREE=599;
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

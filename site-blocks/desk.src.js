/* The dispatch desk. The owner's own Odoo sign-in reads the orders; the parcel book keeps the steps. */
(function(){
  var root=document.querySelector('.dsk');if(!root)return;
  var SERVER='https://billops360.thermoxsolutions.workers.dev/__parcel',TOWNS=__TOWNS__,KEY='',orders=[],book={},tab='new',old=false,find='';
  var CO=[['Delhivery','https://www.delhivery.com/track-v2/package/{n}'],['DTDC','https://www.dtdc.com/track-your-shipment/'],['Blue Dart','https://www.bluedart.com/trackdartresultthirdparty?trackFor=0&trackNo={n}'],['Xpressbees','https://www.xpressbees.com/shipment/tracking?awbNo={n}'],['Ekart','https://ekartlogistics.com/shipmenttrack/{n}'],['Amazon Shipping','https://track.amazon.in/tracking/{n}'],['India Post','https://www.indiapost.gov.in/'],['Other','']];
  var SAY={packed:'Packed',sent:'On the way',place:'Reached',out:'Out for delivery',fail:'Could not deliver',done:'Delivered',back:'Coming back'};
  function el(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!==undefined)e.textContent=x;return e;}
  function btn(x,c,f){var b=el('button',c||'',x);b.type='button';b.addEventListener('click',f);return b;}
  function rs(n){return '\u20b9'+Number(n).toLocaleString('en-IN',{maximumFractionDigits:0});}
  function day(t,h){var d=new Date(t);return d.toLocaleDateString('en-IN',{day:'numeric',month:'short'})+(h?', '+d.toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'}):'');}
  function kw(model,method,args,kwargs){return fetch('/web/dataset/call_kw/'+model+'/'+method,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',method:'call',params:{model:model,method:method,args:args,kwargs:kwargs||{}}})}).then(function(r){return r.json();}).then(function(j){if(j.error)throw new Error((j.error.data&&j.error.data.message)||'Odoo said no');return j.result;});}
  function ask(o){return fetch(SERVER,{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify(Object.assign({key:KEY},o))}).then(function(r){return r.json();}).then(function(r){if(!r.ok)throw new Error(r.message);return r.data;});}
  function note(t,bad){var n=root.querySelector('.dk-note');if(!n){n=el('p','dk-note');n.setAttribute('role','status');root.append(n);}n.textContent=t;n.classList.toggle('bad',!!bad);n.classList.add('on');clearTimeout(note.t);note.t=setTimeout(function(){n.classList.remove('on');},bad?6000:2600);}

  /* the key that opens the book: made once, kept where only the owner's Odoo can read it */
  function unlock(){
    return kw('ir.config_parameter','get_param',['thermox.desk_key']).then(function(k){
      if(k)return k;var a=new Uint8Array(32);crypto.getRandomValues(a);k=Array.from(a,function(b){return b.toString(16).padStart(2,'0');}).join('');
      return kw('ir.config_parameter','set_param',['thermox.desk_key',k]).then(function(){return k;});
    }).then(function(k){KEY=k;return ask({a:'claim'});});
  }
  function load(){
    var f=['name','partner_shipping_id','partner_id','date_order','amount_total','state','transaction_ids'];
    return Promise.all([kw('sale.order','search_read',[[['state','in',['sent','sale']]],f],{limit:120,order:'date_order desc'}),ask({a:'list'})]).then(function(r){
      book={};r[1].forEach(function(p){book[p.ref]=p;});var os=r[0],ids=os.map(function(o){return o.id;}),ps=[],tx=[];
      os.forEach(function(o){ps.push(o.partner_shipping_id[0],o.partner_id[0]);tx=tx.concat(o.transaction_ids);});
      return Promise.all([kw('res.partner','read',[ps.filter(function(x,i){return ps.indexOf(x)===i;}),['name','city','zip','phone','mobile']]),kw('sale.order.line','search_read',[[['order_id','in',ids],['is_delivery','=',false],['display_type','=',false]],['order_id','product_id','product_uom_qty','product_type']]),tx.length?kw('payment.transaction','read',[tx,['state','provider_id']]):[]]).then(function(q){
        var P={},L={},X={};q[0].forEach(function(p){P[p.id]=p;});q[1].forEach(function(l){(L[l.order_id[0]]=L[l.order_id[0]]||[]).push(l);});q[2].forEach(function(t){X[t.id]=t;});
        orders=os.map(function(o){
          var s=P[o.partner_shipping_id[0]]||{},b=P[o.partner_id[0]]||{},ls=(L[o.id]||[]).filter(function(l){return l.product_type!=='service';}),ts=o.transaction_ids.map(function(i){return X[i];}).filter(Boolean);
          var paid=ts.some(function(t){return t.state==='done';}),cod=ts.some(function(t){return /cash/i.test(t.provider_id[1]);});
          return {id:o.id,ref:o.name.toUpperCase(),who:b.id,name:s.name||b.name||'',city:s.city||b.city||'',pin:s.zip||b.zip||'',phone:String(s.mobile||s.phone||b.mobile||b.phone||'').replace(/\D/g,'').slice(-10),at:+new Date(o.date_order.replace(' ','T')+'Z'),total:o.amount_total,pay:paid?'Paid':cod?'COD':o.state==='sale'?'Confirmed':'Not paid',goods:ls.map(function(l){return (l.product_uom_qty>1?l.product_uom_qty+' x ':'')+String(l.product_id[1]).replace(/^\[[^\]]*\]\s*/,'');}).join(', '),has:ls.length>0};
        }).filter(function(o){return o.has||book[o.ref];});
        var known={};orders.forEach(function(o){known[o.ref]=1;});
        Object.keys(book).forEach(function(r){if(!known[r]){var p=book[r];orders.push({ref:r,name:p.name,city:p.city,pin:p.pin,phone:'',at:p.placed,goods:p.items||'',pay:'',hand:true});}});
      });
    });
  }
  function kind(o){var p=book[o.ref];return p&&p.steps.length?p.steps[p.steps.length-1].kind:'';}
  function group(o){var k=kind(o);return !k?'new':k==='packed'?'packed':k==='done'||k==='back'?'end':'way';}
  function pageOf(o){return location.origin+'/track?o='+encodeURIComponent(o.ref)+'&k='+book[o.ref].k;}
  function words(o){
    var p=book[o.ref],k=kind(o),l=p.steps[p.steps.length-1],n=(o.name||'').split(' ')[0];
    var t={packed:'is packed. The courier picks it up next.',sent:'is on the way with '+p.courier+'. Tracking number: '+p.awb+'.',place:'has reached '+l.place+'.',out:'is out for delivery. Please keep your phone near you.',fail:'could not be delivered. The courier will try again.',done:'has been delivered. Thank you for buying from us.',back:'is coming back to us. Please call us.'}[k];
    return 'Hello '+n+', your ThermoX order '+o.ref+' '+t+' See it here: '+pageOf(o);
  }
  function save(o,x){
    return ask(Object.assign({a:'save',ref:o.ref,name:o.name,city:o.city,pin:o.pin,last4:o.phone.slice(-4),items:o.goods,placed:o.at},x)).then(function(p){book[o.ref]=p;if(!orders.some(function(q){return q.ref===o.ref;}))orders.unshift(o);draw();note(o.ref+': '+SAY[x.step]);tell(o);});
  }
  function quick(o,k){save(o,{step:k}).catch(function(e){note(e.message,true);});}

  /* a sheet over the page */
  function sheet(title,fill){
    var d=el('dialog','dk-sheet'),h=el('div','dk-top');h.append(el('h2','',title),btn('Close','dk-x',function(){d.close();}));d.append(h);fill(d);root.append(d);d.addEventListener('close',function(){d.remove();});d.addEventListener('click',function(e){if(e.target===d)d.close();});d.showModal();return d;
  }
  function field(t,v,o){var l=el('label'),i=el('input');l.append(el('span','',t),i);i.value=v||'';for(var k in o||{})i.setAttribute(k,o[k]);l.box=i;return l;}
  function send(o){
    var p=book[o.ref]||{},pick=p.courier||'';
    sheet('Send '+o.ref,function(d){
      var f=el('form'),g=el('div','dk-co'),n=field('Tracking number',p.awb,{autocomplete:'off',autocapitalize:'characters',maxlength:40}),w=field('Courier\u2019s name',CO.some(function(c){return c[0]===pick;})?'':pick,{maxlength:40}),u=field('Courier\u2019s tracking link',p.url,{inputmode:'url',placeholder:'https://'}),m=el('p','dk-err'),go=el('button','big','Save, it is on the way'),mob=o.phone.length===10?null:field('Customer\u2019s mobile number','',{inputmode:'numeric',maxlength:14});
      if(pick&&!CO.some(function(c){return c[0]===pick;}))pick='Other';
      function line(){var c=CO.filter(function(c){return c[0]===pick;})[0];w.hidden=pick!=='Other';if(c&&c[1])u.box.value=c[1].replace('{n}',encodeURIComponent(n.box.value.trim()));else if(pick==='Other'&&!p.url)u.box.value='';[].forEach.call(g.children,function(b){b.setAttribute('aria-pressed',String(b.textContent===pick));});}
      CO.forEach(function(c){g.append(btn(c[0],'',function(){pick=c[0];line();(pick==='Other'?w:n).box.focus();}));});
      n.box.addEventListener('input',line);go.type='submit';m.setAttribute('role','alert');
      f.append(el('p','dk-q','Which courier?'),g,w,n);if(mob&&!book[o.ref])f.append(mob);f.append(u,m,go);d.append(f);line();
      f.addEventListener('submit',function(e){e.preventDefault();var name=pick==='Other'?w.box.value.trim():pick;m.textContent='';if(!name){m.textContent='Choose the courier.';return;}if(!n.box.value.trim()){m.textContent='Write the tracking number.';n.box.focus();return;}
        if(mob&&!book[o.ref]){o.phone=mob.box.value.replace(/\D/g,'').slice(-10);if(o.phone.length!==10){m.textContent='Write the 10 digit mobile number.';return;}}
        go.disabled=true;save(o,{step:'sent',courier:name,awb:n.box.value.trim(),url:u.box.value.trim()}).then(function(){d.close();}).catch(function(x){go.disabled=false;m.textContent=x.message;});});
    });
  }
  function reach(o){sheet('Where has '+o.ref+' reached?',function(d){
    var f=el('form'),n=field('Town','',{list:'dk-towns',autocomplete:'off'}),dl=el('datalist'),m=el('p','dk-err'),go=el('button','big','Save');dl.id='dk-towns';TOWNS.forEach(function(t){var x=el('option');x.value=t.replace(/\b\w/g,function(c){return c.toUpperCase();});dl.append(x);});go.type='submit';
    f.append(el('p','dk-say','Look on the courier\u2019s page, and write the town it shows. The customer sees it on the map.'),n,dl,m,go);d.append(f);
    f.addEventListener('submit',function(e){e.preventDefault();go.disabled=true;save(o,{step:'place',place:n.box.value.trim()}).then(function(){d.close();}).catch(function(x){go.disabled=false;m.textContent=x.message;});});});}
  /* tell the customer: nothing goes out until one of these is pressed */
  function tell(o){sheet('Tell the customer',function(d){
    var t=el('textarea'),r=el('div','dk-two');t.rows=5;t.value=words(o);t.setAttribute('aria-label','Message');
    r.append(btn('Send on WhatsApp','big wa',function(){window.open('https://wa.me/'+(o.phone?'91'+o.phone:'')+'?text='+encodeURIComponent(t.value),'_blank','noopener');d.close();}));
    if(o.id)r.append(btn('Send by email','big',function(){var b=this,x=el('p','',t.value),u=pageOf(o);b.disabled=true;var h=x.innerHTML.replace(u.replace(/&/g,'&amp;'),'<br/><br/><a href="'+u.replace(/&/g,'&amp;')+'">See where it is</a>');kw('sale.order','message_post',[[o.id]],{body:'<p>'+h+'</p>',body_is_html:true,message_type:'comment',subtype_xmlid:'mail.mt_comment',partner_ids:[o.who]}).then(function(){note('Email sent');d.close();}).catch(function(e){b.disabled=false;note(e.message,true);});}));
    d.append(t,r,btn('Not now','dk-later',function(){d.close();}));});}
  function hand(){sheet('Add a parcel',function(d){
    var f=el('form'),a=field('Order number','',{placeholder:'Any number, such as from Amazon',maxlength:24}),b=field('Customer\u2019s name',''),c=field('Mobile number','',{inputmode:'numeric',maxlength:14}),e1=field('Town',''),p=field('PIN code','',{inputmode:'numeric',maxlength:6}),i=field('What is in it',''),m=el('p','dk-err'),go=el('button','big','Next, choose the courier');go.type='submit';f.append(a,b,c,e1,p,i,m,go);d.append(f);
    f.addEventListener('submit',function(e){e.preventDefault();var r=a.box.value.trim().toUpperCase().replace(/\s/g,''),ph=c.box.value.replace(/\D/g,'').slice(-10);if(!r||!b.box.value.trim()||ph.length!==10||!e1.box.value.trim()){m.textContent='Fill the order number, name, 10 digit mobile and town.';return;}
      d.close();send({ref:r,name:b.box.value.trim(),phone:ph,city:e1.box.value.trim(),pin:p.box.value,goods:i.box.value,at:Date.now(),hand:true});});});}

  function card(o){
    var c=el('article','dk-card'),p=book[o.ref],k=kind(o),h=el('div','dk-h'),t=el('div');
    t.append(el('h3','',o.ref+'  '+(o.name||'')),el('p','',[o.city?o.city+(o.pin?' '+o.pin:''):'',day(o.at),o.total?rs(o.total):''].filter(Boolean).join(', ')));h.append(t);
    if(o.pay)h.append(el('span','dk-pay '+o.pay.toLowerCase().replace(/\s/g,''),o.pay));c.append(h);if(o.goods)c.append(el('p','dk-goods',o.goods));
    if(p){var l=p.steps[p.steps.length-1],s=el('p','dk-at '+k);s.append(el('b','',SAY[k]+(l.place?' '+l.place:'')),' '+day(l.at,1)+(p.awb?', '+p.courier+' '+p.awb:''));c.append(s);
      if(group(o)==='way'&&Date.now()-l.at>3*86400000)c.append(el('p','dk-old','No news for '+Math.floor((Date.now()-l.at)/86400000)+' days. Look at the courier\u2019s page.'));}
    var r=el('div','dk-do'),add=function(x,q,f){r.append(btn(x,q,f));};
    if(!k){add('Packed','one',function(){if(o.phone.length!==10){note('This order has no mobile number. Use Send with courier.',true);return;}quick(o,'packed');});add('Send with courier','',function(){send(o);});}
    if(k==='packed')add('Send with courier','one',function(){send(o);});
    if(k==='sent'||k==='place'||k==='fail'){add('Out for delivery','one',function(){quick(o,'out');});add('Reached a town','',function(){reach(o);});add('Delivered','',function(){quick(o,'done');});}
    if(k==='out'){add('Delivered','one',function(){quick(o,'done');});add('Could not deliver','',function(){quick(o,'fail');});}
    c.append(r);
    if(p){var m=el('div','dk-more');if(p.url){var a=el('a','',p.courier+' page');a.href=p.url;a.target='_blank';a.rel='noopener';m.append(a);}
      var v=el('a','','What the customer sees');v.href=pageOf(o);v.target='_blank';m.append(v,btn('Message again','',function(){tell(o);}));
      if(p.awb&&group(o)==='way')m.append(btn('Change courier or number','',function(){send(o);}));if(k==='fail')m.append(btn('Coming back to us','',function(){quick(o,'back');}));
      m.append(btn('Undo last step','',function(){ask({a:'undo',ref:o.ref}).then(function(n){if(n)book[o.ref]=n;else delete book[o.ref];draw();note(o.ref+': last step taken back');}).catch(function(e){note(e.message,true);});}));c.append(m);}
    return c;
  }
  var list=el('div','dk-list'),tabs=el('div','dk-tabs');tabs.setAttribute('role','group');
  function draw(){
    var near=Date.now()-14*86400000,all=orders.filter(function(o){return book[o.ref]||old||o.at>near;}),by={new:[],packed:[],way:[],end:[]};all.forEach(function(o){by[group(o)].push(o);});
    tabs.replaceChildren.apply(tabs,[['new','To pack'],['packed','To send'],['way','On the way'],['end','Finished']].map(function(t){var b=btn(t[1],'',function(){tab=t[0];draw();});b.append(el('i','',String(by[t[0]].length)));b.setAttribute('aria-pressed',String(tab===t[0]));return b;}));
    var q=find.trim().toLowerCase(),show=q?all.filter(function(o){return [o.ref,o.name,o.city,o.phone,(book[o.ref]||{}).awb].join(' ').toLowerCase().indexOf(q)>-1;}):by[tab];
    list.replaceChildren.apply(list,show.map(card));if(!show.length)list.append(el('p','dk-none',q?'Nothing matches that.':{new:'No new orders to pack.',packed:'Nothing is waiting for the courier.',way:'Nothing is on the way.',end:'Nothing finished yet.'}[tab]));
    if(tab==='new'&&!old&&!q)list.append(btn('Show older orders','dk-later',function(){old=true;draw();}));
  }
  function start(){
    var h=el('header','dk-head'),s=el('input','dk-find');s.type='search';s.placeholder='Order, name, town or tracking number';s.setAttribute('aria-label','Find an order');s.addEventListener('input',function(){find=s.value;draw();});
    h.append(el('h1','','Dispatch desk'),btn('Add a parcel','one',hand));root.replaceChildren(h,s,tabs,list);list.append(el('p','dk-none','Bringing your orders'));
    unlock().then(load).then(draw).catch(function(e){list.replaceChildren(el('p','dk-none',/session|access|not allowed|denied/i.test(e.message)?'Sign in as the owner to open the desk.':'It did not open: '+e.message));var a=el('a','dk-sign','Sign in');a.href='/web/login?redirect=/dispatch';list.append(a);});
    setInterval(function(){if(!document.hidden&&KEY&&!root.querySelector('dialog'))load().then(draw).catch(function(){});},180000);
  }
  if(window.DESKTEST)window.DESKTEST(function(o,b){orders=o;book=b;var h=el('header','dk-head');h.append(el('h1','','Dispatch desk'),btn('Add a parcel','one',hand));root.replaceChildren(h,tabs,list);draw();return {send:send,tell:tell,tab:function(t){tab=t;draw();}};});else start();
})();

/* Booking a repair, and the customer's own page for it. */
(function(){
  var root=document.querySelector('.txr');if(!root)return;
  var SERVER='https://billops360.thermoxsolutions.workers.dev/__parcel',LEADS=SERVER.replace('__parcel',''),I={"book": "<path d=\"M200,32H163.74a47.92,47.92,0,0,0-71.48,0H56A16,16,0,0,0,40,48V216a16,16,0,0,0,16,16H200a16,16,0,0,0,16-16V48A16,16,0,0,0,200,32Zm-72,0a32,32,0,0,1,32,32H96A32,32,0,0,1,128,32Zm32,128H96a8,8,0,0,1,0-16h64a8,8,0,0,1,0,16Zm0-32H96a8,8,0,0,1,0-16h64a8,8,0,0,1,0,16Z\"/>", "truck": "<path d=\"M255.43,117l-14-35A15.93,15.93,0,0,0,226.58,72H192V64a8,8,0,0,0-8-8H32A16,16,0,0,0,16,72V184a16,16,0,0,0,16,16H49a32,32,0,0,0,62,0h50a32,32,0,0,0,62,0h17a16,16,0,0,0,16-16V120A8.13,8.13,0,0,0,255.43,117ZM80,208a16,16,0,1,1,16-16A16,16,0,0,1,80,208ZM32,136V72H176v64Zm160,72a16,16,0,1,1,16-16A16,16,0,0,1,192,208Zm0-96V88h34.58l9.6,24Z\"/>", "here": "<path d=\"M231.69,93.81,217.35,43.6A16.07,16.07,0,0,0,202,32H54A16.07,16.07,0,0,0,38.65,43.6L24.31,93.81A7.94,7.94,0,0,0,24,96v16a40,40,0,0,0,16,32v72a8,8,0,0,0,8,8H208a8,8,0,0,0,8-8V144a40,40,0,0,0,16-32V96A7.94,7.94,0,0,0,231.69,93.81ZM88,112a24,24,0,0,1-35.12,21.26,7.88,7.88,0,0,0-1.82-1.06A24,24,0,0,1,40,112v-8H88Zm64,0a24,24,0,0,1-48,0v-8h48Zm64,0a24,24,0,0,1-11.07,20.2,8.08,8.08,0,0,0-1.8,1.05A24,24,0,0,1,168,112v-8h48Z\"/>", "price": "<path d=\"M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm38.32,72H176a8,8,0,0,1,0,16h-8.19A44.06,44.06,0,0,1,124,152H111.32l53.59,41.69a8,8,0,1,1-9.82,12.62l-72-56A8,8,0,0,1,88,136h36a28,28,0,0,0,27.71-24H88a8,8,0,0,1,0-16h61.29A28,28,0,0,0,124,80H88a8,8,0,0,1,0-16h88a8,8,0,0,1,0,16H157.92A43.87,43.87,0,0,1,166.32,96Z\"/>", "yes": "<path d=\"M234,80.12A24,24,0,0,0,216,72H160V56a40,40,0,0,0-40-40,8,8,0,0,0-7.16,4.42L75.06,96H32a16,16,0,0,0-16,16v88a16,16,0,0,0,16,16H204a24,24,0,0,0,23.82-21l12-96A24,24,0,0,0,234,80.12ZM32,112H72v88H32Z\"/>", "no": "<path d=\"M216,104v48a88,88,0,0,1-176,0V64a16,16,0,0,1,32,0v56a8,8,0,0,0,16,0V32a16,16,0,0,1,32,0v80a8,8,0,0,0,16,0V48a16,16,0,0,1,32,0v80.67A48.08,48.08,0,0,0,128,176a8,8,0,0,0,16,0,32,32,0,0,1,32-32,8,8,0,0,0,8-8V104a16,16,0,0,1,32,0Z\"/>", "fix": "<path d=\"M232,96a72,72,0,0,1-100.94,66L79,222.22c-.12.14-.26.29-.39.42a32,32,0,0,1-45.26-45.26c.14-.13.28-.27.43-.39L94,124.94a72.07,72.07,0,0,1,83.54-98.78,8,8,0,0,1,3.93,13.19L144,80l5.66,26.35L176,112l40.65-37.52a8,8,0,0,1,13.19,3.93A72.6,72.6,0,0,1,232,96Z\"/>", "home": "<path d=\"M240,208H224V136l2.34,2.34A8,8,0,0,0,237.66,127L139.31,28.68a16,16,0,0,0-22.62,0L18.34,127a8,8,0,0,0,11.32,11.31L32,136v72H16a8,8,0,0,0,0,16H240a8,8,0,0,0,0-16Zm-88,0H104V160a4,4,0,0,1,4-4h40a4,4,0,0,1,4,4Z\"/>", "off": "<path d=\"M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm37.66,130.34a8,8,0,0,1-11.32,11.32L128,139.31l-26.34,26.35a8,8,0,0,1-11.32-11.32L116.69,128,90.34,101.66a8,8,0,0,1,11.32-11.32L128,116.69l26.34-26.35a8,8,0,0,1,11.32,11.32L139.31,128Z\"/>"},q=new URLSearchParams(location.search),me=null;
  var still=matchMedia('(prefers-reduced-motion:reduce)').matches;
  function el(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!==undefined)e.textContent=x;return e;}
  function ico(n){var s=el('span','ti');s.setAttribute('aria-hidden','true');s.innerHTML='<svg viewBox="0 0 256 256" fill="currentColor">'+I[n]+'</svg>';return s;}
  function rs(n){return '\u20b9'+Number(n).toLocaleString('en-IN');}
  function day(t,h){var d=new Date(t);return d.toLocaleDateString('en-IN',{weekday:h?undefined:'short',day:'numeric',month:'short'})+(h?', '+d.toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'}):'');}
  function ask(o){return fetch(SERVER,{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify(o)}).then(function(r){return r.json();});}
  function chat(t){return 'https://wa.me/917070372411?text='+encodeURIComponent(t);}
  var DOWN='We could not reach the server. Check your internet and try again, or message us on WhatsApp.';

  /* ---- the five steps, one after the other ---- */
  var stage=root.querySelector('.r-stage'),steps=[].slice.call(root.querySelectorAll('.r-steps li')),at=0,timer=null,held=false;
  function play(n){at=n;stage.dataset.step='';void stage.offsetWidth;stage.dataset.step=n;steps.forEach(function(s,i){s.classList.toggle('on',i===n);s.firstChild.setAttribute('aria-pressed',String(i===n));});}
  function run(){clearInterval(timer);if(!still&&!held)timer=setInterval(function(){if(!document.hidden)play((at+1)%steps.length);},4800);}
  if(stage){steps.forEach(function(s,i){s.firstChild.addEventListener('click',function(){held=true;play(i);run();root.classList.add('held');});});play(0);
    if('IntersectionObserver' in window)new IntersectionObserver(function(e){if(e[0].isIntersecting){if(!held){play(at);run();}}else clearInterval(timer);},{threshold:.25}).observe(stage);else run();}

  /* ---- booking ---- */
  var f=root.querySelector('.r-form'),err=f&&f.querySelector('.r-err');
  function val(n){return (f.elements[n].value||'').trim();}
  function stop(t,n){err.textContent=t;var x=f.elements[n];x=x.length&&!x.tagName?x[0]:x;if(x.type!=='radio')x.setAttribute('aria-invalid','true');x.focus();return false;}
  if(f){
    var KEEP='tx-repair-form';try{var old=JSON.parse(sessionStorage.getItem(KEEP)||'{}');Object.keys(old).forEach(function(n){if(f.elements[n]&&!f.elements[n].value)f.elements[n].value=old[n];});}catch(e){}
    var k0=q.get('kind'),m0=q.get('model');if(m0)f.elements.model.value=m0.slice(0,80);if(k0)[].forEach.call(f.elements.kind,function(r){r.checked=r.value===k0;});
    f.addEventListener('input',function(e){e.target.removeAttribute('aria-invalid');err.textContent='';try{var o={};['model','fault','name','phone','addr','city','pin'].forEach(function(n){o[n]=f.elements[n].value;});sessionStorage.setItem(KEEP,JSON.stringify(o));}catch(x){}});
    f.addEventListener('submit',function(e){
      e.preventDefault();err.textContent='';
      var ph=val('phone').replace(/\D/g,'').slice(-10);
      if(!f.elements.kind.value)return stop('Choose what is not working.','kind');
      if(val('fault').length<4)return stop('Write what is wrong with it.','fault');
      if(!val('name'))return stop('Write your name.','name');
      if(!/^[6-9]\d{9}$/.test(ph))return stop('The mobile number has 10 digits.','phone');
      if(val('addr').length<8)return stop('Write the full address for the pickup.','addr');
      if(!val('city'))return stop('Write your town or city.','city');
      if(!/^[1-9]\d{5}$/.test(val('pin')))return stop('The PIN code has 6 digits.','pin');
      if(val('site'))return;
      var go=f.querySelector('[type=submit]');go.disabled=true;go.textContent='Booking';
      ask({a:'repair-book',kind:f.elements.kind.value,model:val('model'),fault:val('fault'),name:val('name'),phone:ph,addr:val('addr'),city:val('city'),pin:val('pin'),time:val('time')}).then(function(r){
        if(!r.ok)throw new Error(r.message);
        try{sessionStorage.removeItem(KEEP);}catch(x){}
        /* the owner gets the same mail as for every enquiry */
        fetch(LEADS,{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify({action:'demo_lead',payload:{mobile:ph,visit:true,asked:true,looked_at:['Website','Repair booking '+r.data.ref]}})}).catch(function(){});
        booked(r.data);
      }).catch(function(x){go.disabled=false;go.textContent='Book the pickup';err.textContent=x instanceof TypeError?DOWN:x.message;});
    });
  }
  function booked(d){
    var box=el('div','r-done'),a=el('a','g-b w','Send a photo or video'),s=el('a','g-b','See my repair page'),ol=el('ol','g-ol'),p=el('p','g-go mb-0');
    me={ref:d.ref,k:d.k};var link='/repair?r='+d.ref+'&k='+d.k;
    a.href=chat('Hello ThermoX, I booked the repair '+d.ref+'. Here is a photo or video of the fault.');a.target='_blank';a.rel='noopener';s.href=link;p.append(a,s);
    ['Send us a photo or a short video on WhatsApp. We check it before anything travels.','We tell you the courier charge and the day of the pickup.','Pack it, and write '+d.ref+' on the box.'].forEach(function(t){ol.append(el('li','',t));});
    box.append(el('p','r-ref','Your repair number'),el('h2','',d.ref),el('p','lead','It is booked. This is what happens now:'),ol,p,el('p','r-small','Save this page or your repair number. With it and the last 4 digits of your mobile you can always see how far it is.'));
    box.tabIndex=-1;f.replaceWith(box);box.focus({preventScroll:true});box.scrollIntoView({block:'center',behavior:still?'auto':'smooth'});
    history.replaceState(null,'',link);
  }

  /* ---- how far it is ---- */
  var see=root.querySelector('.r-see');
  if(see)see.addEventListener('submit',function(e){
    e.preventDefault();var m=see.querySelector('.r-err'),r=see.elements.ref.value.trim().toUpperCase(),l=see.elements.last4.value.replace(/\D/g,''),b=see.querySelector('button');m.textContent='';
    if(!/^R?\d{4,}$/.test(r)){m.textContent='Write your repair number. It looks like R1001.';see.elements.ref.focus();return;}
    if(l.length!==4){m.textContent='Write the last 4 digits of your mobile.';see.elements.last4.focus();return;}
    if(r[0]!=='R')r='R'+r;b.disabled=true;me={ref:r,last4:l};
    ask(Object.assign({a:'repair-see'},me)).then(function(x){b.disabled=false;if(x.ok)show(x.data);else m.textContent=x.message;}).catch(function(){b.disabled=false;m.textContent=DOWN;});
  });
  var T={booked:['We have your booking','Send us a photo or a short video on WhatsApp. Then we tell you the day of the pickup.'],pick:['The courier is coming',''],in:['It has reached us','We are checking it now. You see the price here before any work starts.'],price:['Shall we repair it?',''],yes:['We are repairing it','Thank you for your yes. We tell you when it is ready.'],no:['It comes back as it is','You said no to the price, so we did not repair it. We send it back to you.'],fixed:['It is repaired','We are packing it for the way back.'],out:['On the way back to you',''],done:['It is back with you','Thank you. If anything is not right, write to us.'],off:['This booking is cancelled','You can book again at any time.']};
  function show(d){
    var all=d.steps,last=all[all.length-1],f2=function(k){return all.filter(function(x){return x.kind===k;}).pop();},pr=f2('price'),pk=f2('pick'),ot=f2('out');
    var box=el('section','r-page s-'+last.kind),in1=el('div','container'),left=el('div','r-left'),right=el('div','r-right'),sub=T[last.kind][1];
    if(last.kind==='pick')sub='On '+day(last.day)+(last.courier?' with '+last.courier:'')+'. Keep the box packed, with '+d.ref+' written on it.';
    if(last.kind==='out')sub='We have given it to '+last.courier+'. It usually takes 3 to 7 working days.';
    left.append(el('p','r-ref','Repair '+d.ref),el('h1','',T[last.kind][0]));if(sub)left.append(el('p','lead',sub));
    if(last.kind==='price'){
      var c=el('div','r-price'),y=el('button','yes','Yes, repair it'),n=el('button','','No, send it back'),m=el('p','r-err'),r=el('p','r-go');y.type=n.type='button';m.setAttribute('role','alert');
      c.append(el('span','','What is wrong'),el('p','',last.note),el('span','','Price of the repair'),el('b','',last.cost?rs(last.cost):'Free'));r.append(y,n);c.append(r,m);left.append(c);
      var say=function(v){y.disabled=n.disabled=true;ask(Object.assign({a:'repair-say',say:v,cost:last.cost},me)).then(function(x){if(x.data)show(x.data);if(!x.ok)throw new Error(x.message);}).catch(function(x){y.disabled=n.disabled=false;var e=root.querySelector('.r-price .r-err');if(e)e.textContent=x instanceof TypeError?DOWN:x.message;});};
      y.addEventListener('click',function(){say('yes');});
      /* no is asked once more, because the machine then travels back unrepaired */
      n.addEventListener('click',function(){if(n.dataset.sure){say('no');return;}n.dataset.sure='1';n.textContent='Yes, send it back unrepaired';});
    }
    if(last.kind==='out'){var co=el('div','r-price');co.append(el('span','',last.courier+' tracking number'),el('b','',last.awb));if(last.url){var go=el('a','g-b','See where it is');go.href=last.url;go.target='_blank';go.rel='noopener';co.append(go);}left.append(co);}
    var w=el('p','r-help'),wa=el('a','','Ask us on WhatsApp');wa.href=chat('Hello ThermoX, about my repair '+d.ref+': ');wa.target='_blank';wa.rel='noopener';w.append(wa);
    if(last.kind==='booked'){var pa=el('a','','How to pack it');pa.href='/repair#pack';w.append(pa);var off=el('button','','Cancel the booking');off.type='button';off.addEventListener('click',function(){if(!off.dataset.sure){off.dataset.sure='1';off.textContent='Yes, cancel it';return;}off.disabled=true;ask(Object.assign({a:'repair-say',say:'off'},me)).then(function(x){if(x.data)show(x.data);}).catch(function(){off.disabled=false;});});w.append(off);}
    if(last.kind==='off'||last.kind==='done'){var ag=el('a','','Book another repair');ag.href='/repair#book';w.append(ag);}
    left.append(w);
    var ol=el('ol','r-line');
    function li(t,s,on,ic,now){var x=el('li',now?'now':on?'was':''),b=el('div');b.append(el('b','',t));if(s)b.append(el('span','',s));x.append(ico(ic),b);if(now)x.setAttribute('aria-current','step');ol.append(x);}
    var L=last.kind,bk=f2('booked'),inn=f2('in'),yes=f2('yes'),no=f2('no'),fx=f2('fixed'),dn=f2('done');
    li('Booked',day(bk.at,1),1,'book',L==='booked');
    if(L==='off')li('Cancelled',day(last.at,1),1,'off',true);
    else{
      li('Pickup',pk?day(pk.day)+(pk.courier?', '+pk.courier+(pk.awb?' '+pk.awb:''):''):'',pk||inn,'truck',L==='pick');
      li('Reached us',inn?day(inn.at,1):'',inn,'here',L==='in');
      li('Price told',pr?(pr.cost?rs(pr.cost):'Free')+', '+pr.note:'',pr,'price',L==='price');
      if(no)li('Not repaired, as you wished',day(no.at,1),1,'no',L==='no');else li('Repaired',fx?day(fx.at,1):yes?'Work has started':'',fx||yes,'fix',L==='yes'||L==='fixed');
      li('On the way back',ot?day(ot.at,1)+', '+ot.courier+' '+ot.awb:'',ot,'truck',L==='out');
      li('Back with you',dn?day(dn.at,1):'',dn,'home',L==='done');
    }
    right.append(el('p','r-what',d.kind+(d.model?', '+d.model:'')+'. '+d.fault),ol);in1.append(left,right);box.append(in1);
    [].forEach.call(root.children,function(s){if(!s.classList.contains('r-page'))s.hidden=true;});var was=root.querySelector('.r-page');if(was)was.replaceWith(box);else{root.prepend(box);window.scrollTo(0,0);}
    clearInterval(timer);root.dataset.v=JSON.stringify(d);
  }
  if(window.TXRTEST){window.TXRTEST({show:show,booked:booked,play:play});return;}
  if(q.get('r')&&q.get('k')){me={ref:q.get('r'),k:q.get('k')};var wait=el('section','r-page r-wait','Looking for your repair');[].forEach.call(root.children,function(s){s.hidden=true;});root.prepend(wait);
    ask(Object.assign({a:'repair-see'},me)).then(function(x){if(x.ok){show(x.data);return;}wait.textContent=x.message;var a=el('a','g-b','Try with my repair number');a.href='/repair#status';wait.append(el('br'),a);}).catch(function(){wait.textContent=DOWN;});}
  window.addEventListener('hashchange',function(){if(root.querySelector('.r-page'))location.reload();});
  setInterval(function(){if(!document.hidden&&me&&root.querySelector('.r-page')&&!root.querySelector('[data-sure]'))ask(Object.assign({a:'repair-see'},me)).then(function(x){if(x.ok&&JSON.stringify(x.data)!==root.dataset.v)show(x.data);}).catch(function(){});},120000);
})();

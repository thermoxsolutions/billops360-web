(function(){
  if(window.self!==window.top)return;
  var CHAT='https://wa.me/917070372411?text=',SERVER='https://billops360.thermoxsolutions.workers.dev/';
  function ready(){chat();order();ports();setof();soft();shop();strip();hub();form();magnet();}

  /* ---- a number in one step ----
     The shortest way is a tap: WhatsApp opens with the message written, and the number comes with it.
     The other way is one box, which the phone fills by itself. Both reach Admin, Demo leads. */
  function sent(d,what){
    return fetch(SERVER,{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify({action:'demo_lead',payload:{mobile:d,visit:true,asked:true,looked_at:['Website'].concat(what).map(function(x){return String(x).slice(0,38);})}})}).then(function(r){return r.json();}).then(function(a){if(!a.ok)throw new Error(a.message);});
  }
  function digits(v){v=v.replace(/\D/g,'').replace(/^(91|0)(?=\d{10}$)/,'');return /^[6-9]\d{9}$/.test(v)?v:'';}
  function ask(o){                                  /* o: go (words of the button), what() for Admin, say() for WhatsApp, wa (words) */
    var f=document.createElement('form');f.className='tx-lead';f.noValidate=true;
    f.innerHTML='<div class="r"><label><span class="c">+91</span><input type="tel" name="tel" inputmode="numeric" autocomplete="tel-national" maxlength="14" placeholder="Mobile number" aria-label="Your mobile number"></label><button type="submit"></button></div><p class="m" role="alert"></p>'+(o.wa?'<a class="w" target="_blank" rel="noopener"><i class="fa fa-whatsapp" aria-hidden="true"></i><span></span></a>':'');
    var i=f.querySelector('input'),b=f.querySelector('button'),m=f.querySelector('.m'),w=f.querySelector('.w');b.textContent=o.go;
    if(w){w.querySelector('span').textContent=o.wa;w.href='#';w.addEventListener('click',function(){w.href=CHAT+encodeURIComponent(o.say());});}
    try{var old=localStorage.getItem('tx-tel');if(old&&digits(old))i.value=old;}catch(e){}
    function look(){f.classList.toggle('ok',!!digits(i.value));m.textContent='';}i.addEventListener('input',look);look();
    f.addEventListener('submit',function(e){
      e.preventDefault();var d=digits(i.value);if(!d){m.textContent='Enter your 10 digit mobile number.';i.focus();return;}
      b.disabled=true;b.textContent='Sending';
      sent(d,o.what()).then(function(){
        try{localStorage.setItem('tx-tel',d);}catch(e){}
        var k=document.createElement('div');k.className='tx-lead done';k.setAttribute('role','status');k.innerHTML='<b>Thank you. We have your number.</b><p></p><a class="w" target="_blank" rel="noopener"><i class="fa fa-whatsapp" aria-hidden="true"></i><span>Message us too</span></a>';
        k.querySelector('p').textContent='We will contact you on '+d.slice(0,5)+' '+d.slice(5)+'.';k.querySelector('a').href=CHAT+encodeURIComponent(o.say());f.replaceWith(k);
      }).catch(function(){b.disabled=false;b.textContent=o.go;m.textContent='It did not go through. Try again, or tap WhatsApp.';});
    });
    return f;
  }
  window.TXASK=ask;
  function about(){var h=document.querySelector('#product_details h1');return (h?h.textContent:document.title.split('|')[0]).replace(/\s+/g,' ').trim();}

  function chat(){
    if(/^\/(shop\/(cart|checkout|payment|address|confirm)|web|my)/.test(location.pathname))return;
    var a=document.createElement('button'),p=document.createElement('div'),bar=document.createElement('div'),note=null;
    a.type='button';a.className='tx-chat';a.setAttribute('aria-expanded','false');a.setAttribute('aria-label','Talk to ThermoX');a.innerHTML='<i class="fa fa-whatsapp" aria-hidden="true"></i>';
    p.className='tx-talk';p.hidden=true;p.setAttribute('role','dialog');p.setAttribute('aria-label','Talk to ThermoX');
    p.innerHTML='<button type="button" class="x" aria-label="Close">&times;</button><h2>Want the price?</h2><p class="s">Support is open 24x7. Nothing to fill in.</p><a class="big" target="_blank" rel="noopener"><i class="fa fa-whatsapp" aria-hidden="true"></i><span>Ask on WhatsApp<small>One tap, no typing</small></span></a><p class="or">or we contact you</p>';
    var say=function(){return 'Hello ThermoX, please tell me the price and details of: '+about();};
    p.querySelector('.big').href=CHAT+encodeURIComponent(say());p.appendChild(ask({go:'Contact me',what:function(){return ['Call me back',about()];},say:say}));
    var fine=document.createElement('p');fine.className='f';fine.textContent='We use your number only to talk to you about this.';p.appendChild(fine);
    function open(v){p.hidden=!v;a.setAttribute('aria-expanded',String(v));document.documentElement.classList.toggle('tx-open',v);if(note){note.remove();note=null;}if(v&&matchMedia('(min-width:768px)').matches)p.querySelector('input').focus({preventScroll:true});}
    a.addEventListener('click',function(){open(p.hidden);});p.querySelector('.x').addEventListener('click',function(){open(false);a.focus();});
    document.addEventListener('keydown',function(e){if(e.key==='Escape'&&!p.hidden){open(false);a.focus();}});
    document.addEventListener('pointerdown',function(e){if(!p.hidden&&!p.contains(e.target)&&!a.contains(e.target)&&!bar.contains(e.target))open(false);});
    /* on a phone the same two ways sit at the bottom of the screen */
    bar.className='tx-bar';bar.innerHTML='<a target="_blank" rel="noopener"><i class="fa fa-whatsapp" aria-hidden="true"></i>WhatsApp</a><button type="button">Get a price</button>';bar.firstChild.href=CHAT+encodeURIComponent(say());bar.lastChild.addEventListener('click',function(){open(true);});
    document.body.append(a,p,bar);if(!document.querySelector('.txc'))document.documentElement.classList.add('tx-hasbar');
    /* one quiet word beside the button, once in a visit, when the page has been read for a while */
    var seen=false;try{seen=sessionStorage.getItem('tx-said');}catch(e){}
    if(!seen&&!document.querySelector('.txc'))setTimeout(function(){
      if(!p.hidden||document.hidden)return;try{sessionStorage.setItem('tx-said','1');}catch(e){}
      note=document.createElement('button');note.type='button';note.className='tx-note';note.textContent='Want the price? Ask in one tap';note.addEventListener('click',function(){open(true);});document.body.append(note);
      setTimeout(function(){if(note){note.remove();note=null;}},12000);
    },18000);
  }

  /* The number, where people look for it: beside Add to cart, and in the menu. */
  function order(){
    function dress(a,what,words){a.href=CHAT+encodeURIComponent(what);a.target='_blank';a.rel='noopener';a.innerHTML='<i class="fa fa-whatsapp" aria-hidden="true"></i><span></span>';a.lastChild.textContent=words;}
    var buy=document.querySelector('#product_details #o_wsale_cta_wrapper'),name=document.querySelector('#product_details h1');
    if(buy&&name){var a=document.createElement('a');a.className='tx-wa';dress(a,'Hello ThermoX, I want to know about: '+name.textContent.replace(/\s+/g,' ').trim(),'WhatsApp 70703 72411');buy.insertAdjacentElement('afterend',a);var s=document.createElement('p');s.className='tx-247';s.textContent='24x7 support, in Hindi and English';a.insertAdjacentElement('afterend',s);
      var c=document.createElement('div');c.className='tx-callme';c.innerHTML='<b>Want to talk before you buy?</b>';c.appendChild(ask({go:'Contact me',what:function(){return ['Product page',about()];},say:function(){return 'Hello ThermoX, I want to know about: '+about();}}));s.insertAdjacentElement('afterend',c);}
    /* sign in, or your own account: one tap from the top on a phone too */
    (function(){
      var h=document.querySelector('header#top'),w=h&&h.querySelector('.o_header_mobile .o_header_mobile_buttons_wrap');if(!w||w.querySelector('.tx-me'))return;
      var out=!!h.querySelector('a[href*="/web/login"]'),l=document.createElement('li');l.className='tx-me';
      l.innerHTML='<a href="'+(out?'/web/login?redirect=/my':'/my')+'" aria-label="'+(out?'Sign in to your account':'My account')+'"><i class="fa fa-user" aria-hidden="true"></i>'+(out?'':'<u></u>')+'</a>';
      w.insertBefore(l,w.querySelector('.o_wsale_my_cart')||w.firstChild);
    })();
    document.querySelectorAll('header#top a.btn[href$="/contactus"]').forEach(function(b){b.classList.add('tx-top');dress(b,'Hello ThermoX, I have a question.','70703 72411');b.setAttribute('aria-label','Message ThermoX on WhatsApp, 70703 72411');});
  }

  /* TX101 comes in four models. The ports of the chosen one, in plain words. */
  function ports(){
    var box=document.querySelector('#product_details'),list=box&&box.querySelector('.js_add_cart_variants');if(!list)return;
    var pick=[].slice.call(list.querySelectorAll('input[type=radio]')).filter(function(i){return /^UE[BSW]*\b/.test(i.getAttribute('data-value_name')||'');});if(!pick.length)return;
    var out=document.createElement('div'),li=pick[0].closest('.variant_attribute')||list;out.className='tx-ports';out.setAttribute('aria-live','polite');li.appendChild(out);
    function draw(){
      var on=pick.filter(function(i){return i.checked;})[0];if(!on)return;var c=on.getAttribute('data-value_name').match(/^UE[BSW]*/)[0];
      out.innerHTML='<b></b>';out.firstChild.textContent='TX101-'+c;
      [['USB','U'],['LAN','E'],['Bluetooth','B'],['Serial','S'],['Wi-Fi','W']].forEach(function(p){var s=document.createElement('span'),y=c.indexOf(p[1])>-1;s.textContent=p[0];if(!y){s.className='no';s.setAttribute('aria-label','No '+p[0]);}out.appendChild(s);});
      var w=box.querySelector('.tx-wa');if(w)w.href=CHAT+encodeURIComponent('Hello ThermoX, I want to know about the 3 inch printer TX101-'+c+'.');
    }
    list.addEventListener('change',draw);draw();
  }

  /* A printer page: what is in the order, with or without the software */
  function setof(){
    var box=document.querySelector('#product_details'),list=box&&box.querySelector('.js_add_cart_variants');if(!list)return;
    var pick=[].slice.call(list.querySelectorAll('input[type=radio]')).filter(function(i){return /TX360|^Printer only/.test(i.getAttribute('data-value_name')||'');});if(pick.length<2)return;
    var name=(box.querySelector('h1').textContent.match(/TX\d{3}/)||['Printer'])[0],out=document.createElement('div');out.className='tx-order';out.setAttribute('aria-live','polite');
    pick[0].closest('.variant_attribute').appendChild(out);
    function draw(){
      var on=pick.filter(function(i){return i.checked;})[0];if(!on)return;var v=on.getAttribute('data-value_name'),soft=/TX360/.test(v),life=/life/.test(v);
      var con=[].slice.call(list.querySelectorAll('input[type=radio]:checked')).map(function(i){return (i.getAttribute('data-value_name')||'').match(/^UE[BSW]*/);}).filter(Boolean)[0],p=name+(con?'-'+con[0]:'');
      out.innerHTML='<b>In your order</b><ul><li><strong></strong><span>The printer, by courier in 3 to 7 working days</span></li>'+(soft?'<li><strong>TX360 billing software, '+(life?'for life':'2 years')+'</strong><span>Billing, stock, khata, GST, KOT, bills on WhatsApp and reports. For phone and computer. We set it up with you and send you the login.</span></li></ul><a href="#tx-soft">See everything the software does</a>':'</ul><p>Works with the billing app you have. Want ours too? Choose “With TX360”.</p>');
      out.querySelector('strong').textContent=p+' printer';
    }
    list.addEventListener('change',function(){setTimeout(draw,0);});draw();
  }

  /* The software plans: the shipping words of the shop do not fit them */
  function soft(){
    if(!/^\/(en_US\/|en\/)?shop\/tx360-/.test(location.pathname))return;
    [].forEach.call(document.querySelectorAll('#product_details p,#product_details div'),function(e){
      if(e.children.length<12&&/^\s*Terms & Conditions:/.test(e.textContent)&&e.textContent.length<700&&!e.querySelector('form'))e.innerHTML='<p><strong>This is software.</strong> Nothing is shipped. After you pay, we set up your account and send you the login.</p>';
    });
  }

  /* A few words at the top of the shop */
  function shop(){
    var w=document.querySelector('.o_wsale_products_page>.oe_website_sale');if(!w)return;
    var name=(location.pathname.match(/\/category\/([a-z0-9-]+?)-\d+/)||[])[1],now=document.querySelector('.breadcrumb .active'),h=document.createElement('div');h.className='tx-sh';
    var T={'thermal-printers':['Bill printers','For the counter, the kitchen and the road. All of them work with TX360.'],'cash-drawers':['Cash drawers','They open by themselves when the bill prints.'],'barcode-scanners':['Barcode scanners','Point, beep, and the item is on the bill.'],'handheld-pos':['Handheld POS','Bill, scan and print with one machine.'],'billing-software':['TX360 software','The full billing software, or only parking or only ticketing. Free to try for 7 days.'],'paper-rolls':['Paper rolls','Thermal rolls for 2 inch and 3 inch printers.'],'wep-spare-parts':['Spare parts','Parts for WeP billing machines.']}[name];
    if(!T)T=name?[(now?now.textContent:name.replace(/-/g,' ')).trim(),'']:['Everything for the billing counter','Printers, scanners, cash drawers and the software that runs them.'];
    if(location.search.indexOf('search=')>-1)return;
    var a=document.createElement(document.querySelector('#wrap h1')?'h2':'h1');a.textContent=T[0];h.appendChild(a);if(T[1]){var p=document.createElement('p');p.textContent=T[1];h.appendChild(p);}
    w.insertBefore(h,w.firstChild);
  }

  /* TX360 and the businesses around it. They come out of the middle one by one, small lights run along the
     lines, and each business in turn tells what it gets. It moves only while it is on the screen. */
  function hub(){
    var h=document.querySelector('.tx-hub');if(!h)return;
    var ring=h.querySelector('.ring'),mid=h.querySelector('.mid'),svg=h.querySelector('.ln'),n=[].slice.call(h.querySelectorAll('.n')),say=mid&&mid.querySelector('span'),NS='http://www.w3.org/2000/svg',at=-1,rest=0,seen=false,born=false,still=matchMedia('(prefers-reduced-motion:reduce)').matches,p=[],dots=[],wide=true;
    if(!n.length||!say||!svg)return;
    function middle(e){var r=e.getBoundingClientRect(),q=ring.getBoundingClientRect();return [r.left-q.left+r.width/2,r.top-q.top+r.height/2];}
    function lines(){
      var W=ring.clientWidth,H=ring.clientHeight,c=middle(mid);wide=matchMedia('(min-width:992px)').matches;svg.setAttribute('viewBox','0 0 '+W+' '+H);svg.replaceChildren();p=[];dots=[];
      n.forEach(function(x,i){
        var e=middle(x.querySelector('i')),dx=e[0]-c[0],dy=e[1]-c[1],d='M'+c.map(Math.round).join(' ')+'Q'+Math.round(c[0]+dx*.56-dy*.16)+' '+Math.round(c[1]+dy*.56+dx*.10)+' '+e.map(Math.round).join(' '),l=document.createElementNS(NS,'path');
        l.setAttribute('d',d);l.setAttribute('stroke',x.style.getPropertyValue('--c'));svg.append(l);p.push(l);
        if(!still&&wide){var o=document.createElementNS(NS,'circle'),m=document.createElementNS(NS,'animateMotion');o.setAttribute('r','6');o.setAttribute('fill',x.style.getPropertyValue('--c'));o.setAttribute('class','dot');m.setAttribute('path',d);m.setAttribute('dur',(2.6+i%4*.35)+'s');m.setAttribute('begin',(i*.31%2.4)+'s');m.setAttribute('repeatCount','indefinite');o.append(m);svg.append(o);dots.push(o);}
      });
      if(at>-1&&p[at])p[at].classList.add('on');
    }
    function show(i){at=i;n.forEach(function(x,k){x.classList.toggle('on',k===i);});p.forEach(function(x,k){x.classList.toggle('on',k===i);});say.textContent=n[i].getAttribute('data-say');
      if(!still){say.animate([{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'none'}],{duration:260});if(p[i])draw(p[i],520,0);}}
    function draw(l,ms,wait){var L=l.getTotalLength();l.style.strokeDasharray=L;l.animate([{strokeDashoffset:L},{strokeDashoffset:0}],{duration:ms,delay:wait,fill:'backwards',easing:'cubic-bezier(.3,.7,.2,1)'}).onfinish=function(){l.style.strokeDasharray='';};}
    function birth(){
      born=true;h.classList.remove('pre');mid.animate([{transform:mid.style.transform||getComputedStyle(mid).transform.replace('none','')+' scale(.4)',opacity:0},{opacity:1}],{duration:650,easing:'cubic-bezier(.2,1.4,.4,1)'});
      var c=middle(mid);n.forEach(function(x,i){var e=middle(x),w=420+i*110;x.animate([{translate:(c[0]-e[0])+'px '+(c[1]-e[1])+'px',scale:.15,opacity:0},{opacity:1,offset:.45},{translate:'0 0',scale:1,opacity:1}],{duration:900,delay:w,fill:'backwards',easing:'cubic-bezier(.2,1.12,.35,1)'});if(wide&&p[i])draw(p[i],800,w);});
      dots.forEach(function(o){o.animate([{opacity:0},{opacity:1}],{duration:500,delay:2300,fill:'backwards'});});rest=Date.now()+2400;
    }
    n.forEach(function(x,i){['pointerenter','focus'].forEach(function(e){x.addEventListener(e,function(){rest=Date.now()+5000;if(at!==i)show(i);});});});
    lines();show(0);var W0=ring.clientWidth;addEventListener('resize',function(){if(ring.clientWidth!==W0){W0=ring.clientWidth;lines();}});if(document.fonts&&document.fonts.ready)document.fonts.ready.then(lines);
    if(still)return;h.classList.add('pre');svg.pauseAnimations();
    new IntersectionObserver(function(e){seen=e[0].isIntersecting;h.classList.toggle('live',seen);if(seen){svg.unpauseAnimations();if(!born)birth();}else svg.pauseAnimations();},{threshold:.18}).observe(ring);
    setInterval(function(){if(seen&&!document.hidden&&Date.now()>rest)show((at+1)%n.length);},2300);
  }

  /* The product strip: one step every few seconds, until someone touches it */
  function strip(){
    [].forEach.call(document.querySelectorAll('.tx-strip'),function(s){
      var run=s.querySelector('.run'),b=s.querySelectorAll('.ct button'),still=matchMedia('(prefers-reduced-motion:reduce)').matches,held=still,over=false;if(!run||b.length<3)return;
      function step(d){var a=run.children[0],w=a.getBoundingClientRect().width+parseFloat(getComputedStyle(run).columnGap||16),end=run.scrollWidth-run.clientWidth-4;
        run.scrollTo({left:d>0&&run.scrollLeft>=end?0:d<0&&run.scrollLeft<=4?end+4:Math.round(run.scrollLeft/w+d)*w,behavior:still?'auto':'smooth'});}
      var P='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5h3.500v14H7zM13.500 5H17v14h-3.500z"/></svg>',G='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5l11 7-11 7z"/></svg>';
      function face(){b[1].innerHTML=held?G:P;b[1].setAttribute('aria-label',held?'Slide the products by themselves':'Stop the sliding');}
      b[0].addEventListener('click',function(){held=true;face();step(-1);});b[2].addEventListener('click',function(){held=true;face();step(1);});b[1].addEventListener('click',function(){held=!held;face();});
      ['pointerenter','focusin'].forEach(function(e){run.addEventListener(e,function(){over=true;});});['pointerleave','focusout'].forEach(function(e){run.addEventListener(e,function(){over=false;});});
      run.addEventListener('touchstart',function(){held=true;face();},{passive:true});
      var seen=true;if(window.IntersectionObserver){seen=false;new IntersectionObserver(function(x){seen=x[0].isIntersecting;}).observe(s);}
      face();setInterval(function(){if(!held&&!over&&seen&&!document.hidden)step(1);},2800);
    });
  }

  function form(){
    var f=document.querySelector('.tx-enq');if(!f)return;
    document.addEventListener('click',function(e){
      var b=e.target.closest&&e.target.closest('[data-tx-need]');
      if(b)f.elements.biz.value=b.getAttribute('data-tx-need');
    });
    var msg=f.querySelector('.tx-msg'),go=f.querySelector('button');
    f.addEventListener('submit',function(e){
      e.preventDefault();
      var d=f.elements.mobile.value.replace(/\D/g,'').replace(/^(91|0)(?=\d{10}$)/,'');
      if(!/^[6-9]\d{9}$/.test(d)){msg.textContent='Enter your 10 digit mobile number.';f.elements.mobile.focus();return;}
      var need=f.querySelector('input[name=need]:checked').value,biz=f.elements.biz.value;
      msg.textContent='';go.disabled=true;go.textContent='Sending';
      fetch(SERVER,{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify({action:'demo_lead',payload:{
        mobile:d,visit:true,asked:true,looked_at:['Website form',biz,need].concat((f.getAttribute('data-items')||'').split('|').filter(Boolean))}})})
      .then(function(r){return r.json();}).then(function(a){
        if(!a.ok)throw new Error(a.message);
        var ok=document.createElement('div');ok.className='tx-done';ok.setAttribute('role','status');
        ok.innerHTML='<h3 class="h3-fs"><strong>Thank you</strong></h3><p class="mb-3"></p><a class="btn btn-outline-primary" target="_blank" rel="noopener">Message us on WhatsApp too</a>';
        ok.querySelector('p').textContent='We will call you on '+d.slice(0,5)+' '+d.slice(5)+'.';
        ok.querySelector('a').href=CHAT+encodeURIComponent('Hello ThermoX, I left my number on your website. I need: '+need+', for '+biz+'.');
        f.replaceChildren(ok);
      }).catch(function(){
        go.disabled=false;go.textContent='Ask for a call';
        msg.innerHTML='It did not go through. Try again, or <a target="_blank" rel="noopener">send it on WhatsApp</a>.';
        msg.querySelector('a').href=CHAT+encodeURIComponent('Hello ThermoX, please call me on '+d+'. I need: '+need+', for '+biz+'.');
      });
    });
  }

  /* A small pull, only when the pointer is on the button or right beside it. */
  function magnet(){
    if(!window.matchMedia||!matchMedia('(hover:hover) and (pointer:fine)').matches||matchMedia('(prefers-reduced-motion:reduce)').matches)return;
    var REACH=12,MOST=4,near=null,x=0,y=0,due=false;
    var list=[].slice.call(document.querySelectorAll('#wrap .btn-primary,#wrap .btn-outline-primary')).filter(function(b){return !b.closest('form');});
    function rest(b){b.style.transform='';}
    function move(){
      due=false;var best=null,gap=REACH,box=null;
      list.forEach(function(b){
        var r=b.getBoundingClientRect();
        if(!r.width||r.bottom<0||r.top>innerHeight)return;
        var dx=Math.max(r.left-x,0,x-r.right),dy=Math.max(r.top-y,0,y-r.bottom),d=Math.sqrt(dx*dx+dy*dy);
        if(d<gap){gap=d;best=b;box=r;}
      });
      if(near&&near!==best)rest(near);
      near=best;if(!best)return;
      var k=function(v,half){return (Math.max(-1,Math.min(1,v/half))*MOST).toFixed(1);};
      best.classList.add('tx-mag');
      best.style.transform='translate('+k(x-box.left-box.width/2,box.width/2+REACH)+'px,'+k(y-box.top-box.height/2,box.height/2+REACH)+'px)';
    }
    if(!document.querySelector('#business'))return;
    document.addEventListener('pointermove',function(e){x=e.clientX;y=e.clientY;if(!due){due=true;requestAnimationFrame(move);}},{passive:true});
    document.documentElement.addEventListener('pointerleave',function(){if(near){rest(near);near=null;}});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ready);else ready();
})();

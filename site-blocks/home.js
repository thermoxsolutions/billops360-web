/* The home page: the printer that prints the visitor's own bill, the switch
   between printer and set, and the photo that follows the list. */
(function(){
  if(window.self!==window.top)return;
  var hm=document.querySelector('.hm');if(!hm)return;
  var still=matchMedia('(prefers-reduced-motion:reduce)').matches;
  function el(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!==undefined)e.textContent=x;return e;}
  function rs(n){return '\u20b9'+n.toLocaleString('en-IN');}

  /* ---- print your own bill ---- */
  var KINDS=[
    ['Kirana','Shop and kirana',[['Atta 5 kg',245],['Toor dal 1 kg',165],['Tea 250 g',135],['Bath soap',38]],'Your Shop Name','Bill'],
    ['Restaurant','Restaurant and cafe',[['Paneer tikka',220],['Butter naan',40],['Veg biryani',160],['Sweet lassi',60]],'Your Restaurant','Bill'],
    ['Parking','Parking',[['Car, 2 hours',40],['Bike, 2 hours',20],['Car, full day',120],['Monthly pass',900]],'Your Parking','Slip',['RJ 14 AB 1234']],
    ['Bus','Bus ticketing',[['Delhi to Jaipur',380],['Delhi to Ajmer',520],['Delhi to Udaipur',890],['Luggage',50]],'Your Bus Service','Ticket',['Seat 7, one adult']]];
  var till=hm.querySelector('.till');
  if(till)(function(){
    var name=till.querySelector('input'),kinds=till.querySelector('.kinds'),goods=till.querySelector('.goods4'),go=till.querySelector('.b1');
    var main=hm.querySelector('.tx-prn'),box=main,out=window.TXR.rig(main),next=hm.querySelector('.next');
    var rigs={},turn=0,k=0,qty=[1,1,0,0],no=41,sold=null;
    function shop(){return name.value.replace(/\s+/g,' ').trim();}
    function total(){return KINDS[k][2].reduce(function(a,g,i){return a+g[1]*qty[i];},0);}
    function draw(){
      kinds.replaceChildren.apply(kinds,KINDS.map(function(x,i){
        var b=el('button','',x[0]);b.type='button';b.setAttribute('aria-pressed',String(i===k));
        b.addEventListener('click',function(){k=i;qty=KINDS[i][5]?[1,0,0,0]:i===1?[2,4,0,0]:[1,1,0,0];draw();machine();if(k===1)order();else{turn++;hall.hidden=true;show();print();}kinds.children[i].focus({preventScroll:true});});return b;}));
      go.textContent='Print';
    }
    function bill(){
      var x=KINDS[k],now=new Date();
      return {name:x[3],sub:x[5],left:x[4]+' '+(++no),right:now.toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'2-digit'})+' '+now.toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'}),
        head:['Item','Qty','Amount'],rows:x[2].map(function(g,i){return [g[0],String(qty[i]),(g[1]*qty[i]).toLocaleString('en-IN')];}).filter(function(r){return r[1]!=='0';}),total:['Total',rs(total())],qr:true,note:['Thank you. Visit again.']};
    }
    /* the machine in the photo: the small printer, the handheld with its own screen, or the 3 inch printer of the counter */
    var SET={main:[],park:['data-pos-park','tx501','pos'],bus:['data-pos-bus','tx501','pos'],big:['data-pos-big','tx101','big']};
    function ready(n){
      if(!rigs.main)rigs.main={box:main,out:out};
      var s=SET[n],src=s[0]&&main.getAttribute(s[0]);
      if(src&&!rigs[n]){var b=el('div','tx-prn away '+s[2]);b.setAttribute('role','img');b.setAttribute('data-model',s[1]);b.setAttribute('data-printer',src);main.after(b);rigs[n]={box:b,out:window.TXR.rig(b)};b.offsetWidth;}
      return rigs[n]||rigs.main;
    }
    function machine(n){
      var use=ready(n||['main','main','park','bus'][k]);box=use.box;out=use.out;
      Object.keys(rigs).forEach(function(i){var b=rigs[i].box;b.classList.toggle('away',b!==box);if(b===box)b.removeAttribute('aria-hidden');else b.setAttribute('aria-hidden','true');});
    }
    /* a restaurant: the captain, the KOT, the kitchen screen and the bill, one after the other */
    var hall=el('div','hall'),steps=[['Captain','On the phone, at the table','order'],['KOT','Prints in the kitchen'],['Kitchen','KDS shows what to cook','screen'],['Bill','Split it if friends pay apart']].map(function(s){var p=el('li');var b=el('b','',s[0]),t=el('button');t.type='button';if(s[2])b.append(el('i','',' '+s[2]));t.append(b,el('span','',s[1]));p.append(t);return p;});
    (function(){var l=el('ol'),a=el('a','','See the restaurant software');a.href='/restaurant-billing-software';l.append.apply(l,steps);hall.append(l,a);hall.hidden=true;main.after(hall);})();
    function at(n){steps.forEach(function(s,i){s.className=i<n?'done':i===n?'now':'';});box.dispatchEvent(new Event('input',{bubbles:true}));}
    function pause(ms){return new Promise(function(d){setTimeout(d,ms);});}
    /* what stands in the photo for each step: the captain's phone, then the printer, then the kitchen screen, then the printer */
    var phone=el('div','view phone away'),screen=el('div','view kds away'),slip=el('div','torn away'),tick='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"/></svg>';
    (function(){
      var g=KINDS[1][2],more=[['Dal makhani',180],['Jeera rice',90]];
      phone.innerHTML='<div class="tb"><div class="hd"><b>Tables</b><em>Captain Ravi</em></div><div class="tg">'+[['T1','Free'],['T2','Eating','b'],['T3','Billing','y'],['T4','Free'],['T5','Eating','b'],['T6','Free']].map(function(t){
        var seat='<g class="ch"><rect x="36" y="3" width="28" height="15" rx="6"/><rect class="bk" x="34" y="0" width="32" height="6" rx="3"/></g>';
        return '<div class="'+(t[2]||'')+'"><svg viewBox="-2 -2 104 104">'+[0,90,180,270].map(function(a){return '<g transform="rotate('+a+' 50 50)">'+seat+'</g>';}).join('')+'<circle class="tp" cx="50" cy="50" r="31"/><circle class="gr" cx="50" cy="50" r="26"/>'+(t[2]?[0,90,180,270].map(function(a){return '<g transform="rotate('+a+' 50 50)"><circle class="pl" cx="50" cy="27.5" r="6"/></g>';}).join(''):'')+'<text x="50" y="57">'+t[0]+'</text></svg><span>'+t[1]+'</span></div>';}).join('')+'</div></div><div class="hd"><b>Table 4</b><em>Captain Ravi</em></div><ul>'+g.concat(more).map(function(x){return '<li><span><b>'+x[0]+'</b>'+rs(x[1])+'</span><u></u><i>+</i></li>';}).join('')+'</ul><div class="ft"><b></b><span>Send KOT</span></div>';
      screen.innerHTML='<div class="hd"><b>Kitchen screen</b><span>3 orders</span></div><div class="ks">'+[['Table 4','now',[[2,'Paneer tikka'],[4,'Butter naan']],'Less spicy'],['Table 2','12 min',[[1,'Veg thali'],[2,'Jeera rice']],''],['Table 7','6 min',[[1,'Veg biryani'],[1,'Sweet lassi']],'']].map(function(t,i){return '<div class="kt"><p><b>'+t[0]+'</b><span>'+t[1]+'</span></p><ul>'+t[2].map(function(x){return '<li><b>'+x[0]+'</b>'+x[1]+'</li>';}).join('')+'</ul><small>'+t[3]+'</small><strong>'+(i===1?'Mark ready':'Start cooking')+'</strong></div>';}).join('')+'</div>';
      slip.append(el('div'));
      [phone,screen,slip].forEach(function(v){v.setAttribute('aria-hidden','true');main.after(v);});
    })();
    /* the finished bill, torn off and turned to the reader */
    function hand(on){if(on)slip.firstChild.replaceChildren(window.TXR.burn(named()));slip.classList.toggle('away',!on);}
    function show(v){hand(false);[phone,screen].forEach(function(x){x.classList.toggle('away',x!==v);});box.classList.toggle('away',!!v);}
    function tray(n){                                          /* n dishes tapped so far */
      var rows=phone.querySelectorAll('li'),a=Math.min(2,n),b=Math.max(0,n-2),g=KINDS[1][2],f=phone.querySelector('.ft');
      [a,b].forEach(function(q,i){var u=rows[i].querySelector('u');if(u.textContent!==String(q||'')){u.textContent=q||'';rows[i].classList.toggle('got',q>0);rows[i].classList.remove('hit');rows[i].offsetWidth;if(q)rows[i].classList.add('hit');}});
      f.firstChild.textContent=n?n+' items, '+rs(a*g[0][1]+b*g[1][1]):'Tap the dishes';f.classList.toggle('ok',n>5);
    }
    function cook(n){var t=screen.querySelector('.kt'),s=t.querySelector('strong');t.className='kt k'+n;if(n===3)s.innerHTML=tick+'Ready';else s.textContent=['Start cooking','Start cooking','Mark ready'][n];}
    function scene(n,me){
      var mine=function(){return me===turn;},go=function(ms,f){return function(){if(mine())return pause(ms).then(function(){if(mine())f();});};};
      at(n);
      if(n===0){
        var tb=phone.querySelector('.tb'),t4=tb.querySelectorAll('.tg>div')[3];
        phone.querySelector('.ft').classList.remove('sent');tray(still?6:0);tb.classList.toggle('gone',still);t4.className='';show(phone);if(still)return pause(0);
        /* the table first, then the dishes */
        var p=pause(500).then(go(450,function(){t4.className='on';})).then(go(650,function(){tb.classList.add('gone');})).then(go(450,function(){}));[1,2,3,4,5,6].forEach(function(q){p=p.then(go(q===1?100:230,function(){tray(q);}));});
        return p.then(go(500,function(){phone.querySelector('.ft').classList.add('sent');})).then(go(650,function(){}));
      }
      if(n===2){
        cook(still?2:0);show(screen);if(still)return pause(0);
        return pause(500).then(go(300,function(){cook(1);})).then(go(1200,function(){cook(2);})).then(go(1500,function(){cook(3);})).then(go(1100,function(){}));
      }
      machine(n===3?'big':'main');show();
      if(n===3)return print().then(go(250,function(){hand(true);})).then(go(500,function(){}));
      sold=null;
      return out.print({name:'KOT 17',sub:['Table 4, Captain Ravi'],left:'Kitchen',right:new Date().toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'}),head:['Item','','Qty'],rows:KINDS[1][2].slice(0,2).map(function(g,i){return [g[0],'',String(qty[i])];}),note:['Less spicy'],fast:true}).then(go(1300,function(){}));
    }
    function order(){
      var me=++turn;hall.hidden=false;sold=null;ready('big');
      if(still){machine('big');show();at(4);return print().then(function(){hand(true);});}
      [0,1,2,3].reduce(function(p,n){return p.then(function(){if(me===turn)return scene(n,me);});},Promise.resolve()).then(function(){if(me===turn){at(4);hand(true);}});
    }
    steps.forEach(function(s,i){s.firstChild.addEventListener('click',function(){scene(i,++turn);});});
    function skip(){turn++;if(k===1){machine('big');show();at(4);var me=turn;setTimeout(function(){if(me===turn&&sold)hand(true);},still?0:2700);}}
    function named(){var d=Object.assign({},sold);d.name=shop()||d.name;box.setAttribute('aria-label','Bill for '+d.name+', total '+d.total[1]);return d;}
    function print(){sold=bill();carry();return out.print(named());}
    function carry(){
      var f=document.querySelector('.tx-enq'),n=shop();
      if(f){f.setAttribute('data-items',n?'Shop '+n.slice(0,34):'');if(f.elements.biz)f.elements.biz.value=KINDS[k][1];}
      if(title)title.textContent=n?(n.length>20?n.slice(0,19)+'\u2026':n)+', free for 7 days':'Use TX360 free for 7 days';
    }
    /* the price of what they just saw: one box, or one tap */
    var title=null,want=function(){return 'Hello ThermoX, '+(shop()?'my shop is '+shop()+' ('+KINDS[k][0]+'). ':'I have a '+KINDS[k][0]+' business. ')+'I want to use TX360 free for 7 days. Please also send me the price of the printer.';};
if(next&&window.TXASK){var card=el('div','gift'),top=el('div','gt'),words=el('div');top.innerHTML='<svg viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M216,72H180.92c.39-.33.79-.65,1.17-1A29.53,29.53,0,0,0,192,49.57,32.62,32.62,0,0,0,158.44,16,29.53,29.53,0,0,0,137,25.91a54.94,54.94,0,0,0-9,14.48,54.94,54.94,0,0,0-9-14.48A29.53,29.53,0,0,0,97.56,16,32.62,32.62,0,0,0,64,49.57,29.53,29.53,0,0,0,73.91,71c.38.33.78.65,1.17,1H40A16,16,0,0,0,24,88v32a16,16,0,0,0,16,16v64a16,16,0,0,0,16,16h60a4,4,0,0,0,4-4V120H40V88h80v32h16V88h80v32H136v92a4,4,0,0,0,4,4h60a16,16,0,0,0,16-16V136a16,16,0,0,0,16-16V88A16,16,0,0,0,216,72ZM84.51,59a13.69,13.69,0,0,1-4.5-10A16.62,16.62,0,0,1,96.59,32h.49a13.69,13.69,0,0,1,10,4.5c8.39,9.48,11.35,25.2,12.39,34.92C109.71,70.39,94,67.43,84.51,59Zm87,0c-9.49,8.4-25.24,11.36-35,12.4C137.7,60.89,141,45.5,149,36.51a13.69,13.69,0,0,1,10-4.5h.49A16.62,16.62,0,0,1,176,49.08,13.69,13.69,0,0,1,171.49,59Z"/></svg>';title=el('b','','Use TX360 free for 7 days');words.append(title,el('span','','We send you the login and the printer\u2019s price.'));top.append(words);card.append(top,window.TXASK({go:'Start free',what:function(){return ['Free 7 days',KINDS[k][1]].concat(shop()?['Shop '+shop()]:[]);},say:want}));next.replaceWith(card);}
    var pill=el('div','namebar');name.before(pill);pill.append(name,go);if(till.querySelector('.do'))till.querySelector('.do').remove();goods.remove();
    function ask(){hm.querySelector('.deck').classList.add('sold');}
    name.addEventListener('input',function(e){e.stopPropagation();if(shop().length>1)ask();if(k===1&&!sold){skip();print();}carry();if(sold)out.set(named());if(sold&&!slip.classList.contains('away'))hand(true);});
    name.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();skip();print();ask();}});
    go.addEventListener('click',function(){skip();print();ask();var b=box.getBoundingClientRect();if(b.top<-40||b.top>innerHeight*.7)box.parentElement.scrollIntoView({block:'center',behavior:still?'auto':'smooth'});});
    till.hidden=false;draw();
    var begin=function(){if(still)print();else setTimeout(print,500);};
    if(document.fonts&&document.fonts.load)Promise.race([document.fonts.load('800 40px Inter'),new Promise(function(r){setTimeout(r,900);})]).then(begin,begin);else begin();
  })();

  /* ---- the slides at the top ---- */
  var deck=hm.querySelector('.deck');
  if(deck)(function(){
    var track=deck.querySelector('.track'),slides=[].slice.call(track.children),bar=deck.querySelector('.marks'),now=-1,held=still,touched=0,timer=0,left=7;
    var marks=slides.map(function(x,i){var b=el('button');b.type='button';b.setAttribute('aria-label','Slide '+(i+1)+' of '+slides.length);b.addEventListener('click',function(){go(i);left=10;});bar.append(b);return b;});
    var hold=el('button','hold1');hold.type='button';bar.insertAdjacentElement('afterend',hold);
    function face(){hold.innerHTML=held?'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l9 6-9 6z" fill="currentColor"/></svg>':'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6v12M15 6v12"/></svg>';hold.setAttribute('aria-label',held?'Let the slides move by themselves':'Stop the slides');}
    hold.addEventListener('click',function(){held=!held;left=4;face();});face();
    function go(i){i=(i+slides.length)%slides.length;var far=Math.abs(i-now)>1;track.scrollTo({left:slides[i].offsetLeft,behavior:still||far?'auto':'smooth'});}
    function mark(){var i=Math.max(0,Math.min(slides.length-1,Math.round(track.scrollLeft/Math.max(1,track.clientWidth))));if(i===now)return;now=i;marks.forEach(function(m,n){m.setAttribute('aria-current',String(n===i));});slides.forEach(function(x,n){x.classList.toggle('on',n===i);});slip(slides[i]);}
    function slip(x){var b=x.classList.contains('s-prn')&&x.querySelector('.tx-prn');if(!b)return;b.rig=b.rig||window.TXR.rig(b);b.rig.print({name:'Your Shop Name',sub:['Printed from a phone'],head:['Item','Qty','Amount'],rows:[['Atta 5 kg','1','245'],['Tea 250 g','2','270'],['Bath soap','3','114']],total:['Total',rs(629)],note:['Thank you. Visit again.']});}
    track.addEventListener('scroll',function(){clearTimeout(timer);timer=setTimeout(mark,70);},{passive:true});
    deck.querySelector('.prev').addEventListener('click',function(){go(now-1);left=10;});deck.querySelector('.next1').addEventListener('click',function(){go(now+1);left=10;});
    /* someone is using a slide: wait until they have been quiet for a while */
    ['pointerdown','keydown','input','touchstart'].forEach(function(n){track.addEventListener(n,function(){left=12;},{passive:true});});
    addEventListener('resize',function(){track.scrollTo({left:slides[Math.max(0,now)].offsetLeft,behavior:'auto'});});
    track.style.scrollBehavior='auto';track.scrollLeft=0;track.style.scrollBehavior='';mark();setInterval(function(){
      if(held||document.hidden||deck.getBoundingClientRect().bottom<120)return;
      var f=document.activeElement;if(f&&f.tagName==='INPUT'&&deck.contains(f)&&f.value)return;
      if(--left<=0){left=5;go(now+1);}
    },1000);
  })();

  /* ---- printer alone, or with the software ---- */
  var sw=hm.querySelector('.sw');
  if(sw)sw.addEventListener('click',function(e){
    var b=e.target.closest('button');if(!b)return;
    var at=+b.getAttribute('data-at'),incs=(sw.getAttribute('data-inc')||'').split('|');
    sw.querySelectorAll('button').forEach(function(x){x.setAttribute('aria-pressed',String(x===b));});
    hm.querySelectorAll('.p3>div').forEach(function(d,i){
      var box=d.querySelector('.cost3'),price=(d.getAttribute('data-p')||'').split('|')[at],inc=d.querySelector('.inc'),a=d.querySelector('.b1');
      if(!box||!price)return;
      var neu=el('span','',price);box.replaceChildren(neu);
      if(inc&&incs[at])inc.textContent=incs[at];
      if(a)a.href=a.getAttribute('href').split('#')[0]+'#attribute_values='+(at+1);
      if(!still&&neu.animate)neu.animate([{transform:'translateY(70%)',opacity:0},{transform:'none',opacity:1}],{duration:320,delay:i*50,easing:'cubic-bezier(.2,.8,.2,1)',fill:'backwards'});
    });
  });

  /* ---- the demo shop is a whole app: it opens when it is asked for, so the page stays light ---- */
  hm.querySelectorAll('iframe[data-src]').forEach(function(f){
    var b=hm.querySelector('.demo-go');if(!b)return;b.addEventListener('click',function(){f.src=f.getAttribute('data-src');f.hidden=false;b.closest('.demo-cover').remove();});
  });

  /* ---- the photo opens under the pointer ---- */
  var who=hm.querySelector('.wall');
  if(who){
    var doors=[].slice.call(who.children),open=function(d){doors.forEach(function(x){x.classList.toggle('on',x===d);});};
    doors.forEach(function(d){
      d.addEventListener('pointerenter',function(e){if(e.pointerType==='mouse')open(d);});
      d.addEventListener('focus',function(){open(d);});
    });
  }

  if(!still&&'IntersectionObserver' in window){
    var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('seen');io.unobserve(e.target);}});},{rootMargin:'0px 0px -8% 0px'});
    hm.querySelectorAll('.rise2').forEach(function(x){var n=[].indexOf.call(x.parentElement.children,x);x.style.setProperty('--w',Math.min(n,4)*70+'ms');io.observe(x);});
    document.documentElement.classList.add('txgo');
  }
})();
